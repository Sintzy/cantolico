'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

const MAX_VISIBLE = 5;

interface UsersPaginationProps {
  page: number;
  totalPages: number;
  totalCount: number;
  onChange: (page: number) => void;
}

export function UsersPagination({ page, totalPages, totalCount, onChange }: UsersPaginationProps) {
  let start = Math.max(1, page - Math.floor(MAX_VISIBLE / 2));
  const end = Math.min(totalPages, start + MAX_VISIBLE - 1);
  start = Math.max(1, Math.min(start, end - MAX_VISIBLE + 1));
  const pages = Array.from({ length: end - start + 1 }, (_, index) => start + index);

  return (
    <nav aria-label="Paginação" className="flex flex-col items-center justify-between gap-4 border-t border-stone-100 pt-4 sm:flex-row">
      <p className="text-sm text-stone-500">Página {page} de {totalPages} ({totalCount} utilizadores)</p>
      <div className="flex flex-wrap items-center justify-center gap-1">
        <Button type="button" variant="outline" className="h-11 min-w-11" aria-label="Página anterior" onClick={() => onChange(Math.max(1, page - 1))} disabled={page === 1}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Anterior</span>
        </Button>
        {pages.map(number => (
          <Button
            key={number}
            type="button"
            variant="outline"
            className={`h-11 w-11 ${number === page ? 'border-rose-700 bg-rose-700 text-white hover:bg-rose-800 hover:text-white' : ''}`}
            aria-label={`Página ${number}`}
            aria-current={number === page ? 'page' : undefined}
            onClick={() => onChange(number)}
          >
            {number}
          </Button>
        ))}
        <Button type="button" variant="outline" className="h-11 min-w-11" aria-label="Página seguinte" onClick={() => onChange(Math.min(totalPages, page + 1))} disabled={page === totalPages}>
          <span className="hidden sm:inline">Próxima</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
