'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Calendar, ChevronUp, Eye, Pencil, Trash2, User } from 'lucide-react';
import { RoleBadge } from '@/components/admin/RoleBadge';
import { Button } from '@/components/ui/button';
import UserAvatar from '@/components/ui/user-avatar';
import { SongDetailsDialog } from './SongDetailsDialog';
import { SongLinks } from './SongLinks';
import { SongLyrics } from './SongLyrics';
import { authorName, formatSongDate, type AdminSong } from './types';

interface SongRowProps {
  song: AdminSong;
  deleting: boolean;
  banning: boolean;
  onDelete: () => void;
  onBanAuthor: () => void;
}

export function SongRow({ song, deleting, banning, onDelete, onBanAuthor }: SongRowProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <li className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      <div className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <UserAvatar user={{ name: authorName(song), image: song.author?.image }} size={44} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-stone-900 break-words">{song.title}</h2>
              {song.type && <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs text-stone-700">{song.type}</span>}
              {song.author?.banned && <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs text-red-800">Utilizador banido</span>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-500">
              <span className="flex items-center gap-1">
                <User className="h-3 w-3" aria-hidden="true" /> {authorName(song)}
              </span>
              {song.author?.role && <RoleBadge role={song.author.role} />}
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" aria-hidden="true" /> {formatSongDate(song.createdAt)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="h-11" aria-expanded={expanded} aria-label={`${expanded ? 'Ocultar' : 'Ver'} letra de ${song.title}`} onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            {expanded ? 'Ocultar' : 'Ver'}
          </Button>
          <Button asChild variant="outline" className="h-11">
            <Link href={`/admin/dashboard/musics/${song.id}/edit`} aria-label={`Editar ${song.title}`}>
              <Pencil className="h-4 w-4" aria-hidden="true" /> Editar
            </Link>
          </Button>
          <SongDetailsDialog song={song} banning={banning} onBanAuthor={onBanAuthor} />
          <Button type="button" variant="outline" className="h-11 border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800" aria-label={`Eliminar ${song.title}`} onClick={onDelete} disabled={deleting}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> {deleting ? 'A eliminar...' : 'Eliminar'}
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-stone-100 bg-stone-50 p-4">
          <SongLinks song={song} />
          <SongLyrics lyrics={song.currentVersion?.lyricsPlain} className="max-h-64" />
        </div>
      )}
    </li>
  );
}
