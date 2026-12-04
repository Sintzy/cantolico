'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Check, ChevronLeft, ChevronRight, Church, Clock3, ExternalLink, Info, LoaderCircle, LocateFixed, MapPin, Search, Sparkles } from 'lucide-react';
import { ErrorState } from '@/components/ErrorState';
import { GenerateMassButton } from './GenerateMassButton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

type Song = { id: string; title: string; slug: string | null; tags: string[]; why?: { season?: string; reading?: string; reference?: string; words?: string[] } };
type Suggestion = { key: string; label: string; guidance: string; songs: Song[] };
type ChurchResult = {
  id: number;
  nome: string;
  endereco?: string | null;
  url: string;
  distancia_m?: number;
  estado?: 'a_decorrer' | 'hoje' | 'outro_dia' | 'sem_horario';
  proxima_missa?: { hora?: string | null; dia?: string | null; minutos_ate?: number | null } | null;
  horario_condicional?: boolean;
  aviso?: { texto?: string | null; missa_alternada?: boolean } | null;
};
type Data = {
  celebration: {
    date: string;
    title: string;
    color: string | null;
    summary?: {
      name?: string;
      rank?: string;
      rite?: string;
      readings: Array<{ kind: 'FIRST_READING' | 'SECOND_READING' | 'PSALM' | 'GOSPEL'; reference: string; alternative?: string }>;
      alternatives: string[];
    };
  };
  suggestions: Suggestion[];
  source: { name: string; url: string };
  catalogAvailable: boolean;
};

const colorClasses: Record<string, string> = {
  VERDE: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  ROXO: 'border-violet-200 bg-violet-50 text-violet-800',
  BRANCO: 'border-stone-200 bg-stone-100 text-stone-600',
  VERMELHO: 'border-red-200 bg-red-50 text-red-800',
  ROSA: 'border-pink-200 bg-pink-50 text-pink-800',
};

function localToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function moveDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString('en-CA');
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`));
}

function isoDateInLisbon(value: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}

function nextMassDate(church: ChurchResult) {
  const minutes = church.proxima_missa?.minutos_ate;
  if (typeof minutes !== 'number' || minutes < 0) return null;
  return isoDateInLisbon(new Date(Date.now() + minutes * 60_000));
}

function massLabel(church: ChurchResult) {
  const next = church.proxima_missa;
  if (!next?.hora || !next.dia) return 'Horário de missa indisponível';
  if (church.estado === 'a_decorrer') return `Missa a decorrer · começou às ${next.hora}`;
  return `${next.dia}, ${next.hora}`;
}

function distanceLabel(meters?: number) {
  if (typeof meters !== 'number') return null;
  return meters < 1000 ? `${meters} m` : `${(meters / 1000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} km`;
}

function reasonLabel(why: NonNullable<Song['why']>) {
  const reading = why.reading ? `${why.reading} (${why.reference})${why.words?.length ? `: ${why.words.join(', ')}` : ''}` : null;
  return [why.season, reading].filter(Boolean).join(' · ');
}

const readingLabels = {
  FIRST_READING: '1ª leitura',
  SECOND_READING: '2ª leitura',
  PSALM: 'Salmo',
  GOSPEL: 'Evangelho',
} as const;

export default function SuggestionsPageClient() {
  const [date, setDate] = useState(localToday);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [locality, setLocality] = useState('');
  const [churches, setChurches] = useState<ChurchResult[]>([]);
  const [churchLoading, setChurchLoading] = useState(false);
  const [churchError, setChurchError] = useState<string | null>(null);
  const [selectedChurch, setSelectedChurch] = useState<ChurchResult | null>(null);
  const [isChurchSearchOpen, setIsChurchSearchOpen] = useState(false);

  // `?data=` brings someone back to the day they were preparing, for example after signing in.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('data');
    if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested)) setDate(requested);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    fetch(`/api/sugestoes?date=${date}&format=2`, { signal: controller.signal, cache: 'no-store' })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(setData)
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [date, attempt]);

  const celebrationSummary = data?.celebration.summary;
  const alternativeCelebrations = celebrationSummary?.alternatives || [];

  async function findChurches(url: string) {
    setChurchLoading(true);
    setChurchError(null);
    setSelectedChurch(null);
    try {
      const response = await fetch(url, { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Não foi possível pesquisar igrejas.');
      setChurches(payload.igrejas || []);
    } catch (searchError) {
      setChurches([]);
      setChurchError(searchError instanceof Error ? searchError.message : 'Não foi possível pesquisar igrejas.');
    } finally {
      setChurchLoading(false);
    }
  }

  function searchLocality(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = locality.trim();
    if (query.length < 2) {
      setChurchError('Escreve pelo menos 2 caracteres para pesquisar uma localidade.');
      return;
    }
    void findChurches(`/api/horarios-missas?mode=locality&q=${encodeURIComponent(query)}`);
  }

  function useLocation() {
    if (!navigator.geolocation) {
      setChurchError('Este navegador não suporta a localização. Pesquisa pela localidade.');
      return;
    }
    setChurchError(null);
    navigator.geolocation.getCurrentPosition(
      position => void findChurches(`/api/horarios-missas?mode=near&lat=${position.coords.latitude}&lng=${position.coords.longitude}`),
      () => setChurchError('Não foi possível obter a tua localização. Pesquisa pela localidade.'),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }

  function prepareForChurch(church: ChurchResult) {
    setSelectedChurch(church);
    const churchDate = nextMassDate(church);
    if (churchDate) setDate(churchDate);
    setIsChurchSearchOpen(false);
  }

  return (
    <div className="relative min-h-screen w-full bg-white">
      <header className="border-b border-stone-100 bg-white pt-20 pb-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 md:px-8">
          <Link href="/musics" className="mb-6 inline-flex items-center gap-1.5 text-sm text-stone-500 transition-colors hover:text-stone-900">
            <ChevronLeft className="h-3.5 w-3.5" /> Músicas
          </Link>
          <div className="mb-3 flex items-center gap-3">
            <span className="text-sm text-rose-700">✝</span>
            <span className="h-px w-6 bg-stone-300" />
            <span className="text-xs font-medium uppercase tracking-[0.18em] text-stone-500">Preparação da Missa</span>
          </div>
          <h1 className="mb-3 font-display text-3xl leading-tight text-stone-900 sm:text-4xl md:text-5xl">Sugestões de cânticos</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-stone-500 sm:text-base">Prepara cada momento da Missa a partir do calendário litúrgico e da biblioteca Cantólico.</p>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-3 py-6 pb-20 sm:gap-10 sm:px-4 sm:py-8 sm:pb-8 md:px-8 md:py-14">
        <section className="border-b border-stone-100 pb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-center gap-3">
              <button aria-label="Dia anterior" onClick={() => setDate(current => moveDate(current, -1))} className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-stone-200 text-stone-500 transition-colors hover:bg-stone-50 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"><ChevronLeft className="h-4 w-4" /></button>
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-stone-500">Celebração escolhida</p>
                <p className="mt-1 font-medium text-stone-900">{dateLabel(date)}</p>
              </div>
              <button aria-label="Dia seguinte" onClick={() => setDate(current => moveDate(current, 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-stone-200 text-stone-500 transition-colors hover:bg-stone-50 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <div className="flex items-center gap-2">
              <input aria-label="Escolher data" type="date" value={date} onChange={event => setDate(event.target.value)} className="h-9 min-w-0 rounded-md border border-stone-200 bg-white px-3 text-sm text-stone-700 outline-none transition-colors focus:border-rose-700 focus:ring-2 focus:ring-rose-700/15" />
              <Dialog open={isChurchSearchOpen} onOpenChange={setIsChurchSearchOpen}>
                <DialogTrigger asChild>
                  <button type="button" className="inline-flex h-9 items-center gap-2 rounded-md border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"><MapPin className="h-4 w-4 text-rose-700" /><span className="hidden sm:inline">Onde vais à Missa?</span><span className="sm:hidden">Missa</span></button>
                </DialogTrigger>
                <DialogContent className="max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-[42rem] gap-0 overflow-hidden border-stone-200 bg-white p-0 shadow-2xl sm:max-w-[42rem]">
                  <DialogHeader className="gap-1 px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
                    <DialogTitle className="text-xl font-semibold tracking-tight text-stone-900">Onde vais à Missa?</DialogTitle>
                    <DialogDescription className="max-w-md text-sm leading-relaxed text-stone-500">Escolhe uma igreja para preparar os cânticos da próxima celebração.</DialogDescription>
                  </DialogHeader>
                  <div className="overflow-y-auto border-t border-stone-100 px-5 py-4 sm:px-6 sm:py-5">
                    <form onSubmit={searchLocality} className="flex gap-2">
                      <label className="sr-only" htmlFor="church-locality">Localidade</label>
                      <div className="relative min-w-0 flex-1"><MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" /><input id="church-locality" value={locality} onChange={event => setLocality(event.target.value)} placeholder="Localidade, por exemplo Fátima" className="h-10 w-full rounded-md border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm text-stone-800 outline-none transition-colors placeholder:text-stone-500 focus:border-rose-700 focus:ring-2 focus:ring-rose-700/15" /></div>
                      <button type="button" onClick={useLocation} disabled={churchLoading} title="Usar a minha localização" aria-label="Usar a minha localização" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-stone-200 bg-white text-stone-500 transition-colors hover:border-stone-300 hover:bg-stone-50 hover:text-rose-800 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"><LocateFixed className="h-4 w-4" /></button>
                      <button type="submit" disabled={churchLoading} className="inline-flex h-10 items-center justify-center rounded-md bg-stone-900 px-3 text-sm font-medium text-white transition-colors hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"><Search className="h-4 w-4" /><span className="sr-only">Pesquisar</span></button>
                    </form>

                    {churchLoading && <p className="mt-4 flex items-center gap-2 text-sm text-stone-500"><LoaderCircle className="h-4 w-4 animate-spin text-rose-700" /> A procurar missas…</p>}
                    {churchError && <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{churchError}</p>}
                    {!churchLoading && !churchError && churches.length === 0 && <p className="mt-4 text-sm text-stone-500">Pesquisa uma localidade ou usa a localização.</p>}

                    {churches.length > 0 && (
                      <div className="mt-4 divide-y divide-stone-100 overflow-hidden rounded-md border border-stone-200 bg-white">
                        {churches.map(church => {
                          const isSelected = selectedChurch?.id === church.id;
                          const scheduledDate = nextMassDate(church);
                          return <article key={church.id} className={`px-4 py-3.5 transition-colors ${isSelected ? 'bg-rose-50/60' : 'hover:bg-stone-50/70'}`}>
                            <div className="flex min-w-0 items-start gap-3"><Church className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" /><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><h3 className="truncate text-sm font-semibold text-stone-900">{church.nome}</h3>{distanceLabel(church.distancia_m) && <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-xs tabular-nums text-stone-600">{distanceLabel(church.distancia_m)}</span>}</div>{church.endereco && <p className="mt-1 truncate text-xs leading-relaxed text-stone-500">{church.endereco}</p>}</div></div>
                            <div className="mt-2.5 flex items-center justify-between gap-3 pl-7"><p className="flex min-w-0 items-center gap-1.5 truncate text-sm text-stone-700"><Clock3 className="h-3.5 w-3.5 shrink-0 text-rose-700" />{massLabel(church)}</p><button type="button" onClick={() => prepareForChurch(church)} disabled={!scheduledDate} className="shrink-0 text-sm font-medium text-rose-700 transition-colors hover:text-rose-900 disabled:cursor-not-allowed disabled:text-stone-500">{isSelected ? <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" /> Escolhida</span> : scheduledDate ? 'Preparar' : 'Sem horário'}</button></div>
                            {(church.horario_condicional || church.aviso?.texto || church.aviso?.missa_alternada) && <p className="mt-2 line-clamp-1 pl-7 text-xs text-amber-800">{church.aviso?.texto || 'Horário sujeito a confirmação.'}</p>}
                            <a href={church.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 pl-7 text-[11px] text-stone-500 transition-colors hover:text-stone-600">Fonte: horariosmissas.pt <ExternalLink className="h-3 w-3" /></a>
                          </article>;
                        })}
                      </div>
                    )}
                  </div>
                </DialogContent>
              </Dialog>
              <button onClick={() => setDate(localToday())} className="h-9 rounded-md bg-stone-900 px-3 text-sm font-medium text-white transition-colors hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700">Hoje</button>
            </div>
          </div>
        </section>

        {loading && <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-stone-500"><LoaderCircle className="h-5 w-5 animate-spin text-rose-700" /> A preparar sugestões…</div>}
        {!loading && error && <ErrorState title="Não foi possível consultar o calendário agora." description="Tenta novamente dentro de instantes." onRetry={() => setAttempt(value => value + 1)} />}

        {!loading && !error && data && (
          <>
            <section className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-600"><BookOpen className="h-5 w-5" /></span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-[0.18em] text-stone-500">Liturgia do dia · {dateLabel(data.celebration.date)}</p>
                    <h2 className="mt-2 font-display text-2xl leading-tight text-stone-900 sm:text-3xl">{data.celebration.summary?.name || data.celebration.title}</h2>
                    {data.celebration.summary?.name && <p className="mt-2 text-sm text-stone-500">{data.celebration.title}</p>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 pl-[54px] sm:pl-0">
                  {data.celebration.summary?.rank && <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-600">{data.celebration.summary.rank}</span>}
                  {data.celebration.color && <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${colorClasses[data.celebration.color] || 'border-stone-200 bg-stone-100 text-stone-600'}`}>{data.celebration.color}</span>}
                </div>
              </div>
              {data.celebration.summary?.rite && (
                <div className="ml-[54px] mt-3 flex items-center gap-1.5 text-sm text-stone-500">
                  <p>{data.celebration.summary.rite}</p>
                  {alternativeCelebrations.length > 0 && (
                    <Dialog>
                      <DialogTrigger asChild>
                        <button aria-label="Ver celebrações particulares e notas do calendário" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-stone-100 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700">
                          <Info className="h-4 w-4" />
                        </button>
                      </DialogTrigger>
                      <DialogContent className="max-h-[80vh] overflow-y-auto bg-white sm:max-w-xl">
                        <DialogHeader>
                          <DialogTitle>Outras celebrações neste dia</DialogTitle>
                          <DialogDescription>Indicações próprias de dioceses, institutos e comunidades presentes na Agenda Litúrgica do SNL.</DialogDescription>
                        </DialogHeader>
                        <ul className="space-y-3">
                          {alternativeCelebrations.map((alternative, index) => (
                            <li key={alternative} className="border-l-2 border-rose-200 pl-3 text-sm leading-relaxed text-stone-600"><span className="mr-2 text-xs font-semibold text-rose-700">{index + 1}.</span>{alternative}</li>
                          ))}
                        </ul>
                      </DialogContent>
                    </Dialog>
                  )}
                </div>
              )}
              {data.celebration.summary?.readings.length ? (
                <div className="mt-5 grid overflow-hidden rounded-lg border border-stone-200 sm:grid-cols-2 lg:grid-cols-4">
                  {data.celebration.summary.readings.map((reading, index) => (
                    <div key={reading.kind} className={`bg-white px-4 py-3 ${index > 0 ? 'border-t border-stone-100 sm:border-t-0 lg:border-l' : ''}`}>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-500">{readingLabels[reading.kind]}</p>
                      <p className="mt-1 text-sm font-medium leading-snug text-stone-700">{reading.reference}</p>
                      {reading.alternative && <p className="mt-1.5 text-xs leading-snug text-stone-500"><span className="font-semibold text-stone-600">Ou:</span> {reading.alternative}</p>}
                    </div>
                  ))}
                </div>
              ) : null}
            </section>

            <section>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm text-rose-700">✝</span>
                  <span className="h-px w-6 bg-stone-300" />
                  <h2 className="font-display text-2xl text-stone-900">Cânticos por momento</h2>
                </div>
                <GenerateMassButton date={data.celebration.date} songs={data.suggestions.reduce((total, suggestion) => total + suggestion.songs.length, 0)} />
              </div>
              {!data.catalogAvailable && <p className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">A celebração foi carregada, mas a biblioteca de cânticos está temporariamente indisponível.</p>}
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {data.suggestions.map(suggestion => (
                  <section key={suggestion.key} className="flex min-h-52 min-w-0 flex-col rounded-xl border border-stone-200 bg-white p-5">
                    <h3 className="font-semibold text-stone-900">{suggestion.label}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-stone-500">{suggestion.guidance}</p>
                    <div className="mt-4 space-y-2">
                      {suggestion.songs.length ? suggestion.songs.map((song, index) => (
                        <Link key={song.id} href={`/musics/${song.slug || song.id}`} className={`group flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${index === 0 ? 'border border-rose-200 bg-rose-50 text-rose-900 shadow-sm hover:border-rose-300 hover:bg-rose-100' : 'bg-stone-50 text-stone-700 hover:bg-rose-50 hover:text-rose-800'}`}>
                          <span className="min-w-0"><span className="block truncate">{index === 0 && <span className="mr-2 inline-flex items-center gap-1 rounded-full bg-rose-700 px-1.5 py-0.5 align-middle text-[9px] font-bold uppercase tracking-wide text-white"><Sparkles className="h-2.5 w-2.5" />Principal</span>}{song.title}</span>{song.why && <span className="mt-0.5 block text-xs font-normal leading-snug text-stone-500">{reasonLabel(song.why)}</span>}</span><ChevronRight className={`h-4 w-4 shrink-0 ${index === 0 ? 'text-rose-700' : 'text-stone-500 group-hover:text-rose-700'}`} />
                        </Link>
                      )) : <p className="rounded-lg bg-stone-50 px-3 py-3 text-sm text-stone-500">Ainda não há cânticos classificados neste momento.</p>}
                    </div>
                  </section>
                ))}
              </div>
            </section>
            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-stone-500">Calendário: <a href={data.source.url} target="_blank" rel="noreferrer" className="underline transition-colors hover:text-stone-700">{data.source.name}</a><ExternalLink className="h-3 w-3" /> · Ligação às leituras feita com a <a href="https://github.com/Avelentis/biblia" target="_blank" rel="noreferrer" className="underline transition-colors hover:text-stone-700">Bíblia do Pe. Matos Soares</a> (CC BY 4.0) · As sugestões são uma ajuda à preparação; confirma sempre as leituras e as orientações da tua comunidade.</p>
          </>
        )}
      </div>
    </div>
  );
}
