/**
 * "Ver também": the songs whose lyrics have most in common with this one.
 * Words that few songs use weigh more (TF-IDF, cosine similarity).
 */
import type { IndexedSong } from '@/lib/song-search';

export type RelatedSong = Pick<IndexedSong, 'id' | 'title' | 'slug' | 'author'>;

/** From here up two lyrics are the same song in another version. */
const SAME_SONG = 0.8;

// Accent-free and singular, as `words` leaves them.
const COMMON = new Set(
  ('ainda ali antes aos aquele aqui assim ate bem bis cada com como coro das dela dele depois dos ela ele entao entre era ' +
    'essa esse esta estar este estou estrofe fazer fica foi for hoje isso isto lhe mai mas meu mesmo mil mim minha muito na ' +
    'nada nao nas nem no nos nossa nosso num numa onde para pela pelo poi por porque posso pra quando que quem quer quero ' +
    'refrao sao se sei sem sempre ser seu sim sobre sou sua tambem tao te tem tenho ter teu teus ti toda todo tu tua tudo ' +
    'uma vai vao vem ver voce vos').split(' '),
);

const words = (lyrics: string) =>
  (lyrics.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/\p{L}+/gu) ?? [])
    // "corações" and "caminhos" count as "coração" and "caminho".
    .map(word => word.replace(/oes$/, 'ao').replace(/s$/, ''))
    .filter(word => word.length > 2 && !COMMON.has(word));

type Vector = Map<string, number>;

const similarity = (a: Vector, b: Vector) => {
  let sum = 0;
  for (const [word, weight] of a) sum += weight * (b.get(word) ?? 0);
  return sum;
};

/** Unit vectors, so that the dot product is the cosine. */
function vectorise(songs: IndexedSong[]): Vector[] {
  const counts = songs.map(song => {
    const count: Vector = new Map();
    for (const word of words(song.lyrics)) count.set(word, (count.get(word) ?? 0) + 1);
    return count;
  });
  const songsWith: Vector = new Map();
  for (const count of counts) for (const word of count.keys()) songsWith.set(word, (songsWith.get(word) ?? 0) + 1);

  return counts.map(count => {
    const vector: Vector = new Map();
    for (const [word, times] of count) {
      vector.set(word, (1 + Math.log(times)) * Math.log(songs.length / songsWith.get(word)!));
    }
    const length = Math.hypot(...vector.values()) || 1;
    for (const [word, weight] of vector) vector.set(word, weight / length);
    return vector;
  });
}

export function relatedSongs(songs: IndexedSong[], songId: string, limit = 4): RelatedSong[] {
  const vectors = vectorise(songs);
  const own = vectors[songs.findIndex(song => song.id === songId)];
  if (!own) return [];

  const ranked = vectors
    .map((vector, index) => ({ song: songs[index], vector, score: similarity(own, vector) }))
    .filter(other => other.song.id !== songId && other.score > 0 && other.score < SAME_SONG)
    .sort((a, b) => b.score - a.score);

  // Two versions of one song must not take two places.
  const picked: typeof ranked = [];
  for (const other of ranked) {
    if (picked.length === limit) break;
    if (picked.every(chosen => similarity(chosen.vector, other.vector) < SAME_SONG)) picked.push(other);
  }
  return picked.map(({ song: { id, title, slug, author } }) => ({ id, title, slug, author }));
}
