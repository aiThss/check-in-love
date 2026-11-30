CREATE TABLE IF NOT EXISTS couple_albums (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cover_checkin_id TEXT REFERENCES checkins(id) ON DELETE SET NULL,
  icon_id TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_couple_albums_couple
  ON couple_albums(couple_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_couple_albums_couple_name
  ON couple_albums(couple_id, name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS couple_album_items (
  album_id TEXT NOT NULL REFERENCES couple_albums(id) ON DELETE CASCADE,
  checkin_id TEXT NOT NULL REFERENCES checkins(id) ON DELETE CASCADE,
  added_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_at TEXT NOT NULL,
  PRIMARY KEY (album_id, checkin_id)
);

CREATE INDEX IF NOT EXISTS idx_couple_album_items_album_added
  ON couple_album_items(album_id, added_at DESC);

CREATE INDEX IF NOT EXISTS idx_couple_album_items_checkin
  ON couple_album_items(checkin_id);
