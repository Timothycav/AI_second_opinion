-- AIS-41 verification: no-op migration that proves auto-apply works on
-- deploy. If this row lands in drizzle.__drizzle_migrations without anyone
-- running `npm run db:migrate` by hand, scripts/deploy-migrate.mjs is wired
-- correctly on Vercel. Safe to run twice — DO $$ BEGIN ... END $$ is idempotent.
DO $$ BEGIN
  PERFORM 1;
END $$;
