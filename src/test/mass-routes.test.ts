import { assertNoNetwork, call, db, emailOf, refused, reset, ANONYMOUS, type Person } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { createInviteToken } from '@/lib/invite-tokens';

const mass = await import('@/app/api/masses/[id]/route');
const items = await import('@/app/api/masses/[id]/items/route');
const item = await import('@/app/api/masses/[id]/items/[itemId]/route');
const members = await import('@/app/api/masses/[id]/members/route');
const member = await import('@/app/api/masses/[id]/members/[memberId]/route');
const invite = await import('@/app/api/masses/[id]/invite/route');
const exportData = await import('@/app/api/masses/[id]/export/route');
const accept = await import('@/app/api/masses/invite/accept/route');

const PENDING_ID = '5b0c9f10-2a6e-4a6b-9a55-0a1b2c3d4e5f';
const invitation = createInviteToken(PENDING_ID);
const membership = (id: string, person: Person, role: string, status: string, extra = {}) =>
  ({ id, massId: 'x1', userEmail: emailOf(person), role, status, invitedAt: new Date().toISOString(), ...extra });

beforeEach(() => {
  const memberRows = [
    membership('m-editor', 'editor', 'EDITOR', 'ACCEPTED'),
    membership('m-viewer', 'viewer', 'VIEWER', 'ACCEPTED'),
    membership(PENDING_ID, 'pending', 'EDITOR', 'PENDING', { inviteTokenHash: invitation.hash }),
  ];
  const massItems = [{ id: 'i1', massId: 'x1', songId: 's1', moment: 'ENTRADA', order: 0 }];
  return reset({
    Mass: [{ id: 'x1', userId: 4, name: 'Domingo', visibility: 'PRIVATE', hiddenMoments: [], MassMember: memberRows, MassItem: massItems }],
    MassMember: memberRows,
    MassItem: massItems,
    Song: [{ id: 's1', title: 'Um' }, { id: 's2', title: 'Dois' }],
  });
});
afterEach(assertNoNetwork);

const at = (path: string, params: Record<string, string> = {}, method = 'GET', body?: unknown) =>
  ({ path: `/api/masses/x1${path}`, options: { method, body, params: { id: 'x1', ...params } } });
const outsiders = ['user', 'reviewer', 'trusted', 'pending'] as const;
const insiders = ['owner', 'admin', 'superadmin', 'editor', 'viewer'] as const;

test('a private mass, its items and its export are hidden from outsiders and pending members', async () => {
  for (const [handler, request] of [[mass.GET, at('')], [items.GET, at('/items')], [exportData.GET, at('/export')]] as const) {
    for (const person of [ANONYMOUS, ...outsiders, 'banned'] as const) await refused(403, person, handler, request.path, request.options);
    for (const person of insiders) assert.equal((await call(person, handler, request.path, request.options)).status, 200, person);
  }
});

test('only the owner, administrators and accepted editors change songs', async () => {
  const add = at('/items', {}, 'POST', { songId: 's2', moment: 'COMUNHAO' });
  const update = at('/items/i1', { itemId: 'i1' }, 'PUT', { transpose: 2 });
  const remove = at('/items/i1', { itemId: 'i1' }, 'DELETE');
  for (const [handler, request] of [[items.POST, add], [item.PUT, update], [item.DELETE, remove]] as const) {
    await refused(401, ANONYMOUS, handler, request.path, request.options);
    for (const person of [...outsiders, 'viewer'] as const) await refused(403, person, handler, request.path, request.options);
  }
  assert.equal((await call('editor', items.POST, add.path, add.options)).status, 201);
  assert.equal((await call('owner', item.PUT, update.path, update.options)).status, 200);
  assert.equal((await call('admin', item.DELETE, remove.path, remove.options)).status, 200);
});

test('editors edit the mass but cannot publish or delete it', async () => {
  const update = at('', {}, 'PUT', { name: 'Novo', visibility: 'PUBLIC' });
  const remove = at('', {}, 'DELETE');
  for (const person of [...outsiders, 'viewer'] as const) {
    await refused(403, person, mass.PUT, update.path, update.options);
    await refused(403, person, mass.DELETE, remove.path, remove.options);
  }
  await refused(401, ANONYMOUS, mass.PUT, update.path, update.options);
  await refused(403, 'editor', mass.DELETE, remove.path, remove.options);
  assert.equal((await call('editor', mass.PUT, update.path, update.options)).status, 200);
  assert.equal(db.tables.Mass[0].name, 'Novo');
  assert.equal(db.tables.Mass[0].visibility, 'PRIVATE');
  assert.equal((await call('owner', mass.DELETE, remove.path, remove.options)).status, 200);
});

test('collaborator management is for the owner and administrators', async () => {
  const send = at('/invite', {}, 'POST', { email: 'novo@example.test' });
  const remove = at('/members/m-viewer', { memberId: 'm-viewer' }, 'DELETE');
  for (const [handler, request] of [[invite.POST, send], [member.DELETE, remove]] as const) {
    await refused(401, ANONYMOUS, handler, request.path, request.options);
    for (const person of [...outsiders, 'editor', 'viewer'] as const) await refused(403, person, handler, request.path, request.options);
  }
  const list = at('/members');
  await refused(401, ANONYMOUS, members.GET, list.path, list.options);
  await refused(403, 'user', members.GET, list.path, list.options);
  await refused(403, 'pending', members.GET, list.path, list.options);
  assert.equal((await call('owner', invite.POST, send.path, send.options)).status, 200);
  assert.equal((await call('admin', member.DELETE, remove.path, remove.options)).status, 200);
});

test('an invitation is accepted only by the invited address', async () => {
  const request = { method: 'POST', body: { token: invitation.token } };
  const path = '/api/masses/invite/accept';
  await refused(401, ANONYMOUS, accept.POST, path, request);
  await refused(403, 'user', accept.POST, path, request);
  await refused(404, 'pending', accept.POST, path, { method: 'POST', body: { token: `${PENDING_ID}-${'0'.repeat(32)}` } });
  assert.equal((await call('pending', accept.POST, path, request)).status, 200);
  assert.equal(db.tables.MassMember.find((row) => row.id === PENDING_ID)?.status, 'ACCEPTED');
});
