import assert from 'node:assert/strict';
import test from 'node:test';
import {
  type Actor,
  checkAccountDeletion,
  checkModeration,
  checkRoleChange,
  hasRole,
  resolveRole,
  toAccessRole,
} from './roles';

const admin = { id: 1, role: 'ADMIN' as const };
const superAdmin = { id: 2, role: 'SUPER_ADMIN' as const };
const reviewer = { id: 3, role: 'REVIEWER' as const };
const user = { id: 4, role: 'USER' as const };

test('role hierarchy treats SUPER_ADMIN as at least ADMIN and unknown roles as nothing', () => {
  assert.equal(hasRole('SUPER_ADMIN', 'ADMIN'), true);
  assert.equal(hasRole('ADMIN', 'REVIEWER'), true);
  assert.equal(hasRole('TRUSTED', 'REVIEWER'), false);
  assert.equal(hasRole('OWNER', 'USER'), false);
  assert.equal(toAccessRole('SUPER_ADMIN'), 'ADMIN');
});

test('Clerk is authoritative over the database mirror', () => {
  assert.equal(resolveRole({ clerk: { ok: true, role: 'USER' }, claimRole: 'ADMIN', dbRole: 'ADMIN' }), 'USER');
  assert.equal(resolveRole({ clerk: { ok: true, role: undefined }, dbRole: 'REVIEWER' }), 'REVIEWER');
  assert.equal(resolveRole({ clerk: { ok: true, role: 'bogus' }, dbRole: 'ADMIN' }), 'USER');
});

test('when Clerk is unreachable, privileges never come from the database alone', () => {
  assert.equal(resolveRole({ clerk: { ok: false }, dbRole: 'ADMIN' }), 'USER');
  assert.equal(resolveRole({ clerk: { ok: false }, claimRole: 'ADMIN', dbRole: 'USER' }), 'ADMIN');
  assert.equal(resolveRole({ clerk: { ok: false }, dbRole: 'TRUSTED' }), 'TRUSTED');
});

test('role changes: no self changes, no removing the last admin, no assigning SUPER_ADMIN', () => {
  assert.equal(checkRoleChange({ actor: admin, target: user, newRole: 'REVIEWER', otherAdmins: 1 }), null);
  assert.equal(checkRoleChange({ actor: admin, target: admin, newRole: 'USER', otherAdmins: 3 })?.status, 403);
  assert.equal(checkRoleChange({ actor: superAdmin, target: admin, newRole: 'USER', otherAdmins: 0 })?.status, 409);
  assert.equal(checkRoleChange({ actor: admin, target: user, newRole: 'SUPER_ADMIN', otherAdmins: 1 })?.status, 400);
  assert.equal(checkRoleChange({ actor: admin, target: superAdmin, newRole: 'USER', otherAdmins: 1 })?.status, 403);
  assert.equal(checkRoleChange({ actor: reviewer, target: user, newRole: 'REVIEWER', otherAdmins: 1 })?.status, 403);
});

test('moderation permissions', () => {
  const check = (actor: Actor, target: Actor, action: 'WARNING' | 'BAN' | 'LIFT', currentStatus: 'ACTIVE' | 'BANNED' = 'ACTIVE') =>
    checkModeration({ actor, target, action, currentStatus });
  assert.equal(check(reviewer, user, 'WARNING'), null);
  assert.equal(check(reviewer, user, 'BAN')?.status, 403);
  assert.equal(check(reviewer, user, 'LIFT', 'BANNED')?.status, 403);
  assert.equal(check(reviewer, admin, 'WARNING')?.status, 403);
  assert.equal(check(admin, user, 'BAN'), null);
  assert.equal(check(admin, admin, 'BAN')?.status, 403);
  assert.equal(check(superAdmin, admin, 'BAN'), null);
  assert.equal(check(admin, superAdmin, 'WARNING')?.status, 403);
});

test('account deletion permissions', () => {
  assert.equal(checkAccountDeletion({ actor: user, target: user, otherAdmins: 0 }), null);
  assert.equal(checkAccountDeletion({ actor: user, target: reviewer, otherAdmins: 1 })?.status, 403);
  assert.equal(checkAccountDeletion({ actor: admin, target: { id: 9, role: 'ADMIN' }, otherAdmins: 1 })?.status, 403);
  assert.equal(checkAccountDeletion({ actor: admin, target: admin, otherAdmins: 0 })?.status, 409);
});
