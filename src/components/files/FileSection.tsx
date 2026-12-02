'use client';

import { useRef } from 'react';
import { FileText, Music, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FileType, type FileUploadData } from '@/types/song-files';
import { DropZone } from './DropZone';
import { FileCard } from './FileCard';
import { AUDIO_ACCEPT, MAX_SIZE_MB, PDF_ACCEPT } from './fileValidation';
import type { useAudioPlayer } from './useAudioPlayer';
import { getFileId, type SongFilesState } from './useSongFiles';

const SECTIONS = {
  [FileType.PDF]: {
    heading: 'Partituras (PDFs)',
    button: 'Adicionar PDFs',
    drop: 'Arraste PDFs aqui ou clique para selecionar',
    hint: `Suporta múltiplos ficheiros • Máx: ${MAX_SIZE_MB[FileType.PDF]}MB cada`,
    accept: PDF_ACCEPT,
    icon: FileText,
  },
  [FileType.AUDIO]: {
    heading: 'Áudios (MP3)',
    button: 'Adicionar Áudios',
    drop: 'Arraste áudios aqui ou clique para selecionar',
    hint: `Formatos: MP3, WAV, OGG, M4A • Máx: ${MAX_SIZE_MB[FileType.AUDIO]}MB cada`,
    accept: AUDIO_ACCEPT,
    icon: Music,
  },
};

interface FileSectionProps {
  type: FileType;
  files: FileUploadData[];
  max: number;
  state: SongFilesState;
  player: ReturnType<typeof useAudioPlayer>;
}

export function FileSection({ type, files, max, state, player }: FileSectionProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const section = SECTIONS[type];
  const Icon = section.icon;
  const full = files.length >= max;
  const browse = () => inputRef.current?.click();

  return (
    <section className="space-y-4">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold text-stone-900">
            <Icon className="h-5 w-5 text-rose-700" aria-hidden="true" /> {section.heading}
          </h3>
          <p className="mt-1 text-sm text-stone-500">
            {files.length} de {max} ficheiros • Máximo {MAX_SIZE_MB[type]}MB por ficheiro
          </p>
        </div>
        <Button type="button" onClick={browse} disabled={full} className="h-11 w-full gap-2 bg-rose-700 text-white hover:bg-rose-800 sm:w-auto">
          <Upload className="h-4 w-4" aria-hidden="true" /> {section.button}
        </Button>
      </div>

      <DropZone
        type={type}
        full={full}
        title={section.drop}
        activeTitle="Solte os ficheiros aqui"
        hint={section.hint}
        onBrowse={browse}
        onFiles={selected => state.addFiles(selected, type)}
      />

      {files.length > 0 && (
        <ul className="grid gap-3">
          {files.map((file, index) => {
            const fileId = getFileId(file, index);
            return (
              <FileCard
                key={fileId}
                file={file}
                saving={!!state.savingById[fileId]}
                playing={player.playingId === fileId}
                onTogglePlay={() => player.toggle(fileId, file.signedUrl)}
                onDelete={() => state.deleteFile(fileId)}
                onDescriptionChange={description => state.changeDescription(fileId, description)}
                onDescriptionBlur={description => state.persistDescription(file, fileId, description)}
                onTogglePrincipal={() => state.togglePrincipal(file)}
              />
            );
          })}
        </ul>
      )}

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={section.accept}
        className="hidden"
        onChange={event => {
          const selected = Array.from(event.target.files || []);
          // Limpar para que o mesmo ficheiro possa voltar a ser escolhido.
          event.target.value = '';
          state.addFiles(selected, type);
        }}
      />
    </section>
  );
}
