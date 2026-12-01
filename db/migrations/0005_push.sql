-- Phone push: one row per device a person turned notifications on for.
-- The endpoint is the browser's push URL; p256dh and auth encrypt the payload for that device.
-- lib/notify.ts deletes a row when the push service answers 404 or 410 (the browser dropped it).
CREATE TABLE push_subscriptions (
  endpoint     text PRIMARY KEY,
  email        text NOT NULL CHECK (email = lower(email)),
  p256dh       text NOT NULL,
  auth         text NOT NULL,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX push_subscriptions_email_idx ON push_subscriptions (email);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON push_subscriptions FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO pavani_app;
  END IF;
END $$;
