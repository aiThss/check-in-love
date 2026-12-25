CREATE TABLE IF NOT EXISTS piggy_jars (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🐷',
  target_amount INTEGER NOT NULL,
  countdown_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_piggy_jars_couple
  ON piggy_jars(couple_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS piggy_contributions (
  id TEXT PRIMARY KEY,
  jar_id TEXT NOT NULL REFERENCES piggy_jars(id) ON DELETE CASCADE,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_piggy_contributions_jar
  ON piggy_contributions(jar_id, created_at DESC);

CREATE TABLE IF NOT EXISTS piggy_expenses (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  paid_by TEXT NOT NULL,
  title TEXT NOT NULL,
  venue_id TEXT,
  venue_name TEXT,
  amount INTEGER NOT NULL,
  mode TEXT NOT NULL DEFAULT 'treat',
  expense_date TEXT NOT NULL,
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_piggy_expenses_couple_date
  ON piggy_expenses(couple_id, created_at DESC);
