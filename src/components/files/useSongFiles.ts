'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { uploadAdminSongFile } from '@/lib/admin-song-file-upload';
import { trackEvent } from '@/lib/umami';
import { FileType, type FileUploadData } from '@/types/song-files';
import { MAX_SIZE_MB, validateAudioStrict, validatePdf } from './fileValidation';

export interface SongFilesOptions {
  songId?: string;
  mode: 'create' | 'edit';
  maxPdfs: number;
  maxAudios: number;
  onChange?: (files: FileUploadData[]) => void;
}

export const getFileId = (file: FileUploadData, index: number) => file.id || file.fileName || `file-${index}`;

async function selectValidFiles(selected: File[], type: FileType): Promise<FileUploadData[]> {
  const isPdf = type === FileType.PDF;
  const valid: FileUploadData[] = [];

  for (const file of selected) {
    const isValid = isPdf ? await validatePdf(file) : await validateAudioStrict(file);
    if (!isValid) {
      toast.error(`${file.name} não é um ${isPdf ? 'PDF válido' : 'ficheiro de áudio válido'} (proteção anti-XSS)`);
      continue;
    }
    if (file.size > MAX_SIZE_MB[type] * 1024 * 1024) {
      toast.error(`${file.name} é muito grande (max: ${MAX_SIZE_MB[type]}MB)`);
      continue;
    }
    valid.push({
      // Local identity until the server assigns one; two files may share a name.
      id: crypto.randomUUID(),
      file,
      fileType: type,
      description: '',
      fileName: file.name,
      fileSize: file.size,
      uploadProgress: 0,
      isUploading: false,
    });
  }

  return valid;
}

/**
 * Estado dos ficheiros de um cântico. Em modo "create" tudo fica local e é comunicado por `onChange`;
 * em modo "edit" cada alteração é enviada logo para o servidor.
 */
