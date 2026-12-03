/**
 * Route test harness: fake Clerk session and Backend API, in-memory database,
 * no network. Import it first, then load routes with `await import(...)`.
 * Needs `node --experimental-test-module-mocks`.
 */
import assert from 'node:assert/strict';
import net from 'node:net';
import { mock } from 'node:test';
import { createFakeSupabase, type FakeSupabase, type Row } from './fake-supabase';

export const ORIGIN = 'http://localhost:3000';

// Never inherit real configuration from the shell.
for (const key of Object.keys(process.env)) {
  if (/SUPABASE|CLERK|STRIPE|RESEND|LOKI|OTEL|CRON|TURNSTILE|CANTOLICO|DEV_MATCH/.test(key)) delete process.env[key];
}
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
  CLERK_SECRET_KEY: 'test-clerk-key',
  RESEND_API_KEY: 'test-resend-key',
  STRIPE_WEBHOOK_SECRET: 'test-webhook-secret',
  CRON_SECRET: 'test-cron-secret',
  NODE_ENV: 'test',
  MIN_LOG_LEVEL: 'error',
});

/** Anything that tries to reach a real service. */
export const networkAttempts: string[] = [];
net.Socket.prototype.connect = function connect(): never {
  networkAttempts.push('socket');
  throw new Error('Network access is disabled in tests');
};

interface ClerkAccount { id: string; banned: boolean; public_metadata: Row; email_addresses: Row[]; primary_email_address_id: string }
const clerkAccounts = new Map<string, ClerkAccount>();
export const clerkCalls: string[] = [];

/** The only host that answers is the fake Clerk Backend API. */
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const method = init?.method ?? 'GET';
  if (url.origin !== 'https://api.clerk.com') {
    networkAttempts.push(`${method} ${url.origin}`);
    throw new Error(`Network access is disabled in tests: ${url.origin}`);
  }
  if (url.pathname === '/v1/sessions') return Response.json([]);
  const [, id, action] = /^\/v1\/users\/(user_\w+)(?:\/(\w+))?$/.exec(url.pathname) ?? [];
  const account = clerkAccounts.get(id);
  if (!account) return Response.json({ errors: [{ code: 'resource_not_found' }] }, { status: 404 });
  if (method !== 'GET') clerkCalls.push(`${method} ${id}${action ? `/${action}` : ''}`);
  if (method === 'DELETE') clerkAccounts.delete(id);
  if (action === 'ban' || action === 'unban') account.banned = action === 'ban';
  if (action === 'metadata') {
    for (const [key, value] of Object.entries(JSON.parse(String(init?.body)).public_metadata ?? {})) {
      if (value === null) delete account.public_metadata[key];
      else account.public_metadata[key] = value;
    }
  }
  return Response.json(account);
}) as typeof fetch;

export let db: FakeSupabase = createFakeSupabase({});
const dbProxy = {
  from: (table: string) => db.from(table),
  rpc: (name: string) => db.rpc(name),
  get storage() { return db.storage; },
};

let signedIn: string | null = null;
export const sentEmails: Array<{ to: unknown; subject: string }> = [];

// `mock.module` is newer than the installed Node typings.
const mockModule = (specifier: string, namedExports: Record<string, unknown>) =>
  (mock as unknown as { module(name: string, options: object): void }).module(specifier, { namedExports });

mockModule('@clerk/nextjs/server', {
  auth: async () => ({ userId: signedIn, sessionClaims: signedIn ? {} : null }),
  clerkMiddleware: (handler: (auth: () => Promise<unknown>, request: unknown) => unknown) =>
    (request: unknown) => handler(async () => ({ userId: signedIn, sessionClaims: {} }), request),
  createRouteMatcher: (patterns: string[]) => {
    const matchers = patterns.map((pattern) => new RegExp(`^${pattern}$`));
    return (request: { nextUrl: URL }) => matchers.some((matcher) => matcher.test(request.nextUrl.pathname));
  },
});
mockModule('@/lib/supabase-admin', { adminSupabase: dbProxy, createAdminSupabaseClient: () => dbProxy });
mockModule('next/cache', { revalidatePath: () => {}, revalidateTag: () => {}, unstable_cache: (fn: unknown) => fn });
mockModule('resend', {
  Resend: class {
    emails = {
      send: async (email: { to: unknown; subject: string }) => {
        sentEmails.push(email);
        return { data: { id: 'email' }, error: null };
      },
    };
  },
});

