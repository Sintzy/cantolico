/**
 * Minimal Clerk Backend API client. Every id is validated before it becomes part
 * of a URL. Safe to import from the proxy (no database or Node-only imports).
 */

const CLERK_API_BASE = 'https://api.clerk.com/v1';
const REQUEST_TIMEOUT_MS = 5_000;
const CACHE_TTL_MS = 5_000;
const CACHE_MAX_ENTRIES = 500;

export class ClerkApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ClerkApiError';
  }
}

export function isClerkUserId(value: unknown): value is string {
  return typeof value === 'string' && /^user_[A-Za-z0-9]{1,64}$/.test(value);
}

export function isClerkSessionId(value: unknown): value is string {
  return typeof value === 'string' && /^sess_[A-Za-z0-9]{1,64}$/.test(value);
}

function userPath(clerkUserId: string, suffix = ''): string {
  if (!isClerkUserId(clerkUserId)) throw new ClerkApiError('Invalid Clerk user id', 400);
  return `/users/${clerkUserId}${suffix}`;
}

function sessionPath(sessionId: string, suffix = ''): string {
  if (!isClerkSessionId(sessionId)) throw new ClerkApiError('Invalid Clerk session id', 400);
  return `/sessions/${sessionId}${suffix}`;
}

async function clerkRequest<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret) throw new ClerkApiError('CLERK_SECRET_KEY is not configured', 500);

  const response = await fetch(`${CLERK_API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: 'no-store',
  });

  if (!response.ok) {
    // Clerk error bodies can echo account data, so only the code is kept.
    const detail = await response.json().catch(() => null) as { errors?: Array<{ code?: string }> } | null;
    throw new ClerkApiError(
      `Clerk ${method} failed with ${response.status} ${detail?.errors?.[0]?.code ?? ''}`.trim(),
      response.status,
    );
  }

  return response.json() as Promise<T>;
}

export interface ClerkUserRecord {
  id: string;
  banned?: boolean;
  public_metadata?: Record<string, unknown>;
  private_metadata?: Record<string, unknown>;
  primary_email_address_id?: string | null;
  email_addresses?: Array<{ id: string; email_address: string; verification?: { status?: string } | null }>;
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
  [key: string]: unknown;
}

const cache = new Map<string, { expires: number; value: Promise<ClerkUserRecord | null> }>();

export function invalidateClerkUser(clerkUserId: string): void {
  cache.delete(clerkUserId);
}

/** Uncached read. Returns null when the user does not exist. */
export async function fetchClerkUser(clerkUserId: string): Promise<ClerkUserRecord | null> {
  try {
    return await clerkRequest<ClerkUserRecord>(userPath(clerkUserId));
  } catch (error) {
    if (error instanceof ClerkApiError && error.status === 404) return null;
    throw error;
  }
}

/** Read with a few seconds of caching, so one request does not call Clerk repeatedly. */
export function getCachedClerkUser(clerkUserId: string): Promise<ClerkUserRecord | null> {
  const now = Date.now();
  const hit = cache.get(clerkUserId);
  if (hit && hit.expires > now) return hit.value;

  const value = fetchClerkUser(clerkUserId);
  if (cache.size >= CACHE_MAX_ENTRIES) cache.clear();
  cache.set(clerkUserId, { expires: now + CACHE_TTL_MS, value });
  value.catch(() => cache.delete(clerkUserId));
  return value;
}

/** Deep-merges into publicMetadata; keys set to null are removed. */
export async function mergeClerkMetadata(
  clerkUserId: string,
  metadata: { publicMetadata?: Record<string, unknown>; privateMetadata?: Record<string, unknown> },
): Promise<void> {
  await clerkRequest(userPath(clerkUserId, '/metadata'), 'PATCH', {
    ...(metadata.publicMetadata ? { public_metadata: metadata.publicMetadata } : {}),
    ...(metadata.privateMetadata ? { private_metadata: metadata.privateMetadata } : {}),
  });
  invalidateClerkUser(clerkUserId);
}

export async function setClerkBan(clerkUserId: string, banned: boolean): Promise<void> {
  await clerkRequest(userPath(clerkUserId, banned ? '/ban' : '/unban'), 'POST');
  invalidateClerkUser(clerkUserId);
}

/** Idempotent: a user that is already gone counts as deleted. */
export async function deleteClerkUser(clerkUserId: string): Promise<void> {
  try {
    await clerkRequest(userPath(clerkUserId), 'DELETE');
  } catch (error) {
    if (!(error instanceof ClerkApiError && error.status === 404)) throw error;
  }
  invalidateClerkUser(clerkUserId);
}

export async function listClerkSessions(clerkUserId: string, activeOnly = false): Promise<any[]> {
  if (!isClerkUserId(clerkUserId)) throw new ClerkApiError('Invalid Clerk user id', 400);
  const query = `user_id=${clerkUserId}&limit=100${activeOnly ? '&status=active' : ''}`;
  const result = await clerkRequest<any>(`/sessions?${query}`);
  return Array.isArray(result) ? result : result?.data ?? [];
}

export function getClerkSessionRecord(sessionId: string): Promise<{ id: string; user_id: string }> {
  return clerkRequest(sessionPath(sessionId));
}

export async function revokeClerkSession(sessionId: string): Promise<void> {
  await clerkRequest(sessionPath(sessionId, '/revoke'), 'POST');
}

export function primaryVerifiedEmail(user: {
  primary_email_address_id?: string | null;
  email_addresses?: Array<{ id: string; email_address: string; verification?: { status?: string } | null }>;
}): string | null {
  const primary = user.email_addresses?.find(email => email.id === user.primary_email_address_id);
  return primary?.verification?.status === 'verified' ? primary.email_address.trim().toLowerCase() : null;
}
