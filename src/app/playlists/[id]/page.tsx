import { notFound } from 'next/navigation';
import { adminSupabase } from '@/lib/supabase-admin';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import { getPlaylistAccess } from '@/lib/data/playlists';
import { parseTagsFromPostgreSQL } from '@/lib/utils';
import PlaylistPageClient from './page.client';

export const dynamic = 'force-dynamic';

interface PlaylistPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function PlaylistPage({ params }: PlaylistPageProps) {
  const { id } = await params;

  // Same access rule as the API. Failures reach error.tsx; private playlists look missing.
  const viewer = await getAuthenticatedUser();
  const access = await getPlaylistAccess(id, viewer && { id: viewer.supabaseUserId, email: viewer.email, role: viewer.role });
  if (!access || !access.canView) {
    notFound();
  }
  const playlist = { ...access.playlist, isPublic: Boolean(access.playlist.isPublic), visibility: access.visibility };

  // Fetch items with optimized queries
  const { data: playlistItems, error: itemsError } = await adminSupabase
    .from('PlaylistItem')
    .select(`
      id,
      order,
      songId,
      note,
      createdAt
    `)
    .eq('playlistId', id)
    .order('order', { ascending: true });
  if (itemsError) {
    throw new Error(`Playlist items lookup failed: ${itemsError.message}`);
  }

  // Fetch only necessary song data
  let songsData: any[] = [];
  if (playlistItems && playlistItems.length > 0) {
    const songIds = playlistItems.map(item => item.songId);

    const { data: songs } = await adminSupabase
      .from('Song')
      .select(`
        id,
        title,
        slug,
        tags,
        SongVersion!Song_currentVersionId_fkey (sourceText, youtubeLink, spotifyLink)
      `)
      .in('id', songIds);

    if (songs) {
      songsData = songs;
    }
  }

  // Format items
  const items = (playlistItems || []).map(item => {
    const song = songsData.find(s => s.id === item.songId);
    return {
      id: item.id,
      order: item.order,
      songId: item.songId,
      note: item.note,
      song: song ? {
        id: song.id,
        title: song.title,
        slug: song.slug,
        tags: parseTagsFromPostgreSQL(song.tags),
        version: (Array.isArray(song.SongVersion) ? song.SongVersion[0] : song.SongVersion) ?? null,
      } : null,
    };
  });

  // Fetch user info
  const { data: user } = await adminSupabase
    .from('User')
    .select('id, name, image')
    .eq('id', playlist.userId)
    .single();

  const playlistData = {
    ...playlist,
    user: user || null,
    items,
  };

  return <PlaylistPageClient initialPlaylist={playlistData} />;
}
