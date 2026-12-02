'use client';

import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const ROLE_OPTIONS = [
  ['all', 'Todas as roles'],
  ['USER', 'Utilizador'],
  ['TRUSTED', 'Confiável'],
  ['REVIEWER', 'Revisor'],
  ['ADMIN', 'Administrador'],
];

const STATUS_OPTIONS = [
  ['all', 'Todos os estados'],
  ['ACTIVE', 'Ativo'],
  ['WARNING', 'Advertido'],
  ['SUSPENDED', 'Suspenso'],
  ['BANNED', 'Banido'],
];

interface UserFiltersProps {
  filters: { search: string; role: string; status: string };
  onChange: (patch: Partial<UserFiltersProps['filters']>) => void;
}

function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: string[][]; onChange: (value: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full data-[size=default]:h-11 lg:w-52">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([option, text]) => <SelectItem key={option} value={option}>{text}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function UserFilters({ filters, onChange }: UserFiltersProps) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Pesquisar utilizadores"
          placeholder="Pesquisar por nome ou email..."
          value={filters.search}
          onChange={event => onChange({ search: event.target.value })}
          className="h-11 pl-10"
        />
      </div>
      <FilterSelect label="Filtrar por role" value={filters.role} options={ROLE_OPTIONS} onChange={role => onChange({ role })} />
      <FilterSelect label="Estado de moderação" value={filters.status} options={STATUS_OPTIONS} onChange={status => onChange({ status })} />
    </div>
  );
}
