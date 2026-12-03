/**
 * Local development only: lets a Clerk *development* login act as the database
 * account with the same verified email, when the database is linked to the
 * production Clerk instance. Nothing is written to link them.
 *
 * Off unless every condition holds, so it cannot apply to a production build or
 * to production Clerk keys.
 */
export function devEmailMatchEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === 'development'
    && env.DEV_MATCH_USERS_BY_EMAIL === 'true'
    && Boolean(env.CLERK_SECRET_KEY?.startsWith('sk_test_'));
}
