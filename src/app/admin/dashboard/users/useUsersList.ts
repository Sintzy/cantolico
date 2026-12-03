'use client';

import { useState } from 'react';
import { useDebounce, useStableData } from '@/hooks/useOptimization';
import type { UsersResponse } from './types';

/** Filtros, paginação e carregamento da lista de utilizadores. Mudar um filtro volta à primeira página. */
export function useUsersList() {
  const [filters, setFilters] = useState({ search: '', role: 'all', status: 'all' });
  const [page, setPage] = useState(1);
  const search = useDebounce(filters.search, 400);
  const { role, status } = filters;

  const fetchUsers = async (): Promise<UsersResponse> => {
    const params = new URLSearchParams({
      page: page.toString(),
      limit: '10',
      search,
      role: role === 'all' ? '' : role,
      status: status === 'all' ? '' : status,
    });
    const response = await fetch(`/api/admin/users?${params}`);
    if (!response.ok) throw new Error('Erro ao carregar utilizadores');
    return response.json();
  };

  const { data, loading, error, refresh } = useStableData<UsersResponse>(fetchUsers, [page, search, role, status]);

  const changeFilters = (patch: Partial<typeof filters>) => {
    setFilters(previous => ({ ...previous, ...patch }));
    setPage(1);
  };

  return { data, loading, error, refresh, filters, changeFilters, page, setPage };
}
