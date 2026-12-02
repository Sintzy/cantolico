import { AlertTriangle, Ban, CheckCircle, X } from 'lucide-react';
import type { AdminUser, ModerationStatus } from './types';

const STATUS_META: Record<ModerationStatus, { label: string; className: string; icon: typeof Ban }> = {
  ACTIVE: { label: 'Ativo', className: 'border-green-200 bg-green-50 text-green-800', icon: CheckCircle },
  WARNING: { label: 'Advertido', className: 'border-amber-200 bg-amber-50 text-amber-800', icon: AlertTriangle },
  SUSPENDED: { label: 'Suspenso', className: 'border-orange-200 bg-orange-50 text-orange-800', icon: X },
  BANNED: { label: 'Banido', className: 'border-red-200 bg-red-50 text-red-800', icon: Ban },
};

const formatDay = (value: string) => new Date(value).toLocaleDateString('pt-PT');

export function ModerationBadge({ status }: { status: ModerationStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.ACTIVE;
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.className}`}>
      <Icon className="h-3 w-3" aria-hidden="true" /> {meta.label}
    </span>
  );
}

export function ModerationReason({ moderation }: { moderation: NonNullable<AdminUser['moderation']> }) {
  return (
    <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <p className="font-medium">Motivo: {moderation.reason}</p>
      <div className="mt-1 flex flex-wrap gap-2 text-xs">
        {moderation.moderatedBy && <span>Por: {moderation.moderatedBy.name}</span>}
        {moderation.moderatedAt && <span>Em: {formatDay(moderation.moderatedAt)}</span>}
        {moderation.expiresAt && <span>Expira: {formatDay(moderation.expiresAt)}</span>}
      </div>
      {moderation.moderatorNote && (
        <div className="mt-2 rounded-md border border-stone-200 bg-white p-2 text-xs text-stone-700">
          <p className="font-medium">Nota do administrador:</p>
          <p className="font-mono">{moderation.moderatorNote}</p>
        </div>
      )}
    </div>
  );
}
