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
