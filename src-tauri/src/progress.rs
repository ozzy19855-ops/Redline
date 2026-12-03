use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, Runtime};

const BACKUP_FILE: &str = "progress.json";
const MAX_PAYLOAD: usize = 8 * 1024 * 1024;

fn data_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn validate(json: &str) -> Result<(), String> {
    if json.len() > MAX_PAYLOAD {
        return Err("progress payload too large".into());
    }
    serde_json::from_str::<serde_json::Value>(json)
        .map(|_| ())
        .map_err(|e| format!("invalid progress JSON: {e}"))
}

/// Writes through a temp file so a crash never leaves a half-written backup.
fn write_atomic(path: &Path, contents: &str) -> Result<(), String> {
    let tmp = path.with_extension("json.tmp");
    let mut file = fs::File::create(&tmp).map_err(|e| e.to_string())?;
    file.write_all(contents.as_bytes()).map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_backup<R: Runtime>(app: AppHandle<R>, json: String) -> Result<(), String> {
    validate(&json)?;
    write_atomic(&data_dir(&app)?.join(BACKUP_FILE), &json)
}

#[tauri::command]
pub fn load_backup<R: Runtime>(app: AppHandle<R>) -> Result<Option<String>, String> {
    let path = data_dir(&app)?.join(BACKUP_FILE);
    match fs::read_to_string(&path) {
        Ok(contents) => Ok(validate(&contents).ok().map(|_| contents)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn export_progress<R: Runtime>(
    app: AppHandle<R>,
    json: String,
    file_name: String,
) -> Result<String, String> {
    validate(&json)?;
    let safe_name: String = file_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        .collect();
    if safe_name.is_empty() || !safe_name.ends_with(".json") {
        return Err("invalid file name".into());
    }
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .map_err(|e| e.to_string())?;
    let path = dir.join(safe_name);
    write_atomic(&path, &json)?;
    Ok(path.to_string_lossy().into_owned())
}
