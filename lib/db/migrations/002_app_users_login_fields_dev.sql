-- Explicit development-only migration. Never run the destructive seed script
-- against existing data or attach this migration to app startup/publish.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS pin_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS failed_login_attempts INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS app_users_email_login_unique
  ON public.app_users (lower(email)) WHERE email IS NOT NULL;

-- Retain the existing email UNIQUE constraint; no data or constraints are removed.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.app_users'::regclass AND conname = 'app_users_phone_key') THEN
    ALTER TABLE public.app_users ADD CONSTRAINT app_users_phone_key UNIQUE (phone);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.app_users'::regclass AND conname = 'app_users_failed_login_attempts_check') THEN
    ALTER TABLE public.app_users ADD CONSTRAINT app_users_failed_login_attempts_check CHECK (failed_login_attempts >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.app_users'::regclass AND conname = 'app_users_login_email_check') THEN
    ALTER TABLE public.app_users ADD CONSTRAINT app_users_login_email_check
      CHECK (email IS NULL OR (email = btrim(email) AND email <> ''));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.app_users'::regclass AND conname = 'app_users_login_phone_check') THEN
    ALTER TABLE public.app_users ADD CONSTRAINT app_users_login_phone_check
      CHECK (phone IS NULL OR (phone = btrim(phone) AND phone <> ''));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.app_users'::regclass AND conname = 'app_users_login_pin_check') THEN
    ALTER TABLE public.app_users ADD CONSTRAINT app_users_login_pin_check
      CHECK (pin_hash IS NULL OR (btrim(pin_hash) <> '' AND (email IS NOT NULL OR phone IS NOT NULL)));
  END IF;
END $$;

COMMIT;
