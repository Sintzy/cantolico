-- Purpose: Cantólico Studio — version history of songs (SongRevision) and
--   changes proposed by users (SongSuggestion).
-- Compatibility: purely additive. Until it is applied, songs are edited as
--   before, no history is kept and suggestions answer "not available".
-- Locking: creates two new tables; the foreign keys take a brief lock on
--   Song and User.
-- Security: row level security is on with no policies, so only the server
--   (service role) can read or write.
-- Rollback:
--   DROP TABLE public."SongRevision";
--   DROP TABLE public."SongSuggestion";
-- Verify:
--   SELECT relname, relrowsecurity FROM pg_class
--   WHERE relname IN ('SongRevision','SongSuggestion');   -- two rows, true

BEGIN;

CREATE TABLE IF NOT EXISTS public."SongSuggestion" (
  "id"         text PRIMARY KEY,
  "songId"     text NOT NULL REFERENCES public."Song"("id") ON DELETE CASCADE,
  "authorId"   integer REFERENCES public."User"("id") ON DELETE SET NULL,
  "base"       jsonb NOT NULL,
  "proposed"   jsonb NOT NULL,
  "note"       text,
  "status"     text NOT NULL DEFAULT 'PENDING'
               CHECK ("status" IN ('PENDING','ACCEPTED','REJECTED','WITHDRAWN')),
  "reviewerId" integer REFERENCES public."User"("id") ON DELETE SET NULL,
  "reviewNote" text,
  "createdAt"  timestamptz NOT NULL DEFAULT now(),
  "reviewedAt" timestamptz
);

-- One open suggestion per person and song.
CREATE UNIQUE INDEX IF NOT EXISTS "SongSuggestion_one_pending"
  ON public."SongSuggestion" ("songId", "authorId") WHERE "status" = 'PENDING';
CREATE INDEX IF NOT EXISTS "SongSuggestion_status_createdAt"
  ON public."SongSuggestion" ("status", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "SongSuggestion_authorId"
  ON public."SongSuggestion" ("authorId", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS public."SongRevision" (
  "id"           text PRIMARY KEY,
  "songId"       text NOT NULL REFERENCES public."Song"("id") ON DELETE CASCADE,
  "number"       integer NOT NULL,
  "snapshot"     jsonb NOT NULL,
  "editorId"     integer REFERENCES public."User"("id") ON DELETE SET NULL,
  "approverId"   integer REFERENCES public."User"("id") ON DELETE SET NULL,
  "note"         text,
  "origin"       text NOT NULL
                 CHECK ("origin" IN ('original','edit','suggestion','restore','api','external')),
  "suggestionId" text REFERENCES public."SongSuggestion"("id") ON DELETE SET NULL,
  "createdAt"    timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("songId", "number")
);

CREATE INDEX IF NOT EXISTS "SongRevision_createdAt" ON public."SongRevision" ("createdAt" DESC);

ALTER TABLE public."SongSuggestion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."SongRevision" ENABLE ROW LEVEL SECURITY;

COMMIT;
