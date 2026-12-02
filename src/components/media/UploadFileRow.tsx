'use client';

import { FileText, Music, Star, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FileType, formatFileSize, type FileUploadData } from '@/types/song-files';

interface UploadFileRowProps {
  file: FileUploadData;
  onDescriptionChange: (description: string) => void;
  onRemove: () => void;
  /** Só para partituras. */
  onTogglePrincipal?: () => void;
}

export function UploadFileRow({ file, onDescriptionChange, onRemove, onTogglePrincipal }: UploadFileRowProps) {
  const isPdf = file.fileType === FileType.PDF;
  const Icon = isPdf ? FileText : Music;

  return (
    <li className="space-y-2 rounded-xl border border-stone-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-stone-50">
          <Icon className="h-4 w-4 text-rose-700" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-stone-900">{file.fileName}</p>
          <p className="text-xs text-stone-500">{formatFileSize(file.fileSize || 0)}</p>
        </div>
        {onTogglePrincipal && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Marcar ${file.fileName} como principal`}
            aria-pressed={!!file.isMainPdf}
            title={file.isMainPdf ? 'Principal' : 'Marcar como principal'}
            onClick={onTogglePrincipal}
            className={`h-11 w-11 ${file.isMainPdf ? 'text-rose-700' : 'text-stone-500'}`}
          >
            <Star className={`h-4 w-4 ${file.isMainPdf ? 'fill-current' : ''}`} aria-hidden="true" />
          </Button>
        )}
        <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${file.fileName}`} onClick={onRemove} className="h-11 w-11 text-stone-500 hover:text-red-600">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <label className="block space-y-1">
        <span className="text-xs text-stone-500">Descrição <span className="text-rose-700" aria-hidden="true">*</span></span>
        <Input
          value={file.description}
          onChange={event => onDescriptionChange(event.target.value)}
          placeholder={isPdf ? 'Ex: Versão coral, arranjo simplificado...' : 'Ex: Versão instrumental, demo...'}
          className={`h-11 text-sm ${file.description.trim() ? '' : 'border-amber-300 bg-amber-50/40'}`}
        />
      </label>
    </li>
  );
}
