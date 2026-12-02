'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Music, Plus, RefreshCw } from 'lucide-react';
import { useRequireAdmin } from '@/components/admin/useRequireAdmin';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { TableSkeleton } from '@/components/ui/skeleton';
import { useDebounce } from '@/hooks/useOptimization';
import { SongFilters } from './SongFilters';
import { SongRow } from './SongRow';
import { authorName } from './types';
import { useAdminSongs } from './useAdminSongs';
import { useSongModeration } from './useSongModeration';

export default function MusicsManagement() {
  const { status } = useRequireAdmin();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const list = useAdminSongs(useDebounce(search, 400), type);
  const moderation = useSongModeration(list.refresh);
  const { songs, loading, error } = list;
  const initialLoading = status === 'loading' || (loading && songs.length === 0);

  return (
    <div className="min-h-screen bg-white">
      <PageHeader
        eyebrow="Administração"
        title="Gestão de Músicas"
        description={initialLoading ? 'A carregar músicas...' : `Gerir o conteúdo musical do sistema (${list.totalCount} no total)`}
        back={{ href: '/admin/dashboard', label: 'Dashboard' }}
        actions={
          <>
            <Button type="button" variant="outline" className="h-11" onClick={list.refresh} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Atualizar
            </Button>
            <Button asChild className="h-11 bg-rose-700 text-white hover:bg-rose-800">
              <Link href="/admin/dashboard/musics/create">
                <Plus className="h-4 w-4" aria-hidden="true" /> Adicionar música
              </Link>
            </Button>
          </>
        }
      />

      <div className="mx-auto max-w-screen-xl space-y-6 px-5 py-8">
        <SongFilters search={search} type={type} onSearchChange={setSearch} onTypeChange={setType} />

        {initialLoading ? (
          <div role="status">
            <span className="sr-only">A carregar músicas...</span>
            <TableSkeleton rows={8} />
          </div>
        ) : (
          <>
            <ul className={`space-y-3 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
              {songs.map(song => (
                <SongRow
                  key={song.id}
                  song={song}
                  deleting={moderation.deletingId === song.id}
                  banning={moderation.banningId !== null && moderation.banningId === song.author?.id}
                  onDelete={() => moderation.setSongToDelete(song)}
                  onBanAuthor={() => moderation.setSongToBanAuthor(song)}
                />
              ))}
            </ul>

            {error && <ErrorState title="Erro ao carregar músicas" description={error} onRetry={list.retry} />}

            {list.hasMore && !error && (
              <div ref={list.sentinelRef} role="status" className="py-6 text-center text-sm text-stone-500">
                A carregar mais músicas...
              </div>
            )}

            {songs.length === 0 && !error && (
              <div className="rounded-xl border border-stone-200 bg-white py-16 text-center">
                <Music className="mx-auto mb-4 h-8 w-8 text-stone-400" aria-hidden="true" />
                <p className="text-lg font-medium text-stone-900">Nenhuma música encontrada</p>
                <p className="text-sm text-stone-500">Tenta ajustar os filtros de pesquisa.</p>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmationDialog
        isOpen={!!moderation.songToDelete}
        onClose={() => moderation.setSongToDelete(null)}
        onConfirm={moderation.confirmDelete}
        title="Eliminar Música"
        description={`Tem a certeza que pretende eliminar a música "${moderation.songToDelete?.title}"? Esta ação não pode ser desfeita.`}
        confirmText="Eliminar"
        cancelText="Cancelar"
      />

      <ConfirmationDialog
        isOpen={!!moderation.songToBanAuthor}
        onClose={() => moderation.setSongToBanAuthor(null)}
        onConfirm={moderation.confirmBan}
        title="Banir Utilizador"
        description={`Tem a certeza que pretende banir o utilizador "${moderation.songToBanAuthor ? authorName(moderation.songToBanAuthor) : ''}"? Esta ação irá impedir o utilizador de aceder ao sistema.`}
        confirmText="Banir"
        cancelText="Cancelar"
        requireReason
        reasonPlaceholder="Motivo do banimento..."
        reasonLabel="Motivo do Banimento"
      />
    </div>
  );
}
