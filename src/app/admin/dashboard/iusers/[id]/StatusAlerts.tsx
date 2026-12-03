'use client';

import { AlertTriangle, Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function StatusAlerts({ banned, linked, busy, onUnban }: { banned: boolean; linked: boolean; busy: boolean; onUnban: () => void }) {
  return (
    <>
      {banned && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
          <Ban className="h-5 w-5 text-red-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-red-800">Utilizador banido</p>
            <p className="text-sm text-red-700">Este utilizador está banido e não pode aceder ao sistema.</p>
          </div>
          <Button type="button" variant="outline" className="h-11" onClick={onUnban} disabled={busy}>Remover ban</Button>
        </div>
      )}
      {!linked && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-medium text-amber-800">Utilizador não migrado</p>
            <p className="text-sm text-amber-700">Este utilizador ainda não está ligado ao Clerk.</p>
          </div>
        </div>
      )}
    </>
  );
}
