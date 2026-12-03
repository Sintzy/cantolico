import { NextResponse } from 'next/server';
import { withRoute } from '@/lib/api/route';
import { hasRole } from '@/lib/auth/roles';
import { logUserAction } from '@/lib/logging-helpers';
import { isSafeId } from '@/lib/postgrest';
import { revalidateSongs } from '@/lib/revalidate-songs';
import { parseOptionalText } from '@/lib/song-payload';
import { loadSong, StudioError, type StudioSong } from '@/lib/studio/history';
import { readBody, studioError } from '@/lib/studio/http';
import { saveSong } from '@/lib/studio/save-song';
import { stateHash } from '@/lib/studio/song-state';
import { adminSupabase } from '@/lib/supabase-admin';

type Context = { params: Promise<{ id: string }> };

const view = (song: StudioSong, canPublish: boolean, hasAudio = false) => ({
  id: song.id, slug: song.slug, state: song.state, hash: stateHash(song.state), canPublish, hasAudio,
});

/** Whether the current version has an uploaded recording, for the quality checklist. */
async function hasAudio(song: StudioSong) {
  if (!song.currentVersionId) return false;
  const { count, error } = await adminSupabase
    .from('SongFile')
    .select('id', { count: 'exact', head: true })
    .eq('songVersionId', song.currentVersionId)
    .eq('fileType', 'AUDIO');
  if (error) throw new Error(`Song files lookup failed: ${error.message}`);
  return (count ?? 0) > 0;
}

/** The song as the Studio edits it. Anyone signed in may open it to suggest changes. */
export const GET = withRoute({ auth: 'user' }, async (_request, { params }: Context, session) => {
  try {
    const { id } = await params;
    const song = isSafeId(id) ? await loadSong(adminSupabase, id) : null;
    if (!song) throw new StudioError('Música não encontrada', 404);
    return NextResponse.json(view(song, hasRole(session.user.role, 'REVIEWER'), await hasAudio(song)));
  } catch (error) {
    return studioError(error, 'STUDIO_SONG_GET');
  }
});

/** Publishes an edit directly. */
export const PUT = withRoute({ auth: 'reviewer' }, async (request, { params }: Context, session) => {
  try {
    const { id } = await params;
    if (!isSafeId(id)) throw new StudioError('Música não encontrada', 404);
    const body = await readBody(request);
    const song = await saveSong(adminSupabase, {
      songId: id,
      input: body,
      expectedHash: body.expectedHash,
      meta: { editorId: session.user.id, origin: 'edit', note: parseOptionalText(body.changeNote, 'Nota', 1000) },
    });
    await revalidateSongs();
    await logUserAction('song.updated', { song_id: id, slug: song.slug });
    return NextResponse.json(view(song, true));
  } catch (error) {
    return studioError(error, 'STUDIO_SONG_PUT');
  }
});
