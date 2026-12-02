'use client';

import { useRef, useState } from 'react';
import { FileText, Music, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FileType, type FileUploadData } from '@/types/song-files';
import { DropZone } from '@/components/files/DropZone';
import { AUDIO_ACCEPT, MAX_SIZE_MB, PDF_ACCEPT, validateAudioContent, validatePdf } from '@/components/files/fileValidation';
import { UploadFileRow } from './UploadFileRow';

interface MediaUploaderProps {
  onChange: (files: FileUploadData[]) => void;
  onlyPdf?: boolean;
  maxPdfs?: number;
  maxAudios?: number;
}

export function MediaUploader({ onChange, onlyPdf = false, maxPdfs = 20, maxAudios = 20 }: MediaUploaderProps) {
  const [files, setFiles] = useState<FileUploadData[]>([]);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const replaceFiles = (updated: FileUploadData[]) => {
    setFiles(updated);
    onChange(updated);
  };

  const handleSelect = async (selected: File[], type: FileType) => {
    const currentCount = files.filter(f => f.fileType === type).length;
    const max = type === FileType.PDF ? maxPdfs : maxAudios;
    const maxSizeMb = MAX_SIZE_MB[type];

    const valid: FileUploadData[] = [];
    for (const file of selected) {
      if (currentCount + valid.length >= max) {
        toast.error(`Máximo de ${max} ${type === FileType.PDF ? 'PDFs' : 'áudios'}`);
        break;
      }
      const ok = type === FileType.PDF ? await validatePdf(file) : await validateAudioContent(file);
      if (!ok) { toast.error(`${file.name}: ficheiro inválido`); continue; }
      if (file.size > maxSizeMb * 1024 * 1024) { toast.error(`${file.name}: máximo ${maxSizeMb}MB`); continue; }
      valid.push({ file, fileType: type, description: '', fileName: file.name, fileSize: file.size });
    }
    if (valid.length) replaceFiles([...files, ...valid]);
  };

  const renderSection = (type: FileType) => {
    const isPdf = type === FileType.PDF;
    const Icon = isPdf ? FileText : Music;
    const inputRef = isPdf ? pdfInputRef : audioInputRef;
    const own = files.filter(f => f.fileType === type);
    const full = own.length >= (isPdf ? maxPdfs : maxAudios);

    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex min-w-0 items-center gap-2 font-semibold text-stone-900">
            <Icon className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
            <span className="truncate">{isPdf ? 'Partituras (PDFs)' : 'Áudios'}</span>
          </h3>
          <Button type="button" variant="outline" aria-label={isPdf ? 'Adicionar partituras' : 'Adicionar áudios'} onClick={() => inputRef.current?.click()} disabled={full} className="h-11 shrink-0 gap-1.5">
            <Upload className="h-4 w-4" aria-hidden="true" /> Adicionar
          </Button>
        </div>
        <DropZone
          type={type}
          full={full}
          title={`Arraste ${isPdf ? 'PDFs' : 'áudios'} ou clique`}
          activeTitle="Solte aqui"
          hint={isPdf ? `PDF • máx ${MAX_SIZE_MB[type]}MB` : `MP3/WAV/OGG • máx ${MAX_SIZE_MB[type]}MB`}
          onBrowse={() => inputRef.current?.click()}
          onFiles={selected => handleSelect(selected, type)}
        />
        {own.length > 0 && (
          <ul className="space-y-3">
            {own.map(file => {
              const index = files.indexOf(file);
              return (
                <UploadFileRow
                  key={index}
                  file={file}
                  onDescriptionChange={description => replaceFiles(files.map((f, i) => (i === index ? { ...f, description } : f)))}
                  onRemove={() => replaceFiles(files.filter((_, i) => i !== index))}
                  onTogglePrincipal={isPdf
                    ? () => replaceFiles(files.map((f, i) => ({ ...f, isMainPdf: i === index ? !f.isMainPdf : false })))
                    : undefined}
                />
              );
            })}
          </ul>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={isPdf ? PDF_ACCEPT : AUDIO_ACCEPT}
          className="hidden"
          onChange={event => {
            const selected = Array.from(event.target.files || []);
            event.target.value = '';
            handleSelect(selected, type);
          }}
        />
      </section>
    );
  };

  return (
    <div className="space-y-8">
      {renderSection(FileType.PDF)}
      {!onlyPdf && renderSection(FileType.AUDIO)}
    </div>
  );
}
