"use client";

import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface ModerationEntry {
  id?: string;
  type: string;
  reason: string;
  moderatorNote?: string | null;
  moderatedAt: string;
  expiresAt?: string | null;
  moderatedBy?: { name?: string | null } | null;
}

const TYPES: Record<string, string> = { WARNING: "Advertência", SUSPENSION: "Suspensão", BAN: "Banimento" };
const date = (value: string) => new Date(value).toLocaleString("pt-PT");

export function ModerationHistoryDialog({ entries, name, onClose }: { entries: ModerationEntry[] | null; name?: string | null; onClose: () => void }) {
  return (
    <Dialog open={entries !== null} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[80vh] overflow-y-auto bg-white sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Histórico de moderação{name ? ` · ${name}` : ""}</DialogTitle>
          <DialogDescription>Todas as ações de moderação aplicadas a este utilizador.</DialogDescription>
        </DialogHeader>
        {entries?.length === 0 && <p className="py-8 text-center text-sm text-stone-500">Nenhuma moderação encontrada.</p>}
        <ul className="space-y-3">
          {entries?.map((entry, index) => (
            <li key={entry.id ?? index} className="space-y-2 rounded-xl border border-stone-200 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="outline">{TYPES[entry.type] ?? entry.type}</Badge>
                <time className="text-stone-500">{date(entry.moderatedAt)}</time>
              </div>
              <p className="text-stone-900">{entry.reason}</p>
              {entry.moderatorNote && <p className="italic text-stone-600">{entry.moderatorNote}</p>}
              <p className="text-xs text-stone-500">
                Moderador: {entry.moderatedBy?.name || "Sistema"}
                {entry.expiresAt && ` · Expira: ${date(entry.expiresAt)}`}
              </p>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
