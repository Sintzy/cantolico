'use client';

import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SONG_TYPES } from './types';

interface SongFiltersProps {
  search: string;
  type: string;
  onSearchChange: (value: string) => void;
  onTypeChange: (value: string) => void;
}

export function SongFilters({ search, type, onSearchChange, onTypeChange }: SongFiltersProps) {
  return (
    <div className="flex flex-col gap-3 md:flex-row">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Pesquisar músicas"
          placeholder="Pesquisar por título..."
          value={search}
          onChange={event => onSearchChange(event.target.value)}
          className="h-11 pl-10"
        />
      </div>
      <Select value={type} onValueChange={onTypeChange}>
        <SelectTrigger aria-label="Filtrar por tipo" className="w-full data-[size=default]:h-11 md:w-56">
          <SelectValue placeholder="Filtrar por tipo" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos os tipos</SelectItem>
          {SONG_TYPES.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
