mod notes;

use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = notes::load_config(app.handle());
            app.manage(notes::NotesDir(Mutex::new(dir)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            notes::notes_dir_get,
            notes::notes_dir_set,
            notes::folder_entries,
            notes::notes_read,
            notes::notes_write,
            notes::notes_list,
            notes::notes_move,
            notes::notes_reveal,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vellum");
}
