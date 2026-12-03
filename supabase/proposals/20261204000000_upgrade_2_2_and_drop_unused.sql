-- Cantólico 2.2: migrações pendentes + limpeza do schema "public". Ficheiro único.
-- Vive em proposals/ de propósito: nada o corre automaticamente.
--
-- ANTES DE CORRER
--   1. O código 2.2 tem de estar em produção. O código antigo (main) ainda usa
--      Account, VerificationToken, Session, chordsJson, abcBlocks e log_statistics,
--      e a migração das restrições únicas também pressupõe o 2.2.
--   2. Faz um backup do schema public e confirma que o ficheiro não está vazio:
--        pg_dump "<ligação Postgres da Supabase>" --schema=public --format=custom --file=public-antes-2.2.dump
--   3. Corre numa altura calma (a criação de índices bloqueia escritas por instantes).
--
-- COMO CORRER (SQL Editor da Supabase, ficheiro inteiro)
--   1.ª vez, com 'nao': aplica as migrações e ENSAIA a limpeza (faz e desfaz).
--      A tabela no fim mostra o que seria apagado, quantas linhas e o que ficaria.
--   2.ª vez, com 'sim' na linha abaixo: apaga mesmo. NÃO HÁ VOLTA sem o backup.
--   Pode correr-se várias vezes.
SELECT set_config('cantolico.apagar', 'nao', false);

-- =============================================================================
-- MIGRAÇÃO 20261202000000_add_stripe_webhook_events.sql
-- =============================================================================
-- Purpose: de-duplicate Stripe webhook deliveries (BIZ-012 / DB-019).
-- Compatibility: purely additive. The application works without this table
--   (src/lib/billing/webhook-events.ts ignores "relation does not exist").
-- Locking: creates a new table only.
-- Rollback: DROP TABLE public."StripeWebhookEvent";
-- Verify:  SELECT relrowsecurity FROM pg_class WHERE oid = 'public."StripeWebhookEvent"'::regclass;

