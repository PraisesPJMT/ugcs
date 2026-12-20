CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- One row per workspace layout × vehicle profile (D-82 persistence).
CREATE TABLE layouts (
  workspace       TEXT NOT NULL,
  vehicle_profile TEXT NOT NULL,
  state           TEXT NOT NULL,   -- JSON of the `layout` store slice
  updated_at      INTEGER NOT NULL,
  PRIMARY KEY (workspace, vehicle_profile)
);

CREATE TABLE missions (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  body       TEXT NOT NULL,        -- JSON mission document
  updated_at INTEGER NOT NULL
);

CREATE TABLE logs (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ts        INTEGER NOT NULL,
  vehicle   TEXT,
  level     TEXT NOT NULL,
  message   TEXT NOT NULL
);
CREATE INDEX logs_ts ON logs (ts);
