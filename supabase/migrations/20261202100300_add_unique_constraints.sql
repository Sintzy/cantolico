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
