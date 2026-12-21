-- Close the public schema to Supabase's Data API roles.
--
-- Supabase puts a REST API in front of every project and gives it two roles to
-- act as: `anon`, for a request that carries the project's public key, and
-- `authenticated`, for one that carries a signed-in user's token. By default
-- every table created in `public` is granted to both in full, and row level
-- security is off -- so anyone who learns the project's address and its public
-- key can read and rewrite every table. This site never uses that API: it
-- reads and writes through Prisma, as the role that owns the tables.
--
-- Production was closed by hand on 2026-12-21. This migration is the same
-- change written down, so that a database rebuilt from these migrations on a
-- fresh Supabase project does not come up open again. On the production
-- database it finds nothing left to do.
--
-- It is one DO block, so it is one statement: all of it applies or none does.
DO $$
DECLARE
  api_role name;
  open_table name;
BEGIN
  -- Only Supabase has these roles. On any other Postgres -- the local Docker
  -- database, a rehearsal copy -- there is no door to close, and naming a role
  -- that does not exist would fail the migration.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) THEN
    RAISE NOTICE 'No Supabase API roles in this database; nothing to close.';
    RETURN;
  END IF;

  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    -- What exists today.
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', api_role);

    -- What a later migration creates. Default privileges belong to the role
    -- that creates the object, and with no FOR ROLE this changes them for the
    -- role running this migration -- the one that will run the next.
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', api_role);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', api_role);
  END LOOP;

  -- A second lock on the same door. With row level security on and no policy
  -- written, a role that is not the table's owner sees no rows even if a grant
  -- is one day handed back by mistake. The owner is not subject to it, so
  -- Prisma is unaffected. Tables that already have it are skipped, which is
  -- why this takes no lock at all on a database that is already closed.
  FOR open_table IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', open_table);
  END LOOP;
END
$$;
