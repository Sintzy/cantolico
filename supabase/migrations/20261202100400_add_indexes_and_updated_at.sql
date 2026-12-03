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
