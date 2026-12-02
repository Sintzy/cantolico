import { isAuthorizedCronRequest } from '@/lib/secret-compare';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { syncLiturgicalCalendar } from '@/lib/liturgical-calendar-store';

async function authorized(request: NextRequest) {
  if (isAuthorizedCronRequest(request.headers)) return true;
  // Signed-in administrators must use POST: a link must not be able to start a sync.
  if (request.method !== 'POST') return false;
  const { error } = await requireAdmin();
  return !error;
}

async function sync(request: NextRequest) {
  if (!await authorized(request)) return NextResponse.json({ error: 'Acesso negado.' }, { status: 401 });

  try {
    const result = await syncLiturgicalCalendar();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('Erro ao sincronizar calendário litúrgico:', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'Não foi possível sincronizar o calendário litúrgico.' }, { status: 500 });
  }
}

export const GET = sync;
export const POST = sync;
