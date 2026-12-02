-- PROPOSAL (SEC-027 / DB-009): not a migration; review before moving it to migrations/.
-- Purpose: make the free-plan limit (3 playlists, 3 masses) atomic. The application
--   counts and then inserts, so concurrent requests can exceed the limit.
-- Assumes: "Playlist"."userId" and "Mass"."userId" are integers referencing "User"."id"
--   [VERIFY], and mirrors src/lib/billing/premium-state.ts. Keep the two in step.
-- Behaviour: a request that loses the race fails with SQLSTATE P0001 (currently a 500).
-- Locking: CREATE TRIGGER takes SHARE ROW EXCLUSIVE briefly.
-- Rollback:
--   DROP TRIGGER IF EXISTS "Playlist_free_limit" ON public."Playlist";
--   DROP TRIGGER IF EXISTS "Mass_free_limit" ON public."Mass";
--   DROP FUNCTION IF EXISTS public.enforce_free_plan_limit();

BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_free_plan_limit() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  premium boolean;
  owned integer;
BEGIN
  -- Serialises inserts per user and table until the transaction ends.
  PERFORM pg_advisory_xact_lock(hashtext(TG_TABLE_NAME), NEW."userId");

  SELECT u."role"::text IN ('ADMIN', 'SUPER_ADMIN')
      OR (u."plan" = 'premium' AND (
            (u."premiumUntil" IS NULL AND u."planStatus" = 'active')
            OR u."premiumUntil" > now()))
    INTO premium
    FROM "User" u WHERE u."id" = NEW."userId";

  IF COALESCE(premium, false) THEN
    RETURN NEW;
  END IF;

  EXECUTE format('SELECT count(*) FROM public.%I WHERE "userId" = $1', TG_TABLE_NAME)
    INTO owned USING NEW."userId";

  IF owned >= 3 THEN
    RAISE EXCEPTION 'free plan limit reached' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "Playlist_free_limit" BEFORE INSERT ON public."Playlist"
  FOR EACH ROW EXECUTE FUNCTION public.enforce_free_plan_limit();
CREATE TRIGGER "Mass_free_limit" BEFORE INSERT ON public."Mass"
  FOR EACH ROW EXECUTE FUNCTION public.enforce_free_plan_limit();

COMMIT;
