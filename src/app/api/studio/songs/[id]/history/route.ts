import { NextResponse } from 'next/server';
import { withRoute } from '@/lib/api/route';
import { hasRole } from '@/lib/auth/roles';
import { logUserAction } from '@/lib/logging-helpers';
import { isSafeId } from '@/lib/postgrest';
import { revalidateSongs } from '@/lib/revalidate-songs';
import { listRevisions, loadSong, StudioError } from '@/lib/studio/history';
import { readBody, studioError } from '@/lib/studio/http';
import { saveSong } from '@/lib/studio/save-song';
import { stateHash } from '@/lib/studio/song-state';
import { userProfiles } from '@/lib/studio/suggestions';
import { adminSupabase } from '@/lib/supabase-admin';

type Context = { params: Promise<{ id: string }> };

async function findSong(params: Context['params']) {
  const { id } = await params;
  const song = isSafeId(id) ? await loadSong(adminSupabase, id) : null;
  if (!song) throw new StudioError('Música não encontrada', 404);
  return song;
}

/** Every version of a song, for anyone signed in. People appear by name and picture only. */
export const GET = withRoute({ auth: 'user' }, async (_request, { params }: Context, session) => {
  try {
    const song = await findSong(params);
    const { available, revisions } = await listRevisions(adminSupabase, song.id);
    const people = await userProfiles(adminSupabase, revisions.flatMap(revision => [revision.editorId, revision.approverId]));
    return NextResponse.json({
      available,
      song: { id: song.id, slug: song.slug, title: song.state.title, hash: stateHash(song.state) },
      canRestore: hasRole(session.user.role, 'REVIEWER'),
      revisions: revisions.map(({ editorId, approverId, suggestionId: _suggestion, songId: _song, ...revision }) => ({
        ...revision,
        editorName: people.get(editorId!)?.name ?? null,
        editorImage: people.get(editorId!)?.image ?? null,
        approverName: people.get(approverId!)?.name ?? null,
      })),
    });
  } catch (error) {
    return studioError(error, 'STUDIO_HISTORY_GET');
  }
});

/** Brings an earlier version back, as a new version. */
export const POST = withRoute({ auth: 'reviewer' }, async (request, { params }: Context, session) => {
  try {
    const song = await findSong(params);
    const body = await readBody(request);
    if (typeof body.expectedHash !== 'string') throw new StudioError('Falta a versão atual', 400);
    const { revisions } = await listRevisions(adminSupabase, song.id);
    const revision = revisions.find(item => item.id === body.revisionId);
    if (!revision) throw new StudioError('Versão não encontrada', 404);
    await saveSong(adminSupabase, {
      songId: song.id,
      input: revision.snapshot,
      trusted: true,
      expectedHash: body.expectedHash,
      meta: { editorId: session.user.id, origin: 'restore', note: `Reposta a versão ${revision.number}` },
    });
    await revalidateSongs();
    await logUserAction('song.restored', { song_id: song.id, revision: revision.number });
    return NextResponse.json({ success: true });
  } catch (error) {
    return studioError(error, 'STUDIO_HISTORY_RESTORE');
  }
});
