-- The Google connection (Search Console, Analytics, Ads), set up and changed from Workspace → Google, never from Vercel.
-- One row. Secrets are encrypted with ADMIN_ENCRYPTION_KEY (lib/crypto.ts) and never sent to the browser.
-- The crawl check history needs no table of its own: it is kept in daily_job_runs (migration 0011).
CREATE TABLE google_connection (
  id                     smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  -- How the workspace signs in to Google: 'oauth' (a Google account someone signs in with, switchable any time)
  -- or 'service_account' (a key file from Google Cloud).
  auth_mode              text NOT NULL DEFAULT 'oauth' CHECK (auth_mode IN ('oauth', 'service_account')),
  -- The Google Cloud OAuth client used for "Sign in with Google" here and for connecting Gmail in Mail.
  oauth_client_id        text,
  oauth_client_secret    text,          -- encrypted
  oauth_refresh_token    text,          -- encrypted
  oauth_account_email    text,
  oauth_scopes           text,
  oauth_connected_by     text,
  oauth_connected_at     timestamptz,
  service_account_key    text,          -- encrypted JSON key
  service_account_email  text,
  -- What to read and manage
  search_console_site    text,          -- 'sc-domain:pavanirealtyco.com' or 'https://www.pavanirealtyco.com/'
  ga4_property_id        text,          -- digits only
  ads_developer_token    text,          -- encrypted
  ads_customer_id        text,          -- digits only, the account the ads run in
  ads_login_customer_id  text,          -- digits only, the manager (MCC) account, when access is through one
  ads_api_version        text NOT NULL DEFAULT 'v26',
  updated_by             text,
  updated_at             timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON google_connection FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON google_connection TO pavani_app;
  END IF;
END $$;
