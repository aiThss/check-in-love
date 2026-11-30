CREATE TABLE IF NOT EXISTS checkin_venues (
  checkin_id TEXT PRIMARY KEY REFERENCES checkins(id) ON DELETE CASCADE,
  venue_id TEXT NOT NULL,
  venue_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
