'use client';

import Link from 'next/link';
import { ExternalLink, Music, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatKeyLabel, transposeKey } from '@/lib/music';
import type { MassItem } from '@/types/mass';
import { getItemOriginalKey } from './itemKey';

interface MassSongRowProps {
  item: MassItem;
  position: number;
  massId: string;
  canEdit: boolean;
  onChangeTone: () => void;
  onRemove: () => void;
}

export function MassSongRow({ item, position, massId, canEdit, onChangeTone, onRemove }: MassSongRowProps) {
  const currentKey = transposeKey(getItemOriginalKey(item), item.transpose || 0);
  const title = item.song?.title || 'Música desconhecida';
  const href = `/musics/${item.song?.slug || item.songId}?massId=${massId}`;

  return (
    <li className="group flex flex-wrap items-center gap-3 px-4 py-2 transition-colors hover:bg-stone-50">
      <span className="w-5 shrink-0 text-center font-mono text-xs text-stone-500">{position}</span>
      <div className="min-w-0 flex-1">
        <Link href={href} className="block truncate py-1 text-sm font-medium text-stone-900 transition-colors hover:text-rose-700">
          {title}
        </Link>
        {item.song?.author && <p className="truncate text-xs text-stone-500">{item.song.author}</p>}
        {item.note && <p className="mt-0.5 text-xs italic text-stone-500">{item.note}</p>}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1 transition-opacity focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100">
        {currentKey && (
          <Badge variant="outline" className="shrink-0 border-stone-200 bg-stone-50 text-xs text-stone-600">
            TOM {formatKeyLabel(currentKey)}
          </Badge>
        )}
        <Button asChild variant="ghost" size="icon" className="h-11 w-11 text-stone-500 hover:text-stone-700">
          <Link href={href} aria-label={`Abrir ${title}`}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
        {canEdit && (
          <>
            <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-stone-500 hover:text-rose-700" title="Mudar tom" aria-label={`Mudar tom de ${title}`} onClick={onChangeTone}>
              <Music className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-stone-500 hover:text-red-600" aria-label={`Remover ${title}`} onClick={onRemove}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
