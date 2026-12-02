import { SongSheet } from '@/components/music/SongSheet';

export function SongLyrics({ lyrics, className = '' }: { lyrics?: string; className?: string }) {
  return (
    <div className={`overflow-y-auto rounded-xl border border-stone-200 bg-white p-4 text-sm ${className}`}>
      {lyrics ? <SongSheet source={lyrics} /> : <p className="italic text-stone-500">Sem letra disponível</p>}
    </div>
  );
}
