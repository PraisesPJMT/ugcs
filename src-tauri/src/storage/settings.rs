//! App settings (SET-01…10): one JSON document in the `settings` table.

use rusqlite::{OptionalExtension, params};

use super::Storage;
use crate::error::Result;

const KEY: &str = "app";

impl Storage {
    pub fn settings_load(&self) -> Result<Option<String>> {
        self.with(|c| {
            Ok(c.query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![KEY],
                |r| r.get(0),
            )
            .optional()?)
        })
    }

    pub fn settings_save(&self, json: &str) -> Result<()> {
        self.with(|c| {
            c.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                params![KEY, json],
            )?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_round_trip() {
        let s = Storage::open_in_memory().unwrap();
        assert!(s.settings_load().unwrap().is_none());
        s.settings_save(r#"{"general":{"theme":"dark"}}"#).unwrap();
        s.settings_save(r#"{"general":{"theme":"light"}}"#).unwrap();
        assert_eq!(
            s.settings_load().unwrap().as_deref(),
            Some(r#"{"general":{"theme":"light"}}"#)
        );
    }
}
