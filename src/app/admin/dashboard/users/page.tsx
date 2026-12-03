'use client';

import { RefreshCw, UserX } from 'lucide-react';
import { useRequireAdmin } from '@/components/admin/useRequireAdmin';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { TableSkeleton } from '@/components/ui/skeleton';
import { ImportFromClerkDialog } from './ImportFromClerkDialog';
import { UserFilters } from './UserFilters';
import { UserRow } from './UserRow';
import { UsersPagination } from './UsersPagination';
import { useUsersList } from './useUsersList';

export default function UsersManagement() {
  const { session, status } = useRequireAdmin();
  const list = useUsersList();
  const { data, loading, error } = list;
  const initialLoading = status === 'loading' || (loading && !data);
  const users = data?.users ?? [];

  return (
    <div className="min-h-screen bg-white">
      <PageHeader
        eyebrow="Administração"
        title="Gestão de Utilizadores"
        description={data ? `Gerir roles e permissões dos utilizadores (${data.totalCount} no total)` : 'Gerir roles e permissões dos utilizadores'}
        back={{ href: '/admin/dashboard', label: 'Dashboard' }}
        actions={
          <>
            <Button type="button" variant="outline" className="h-11" onClick={list.refresh} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Atualizar
            </Button>
            <ImportFromClerkDialog onImported={list.refresh} />
          </>
        }
      />

      <div className="mx-auto max-w-screen-xl space-y-6 px-5 py-8">
        <UserFilters filters={list.filters} onChange={list.changeFilters} />

        {error && <ErrorState title="Erro ao carregar utilizadores" description={error} onRetry={list.refresh} />}

        {initialLoading ? (
          <div role="status">
            <span className="sr-only">A carregar utilizadores...</span>
            <TableSkeleton rows={8} />
          </div>
        ) : data && (
          <>
            <ul className={`space-y-3 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
              {users.map(user => <UserRow key={user.id} user={user} isSelf={String(user.id) === session?.user.id?.toString()} />)}
            </ul>

            {users.length === 0 && !error && (
              <div className="rounded-xl border border-stone-200 bg-white py-16 text-center">
                <UserX className="mx-auto mb-4 h-8 w-8 text-stone-400" aria-hidden="true" />
                <p className="text-lg font-medium text-stone-900">Nenhum utilizador encontrado</p>
                <p className="text-sm text-stone-500">Tenta ajustar os filtros de pesquisa.</p>
              </div>
            )}

            {data.totalPages > 1 && (
              <UsersPagination page={list.page} totalPages={data.totalPages} totalCount={data.totalCount} onChange={list.setPage} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
