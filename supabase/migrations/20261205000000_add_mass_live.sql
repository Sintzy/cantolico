-- Purpose: following a celebration by QR code (src/lib/data/mass-live.ts). A row
--   exists while a Mass is being followed; deleting it kills the link.
-- Compatibility: purely additive. Until applied, the application says following
--   is not available yet.
-- Locking: creates a new table; the foreign key briefly locks "Mass".
-- Rollback:
--   DROP TABLE public."MassLive";
-- Verify:
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public."MassLive"'::regclass;

BEGIN;

CREATE TABLE IF NOT EXISTS public."MassLive" (
  "massId"    uuid PRIMARY KEY REFERENCES public."Mass"("id") ON DELETE CASCADE,
  "token"     text NOT NULL UNIQUE,
  -- The song being sung. No foreign key: removing it from the Mass must not end the session.
  "itemId"    uuid,
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public."MassLive" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."MassLive" FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."MassLive" TO service_role;

COMMIT;
