/** Server-only: the one way a song is deleted. */
import { adminSupabase } from '@/lib/supabase-admin';
import { chunk, isMissingFunction, isMissingRelation } from '@/lib/postgrest';

export async function countSongReferences(songId: string) {
  const count = async (table: 'PlaylistItem' | 'MassItem' | 'MassTemplateItem') => {
    const { count: total, error } = await adminSupabase
      .from(table).select('*', { count: 'exact', head: true }).eq('songId', songId);
    if (error && !isMissingRelation(error)) throw error;
    return total || 0;
  };
  const [playlistItems, massItems, templateItems] = await Promise.all([
    count('PlaylistItem'), count('MassItem'), count('MassTemplateItem'),
  ]);
  return { playlist_items: playlistItems, mass_items: massItems, mass_template_items: templateItems };
}

/**
 * Deletes the database rows (atomically once the `delete_song` function exists),
 * then the storage objects, so rows never point at removed files.
 * `removeMassReferences` also removes the song from masses and mass templates.
 */
export async function deleteSong(songId: string, { removeMassReferences }: { removeMassReferences: boolean }) {
  const { data: versions, error: versionsError } = await adminSupabase
    .from('SongVersion').select('id').eq('songId', songId);
  if (versionsError) throw versionsError;
  const versionIds = (versions || []).map((version) => version.id);

  const fileKeys: string[] = [];
  for (const ids of chunk(versionIds, 100)) {
    const { data, error } = await adminSupabase.from('SongFile').select('fileKey').in('songVersionId', ids);
    if (error) throw error;
    fileKeys.push(...(data || []).map((file) => file.fileKey).filter(Boolean));
  }

  const { error: rpcError } = await adminSupabase.rpc('delete_song', {
    p_song_id: songId, p_remove_mass_references: removeMassReferences,
  });
  if (rpcError) {
    if (!isMissingFunction(rpcError)) throw rpcError;
    const remove = async (query: PromiseLike<{ error: any }>) => {
      const { error } = await query;
      if (error && !isMissingRelation(error)) throw error;
    };
    if (removeMassReferences) {
      await remove(adminSupabase.from('MassItem').delete().eq('songId', songId));
      await remove(adminSupabase.from('MassTemplateItem').delete().eq('songId', songId));
    }
    await remove(adminSupabase.from('PlaylistItem').delete().eq('songId', songId));
    await remove(adminSupabase.from('Favorite').delete().eq('songId', songId));
    await remove(adminSupabase.from('Star').delete().eq('songId', songId));
    await remove(adminSupabase.from('Song').update({ currentVersionId: null }).eq('id', songId));
    for (const ids of chunk(versionIds, 100)) {
      await remove(adminSupabase.from('SongFile').delete().in('songVersionId', ids));
    }
    await remove(adminSupabase.from('SongVersion').delete().eq('songId', songId));
    await remove(adminSupabase.from('Song').delete().eq('id', songId));
  }

  for (const keys of chunk(fileKeys, 100)) {
    const { error } = await adminSupabase.storage.from('songs').remove(keys);
    if (error) console.error('[SONG_DELETE] storage objects left behind', { songId, keys, message: error.message });
  }
  return { versionsDeleted: versionIds.length, filesDeleted: fileKeys.length };
}
