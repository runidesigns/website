-- Apply after 0001. No production data or payment keys are included.
ALTER TABLE tap_profiles ADD COLUMN activated_at TEXT;
ALTER TABLE tap_profiles ADD COLUMN cycle TEXT CHECK(cycle IN ('monthly','annual'));
ALTER TABLE tap_profiles ADD COLUMN update_period_start TEXT;
ALTER TABLE tap_profiles ADD COLUMN update_period_end TEXT;
ALTER TABLE tap_profiles ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE tap_profiles ADD COLUMN stripe_subscription_id TEXT;
ALTER TABLE tap_profiles ADD COLUMN cancel_at_period_end INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tap_orders ADD COLUMN kind TEXT NOT NULL DEFAULT 'initial';
ALTER TABLE tap_orders ADD COLUMN amount_cents INTEGER;
ALTER TABLE tap_orders ADD COLUMN currency TEXT NOT NULL DEFAULT 'usd';
ALTER TABLE tap_orders ADD COLUMN design_id TEXT;
ALTER TABLE tap_orders ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tap_orders ADD COLUMN approved_at TEXT;
ALTER TABLE tap_orders ADD COLUMN payment_id TEXT;
ALTER TABLE tap_orders ADD COLUMN updated_at TEXT;
CREATE TABLE IF NOT EXISTS tap_designs (
 id TEXT PRIMARY KEY, slug TEXT NOT NULL REFERENCES tap_addresses(slug), original_order_id TEXT NOT NULL REFERENCES tap_orders(id), 
 front_key TEXT NOT NULL, back_key TEXT NOT NULL, artwork_key TEXT, approved_at TEXT NOT NULL, destination TEXT NOT NULL, description TEXT
);
CREATE TRIGGER IF NOT EXISTS tap_design_immutable BEFORE UPDATE ON tap_designs BEGIN SELECT RAISE(ABORT,'Approved design immutable'); END;
CREATE TABLE IF NOT EXISTS tap_requests (
 id TEXT PRIMARY KEY, slug TEXT NOT NULL REFERENCES tap_addresses(slug), owner_email TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('update','support','redesign')),
 details TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'submitted', charge_cents INTEGER, completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tap_notice_outbox (
 id TEXT PRIMARY KEY, slug TEXT NOT NULL REFERENCES tap_addresses(slug), recipient TEXT NOT NULL, kind TEXT NOT NULL, due_at TEXT NOT NULL, sent_at TEXT, created_at TEXT NOT NULL,
 UNIQUE(slug,recipient,kind,due_at)
);
CREATE TABLE IF NOT EXISTS tap_stripe_events(id TEXT PRIMARY KEY, processed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tap_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
INSERT OR IGNORE INTO tap_settings VALUES('grace_visible','0'),('grace_enabled','1'),('admin_reminders','1'),('customer_reminders','1');
CREATE INDEX IF NOT EXISTS tap_orders_owner ON tap_orders(owner_email);
CREATE INDEX IF NOT EXISTS tap_requests_owner ON tap_requests(owner_email);
CREATE INDEX IF NOT EXISTS tap_requests_period ON tap_requests(slug,completed_at);
