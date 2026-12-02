'use client';

import { useId } from 'react';
import { Download, FileText, Music, Pause, Play, Star, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { FileType, formatFileSize, type FileUploadData } from '@/types/song-files';

interface FileCardProps {
  file: FileUploadData;
  saving: boolean;
  playing: boolean;
  onTogglePlay: () => void;
  onDelete: () => void;
  onDescriptionChange: (description: string) => void;
  onDescriptionBlur: (description: string) => void;
  onTogglePrincipal: () => void;
}

export function FileCard(props: FileCardProps) {
  const { file, saving, playing } = props;
  const isPdf = file.fileType === FileType.PDF;
  const Icon = isPdf ? FileText : Music;
  const uploading = file.isUploading;
  const progress = uploading ? file.uploadProgress : undefined;
  const inputId = useId();

  return (
    <li className={`rounded-xl border bg-white p-4 sm:p-5 ${uploading ? 'border-rose-300' : 'border-stone-200'}`}>
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-stone-50">
          <Icon className="h-5 w-5 text-rose-700" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-sm font-semibold text-stone-900">{file.fileName}</h4>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="border-stone-200 text-xs text-stone-600">{file.fileType}</Badge>
                <span className="text-xs text-stone-500">{formatFileSize(file.fileSize || 0)}</span>
                {file.isMainPdf && (
                  <Badge className="border-rose-100 bg-rose-50 text-xs text-rose-700">
                    <Star className="mr-1 h-3 w-3 fill-current" aria-hidden="true" /> Principal
                  </Badge>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {!isPdf && file.signedUrl && (
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11" aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'} onClick={props.onTogglePlay}>
                  {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                </Button>
              )}
              {file.signedUrl && (
                <Button asChild variant="ghost" size="icon" className="h-11 w-11">
                  <a aria-label={`Descarregar ${file.fileName}`} href={file.signedUrl} download={file.fileName}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                  </a>
                </Button>
              )}
              {!uploading && (
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-stone-500 hover:text-red-600" aria-label={`Eliminar ${file.fileName}`} onClick={props.onDelete}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>

          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor={inputId} className="text-xs font-medium text-stone-500">Descrição</Label>
              {saving && <span role="status" className="text-xs text-stone-500">A guardar…</span>}
            </div>
            <Input
              id={inputId}
              value={file.description || ''}
              onChange={event => props.onDescriptionChange(event.target.value)}
              onBlur={event => props.onDescriptionBlur(event.target.value)}
              placeholder="Ex: Versão simplificada, arranjo coral..."
              className={`h-11 ${file.description?.trim() ? '' : 'border-amber-300 bg-amber-50/40'}`}
              disabled={uploading}
            />
          </div>

          {progress !== undefined && (
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-stone-500">A carregar ficheiro...</span>
                <span className="font-medium text-rose-700">{progress}%</span>
              </div>
              <Progress value={progress} className="h-2" aria-label={`A carregar ${file.fileName}`} />
            </div>
          )}

          {isPdf && !uploading && (
            <Button
              type="button"
              variant="outline"
              aria-pressed={!!file.isMainPdf}
              className={`mt-3 h-11 w-full gap-1.5 text-xs sm:w-auto ${file.isMainPdf ? 'border-rose-200 bg-rose-50 text-rose-700' : ''}`}
              onClick={props.onTogglePrincipal}
            >
              <Star className={`h-3.5 w-3.5 ${file.isMainPdf ? 'fill-current' : ''}`} aria-hidden="true" />
              {file.isMainPdf ? 'Principal' : 'Marcar principal'}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
