import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeHtml, maskEmail, sanitizeSubject } from './html-escape';

test('escapes markup and attribute delimiters', () => {
  assert.equal(escapeHtml(`<a href="x" on='y'>&</a>`), '&lt;a href=&quot;x&quot; on=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(7), '7');
});

test('keeps subjects on one line and masks addresses', () => {
  assert.equal(sanitizeSubject('Olá\r\nBcc: x@y.z'), 'Olá Bcc: x@y.z');
  assert.equal(maskEmail('ana@example.com'), 'a***@example.com');
  assert.equal(maskEmail('nonsense'), '***');
});
