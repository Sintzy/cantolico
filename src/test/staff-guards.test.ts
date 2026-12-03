/** Status and message of the staff-only routes that check the role in the handler. */
import { assertNoNetwork, refused, reset, ANONYMOUS, type Person } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const fastcreate = await import('@/app/api/admin/fastcreate/route');
const logs = await import('@/app/api/logs/route');
const log = await import('@/app/api/logs/[id]/route');
const analysis = await import('@/app/api/logs/security-analysis/route');
const songFiles = await import('@/app/api/admin/songs/[id]/files/route');
const upload = await import('@/app/api/admin/songs/[id]/files/upload/route');
const songFile = await import('@/app/api/admin/songs/[id]/files/[fileId]/route');
const metadata = await import('@/app/api/admin/submission/[id]/files/metadata/route');
const submissionFile = await import('@/app/api/admin/submission/[id]/files/[fileId]/route');

beforeEach(() => reset());
afterEach(assertNoNetwork);

type Handler = Parameters<typeof refused>[2];
type Rule = [name: string, handler: Handler, method: string, minimum: 'reviewer' | 'admin', anonymous: [number, string], signedIn?: [number, string]];

const NOT_AUTHORIZED: [number, string] = [401, 'Não autorizado'];
const rules: Rule[] = [
  ['fastcreate', fastcreate.POST, 'POST', 'reviewer', [403, 'Acesso negado']],
  ['logs', logs.GET, 'GET', 'reviewer', NOT_AUTHORIZED],
  ['logs delete', logs.DELETE, 'DELETE', 'admin', NOT_AUTHORIZED],
  ['log', log.GET, 'GET', 'reviewer', NOT_AUTHORIZED],
  ['log update', log.PATCH, 'PATCH', 'admin', NOT_AUTHORIZED],
  ['analysis', analysis.GET, 'GET', 'reviewer', [403, 'Acesso negado. Apenas administradores podem acessar análises de segurança.']],
  ['analysis run', analysis.POST, 'POST', 'admin', [403, 'Acesso negado. Apenas administradores podem executar análises.']],
  ['song files', songFiles.GET, 'GET', 'reviewer', NOT_AUTHORIZED],
  ['song file principal', songFiles.PATCH, 'PATCH', 'reviewer', NOT_AUTHORIZED],
  ['upload url', upload.POST, 'POST', 'reviewer', NOT_AUTHORIZED],
  ['upload register', upload.PATCH, 'PATCH', 'reviewer', NOT_AUTHORIZED],
  ['song file edit', songFile.PATCH, 'PATCH', 'reviewer', [401, 'Não autenticado'], [403, 'Sem permissão']],
  ['song file delete', songFile.DELETE, 'DELETE', 'reviewer', [401, 'Não autenticado'], [403, 'Sem permissão']],
  ['submission metadata', metadata.PATCH, 'PATCH', 'reviewer', NOT_AUTHORIZED],
  ['submission file delete', submissionFile.DELETE, 'DELETE', 'admin', NOT_AUTHORIZED],
];

for (const [name, handler, method, minimum, anonymous, signedIn = anonymous] of rules) {
  test(`${name}: ${minimum} or higher`, async () => {
    const options = { method, params: { id: 'x', fileId: 'y' } };
    const outsiders: Array<Person | null> = [ANONYMOUS, 'user', 'trusted', 'banned', ...(minimum === 'admin' ? ['reviewer' as const] : [])];
    for (const person of outsiders) {
      const [status, error] = person ? signedIn : anonymous;
      const result = await refused(status, person, handler, '/api/x', options);
      assert.equal(result.data.error, error);
    }
  });
}
