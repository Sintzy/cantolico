import { ANONYMOUS, assertNoNetwork, call, db, refused, reset } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const generate = await import('@/app/api/masses/generate/route');

const suggestion = (moment: string, songId: string, position = 1) =>
  ({ id: `${moment}-${position}`, calendarDayId: 'd1', moment, songId, position });

beforeEach(() => reset({
  LiturgicalCalendarDay: [{
    id: 'd1', date: '2026-12-06', title: 'DOMINGO II DO ADVENTO', color: 'ROXO', categories: [], summary: {},
    description: 'Roxo – Ofício próprio.  L 1: Is 40, 1-5 Ev: Mc 1, 1-8', sourceUrl: 'x', sourceHash: 'h',
  }],
  LiturgicalSuggestion: [suggestion('ENTRADA', 's2', 2), suggestion('ENTRADA', 's1'), suggestion('SALMO', 's2'), suggestion('ACAO_DE_GRACAS', 's3')],
  Song: ['s1', 's2', 's3'].map((id) => ({ id, title: id, slug: id, tags: [], moments: [] })),
  Mass: [1, 2, 3].map((n) => ({ id: `m${n}`, userId: 4, name: 'Antiga' })),
  MassItem: [],
}));
afterEach(assertNoNetwork);

const request = (date: string) => ({ path: '/api/masses/generate', options: { method: 'POST', body: { date } } });
const sunday = request('2026-12-06');

test('generates a private mass with the recommended song of each moment', async () => {
  const response = await call('user', generate.POST, sunday.path, sunday.options);
  assert.equal(response.status, 201);
  const mass = db.tables.Mass.find((row) => row.id === response.data.id)!;
  assert.deepEqual(
    [mass.userId, mass.visibility, mass.name, mass.date, mass.liturgicalColor, mass.hiddenMoments],
    [1, 'PRIVATE', 'DOMINGO II DO ADVENTO', '2026-12-06T10:00:00', 'ROXO', ['GLORIA']],
  );
  assert.deepEqual(db.tables.MassItem.map((item) => [item.moment, item.songId]), [
    ['ENTRADA', 's1'], ['SALMO_RESPONSORIAL', 's2'], ['ACAO_GRACAS', 's3'],
  ]);
});

test('respects the mass limit of the free plan, and needs a session and a prepared day', async () => {
  await refused(401, ANONYMOUS, generate.POST, sunday.path, sunday.options);
  await refused(402, 'owner', generate.POST, sunday.path, sunday.options);
  for (const [status, date] of [[400, 'amanhã'], [404, '2030-01-01']] as const) {
    const other = request(date);
    await refused(status, 'user', generate.POST, other.path, other.options);
  }
});