export function useSongFiles(options: SongFilesOptions) {
  const { songId, mode, maxPdfs, maxAudios, onChange } = options;
  const [files, setFiles] = useState<FileUploadData[]>([]);
  const [isLoading, setIsLoading] = useState(mode === 'edit');
  const [savingById, setSavingById] = useState<Record<string, boolean>>({});

  const loadFiles = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/songs/${songId}/files`);
      if (!response.ok) throw new Error(`Files request failed: ${response.status}`);
      const data = await response.json();
      setFiles((data.files ?? []).map((f: any): FileUploadData => ({
        id: f.id,
        fileType: f.fileType,
        fileName: f.fileName,
        description: f.description,
        fileSize: f.fileSize,
        signedUrl: f.signedUrl,
        uploadedAt: f.uploadedAt,
        isMainPdf: f.isPrincipal,
        file: null as any, // Não há objeto File em modo edit
        uploading: false,
        uploaded: true,
      })));
    } catch (error) {
      console.error('Erro ao buscar ficheiros:', error);
      toast.error('Erro ao carregar ficheiros');
    } finally {
      setIsLoading(false);
    }
  }, [songId]);

  useEffect(() => {
    if (mode === 'edit' && songId) void loadFiles();
  }, [mode, songId, loadFiles]);

  const pdfs = files.filter(f => f.fileType === FileType.PDF);
  const audios = files.filter(f => f.fileType === FileType.AUDIO);

  const replaceFiles = (updated: FileUploadData[]) => {
    setFiles(updated);
    onChange?.(updated);
  };

  const uploadOne = async (newFile: FileUploadData, type: FileType) => {
    if (!songId) return null;
    const pending = { ...newFile, isUploading: true };
    setFiles(prev => [...prev, pending]);
    try {
      await uploadAdminSongFile(songId, pending.file, type, `Ficheiro ${pending.fileName}`);
      return true;
    } catch (error) {
      console.error('Erro ao carregar ficheiro:', error);
      setFiles(prev => prev.filter(f => f !== pending));
      return false;
    }
  };

  const addFiles = async (selected: File[], type: FileType) => {
    if (selected.length === 0) return;

    const currentCount = type === FileType.PDF ? pdfs.length : audios.length;
    const maxCount = type === FileType.PDF ? maxPdfs : maxAudios;
    if (currentCount + selected.length > maxCount) {
      toast.error(`Máximo de ${maxCount} ${type === FileType.PDF ? 'PDFs' : 'áudios'}`);
      return;
    }

    const validFiles = await selectValidFiles(selected, type);
    if (validFiles.length === 0) {
      trackEvent('song_files_add_failed', { mode, reason: 'no_valid_files', fileType: type });
      toast.error('Nenhum ficheiro válido selecionado');
      return;
    }

    if (mode === 'create') {
      replaceFiles([...files, ...validFiles]);
      trackEvent('song_files_added', { mode, count: validFiles.length, fileType: type });
      toast.success(`${validFiles.length} ficheiro(s) adicionado(s)`);
      return;
    }

    toast.info(`A carregar ${validFiles.length} ficheiro(s)...`);
    let successCount = 0;
    let errorCount = 0;
    for (const newFile of validFiles) {
      const uploaded = await uploadOne(newFile, type);
      if (uploaded === true) successCount++;
      if (uploaded === false) errorCount++;
    }
    // The server's copy has the download link and the stored description.
    if (successCount > 0) await loadFiles();
    if (successCount > 0) {
      trackEvent('song_files_upload_success', { mode, count: successCount, fileType: type });
      toast.success(`${successCount} ficheiro(s) carregado(s) com sucesso!`);
    }
    if (errorCount > 0) {
      trackEvent('song_files_upload_failed', { mode, count: errorCount, fileType: type });
      toast.error(`${errorCount} ficheiro(s) falharam`);
    }
  };

  const deleteFile = async (fileId: string) => {
    if (mode === 'create') {
      replaceFiles(files.filter(f => (f.id || f.fileName) !== fileId));
      trackEvent('song_file_deleted', { mode: 'create' });
      toast.success('Ficheiro removido');
      return;
    }
    if (!songId) return;
    try {
      const response = await fetch(`/api/admin/songs/${songId}/files/${fileId}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Delete failed');
      setFiles(prev => prev.filter(f => f.id !== fileId));
      trackEvent('song_file_deleted', { mode: 'edit' });
      toast.success('Ficheiro eliminado');
    } catch {
      trackEvent('song_file_delete_failed', { mode: 'edit', reason: 'request_failed' });
      toast.error('Erro ao eliminar ficheiro');
    }
  };

  const changeDescription = (fileId: string, description: string) => {
    replaceFiles(files.map((f, index) => (getFileId(f, index) === fileId ? { ...f, description } : f)));
  };

  const persistDescription = async (file: FileUploadData, fileId: string, description: string) => {
    if (mode === 'create' || !songId || !file.id) return;
    setSavingById(prev => ({ ...prev, [fileId]: true }));
    try {
      const response = await fetch(`/api/admin/songs/${songId}/files/${file.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || 'Erro ao atualizar descrição');
      }
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Erro ao guardar descrição');
    } finally {
      setSavingById(prev => ({ ...prev, [fileId]: false }));
    }
  };

  const togglePrincipal = async (file: FileUploadData) => {
    try {
      if (mode === 'edit' && songId && file.id) {
        const response = await fetch(`/api/admin/songs/${songId}/files`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileId: file.id, isPrincipal: !file.isMainPdf }),
        });
        if (!response.ok) {
          toast.error('Erro ao atualizar ficheiro');
          return;
        }
      }
      replaceFiles(files.map(f => ({
        ...f,
        isMainPdf: file.isMainPdf ? false : (f.id || f.fileName) === (file.id || file.fileName),
      })));
      toast.success(file.isMainPdf ? 'Removido como principal' : 'Marcado como principal');
    } catch (error) {
      console.error('Erro ao marcar como principal:', error);
      toast.error('Erro ao atualizar ficheiro');
    }
  };

  return {
    pdfs,
    audios,
    isLoading,
    savingById,
    addFiles,
    deleteFile,
    changeDescription,
    persistDescription,
    togglePrincipal,
  };
}

export type SongFilesState = ReturnType<typeof useSongFiles>;
