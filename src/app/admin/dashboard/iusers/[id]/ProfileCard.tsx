'use client';

import { Activity, Ban, Calendar, Clock, FileText, ListMusic, Music, Star, type LucideIcon } from 'lucide-react';
import { Panel } from '@/components/admin/Panel';
import { RoleBadge } from '@/components/admin/RoleBadge';
import { formatDateTime } from './format';
import type { AccountRecord, ClerkAccount } from './types';

function DateRow({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-stone-100 py-2">
      <dt className="flex items-center gap-2 text-stone-500">
        <Icon className="h-4 w-4" aria-hidden="true" /> {label}
      </dt>
      <dd className="text-right text-stone-900">{formatDateTime(value)}</dd>
    </div>
  );
}

export function ProfileCard({ user, clerk }: { user: AccountRecord; clerk: ClerkAccount | null }) {
  const image = clerk?.imageUrl || user.image;
  return (
    <Panel>
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border border-stone-200 bg-stone-100">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt={user.name || 'Avatar'} className="h-full w-full object-cover" />
            ) : (
              <span className="font-display text-4xl text-rose-700" aria-hidden="true">
                {(user.name || user.email || '?').charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          {clerk?.banned && (
            <div className="absolute -bottom-1 -right-1 rounded-full bg-red-600 p-1">
              <Ban className="h-4 w-4 text-white" aria-label="Banido" />
            </div>
          )}
        </div>
        <h2 className="mt-4 text-xl font-semibold text-stone-900">{user.name || 'Sem nome'}</h2>
        <p className="mb-2 text-sm text-stone-500 break-all">{user.email}</p>
        <RoleBadge role={user.role} />
        <dl className="mt-4 w-full text-sm">
          <DateRow icon={Calendar} label="Registado" value={user.createdAt} />
          {!!clerk?.lastSignInAt && <DateRow icon={Activity} label="Último login" value={clerk.lastSignInAt} />}
          {!!clerk?.lastActiveAt && <DateRow icon={Clock} label="Última atividade" value={clerk.lastActiveAt} />}
        </dl>
      </div>
    </Panel>
  );
}

export function StatsCard({ stats }: { stats: NonNullable<AccountRecord['stats']> }) {
  const items: [LucideIcon, number, string][] = [
    [Music, stats.songs, 'Músicas'],
    [ListMusic, stats.playlists, 'Playlists'],
    [Star, stats.stars, 'Favoritos'],
    [FileText, stats.submissions, 'Submissões'],
  ];
  return (
    <Panel title="Estatísticas">
      <ul className="grid grid-cols-2 gap-3">
        {items.map(([Icon, value, label]) => (
          <li key={label} className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-center">
            <Icon className="mx-auto h-5 w-5 text-stone-400" aria-hidden="true" />
            <p className="mt-1 text-2xl font-bold text-stone-900">{value}</p>
            <p className="text-xs text-stone-500">{label}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
