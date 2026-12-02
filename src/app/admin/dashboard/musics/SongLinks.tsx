'use client';

import Link from 'next/link';
import { ExternalLink, Mail, User } from 'lucide-react';
import { openAdminEmail } from '@/components/admin/contact';
import { Button } from '@/components/ui/button';
import { authorName, knownAuthor, type AdminSong } from './types';

/** Atalhos para a página pública, a ficha do autor e o email. */
export function SongLinks({ song, children }: { song: AdminSong; children?: React.ReactNode }) {
  const author = knownAuthor(song);
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline" className="h-11">
        <Link href={`/musics/${song.id}`} target="_blank">
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ver página
        </Link>
      </Button>
      {author && (
        <Button asChild variant="outline" className="h-11">
          <Link href={`/admin/dashboard/iusers/${author.id}`} target="_blank">
            <User className="h-4 w-4" aria-hidden="true" /> Ver autor
          </Link>
        </Button>
      )}
      {author?.email && (
        <Button type="button" variant="outline" className="h-11" onClick={() => openAdminEmail(author.email!, authorName(song))}>
          <Mail className="h-4 w-4" aria-hidden="true" /> Enviar email
        </Button>
      )}
      {children}
    </div>
  );
}
