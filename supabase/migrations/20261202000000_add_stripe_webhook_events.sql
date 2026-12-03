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
