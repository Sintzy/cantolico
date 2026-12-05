import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { withRoute } from '@/lib/api/route';
import type { ClerkSession } from '@/lib/api-middleware';
import { canEditMassById } from '@/lib/data/masses';
import { getMassLive, LiveUnavailableError, setLiveItem, startMassLive, stopMassLive } from '@/lib/data/mass-live';
import { isSafeId } from '@/lib/postgrest';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** Only whoever can edit the Mass decides what the assembly sees. */
const editorRoute = (handler: (massId: string, request: NextRequest) => Promise<Response>) =>
  withRoute({ auth: 'user' }, async (request: NextRequest, context: RouteParams, session: ClerkSession) => {
    const { id } = await context.params;
    if (!isSafeId(id) || !(await canEditMassById(id, session.user))) {
      return NextResponse.json({ error: 'Não tens permissão para conduzir esta missa' }, { status: 403 });
    }
    try {
      return await handler(id, request);
    } catch (error) {
      if (error instanceof LiveUnavailableError) {
        return NextResponse.json({ error: 'O acompanhamento ainda não está disponível.' }, { status: 503 });
      }
      throw error;
    }
  });

/** The song sent, when it belongs to this Mass; `undefined` when it does not. */
async function readItem(massId: string, request: NextRequest): Promise<string | undefined> {
  const itemId = (await request.json().catch(() => null))?.itemId;
  if (!isSafeId(itemId)) return undefined;
  const { data } = await supabase.from('MassItem').select('id').eq('id', itemId).eq('massId', massId).maybeSingle();
  return data ? itemId : undefined;
}

const invalidItem = () => NextResponse.json({ error: 'Cântico inválido' }, { status: 400 });

export const GET = editorRoute(async (massId) => NextResponse.json({ live: await getMassLive(massId) }));

export const POST = editorRoute(async (massId, request) => {
  const itemId = await readItem(massId, request);
  if (!itemId) return invalidItem();
  return NextResponse.json({ live: await startMassLive(massId, itemId) });
});

export const PUT = editorRoute(async (massId, request) => {
  const itemId = await readItem(massId, request);
  if (!itemId) return invalidItem();
  const live = await setLiveItem(massId, itemId);
  return live
    ? NextResponse.json({ live })
    : NextResponse.json({ error: 'O acompanhamento está desligado' }, { status: 404 });
});

export const DELETE = editorRoute(async (massId) => {
  await stopMassLive(massId);
  return NextResponse.json({ live: null });
});
