import { notFound, permanentRedirect } from 'next/navigation';

import { getPublicSong, getPublicSongFiles } from '@/lib/data/songs';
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

  // A storage problem must not hide the lyrics.
  const files = await getPublicSongFiles(song).catch(error => {
    console.error('[SONG_PAGE] Failed to load files', error);
    return null;
  });

  return <SongView song={song} files={files ?? []} filesUnavailable={files === null} />;
}
