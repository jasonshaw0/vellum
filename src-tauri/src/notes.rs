// File access for the notes folder. Every path from the webview is relative to the
// notes folder and checked here, so nothing outside it can be read or written.
// Writes are atomic: a temp file is written, flushed to disk, then renamed over the target.
// Commands run off the main thread (`async`), so a large page save never stalls the window.
use serde::Serialize;
use std::fs;
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager, State};

/// The notes folder, once one is chosen.
pub struct NotesDir(pub Mutex<Option<PathBuf>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    name: String,
    dir: bool,
    /// Modification time in ms since the Unix epoch (0 when unknown).
    mtime: f64,
}

/// "<code>: <message>" so the webview can say why a save failed.
fn err(e: io::Error) -> String {
    let code = match e.kind() {
        io::ErrorKind::NotFound => "missing",
        io::ErrorKind::StorageFull => "full",
        io::ErrorKind::PermissionDenied => "denied",
        // Not valid UTF-8: the file exists but is not text.
        io::ErrorKind::InvalidData => "unreadable",
        _ => "other",
    };
    format!("{code}: {e}")
}

/// Joins a relative path onto the root, refusing anything that could leave it.
pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf, String> {
    if rel.is_empty() {
        return Err("other: empty path".into());
    }
    let p = Path::new(rel);
    if !p.components().all(|c| matches!(c, Component::Normal(_))) || rel.contains(':') {
        return Err(format!("other: path not allowed: {rel}"));
    }
    // `Path::components` drops "." silently; refuse it explicitly.
    if rel.split(['/', '\\']).any(|s| s == "." || s.is_empty()) {
        return Err(format!("other: path not allowed: {rel}"));
    }
    Ok(root.join(p))
}

/// Writes `<target>.tmp`, flushes it to disk, then renames it over the target.
pub fn write_atomic(target: &Path, text: &str) -> io::Result<()> {
    write_atomic_bytes(target, text.as_bytes())
}

/// Like `write_atomic`, for binary files (images, PDFs).
pub fn write_atomic_bytes(target: &Path, data: &[u8]) -> io::Result<()> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut tmp = target.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
    }
    fs::rename(&tmp, target)
}

fn root(dir: &State<NotesDir>) -> Result<PathBuf, String> {
    dir.0.lock().unwrap().clone().ok_or_else(|| "notes: no notes folder chosen".to_string())
}

fn config_file(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_config_dir().map_err(|e| format!("other: {e}"))?;
    Ok(d.join("config.json"))
}

/// Reads the remembered notes folder from the app's config file, falling back to the
/// config left by the app when it was called pcnotes (it is rewritten under the new name on the next pick).
pub fn load_config(app: &AppHandle) -> Option<PathBuf> {
    let cfg = config_file(app).ok()?;
    let legacy = cfg.parent()?.parent()?.join("com.pcnotes.app").join("config.json");
    let text = fs::read_to_string(&cfg).or_else(|_| fs::read_to_string(legacy)).ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    v.get("notesDir")?.as_str().map(PathBuf::from)
}

#[tauri::command(async)]
pub fn notes_dir_get(dir: State<NotesDir>) -> Result<Option<String>, String> {
    Ok(dir.0.lock().unwrap().as_ref().map(|p| p.to_string_lossy().into_owned()))
}

#[tauri::command(async)]
pub fn notes_dir_set(app: AppHandle, dir: State<NotesDir>, path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.is_absolute() {
        return Err("other: the notes folder must be an absolute path".into());
    }
    fs::create_dir_all(&p).map_err(err)?;
    let probe = p.join(".vellum-probe");
    write_atomic(&probe, "ok").map_err(err)?;
    let _ = fs::remove_file(&probe);
    let cfg = config_file(&app)?;
    write_atomic(&cfg, &serde_json::json!({ "notesDir": path }).to_string()).map_err(err)?;
    *dir.0.lock().unwrap() = Some(p);
    Ok(())
}

/// Top-level names in any folder (used to classify a folder before choosing it).
#[tauri::command(async)]
pub fn folder_entries(path: String) -> Result<Vec<String>, String> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err(format!("missing: {path} does not exist"));
    }
    let mut names = Vec::new();
    for e in fs::read_dir(&p).map_err(err)? {
        names.push(e.map_err(err)?.file_name().to_string_lossy().into_owned());
    }
    Ok(names)
}

