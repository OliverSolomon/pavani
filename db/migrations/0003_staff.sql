-- Staff access. Emails in ADMIN_EMAILS are always super admins and are not stored here,
-- so a bad edit in this table can never lock the owners out.

-- Custom groups. A member in a group gets the group's modules in place of the role's.
CREATE TABLE staff_groups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '',
  permissions text[] NOT NULL DEFAULT '{}',
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_users (
  email      text PRIMARY KEY CHECK (email = lower(email)),
  name       text,
  role       text NOT NULL CHECK (role IN ('super_admin', 'admin', 'sales', 'marketing')),
  group_id   uuid REFERENCES staff_groups (id) ON DELETE SET NULL,
  active     boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Profiles cover owners too, who are not rows in staff_users.
CREATE TABLE staff_profiles (
  email        text PRIMARY KEY CHECK (email = lower(email)),
  display_name text,
  title        text,
  phone        text,
  avatar_url   text,
  bio          text,
  notify_prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON staff_groups, staff_users, staff_profiles FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON staff_groups, staff_users, staff_profiles TO pavani_app;
  END IF;
END $$;
