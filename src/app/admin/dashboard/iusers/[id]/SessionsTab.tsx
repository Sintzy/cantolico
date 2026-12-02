'use client';

import { Activity, LogOut, XCircle } from 'lucide-react';
import { Panel } from '@/components/admin/Panel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDateTime } from './format';
import type { ExecuteAction, UserSession } from './types';

export function SessionsTab({ sessions, busy, execute }: { sessions: UserSession[]; busy: boolean; execute: ExecuteAction }) {
  return (
    <Panel
      title={`Sessões ativas (${sessions.length})`}
      icon={Activity}
      actions={
        <Button type="button" variant="outline" className="h-11" onClick={() => execute('revokeAllSessions')} disabled={busy || sessions.length === 0}>
          <LogOut className="h-4 w-4" aria-hidden="true" /> Terminar todas
        </Button>
      }
    >
      {sessions.length === 0 ? (
        <p className="py-8 text-center text-stone-500">Nenhuma sessão ativa</p>
      ) : (
        <ul className="space-y-3">
          {sessions.map(session => (
            <li key={session.id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 p-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={session.status === 'active' ? 'border-green-200 bg-green-50 text-green-700' : ''}>{session.status}</Badge>
                  <span className="font-mono text-xs text-stone-500">{session.id.substring(0, 12)}...</span>
                </div>
                <p className="text-sm text-stone-500">Última atividade: {formatDateTime(session.lastActiveAt)}</p>
                <p className="text-xs text-stone-500">Expira: {formatDateTime(session.expireAt)}</p>
              </div>
              <Button type="button" aria-label={`Revogar sessão ${session.id.substring(0, 12)}`} variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={() => execute('revokeSession', { sessionId: session.id })} disabled={busy}>
                <XCircle className="h-4 w-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
