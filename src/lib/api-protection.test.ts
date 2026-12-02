import assert from 'node:assert/strict';
import test from 'node:test';
import { applySecurityHeaders, isAuthorizedOrigin } from './api-protection';
import { cacheControlOverride, hasSessionCookie } from './cache-policy';

const request = (headers: Record<string, string>) => ({ headers: new Headers({ 'user-agent': 'Mozilla/5.0', ...headers }) }) as any;

test('only exact origins and the serving origin are allowed', () => {
  assert.equal(isAuthorizedOrigin(request({ origin: 'https://cantolico.pt', host: 'cantolico.pt' })), true);
  assert.equal(isAuthorizedOrigin(request({ origin: 'http://localhost:4173', host: 'localhost:4173' })), true);
  assert.equal(isAuthorizedOrigin(request({ origin: 'https://evil.cantolico.pt', host: 'cantolico.pt' })), false);
  assert.equal(isAuthorizedOrigin(request({ referer: 'http://localhost:4173/musics', host: 'localhost:4173' })), true);
});

test('CORS never reflects a foreign origin', () => {
  const response = applySecurityHeaders(new Response(), request({ origin: 'https://evil.example', host: 'cantolico.pt' }));
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
});

test('only anonymous reads of the lists are briefly public; song pages are left to the framework', () => {
  assert.equal(hasSessionCookie([{ name: '__client_uat', value: '0' }]), false);
  assert.equal(hasSessionCookie([{ name: '__session_abc', value: 'x' }]), true);
  assert.equal(cacheControlOverride('/', 'GET', false), 'public, max-age=60, s-maxage=300');
  assert.equal(cacheControlOverride('/musics', 'GET', true), 'private, no-store');
  assert.equal(cacheControlOverride('/musics/ave-maria', 'GET', false), null);
  assert.equal(cacheControlOverride('/musics/ave-maria', 'GET', true), 'private, no-store');
  assert.equal(cacheControlOverride('/pricing', 'GET', false), null);
});
