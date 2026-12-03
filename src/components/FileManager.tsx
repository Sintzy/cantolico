'use client';

import { FileType, type FileUploadData } from '@/types/song-files';
import { FileSection } from './files/FileSection';
import { useAudioPlayer } from './files/useAudioPlayer';
import { useSongFiles } from './files/useSongFiles';

interface FileManagerProps {
  songId?: string;
  mode?: 'create' | 'edit'; // create: não faz upload automático | edit: upload automático
  maxPdfs?: number;
  maxAudios?: number;
  onChange?: (files: FileUploadData[]) => void; // Para modo create
}

export function FileManager({ mode = 'create', maxPdfs = 20, maxAudios = 20, ...props }: FileManagerProps) {
  const state = useSongFiles({ ...props, mode, maxPdfs, maxAudios });
  const player = useAudioPlayer();

  if (state.isLoading) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 rounded-xl border border-stone-200 bg-white py-12">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-rose-700 border-t-transparent" aria-hidden="true" />
        <p className="text-sm font-medium text-stone-500">A carregar ficheiros...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <FileSection type={FileType.PDF} files={state.pdfs} max={maxPdfs} state={state} player={player} />
      <FileSection type={FileType.AUDIO} files={state.audios} max={maxAudios} state={state} player={player} />
    </div>
  );
}
