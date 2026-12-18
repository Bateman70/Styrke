CREATE TABLE IF NOT EXISTS workout_sync (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
