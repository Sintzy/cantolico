/** Server-only: replaces the stored suggestions of some days without ever leaving them empty. */
import { adminSupabase } from '@/lib/supabase-admin';
import { chunk, isMissingFunction } from '@/lib/postgrest';

const DAYS_PER_BATCH = 20;

export async function replaceDaySuggestions(
  dayIds: string[],
  rows: Array<{ calendarDayId: string }>,
  previousByDay: Map<string, Array<Record<string, unknown>>>,
) {
  for (const ids of chunk(dayIds, DAYS_PER_BATCH)) {
    const wanted = new Set(ids);
    const next = rows.filter((row) => wanted.has(row.calendarDayId));
    // Days without new songs keep what they had.
    const targets = ids.filter((id) => next.some((row) => row.calendarDayId === id));
    if (!targets.length) continue;

    const { error: rpcError } = await adminSupabase.rpc('replace_liturgical_suggestions', {
      p_day_ids: targets, p_rows: next,
    });
    if (!rpcError) continue;
    if (!isMissingFunction(rpcError)) throw rpcError;

    // Before the migration: delete, insert, and put the old rows back if the insert fails.
    const { error: deleteError } = await adminSupabase.from('LiturgicalSuggestion').delete().in('calendarDayId', targets);
    if (deleteError) throw deleteError;
    const { error: insertError } = await adminSupabase.from('LiturgicalSuggestion').insert(next);
    if (insertError) {
      const previous = targets.flatMap((id) => previousByDay.get(id) || []);
      if (previous.length) {
        const { error: restoreError } = await adminSupabase.from('LiturgicalSuggestion').insert(previous);
        if (restoreError) console.error('[LITURGY_SYNC] could not restore previous suggestions', { days: targets, code: restoreError.code });
      }
      throw insertError;
    }
  }
}
