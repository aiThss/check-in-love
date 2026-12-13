-- Add user saved location fields so @boi AI can answer weather & dining recommendations accurately
ALTER TABLE users ADD COLUMN location_name TEXT;
ALTER TABLE users ADD COLUMN location_lat REAL;
ALTER TABLE users ADD COLUMN location_lon REAL;
