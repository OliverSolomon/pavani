-- Staff invites by link, password reset links, access requests, and Google by service account only.

-- 1. Google: "Sign in with Google" (OAuth) is gone. Only the service account key connects Google, so the OAuth
--    client and any token saved for it are cleared. The columns stay, unused, so older code can never break on them.
UPDATE google_connection
   SET auth_mode = 'service_account',
       oauth_client_id = NULL, oauth_client_secret = NULL, oauth_refresh_token = NULL,
       oauth_account_email = NULL, oauth_scopes = NULL, oauth_connected_by = NULL, oauth_connected_at = NULL,
       updated_at = now();
ALTER TABLE google_connection ALTER COLUMN auth_mode SET DEFAULT 'service_account';

-- 2. Single-use links that let a person set their own password: 'invite' for someone just added, 'reset' for a new
--    link sent later. Only the SHA-256 of the token is stored; the token itself is in the link and nowhere else.
CREATE TABLE password_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  email      text NOT NULL CHECK (email = lower(email)),
  purpose    text NOT NULL CHECK (purpose IN ('invite', 'reset')),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_tokens_email_idx ON password_tokens (email, created_at DESC);

-- 3. Requests for access from the public page /admin/request-access. One pending request per email.
CREATE TABLE access_requests (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email      text NOT NULL CHECK (email = lower(email)),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  message    text NOT NULL DEFAULT '' CHECK (char_length(message) <= 500),
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  todo_id    uuid REFERENCES todos (id) ON DELETE SET NULL,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX access_requests_one_pending ON access_requests (email) WHERE status = 'pending';
CREATE INDEX access_requests_status_idx ON access_requests (status, created_at DESC);

-- 4. Logins without the auth service's admin API. pavani_app has no access to neon_auth (0002), so these two
--    functions run as the owner and do exactly one thing each.

-- Creates a password login for someone on the team who has none. An existing login is left untouched (its password
-- is never replaced here). Returns the login's user id.
CREATE FUNCTION staff_login_create(p_email text, p_name text, p_password_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_email text := lower(trim(p_email));
  v_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.staff_users WHERE email = v_email) THEN
    RAISE EXCEPTION 'Only people on the team get a login.';
  END IF;
  SELECT id INTO v_id FROM neon_auth."user" WHERE lower(email) = v_email;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;
  INSERT INTO neon_auth."user" (id, name, email, "emailVerified", role, banned, "createdAt", "updatedAt")
  VALUES (gen_random_uuid(), coalesce(nullif(trim(p_name), ''), v_email), v_email, false, 'user', false, now(), now())
  RETURNING id INTO v_id;
  INSERT INTO neon_auth.account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
  VALUES (gen_random_uuid(), v_id::text, 'credential', v_id, p_password_hash, now(), now());
  RETURN v_id;
END $$;

-- Redeems a set-password link: checks the token is unused and unexpired, marks it used, cancels the person's other
-- links, sets the new password and signs them out everywhere. Returns the email, or NULL when the link is not valid.
CREATE FUNCTION staff_password_redeem(p_token_hash text, p_password_hash text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_token public.password_tokens%ROWTYPE;
  v_user uuid;
BEGIN
  SELECT * INTO v_token FROM public.password_tokens
   WHERE token_hash = p_token_hash AND used_at IS NULL AND expires_at > now()
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT id INTO v_user FROM neon_auth."user" WHERE lower(email) = v_token.email;
  IF v_user IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE public.password_tokens SET used_at = now() WHERE id = v_token.id;
  UPDATE public.password_tokens SET used_at = now() WHERE email = v_token.email AND used_at IS NULL;
  UPDATE neon_auth.account SET password = p_password_hash, "updatedAt" = now()
   WHERE "userId" = v_user AND "providerId" = 'credential';
  IF NOT FOUND THEN
    INSERT INTO neon_auth.account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
    VALUES (gen_random_uuid(), v_user::text, 'credential', v_user, p_password_hash, now(), now());
  END IF;
  UPDATE neon_auth."user" SET "emailVerified" = true, "updatedAt" = now() WHERE id = v_user;
  DELETE FROM neon_auth.session WHERE "userId" = v_user;
  RETURN v_token.email;
END $$;

REVOKE ALL ON FUNCTION staff_login_create(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION staff_password_redeem(text, text) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON password_tokens, access_requests FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON password_tokens TO pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON access_requests TO pavani_app;
    GRANT EXECUTE ON FUNCTION staff_login_create(text, text, text) TO pavani_app;
    GRANT EXECUTE ON FUNCTION staff_password_redeem(text, text) TO pavani_app;
  END IF;
END $$;
