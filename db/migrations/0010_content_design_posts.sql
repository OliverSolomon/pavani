-- Content suite: large uploads to Sanity, the design studio and social posts.
-- Ported from KAARA (0003 content_posts and social_connections, 0004 upload_chunks
-- and designs, 0005 design versions and studio media). Co-editor sharing
-- (shared_items, kind 'content' or 'design') lives in the foundation's 0009.

-- Vercel limits one request to 4.5 MB, so large files arrive in parts and are
-- removed once assembled and sent to Sanity (app/api/admin/upload/chunk).
CREATE TABLE upload_chunks (
  upload_id  uuid NOT NULL,
  part       integer NOT NULL CHECK (part >= 0),
  data       bytea NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (upload_id, part)
);
CREATE INDEX upload_chunks_created_idx ON upload_chunks (created_at);

-- Flyers and social graphics made in /design-studio.
CREATE TABLE designs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL DEFAULT 'Untitled design',
  width         integer NOT NULL CHECK (width BETWEEN 16 AND 8000),
  height        integer NOT NULL CHECK (height BETWEEN 16 AND 8000),
  data          jsonb NOT NULL DEFAULT '{}'::jsonb,
  thumbnail_url text,
  source        text NOT NULL DEFAULT 'blank',
  created_by    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX designs_updated_idx ON designs (updated_at DESC);

CREATE TABLE design_versions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  design_id  uuid NOT NULL REFERENCES designs (id) ON DELETE CASCADE,
  label      text NOT NULL DEFAULT 'Version',
  name       text NOT NULL,
  width      integer NOT NULL,
  height     integer NOT NULL,
  pages      jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX design_versions_design_idx ON design_versions (design_id, created_at DESC);

-- Photos, videos and sounds uploaded inside the design studio.
CREATE TABLE studio_media (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mime         text NOT NULL,
  name         text,
  size         integer NOT NULL CHECK (size BETWEEN 1 AND 41943040),
  url          text,
  asset_id     text,
  created_by   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  finalized_at timestamptz
);
CREATE INDEX studio_media_created_idx ON studio_media (created_at DESC);

-- Social posts. Scheduled ones are published by /api/cron/run (lib/cronJobs.ts).
CREATE TABLE content_posts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title         text,
  body          text NOT NULL DEFAULT '',
  channels      text[] NOT NULL DEFAULT '{}',
  media         text[] NOT NULL DEFAULT '{}',
  variants      jsonb NOT NULL DEFAULT '{}'::jsonb,
  link_url      text,
  status        text NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft', 'scheduled', 'publishing', 'posted', 'failed', 'cancelled')),
  scheduled_for timestamptz,
  posted_at     timestamptz,
  results       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX content_posts_due_idx ON content_posts (status, scheduled_for);

-- One connected account per network. Tokens are encrypted with ADMIN_ENCRYPTION_KEY (lib/crypto.ts).
CREATE TABLE social_connections (
  channel          text PRIMARY KEY,
  account_id       text NOT NULL,
  account_name     text,
  access_token_enc text NOT NULL,
  connected_by     text NOT NULL,
  connected_at     timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON upload_chunks, designs, design_versions, studio_media, content_posts, social_connections FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON upload_chunks, designs, design_versions, studio_media, content_posts, social_connections TO pavani_app;
  END IF;
END $$;
