import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getCachedClerkUser } from '@/lib/auth/clerk-api';
import { claimMetadata } from '@/lib/auth/identity';
import {
  hasModerationMetadata,
  isRestricted,
  isRestrictedMutation,
  readModerationState,
} from '@/lib/auth/moderation-state';
import { hasRole, parseRole } from '@/lib/auth/roles';
import { cacheControlOverride, hasSessionCookie, isIndexablePath } from '@/lib/cache-policy';
import { securityHeaders } from '@/lib/security-headers';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const SECURITY_HEADERS = securityHeaders({
  supabaseUrl,
  clerkPublishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
});

// Rotas que requerem autenticação
const isProtectedRoute = createRouteMatcher([
  '/studio(.*)',
  '/playlists/create(.*)',
  '/starred-songs(.*)',
]);

// Rotas admin (requerem role ADMIN ou REVIEWER)
const isAdminRoute = createRouteMatcher([
  '/admin(.*)',
  '/studio/review(.*)',
  '/logs(.*)',
]);

// Rotas exclusivas para ADMIN (não REVIEWER)
const isAdminOnlyRoute = createRouteMatcher([
  '/admin/dashboard(.*)',
]);

// Rotas públicas de auth (não redirecionar se já autenticado)
const isAuthRoute = createRouteMatcher([
  '/sign-in(.*)',
  '/sign-up(.*)',
]);

// Pages a banned account may still open
const isBannedExemptRoute = createRouteMatcher([
  '/banned(.*)',
  '/sign-out(.*)',
  '/terms(.*)',
  '/privacy-policy(.*)',
]);

function withSecurityHeaders(response: NextResponse): NextResponse {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
}

function redirectTo(url: URL, status?: number) {
  return withSecurityHeaders(NextResponse.redirect(url, status));
}

function deny(error: string, code: string, status: number) {
  return withSecurityHeaders(NextResponse.json({ error, code }, { status }));
}

/** Moderation state straight from Clerk (cached for a few seconds). Throws if Clerk is unreachable. */
async function fetchModeration(userId: string) {
  const user = await getCachedClerkUser(userId);
  return readModerationState(user?.public_metadata, !user || user.banned === true);
}

export default clerkMiddleware(async (auth, req: NextRequest) => {
  const url = req.nextUrl.clone();
  const pathname = url.pathname;

  // ==========================================
  // VERIFICAÇÕES DE AUTENTICAÇÃO CLERK
  // ==========================================

  const { userId, sessionClaims } = await auth();

  // The claims are only populated when the Clerk session token template includes
  // public metadata, so nothing here depends on them being present.
  const metadata = claimMetadata(sessionClaims);
  const userRole = parseRole(metadata?.role);

  if (userId && isRestrictedMutation(req.method, pathname)) {
    // The single enforcement point for bans and suspensions: it covers every API
    // route and server action. Clerk is asked directly; fail closed.
    try {
      const state = await fetchModeration(userId);
      if (isRestricted(state)) {
        return deny(
          state.status === 'BANNED' ? 'A tua conta está banida.' : 'A tua conta está suspensa.',
          state.status === 'BANNED' ? 'ACCOUNT_BANNED' : 'ACCOUNT_SUSPENDED',
          403,
        );
      }
    } catch (error) {
      console.error('[PROXY] Moderation check failed:', error instanceof Error ? error.message : 'unknown error');
      return deny('Não foi possível verificar a tua conta. Tenta novamente.', 'ACCOUNT_CHECK_FAILED', 503);
    }
  } else if (
    userId &&
    req.method === 'GET' &&
    req.headers.get('accept')?.includes('text/html') &&
    !pathname.startsWith('/api/') &&
    !isBannedExemptRoute(req) &&
    (!hasModerationMetadata(metadata) || readModerationState(metadata).status === 'BANNED')
  ) {
    // Page views: ask Clerk when the claims are missing or say "banned" (they may be stale).
    const state = await fetchModeration(userId).catch(() => readModerationState(metadata));
    if (state.status === 'BANNED') {
      url.pathname = '/banned';
      return redirectTo(url);
    }
  }

  // Redirecionar utilizadores autenticados que acedem a páginas de auth
  if (userId && isAuthRoute(req)) {
    url.pathname = '/';
    return redirectTo(url);
  }

  // Proteger rotas admin
  if (isAdminRoute(req)) {
    if (!userId) {
      url.pathname = '/sign-in';
      url.searchParams.set('redirect_url', pathname);
      return redirectTo(url);
    }

    // Early rejection only, when the claim is there. The layouts do the authoritative check.
    if (userRole && !hasRole(userRole, isAdminOnlyRoute(req) ? 'ADMIN' : 'REVIEWER')) {
      url.pathname = '/';
      return redirectTo(url);
    }
  }

  // Proteger rotas que requerem autenticação
  if (isProtectedRoute(req)) {
    if (!userId) {
      url.pathname = '/sign-in';
      url.searchParams.set('redirect_url', pathname);
      return redirectTo(url);
    }
  }

  // ==========================================
  // HEADERS SEO
  // ==========================================
  const response = NextResponse.next();

  const signedIn = Boolean(userId) || hasSessionCookie(req.cookies.getAll());
  const cacheControl = cacheControlOverride(pathname, req.method, signedIn);
  if (cacheControl) response.headers.set('Cache-Control', cacheControl);

  if (isIndexablePath(pathname)) {
    response.headers.set('X-Robots-Tag', 'index, follow, max-image-preview:large, max-snippet:-1');
  }

  return withSecurityHeaders(response);
});

export const config = {
  // vinext rejects Clerk's complex negative-lookahead matcher as ambiguous.
  // Match all paths; the middleware itself only applies guards to relevant routes.
  matcher: '/:path*',
};
