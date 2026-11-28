mod calc;
mod export;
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
            notes::notes_read_bytes,
            notes::notes_write_bytes,
            notes::notes_list,
            notes::notes_move,
            notes::notes_reveal,
            export::export_write,
            calc::calc_key_status,
            calc::calc_key_set,
            calc::calc_key_clear,
            calc::calc_key_test,
            calc::calc_read,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vellum");
}
