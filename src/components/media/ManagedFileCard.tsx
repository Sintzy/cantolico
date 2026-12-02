'use client';

import { Check, Download, ExternalLink, FileText, Loader2, Music, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatFileSize } from '@/types/song-files';
import type { FileDraft, ManagedFile } from './useSubmissionFiles';

interface ManagedFileCardProps {
  file: ManagedFile;
  draft: FileDraft;
  deleting: boolean;
  viewing: boolean;
  onToggleView: () => void;
  onDraftChange: (patch: Partial<FileDraft>) => void;
  onSetPrincipal: () => void;
  onDelete: () => void;
}

export function ManagedFileCard({ file, draft, deleting, viewing, onToggleView, onDraftChange, onSetPrincipal, onDelete }: ManagedFileCardProps) {
  const isPdf = file.fileType === 'PDF';
  const Icon = isPdf ? FileText : Music;

  return (
    <li className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-stone-50">
          <Icon className="h-5 w-5 text-rose-700" aria-hidden="true" />
        </div>
        <p className="min-w-0 flex-1 text-xs text-stone-500">{formatFileSize(file.fileSize)}</p>
        <div className="flex flex-wrap justify-end gap-1.5">
          {isPdf && (
            <Button type="button" variant="outline" onClick={onSetPrincipal} disabled={file.isPrincipal} className={`h-11 text-xs ${file.isPrincipal ? 'border-rose-200 bg-rose-50 text-rose-700 disabled:opacity-100' : ''}`}>
              {file.isPrincipal ? <><Check className="mr-1 h-3 w-3" aria-hidden="true" />Principal</> : 'Tornar principal'}
            </Button>
          )}
          {isPdf && file.signedUrl && (
            <Button asChild size="icon" variant="outline" className="h-11 w-11">
              <a aria-label={`Abrir ${file.fileName}`} href={file.signedUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
          )}
          {file.signedUrl && (
            <Button asChild size="icon" variant="ghost" className="h-11 w-11 text-stone-500">
              <a aria-label={`Descarregar ${file.fileName}`} href={file.signedUrl} download={file.fileName}>
                <Download className="h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
          )}
          <Button type="button" aria-label={`Eliminar ${file.fileName}`} size="icon" variant="ghost" className="h-11 w-11 text-stone-500 hover:text-red-600" onClick={onDelete} disabled={deleting}>
            {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>

      {isPdf && file.signedUrl && (
        <div>
          <Button type="button" variant="ghost" aria-expanded={viewing} className="h-11 px-2 text-xs text-stone-500" onClick={onToggleView}>
            {viewing ? 'Fechar PDF' : 'Ver PDF'}
          </Button>
          {viewing && <iframe src={file.signedUrl} className="mt-2 h-[500px] w-full rounded-lg border border-stone-200" title={file.fileName} />}
        </div>
      )}

      {!isPdf && file.signedUrl && <audio controls className="h-11 w-full" src={file.signedUrl} aria-label={file.fileName} />}

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-xs text-stone-500">Nome</span>
          <Input aria-label="Nome do ficheiro" value={draft.fileName} onChange={e => onDraftChange({ fileName: e.target.value })} placeholder="Nome do ficheiro..." className="h-11 text-sm" />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-stone-500">Descrição</span>
          <Input aria-label="Descrição do ficheiro" value={draft.description} onChange={e => onDraftChange({ description: e.target.value })} placeholder="Ex: Versão simplificada..." className="h-11 text-sm" />
        </label>
      </div>
    </li>
  );
}
