import assert from 'node:assert/strict';
import test from 'node:test';
import { firstFreeSlug, slugify } from './slugs';

test('strips accents instead of dropping letters', () => {
  assert.equal(slugify('Glória a Deus'), 'gloria-a-deus');
  assert.equal(slugify('  Ação de Graças — (2)!  '), 'acao-de-gracas-2');
  assert.equal(slugify('Pai_Nosso -- Final'), 'pai-nosso-final');
  assert.equal(slugify('!!!'), '');
});

test('truncates without a trailing hyphen', () => {
  assert.equal(slugify('abc def', 4), 'abc');
});

test('picks the first free suffix and propagates lookup errors', async () => {
  const taken = new Set(['santo', 'santo-1']);
  assert.equal(await firstFreeSlug('santo', async (slug) => taken.has(slug)), 'santo-2');
  await assert.rejects(firstFreeSlug('santo', async () => { throw new Error('db down'); }), /db down/);
  await assert.rejects(firstFreeSlug('santo', async () => true, 3));
});
