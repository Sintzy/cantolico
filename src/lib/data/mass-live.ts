/** Following a celebration: which song of a Mass is being sung, for whoever holds its QR code. Server only. */
import { randomBytes } from 'crypto';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { LITURGICAL_MOMENT_LABELS, LITURGICAL_MOMENTS, type LiturgicalMoment } from '@/types/mass';

/** A session forgotten open stops answering: the link must not outlive the celebration for long. */
export const LIVE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const TOKEN = /^[A-Za-z0-9_-]{22}$/;

export interface MassLive { massId: string; token: string; itemId: string | null }

/** The migration that creates the table has not been applied yet. */
export class LiveUnavailableError extends Error {}

function check(error: { code?: string; message?: string } | null) {
  if (!error) return;
  if (error.code === '42P01' || error.code === 'PGRST205') throw new LiveUnavailableError();
  throw new Error(`Supabase error: ${error.message}`);
}

async function find(column: 'massId' | 'token', value: string): Promise<MassLive | null> {
  const { data, error } = await supabase
    .from('MassLive')
    .select('massId, token, itemId')
    .eq(column, value)
    .gt('updatedAt', new Date(Date.now() - LIVE_MAX_AGE_MS).toISOString())
    .maybeSingle();
  check(error);
  return data as MassLive | null;
}

export const getMassLive = (massId: string) => find('massId', massId);
export const getLiveByToken = async (token: string) => (TOKEN.test(token) ? find('token', token) : null);

/** Starts following, or returns the session already open. A new session gets a new link. */
export async function startMassLive(massId: string, itemId: string | null): Promise<MassLive> {
  if (await getMassLive(massId)) return (await setLiveItem(massId, itemId))!;
  check((await supabase.from('MassLive').delete().eq('massId', massId)).error);
  const live = { massId, token: randomBytes(16).toString('base64url'), itemId };
  check((await supabase.from('MassLive').insert({ ...live, updatedAt: new Date().toISOString() })).error);
  return live;
}

/** Moves the open session to a song; null when there is none. */
export async function setLiveItem(massId: string, itemId: string | null): Promise<MassLive | null> {
  const live = await getMassLive(massId);
  if (!live) return null;
  check((await supabase.from('MassLive').update({ itemId, updatedAt: new Date().toISOString() }).eq('massId', massId)).error);
  return { ...live, itemId };
}

export async function stopMassLive(massId: string) {
  check((await supabase.from('MassLive').delete().eq('massId', massId)).error);
}

export interface FollowedSong { id: string; section: string; title: string; source: string }

/** What followers see: titles and lyrics in the order of the Mass. Never notes, people or settings. */
export async function getFollowedMass(massId: string): Promise<{ name: string; songs: FollowedSong[] } | null> {
  const { data: mass, error } = await supabase
    .from('Mass')
    .select('name, MassItem(id, moment, order, Song!MassItem_songId_fkey(title, SongVersion!Song_currentVersionId_fkey(sourceText)))')
    .eq('id', massId)
    .maybeSingle();
  check(error);
  if (!mass) return null;
  const one = (value: any) => (Array.isArray(value) ? value[0] : value);
  const position = (moment: string) => {
    const index = LITURGICAL_MOMENTS.indexOf(moment as LiturgicalMoment);
    return index < 0 ? LITURGICAL_MOMENTS.length : index;
  };
  const songs = ((mass as any).MassItem ?? [])
    .toSorted((a: any, b: any) => position(a.moment) - position(b.moment) || a.order - b.order)
    .map((item: any) => ({
      id: item.id,
      section: LITURGICAL_MOMENT_LABELS[item.moment as LiturgicalMoment] ?? '',
      title: one(item.Song)?.title ?? 'Cântico',
      source: one(one(item.Song)?.SongVersion)?.sourceText ?? '',
    }));
  return { name: (mass as any).name, songs };
}
