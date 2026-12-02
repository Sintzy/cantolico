'use client';

import React, { useState } from 'react';
import { useSession } from '@/hooks/useClerkSession';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { confirmAction } from '@/components/ui/confirm';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Globe, Lock, Eye, MoreVertical, Trash2, Edit, Music, Plus, ArrowLeft, Calendar, Church, User, Copy, Search, X, ChevronDown, ChevronUp, ExternalLink, Download } from 'lucide-react';
import {
  Mass,
  MassItem,
  MassVisibility,
  LiturgicalMoment,
  LITURGICAL_MOMENTS,
  LITURGICAL_MOMENT_LABELS,
  LITURGICAL_MOMENT_ORDER,
  getMassVisibilityLabel,
  formatMassDate,
  formatMassTime,
  getColorHex,
  LiturgicalColor,
  normalizeHiddenMoments,
} from '@/types/mass';
import EditMassModal from '@/components/EditMassModal';
import ExportOptionsModal from '@/components/ExportOptionsModal';
import { trackEvent } from '@/lib/umami';
import { useSongSearch } from '@/hooks/useSongSearch';
import { ErrorState } from '@/components/ErrorState';
import { detectKey, formatKeyLabel, transposeKey } from '@/lib/music';

interface MassPageClientProps {
  initialMass: Mass & { isOwner: boolean; canEdit?: boolean };
}

