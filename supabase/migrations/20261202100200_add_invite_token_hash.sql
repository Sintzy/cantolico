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
