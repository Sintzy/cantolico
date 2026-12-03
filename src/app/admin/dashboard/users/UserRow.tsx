'use client';

import Link from 'next/link';
import { Calendar, Eye, Mail } from 'lucide-react';
import { openAdminEmail } from '@/components/admin/contact';
import { RoleBadge } from '@/components/admin/RoleBadge';
import { Button } from '@/components/ui/button';
import UserAvatar from '@/components/ui/user-avatar';
import { ModerationBadge, ModerationReason } from './ModerationDetails';
import type { AdminUser } from './types';

export function UserRow({ user, isSelf }: { user: AdminUser; isSelf: boolean }) {
  const name = user.name || user.email;
  const restricted = user.moderation && user.moderation.status !== 'ACTIVE' ? user.moderation : null;

  return (
    <li className="rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <UserAvatar user={{ name, image: user.image }} size={44} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-semibold text-stone-900">{name}</h2>
              <RoleBadge role={user.role} />
              {restricted && <ModerationBadge status={restricted.status} />}
              {isSelf && <span className="rounded-full border border-stone-200 px-2.5 py-0.5 text-xs text-stone-600">Você</span>}
            </div>
            <div className="mt-1 space-y-1 text-sm text-stone-500">
              <p className="font-mono text-xs">ID: #{user.id}</p>
              <p className="flex items-center gap-1">
                <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{user.email}</span>
              </p>
              <p className="flex flex-wrap items-center gap-3 text-xs">
                <span className="flex items-center gap-1">
                  <Calendar className="h-3 w-3" aria-hidden="true" />
                  {new Date(user.createdAt).toLocaleDateString('pt-PT')}
                </span>
              </p>
            </div>
            {restricted?.reason && <ModerationReason moderation={restricted} />}
          </div>
        </div>

        <div className="flex gap-2">
          <Button asChild variant="outline" className="h-11 flex-1 lg:flex-none">
            <Link href={`/admin/dashboard/iusers/${user.id}`} aria-label={`Ver detalhes de ${name}`}>
              <Eye className="h-4 w-4" aria-hidden="true" /> Ver detalhes
            </Link>
          </Button>
          <Button type="button" variant="outline" className="h-11 flex-1 lg:flex-none" aria-label={`Enviar email a ${name}`} onClick={() => openAdminEmail(user.email, name)}>
            <Mail className="h-4 w-4" aria-hidden="true" /> Email
          </Button>
        </div>
      </div>
    </li>
  );
}
