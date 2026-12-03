"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { History, PenLine, Search, SearchX } from "lucide-react";

import { EmptyState, QualityMeter, SongIcon, StudioPage, surface } from "@/components/studio/kit";
import { Notice } from "@/components/studio/Notice";
import { useJson } from "@/components/studio/useJson";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSession } from "@/hooks/useClerkSession";
import { hasRole, parseRole } from "@/lib/auth/roles";
import { NEED_LABELS, NEED_ORDER, type CheckId } from "@/lib/studio/health";
import type { LibrarySong } from "@/lib/studio/library";

const SORTS = {
  help: { label: "Precisa de mais ajuda", compare: (a: LibrarySong, b: LibrarySong) => a.score - b.score || a.title.localeCompare(b.title, "pt") },
  title: { label: "Título (A–Z)", compare: (a: LibrarySong, b: LibrarySong) => a.title.localeCompare(b.title, "pt") },
  recent: { label: "Alterados recentemente", compare: (a: LibrarySong, b: LibrarySong) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") },
};
type Sort = keyof typeof SORTS;
const PAGE = 30;

const normalise = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default function LibraryPage() {
  const { data, error, reload } = useJson<{ songs: LibrarySong[] }>("/api/studio/library");
  const { data: session } = useSession();
  const role = parseRole(session?.user?.role);
  const canPublish = Boolean(role && hasRole(role, "REVIEWER"));
  const [text, setText] = useState("");
  const [need, setNeed] = useState<CheckId | null>(null);
  const [sort, setSort] = useState<Sort>("help");
  const [shown, setShown] = useState(PAGE);

  // "Onde podes ajudar" links here with ?falta=…
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("falta") as CheckId | null;
    if (wanted && wanted in NEED_LABELS) setNeed(wanted);
  }, []);

  const choose = (value: CheckId | null) => {
    setNeed(value);
    setShown(PAGE);
    const address = new URL(window.location.href);
    if (value) address.searchParams.set("falta", value); else address.searchParams.delete("falta");
    window.history.replaceState(null, "", address);
  };

  const counts = useMemo(() => {
    const result = new Map<CheckId, number>();
    for (const song of data?.songs ?? []) for (const id of song.missing) result.set(id, (result.get(id) ?? 0) + 1);
    return result;
  }, [data]);

  const songs = useMemo(() => {
    const query = normalise(text.trim());
    return (data?.songs ?? [])
      .filter(song => (!need || song.missing.includes(need)) && (!query || normalise(song.title).includes(query)))
      .sort(SORTS[sort].compare);
  }, [data, text, need, sort]);

  const complete = data ? data.songs.filter(song => song.score === 100).length : 0;

  return (
    <StudioPage
      title="Biblioteca"
      description={data ? `${data.songs.length} cânticos · ${complete} completos. Escolhe o que falta e ajuda a completar.` : "Todos os cânticos publicados e o que ainda lhes falta."}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <Input type="search" aria-label="Procurar cântico" placeholder="Procurar pelo título…" value={text} onChange={event => { setText(event.target.value); setShown(PAGE); }} className="h-11 pl-9" />
        </div>
        <Select value={sort} onValueChange={value => setSort(value as Sort)}>
          <SelectTrigger aria-label="Ordenar" className="h-11 w-full sm:w-60"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(SORTS).map(([value, option]) => <SelectItem key={value} value={value}>{option.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div role="group" aria-label="Mostrar cânticos" className="flex flex-wrap gap-1.5">
        {[null, ...NEED_ORDER.filter(id => !data || counts.has(id) || need === id)].map(id => (
          <button key={id ?? "all"} type="button" aria-pressed={need === id} onClick={() => choose(id)} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-stone-200 px-4 text-sm font-medium text-stone-600 transition-colors aria-pressed:bg-stone-900 aria-pressed:text-white">
            {id ? NEED_LABELS[id] : "Todos"}
            {data && <span className="text-xs tabular-nums opacity-70">{id ? counts.get(id) ?? 0 : data.songs.length}</span>}
          </button>
        ))}
      </div>

      {error ? (
        <Notice tone="error">{error} <button type="button" className="underline" onClick={reload}>Tentar novamente</button></Notice>
      ) : !data ? (
        <p role="status" className="text-sm text-stone-500">A carregar a biblioteca…</p>
      ) : songs.length === 0 ? (
        <EmptyState icon={SearchX} title={need && !text ? "Nada por fazer aqui" : "Nenhum cântico encontrado"}>
          {need && !text ? "Todos os cânticos já cumprem isto. Obrigado a quem ajudou!" : "Experimenta outras palavras ou outro filtro."}
        </EmptyState>
      ) : (
        <>
          <p className="sr-only" aria-live="polite">{songs.length} cânticos</p>
          <ul className="space-y-3">
            {songs.slice(0, shown).map(song => (
              <li key={song.id} className={`${surface} group relative flex flex-wrap items-center gap-4 p-4 transition-shadow hover:shadow-sm`}>
                <SongIcon />
                <div className="min-w-0 flex-1 basis-48">
                  <Link href={`/studio/songs/${song.id}`} prefetch={false} className="font-semibold text-stone-900 after:absolute after:inset-0 after:rounded-xl group-hover:text-rose-700">{song.title}</Link>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <QualityMeter score={song.score} />
                    {song.missing.slice(0, 3).map(id => (
                      <span key={id} className="whitespace-nowrap rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">{NEED_LABELS[id]}</span>
                    ))}
                    {song.missing.length > 3 && <span className="text-xs text-stone-500">+{song.missing.length - 3}</span>}
                  </div>
                </div>
                <div className="relative ml-auto flex items-center gap-1">
                  <Link href={`/studio/songs/${song.id}/history`} prefetch={false} aria-label={`Histórico de ${song.title}`} title="Histórico" className="flex h-11 w-11 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900">
                    <History className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link href={`/studio/songs/${song.id}`} prefetch={false} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-stone-200 px-3 text-sm font-medium text-stone-700 hover:bg-stone-50">
                    <PenLine className="h-4 w-4" aria-hidden="true" /> {canPublish ? "Editar" : "Sugerir"}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          {shown < songs.length && (
            <div className="text-center">
              <button type="button" onClick={() => setShown(value => value + PAGE)} className="inline-flex min-h-11 items-center rounded-lg border border-stone-200 px-5 text-sm font-medium text-stone-700 hover:bg-stone-50">
                Mostrar mais ({songs.length - shown})
              </button>
            </div>
          )}
        </>
      )}
    </StudioPage>
  );
}
