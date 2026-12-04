import { assertNoNetwork, call, clerkAccount, db, refused, reset, ANONYMOUS, PEOPLE } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const users = await import('@/app/api/admin/users/route');
const moderate = await import('@/app/api/admin/users/[id]/moderate/route');
const clerkActions = await import('@/app/api/admin/users/[id]/clerk-actions/route');
const keys = await import('@/app/api/admin/partner-api-keys/route');

beforeEach(() => reset({
  UserModeration: [], ModerationHistory: [], SongSubmission: [], Star: [], Playlist: [], PlaylistMember: [],
  Mass: [], MassMember: [], logs: [], PartnerApiKey: [],
}));
afterEach(assertNoNetwork);

const nonAdmins = ['user', 'trusted', 'reviewer', 'banned'] as const;
const row = (id: number) => db.tables.User.find((user) => user.id === id)!;

test('role changes are for administrators and respect the hierarchy', async () => {
  const change = (userId: number, role: string) => ({ method: 'PATCH', body: { userId, role } });
  const path = '/api/admin/users';
  const denied = await refused(401, ANONYMOUS, users.PATCH, path, change(1, 'ADMIN'));
  assert.deepEqual(denied.data, { error: 'Acesso negado - Login necessário' });
  for (const person of nonAdmins) await refused(403, person, users.PATCH, path, change(1, 'ADMIN'));
  await refused(403, 'admin', users.PATCH, path, change(PEOPLE.admin.id, 'USER'));
  await refused(403, 'admin', users.PATCH, path, change(PEOPLE.superadmin.id, 'USER'));
  await refused(400, 'admin', users.PATCH, path, change(1, 'SUPER_ADMIN'));
  assert.equal((await call('admin', users.PATCH, path, change(1, 'REVIEWER'))).status, 200);
  assert.equal(clerkAccount('user')?.public_metadata.role, 'REVIEWER');
  assert.equal(row(1).role, 'REVIEWER');
});

test('reviewers only warn; administrators ban', async () => {
  const request = (action: string, id = 1) => ({ method: 'POST', body: { action, reason: 'Motivo' }, params: { id: String(id) } });
  const path = '/api/admin/users/1/moderate';
  await refused(401, ANONYMOUS, moderate.POST, path, request('WARNING'));
  for (const person of ['user', 'trusted', 'banned'] as const) await refused(403, person, moderate.POST, path, request('WARNING'));
  await refused(403, 'reviewer', moderate.POST, path, request('BAN'));
  await refused(403, 'reviewer', moderate.POST, path, request('WARNING', PEOPLE.admin.id));
  await refused(403, 'admin', moderate.POST, path, request('BAN', PEOPLE.admin.id));
  await refused(403, 'admin', moderate.POST, path, request('BAN', PEOPLE.admin2.id));
  assert.equal((await call('reviewer', moderate.POST, path, request('WARNING'))).status, 200);
  assert.equal((await call('admin', moderate.POST, path, request('BAN'))).status, 200);
  assert.equal(clerkAccount('user')?.banned, true);
});

test('admin account actions and partner keys are for administrators', async () => {
  const ban = { method: 'POST', body: { action: 'ban' }, params: { id: '1' } };
  const create = { method: 'POST', body: { name: 'Cliente' } };
  for (const person of [ANONYMOUS, ...nonAdmins]) {
    const status = person ? 403 : 401;
    await refused(status, person, clerkActions.POST, '/api/admin/users/1/clerk-actions', ban);
    await refused(status, person, keys.POST, '/api/admin/partner-api-keys', create);
  }
  assert.equal((await call('superadmin', keys.POST, '/api/admin/partner-api-keys', create)).status, 201);
});

test('administrators delete accounts, respecting the hierarchy', async () => {
  const remove = (id: number) => ({ method: 'POST', body: { action: 'deleteUser' }, params: { id: String(id) } });
  const at = (id: number) => `/api/admin/users/${id}/clerk-actions`;
  await refused(401, ANONYMOUS, clerkActions.POST, at(1), remove(1));
  for (const person of nonAdmins) await refused(403, person, clerkActions.POST, at(4), remove(4));
  await refused(403, 'admin', clerkActions.POST, at(PEOPLE.admin2.id), remove(PEOPLE.admin2.id));
  await refused(403, 'admin', clerkActions.POST, at(PEOPLE.admin.id), remove(PEOPLE.admin.id));

  assert.equal((await call('admin', clerkActions.POST, at(1), remove(1))).status, 200);
  assert.equal(row(1).email, 'deleted_1@deleted.local');
  assert.equal(clerkAccount('user'), undefined);
});
