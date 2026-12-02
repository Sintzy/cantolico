'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { authorName, type AdminSong } from './types';

async function request(url: string, method: string, body: unknown, fallback: string) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || fallback);
  return result;
}

/** Eliminar músicas e banir autores, com o estado das respetivas confirmações. */
export function useSongModeration(refresh: () => Promise<void>) {
  const [songToDelete, setSongToDelete] = useState<AdminSong | null>(null);
  const [songToBanAuthor, setSongToBanAuthor] = useState<AdminSong | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [banningId, setBanningId] = useState<number | string | null>(null);

  const report = (error: unknown, fallback: string): never => {
    console.error(fallback, error);
    toast.error(error instanceof Error ? error.message : fallback);
    throw error; // O diálogo mantém-se aberto.
  };

  const confirmDelete = async () => {
    if (!songToDelete) return;
    setDeletingId(songToDelete.id);
    try {
      const result = await request('/api/admin/music', 'DELETE', { songId: songToDelete.id }, 'Erro ao eliminar música');
      await refresh();
      const details = result?.details;
      const summary = details
        ? ` (${details.versionsDeleted} versões e ${details.favoritesDeleted} favoritos eliminados)`
        : '';
      toast.success(`Música "${songToDelete.title}" eliminada com sucesso${summary}!`);
    } catch (error) {
      report(error, 'Erro ao eliminar música');
    } finally {
      setDeletingId(null);
    }
  };

  const confirmBan = async (reason: string) => {
    const author = songToBanAuthor?.author;
    if (!songToBanAuthor || !author) return;
    setBanningId(author.id);
    try {
      await request('/api/admin/users', 'PATCH', { userId: author.id, banned: true, reason }, 'Erro ao banir utilizador');
      await refresh();
      toast.success(`Utilizador "${authorName(songToBanAuthor)}" foi banido com sucesso!`);
    } catch (error) {
      report(error, 'Erro ao banir utilizador');
    } finally {
      setBanningId(null);
    }
  };

  return {
    songToDelete,
    setSongToDelete,
    songToBanAuthor,
    setSongToBanAuthor,
    deletingId,
    banningId,
    confirmDelete,
    confirmBan,
  };
}
