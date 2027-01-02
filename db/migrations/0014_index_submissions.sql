-- Which public pages have been sent to search engines through IndexNow, and whether it worked (lib/indexnow.ts).
-- lib/promote.ts uses it to find listings and insights that went live but were never sent; those become an
-- "Indexing" to-do and a notification. Additive only. The first check records every page already
-- live as a baseline (via = 'baseline', marked by the row url = 'baseline:'), so existing listings never turn into a flood of to-dos.
CREATE TABLE IF NOT EXISTS index_submissions (
  url          text PRIMARY KEY,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  ok           boolean NOT NULL,
  status       integer,
  via          text NOT NULL DEFAULT 'indexnow'
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON index_submissions FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON index_submissions TO pavani_app;
  END IF;
END $$;
