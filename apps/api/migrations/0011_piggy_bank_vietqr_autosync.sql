CREATE TABLE IF NOT EXISTS piggy_bank_settings (
  couple_id TEXT PRIMARY KEY REFERENCES couples(id) ON DELETE CASCADE,
  bank_bin TEXT,
  bank_code TEXT,
  bank_name TEXT,
  account_number TEXT,
  account_name TEXT,
  transfer_prefix TEXT NOT NULL DEFAULT 'HEO',
  strict_prefix INTEGER NOT NULL DEFAULT 1,
  default_jar_id TEXT,
  member_hints_json TEXT,
  webhook_enabled INTEGER NOT NULL DEFAULT 0,
  webhook_token TEXT UNIQUE,
  webhook_secret TEXT,
  android_noti_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_piggy_bank_settings_webhook_token
  ON piggy_bank_settings(webhook_token);

ALTER TABLE piggy_jars ADD COLUMN jar_code TEXT;
ALTER TABLE piggy_jars ADD COLUMN bank_bin TEXT;
ALTER TABLE piggy_jars ADD COLUMN bank_code TEXT;
ALTER TABLE piggy_jars ADD COLUMN bank_name TEXT;
ALTER TABLE piggy_jars ADD COLUMN account_number TEXT;
ALTER TABLE piggy_jars ADD COLUMN account_name TEXT;

ALTER TABLE piggy_contributions ADD COLUMN external_tx_id TEXT;
ALTER TABLE piggy_contributions ADD COLUMN transfer_ref TEXT;
ALTER TABLE piggy_contributions ADD COLUMN raw_bank_gateway TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_piggy_contrib_dedup
  ON piggy_contributions(couple_id, external_tx_id)
  WHERE external_tx_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS piggy_sync_events (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_tx_id TEXT,
  amount INTEGER,
  memo_preview TEXT,
  status TEXT NOT NULL,
  jar_id TEXT,
  contribution_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_piggy_sync_events_couple
  ON piggy_sync_events(couple_id, created_at DESC);
