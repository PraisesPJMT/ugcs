//! Workspace layout persistence (D-82): one JSON blob per workspace × vehicle profile.

use rusqlite::{OptionalExtension, params};

use super::Storage;
use crate::error::Result;

impl Storage {
    /// Returns the saved layout JSON, if any.
    pub fn layout_load(&self, workspace: &str, profile: &str) -> Result<Option<String>> {
        self.with(|c| {
            Ok(c.query_row(
                "SELECT state FROM layouts WHERE workspace = ?1 AND vehicle_profile = ?2",
                params![workspace, profile],
                |r| r.get(0),
            )
            .optional()?)
        })
    }

    /// Inserts or replaces the layout JSON.
    pub fn layout_save(&self, workspace: &str, profile: &str, state: &str) -> Result<()> {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX));
        self.with(|c| {
            c.execute(
                "INSERT INTO layouts (workspace, vehicle_profile, state, updated_at)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT (workspace, vehicle_profile)
                 DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at",
                params![workspace, profile, state, now],
            )?;
            Ok(())
        })
    }

    /// Deletes the saved layout ("Reset layout").
    pub fn layout_reset(&self, workspace: &str, profile: &str) -> Result<()> {
        self.with(|c| {
            c.execute(
                "DELETE FROM layouts WHERE workspace = ?1 AND vehicle_profile = ?2",
                params![workspace, profile],
            )?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_load_reset_roundtrip() {
        let s = Storage::open_in_memory().unwrap();
        assert_eq!(s.layout_load("operate", "multirotor").unwrap(), None);
        s.layout_save("operate", "multirotor", r#"{"pfdScale":1.25}"#)
            .unwrap();
        s.layout_save("operate", "multirotor", r#"{"pfdScale":1.5}"#)
            .unwrap();
        assert_eq!(
            s.layout_load("operate", "multirotor").unwrap().as_deref(),
            Some(r#"{"pfdScale":1.5}"#)
        );
        assert_eq!(s.layout_load("operate", "rover").unwrap(), None);
        s.layout_reset("operate", "multirotor").unwrap();
        assert_eq!(s.layout_load("operate", "multirotor").unwrap(), None);
    }
}
