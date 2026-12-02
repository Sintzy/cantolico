/** Decides whether a page response may be stored by shared caches. */

export function hasSessionCookie(cookies: Array<{ name: string; value: string }>): boolean {
  return cookies.some(({ name, value }) =>
    (name.startsWith('__session') && value !== '') ||
    (name.startsWith('__client_uat') && value !== '' && value !== '0'));
}

/** Pages search engines should index: home, the catalogue and song pages. */
export function isIndexablePath(pathname: string): boolean {
  if (pathname === '/' || pathname === '/musics') return true;
  return pathname.startsWith('/musics/') && !pathname.startsWith('/musics/create') && !/\/edit(\/|$)/.test(pathname);
}

/** A few minutes at most: these lists revalidate every 5-10 minutes. */
const LIST_CACHE = 'public, max-age=60, s-maxage=300';

/**
 * The `Cache-Control` the proxy imposes, or null to leave it to the framework.
 * Song pages are never made public here: they embed signed file URLs that expire.
 */
export function cacheControlOverride(pathname: string, method: string, signedIn: boolean): string | null {
  if (pathname !== '/' && pathname !== '/musics' && !pathname.startsWith('/musics/')) return null;
  if (signedIn || (method !== 'GET' && method !== 'HEAD')) return 'private, no-store';
  return pathname === '/' || pathname === '/musics' ? LIST_CACHE : null;
}
