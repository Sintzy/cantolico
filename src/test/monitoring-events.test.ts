import assert from 'node:assert/strict';
import { test } from 'node:test';

// The harness blocks the network; here its fetch is replaced to capture what would go to Loki.
await import('./harness');
process.env.LOKI_URL = 'http://loki.invalid';
process.env.VERCEL_ENV = 'preview';

interface Pushed { labels: Record<string, string>; line: Record<string, any> }
const pushed: Pushed[] = [];
globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
  for (const stream of JSON.parse(String(init?.body)).streams) {
    pushed.push({ labels: stream.stream, line: JSON.parse(stream.values[0][1]) });
  }
  return new Response(null, { status: 204 });
}) as typeof fetch;

const { sendEmail } = await import('@/lib/email');
const { logOperation } = await import('@/lib/logging-helpers');

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('operations carry the fields the Grafana queries filter on', async () => {
  logOperation('stripe.webhook', 'failed', { event_type: 'charge.refunded', outcome: 'ignored' }, undefined, new Error('boom'));
  await settle();
  const [{ labels, line }] = pushed.splice(0);
  assert.equal(labels.environment, 'preview');
  assert.equal(labels.level, 'error');
  assert.equal(line.details.operation, 'stripe.webhook');
  assert.equal(line.details.outcome, 'failed');
  assert.equal(line.details.event_type, 'charge.refunded');
});

test('a failed email is logged once, with its type and a masked recipient', async () => {
  delete process.env.RESEND_API_KEY;
  await sendEmail({ type: 'mass_invite', to: 'someone@example.test', subject: 's', html: 'h' });
  await settle();
  const events = pushed.splice(0);
  assert.equal(events.length, 1);
  assert.equal(events[0].labels.category, 'email');
  assert.equal(events[0].labels.level, 'error');
  assert.equal(events[0].line.details.email_type, 'mass_invite');
  assert.ok(!JSON.stringify(events[0]).includes('someone@example.test'));
});
