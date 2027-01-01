-- Keys for integrations (WhatsApp Business, email sending) set from Workspace → Integrations instead of the hosting
-- settings. Secret values are encrypted with ADMIN_ENCRYPTION_KEY; the environment variable of the same name is the
-- fallback, so nothing changes until someone saves a value here.
CREATE TABLE IF NOT EXISTS integration_secrets (
  name        text PRIMARY KEY,
  value       text NOT NULL,
  secret      boolean NOT NULL DEFAULT true,
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON integration_secrets FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON integration_secrets TO pavani_app;
  END IF;
END $$;
