-- KAARA parity: shared mailboxes, the WhatsApp Business inbox, co-editor sharing and the guest role.

-- Shared mailboxes. Passwords and OAuth refresh tokens are stored only encrypted (ADMIN_ENCRYPTION_KEY).
CREATE TABLE mail_accounts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label        text NOT NULL,
  email        text NOT NULL UNIQUE,
  username     text NOT NULL,
  password_enc text NOT NULL,
  auth_type    text NOT NULL DEFAULT 'password' CHECK (auth_type IN ('password', 'google', 'microsoft')),
  imap_host    text NOT NULL,
  imap_port    integer NOT NULL,
  imap_secure  boolean NOT NULL DEFAULT true,
  smtp_host    text NOT NULL,
  smtp_port    integer NOT NULL,
  smtp_secure  boolean NOT NULL DEFAULT true,
  connected_by text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mail_snippets (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  body_html  text NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mail_settings (
  admin_email    text PRIMARY KEY,
  signature_html text NOT NULL DEFAULT '',
  undo_seconds   integer NOT NULL DEFAULT 10 CHECK (undo_seconds IN (0, 5, 10, 20, 30)),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- WhatsApp Business messages, in and out. Inbound numbers come only from people who chose to message us.
CREATE TABLE whatsapp_messages (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  wa_message_id text NOT NULL UNIQUE,
  lead_id       uuid REFERENCES leads (id) ON DELETE CASCADE,
  direction     text NOT NULL CHECK (direction IN ('in', 'out')),
  phone_digits  text NOT NULL,
  message_type  text NOT NULL DEFAULT 'text',
  body          text,
  ref           text,
  sent_by       text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_messages_lead_idx ON whatsapp_messages (lead_id, created_at DESC);

-- Guests can open only what is shared with them.
ALTER TABLE staff_users DROP CONSTRAINT staff_users_role_check;
ALTER TABLE staff_users ADD CONSTRAINT staff_users_role_check
  CHECK (role IN ('super_admin', 'admin', 'sales', 'marketing', 'guest'));

-- Co-editors: one person invited to one item. Content ids are "<sanityType>:<docId>", designs use designs.id.
CREATE TABLE shared_items (
  kind       text NOT NULL CHECK (kind IN ('content', 'design')),
  item_id    text NOT NULL,
  email      text NOT NULL CHECK (email = lower(email)),
  title      text NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, item_id, email)
);
CREATE INDEX shared_items_email_idx ON shared_items (email, created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON mail_accounts, mail_snippets, mail_settings, whatsapp_messages, shared_items FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON mail_accounts, mail_snippets, mail_settings, shared_items TO pavani_app;
    -- Messages are a record: the site can add them and link them to a lead, never edit or delete them.
    GRANT SELECT, INSERT ON whatsapp_messages TO pavani_app;
    GRANT UPDATE (lead_id) ON whatsapp_messages TO pavani_app;
  END IF;
END $$;
