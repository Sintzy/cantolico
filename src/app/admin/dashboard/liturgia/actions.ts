'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getClerkSession } from '@/lib/api-middleware';
import { syncLiturgicalCalendar } from '@/lib/liturgical-calendar-store';

const adminPath = '/admin/dashboard/liturgia';
/** The agenda is about 700 kB; `next.config.ts` allows a little more than this per request. */
const MAX_AGENDA_BYTES = 3 * 1024 * 1024;

function syncErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;

  if (error && typeof error === 'object') {
    const payload = error as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
    const parts = [payload.message, payload.details, payload.hint]
      .filter((part): part is string => typeof part === 'string' && Boolean(part.trim()));
    if (parts.length) return `${typeof payload.code === 'string' ? `${payload.code}: ` : ''}${parts.join(' — ')}`;
  }

  return 'O servidor não devolveu detalhes sobre a falha.';
}

async function requireAdminSession() {
  const session = await getClerkSession();
  if (!session || session.user.role !== 'ADMIN') redirect('/sign-in');
}

const failed = (message: string): never => redirect(`${adminPath}?error=${encodeURIComponent(message)}`);

export async function syncLiturgicalCalendarAction() {
  await requireAdminSession();
  await runSync();
}

export async function importLiturgicalAgendaAction(formData: FormData) {
  await requireAdminSession();
  const file = formData.get('agenda');
  if (!(file instanceof File) || !file.size) return failed('Escolhe o ficheiro agenda.ics.');
  if (file.size > MAX_AGENDA_BYTES) return failed('O ficheiro é demasiado grande para ser a agenda do SNL.');
  await runSync(await file.text());
}

async function runSync(agenda?: string) {
  let result: Awaited<ReturnType<typeof syncLiturgicalCalendar>>;
  try {
    result = await syncLiturgicalCalendar(agenda);
  } catch (error) {
    console.error('Erro ao sincronizar a liturgia a partir do painel administrativo:', error);
    const message = syncErrorMessage(error);
    return failed(`Não foi possível sincronizar: ${message}`);
  }

  revalidatePath('/sugestoes');
  revalidatePath(adminPath);

  const params = new URLSearchParams({
    success: '1',
    calendarDays: String(result.calendarDays),
    generatedDays: String(result.generatedDays),
    generatedSuggestions: String(result.generatedSuggestions),
    ...(result.warning ? { warning: result.warning } : {}),
  });
  redirect(`${adminPath}?${params}`);
}
