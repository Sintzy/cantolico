'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { confirmAction } from '@/components/ui/confirm';
import { trackEvent } from '@/lib/umami';
import { LiturgicalMoment, Mass, MassItem, normalizeHiddenMoments } from '@/types/mass';

export type InitialMass = Mass & { isOwner: boolean; canEdit?: boolean };

const source = 'mass_page';

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** Estado da missa mostrada e as alterações que se lhe podem fazer. */
export function useMassPage(initialMass: InitialMass) {
  const router = useRouter();
  const [mass, setMass] = useState(initialMass);
  const [isDeleting, setIsDeleting] = useState(false);
  const [addingSongId, setAddingSongId] = useState<string | null>(null);
  const [isSavingTone, setIsSavingTone] = useState(false);

  const setItems = (change: (items: MassItem[]) => MassItem[]) =>
    setMass(prev => ({ ...prev, items: change(prev.items || []) }));

  const deleteMass = async () => {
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
        trackEvent('mass_deleted_success', { source });
        toast.success('Missa apagada com sucesso');
        router.push('/missas');
      } else {
        trackEvent('mass_deleted_failed', { source });
        toast.error('Erro ao apagar missa');
      }
    } catch (error) {
      console.error('Error deleting mass:', error);
      trackEvent('mass_deleted_failed', { source, reason: 'network_error' });
      toast.error('Erro ao apagar missa');
    } finally {
      setIsDeleting(false);
    }
  };

  const duplicateMass = async () => {
    try {
      const response = await fetch(`/api/masses/${mass.id}/duplicate`, json('POST', {}));
      if (response.ok) {
        const newMass = await response.json();
        trackEvent('mass_duplicated_success', { source });
        toast.success('Missa duplicada com sucesso');
        router.push(`/missas/${newMass.id}`);
      } else {
        trackEvent('mass_duplicated_failed', { source });
        toast.error('Erro ao duplicar missa');
      }
    } catch (error) {
      console.error('Error duplicating mass:', error);
      trackEvent('mass_duplicated_failed', { source, reason: 'network_error' });
      toast.error('Erro ao duplicar missa');
    }
  };

  /** Devolve `true` quando a música ficou na missa. */
  const addSong = async (songId: string, moment: LiturgicalMoment) => {
    setAddingSongId(songId);
    try {
      const response = await fetch(`/api/masses/${mass.id}/items`, json('POST', { songId, moment }));
      if (!response.ok) {
        const error = await response.json();
        trackEvent('mass_song_add_failed', { source, reason: error.error || 'request_failed' });
        toast.error(error.error || 'Erro ao adicionar música');
        return false;
      }
      const newItem = await response.json();
      trackEvent('mass_song_added', { source });
      setMass(prev => ({
        ...prev,
        items: [...(prev.items || []), newItem],
        hiddenMoments: normalizeHiddenMoments(prev.hiddenMoments).filter(hidden => hidden !== moment),
      }));
      toast.success('Música adicionada');
      return true;
    } catch (error) {
      console.error('Error adding song:', error);
      trackEvent('mass_song_add_failed', { source, reason: 'network_error' });
      toast.error('Erro ao adicionar música');
      return false;
    } finally {
      setAddingSongId(null);
    }
  };

  const removeItem = async (itemId: string) => {
    try {
      const response = await fetch(`/api/masses/${mass.id}/items/${itemId}`, { method: 'DELETE' });
      if (response.ok) {
        trackEvent('mass_song_removed', { source });
        setItems(items => items.filter(item => item.id !== itemId));
        toast.success('Música removida');
      } else {
        trackEvent('mass_song_remove_failed', { source });
        toast.error('Erro ao remover música');
      }
    } catch (error) {
      console.error('Error removing item:', error);
      trackEvent('mass_song_remove_failed', { source, reason: 'network_error' });
      toast.error('Erro ao remover música');
    }
  };

  /** Devolve `true` quando o tom ficou guardado. */
  const saveTone = async (itemId: string, transpose: number) => {
    setIsSavingTone(true);
    try {
      const response = await fetch(`/api/masses/${mass.id}/items/${itemId}`, json('PUT', { transpose }));
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        toast.error(error?.error || 'Erro ao atualizar tom');
        return false;
      }
      const updated = await response.json();
      trackEvent('mass_song_tone_updated', { source, value: transpose });
      setItems(items => items.map(item => (item.id === updated.id ? updated : item)));
      toast.success('Tom atualizado');
      return true;
    } catch (error) {
      console.error('Error updating item tone:', error);
      toast.error('Erro ao atualizar tom');
      return false;
    } finally {
      setIsSavingTone(false);
    }
  };

  return {
    mass,
    isDeleting,
    addingSongId,
    isSavingTone,
    updateMass: (updated: Partial<Mass>) => setMass(prev => ({ ...prev, ...updated })),
    leave: () => router.push('/missas'),
    deleteMass,
    duplicateMass,
    addSong,
    removeItem,
    saveTone,
  };
}
