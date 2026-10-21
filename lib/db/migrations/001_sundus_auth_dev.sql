-- Explicit development-only additive migration. Never run via app startup.
BEGIN;
CREATE TABLE IF NOT EXISTS sundus_auth_accounts (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  identifier text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('owner','store_manager','store_staff','online_lead','online_agent')),
  store_id text,
  team text,
  active boolean NOT NULL DEFAULT true,
  pin_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role IN ('store_manager','store_staff') AND store_id IS NOT NULL AND team IS NULL)
    OR (role IN ('online_lead','online_agent') AND team IS NOT NULL AND store_id IS NULL)
    OR (role = 'owner' AND store_id IS NULL AND team IS NULL))
);
CREATE TABLE IF NOT EXISTS sundus_auth_links (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('invite','reset')),
  name text NOT NULL,
  identifier text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner','store_manager','store_staff','online_lead','online_agent')),
  store_id text,
  team text,
  user_id uuid REFERENCES sundus_auth_accounts(id) ON DELETE CASCADE,
  created_by uuid REFERENCES sundus_auth_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sundus_auth_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES sundus_auth_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sundus_auth_sessions_user ON sundus_auth_sessions(user_id);
CREATE TABLE IF NOT EXISTS sundus_auth_attempts (
  key text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz
);
COMMIT;
