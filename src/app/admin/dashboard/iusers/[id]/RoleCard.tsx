'use client';

import { Shield } from 'lucide-react';
import { Panel } from '@/components/admin/Panel';
import { ROLE_META } from '@/components/admin/RoleBadge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** SUPER_ADMIN só é atribuído no painel do Clerk. */
const ASSIGNABLE = ['USER', 'TRUSTED', 'REVIEWER', 'ADMIN'];

export function RoleCard({ role, busy, onChange }: { role: string; busy: boolean; onChange: (role: string) => void }) {
  const options = ASSIGNABLE.includes(role) || !ROLE_META[role] ? ASSIGNABLE : [...ASSIGNABLE, role];
  return (
    <Panel title="Permissões" icon={Shield}>
      <p className="mb-2 text-sm font-medium text-stone-700">Role do utilizador</p>
      <Select value={role} onValueChange={onChange} disabled={busy}>
        <SelectTrigger aria-label="Role do utilizador" className="w-full data-[size=default]:h-11">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(value => {
            const { label, icon: Icon } = ROLE_META[value];
            return (
              <SelectItem key={value} value={value} disabled={!ASSIGNABLE.includes(value)}>
                <span className="flex items-center gap-2">
                  <Icon className="h-4 w-4" aria-hidden="true" /> {label}
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </Panel>
  );
}
