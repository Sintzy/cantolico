'use client';

import { useRef, useState } from 'react';
import { AlertCircle, FileText, Loader2, Music, Save, Upload } from 'lucide-react';
import { ErrorState } from '@/components/ErrorState';
import { Button } from '@/components/ui/button';
import { ManagedFileCard } from './ManagedFileCard';
import { toDraft, useSubmissionFiles, type DescriptionListener, type ManagedFile } from './useSubmissionFiles';

interface MediaManagerProps {
  submissionId: string;
  onDescriptionChange?: DescriptionListener;
}

export function MediaManager({ submissionId, onDescriptionChange }: MediaManagerProps) {
  const state = useSubmissionFiles(submissionId, onDescriptionChange);
  const [viewingPdf, setViewingPdf] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const browse = () => fileInputRef.current?.click();

  if (state.loading) {
    return (
      <div role="status" className="flex justify-center py-10">
        <Loader2 className="h-6 w-6 animate-spin text-stone-500" aria-hidden="true" />
        <span className="sr-only">A carregar ficheiros...</span>
      </div>
    );
  }

  if (state.loadFailed) return <ErrorState title="Não foi possível carregar os ficheiros" onRetry={state.retry} />;

  const input = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      accept=".pdf,.mp3,.wav,.ogg,.m4a"
      className="hidden"
      onChange={event => {
        const selected = Array.from(event.target.files || []);
        event.target.value = '';
        state.upload(selected);
      }}
    />
  );

  if (state.files.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-stone-200 bg-white px-4 py-10 text-center">
        <AlertCircle className="mb-3 h-10 w-10 text-stone-300" aria-hidden="true" />
        <p className="font-medium text-stone-600">Nenhum ficheiro</p>
        <p className="mt-1 text-sm text-stone-500">Esta submissão não tem ficheiros anexados</p>
        <Button type="button" variant="outline" className="mt-4 h-11 gap-1.5" onClick={browse} disabled={state.uploading}>
          <Upload className="h-4 w-4" aria-hidden="true" />Adicionar ficheiros
        </Button>
        {input}
      </div>
    );
  }

  const renderGroup = (type: ManagedFile['fileType']) => {
    const group = state.files.filter(f => f.fileType === type);
    if (group.length === 0) return null;
    const Icon = type === 'PDF' ? FileText : Music;
    return (
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-700">
          <Icon className="h-4 w-4 text-rose-700" aria-hidden="true" />
          {type === 'PDF' ? 'Partituras' : 'Áudios'}
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">{group.length}</span>
        </h3>
        <ul className="space-y-3">
          {group.map(file => (
            <ManagedFileCard
              key={file.id}
              file={file}
              draft={state.drafts[file.id] || toDraft(file)}
              deleting={state.deletingId === file.id}
              viewing={!!file.signedUrl && viewingPdf === file.signedUrl}
              onToggleView={() => setViewingPdf(viewingPdf === file.signedUrl ? null : file.signedUrl)}
              onDraftChange={patch => state.updateDraft(file, patch)}
              onSetPrincipal={() => state.setPrincipal(file)}
              onDelete={() => state.remove(file)}
            />
          ))}
        </ul>
      </section>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-stretch justify-between gap-2 sm:flex-row sm:items-center">
        <Button type="button" variant="outline" onClick={browse} disabled={state.uploading} className="h-11 w-full gap-1.5 sm:w-auto">
          {state.uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
          Adicionar ficheiros
        </Button>
        <Button type="button" onClick={state.save} disabled={!state.isDirty || state.saving} className="h-11 w-full gap-1.5 bg-rose-700 text-white hover:bg-rose-800 sm:w-auto">
          {state.saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          Guardar alterações
        </Button>
        {input}
      </div>
      {renderGroup('PDF')}
      {renderGroup('AUDIO')}
    </div>
  );
}
