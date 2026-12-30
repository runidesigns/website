-- Apply to a dedicated preview D1 database before enabling Connect submissions.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS tap_addresses (
 slug TEXT PRIMARY KEY, quote_id TEXT UNIQUE NOT NULL, owner_email TEXT NOT NULL, reserved_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tap_profiles (
 slug TEXT PRIMARY KEY REFERENCES tap_addresses(slug), content_json TEXT, image_key TEXT,
 membership_status TEXT NOT NULL DEFAULT 'pending' CHECK(membership_status IN ('pending','active','canceling','grace','expired')),
 visibility_override TEXT NOT NULL DEFAULT 'auto' CHECK(visibility_override IN ('auto','active','inactive')),
 grace_visible INTEGER NOT NULL DEFAULT 0 CHECK(grace_visible IN (0,1)), paid_until TEXT, grace_until TEXT, expired_at TEXT,
 showcase_approved INTEGER NOT NULL DEFAULT 0 CHECK(showcase_approved IN (0,1)),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tap_audit (
 id TEXT PRIMARY KEY, slug TEXT REFERENCES tap_addresses(slug), actor TEXT NOT NULL, action TEXT NOT NULL, details TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tap_orders (
 id TEXT PRIMARY KEY, slug TEXT REFERENCES tap_addresses(slug), owner_email TEXT NOT NULL, quote_key TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tap_owner ON tap_addresses(owner_email);
CREATE TRIGGER IF NOT EXISTS tap_address_immutable BEFORE UPDATE OF slug ON tap_addresses BEGIN SELECT RAISE(ABORT,'Permanent address'); END;
CREATE TRIGGER IF NOT EXISTS tap_address_no_recycle BEFORE DELETE ON tap_addresses BEGIN SELECT RAISE(ABORT,'Permanent address'); END;
