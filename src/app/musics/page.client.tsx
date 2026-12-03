'use client';

import { useDeferredValue, useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getInstrumentLabel, getLiturgicalMomentLabel, LiturgicalMoment } from '@/lib/constants';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import Fuse from 'fuse.js';
import Link from 'next/link';
import { Search, Tags, Music, X, SlidersHorizontal, RefreshCw } from 'lucide-react';
import StarButton from '@/components/StarButton';
import { LyricSnippet } from '@/components/SongMatch';
import { useSongSearch } from '@/hooks/useSongSearch';
import AddToPlaylistButton from '@/components/AddToPlaylistButton';
import { trackEvent } from '@/lib/umami';
import { scrollToTop } from '@/components/scroll';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
} from '@/components/ui/pagination';

// Helper function para converter chaves do enum para valores bonitos
const getMomentDisplayName = (momentKey: string): string => {
  return getLiturgicalMomentLabel(momentKey);
};

const allMoments: string[] = Object.values(LiturgicalMoment);

/** "relevance" is the best match first while searching, and the title order otherwise. */
const normalizeSortOrder = (value: unknown): SortOrder => {
  if (value === 'asc') return 'title-asc';
  if (value === 'desc') return 'title-desc';
  if (
    value === 'title-asc' ||
    value === 'title-desc' ||
    value === 'created-desc' ||
    value === 'created-asc' ||
    value === 'stars-desc'
  ) {
    return value;
  }

  return 'relevance';
};

