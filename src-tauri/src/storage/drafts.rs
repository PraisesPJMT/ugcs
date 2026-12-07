//! Mission drafts (Plan "Save"): one JSON document per vehicle in `missions`.

use rusqlite::{OptionalExtension, params};

use super::Storage;
use crate::error::{Error, Result};
use crate::plan::MissionDraft;

fn key(vehicle_id: &str) -> String {
    format!("draft:{vehicle_id}")
}

impl Storage {
    pub fn draft_load(&self, vehicle_id: &str) -> Result<Option<MissionDraft>> {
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

    pub fn draft_save(&self, d: &MissionDraft) -> Result<()> {
        let body = serde_json::to_string(d).map_err(|e| Error::Other(e.to_string()))?;
        #[allow(clippy::cast_possible_truncation)]
        let at = d.saved_at as i64;
        self.with(|c| {
            c.execute(
                "INSERT INTO missions (id, name, body, updated_at) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT (id) DO UPDATE SET name = excluded.name, body = excluded.body,
                 updated_at = excluded.updated_at",
                params![key(&d.vehicle_id), d.name, body, at],
            )?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plan::simulated_draft;
    use crate::vehicle::VehicleAdapter;
    use crate::vehicle::sim::SimulatedVehicle;

    #[test]
    fn saved_draft_loads_back() {
        let s = Storage::open_in_memory().unwrap();
        let v = SimulatedVehicle::rotorcraft();
        let d = simulated_draft("sim-1", &v.mission().unwrap(), 5.0);
        assert!(s.draft_load("sim-1").unwrap().is_none());
        s.draft_save(&d).unwrap();
        assert_eq!(s.draft_load("sim-1").unwrap(), Some(d));
    }
}
