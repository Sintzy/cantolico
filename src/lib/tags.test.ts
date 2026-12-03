import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatTagsForPostgreSQL, parseTagsFromPostgreSQL } from './utils';

test('reads every shape tags were stored in', () => {
  for (const stored of ['{pao,vinho}', '{{pao,vinho}}', '["pao","vinho"]', ['pao', 'vinho'], ['["pao","vinho"]']]) {
    assert.deepEqual(parseTagsFromPostgreSQL(stored as string), ['pao', 'vinho']);
  }
  assert.deepEqual(parseTagsFromPostgreSQL('{{}}'), []);
});

test('writes the stored `{a,b}` form', () => {
  assert.equal(formatTagsForPostgreSQL(['mp', 'Pão']), '{mp,pão}');
  assert.equal(formatTagsForPostgreSQL([]), '{}');
});
