import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractLokiLabels } from './logger';
import { LogCategory, LogLevel } from '@/types/logging';

test('the user email is never a Loki label', () => {
  for (const user of [{ user_id: 1, user_email: 'a@example.test' }, { id: 1, email: 'a@example.test' }]) {
    const labels = extractLokiLabels({ level: LogLevel.INFO, category: LogCategory.API, message: 'x', user } as never);
    assert.equal(labels.user_id, '1');
    assert.ok(!Object.values(labels).includes('a@example.test'));
  }
});
