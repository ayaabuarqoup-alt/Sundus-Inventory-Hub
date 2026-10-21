-- Explicit additive development migration. Original business tables are preserved.
BEGIN;
ALTER TABLE sundus_auth_accounts ADD COLUMN IF NOT EXISTS legacy_user_id integer UNIQUE REFERENCES app_users(user_id);
CREATE TABLE IF NOT EXISTS sundus_live_state (
  id integer PRIMARY KEY CHECK(id=1),
  revision integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
INSERT INTO sundus_live_state(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS sundus_live_requests (
  request_id uuid PRIMARY KEY,
  actor uuid NOT NULL REFERENCES sundus_auth_accounts(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
