//! Small texts owned by the interface (the note, the file tray), kept next to the settings.

use rusqlite::{params, Connection, OptionalExtension};
use tauri::State;

use crate::db::Database;

/// Keeps documents apart from the app settings, which live in the same table.
const PREFIX: &str = "document.";

fn read(connection: &Connection, name: &str) -> rusqlite::Result<Option<String>> {
    connection
        .query_row("SELECT value FROM settings WHERE key = ?1", params![format!("{PREFIX}{name}")], |row| row.get(0))
        .optional()
}

fn write(connection: &Connection, name: &str, value: &str) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![format!("{PREFIX}{name}"), value],
    )?;
    Ok(())
}

#[tauri::command]
pub fn get_document(database: State<'_, Database>, name: String) -> Result<Option<String>, String> {
    database.with(|connection| read(connection, &name))
}

#[tauri::command]
pub fn save_document(database: State<'_, Database>, name: String, value: String) -> Result<(), String> {
    database.with(|connection| write(connection, &name, &value))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn documents_are_replaced_and_never_touch_the_settings() {
        let connection = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&connection).unwrap();
        connection.execute("INSERT INTO settings (key, value) VALUES ('app', '{}')", []).unwrap();

        assert_eq!(read(&connection, "app").unwrap(), None);
        write(&connection, "app", "first").unwrap();
        write(&connection, "app", "second").unwrap();
        assert_eq!(read(&connection, "app").unwrap().as_deref(), Some("second"));

        let settings: String =
            connection.query_row("SELECT value FROM settings WHERE key = 'app'", [], |row| row.get(0)).unwrap();
        assert_eq!(settings, "{}");
    }
}
