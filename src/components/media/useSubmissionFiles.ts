'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

export interface ManagedFile {
  id: string;
  fileName: string;
  fileType: 'PDF' | 'AUDIO';
  fileSize: number;
  signedUrl: string | null;
  uploadedAt: string;
  storageKey: string;
  description?: string;
  isPrincipal?: boolean;
  storageFileName?: string;
}

export interface FileDraft {
  fileName: string;
  description: string;
}

export type DescriptionListener = (storageFileName: string, description: string, originalFileName: string) => void;

export const toDraft = (file: ManagedFile): FileDraft => ({
  fileName: file.fileName || '',
  description: file.description || '',
});

const storageName = (file: ManagedFile) =>
  file.storageFileName || file.storageKey.split('/').pop() || file.fileName;

const toDrafts = (files: ManagedFile[]) => Object.fromEntries(files.map(file => [file.id, toDraft(file)]));

/** Ficheiros de uma submissão em revisão: carregar, editar metadados, adicionar e remover. */
export function useSubmissionFiles(submissionId: string, onDescriptionChange?: DescriptionListener) {
  const [files, setFiles] = useState<ManagedFile[]>([]);
  const [drafts, setDrafts] = useState<Record<string, FileDraft>>({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`/api/admin/submission/${submissionId}/files`);
        if (!res.ok) throw new Error('Erro ao carregar');
        const data = await res.json();
        const loaded: ManagedFile[] = data.files || [];
        setFiles(loaded);
        setDrafts(toDrafts(loaded));
        loaded.forEach(f => {
          if (f.description) onDescriptionChange?.(storageName(f), f.description, f.fileName);
        });
        setLoadFailed(false);
      } catch {
        setLoadFailed(true);
        toast.error('Erro ao carregar ficheiros');
      } finally {
        setLoading(false);
      }
    };
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submissionId, loadAttempt]);

  const changed = files.filter(f => {
    const draft = drafts[f.id];
    return draft && (draft.fileName !== (f.fileName || '') || draft.description !== (f.description || ''));
  });

  const patchMetadata = (body: Record<string, unknown>) =>
    fetch(`/api/admin/submission/${submissionId}/files/metadata`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  const save = async () => {
    setSaving(true);
    try {
      await Promise.all(changed.map(async f => {
        const draft = drafts[f.id];
        const res = await patchMetadata({ filename: storageName(f), fileName: draft.fileName, description: draft.description });
        if (!res.ok) throw new Error(`Erro ao guardar ${f.fileName}`);
      }));
      setFiles(prev => prev.map(f => {
        const draft = drafts[f.id];
        return draft ? { ...f, fileName: draft.fileName, description: draft.description } : f;
      }));
      changed.forEach(f => {
        const draft = drafts[f.id];
        onDescriptionChange?.(storageName(f), draft.description, draft.fileName);
      });
      toast.success('Alterações guardadas');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao guardar');
    } finally {
      setSaving(false);
    }
  };

  const setPrincipal = async (file: ManagedFile) => {
    try {
      const res = await patchMetadata({ filename: storageName(file), isPrincipal: true });
      if (!res.ok) throw new Error();
      setFiles(prev => prev.map(f => ({ ...f, isPrincipal: f.id === file.id })));
      toast.success('Ficheiro principal atualizado');
    } catch {
      toast.error('Erro ao definir como principal');
    }
  };

  const remove = async (file: ManagedFile) => {
    setDeletingId(file.id);
    try {
      const res = await fetch(`/api/admin/submission/${submissionId}/files/${file.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setFiles(prev => prev.filter(f => f.id !== file.id));
      setDrafts(prev => {
        const next = { ...prev };
        delete next[file.id];
        return next;
      });
      toast.success('Ficheiro removido');
    } catch {
      toast.error('Erro ao remover ficheiro');
    } finally {
      setDeletingId(null);
    }
  };

  const upload = async (selected: File[]) => {
    if (selected.length === 0) return;
    setUploading(true);
    try {
      const body = new FormData();
      selected.forEach(f => body.append('files', f));
      const res = await fetch(`/api/admin/submission/${submissionId}/files`, { method: 'POST', body });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const added: ManagedFile[] = data.files || [];
      setFiles(prev => [...prev, ...added]);
      setDrafts(prev => ({ ...prev, ...toDrafts(added) }));
      toast.success('Ficheiros adicionados');
    } catch {
      toast.error('Erro ao adicionar ficheiros');
    } finally {
      setUploading(false);
    }
  };

  const retry = () => {
    setLoading(true);
    setLoadAttempt(value => value + 1);
  };

  const updateDraft = (file: ManagedFile, patch: Partial<FileDraft>) =>
    setDrafts(prev => ({ ...prev, [file.id]: { ...(prev[file.id] ?? toDraft(file)), ...patch } }));

  return {
    files,
    drafts,
    loading,
    loadFailed,
    saving,
    uploading,
    deletingId,
    isDirty: changed.length > 0,
    save,
    setPrincipal,
    remove,
    upload,
    retry,
    updateDraft,
  };
}
