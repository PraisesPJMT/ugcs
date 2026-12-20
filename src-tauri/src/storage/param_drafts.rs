//! Pending parameter edits (Configure): one JSON map per vehicle in `missions`.

use std::collections::BTreeMap;

use rusqlite::{OptionalExtension, params};

use super::Storage;
use crate::error::{Error, Result};

fn key(vehicle_id: &str) -> String {
    format!("params-draft:{vehicle_id}")
}

impl Storage {
    pub fn param_draft_load(&self, vehicle_id: &str) -> Result<Option<BTreeMap<String, f64>>> {
        let body: Option<String> = self.with(|c| {
            Ok(c.query_row(
                "SELECT body FROM missions WHERE id = ?1",
                params![key(vehicle_id)],
                |r| r.get(0),
            )
            .optional()?)
        })?;
        body.map(|b| serde_json::from_str(&b).map_err(|e| Error::Other(e.to_string())))
            .transpose()
    }

    pub fn param_draft_save(&self, vehicle_id: &str, draft: &BTreeMap<String, f64>) -> Result<()> {
        let body = serde_json::to_string(draft).map_err(|e| Error::Other(e.to_string()))?;
        self.with(|c| {
            c.execute(
                "INSERT INTO missions (id, name, body, updated_at) VALUES (?1, ?2, ?3, 0)
                 ON CONFLICT (id) DO UPDATE SET body = excluded.body",
                params![key(vehicle_id), "Parameter draft", body],
            )?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn draft_round_trips() {
        let s = Storage::open_in_memory().unwrap();
        assert!(s.param_draft_load("v").unwrap().is_none());
        let d: BTreeMap<String, f64> = [("BATT_CAPACITY".to_owned(), 5200.0)].into();
        s.param_draft_save("v", &d).unwrap();
        assert_eq!(s.param_draft_load("v").unwrap(), Some(d));
    }
}
