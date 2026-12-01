-- In-app notifications. Phone push subscriptions arrive with the PWA work in 0005.
CREATE TABLE notifications (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipient  text NOT NULL,
  kind       text NOT NULL,
  title      text NOT NULL,
  body       text,
  link       text,
  actor      text,
  meta       jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_recipient_idx ON notifications (recipient, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (recipient) WHERE read_at IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON notifications FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON notifications TO pavani_app;
  END IF;
END $$;
