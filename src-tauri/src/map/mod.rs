//! Basemap tiles for the live map: OpenFreeMap vector tiles (OpenMapTiles
//! schema, no key) fetched on demand and kept in a local SQLite cache, so
//! areas viewed once keep working offline. Styling happens in the frontend
//! from the `map/*` tokens.

use std::path::Path;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, params};

use crate::error::{Error, Result};

const TILEJSON: &str = "https://tiles.openfreemap.org/planet";
const FONTS: &str = "https://tiles.openfreemap.org/fonts";
/// Tiles older than this are refreshed when online (kept if the fetch fails).
const STALE_S: i64 = 30 * 86_400;
const USER_AGENT: &str = "UGCS-GroundControl/0.1";

fn now_s() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_secs()).unwrap_or(i64::MAX))
}

pub struct TileCache {
    conn: Mutex<Connection>,
    agent: ureq::Agent,
    /// Tile URL template from the `TileJSON` (versioned by OpenFreeMap).
    template: Mutex<Option<String>>,
}

impl TileCache {
    pub fn open(path: &Path) -> Result<Self> {
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS tiles (
               key        TEXT PRIMARY KEY,
               data       BLOB NOT NULL,
               fetched_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
        )?;
        let template = conn
            .query_row("SELECT value FROM meta WHERE key = 'template'", [], |r| {
                r.get(0)
            })
            .optional()?;
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(8)))
            .user_agent(USER_AGENT)
            .http_status_as_error(false)
            .build()
            .into();
        Ok(Self {
            conn: Mutex::new(conn),
            agent,
            template: Mutex::new(template),
        })
    }

    fn db(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn cached(&self, key: &str) -> Option<(Vec<u8>, i64)> {
        self.db()
            .query_row(
                "SELECT data, fetched_at FROM tiles WHERE key = ?1",
                params![key],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .ok()
            .flatten()
    }

    fn store(&self, key: &str, data: &[u8]) {
        let _ = self.db().execute(
            "INSERT INTO tiles (key, data, fetched_at) VALUES (?1, ?2, ?3)
             ON CONFLICT (key) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at",
            params![key, data, now_s()],
        );
    }

    /// GET returning the body for 200, `Ok(None)` for 404/204 (no data there).
    fn fetch(&self, url: &str) -> std::result::Result<Option<Vec<u8>>, String> {
        let mut res = self.agent.get(url).call().map_err(|e| e.to_string())?;
        match res.status().as_u16() {
            200 => res
                .body_mut()
                .with_config()
                .limit(16 * 1024 * 1024)
                .read_to_vec()
                .map(Some)
                .map_err(|e| e.to_string()),
            204 | 404 => Ok(None),
            s => Err(format!("HTTP {s}")),
        }
    }

    fn template(&self) -> Option<String> {
        if let Some(t) = self
            .template
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
        {
            return Some(t);
        }
        let body = self.fetch(TILEJSON).ok()??;
        let json: serde_json::Value = serde_json::from_slice(&body).ok()?;
        let t = json["tiles"][0].as_str()?.to_owned();
        let _ = self.db().execute(
            "INSERT OR REPLACE INTO meta (key, value) VALUES ('template', ?1)",
            params![t],
        );
        *self.template.lock().unwrap_or_else(PoisonError::into_inner) = Some(t.clone());
        Some(t)
    }

    /// Cached-first lookup with a network refresh for missing or stale entries.
    fn get(&self, key: &str, url: impl FnOnce() -> Option<String>) -> Vec<u8> {
        let cached = self.cached(key);
        if let Some((data, at)) = &cached
            && now_s() - at < STALE_S
        {
            return data.clone();
        }
        match url().map(|u| self.fetch(&u)) {
            Some(Ok(Some(data))) => {
                self.store(key, &data);
                data
            }
            Some(Ok(None)) => {
                self.store(key, &[]);
                Vec::new()
            }
            // Offline or failing: whatever we had, else nothing.
            _ => cached.map(|c| c.0).unwrap_or_default(),
        }
    }

    /// A vector tile (protobuf, possibly empty where there is no data).
    pub fn tile(&self, z: u8, x: u32, y: u32) -> Result<Vec<u8>> {
        if z > 14 || x >= 1 << z || y >= 1 << z {
            return Err(Error::Other(format!("no tile {z}/{x}/{y}")));
        }
        Ok(self.get(&format!("t/{z}/{x}/{y}"), || {
            Some(
                self.template()?
                    .replace("{z}", &z.to_string())
                    .replace("{x}", &x.to_string())
                    .replace("{y}", &y.to_string()),
            )
        }))
    }

    /// Label glyphs: `fonts/<fontstack>/<range>.pbf`.
    pub fn glyphs(&self, fontstack: &str, range: &str) -> Result<Vec<u8>> {
        let ok = |s: &str| {
            s.chars()
                .all(|c| c.is_ascii_alphanumeric() || " ,-".contains(c))
        };
        if !ok(fontstack) || !ok(range) {
            return Err(Error::Other("bad glyph request".into()));
        }
        Ok(self.get(&format!("g/{fontstack}/{range}"), || {
            Some(format!(
                "{FONTS}/{}/{range}.pbf",
                fontstack.replace(' ', "%20")
            ))
        }))
    }

    /// Bytes stored, for Settings › Maps.
    pub fn size_bytes(&self) -> i64 {
        self.db()
            .query_row(
                "SELECT COALESCE(SUM(LENGTH(data)), 0) FROM tiles",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cached_tiles_are_served_without_the_network() {
        let dir = std::env::temp_dir().join(format!("ugcs-tiles-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let c = TileCache::open(&dir.join("t.sqlite3")).unwrap();
        c.store("t/3/1/2", b"tile");
        // A fresh entry never touches the network.
        assert_eq!(c.tile(3, 1, 2).unwrap(), b"tile");
        assert!(c.tile(3, 9, 0).is_err());
        assert!(c.glyphs("../etc", "0-255").is_err());
        assert_eq!(c.size_bytes(), 4);
        drop(c);
        let _ = std::fs::remove_dir_all(dir);
    }
}
