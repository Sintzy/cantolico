import assert from 'node:assert/strict';
import { test } from 'node:test';

import { metricRoute } from './otel-metrics';

test('metric paths are route patterns', () => {
  assert.equal(metricRoute('/api/masses/e7f12673-56d1-4a2e-971e-6d5cfc8b4e17/items'), '/api/masses/:id/items');
  assert.equal(metricRoute('/api/admin/users/205/clerk-data'), '/api/admin/users/:id/clerk-data');
  assert.equal(metricRoute('/api/musics/anima-christi/pdf'), '/api/musics/:id/pdf');
  assert.equal(metricRoute('/api/musics/search'), '/api/musics/search');
  assert.equal(metricRoute('/api/songs/stars/batch'), '/api/songs/stars/batch');
});