#[tauri::command(async)]
pub fn notes_read(dir: State<NotesDir>, path: String) -> Result<Option<String>, String> {
    let p = resolve(&root(&dir)?, &path)?;
    match fs::read_to_string(&p) {
        Ok(t) => Ok(Some(t)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(err(e)),
    }
}

#[tauri::command(async)]
pub fn notes_write(dir: State<NotesDir>, path: String, text: String) -> Result<(), String> {
    let r = root(&dir)?;
    // A vanished notes folder is an error, not something to quietly recreate.
    if !r.is_dir() {
        return Err("missing: the notes folder is gone".into());
    }
    write_atomic(&resolve(&r, &path)?, &text).map_err(err)
}

/// A binary file as raw bytes (no JSON); a missing file is the error "missing: …".
#[tauri::command(async)]
pub fn notes_read_bytes(dir: State<NotesDir>, path: String) -> Result<tauri::ipc::Response, String> {
    let p = resolve(&root(&dir)?, &path)?;
    fs::read(&p).map(tauri::ipc::Response::new).map_err(err)
}

/// Writes a binary file: the bytes are the raw request body, the path the `path` header
/// (percent-encoded).
#[tauri::command(async)]
pub fn notes_write_bytes(dir: State<NotesDir>, request: tauri::ipc::Request) -> Result<(), String> {
    let r = root(&dir)?;
    if !r.is_dir() {
        return Err("missing: the notes folder is gone".into());
    }
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("other: expected raw bytes".into());
    };
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or("other: no path")??;
    write_atomic_bytes(&resolve(&r, &path)?, data).map_err(err)
}

/// Undoes `encodeURIComponent`.
pub(crate) fn percent_decode(s: &str) -> Result<String, String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).map_err(|_| "other: bad path".to_string())?;
            out.push(u8::from_str_radix(hex, 16).map_err(|_| "other: bad path".to_string())?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "other: bad path".into())
}

#[tauri::command(async)]
pub fn notes_list(dir: State<NotesDir>, path: String) -> Result<Vec<Entry>, String> {
    let p = resolve(&root(&dir)?, &path)?;
    let rd = match fs::read_dir(&p) {
        Ok(rd) => rd,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(err(e)),
    };
    let mut out = Vec::new();
    for e in rd {
        let e = e.map_err(err)?;
        let meta = e.metadata().map_err(err)?;
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as f64)
            .unwrap_or(0.0);
        out.push(Entry { name: e.file_name().to_string_lossy().into_owned(), dir: meta.is_dir(), mtime });
    }
    Ok(out)
}

#[tauri::command(async)]
pub fn notes_move(dir: State<NotesDir>, from: String, to: String) -> Result<(), String> {
    let r = root(&dir)?;
    // Like writes: a vanished notes folder is an error, never recreated.
    if !r.is_dir() {
        return Err("missing: the notes folder is gone".into());
    }
    let (a, b) = (resolve(&r, &from)?, resolve(&r, &to)?);
    if b.exists() {
        return Err(format!("other: {to} already exists"));
    }
    if let Some(parent) = b.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    fs::rename(a, b).map_err(err)
}

/// Opens the file manager with a file in the notes folder selected ("Show in notes folder").
#[tauri::command(async)]
pub fn notes_reveal(dir: State<NotesDir>, path: String) -> Result<(), String> {
    let p = resolve(&root(&dir)?, &path)?;
    if !p.exists() {
        return Err(format!("missing: {path} does not exist"));
    }
    #[cfg(target_os = "windows")]
    let r = {
        // explorer.exe wants "/select," and the path as one argument, with backslashes.
        let mut arg = std::ffi::OsString::from("/select,");
        arg.push(p.as_os_str());
        std::process::Command::new("explorer").arg(arg).spawn()
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg("-R").arg(&p).spawn();
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(p.parent().unwrap_or(&p)).spawn();
    r.map(|_| ()).map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("vellum-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn resolve_accepts_relative_paths() {
        let r = Path::new("C:/notes");
        assert_eq!(resolve(r, "a/b.json").unwrap(), r.join("a/b.json"));
    }

    #[test]
    fn resolve_rejects_escapes() {
        let r = Path::new("C:/notes");
        for bad in ["", "/x", "C:/x", "C:x", "../x", "a/../../x", "a/./b", "a//b", "\\\\server\\x"] {
            assert!(resolve(r, bad).is_err(), "{bad} should be rejected");
        }
    }

    #[test]
    fn bytes_round_trip() {
        let d = temp_dir("bytes");
        let f = d.join("a.assets/x.png");
        let data: Vec<u8> = (0..=255).collect();
        write_atomic_bytes(&f, &data).unwrap();
        assert_eq!(fs::read(&f).unwrap(), data);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn decodes_paths() {
        assert_eq!(percent_decode("courses%2Fa%2Fpages%2Fp.assets%2F1f.png").unwrap(), "courses/a/pages/p.assets/1f.png");
        assert_eq!(percent_decode("plain").unwrap(), "plain");
        assert!(percent_decode("%zz").is_err());
    }

    #[test]
    fn write_atomic_creates_then_replaces() {
        let d = temp_dir("atomic");
        let f = d.join("sub/page.json");
        write_atomic(&f, "one").unwrap();
        assert_eq!(fs::read_to_string(&f).unwrap(), "one");
        write_atomic(&f, "two").unwrap();
        assert_eq!(fs::read_to_string(&f).unwrap(), "two");
        assert!(!d.join("sub/page.json.tmp").exists());
        let _ = fs::remove_dir_all(&d);
    }
}
