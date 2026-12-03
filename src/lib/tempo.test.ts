import assert from 'node:assert/strict';
import test from 'node:test';

import { addTap, clampBpm, MAX_BPM, MIN_BPM, tappedBpm } from './tempo';

const tap = (...times: number[]) => times.reduce(addTap, [] as number[]);

test('tapping gives the average tempo of the last taps', () => {
  assert.equal(tappedBpm(tap(0)), null);
  assert.equal(tappedBpm(tap(0, 500, 1000, 1500)), 120);
  assert.equal(tappedBpm(tap(0, 1900, 2400, 2900, 3400, 3900, 4400)), 120);
});

test('a long pause starts counting again', () => {
  assert.deepEqual(tap(0, 500, 9000), [9000]);
});

test('the tempo stays within what a metronome can do', () => {
  assert.equal(clampBpm(1), MIN_BPM);
  assert.equal(clampBpm(1000), MAX_BPM);
});
