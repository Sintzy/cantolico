'use client';

import { useState } from 'react';
import { FileText, Music } from 'lucide-react';
import { FileType } from '@/types/song-files';

interface DropZoneProps {
  type: FileType;
  /** No limite de ficheiros: não abre o seletor, mas continua a receber a largada para poder avisar. */
  full: boolean;
  title: string;
  activeTitle: string;
  hint: string;
  onBrowse: () => void;
  onFiles: (files: File[]) => void;
}

export function DropZone({ type, full, title, activeTitle, hint, onBrowse, onFiles }: DropZoneProps) {
  const [dragging, setDragging] = useState(false);
  const Icon = type === FileType.PDF ? FileText : Music;

  return (
    <button
      type="button"
      aria-disabled={full}
      onClick={() => {
        if (!full) onBrowse();
      }}
      onDragOver={event => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(true);
      }}
      onDragLeave={event => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
      }}
      onDrop={event => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        const files = Array.from(event.dataTransfer.files);
        if (files.length > 0) onFiles(files);
      }}
      className={`flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 ${
        dragging ? 'border-rose-700 bg-rose-50' : 'border-stone-200 bg-white hover:border-rose-300 hover:bg-stone-50'
      } ${full ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      <Icon className={`h-8 w-8 ${dragging ? 'text-rose-700' : 'text-stone-400'}`} aria-hidden="true" />
      <span className="text-sm font-medium text-stone-700">{dragging ? activeTitle : title}</span>
      <span className="text-xs text-stone-500">{hint}</span>
    </button>
  );
}
