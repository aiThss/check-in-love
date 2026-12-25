ALTER TABLE piggy_jars ADD COLUMN momo_url TEXT;
ALTER TABLE piggy_contributions ADD COLUMN source TEXT NOT NULL DEFAULT 'manual';
