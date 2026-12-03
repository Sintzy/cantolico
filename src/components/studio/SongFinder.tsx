"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { History, Pencil, Search, SearchX } from "lucide-react";

import { LyricSnippet } from "@/components/SongMatch";
import { Input } from "@/components/ui/input";
import type { SongHit } from "@/lib/song-search";
import { EmptyState, SongIcon, surface } from "./kit";
import { Notice } from "./Notice";
import { useJson } from "./useJson";

const heading = "text-sm font-semibold uppercase tracking-widest text-stone-500";

/** A search for published songs, with the shortcuts passed in between it and the results. */
export function SongFinder({ isReviewer, children }: { isReviewer: boolean; children: React.ReactNode }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const { data, error } = useJson<{ songs: SongHit[] }>(`/api/musics/search?limit=8&q=${encodeURIComponent(query)}`);

  return (
    <div className="space-y-6">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" aria-hidden="true" />
        <Input type="search" aria-label="Procurar cântico" placeholder={`Título ou letra do cântico a ${isReviewer ? "editar" : "melhorar"}…`} value={text} onChange={event => setText(event.target.value)} className="h-14 rounded-xl pl-12 text-base" />
      </div>

      {/* While searching, the results come first. */}
      {!query && children}

      <section aria-labelledby="studio-songs" className="space-y-3">
        <h2 id="studio-songs" className={heading}>{query ? "Resultados" : "Adicionados recentemente"}</h2>
        {error ? <Notice tone="error">{error}</Notice> : !data ? (
          <p role="status" className="text-sm text-stone-500">A carregar cânticos…</p>
        ) : data.songs.length === 0 ? (
          <EmptyState icon={SearchX} title="Nenhum cântico encontrado">
            Experimenta outras palavras, ou <Link href="/studio/new" prefetch={false} className="underline">cria o cântico</Link>.
          </EmptyState>
        ) : (
          <ul className="grid gap-3 xl:grid-cols-2">
            {data.songs.map(song => (
              <li key={song.id} className={`${surface} group relative flex items-center gap-4 p-4 transition-shadow hover:shadow-sm`}>
                <SongIcon />
                <Link href={`/studio/songs/${song.id}`} prefetch={false} className="min-w-0 flex-1 after:absolute after:inset-0 after:rounded-xl">
                  <span className="line-clamp-1 font-semibold text-stone-900 group-hover:text-rose-700">{song.title}</span>
                  {song.snippet && <LyricSnippet snippet={song.snippet} />}
                  <span className="flex items-center gap-1 text-xs text-stone-500"><Pencil className="h-3 w-3" aria-hidden="true" /> {isReviewer ? "Editar" : "Sugerir alteração"}</span>
                </Link>
                <Link href={`/studio/songs/${song.id}/history`} prefetch={false} aria-label={`Histórico de ${song.title}`} title="Histórico" className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900">
                  <History className="h-4 w-4" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
