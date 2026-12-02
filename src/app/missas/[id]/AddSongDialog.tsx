'use client';

import { Search } from 'lucide-react';
import { ErrorState } from '@/components/ErrorState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { trackEvent } from '@/lib/umami';
import { LITURGICAL_MOMENT_LABELS, LiturgicalMoment } from '@/types/mass';
import { useSongChoices } from './useSongChoices';

interface AddSongDialogProps {
  open: boolean;
  moment: LiturgicalMoment | null;
  addingSongId: string | null;
  onClose: () => void;
  onSelect: (songId: string) => void;
}

const MESSAGE = 'py-4 text-center text-sm text-stone-500';

export function AddSongDialog({ open, moment, addingSongId, onClose, onSelect }: AddSongDialogProps) {
  const choices = useSongChoices(open);

  const renderChoices = () => {
    if (choices.loading) return <p className={MESSAGE}>A pesquisar...</p>;
    if (choices.failed) return <ErrorState title="Não foi possível carregar as músicas" className="py-6" onRetry={choices.retry} />;
    if (choices.songs.length === 0) {
      return <p className={MESSAGE}>{choices.isTyping ? 'Nenhuma música encontrada' : 'Escreve para pesquisar músicas'}</p>;
    }
    return choices.songs.map(song => (
      <button
        type="button"
        key={song.id}
        onClick={() => onSelect(song.id)}
        disabled={addingSongId === song.id}
        className="min-h-11 w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition-colors hover:border-stone-200 hover:bg-stone-50 disabled:opacity-50"
      >
        <span className="block text-sm font-medium text-stone-900">{song.title}</span>
        {song.tags?.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {song.tags.slice(0, 3).map((tag: string, index: number) => (
              <span key={index} className="inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-500">#{tag}</span>
            ))}
          </span>
        )}
      </button>
    ));
  };

  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Adicionar música — {moment && LITURGICAL_MOMENT_LABELS[moment]}</DialogTitle>
          <DialogDescription>Pesquisa e seleciona uma música para adicionar</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
            <Input
              placeholder="Pesquisar músicas..."
              value={choices.query}
              aria-label="Pesquisar músicas"
              onChange={event => choices.setQuery(event.target.value)}
              onBlur={() => {
                if (choices.isTyping) trackEvent('mass_song_search', { source: 'mass_page' });
              }}
              className="h-11 border-stone-200 pl-10"
              autoFocus
            />
          </div>
          <p className="sr-only" aria-live="polite">
            {choices.loading ? 'A pesquisar...' : choices.failed ? 'A pesquisa falhou' : `${choices.songs.length} músicas`}
          </p>
          <div className="max-h-80 space-y-1 overflow-y-auto">{renderChoices()}</div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" className="h-11 border-stone-200 text-stone-700" onClick={onClose}>Cancelar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
