-- Public showcase addresses must not reveal the unlisted NFC destination.
ALTER TABLE tap_profiles ADD COLUMN showcase_id TEXT;
UPDATE tap_profiles SET showcase_id=lower(hex(randomblob(16))) WHERE showcase_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tap_showcase_id_unique ON tap_profiles(showcase_id);
