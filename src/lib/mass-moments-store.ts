/** Server-only: keeps `Mass.hiddenMoments` consistent with its songs. */
import { adminSupabase } from '@/lib/supabase-admin';
import { isMissingFunction } from '@/lib/postgrest';
import { normalizeHiddenMoments, type LiturgicalMoment } from '@/types/mass';

/** Never throws: the song change it follows has already been saved. */
export async function unhideMassMoment(massId: string, moment: LiturgicalMoment): Promise<void> {
  const { error } = await adminSupabase.rpc('unhide_mass_moment', { p_mass_id: massId, p_moment: moment });
  if (!error) return;
  if (!isMissingFunction(error)) {
    console.error('[MASS_MOMENTS] could not unhide moment', { massId, code: error.code });
    return;
  }
  const { data } = await adminSupabase.from('Mass').select('hiddenMoments').eq('id', massId).maybeSingle();
  const hidden = normalizeHiddenMoments(data?.hiddenMoments);
  if (hidden.includes(moment)) {
    await adminSupabase.from('Mass').update({ hiddenMoments: hidden.filter((entry) => entry !== moment) }).eq('id', massId);
  }
}
