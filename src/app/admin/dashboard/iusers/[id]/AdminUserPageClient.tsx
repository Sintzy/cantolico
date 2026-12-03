'use client';

import { useRouter } from 'next/navigation';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HistoryTab } from './HistoryTab';
import { OverviewTab } from './OverviewTab';
import { ProfileCard, StatsCard } from './ProfileCard';
import { QuickActions } from './QuickActions';
import { SecurityTab } from './SecurityTab';
import { SessionsTab } from './SessionsTab';
import { StatusAlerts } from './StatusAlerts';
import { useAdminUser } from './useAdminUser';

const TABS = [
  ['overview', 'Visão geral'],
  ['security', 'Segurança'],
  ['sessions', 'Sessões'],
  ['history', 'Histórico'],
];

export default function AdminUserPageClient({ userId }: { userId: string }) {
  const router = useRouter();
  const { data, loading, failed, busy, reload, execute } = useAdminUser(userId);

  return (
    <div className="min-h-screen bg-white">
      <PageHeader
        eyebrow="Administração"
        title="Gestão de Utilizador"
        description={data && <span className="break-all">ID: {data.supabase.id}{data.clerk && ` • Clerk: ${data.clerk.id}`}</span>}
        back={{ href: '/admin/dashboard/users', label: 'Utilizadores' }}
      />

      <div className="mx-auto max-w-screen-xl space-y-4 px-5 py-8">
        {/* Só o primeiro carregamento substitui a página, para o separador aberto não se perder. */}
        {!data && loading ? (
          <div role="status" className="space-y-4">
            <span className="sr-only">A carregar utilizador...</span>
            <Skeleton className="h-8 w-1/4" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : !data ? (
          <ErrorState title="Utilizador não encontrado" onRetry={failed ? reload : undefined} />
        ) : (
          <>
            <StatusAlerts banned={!!data.clerk?.banned} linked={data.isLinked} busy={busy} onUnban={() => execute('unban')} />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-1">
                <ProfileCard user={data.supabase} clerk={data.clerk} />
                {data.supabase.stats && <StatsCard stats={data.supabase.stats} />}
                <QuickActions
                  email={data.supabase.email}
                  banned={!!data.clerk?.banned}
                  linked={data.isLinked}
                  busy={busy}
                  execute={execute}
                  onDeleted={() => router.push('/admin/dashboard/users')}
                />
              </div>

              <div className="min-w-0 lg:col-span-2">
                <Tabs defaultValue="overview" className="space-y-4">
                  <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
                    {TABS.map(([value, label]) => <TabsTrigger key={value} value={value} className="min-h-11">{label}</TabsTrigger>)}
                  </TabsList>
                  <TabsContent value="overview" className="space-y-4">
                    <OverviewTab user={data.supabase} clerk={data.clerk} busy={busy} execute={execute} />
                  </TabsContent>
                  <TabsContent value="security" className="space-y-4">
                    <SecurityTab clerk={data.clerk} />
                  </TabsContent>
                  <TabsContent value="sessions">
                    <SessionsTab sessions={data.sessions} busy={busy} execute={execute} />
                  </TabsContent>
                  <TabsContent value="history">
                    <HistoryTab history={data.supabase.moderationHistory ?? []} />
                  </TabsContent>
                </Tabs>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