const getSongTimestamp = (song: Song) => {
  if (!song.createdAt) return 0;

  const timestamp = new Date(song.createdAt).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const sortSongs = (songs: Song[], sortOrder: SortOrder) => {
  return [...songs].sort((a, b) => {
    switch (sortOrder) {
      case 'title-desc':
        return b.title.localeCompare(a.title, 'pt', { sensitivity: 'base' });
      case 'created-desc':
        return getSongTimestamp(b) - getSongTimestamp(a) ||
          a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
      case 'created-asc':
        return getSongTimestamp(a) - getSongTimestamp(b) ||
          a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
      case 'stars-desc':
        return (b.starCount || 0) - (a.starCount || 0) ||
          a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
      case 'title-asc':
      default:
        return a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
    }
  });
};

type Song = {
  id: string;
  title: string;
  slug: string;
  createdAt?: string;
  moments: string[];
  tags: string[];
  mainInstrument: string;
  starCount?: number;
};

type SortOrder = 'relevance' | 'title-asc' | 'title-desc' | 'created-desc' | 'created-asc' | 'stars-desc';

interface Filters {
  searchTerm: string;
  selectedMoment: string | null;
  tagFilter: string;
  sortOrder: SortOrder;
  page: number;
}

/** The address is the only place filters are kept, so results can be shared and "Voltar" restores them. */
const readFilters = (params: { get(name: string): string | null }): Filters => {
  const moment = params.get('momento');
  const page = Number(params.get('pagina') ?? 1);
  return {
    searchTerm: params.get('q') ?? '',
    selectedMoment: moment && allMoments.includes(moment) ? moment : null,
    tagFilter: params.get('tag') ?? '',
    sortOrder: normalizeSortOrder(params.get('ordem')),
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
};

const toQueryString = (filters: Filters) => {
  const params = new URLSearchParams();
  if (filters.searchTerm) params.set('q', filters.searchTerm);
  if (filters.selectedMoment) params.set('momento', filters.selectedMoment);
  if (filters.tagFilter) params.set('tag', filters.tagFilter);
  if (filters.sortOrder !== 'relevance') params.set('ordem', filters.sortOrder);
  if (filters.page > 1) params.set('pagina', String(filters.page));
  return params.toString();
};

const itemsPerPage = 12;

interface MusicsPageClientProps {
  songs: Song[];
}

export default function MusicsPageClient({ songs }: MusicsPageClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isRefreshing, startRefresh] = useTransition();
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<Filters>(() => readFilters(searchParams));
  const { searchTerm, selectedMoment, tagFilter, sortOrder } = filters;

  useEffect(() => {
    trackEvent('musics_list_view', { initialCount: songs.length });
  }, []);

  // Follow back/forward and links to /musics. The live address is read because it is never behind.
  useEffect(() => {
    const next = readFilters(new URLSearchParams(window.location.search));
    setFilters(current => toQueryString(current) === toQueryString(next) ? current : next);
  }, [searchParams]);

  /** Any change goes back to the first page unless a page is given. */
  const applyFilters = (patch: Partial<Filters>) => {
    const next = { ...filters, page: 1, ...patch };
    setFilters(next);
    const query = toQueryString(next);
    window.history.replaceState(null, '', query ? `${window.location.pathname}?${query}` : window.location.pathname);
  };

  const goToPage = (page: number, source: string) => {
    trackEvent('musics_pagination_changed', { toPage: page, source });
    applyFilters({ page });
    scrollToTop();
  };

  const fuse = useMemo(
    () => new Fuse(songs, { keys: ['title'], threshold: 0.4, ignoreLocation: true, ignoreDiacritics: true }),
    [songs],
  );
  const deferredSearch = useDeferredValue(searchTerm.trim());

  // Lyrics are searched on the server; title matches fill in while it answers.
  const search = useSongSearch(searchTerm, { limit: 500, delayMs: 250 });
  const snippets = useMemo(() => new Map(search.results.map(result => [result.id, result.snippet])), [search.results]);

  const filteredSongs = useMemo(() => {
    const byId = new Map(songs.map(song => [song.id, song]));
    const matches = !deferredSearch ? songs
      : search.status === 'done' ? search.results.flatMap(result => byId.get(result.id) ?? [])
      : fuse.search(deferredSearch).map(result => result.item);
    const tag = tagFilter.toLowerCase();
    const filtered = matches.filter(song =>
      (!selectedMoment || song.moments.includes(selectedMoment)) &&
      (!tag || song.tags.some(value => value.toLowerCase().includes(tag))),
    );
    return deferredSearch && sortOrder === 'relevance' ? filtered : sortSongs(filtered, sortOrder);
  }, [songs, fuse, deferredSearch, search.status, search.results, selectedMoment, tagFilter, sortOrder]);

  const totalPages = Math.ceil(filteredSongs.length / itemsPerPage);
  const currentPage = Math.min(filters.page, Math.max(totalPages, 1));
  const paginatedSongs = filteredSongs.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const clearFilters = () => {
    trackEvent('musics_filters_cleared');
    applyFilters({ searchTerm: '', selectedMoment: null, tagFilter: '' });
    setIsMobileFiltersOpen(false);
  };

  const renderFilterContent = (idPrefix: string) => (
    <div className="space-y-4">
      {/* Momento Litúrgico */}
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-moment`} className="text-sm font-medium text-stone-700">Momento Litúrgico</Label>
        <Select
          onValueChange={(v) => {
            const newValue = v === 'ALL' ? null : v;
            trackEvent('musics_filter_moment_changed', { moment: newValue || 'ALL' });
            applyFilters({ selectedMoment: newValue });
          }}
          value={selectedMoment ?? 'ALL'}
        >
          <SelectTrigger id={`${idPrefix}-moment`} className="h-9">
            <SelectValue placeholder="Todos os momentos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Todos os momentos</SelectItem>
            {allMoments.map((moment) => (
              <SelectItem key={moment} value={moment}>
                {getMomentDisplayName(moment)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Tags */}
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-tag`} className="text-sm font-medium text-stone-700">Tags</Label>
        <div className="relative">
          <Tags className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-400" />
          <Input
            id={`${idPrefix}-tag`}
            value={tagFilter}
            onChange={(e) => applyFilters({ tagFilter: e.target.value })}
            placeholder="Ex: amor, paz..."
            className="pl-10 h-9"
          />
        </div>
      </div>

      {/* Ordenação */}
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-sort`} className="text-sm font-medium text-stone-700">Ordenação</Label>
        <Select
          onValueChange={(v) => {
            const newValue = normalizeSortOrder(v);
            trackEvent('musics_sort_changed', { value: newValue });
            applyFilters({ sortOrder: newValue });
          }}
          value={sortOrder === 'title-asc' && !searchTerm ? 'relevance' : sortOrder}
        >
          <SelectTrigger id={`${idPrefix}-sort`} className="h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="relevance">{searchTerm ? 'Relevância' : 'Nome (A-Z)'}</SelectItem>
            {searchTerm && <SelectItem value="title-asc">Nome (A-Z)</SelectItem>}
            <SelectItem value="title-desc">Nome (Z-A)</SelectItem>
            <SelectItem value="created-desc">Data de envio (mais recentes)</SelectItem>
            <SelectItem value="created-asc">Data de envio (mais antigos)</SelectItem>
            <SelectItem value="stars-desc">Mais estrelas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Clear Filters */}
      {(searchTerm || selectedMoment || tagFilter) && (
        <button type="button" onClick={clearFilters} className="w-full flex items-center justify-center gap-2 h-9 rounded-lg border border-stone-200 text-sm text-stone-600 hover:bg-stone-50 transition-colors">
          <X className="h-4 w-4" />
          Limpar filtros
        </button>
      )}

      {/* Results Count */}
      <div className="pt-3 border-t border-stone-100 text-center">
        <p className="text-sm text-stone-500">
          <span className="font-medium text-stone-900">{filteredSongs.length}</span>
          {' '}cânticos
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex-1 bg-white">
      {/* Page header */}
      <div className="border-b border-stone-100 bg-white pt-20 pb-8">
        <div className="mx-auto max-w-screen-xl px-5">
          <div className="flex items-center gap-2 text-xs font-medium tracking-widest text-stone-500 uppercase mb-3">
            <span className="text-rose-700">✝</span>
            <span>Cânticos Católicos</span>
          </div>
          <h1 className="font-display text-4xl text-stone-900">Biblioteca de Cânticos</h1>
          <p className="mt-2 text-stone-500 text-sm max-w-xl">Explora todos os nossos cânticos católicos</p>
          {/* Refresh Button */}
          <div className="mt-4">
            <button
              type="button"
              onClick={() => {
                trackEvent('musics_list_refresh_clicked');
                startRefresh(() => router.refresh());
              }}
              disabled={isRefreshing}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-stone-200 px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isRefreshing ? 'A atualizar...' : 'Atualizar'}
            </button>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="mx-auto max-w-screen-xl px-5 py-8">
        {/* Mobile Search Bar */}
        <div className="lg:hidden mb-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-400" />
            <Input
              type="search"
              aria-label="Pesquisar por título ou letra"
              value={searchTerm}
              onChange={(e) => applyFilters({ searchTerm: e.target.value })}
              placeholder="Título, letra ou autor…"
              className="pl-10 h-10 w-full"
            />
          </div>
        </div>

        {/* Mobile Filter Button */}
        <div className="lg:hidden mb-4">
          <Dialog open={isMobileFiltersOpen} onOpenChange={setIsMobileFiltersOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                className="w-full flex items-center justify-start gap-2 h-9 rounded-lg border border-stone-200 px-3 text-sm text-stone-700 hover:bg-stone-50 transition-colors"
              >
                <SlidersHorizontal className="h-4 w-4 text-stone-400" />
                Filtros
                {(selectedMoment || tagFilter) && (
                  <span className="ml-auto inline-flex items-center justify-center rounded-full bg-stone-900 text-white text-xs w-5 h-5">
                    {[selectedMoment, tagFilter].filter(Boolean).length}
                  </span>
                )}
              </button>
            </DialogTrigger>
            <DialogContent className="w-full max-w-sm mx-auto" aria-describedby={undefined}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4" />
                  Filtros
                </DialogTitle>
              </DialogHeader>
              <div className="mt-6">
                {renderFilterContent('mobile')}
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="flex gap-8">
          {/* Desktop Sidebar - Filtros */}
          <aside className="hidden lg:block w-80 shrink-0">
            <div className="sticky top-8 space-y-4">
              {/* Search Bar */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-400" />
                <Input
                  type="search"
                  aria-label="Pesquisar por título ou letra"
                  value={searchTerm}
                  onChange={(e) => applyFilters({ searchTerm: e.target.value })}
                  placeholder="Título, letra ou autor…"
                  className="pl-10 h-10 w-full"
                />
              </div>

              <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
                <div className="border-b border-stone-100 bg-stone-50/50 px-4 py-3 flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-stone-400" />
                  <span className="text-sm font-medium text-stone-700">Filtros</span>
                </div>
                <div className="p-4 space-y-4">
                  {renderFilterContent('desktop')}
                </div>
              </div>
            </div>
          </aside>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <p className="sr-only" aria-live="polite">
              {filteredSongs.length === 0 ? 'Nenhum cântico encontrado' : `${filteredSongs.length} cânticos encontrados`}
            </p>
            {search.status === 'error' && (
              <p role="alert" className="mb-3 text-sm text-stone-600">A pesquisa na letra falhou; a mostrar só títulos. <button type="button" onClick={search.retry} className="min-h-9 font-medium underline">Tentar novamente</button></p>
            )}
            {paginatedSongs.length === 0 && search.status === 'loading' ? (
              <p role="status" className="py-16 text-center text-sm text-stone-500">A procurar na letra…</p>
            ) : paginatedSongs.length === 0 ? (
              <div className="text-center py-16 rounded-xl border border-stone-200 bg-white">
                <div className="w-12 h-12 bg-stone-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Music className="h-6 w-6 text-stone-400" />
                </div>
                <p className="text-stone-900 font-medium text-lg mb-1">Nenhum cântico encontrado</p>
                <p className="text-stone-500 text-sm">Tenta ajustar os filtros ou procurar por outros termos.</p>
                {(searchTerm || selectedMoment || tagFilter) && (
                  <button type="button" onClick={clearFilters} className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-stone-200 px-4 text-sm text-stone-700 hover:bg-stone-50">
                    Limpar filtros
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Lista de Músicas */}
                <div className="space-y-3">
                  {paginatedSongs.map((song) => (
                    <div
                      key={song.id}
                      className="group rounded-xl border border-stone-200 bg-white p-4 sm:p-5 hover:shadow-sm transition-shadow"
                    >
                      <div className="flex items-start gap-3 sm:gap-4">
                        {/* Icon/Avatar */}
                        <div className="shrink-0">
                          <div className="w-10 h-10 sm:w-12 sm:h-12 bg-stone-50 rounded-lg flex items-center justify-center border border-stone-200">
                            <Music className="h-5 w-5 sm:h-6 sm:w-6 text-rose-600" />
                          </div>
                        </div>

                        {/* Main Content */}
                        <div className="flex-1 min-w-0">
                          {/* Header */}
                          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between mb-3 gap-2">
                            <div className="flex-1 min-w-0">
                              <h2 className="text-base sm:text-lg font-semibold text-stone-900 group-hover:text-rose-700 transition-colors leading-tight">
                                <Link
                                  href={`/musics/${song.slug || song.id}`}
                                  className="hover:underline"
                                  onClick={() => trackEvent('musics_song_opened', { songSlug: song.slug || song.id })}
                                >
                                  {song.title}
                                </Link>
                              </h2>
                              <p className="text-xs text-stone-500 mt-1">{getInstrumentLabel(song.mainInstrument)}</p>
                              {deferredSearch && snippets.get(song.id) && <LyricSnippet snippet={snippets.get(song.id)!} className="mt-1.5 !text-sm" />}
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-1.5 sm:gap-2 sm:ml-4">
                              <StarButton songId={song.id} size="sm" initialStarCount={song.starCount} />
                              <AddToPlaylistButton songId={song.id} size="sm" />
                            </div>
                          </div>

                          {/* Info Section */}
                          <div className="space-y-3">
                            {/* Momentos */}
                            <div>
                              {(song.moments || []).length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {(song.moments || []).slice(0, 4).map((moment, momentIndex) => (
                                    <span
                                      key={`${song.id}-moment-${momentIndex}`}
                                      className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-1 text-xs text-stone-700"
                                    >
                                      {getMomentDisplayName(moment)}
                                    </span>
                                  ))}
                                  {(song.moments || []).length > 4 && (
                                    <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-1 text-xs text-stone-700">
                                      +{(song.moments || []).length - 4}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-stone-500 italic">
                                  Sem momentos encontrados
                                </span>
                              )}
                            </div>

                            {/* Tags */}
                            <div>
                              {(song.tags || []).length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {(song.tags || []).slice(0, 5).map((tag, tagIndex) => (
                                    <span
                                      key={`${song.id}-tag-${tagIndex}`}
                                      className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-100"
                                    >
                                      #{tag}
                                    </span>
                                  ))}
                                  {(song.tags || []).length > 5 && (
                                    <span className="inline-flex items-center rounded-full border border-stone-200 px-2.5 py-1 text-xs text-stone-500">
                                      +{(song.tags || []).length - 5}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-stone-500 italic">
                                  Sem tags encontradas
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Paginação melhorada: First / Prev / Página atual / Jump / Next / Last */}
                {totalPages > 1 && (
                  <div className="mt-6 sm:mt-8 flex justify-center px-4">
                    <div className="flex items-center gap-2 max-w-full overflow-hidden">
                      {/* shadcn Pagination only - removed extra First/Previous buttons */}

                      {/* Numeric window with ellipsis when many pages */}
                      <div className="flex items-center gap-1 mx-1 sm:mx-2 overflow-x-auto">
                        {/* shadcn pagination component */}
                        <Pagination>
                          <PaginationContent>
                            <PaginationItem>
                              <PaginationPrevious
                                onClick={() => {
                                  if (currentPage > 1) goToPage(currentPage - 1, 'previous');
                                }}
                                aria-disabled={currentPage === 1}
                              />
                            </PaginationItem>

                            {(() => {
                              const pages: (number | 'left-ellipsis' | 'right-ellipsis')[] = [];
                              const maxWindow = 7;
                              if (totalPages <= maxWindow) {
                                for (let i = 1; i <= totalPages; i++) pages.push(i);
                              } else {
                                pages.push(1);
                                const left = Math.max(2, currentPage - 2);
                                const right = Math.min(totalPages - 1, currentPage + 2);
                                if (left > 2) pages.push('left-ellipsis');
                                for (let p = left; p <= right; p++) pages.push(p);
                                if (right < totalPages - 1) pages.push('right-ellipsis');
                                pages.push(totalPages);
                              }
                              return pages.map((p, idx) => {
                                if (p === 'left-ellipsis' || p === 'right-ellipsis') {
                                  const isLeft = p === 'left-ellipsis';
                                  const target = isLeft ? Math.max(2, currentPage - 3) : Math.min(totalPages - 1, currentPage + 3);
                                  return (
                                    <PaginationItem key={`ellipsis-${idx}`}>
                                      <PaginationEllipsis
                                        onClick={() => goToPage(target, isLeft ? 'ellipsis_left' : 'ellipsis_right')}
                                      />
                                    </PaginationItem>
                                  );
                                }
                                if (typeof p === 'number') {
                                  const pageNum = p;
                                  const isActive = pageNum === currentPage;
                                  return (
                                    <PaginationItem key={`page-${p}`}>
                                      <PaginationLink
                                        isActive={isActive}
                                        onClick={() => goToPage(pageNum, 'page_number')}
                                      >
                                        {pageNum}
                                      </PaginationLink>
                                    </PaginationItem>
                                  );
                                }
                                return null;
                              });
                            })()}

                            <PaginationItem>
                              <PaginationNext
                                onClick={() => {
                                  if (currentPage < totalPages) goToPage(currentPage + 1, 'next');
                                }}
                                aria-disabled={currentPage === totalPages}
                              />
                            </PaginationItem>
                          </PaginationContent>
                        </Pagination>
                      </div>

                      {/* removed jump-to-page input (using shadcn pagination controls) */}

                      {/* removed Last button - shadcn Pagination handles navigation */}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
