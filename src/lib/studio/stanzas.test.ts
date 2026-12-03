import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignStanzas } from './diff';

test('lines two versions up stanza by stanza', () => {
  const pairs = alignStanzas('[C]um\ndois\n\ntrês\n\nfim', '[C]um\ndois\n\n[G]três\n\nfim\n\nnovo');
  assert.deepEqual(pairs.map(pair => [pair.before, pair.after, pair.changed]), [
    ['[C]um\ndois', '[C]um\ndois', false],
    ['três', '[G]três', true],
    ['fim', 'fim', false],
    [null, 'novo', true],
  ]);
  assert.deepEqual(alignStanzas('', ''), []);
  assert.deepEqual(alignStanzas('a', '').map(pair => [pair.before, pair.after]), [['a', null]]);
});
