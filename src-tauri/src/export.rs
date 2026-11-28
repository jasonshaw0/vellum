// Writing an exported PDF where the user chose in the save dialog. This is the one write
// outside the notes folder, so the path is checked: absolute, a .pdf file name, in a folder
// that exists, and not a folder itself. The bytes are the raw request body (no JSON).
use crate::notes::{percent_decode, write_atomic_bytes};
use std::io;
use std::path::PathBuf;
#[cfg(test)]
use std::fs;

/// The checked destination, or "<code>: <message>" saying why not.
pub fn export_target(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    if !p.is_absolute() {
        return Err(format!("other: not an absolute path: {path}"));
    }
    let is_pdf = p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("pdf"));
    if !is_pdf || p.file_stem().is_none_or(|s| s.is_empty()) {
        return Err(format!("other: not a PDF file name: {path}"));
    }
    match p.parent() {
        Some(dir) if dir.is_dir() => {}
        _ => return Err(format!("missing: no such folder for {path}")),
    }
    if p.is_dir() {
        return Err(format!("other: {path} is a folder"));
    }
    Ok(p)
}

fn err(e: io::Error) -> String {
    let code = match e.kind() {
        io::ErrorKind::NotFound => "missing",
        io::ErrorKind::StorageFull => "full",
        io::ErrorKind::PermissionDenied => "denied",
        _ => "other",
    };
    format!("{code}: {e}")
}

/// Writes the PDF to the `path` header (percent-encoded, an absolute path from the save dialog).
#[tauri::command(async)]
pub fn export_write(request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("other: expected raw bytes".into());
    };
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or("other: no path")??;
    let target = export_target(&path)?;
    write_atomic_bytes(&target, data).map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("vellum-export-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn accepts_a_pdf_in_an_existing_folder() {
        let d = temp_dir("ok");
        let f = d.join("Week 4.PDF");
        assert_eq!(export_target(f.to_str().unwrap()).unwrap(), f);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn refuses_anything_else() {
        let d = temp_dir("bad");
        fs::create_dir_all(d.join("folder.pdf")).unwrap();
        let bad = [
            "notes.pdf".to_string(),
            "../x.pdf".to_string(),
            d.join("note.txt").to_string_lossy().into_owned(),
            d.join("note").to_string_lossy().into_owned(),
            d.join(".pdf").to_string_lossy().into_owned(),
            d.join("missing").join("x.pdf").to_string_lossy().into_owned(),
            d.join("folder.pdf").to_string_lossy().into_owned(),
        ];
        for b in &bad {
            assert!(export_target(b).is_err(), "{b} should be refused");
        }
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn writes_the_bytes() {
        let d = temp_dir("write");
        let f = d.join("out.pdf");
        let t = export_target(f.to_str().unwrap()).unwrap();
        write_atomic_bytes(&t, b"%PDF-1.7").unwrap();
        assert_eq!(fs::read(&f).unwrap(), b"%PDF-1.7");
        assert!(!d.join("out.pdf.tmp").exists());
        let _ = fs::remove_dir_all(&d);
    }
}
