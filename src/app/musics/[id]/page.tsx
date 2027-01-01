import { notFound, permanentRedirect } from 'next/navigation';

import { getSongIndex } from '@/lib/data/song-index';
import { getPublicSong, getPublicSongFiles } from '@/lib/data/songs';
import { relatedSongs } from '@/lib/related-songs';
import { getContributors } from '@/lib/studio/contributors';
import { adminSupabase } from '@/lib/supabase-admin';
import SongView from './SongView';

interface MusicPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function MusicPage({ params, searchParams }: MusicPageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams ?? Promise.resolve({} as Record<string, string>)]);
  const song = await getPublicSong(id);

  if (!song) {
    notFound();
  }

  if (song.slug && song.slug !== id) {
    const kept = new URLSearchParams();
    for (const key of ['massId', 't']) {
      const value = query[key];
      if (typeof value === 'string' && value) kept.set(key, value);
    }
    permanentRedirect(`/musics/${song.slug}${kept.size ? `?${kept}` : ''}`);
  }

  // Problems with files, credits or suggestions must not hide the lyrics.
  const [files, contributors, related] = await Promise.all([
    getPublicSongFiles(song).catch(error => {
      console.error('[SONG_PAGE] Failed to load files', error);
      return null;
    }),
    getContributors(adminSupabase, song.id, song.currentVersion?.createdById ?? null).catch(error => {
      console.error('[SONG_PAGE] Failed to load contributors', error);
      return [];
    }),
    getSongIndex().then(index => relatedSongs(index, song.id)).catch(error => {
      console.error('[SONG_PAGE] Failed to load related songs', error);
      return [];
    }),
  ]);

  return <SongView song={song} files={files ?? []} filesUnavailable={files === null} contributors={contributors} related={related} />;
}
