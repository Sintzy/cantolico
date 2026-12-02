/**
 * Security headers applied by the proxy (production runs vinext, so this is the
 * one place that covers every dynamic response).
 *
 * Only directives that cannot break a legitimate resource load are enforced. The
 * full policy ships as Report-Only until it has been observed in production.
 */

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** The Clerk Frontend API host is encoded in the publishable key. */
export function clerkFrontendOrigin(publishableKey: string | undefined): string | null {
  const encoded = publishableKey?.split('_')[2];
  if (!encoded) return null;
  try {
    const host = atob(encoded).replace(/\$$/, '');
    return /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : null;
  } catch {
    return null;
  }
}

export interface SecurityHeaderConfig {
  supabaseUrl?: string;
  clerkPublishableKey?: string;
}

const FORM_ACTION = ["'self'", 'https://*.clerk.accounts.dev', 'https://clerk.cantolico.pt', 'https://checkout.stripe.com', 'https://billing.stripe.com'];

function formActions(config: SecurityHeaderConfig): string[] {
  const clerk = clerkFrontendOrigin(config.clerkPublishableKey);
  return clerk && !FORM_ACTION.includes(clerk) ? [...FORM_ACTION, clerk] : FORM_ACTION;
}

export function enforcedCsp(config: SecurityHeaderConfig): string {
  return [
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${formActions(config).join(' ')}`,
  ].join('; ');
}

export function reportOnlyCsp(config: SecurityHeaderConfig): string {
  const supabase = originOf(config.supabaseUrl);
  const clerk = [clerkFrontendOrigin(config.clerkPublishableKey), 'https://*.clerk.accounts.dev', 'https://clerk.cantolico.pt'];
  // Public assets are served from this storage host (see lib/site-images.ts).
  const storage = [supabase, 'https://truenas-scale.fold-pence.ts.net', 'https://*.supabase.co'];
  const analytics = ['https://analytics.avelentis.me', 'https://va.vercel-scripts.com'];
  const turnstile = 'https://challenges.cloudflare.com';

  const directives: Record<string, Array<string | null>> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", ...clerk, turnstile, 'https://js.stripe.com', ...analytics, 'https://cdn.jsdelivr.net'],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://maxcdn.bootstrapcdn.com', 'https://cdn.jsdelivr.net'],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://maxcdn.bootstrapcdn.com'],
    // Cover images, Google and Clerk avatars come from arbitrary https hosts.
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'media-src': ["'self'", 'blob:', ...storage],
    'connect-src': [
      "'self'", ...clerk, ...storage, ...analytics, turnstile,
      'https://clerk-telemetry.com', 'https://api.stripe.com', 'https://vitals.vercel-insights.com', 'https://liturgia.up.railway.app',
    ],
    'frame-src': [
      "'self'", 'blob:', ...storage, ...clerk, turnstile,
      'https://js.stripe.com', 'https://hooks.stripe.com', 'https://checkout.stripe.com',
      'https://www.youtube-nocookie.com', 'https://open.spotify.com',
    ],
    'worker-src': ["'self'", 'blob:'],
    'frame-ancestors': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': formActions(config),
  };

  return Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values.filter(Boolean))].join(' ')}`)
    .join('; ');
}

export function securityHeaders(config: SecurityHeaderConfig): Record<string, string> {
  return {
    'Content-Security-Policy': enforcedCsp(config),
    'Content-Security-Policy-Report-Only': reportOnlyCsp(config),
    'Strict-Transport-Security': 'max-age=63072000',
    'Permissions-Policy': 'camera=(), microphone=(), usb=(), geolocation=(self), screen-wake-lock=(self)',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
}
