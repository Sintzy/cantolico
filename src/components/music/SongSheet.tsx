import { renderSongHtml, type RenderOptions } from "@/lib/music";

import "@/styles/song-sheet.css";

/** The single way a song is displayed. renderSongHtml escapes all user text. */
export function SongSheet({ source, className, ...options }: RenderOptions & { source: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: renderSongHtml(source, options) }} />;
}
