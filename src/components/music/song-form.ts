/** The fields every song form shares, and how they are sent. */
import { Instrument, SongType } from '@/lib/constants';
import { savedLyrics } from '@/lib/music';

export interface SongFormValue {
  title: string;
  author: string;
  type: SongType;
  instrument: Instrument | '';
  capo: number;
  moments: string[];
  tags: string[];
  markdown: string;
  youtubeLink: string;
  spotifyLink: string;
}

export const emptySongForm = (instrument: Instrument | '' = Instrument.GUITARRA): SongFormValue => ({
  title: '', author: '', type: SongType.ACORDES, instrument, capo: 0,
  moments: [], tags: [], markdown: '', youtubeLink: '', spotifyLink: '',
});

/** What still has to be filled in before the song can be sent. */
export function missingFields(song: SongFormValue): string[] {
  const missing: string[] = [];
  if (!song.title.trim()) missing.push('título');
  if (!song.instrument) missing.push('instrumento');
  if (song.moments.length === 0) missing.push('momento litúrgico');
  if (song.type === SongType.ACORDES && !song.markdown.trim()) missing.push('letra');
  return missing;
}

export function appendSongFields(data: FormData, song: SongFormValue) {
  data.append('title', song.title.trim());
  data.append('author', song.author.trim());
  data.append('instrument', song.instrument);
  data.append('type', song.type);
  data.append('capo', String(song.capo));
  data.append('markdown', savedLyrics(song.markdown));
  data.append('tags', song.tags.join(','));
  data.append('moments', JSON.stringify(song.moments));
  data.append('youtubeLink', song.youtubeLink.trim());
  data.append('spotifyLink', song.spotifyLink.trim());
}

export const parseTagInput = (input: string) =>
  input.split(',').map(tag => tag.trim()).filter(Boolean);
