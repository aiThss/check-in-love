ALTER TABLE chat_messages ADD COLUMN audio_url TEXT;
ALTER TABLE chat_messages ADD COLUMN audio_storage_path TEXT;
ALTER TABLE chat_messages ADD COLUMN audio_duration_ms INTEGER;
ALTER TABLE chat_messages ADD COLUMN audio_waveform_json TEXT;

ALTER TABLE checkins ADD COLUMN audio_url TEXT;
ALTER TABLE checkins ADD COLUMN audio_storage_path TEXT;
ALTER TABLE checkins ADD COLUMN audio_duration_ms INTEGER;
ALTER TABLE checkins ADD COLUMN audio_waveform_json TEXT;
