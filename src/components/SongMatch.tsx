import { getLiturgicalMomentLabel } from "@/lib/constants";
import type { Snippet, SongHit } from "@/lib/song-search";

export function LyricSnippet({ snippet, className = "" }: { snippet: Snippet; className?: string }) {
  return (
    <span className={`block truncate text-xs text-stone-500 ${className}`}>
      {snippet.before}<mark className="rounded-sm bg-rose-50 font-medium text-rose-700">{snippet.match}</mark>{snippet.after}
    </span>
  );
}

/** A search result: title, author, and the lyric line that matched or else the moments. */
export function SongMatch({ song }: { song: SongHit }) {
  return (
    <span className="block min-w-0">
      <span className="block truncate text-sm font-medium text-stone-900">
        {song.title}
        {song.author && <span className="font-normal text-stone-500"> · {song.author}</span>}
      </span>
      {song.snippet
        ? <LyricSnippet snippet={song.snippet} />
        : song.moments.length > 0 && <span className="block truncate text-xs text-stone-500">{song.moments.map(getLiturgicalMomentLabel).join(", ")}</span>}
    </span>
  );
}
