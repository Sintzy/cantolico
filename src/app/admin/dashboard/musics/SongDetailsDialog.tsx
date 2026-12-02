'use client';

import { FileText, UserX } from 'lucide-react';
import { RoleBadge } from '@/components/admin/RoleBadge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import UserAvatar from '@/components/ui/user-avatar';
import { SongLinks } from './SongLinks';
import { SongLyrics } from './SongLyrics';
import { authorName, formatSongDate, knownAuthor, type AdminSong } from './types';

interface SongDetailsDialogProps {
  song: AdminSong;
  banning: boolean;
  onBanAuthor: () => void;
}

export function SongDetailsDialog({ song, banning, onBanAuthor }: SongDetailsDialogProps) {
  const author = knownAuthor(song);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-11" aria-label={`Detalhes de ${song.title}`}>
          <FileText className="h-4 w-4" aria-hidden="true" /> Detalhes
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] w-full max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl text-stone-900">{song.title}</DialogTitle>
          <DialogDescription>
            Publicado por {authorName(song)} em {formatSongDate(song.createdAt)}
            {song.type ? ` · ${song.type}` : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {author && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
              <UserAvatar user={{ name: authorName(song), image: author.image }} size={40} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-stone-900">{authorName(song)}</span>
                  {author.role && <RoleBadge role={author.role} />}
                </div>
                {author.email && <span className="text-sm text-stone-500 break-all">{author.email}</span>}
              </div>
            </div>
          )}
          <SongLinks song={song}>
            {author && !author.banned && (
              <Button type="button" variant="outline" className="h-11 border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800" onClick={onBanAuthor} disabled={banning}>
                <UserX className="h-4 w-4" aria-hidden="true" /> {banning ? 'A banir...' : 'Banir utilizador'}
              </Button>
            )}
          </SongLinks>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-stone-900">Letra</h3>
            <SongLyrics lyrics={song.currentVersion?.lyricsPlain} className="max-h-96" />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
