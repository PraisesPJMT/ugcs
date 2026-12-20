-- Configured MAVLink links (VEH-02/03), in the order the operator added them.
CREATE TABLE links (
  id       TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  config   TEXT NOT NULL            -- JSON LinkConfig
);

-- Vehicles heard on any link, kept for the roster and Welcome (VEH-01, GLB-02).
CREATE TABLE vehicles_seen (
  id        TEXT PRIMARY KEY,
  record    TEXT NOT NULL,          -- JSON VehicleRecord
  last_seen INTEGER NOT NULL
);
