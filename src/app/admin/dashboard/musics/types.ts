export interface AdminSong {
  id: string;
  title: string;
  type: string;
  createdAt: string;
  currentVersion?: {
    id: string;
    versionNumber: number;
    lyricsPlain: string;
  } | null;
  author?: {
    id: number | string;
    name: string | null;
    email?: string;
    image?: string | null;
    role?: string;
    banned?: boolean;
  };
}

export const SONG_TYPES = ['Adoração', 'Louvor', 'Contemplação', 'Entrada', 'Ofertório', 'Comunhão', 'Saída'];

export const authorName = (song: AdminSong) => song.author?.name || 'Utilizador desconhecido';

/** A API usa o id "unknown" quando a versão não tem autor. */
export const knownAuthor = (song: AdminSong) =>
  song.author && song.author.id !== 'unknown' ? song.author : null;

export const formatSongDate = (value: string) => new Date(value).toLocaleDateString('pt-PT');
