import { AlertTriangle, Ban, CheckCircle, Clock, History, type LucideIcon } from 'lucide-react';
import { Panel } from '@/components/admin/Panel';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from './format';
import type { ModerationEntry } from './types';

const TYPE_ICONS: Record<string, [LucideIcon, string]> = {
  BAN: [Ban, 'text-red-500'],
  WARNING: [AlertTriangle, 'text-amber-500'],
  SUSPENSION: [Clock, 'text-orange-500'],
  UNBAN: [CheckCircle, 'text-green-500'],
};

export function HistoryTab({ history }: { history: ModerationEntry[] }) {
  return (
    <Panel title="Histórico de moderação" icon={History}>
      {history.length === 0 ? (
        <p className="py-8 text-center text-stone-500">Nenhuma ação de moderação registada</p>
      ) : (
        <ul className="space-y-3">
          {history.map((entry, index) => {
            const [Icon, color] = TYPE_ICONS[entry.type] ?? [];
            return (
              <li key={index} className="rounded-lg border border-stone-200 p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {Icon && <Icon className={`h-4 w-4 ${color}`} aria-hidden="true" />}
                    <Badge variant="outline">{entry.type}</Badge>
                    <Badge variant="outline" className={entry.status === 'BANNED' ? 'border-red-200 bg-red-50 text-red-700' : ''}>{entry.status}</Badge>
                  </div>
                  <span className="text-xs text-stone-500">{formatDateTime(entry.moderatedAt)}</span>
                </div>
                {entry.reason && <p className="text-sm text-stone-700">{entry.reason}</p>}
                {entry.moderatorNote && <p className="mt-1 text-xs italic text-stone-500">Nota: {entry.moderatorNote}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