export default function MassPageClient({ initialMass }: MassPageClientProps) {
  const { data: session } = useSession();
  const router = useRouter();
  const [mass, setMass] = useState(initialMass);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showAddSongModal, setShowAddSongModal] = useState(false);
  const [selectedMoment, setSelectedMoment] = useState<LiturgicalMoment | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const search = useSongSearch<any>(searchQuery, { limit: 20 });
  const [defaultSongs, setDefaultSongs] = useState<any[] | null>(null);
  const [defaultSongsFailed, setDefaultSongsFailed] = useState(false);
  const [defaultSongsAttempt, setDefaultSongsAttempt] = useState(0);
  const hasDefaultSongs = defaultSongs !== null;

  // Carregar lista de músicas por default ao abrir modal
  React.useEffect(() => {
    if (!showAddSongModal || hasDefaultSongs) return;
    const controller = new AbortController();
    setDefaultSongsFailed(false);
    // An empty query returns the most recent songs.
    fetch('/api/musics/search?q=&limit=30', { signal: controller.signal })
      .then(res => res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`)))
      .then(data => setDefaultSongs(data.songs || []))
      .catch(() => { if (!controller.signal.aborted) setDefaultSongsFailed(true); });
    return () => controller.abort();
  }, [showAddSongModal, hasDefaultSongs, defaultSongsAttempt]);

  const isTyping = searchQuery.trim() !== '';
  const songChoices: any[] = isTyping ? search.results : defaultSongs ?? [];
  const choicesLoading = isTyping ? search.status === 'loading' : defaultSongs === null && !defaultSongsFailed;
  const choicesFailed = isTyping ? search.status === 'error' : defaultSongsFailed;
  const [expandedMoments, setExpandedMoments] = useState<Set<string>>(new Set(LITURGICAL_MOMENTS));
  const [addingItemId, setAddingItemId] = useState<string | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [editingToneItem, setEditingToneItem] = useState<MassItem | null>(null);
  const [toneTranspose, setToneTranspose] = useState(0);
  const [isSavingTone, setIsSavingTone] = useState(false);

  const isOwner = mass.isOwner || session?.user?.id === mass.userId;
  const isAdmin = session?.user?.role === 'ADMIN';
  const canEdit = isOwner || isAdmin || mass.canEdit;

  React.useEffect(() => {
    trackEvent('mass_page_view', { massId: initialMass.id });
  }, [initialMass.id]);

  const getVisibilityIcon = (visibility: MassVisibility) => {
    switch (visibility) {
      case 'PUBLIC': return <Globe className="w-4 h-4" />;
      case 'PRIVATE': return <Lock className="w-4 h-4" />;
      case 'NOT_LISTED': return <Eye className="w-4 h-4" />;
      default: return <Lock className="w-4 h-4" />;
    }
  };

  const handleDelete = async () => {
    if (!(await confirmAction({
      title: 'Apagar missa?',
      description: 'Tens a certeza que queres apagar esta missa? Esta ação não pode ser desfeita.',
      confirmText: 'Apagar',
      destructive: true,
    }))) {
      return;
    }

    setIsDeleting(true);
    try {
      const response = await fetch(`/api/masses/${mass.id}`, { method: 'DELETE' });
      if (response.ok) {
        trackEvent('mass_deleted_success', { source: 'mass_page' });
        toast.success('Missa apagada com sucesso');
        router.push('/missas');
      } else {
        trackEvent('mass_deleted_failed', { source: 'mass_page' });
        toast.error('Erro ao apagar missa');
      }
    } catch (error) {
      console.error('Error deleting mass:', error);
      trackEvent('mass_deleted_failed', { source: 'mass_page', reason: 'network_error' });
      toast.error('Erro ao apagar missa');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDuplicate = async () => {
    try {
      const response = await fetch(`/api/masses/${mass.id}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });

      if (response.ok) {
        const newMass = await response.json();
        trackEvent('mass_duplicated_success', { source: 'mass_page' });
        toast.success('Missa duplicada com sucesso');
        router.push(`/missas/${newMass.id}`);
      } else {
        trackEvent('mass_duplicated_failed', { source: 'mass_page' });
        toast.error('Erro ao duplicar missa');
      }
    } catch (error) {
      console.error('Error duplicating mass:', error);
      trackEvent('mass_duplicated_failed', { source: 'mass_page', reason: 'network_error' });
      toast.error('Erro ao duplicar missa');
    }
  };

  const handleMassUpdate = (updatedMass: Partial<Mass>) => {
    setMass(prev => ({
      ...prev,
      ...updatedMass
    }));
  };

  const handleMassDelete = () => {
    router.push('/missas');
  };

  const handleAddSong = async (songId: string) => {
    if (!selectedMoment) return;

    setAddingItemId(songId);
    try {
      const response = await fetch(`/api/masses/${mass.id}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ songId, moment: selectedMoment })
      });

      if (response.ok) {
        const newItem = await response.json();
        trackEvent('mass_song_added', { source: 'mass_page' });
        setMass(prev => ({
          ...prev,
          items: [...(prev.items || []), newItem],
          hiddenMoments: normalizeHiddenMoments(prev.hiddenMoments).filter(
            (moment) => moment !== selectedMoment,
          ),
        }));
        toast.success('Música adicionada');
        setShowAddSongModal(false);
        setSearchQuery('');
      } else {
        const error = await response.json();
        trackEvent('mass_song_add_failed', { source: 'mass_page', reason: error.error || 'request_failed' });
        toast.error(error.error || 'Erro ao adicionar música');
      }
    } catch (error) {
      console.error('Error adding song:', error);
      trackEvent('mass_song_add_failed', { source: 'mass_page', reason: 'network_error' });
      toast.error('Erro ao adicionar música');
    } finally {
      setAddingItemId(null);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    try {
      const response = await fetch(`/api/masses/${mass.id}/items/${itemId}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        trackEvent('mass_song_removed', { source: 'mass_page' });
        setMass(prev => ({
          ...prev,
          items: (prev.items || []).filter(item => item.id !== itemId)
        }));
        toast.success('Música removida');
      } else {
        trackEvent('mass_song_remove_failed', { source: 'mass_page' });
        toast.error('Erro ao remover música');
      }
    } catch (error) {
      console.error('Error removing item:', error);
      trackEvent('mass_song_remove_failed', { source: 'mass_page', reason: 'network_error' });
      toast.error('Erro ao remover música');
    }
  };

  const openToneDialog = (item: MassItem) => {
    setEditingToneItem(item);
    setToneTranspose(item.transpose || 0);
  };

  const closeToneDialog = () => {
    if (isSavingTone) return;
    setEditingToneItem(null);
  };

  const getItemOriginalKey = (item: MassItem | null) => {
    if (!item?.song?.currentVersion?.sourceText) return null;
    return detectKey(item.song.currentVersion.sourceText);
  };

  const handleSaveTone = async () => {
    if (!editingToneItem) return;

    setIsSavingTone(true);
    try {
      const response = await fetch(`/api/masses/${mass.id}/items/${editingToneItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transpose: toneTranspose })
      });

      if (response.ok) {
        const updatedItem = await response.json();
        trackEvent('mass_song_tone_updated', { source: 'mass_page', value: toneTranspose });
        setMass(prev => ({
          ...prev,
          items: (prev.items || []).map(item => item.id === updatedItem.id ? updatedItem : item)
        }));
        toast.success('Tom atualizado');
        setEditingToneItem(null);
      } else {
        const error = await response.json().catch(() => null);
        toast.error(error?.error || 'Erro ao atualizar tom');
      }
    } catch (error) {
      console.error('Error updating item tone:', error);
      toast.error('Erro ao atualizar tom');
    } finally {
      setIsSavingTone(false);
    }
  };

  const toggleMoment = (moment: string) => {
    setExpandedMoments(prev => {
      const newSet = new Set(prev);
      if (newSet.has(moment)) {
        newSet.delete(moment);
      } else {
        newSet.add(moment);
      }
      return newSet;
    });
  };

  const openAddSongModal = (moment: LiturgicalMoment) => {
    setSelectedMoment(moment);
    setShowAddSongModal(true);
    setSearchQuery('');
  };

  // Group items by moment
  const itemsByMoment: Record<string, MassItem[]> = {};
  for (const item of mass.items || []) {
    if (!itemsByMoment[item.moment]) {
      itemsByMoment[item.moment] = [];
    }
    itemsByMoment[item.moment].push(item);
  }

  // Sort moments
  const sortedMoments = Object.keys(itemsByMoment).sort((a, b) => {
    const orderA = LITURGICAL_MOMENT_ORDER[a as LiturgicalMoment] || 99;
    const orderB = LITURGICAL_MOMENT_ORDER[b as LiturgicalMoment] || 99;
    return orderA - orderB;
  });
  const hiddenMomentSet = new Set(normalizeHiddenMoments(mass.hiddenMoments));

  return (
    <div className="min-h-screen bg-white">
      {/* Page header */}
      <div className="border-b border-stone-100">
        <div className="mx-auto max-w-screen-xl px-5 py-4 flex items-center justify-between">
          <Link
            href="/missas"
            className="inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-stone-900 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Missas
          </Link>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-stone-200 text-stone-600 hover:bg-stone-50 gap-1.5"
              onClick={() => setShowExportModal(true)}
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Exportar</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-11 w-11 p-0 text-stone-500 hover:text-stone-900" aria-label="Opções da missa">
                  <MoreVertical className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canEdit && (
                  <>
                    <DropdownMenuItem onClick={() => setShowEditModal(true)}>
                      <Edit className="w-4 h-4 mr-2" />
                      Editar detalhes
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onClick={handleDuplicate}>
                  <Copy className="w-4 h-4 mr-2" />
                  Duplicar
                </DropdownMenuItem>
                {(isOwner || isAdmin) && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={handleDelete}
                      disabled={isDeleting}
                      className="text-red-600 focus:text-red-600"
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Apagar
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Mass info */}
      <div className="border-b border-stone-100">
        <div className="mx-auto max-w-screen-xl px-5 py-10 sm:py-14">
          {/* liturgical colour accent bar */}
          {mass.liturgicalColor && (
            <div
              className="mb-6 h-1 w-12 rounded-full"
              style={{ backgroundColor: getColorHex(mass.liturgicalColor as LiturgicalColor) }}
            />
          )}

          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="mb-4 flex items-center gap-3">
                <span className="text-rose-700 text-sm">✝</span>
                <span className="h-px w-6 bg-stone-300" />
                <span className="text-xs font-medium tracking-[0.18em] text-stone-500 uppercase">
                  Planificação Litúrgica
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl text-stone-900 leading-tight">
                {mass.name}
              </h1>
              {mass.celebration && (
                <p className="mt-1 text-base text-stone-500">{mass.celebration}</p>
              )}
              {mass.description && (
                <p className="mt-3 text-sm text-stone-500 max-w-2xl">{mass.description}</p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <Badge className="bg-stone-100 text-stone-600 border border-stone-200 text-xs font-sans">BETA</Badge>
                <Badge variant="outline" className="flex items-center gap-1 text-xs bg-stone-50 text-stone-500 border-stone-200">
                  {getVisibilityIcon(mass.visibility)}
                  {getMassVisibilityLabel(mass.visibility)}
                </Badge>
                <Badge variant="outline" className="flex items-center gap-1 text-xs bg-stone-50 text-stone-500 border-stone-200">
                  <Music className="w-3 h-3" />
                  {mass._count?.items || 0} músicas
                </Badge>
                {mass.user && (
                  <Badge variant="outline" className="text-xs bg-stone-50 text-stone-500 border-stone-200">
                    por {mass.user.name || 'Utilizador'}
                  </Badge>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-4 text-xs text-stone-500">
                {mass.date && (
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    {formatMassDate(mass.date)}
                    {formatMassTime(mass.date) && <span>· {formatMassTime(mass.date)}</span>}
                  </div>
                )}
                {mass.parish && (
                  <div className="flex items-center gap-1.5">
                    <Church className="w-3.5 h-3.5" />
                    {mass.parish}
                  </div>
                )}
                {mass.celebrant && (
                  <div className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    {mass.celebrant}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Moments and Songs */}
      <div className="mx-auto max-w-screen-xl px-5 py-8">
        <div className="space-y-2">
          {LITURGICAL_MOMENTS.map((moment) => {
            const items = itemsByMoment[moment] || [];
            const isExpanded = expandedMoments.has(moment);
            const hasItems = items.length > 0;

            if (hiddenMomentSet.has(moment) && !hasItems) return null;
            if (!hasItems && !canEdit) return null;

            return (
              <div
                key={moment}
                className={`rounded-xl border border-stone-200 overflow-hidden ${!hasItems && canEdit ? 'border-dashed' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 pr-4 hover:bg-stone-50 transition-colors">
                  <h2 className="flex-1 min-w-0">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      className="w-full flex items-center gap-2 px-4 py-3 text-left text-sm font-medium text-stone-900"
                      onClick={() => toggleMoment(moment)}
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-stone-400" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-stone-400" aria-hidden="true" />
                      )}
                      {LITURGICAL_MOMENT_LABELS[moment]}
                      {hasItems && (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-stone-100 px-1.5 text-xs text-stone-600">
                          {items.length}
                        </span>
                      )}
                    </button>
                  </h2>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openAddSongModal(moment)}
                      aria-label={`Adicionar música a ${LITURGICAL_MOMENT_LABELS[moment]}`}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 text-xs text-stone-600 hover:text-stone-900 rounded-md border border-stone-200 px-2 py-1 hover:bg-stone-100 transition-colors"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      Adicionar
                    </button>
                  )}
                </div>

                {isExpanded && hasItems && (
                  <div className="border-t border-stone-100 divide-y divide-stone-100">
                    {items.map((item, index) => {
                      const originalKey = getItemOriginalKey(item);
                      const currentKey = transposeKey(originalKey, item.transpose || 0);
                      return (
                        <div key={item.id} className="group flex items-center gap-3 px-4 py-3 hover:bg-stone-50 transition-colors">
                          <span className="text-xs text-stone-500 w-5 text-center font-mono shrink-0">{index + 1}</span>
                          <div className="flex-1 min-w-0">
                            <Link
                              href={`/musics/${item.song?.slug || item.songId}?massId=${mass.id}`}
                              className="font-medium text-stone-900 hover:text-rose-700 truncate block text-sm transition-colors"
                            >
                              {item.song?.title || 'Música desconhecida'}
                            </Link>
                            {item.song?.author && (
                              <p className="text-xs text-stone-500 truncate">{item.song.author}</p>
                            )}
                            {item.note && (
                              <p className="text-xs text-stone-500 mt-0.5 italic">{item.note}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 transition-opacity focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 shrink-0">
                            {currentKey && (
                              <Badge variant="outline" className="text-xs shrink-0 bg-stone-50 text-stone-500 border-stone-200">
                                TOM {formatKeyLabel(currentKey)}
                              </Badge>
                            )}
                            <Button variant="ghost" size="sm" asChild className="h-9 w-9 p-0 text-stone-500 hover:text-stone-700">
                              <Link href={`/musics/${item.song?.slug || item.songId}?massId=${mass.id}`} aria-label={`Abrir ${item.song?.title || 'música'}`}>
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </Link>
                            </Button>
                            {canEdit && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => openToneDialog(item)}
                                  className="h-9 w-9 p-0 text-stone-500 hover:text-rose-700 transition-colors"
                                  title="Mudar tom"
                                  aria-label={`Mudar tom de ${item.song?.title || 'música'}`}
                                >
                                  <Music className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRemoveItem(item.id)}
                                  aria-label={`Remover ${item.song?.title || 'música'}`}
                                  className="h-9 w-9 p-0 text-stone-500 hover:text-red-500 transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Song Modal */}
      <Dialog open={showAddSongModal} onOpenChange={setShowAddSongModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Adicionar música — {selectedMoment && LITURGICAL_MOMENT_LABELS[selectedMoment]}
            </DialogTitle>
            <DialogDescription>
              Pesquisa e seleciona uma música para adicionar
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
              <Input
                placeholder="Pesquisar músicas..."
                value={searchQuery}
                aria-label="Pesquisar músicas"
                onChange={(e) => setSearchQuery(e.target.value)}
                onBlur={() => { if (searchQuery.trim()) trackEvent('mass_song_search', { source: 'mass_page' }); }}
                className="pl-10 border-stone-200"
                autoFocus
              />
            </div>

            <p className="sr-only" aria-live="polite">
              {choicesLoading ? 'A pesquisar...' : choicesFailed ? 'A pesquisa falhou' : `${songChoices.length} músicas`}
            </p>
            <div className="max-h-80 overflow-y-auto space-y-1">
              {choicesLoading ? (
                <p className="text-center text-stone-500 text-sm py-4">A pesquisar...</p>
              ) : choicesFailed ? (
                <ErrorState
                  title="Não foi possível carregar as músicas"
                  className="py-6"
                  onRetry={() => isTyping ? search.retry() : setDefaultSongsAttempt(value => value + 1)}
                />
              ) : songChoices.length > 0 ? (
                songChoices.map((song) => (
                  <button
                    type="button"
                    key={song.id}
                    onClick={() => handleAddSong(song.id)}
                    disabled={addingItemId === song.id}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-stone-50 border border-transparent hover:border-stone-200 transition-colors disabled:opacity-50"
                  >
                    <p className="font-medium text-stone-900 text-sm">{song.title}</p>
                    {song.tags && song.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {song.tags.slice(0, 3).map((tag: string, i: number) => (
                          <span key={i} className="inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-500">#{tag}</span>
                        ))}
                      </div>
                    )}
                  </button>
                ))
              ) : (
                <p className="text-center text-stone-500 text-sm py-4">
                  {isTyping ? 'Nenhuma música encontrada' : 'Escreve para pesquisar músicas'}
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddSongModal(false)} className="border-stone-200 text-stone-700">
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change Song Tone Modal */}
      <Dialog open={!!editingToneItem} onOpenChange={(open) => !open && closeToneDialog()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Mudar tom da musica</DialogTitle>
            <DialogDescription>
              Define a transposicao desta musica apenas nesta missa.
            </DialogDescription>
          </DialogHeader>

          {editingToneItem && (
            <div className="space-y-4">
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
                <p className="text-sm font-medium text-stone-900">
                  {editingToneItem.song?.title || 'Musica desconhecida'}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-stone-500">
                  <div>
                    <span className="block uppercase tracking-widest text-stone-500">Original</span>
                    <span className="font-semibold text-stone-800">{formatKeyLabel(getItemOriginalKey(editingToneItem))}</span>
                  </div>
                  <div>
                    <span className="block uppercase tracking-widest text-stone-500">Nesta missa</span>
                    <span className="font-semibold text-rose-700">
                      {formatKeyLabel(transposeKey(getItemOriginalKey(editingToneItem), toneTranspose))}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-stone-500">Transposicao</p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-11 w-11"
                    aria-label="Descer meio tom"
                    onClick={() => setToneTranspose(value => value - 1)}
                  >
                    -
                  </Button>
                  <span className="flex-1 select-none text-center text-lg font-bold text-stone-900">
                    {toneTranspose >= 0 ? `+${toneTranspose}` : toneTranspose}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-11 w-11"
                    aria-label="Subir meio tom"
                    onClick={() => setToneTranspose(value => value + 1)}
                  >
                    +
                  </Button>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-2 w-full text-stone-500"
                  onClick={() => setToneTranspose(0)}
                  disabled={toneTranspose === 0}
                >
                  Repor tom original
                </Button>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={closeToneDialog} className="border-stone-200 text-stone-700">
              Cancelar
            </Button>
            <Button onClick={handleSaveTone} disabled={isSavingTone}>
              {isSavingTone ? 'A guardar...' : 'Guardar tom'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export Options Modal */}
      <ExportOptionsModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        massId={mass.id}
      />

      {/* Edit Mass Modal */}
      <EditMassModal
        mass={mass}
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        onUpdate={handleMassUpdate}
        onDelete={handleMassDelete}
      />
    </div>
  );
}
