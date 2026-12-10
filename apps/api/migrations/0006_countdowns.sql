CREATE TABLE IF NOT EXISTS couple_countdowns (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  target_date TEXT NOT NULL,
  target_time TEXT,
  icon_emoji TEXT NOT NULL DEFAULT '🗓️',
  vn_place_id TEXT,
  note TEXT,
  reminded_d1_at TEXT,
  reminded_d0_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_couple_countdowns_couple_date
  ON couple_countdowns(couple_id, target_date);

CREATE TABLE IF NOT EXISTS countdown_checklist_items (
  id TEXT PRIMARY KEY,
  countdown_id TEXT NOT NULL REFERENCES couple_countdowns(id) ON DELETE CASCADE,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  done_by TEXT,
  done_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_countdown_checklist_countdown
  ON countdown_checklist_items(countdown_id, sort_order);
