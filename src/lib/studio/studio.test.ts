import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptySongForm } from '@/components/music/song-form';
import { diffLines } from './diff';
import { changedFields, mergeSuggestion, stateHash, type SongState } from './song-state';

const state = (patch: Partial<SongState> = {}): SongState => ({ ...emptySongForm(), keyOriginal: '', mediaUrl: '', ...patch });

test('line differences keep common lines', () => {
  assert.deepEqual(diffLines('a\nb\nc', 'a\nx\nc\nd').map(line => `${line.kind}:${line.text}`), [
    'same:a', 'removed:b', 'added:x', 'same:c', 'added:d',
  ]);
  assert.deepEqual(diffLines('', 'a'), [{ kind: 'added', text: 'a' }]);
});

test('the order of moments and tags is not a change', () => {
  const a = state({ moments: ['GLORIA', 'FINAL'] });
  const b = state({ moments: ['FINAL', 'GLORIA'] });
  assert.deepEqual(changedFields(a, b), []);
  assert.equal(stateHash(a), stateHash(b));
});

test('merging applies only what the suggestion changed and reports collisions', () => {
  const base = state({ title: 'A', markdown: 'x' });
  const merge = mergeSuggestion(base, { ...base, markdown: 'y' }, { ...base, title: 'B' });
  assert.deepEqual([merge.merged.title, merge.merged.markdown, merge.conflicts], ['B', 'y', []]);
  assert.deepEqual(mergeSuggestion(base, { ...base, title: 'C' }, { ...base, title: 'B' }).conflicts, ['title']);
});
