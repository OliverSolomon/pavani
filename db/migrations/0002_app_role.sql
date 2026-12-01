-- The website connects as pavani_app. It has no delete access to leads, no access to
-- neon_auth and none to schema_migrations. The owner role runs migrations.
--
-- Every later migration grants pavani_app its own tables the same way, inside
--   DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN ... END IF; END $$;
-- so migrations still run on a branch where the role has not been created.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pavani_app') THEN
    GRANT USAGE ON SCHEMA public TO pavani_app;
    REVOKE ALL ON leads, lead_events, lead_notes, rate_limits, admin_audit, schema_migrations FROM pavani_app;
    GRANT SELECT, INSERT, UPDATE ON leads, lead_events TO pavani_app;
    GRANT SELECT, INSERT ON lead_notes, admin_audit TO pavani_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limits TO pavani_app;
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'neon_auth') THEN
      REVOKE ALL ON SCHEMA neon_auth FROM pavani_app;
      REVOKE ALL ON ALL TABLES IN SCHEMA neon_auth FROM pavani_app;
    END IF;
  END IF;
END $$;
