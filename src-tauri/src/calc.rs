//! The calculator's link to Gemini: the API key lives in the OS keychain (Windows
//! Credential Manager), and the request is made here so the key never reaches the web page.
//! Gemini only reads the handwriting; the maths is done locally (SymPy in the web view).

use serde::Deserialize;
use serde_json::{json, Value};

const SERVICE: &str = "Vellum";
const ACCOUNT: &str = "gemini-api-key";
const MODEL: &str = "gemini-3.5-flash-lite";
const ENDPOINT: &str = "https://generativelanguage.googleapis.com/v1beta/models";

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, ACCOUNT).map_err(|e| e.to_string())
}

fn key() -> Result<String, String> {
    match entry()?.get_password() {
        Ok(k) if !k.trim().is_empty() => Ok(k),
        Ok(_) | Err(keyring::Error::NoEntry) => Err("no-key".into()),
        Err(e) => Err(e.to_string()),
    }
}

/// Whether a key is stored (the key itself never leaves this side).
#[tauri::command]
pub fn calc_key_status() -> bool {
    key().is_ok()
}

#[tauri::command]
pub fn calc_key_set(key: String) -> Result<(), String> {
    let k = key.trim();
    if k.is_empty() {
        return Err("The key is empty.".into());
    }
    entry()?.set_password(k).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn calc_key_clear() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[derive(Deserialize)]
pub struct Row {
    /// Base64 PNG of one handwritten line.
    png: String,
}

/// Sends the prompt and the line images to Gemini; returns the model's text (JSON).
#[tauri::command]
pub async fn calc_read(prompt: String, rows: Vec<Row>) -> Result<String, String> {
    let key = key()?;
    let mut parts = vec![json!({ "text": prompt })];
    for (i, r) in rows.iter().enumerate() {
        parts.push(json!({ "text": format!("Line {}:", i + 1) }));
        parts.push(json!({ "inline_data": { "mime_type": "image/png", "data": r.png } }));
    }
    let contents = json!([{ "role": "user", "parts": parts }]);
    let full = json!({
        "contents": contents,
        "generationConfig": {
            "temperature": 0,
            "responseMimeType": "application/json",
            "thinkingConfig": { "thinkingLevel": "minimal" }
        }
    });
    match post(&key, &full).await {
        // Some model versions refuse a setting: retry with the plainest request.
        Err(e) if e.starts_with("400") => post(&key, &json!({ "contents": contents })).await,
        r => r,
    }
}

/// A tiny request that proves the key works.
#[tauri::command]
pub async fn calc_key_test() -> Result<(), String> {
    let key = key()?;
    let body = json!({ "contents": [{ "role": "user", "parts": [{ "text": "Reply with the single word: ok" }] }] });
    post(&key, &body).await.map(|_| ())
}

async fn post(key: &str, body: &Value) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())?;
    let res = client
        .post(format!("{ENDPOINT}/{MODEL}:generateContent"))
        .header("x-goog-api-key", key)
        .json(body)
        .send()
        .await
        .map_err(|e| if e.is_timeout() { "timeout".to_string() } else { format!("network: {e}") })?;
    let status = res.status();
    let v: Value = res.json().await.map_err(|e| format!("{}: {e}", status.as_u16()))?;
    if !status.is_success() {
        let msg = v["error"]["message"].as_str().unwrap_or("request failed");
        return Err(format!("{}: {msg}", status.as_u16()));
    }
    let text: String = v["candidates"][0]["content"]["parts"]
        .as_array()
        .map(|ps| ps.iter().filter(|p| p["thought"].as_bool() != Some(true)).filter_map(|p| p["text"].as_str()).collect())
        .unwrap_or_default();
    if text.is_empty() {
        let why = v["candidates"][0]["finishReason"].as_str().or(v["promptFeedback"]["blockReason"].as_str()).unwrap_or("empty reply");
        return Err(format!("no answer ({why})"));
    }
    Ok(text)
}
