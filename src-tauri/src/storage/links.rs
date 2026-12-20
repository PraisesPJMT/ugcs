//! Link configurations and the vehicles heard on them.

use rusqlite::params;

use super::Storage;
use crate::error::Result;

impl Storage {
    /// Saved link configurations as JSON, in display order.
    pub fn links_load(&self) -> Result<Vec<String>> {
        self.with(|c| {
            let mut st = c.prepare("SELECT config FROM links ORDER BY position")?;
            let rows = st.query_map([], |r| r.get(0))?;
            Ok(rows.collect::<std::result::Result<_, _>>()?)
        })
    }

    /// Replaces every saved link (id, JSON) keeping the given order.
    pub fn links_save(&self, links: &[(String, String)]) -> Result<()> {
        self.with(|c| {
            c.execute("DELETE FROM links", [])?;
            for (i, (id, json)) in links.iter().enumerate() {
                c.execute(
                    "INSERT INTO links (id, position, config) VALUES (?1, ?2, ?3)",
                    params![id, i64::try_from(i).unwrap_or(i64::MAX), json],
                )?;
            }
            Ok(())
        })
    }

    pub fn vehicles_seen_load(&self) -> Result<Vec<String>> {
        self.with(|c| {
            let mut st = c.prepare("SELECT record FROM vehicles_seen ORDER BY last_seen DESC")?;
            let rows = st.query_map([], |r| r.get(0))?;
            Ok(rows.collect::<std::result::Result<_, _>>()?)
        })
    }

    pub fn vehicle_seen_save(&self, id: &str, record: &str, last_seen: i64) -> Result<()> {
        self.with(|c| {
            c.execute(
                "INSERT INTO vehicles_seen (id, record, last_seen) VALUES (?1, ?2, ?3)
                 ON CONFLICT (id) DO UPDATE SET record = excluded.record, last_seen = excluded.last_seen",
                params![id, record, last_seen],
            )?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_keep_their_order() {
        let s = Storage::open_in_memory().unwrap();
        s.links_save(&[
            ("b".into(), "{\"n\":2}".into()),
            ("a".into(), "{\"n\":1}".into()),
        ])
        .unwrap();
        assert_eq!(s.links_load().unwrap(), vec!["{\"n\":2}", "{\"n\":1}"]);
        s.vehicle_seen_save("mav-1", "{}", 5).unwrap();
        s.vehicle_seen_save("mav-1", "{\"x\":1}", 6).unwrap();
        assert_eq!(s.vehicles_seen_load().unwrap(), vec!["{\"x\":1}"]);
    }
}