CREATE TABLE IF NOT EXISTS public."StripeWebhookEvent" (
  "id" text PRIMARY KEY,
  "type" text NOT NULL,
  "processedAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public."StripeWebhookEvent" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."StripeWebhookEvent" FROM anon, authenticated;

-- =============================================================================
-- MIGRAÇÃO 20261202100000_add_rate_limits.sql
-- =============================================================================
-- Purpose: rate limiting shared by all serverless instances (SEC-015), used by
--   src/lib/rate-limit.ts.
-- Compatibility: purely additive. Until applied, the application uses a
--   per-instance in-memory limiter.
-- Locking: creates new objects only.
-- Rollback:
--   DROP FUNCTION public.consume_rate_limit(text, integer, integer, integer);
--   DROP TABLE public."RateLimitBucket";
-- Verify:
--   SELECT * FROM public.consume_rate_limit('verify', 2, 60, 1);  -- allowed, remaining 1
--   DELETE FROM public."RateLimitBucket" WHERE "key" = 'verify';
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public."RateLimitBucket"'::regclass;

BEGIN;

CREATE TABLE IF NOT EXISTS public."RateLimitBucket" (
  "key" text PRIMARY KEY,
  "count" integer NOT NULL,
  "resetAt" timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS "RateLimitBucket_resetAt_idx" ON public."RateLimitBucket" ("resetAt");

ALTER TABLE public."RateLimitBucket" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."RateLimitBucket" FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key text, p_limit integer, p_window_seconds integer, p_cost integer DEFAULT 1
) RETURNS TABLE (allowed boolean, remaining integer, retry_after integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  bucket public."RateLimitBucket"%ROWTYPE;
BEGIN
  -- Occasional cleanup keeps the table small without a scheduled job.
  IF random() < 0.01 THEN
    DELETE FROM public."RateLimitBucket" WHERE "resetAt" < now();
  END IF;

  INSERT INTO public."RateLimitBucket" AS b ("key", "count", "resetAt")
  VALUES (p_key, p_cost, now() + make_interval(secs => p_window_seconds))
  ON CONFLICT ("key") DO UPDATE SET
    "count" = CASE WHEN b."resetAt" <= now() THEN p_cost ELSE b."count" + p_cost END,
    "resetAt" = CASE WHEN b."resetAt" <= now() THEN now() + make_interval(secs => p_window_seconds) ELSE b."resetAt" END
  RETURNING b.* INTO bucket;

  RETURN QUERY SELECT
    bucket."count" <= p_limit,
    greatest(p_limit - bucket."count", 0),
    greatest(ceil(extract(epoch FROM bucket."resetAt" - now()))::integer, 1);
END $$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer, integer) TO service_role;

COMMIT;

-- =============================================================================
-- MIGRAÇÃO 20261202100100_add_transactional_functions.sql
-- =============================================================================
-- Purpose: make multi-step writes atomic (DB-008, BIZ-009, BIZ-018, BIZ-019):
--   playlist reorder, item removal, mass duplication, song deletion, un-hiding a
--   mass moment and replacing liturgical suggestions.
-- Compatibility: purely additive. The application falls back to non-transactional
--   statements while a function is missing. Assumes text ids for Playlist,
--   PlaylistItem and Song and uuid ids for Mass and MassItem, as in production
--   (checked below; the file aborts if not).
-- Locking: creates functions only. At run time each function locks only the
--   affected playlist, mass or rows.
-- Rollback:
--   DROP FUNCTION public.reorder_playlist_items(text, jsonb);
--   DROP FUNCTION public.remove_playlist_item(text, text);
--   DROP FUNCTION public.duplicate_mass(uuid, uuid, integer, text, text);
--   DROP FUNCTION public.unhide_mass_moment(uuid, text);
--   DROP FUNCTION public.delete_song(text, boolean);
--   DROP FUNCTION public.replace_liturgical_suggestions(uuid[], jsonb);
-- Verify:
--   SELECT proname, prosecdef FROM pg_proc WHERE proname IN ('reorder_playlist_items',
--     'remove_playlist_item','duplicate_mass','unhide_mass_moment','delete_song',
--     'replace_liturgical_suggestions');   -- six rows, prosecdef = false

BEGIN;

DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(table_name || '.' || column_name || ':' || data_type, ', ') INTO bad
  FROM information_schema.columns
  JOIN (VALUES
      ('Playlist','id','text'), ('PlaylistItem','id','text'), ('PlaylistItem','playlistId','text'),
      ('Song','id','text'), ('Mass','id','uuid'), ('MassItem','id','uuid'), ('MassItem','massId','uuid')
    ) AS expected(table_name, column_name, kind) USING (table_name, column_name)
  WHERE table_schema = 'public'
    AND replace(data_type, 'character varying', 'text') <> kind;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected id column types, adapt the functions first: %', bad;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.reorder_playlist_items(p_playlist_id text, p_items jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  expected integer := jsonb_array_length(p_items);
  updated integer;
BEGIN
  IF expected > 500 THEN RAISE EXCEPTION 'too many items'; END IF;
  PERFORM 1 FROM "Playlist" WHERE "id" = p_playlist_id FOR UPDATE;
  UPDATE "PlaylistItem" item SET "order" = (entry->>'order')::integer
    FROM jsonb_array_elements(p_items) entry
   WHERE item."id" = entry->>'id' AND item."playlistId" = p_playlist_id;
  GET DIAGNOSTICS updated = ROW_COUNT;
  IF updated <> expected THEN RAISE EXCEPTION 'unknown item ids'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.remove_playlist_item(p_playlist_id text, p_item_id text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM "Playlist" WHERE "id" = p_playlist_id FOR UPDATE;
  DELETE FROM "PlaylistItem" WHERE "id" = p_item_id AND "playlistId" = p_playlist_id;
  UPDATE "PlaylistItem" item SET "order" = ranked.position
    FROM (
      SELECT "id", row_number() OVER (ORDER BY "order", "id")::integer AS position
      FROM "PlaylistItem" WHERE "playlistId" = p_playlist_id
    ) ranked
   WHERE item."id" = ranked."id" AND item."order" <> ranked.position;
END $$;

-- jsonb_populate_record copies every column without assuming its type.
CREATE OR REPLACE FUNCTION public.duplicate_mass(
  p_source_id uuid, p_new_id uuid, p_user_id integer, p_name text, p_date text
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  INSERT INTO "Mass"
  SELECT (jsonb_populate_record(source, jsonb_build_object(
    'id', p_new_id, 'name', p_name, 'date', p_date, 'userId', p_user_id,
    'visibility', 'PRIVATE', 'createdAt', now(), 'updatedAt', now()))).*
  FROM "Mass" source WHERE source."id" = p_source_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'mass not found'; END IF;

  INSERT INTO "MassItem"
  SELECT (jsonb_populate_record(item, jsonb_build_object(
    'id', gen_random_uuid(), 'massId', p_new_id, 'addedById', p_user_id,
    'createdAt', now(), 'updatedAt', now()))).*
  FROM "MassItem" item WHERE item."massId" = p_source_id;
END $$;

CREATE OR REPLACE FUNCTION public.unhide_mass_moment(p_mass_id uuid, p_moment text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  UPDATE "Mass" SET "hiddenMoments" = array_remove("hiddenMoments", p_moment)
   WHERE "id" = p_mass_id AND p_moment = ANY("hiddenMoments");
$$;

CREATE OR REPLACE FUNCTION public.delete_song(p_song_id text, p_remove_mass_references boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM "Song" WHERE "id" = p_song_id FOR UPDATE;
  IF p_remove_mass_references THEN
    DELETE FROM "MassItem" WHERE "songId" = p_song_id;
    IF to_regclass('public."MassTemplateItem"') IS NOT NULL THEN
      EXECUTE 'DELETE FROM public."MassTemplateItem" WHERE "songId" = $1' USING p_song_id;
    END IF;
  ELSIF EXISTS (SELECT 1 FROM "MassItem" WHERE "songId" = p_song_id) THEN
    RAISE EXCEPTION 'song is used in masses';
  END IF;
  DELETE FROM "PlaylistItem" WHERE "songId" = p_song_id;
  IF to_regclass('public."Favorite"') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public."Favorite" WHERE "songId" = $1' USING p_song_id;
  END IF;
  DELETE FROM "Star" WHERE "songId" = p_song_id;
  UPDATE "Song" SET "currentVersionId" = NULL WHERE "id" = p_song_id;
  DELETE FROM "SongFile" WHERE "songVersionId" IN (SELECT "id" FROM "SongVersion" WHERE "songId" = p_song_id);
  DELETE FROM "SongVersion" WHERE "songId" = p_song_id;
  DELETE FROM "Song" WHERE "id" = p_song_id;
END $$;

CREATE OR REPLACE FUNCTION public.replace_liturgical_suggestions(p_day_ids uuid[], p_rows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  DELETE FROM "LiturgicalSuggestion" WHERE "calendarDayId" = ANY(p_day_ids);
  INSERT INTO "LiturgicalSuggestion"
    ("calendarDayId","celebrationDate","moment","songId","position","score","calendarHash","algorithmVersion")
  SELECT r."calendarDayId", r."celebrationDate", r."moment", r."songId", r."position", r."score", r."calendarHash", r."algorithmVersion"
  FROM jsonb_to_recordset(p_rows) AS r(
    "calendarDayId" uuid, "celebrationDate" date, "moment" text, "songId" text,
    "position" smallint, "score" numeric, "calendarHash" text, "algorithmVersion" integer);
END $$;

DO $$
DECLARE signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.reorder_playlist_items(text, jsonb)', 'public.remove_playlist_item(text, text)',
    'public.duplicate_mass(uuid, uuid, integer, text, text)', 'public.unhide_mass_moment(uuid, text)',
    'public.delete_song(text, boolean)', 'public.replace_liturgical_suggestions(uuid[], jsonb)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', signature);
  END LOOP;
END $$;

COMMIT;

-- =============================================================================
-- MIGRAÇÃO 20261202100200_add_invite_token_hash.sql
-- =============================================================================
-- Purpose: verify the whole invitation token, not only the membership id
--   (SEC-024, BIZ-010, DB-018). Stores a SHA-256 of the emailed token.
-- Compatibility: additive and nullable. Works before and after the code deploy.
--   Invitations without a hash are matched by id plus invited email, and expire
--   after 7 days.
-- Locking: ADD COLUMN (nullable, no default) is a brief ACCESS EXCLUSIVE lock
--   with no rewrite.
-- Rollback:
--   ALTER TABLE public."PlaylistMember" DROP COLUMN "inviteTokenHash";
--   ALTER TABLE public."MassMember" DROP COLUMN "inviteTokenHash";
-- Verify:
--   SELECT table_name FROM information_schema.columns
--    WHERE table_schema = 'public' AND column_name = 'inviteTokenHash';  -- two rows

BEGIN;
ALTER TABLE public."PlaylistMember" ADD COLUMN IF NOT EXISTS "inviteTokenHash" text;
ALTER TABLE public."MassMember" ADD COLUMN IF NOT EXISTS "inviteTokenHash" text;
COMMIT;

-- Ask PostgREST to pick up the new columns.
NOTIFY pgrst, 'reload schema';

-- =============================================================================
-- MIGRAÇÃO 20261202100400_add_indexes_and_updated_at.sql
-- =============================================================================
-- Purpose: indexes for the observed filters and orderings (DB-011, DB-021),
--   database-maintained "updatedAt" (DB-016), and a foreign key that makes
--   orphaned song files impossible (DB-004).
-- Compatibility: additive. The trigger overwrites application-supplied
--   "updatedAt" values with now().
-- Locking: each CREATE INDEX blocks writes on its table while building; CREATE
--   TRIGGER and ADD CONSTRAINT ... NOT VALID take brief locks. Run in a quiet
--   period, or run the indexes one by one with CONCURRENTLY outside a transaction.
-- Rollback: DROP INDEX <name>; DROP TRIGGER "<Table>_set_updated_at" ON public."<Table>";
--   DROP FUNCTION public.set_updated_at();
--   ALTER TABLE public."SongFile" DROP CONSTRAINT "SongFile_songVersionId_fkey";
-- Verify:
--   SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE '%\_idx';
--   SELECT tgname FROM pg_trigger WHERE tgname LIKE '%\_set_updated_at';
--   SELECT conname, convalidated FROM pg_constraint WHERE conname = 'SongFile_songVersionId_fkey';
-- Before running, check for orphans (must be 0 for VALIDATE to succeed):
--   SELECT count(*) FROM public."SongFile" f LEFT JOIN public."SongVersion" v ON v.id = f."songVersionId" WHERE v.id IS NULL;

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "Song_title_idx" ON public."Song" ("title");
CREATE INDEX IF NOT EXISTS "Song_title_trgm_idx" ON public."Song" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Song_createdAt_idx" ON public."Song" ("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "SongVersion_songId_idx" ON public."SongVersion" ("songId");
CREATE INDEX IF NOT EXISTS "SongFile_songVersionId_idx" ON public."SongFile" ("songVersionId");
-- The file cleanup columns do not exist in production; index them only if they ever do.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'SongFile' AND column_name = 'deletedAt') THEN
    CREATE INDEX IF NOT EXISTS "SongFile_deletedAt_idx" ON public."SongFile" ("deletedAt") WHERE "deletedAt" IS NOT NULL;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "Star_songId_idx" ON public."Star" ("songId");
CREATE INDEX IF NOT EXISTS "Playlist_userId_updatedAt_idx" ON public."Playlist" ("userId", "updatedAt" DESC);
CREATE INDEX IF NOT EXISTS "PlaylistItem_playlistId_order_idx" ON public."PlaylistItem" ("playlistId", "order");
CREATE INDEX IF NOT EXISTS "PlaylistItem_songId_idx" ON public."PlaylistItem" ("songId");
CREATE INDEX IF NOT EXISTS "Mass_userId_date_idx" ON public."Mass" ("userId", "date");
CREATE INDEX IF NOT EXISTS "Mass_visibility_date_idx" ON public."Mass" ("visibility", "date");
CREATE INDEX IF NOT EXISTS "MassItem_massId_moment_order_idx" ON public."MassItem" ("massId", "moment", "order");
CREATE INDEX IF NOT EXISTS "MassItem_songId_idx" ON public."MassItem" ("songId");
CREATE INDEX IF NOT EXISTS "MassMember_userEmail_idx" ON public."MassMember" ("userEmail");
CREATE INDEX IF NOT EXISTS "SongSubmission_status_createdAt_idx" ON public."SongSubmission" ("status", "createdAt" DESC);

CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW."updatedAt" := now(); RETURN NEW; END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['User','Song','SongVersion','Playlist','Mass','Banner','News','PartnerApiKey','LiturgicalCalendarDay'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = t AND column_name = 'updatedAt') THEN
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_set_updated_at', t);
      EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t || '_set_updated_at', t);
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN "updatedAt" SET DEFAULT now()', t);
    END IF;
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = 'public."SongFile"'::regclass AND a.attname = 'songVersionId'
  ) THEN
    ALTER TABLE public."SongFile" ADD CONSTRAINT "SongFile_songVersionId_fkey"
      FOREIGN KEY ("songVersionId") REFERENCES public."SongVersion"("id") ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

COMMIT;

-- Separate transaction: validation takes a weaker lock while scanning.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SongFile_songVersionId_fkey' AND NOT convalidated) THEN
    ALTER TABLE public."SongFile" VALIDATE CONSTRAINT "SongFile_songVersionId_fkey";
  END IF;
END $$;

-- =============================================================================
-- MIGRAÇÃO 20261202100300_add_unique_constraints.sql
-- =============================================================================
-- Purpose: enforce the uniqueness the application assumes (BIZ-022, DB-009, DB-017).
-- Compatibility: the application already handles unique violations (23505) for
--   song slugs, stars, playlist items and invitations. Deploy the code first.
--   Nothing is deleted: the file aborts if duplicates exist.
-- Locking: CREATE UNIQUE INDEX blocks writes (not reads) on that table while it
--   builds. For large tables run each statement alone with CONCURRENTLY, outside
--   a transaction, and drop any index left invalid.
-- Rollback:
--   DROP INDEX public."Song_slug_key", public."News_slug_key", public."Star_userId_songId_key",
--     public."PlaylistItem_playlistId_songId_key", public."PlaylistMember_playlistId_email_key",
--     public."User_clerkUserId_key";
-- Verify:
--   SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE '%\_key';
-- Inspect duplicates before running:
--   SELECT slug, count(*) FROM public."Song" GROUP BY 1 HAVING count(*) > 1;
--   SELECT "userId","songId",count(*) FROM public."Star" GROUP BY 1,2 HAVING count(*) > 1;
--   SELECT "playlistId","songId",count(*) FROM public."PlaylistItem" GROUP BY 1,2 HAVING count(*) > 1;
--   SELECT "playlistId",lower(btrim("userEmail")),count(*) FROM public."PlaylistMember" GROUP BY 1,2 HAVING count(*) > 1;
--   SELECT slug, count(*) FROM public."News" GROUP BY 1 HAVING count(*) > 1;
--   SELECT "clerkUserId", count(*) FROM public."User" WHERE "clerkUserId" IS NOT NULL GROUP BY 1 HAVING count(*) > 1;

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public."Song" WHERE slug IS NOT NULL GROUP BY slug HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM public."News" WHERE slug IS NOT NULL GROUP BY slug HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM public."Star" GROUP BY "userId", "songId" HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM public."PlaylistItem" GROUP BY "playlistId", "songId" HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM public."PlaylistMember" GROUP BY "playlistId", lower(btrim("userEmail")) HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM public."User" WHERE "clerkUserId" IS NOT NULL GROUP BY "clerkUserId" HAVING count(*) > 1)
  THEN
    RAISE EXCEPTION 'Duplicate rows exist. Run the queries in this file header and resolve them first.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Song_slug_key" ON public."Song" ("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "News_slug_key" ON public."News" ("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "Star_userId_songId_key" ON public."Star" ("userId", "songId");
CREATE UNIQUE INDEX IF NOT EXISTS "PlaylistItem_playlistId_songId_key" ON public."PlaylistItem" ("playlistId", "songId");
CREATE UNIQUE INDEX IF NOT EXISTS "PlaylistMember_playlistId_email_key" ON public."PlaylistMember" ("playlistId", lower(btrim("userEmail")));
CREATE UNIQUE INDEX IF NOT EXISTS "User_clerkUserId_key" ON public."User" ("clerkUserId");

COMMIT;

-- =============================================================================
-- LIMPEZA: objectos que o 2.2 já não usa. Só o schema public. Sem CASCADE: se
-- algo que fica depender do que se apaga, a limpeza inteira é anulada.
-- Rollback: apenas restaurando o backup, por exemplo para uma só tabela:
--   pg_restore --dbname="<ligação>" --table=missas public-antes-2.2.dump
-- =============================================================================
BEGIN;

DROP TABLE IF EXISTS pg_temp.cantolico_report;
CREATE TEMP TABLE cantolico_report (n serial, objeto text, linhas bigint, estado text);

DO $cleanup$
DECLARE
  apply boolean := coalesce(current_setting('cantolico.apagar', true), '') = 'sim';
  views text[] := ARRAY['log_statistics'];
  tables text[] := ARRAY[
    'MassTemplateItem', 'MassTemplate', 'Favorite',      -- nunca usadas (vazias)
    'Account', 'Session', 'VerificationToken',           -- login antigo (NextAuth); agora é o Clerk
    'security_alerts', 'system_logs',                    -- logging antigo
    'missas'];                                           -- horários antigos; a pesquisa usa o HoráriosMissas
  functions text[] := ARRAY[
    'get_padres_photos', 'get_my_email', 'get_my_role', 'get_my_user_id', 'get_user_by_email',
    'create_admin_user', 'insert_system_log', 'generate_daily_statistics',
    'clean_old_logs', 'cleanup_old_logs', 'cleanup_old_user_action_logs'];
  columns text[] := ARRAY[
    'User.passwordHash', 'User.bio', 'User.profileImage', 'User.updated_at', 'Song.updated_at',
    'SongVersion.chordsJson', 'SongVersion.abcBlocks', 'Banner.userId'];
  report jsonb := '[]';
  existing text[] := '{}';
  orphan_functions oid[];
  orphan_types oid[];
  blockers text;
  item record;
  name text;
  tbl text;
  col text;
  used_by text;
  total bigint;
BEGIN
  BEGIN
    FOREACH name IN ARRAY views LOOP
      IF to_regclass(format('public.%I', name)) IS NOT NULL THEN
        EXECUTE format('DROP VIEW public.%I', name);
        report := report || jsonb_build_object('o', 'vista ' || name, 'e', 'apagada');
      END IF;
    END LOOP;

    FOREACH name IN ARRAY tables LOOP
      IF to_regclass(format('public.%I', name)) IS NOT NULL THEN
        EXECUTE format('SELECT count(*) FROM public.%I', name) INTO total;
        existing := existing || format('public.%I', name);
        report := report || jsonb_build_object('o', 'tabela ' || name, 'l', total, 'e', 'apagada');
      END IF;
    END LOOP;

    -- Trigger functions and enum types that only the doomed tables use.
    SELECT coalesce(array_agg(DISTINCT t.tgfoid), '{}') INTO orphan_functions
    FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE NOT t.tgisinternal AND p.pronamespace = 'public'::regnamespace
      AND t.tgrelid = ANY (existing::regclass[]::oid[])
      AND NOT EXISTS (SELECT 1 FROM pg_trigger o WHERE o.tgfoid = t.tgfoid AND o.tgrelid <> ALL (existing::regclass[]::oid[]))
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e');

    SELECT coalesce(array_agg(DISTINCT y.oid), '{}') INTO orphan_types
    FROM pg_attribute a JOIN pg_type y ON y.oid = a.atttypid
    WHERE a.attrelid = ANY (existing::regclass[]::oid[]) AND a.attnum > 0 AND y.typtype = 'e'
      AND y.typnamespace = 'public'::regnamespace
      AND NOT EXISTS (SELECT 1 FROM pg_attribute o JOIN pg_class c ON c.oid = o.attrelid
                      WHERE o.atttypid IN (y.oid, y.typarray) AND NOT o.attisdropped
                        AND c.oid <> ALL (existing::regclass[]::oid[]));

    -- One statement, so foreign keys among these tables do not matter.
    IF cardinality(existing) > 0 THEN
      EXECUTE 'DROP TABLE ' || array_to_string(existing, ', ');
    END IF;

    FOR item IN
      SELECT p.oid::regprocedure::text AS signature FROM pg_proc p
      WHERE p.pronamespace = 'public'::regnamespace
        AND (p.proname = ANY (functions) OR p.oid = ANY (orphan_functions))
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
      ORDER BY 1
    LOOP
      BEGIN
        EXECUTE 'DROP FUNCTION ' || item.signature;
        report := report || jsonb_build_object('o', 'função ' || item.signature, 'e', 'apagada');
      EXCEPTION WHEN dependent_objects_still_exist THEN
        report := report || jsonb_build_object('o', 'função ' || item.signature, 'e', 'MANTIDA: ainda há políticas ou triggers que a usam');
      END;
    END LOOP;

    FOR item IN SELECT t.oid::regtype::text AS type_name FROM pg_type t WHERE t.oid = ANY (orphan_types) LOOP
      BEGIN
        EXECUTE 'DROP TYPE ' || item.type_name;
        report := report || jsonb_build_object('o', 'tipo ' || item.type_name, 'e', 'apagado');
      EXCEPTION WHEN dependent_objects_still_exist THEN
        report := report || jsonb_build_object('o', 'tipo ' || item.type_name, 'e', 'MANTIDO: ainda usado');
      END;
    END LOOP;

    -- Postgres does not track what function bodies mention, so look. delete_song
    -- is skipped: it only touches these tables when to_regclass finds them.
    SELECT string_agg(p.oid::regprocedure::text, ', ') INTO blockers
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname <> 'delete_song'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
      AND p.prosrc ~ '"(MassTemplateItem|MassTemplate|Favorite|Account|Session|VerificationToken)"|\m(security_alerts|system_logs|log_statistics|missas)\M';

    IF blockers IS NOT NULL THEN
      IF apply THEN
        RAISE EXCEPTION 'Limpeza anulada, nada foi apagado. Funções que ficam mas mencionam o que se ia apagar: %', blockers;
      END IF;
      report := report || jsonb_build_object('o', blockers, 'e', 'BLOQUEIA: função que fica menciona uma tabela a apagar');
    END IF;

    FOREACH name IN ARRAY columns LOOP
      tbl := split_part(name, '.', 1);
      col := split_part(name, '.', 2);
      CONTINUE WHEN NOT EXISTS (SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = tbl AND column_name = col);
      EXECUTE format('SELECT count(%I) FROM public.%I', col, tbl) INTO total;
      -- A trigger or function that writes the column would start failing.
      SELECT string_agg(p.oid::regprocedure::text, ', ') INTO used_by
      FROM pg_proc p
      WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~ ('\m' || col || '\M')
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
        AND (p.prosrc LIKE '%"' || tbl || '"%'
             OR EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgfoid = p.oid AND t.tgrelid = format('public.%I', tbl)::regclass));
      IF used_by IS NOT NULL THEN
        report := report || jsonb_build_object('o', 'coluna ' || name, 'l', total, 'e', 'MANTIDA: usada por ' || used_by);
        CONTINUE;
      END IF;
      BEGIN
        EXECUTE format('ALTER TABLE public.%I DROP COLUMN %I', tbl, col);
        report := report || jsonb_build_object('o', 'coluna ' || name, 'l', total, 'e', 'apagada');
      EXCEPTION WHEN dependent_objects_still_exist THEN
        report := report || jsonb_build_object('o', 'coluna ' || name, 'l', total, 'e', 'MANTIDA: há vistas ou políticas que dependem dela');
      END;
    END LOOP;

    IF NOT apply THEN
      RAISE EXCEPTION USING ERRCODE = 'CT001';
    END IF;
  EXCEPTION
    WHEN SQLSTATE 'CT001' THEN NULL; -- rehearsal: everything above is undone
    WHEN OTHERS THEN
      IF apply THEN RAISE; END IF;
      report := report || jsonb_build_object('o', 'limpeza', 'e', 'FALHARIA: ' || SQLERRM);
  END;

  INSERT INTO cantolico_report (objeto, linhas, estado)
  SELECT r->>'o', (r->>'l')::bigint,
         CASE WHEN apply THEN r->>'e' ELSE 'ENSAIO (nada apagado): ' || (r->>'e') END
  FROM jsonb_array_elements(report) AS r;
END $cleanup$;

NOTIFY pgrst, 'reload schema';

COMMIT;

SELECT objeto, linhas, estado FROM cantolico_report ORDER BY n;
