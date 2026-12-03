mod progress;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            progress::save_backup,
            progress::load_backup,
            progress::export_progress,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start Redline");
}
