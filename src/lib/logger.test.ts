import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractLokiLabels } from './logger';
import { LogCategory, LogLevel } from '@/types/logging';

test('Loki labels stay low cardinality: ids, addresses and tags are not labels', () => {
  const labels = extractLokiLabels({
    level: LogLevel.INFO,
    category: LogCategory.API,
    message: 'x',
    user: { user_id: 1, user_email: 'a@example.test' },
    network: { ip_address: '192.0.2.1' },
    correlation: { request_id: 'r1' },
    tags: ['request-end'],
  } as never);
  assert.deepEqual(Object.keys(labels).sort(), ['app', 'category', 'environment', 'level', 'service']);
});
