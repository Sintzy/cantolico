import { Crown, Shield, ShieldCheck, User, type LucideIcon } from 'lucide-react';

export const ROLE_META: Record<string, { label: string; className: string; icon: LucideIcon }> = {
  USER: { label: 'Utilizador', className: 'border-stone-200 bg-stone-100 text-stone-700', icon: User },
  TRUSTED: { label: 'Confiável', className: 'border-green-200 bg-green-50 text-green-800', icon: ShieldCheck },
  REVIEWER: { label: 'Revisor', className: 'border-amber-200 bg-amber-50 text-amber-800', icon: Shield },
  ADMIN: { label: 'Administrador', className: 'border-rose-200 bg-rose-50 text-rose-800', icon: Crown },
  SUPER_ADMIN: { label: 'Super administrador', className: 'border-rose-300 bg-rose-100 text-rose-900', icon: Crown },
};

export function RoleBadge({ role }: { role: string }) {
  const meta = ROLE_META[role] ?? ROLE_META.USER;
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.className}`}>
      <Icon className="h-3 w-3" aria-hidden="true" /> {meta.label}
    </span>
  );
}
