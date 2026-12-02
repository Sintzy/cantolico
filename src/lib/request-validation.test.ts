import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_INVITES_PER_REQUEST, parseInviteEmails, parseMassMoment, parseReorderItems, parseTranspose } from './request-validation';
import { parseCapo, parseMoments, parseOptionalUrl, parseTags, parseTitle, ValidationError } from './song-payload';
import { parseMassFields } from './mass-payload';

test('accepts a well-formed reorder and rejects bad ones', () => {
  assert.deepEqual(parseReorderItems([{ id: 'a', order: 2, extra: 1 }]), [{ id: 'a', order: 2 }]);
  for (const value of [
    null, [], [{ id: 'a', order: -1 }], [{ id: 'a', order: 1.5 }], [{ id: 'a,b', order: 1 }],
    [{ id: 'a', order: 1 }, { id: 'a', order: 2 }], Array.from({ length: 501 }, (_, i) => ({ id: `i${i}`, order: i })),
  ]) assert.throws(() => parseReorderItems(value), ValidationError);
});

test('validates moments and transposition', () => {
  assert.equal(parseMassMoment('OFERENDAS'), 'OFERENDAS');
  assert.throws(() => parseMassMoment('QUALQUER'), ValidationError);
  assert.throws(() => parseTranspose(12), ValidationError);
});

test('caps, normalises and deduplicates invitations', () => {
  assert.deepEqual(parseInviteEmails([' A@x.pt', 'a@x.pt', 'me@x.pt'], 'ME@x.pt'), ['a@x.pt']);
  assert.throws(() => parseInviteEmails(['not-an-email']), ValidationError);
  assert.throws(() => parseInviteEmails(Array<string>(MAX_INVITES_PER_REQUEST + 1).fill('a@x.pt')), ValidationError);
});

test('validates song fields from forms and legacy formats', () => {
  assert.deepEqual(parseMoments('["Entrada","COMUNHAO","COMUNHAO"]'), ['ENTRADA', 'COMUNHAO']);
  assert.deepEqual(parseMoments(['ANTIGO'], ['ANTIGO']), ['ANTIGO']);
  assert.throws(() => parseMoments(['ANTIGO']), ValidationError);
  assert.throws(() => parseMoments('[]'), ValidationError);
  assert.deepEqual(parseTags('{Maria, natal,maria}'), ['maria', 'natal']);
  assert.equal(parseCapo('0'), null);
  assert.throws(() => parseCapo(13), ValidationError);
  assert.throws(() => parseTitle('   '), ValidationError);
  assert.throws(() => parseTitle('a'.repeat(201)), ValidationError);
  assert.throws(() => parseOptionalUrl('javascript:alert(1)', 'Link'), ValidationError);
});

test('partial mass updates keep only the keys sent', () => {
  assert.deepEqual(parseMassFields({ parish: ' Sé ' }, { partial: true }), { parish: 'Sé' });
  assert.throws(() => parseMassFields({ name: ' ' }, { partial: true }), ValidationError);
  assert.throws(() => parseMassFields({ name: 'x', liturgicalColor: 'AZUL' }), ValidationError);
});