/** The cast of accounts used by the route tests. */
export const PEOPLE = {
  user: { id: 1, role: 'USER' },
  reviewer: { id: 2, role: 'REVIEWER' },
  admin: { id: 3, role: 'ADMIN' },
  owner: { id: 4, role: 'USER' },
  editor: { id: 5, role: 'USER' },
  viewer: { id: 6, role: 'USER' },
  pending: { id: 7, role: 'USER' },
  trusted: { id: 8, role: 'TRUSTED' },
  superadmin: { id: 9, role: 'SUPER_ADMIN' },
  admin2: { id: 10, role: 'ADMIN' },
  banned: { id: 11, role: 'ADMIN' },
} as const;
export type Person = keyof typeof PEOPLE;
export const ANONYMOUS = null;

export const emailOf = (person: Person) => `${person}@example.test`;
const clerkIdOf = (person: Person) => `user_${person}`;
export const clerkAccount = (person: Person) => clerkAccounts.get(clerkIdOf(person));

export function signIn(person: Person | null) {
  signedIn = person && clerkIdOf(person);
}

const userRow = (person: Person): Row => ({
  id: PEOPLE[person].id,
  clerkUserId: clerkIdOf(person),
  email: emailOf(person),
  name: person,
  image: null,
  role: PEOPLE[person].role,
  emailVerified: '2026-01-01T00:00:00.000Z',
  plan: 'free',
  planStatus: 'inactive',
  premiumUntil: null,
  stripeCustomerId: null,
  stripeSubscriptionId: null,
});

/** Fresh database, accounts and session. Call before each test. */
export async function reset(seed: Record<string, Row[]> = {}, people: readonly Person[] = Object.keys(PEOPLE) as Person[]) {
  const { invalidateClerkUser } = await import('@/lib/auth/clerk-api');
  const { resetMemoryRateLimitsForTests } = await import('@/lib/rate-limit');
  resetMemoryRateLimitsForTests();
  clerkAccounts.clear();
  for (const person of Object.keys(PEOPLE) as Person[]) invalidateClerkUser(clerkIdOf(person));
  for (const person of people) {
    clerkAccounts.set(clerkIdOf(person), {
      id: clerkIdOf(person),
      banned: person === 'banned',
      public_metadata: { role: PEOPLE[person].role },
      email_addresses: [{ id: 'primary', email_address: emailOf(person), verification: { status: 'verified' } }],
      primary_email_address_id: 'primary',
    });
  }
  db = createFakeSupabase({ User: people.map(userRow), ...seed });
  signedIn = null;
  sentEmails.length = 0;
  clerkCalls.length = 0;
  networkAttempts.length = 0;
}

interface CallOptions {
  method?: string;
  body?: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
  params?: Record<string, string>;
}

type Handler = (request: any, context: any) => Response | Promise<Response>;

export async function buildRequest(path: string, options: CallOptions = {}) {
  const { NextRequest } = await import('next/server');
  const body = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  return new NextRequest(`${ORIGIN}${path}`, {
    method: options.method ?? 'GET',
    body,
    headers: {
      origin: ORIGIN,
      host: 'localhost:3000',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...options.headers,
    },
  });
}

/** Calls a route handler as `person` and returns the status and parsed body. */
export async function call(person: Person | null, handler: Handler, path: string, options: CallOptions = {}) {
  signIn(person);
  const response = await handler(await buildRequest(path, options), { params: Promise.resolve(options.params ?? {}) });
  const text = await response.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* plain text */ }
  return { status: response.status, data, headers: response.headers };
}

/** Runs a request that must be refused and must change nothing. */
export async function refused(status: number, person: Person | null, handler: Handler, path: string, options: CallOptions = {}) {
  const before = db.writes.length;
  const clerkBefore = clerkCalls.length;
  const result = await call(person, handler, path, options);
  const who = person ?? 'anonymous';
  assert.equal(result.status, status, `${who} ${options.method ?? 'GET'} ${path}: ${JSON.stringify(result.data)}`);
  assert.deepEqual(db.writes.slice(before), [], `${who} must not write`);
  assert.deepEqual(clerkCalls.slice(clerkBefore), [], `${who} must not change Clerk`);
  return result;
}

export function assertNoNetwork() {
  assert.deepEqual(networkAttempts, []);
}
