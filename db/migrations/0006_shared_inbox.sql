-- Shared inbox: links, photos, videos, documents and notes shared into the workspace
-- (from a phone's share sheet, by drag and drop or the Add sheet), grouped by property
-- or deal, and shared with other staff.
--
-- Who sees what (enforced in lib/inbox.ts, mirrored here where a constraint can help):
--   an item:  its owner, people it was shared with, people its group was shared with,
--             and the owner of its group;
--   a group:  its owner and people it was shared with.
-- Only owners delete, rename, move or share. Files live in R2; rows hold their keys.

CREATE TABLE inbox_collections (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner          text NOT NULL CHECK (owner = lower(owner)),
  name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  kind           text NOT NULL DEFAULT 'group' CHECK (kind IN ('group', 'property', 'deal')),
  property_id    text,
  property_title text,
  deal_ref       text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inbox_collections_owner_idx ON inbox_collections (owner, updated_at DESC);

CREATE TABLE inbox_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner         text NOT NULL CHECK (owner = lower(owner)),
  kind          text NOT NULL CHECK (kind IN ('link', 'image', 'video', 'audio', 'document', 'text')),
  title         text,
  text          text,
  -- Only web links: a javascript: or data: URL would run when a colleague opens it.
  url           text CHECK (url IS NULL OR url ~* '^https?://'),
  preview       jsonb NOT NULL DEFAULT '{}'::jsonb,
  file_key      text,
  file_name     text,
  mime          text,
  size          bigint CHECK (size IS NULL OR size >= 0),
  thumb_key     text,
  collection_id uuid REFERENCES inbox_collections (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inbox_items_owner_idx ON inbox_items (owner, created_at DESC);
CREATE INDEX inbox_items_collection_idx ON inbox_items (collection_id) WHERE collection_id IS NOT NULL;

-- Who else can see an item or a whole group. Exactly one of item_id and collection_id.
CREATE TABLE inbox_shares (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_id       uuid REFERENCES inbox_items (id) ON DELETE CASCADE,
  collection_id uuid REFERENCES inbox_collections (id) ON DELETE CASCADE,
  email         text NOT NULL CHECK (email = lower(email)),
  shared_by     text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((item_id IS NULL) <> (collection_id IS NULL))
);
CREATE UNIQUE INDEX inbox_shares_item_key ON inbox_shares (item_id, email) WHERE item_id IS NOT NULL;
CREATE UNIQUE INDEX inbox_shares_collection_key ON inbox_shares (collection_id, email) WHERE collection_id IS NOT NULL;
CREATE INDEX inbox_shares_email_idx ON inbox_shares (email);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON inbox_collections, inbox_items, inbox_shares FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON inbox_collections, inbox_items, inbox_shares TO pavani_app;
  END IF;
END $$;
