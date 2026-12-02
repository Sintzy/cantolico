-- PROPOSED. Do not apply before the preconditions below are met.
--
-- Purpose: deny the anon and authenticated roles on every application table and
--   function (SEC-002, ARCH-008, DB-002, DB-003). No policy is created: only the
--   server, with the service-role key (which bypasses RLS), reads or writes.
-- Compatibility / preconditions:
--   1. The code that uses `adminSupabase` everywhere on the server is deployed.
--   2. Nothing reads tables with the anon key any more. Check with
--        grep -rnE "lib/supabase(-client)?['\"]|SUPABASE_ANON_KEY" src
--      Only src/lib/admin-song-file-upload.ts (token-scoped signed upload, which
--      needs no policy) may remain.
--   3. The current state has been captured with the queries below.
-- Locking: ENABLE ROW LEVEL SECURITY takes a brief ACCESS EXCLUSIVE lock per
--   table (metadata only). All in one transaction.
-- Rollback (restore only what the capture showed):
--   ALTER TABLE public."<table>" DISABLE ROW LEVEL SECURITY;
--   GRANT <captured privileges> ON public."<table>" TO anon, authenticated;
--   GRANT EXECUTE ON FUNCTION <captured signature> TO PUBLIC;
-- Capture before running:
--   SELECT c.relname, c.relkind, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
--    WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m') ORDER BY 1;
--   SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check FROM pg_policies
--    WHERE schemaname IN ('public','storage') ORDER BY 1,2;
--   SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants
--    WHERE table_schema = 'public' AND grantee IN ('anon','authenticated') ORDER BY 1,2;
--   SELECT id, public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = 'songs';
-- Verify after:
--   SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
--    WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT relrowsecurity;          -- no rows
--   SELECT * FROM information_schema.role_table_grants
--    WHERE table_schema = 'public' AND grantee IN ('anon','authenticated');                 -- no rows
--   SELECT policyname, tablename FROM pg_policies
--    WHERE schemaname = 'public' AND (roles && ARRAY['anon','authenticated','public']::name[]); -- review any row and DROP it
--   With the anon key: GET /rest/v1/User?select=email  must fail with 401/403.
-- Manual, in the Storage settings (policy names are not known to this repository):
--   drop every anon/authenticated policy on storage.objects for bucket 'songs' and keep the bucket private.
--   Optional hardening of the same bucket:
--     UPDATE storage.buckets SET file_size_limit = 52428800, allowed_mime_types = ARRAY[
--       'application/pdf','audio/mpeg','audio/wav','audio/ogg','audio/mp4','audio/aac',
--       'text/markdown','application/json'] WHERE id = 'songs';

BEGIN;

DO $$
DECLARE item record;
BEGIN
  FOR item IN
    SELECT c.relname, c.relkind FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e')
  LOOP
    IF item.relkind IN ('r', 'p') THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', item.relname);
    END IF;
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', item.relname);
  END LOOP;

  -- Application functions must not be callable with the public key either.
  FOR item IN
    SELECT p.oid::regprocedure::text AS signature FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', item.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', item.signature);
  END LOOP;
END $$;

-- Objects created later start closed too.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

COMMIT;
