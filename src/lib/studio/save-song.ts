/** The one way a published song is changed from the Studio. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { toLyricsText } from '@/lib/music';
import { isUniqueViolation } from '@/lib/postgrest';
import { firstFreeSlug, slugify } from '@/lib/slugs';
import { formatTagsForPostgreSQL } from '@/lib/utils';
import { loadSong, StudioError, withHistory, type RevisionMeta, type StudioSong } from './history';
import { parseChanges } from './parse-state';
import { changedFields, stateHash, type SongState } from './song-state';

export interface SaveSong {
  songId: string;
  /** Request fields; anything absent or unchanged is left alone. */
  input: unknown;
  /** `stateHash` of the song the writer started from. */
  expectedHash?: unknown;
  meta: RevisionMeta;
  /** `input` is a snapshot read from our own history: restore it exactly. */
  trusted?: boolean;
}

const orNull = <T,>(value: T) => (value === '' || value === 0 ? null : value);

function columns(changes: Partial<SongState>) {
  const song: Record<string, unknown> = {};
  const version: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(changes)) {
    if (field === 'title' || field === 'type' || field === 'moments') song[field] = value;
    else if (field === 'tags') song.tags = formatTagsForPostgreSQL(value as string[]);
    else if (field === 'author' || field === 'capo') song[field] = orNull(value);
    else if (field === 'instrument') song.mainInstrument = value;
    else if (field === 'markdown') {
      version.sourceText = value;
      version.lyricsPlain = toLyricsText(value as string);
    } else version[field] = orNull(value);
  }
  return { song, version };
}

export async function saveSong(db: SupabaseClient, request: SaveSong): Promise<StudioSong> {
  const before = await loadSong(db, request.songId);
  if (!before) throw new StudioError('Música não encontrada', 404);
  if (typeof request.expectedHash === 'string' && request.expectedHash !== stateHash(before.state)) {
    throw new StudioError('A música foi alterada entretanto. Recarrega a página antes de guardar.', 409);
  }

  const changes: Partial<SongState> = request.trusted
    ? Object.fromEntries(changedFields(before.state, request.input as SongState).map(field => [field, (request.input as SongState)[field]]))
    : parseChanges(request.input, before.state);
  const { song, version } = columns(changes);
  if (Object.keys(version).length && !before.currentVersionId) {
    throw new StudioError('Esta música não tem uma versão onde guardar a letra.', 409);
  }

  // The slug is a public link: it changes only on explicit request.
  const body = (request.input ?? {}) as { slug?: unknown; regenerateSlug?: unknown };
  const requested = !request.trusted && typeof body.slug === 'string' && body.slug !== before.slug ? body.slug : null;
  if (requested || (!request.trusted && body.regenerateSlug === true) || !before.slug) {
    const base = slugify(requested ?? changes.title ?? before.state.title) || 'cantico';
    song.slug = await firstFreeSlug(base, async candidate => {
      const { data, error } = await db.from('Song').select('id').eq('slug', candidate).neq('id', before.id).limit(1);
      if (error) throw new Error(`Slug lookup failed: ${error.message}`);
      return Boolean(data?.length);
    });
  }

  if (!Object.keys(song).length && !Object.keys(version).length) return before;

  return withHistory(db, before, request.meta, async () => {
    // Version first: if it fails, the song row is left untouched.
    if (Object.keys(version).length) {
      const { error } = await db.from('SongVersion').update(version).eq('id', before.currentVersionId!);
      if (error) throw new Error(`Version update failed: ${error.message}`);
    }
    if (Object.keys(song).length) {
      const { error } = await db.from('Song').update(song).eq('id', before.id);
      if (isUniqueViolation(error)) throw new StudioError('Já existe uma música com essa ligação', 409);
      if (error) throw new Error(`Song update failed: ${error.message}`);
    }
  });
}
