import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAllRows, ilikeAnyFilter, isSafeId, parsePagination } from './postgrest';

test('user input stays inside one quoted filter operand', () => {
  assert.equal(ilikeAnyFilter(['title'], 'a,id.eq.1)'), 'title.ilike."%a,id.eq.1)%"');
  assert.equal(ilikeAnyFilter(['t'], '"\\'), 't.ilike."%\\"\\\\\\\\%"');
  assert.equal(isSafeId('x,title.ilike.*'), false);
});

test('clamps pagination', () => {
  assert.deepEqual(parsePagination('-3', '100000'), { page: 1, limit: 100, offset: 0 });
  assert.deepEqual(parsePagination('abc', null), { page: 1, limit: 20, offset: 0 });
});

test('reads past a server row cap and propagates errors', async () => {
  const all = Array.from({ length: 25 }, (_, index) => index);
  const rows = await fetchAllRows(async (from, to) => ({ data: all.slice(from, Math.min(to + 1, from + 10)), error: null }), { pageSize: 20 });
  assert.deepEqual(rows, all);
  await assert.rejects(fetchAllRows(async () => ({ data: null, error: new Error('boom') })), /boom/);
});
