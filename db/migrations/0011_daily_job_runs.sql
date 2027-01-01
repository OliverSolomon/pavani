-- One row per daily scheduled job per Nairobi day (lib/cronJobs.ts). The scheduled run comes every 30 minutes;
-- claiming the day here makes a daily job (the crawl health check, the IndexNow catch-up) run once, never twice.
-- `result` keeps each day's report, so a crawl problem can be traced back to the day it started.
CREATE TABLE daily_job_runs (
  job    text NOT NULL,
  day    date NOT NULL,
  ran_at timestamptz NOT NULL DEFAULT now(),
  result jsonb,
  PRIMARY KEY (job, day)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    REVOKE ALL ON daily_job_runs FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON daily_job_runs TO pavani_app;
  END IF;
END $$;
