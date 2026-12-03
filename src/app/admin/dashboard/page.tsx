'use client';

import { useCallback, useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';
import Link from 'next/link';
import {
  ArrowRight, BarChart3, CalendarDays, CheckCircle2, Church, ExternalLink, Image as ImageIcon, Inbox, KeyRound,
  ListMusic, Loader2, Music, Newspaper, PlusCircle, RefreshCw, ScrollText, Users, type LucideIcon,
} from 'lucide-react';
import BannerDisplay from '@/components/BannerDisplay';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/admin/Panel';
import { ROLE_META } from '@/components/admin/RoleBadge';
import { useRequireAdmin } from '@/components/admin/useRequireAdmin';
import { syncLiturgicalCalendarAction } from './liturgia/actions';

interface DashboardStats {
  totalUsers: number;
  totalSongs: number;
  totalPlaylists: number;
  totalSubmissions: number;
  pendingSubmissions: number;
  recentUsers: number;
  recentSongs: number;
  moderation: { bannedUsers: number; suspendedUsers: number };
  usersByRole: { role: string; count: number }[];
  newUsersByRole: { role: string; count: number }[];
  submissionsByMonth: { month: string; count: number }[];
}

const LOGS_URL = 'http://100.99.107.118:3101/grafana/goto/ef4ttwjjiq680f?orgId=1';

const SECTIONS: Array<{ href: string; title: string; description: string; icon: LucideIcon; external?: boolean }> = [
  { href: '/admin/dashboard/users', title: 'Utilizadores', description: 'Papéis, suspensões e contas', icon: Users },
  { href: '/admin/dashboard/musics', title: 'Músicas', description: 'Catálogo de cânticos', icon: Music },
  { href: '/admin/dashboard/playlists', title: 'Playlists', description: 'Listas dos utilizadores', icon: ListMusic },
  { href: '/admin/dashboard/masses', title: 'Missas', description: 'Celebrações preparadas', icon: Church },
  { href: '/admin/dashboard/liturgia', title: 'Liturgia', description: 'Calendário e sugestões', icon: CalendarDays },
  { href: '/admin/dashboard/banners', title: 'Banners', description: 'Avisos no site', icon: ImageIcon },
  { href: '/admin/dashboard/news', title: 'Notícias', description: 'Publicações e novidades', icon: Newspaper },
  { href: '/admin/dashboard/api', title: 'Credenciais API', description: 'Chaves de parceiros', icon: KeyRound },
  { href: '/studio/new', title: 'Novo cântico', description: 'Abrir no Studio', icon: PlusCircle },
  { href: LOGS_URL, title: 'Logs', description: 'Grafana (rede privada)', icon: ScrollText, external: true },
];

const headerButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50 disabled:opacity-60';
const number = (value: number) => value.toLocaleString('pt-PT');

function SyncLiturgyButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={headerButton}>
      {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CalendarDays className="h-4 w-4" aria-hidden="true" />}
      {pending ? 'A sincronizar…' : 'Sincronizar liturgia'}
    </button>
  );
}

function Stat({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4">
      <dt className="text-sm text-stone-500">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold text-stone-900">{number(value)}</dd>
      <dd className="mt-1 text-xs text-stone-500">{detail}</dd>
    </div>
  );
}

/** One series, so no legend: every column carries its own value. */
function MonthlyColumns({ data }: { data: DashboardStats['submissionsByMonth'] }) {
  const max = Math.max(1, ...data.map(item => item.count));
  return (
    <ol className="flex h-48 items-stretch gap-2 sm:gap-4">
      {data.map(item => (
        <li key={item.month} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <span className="flex w-full flex-1 flex-col items-center justify-end gap-1 border-b border-stone-200">
            <span className="text-xs tabular-nums text-stone-700">{number(item.count)}</span>
            <span aria-hidden="true" className="w-full max-w-10 rounded-t bg-rose-600" style={{ height: `${(item.count / max) * 80}%` }} />
          </span>
          <span className="text-xs text-stone-500">{item.month}</span>
        </li>
      ))}
    </ol>
  );
}

function RoleTable({ totals, recent }: { totals: DashboardStats['usersByRole']; recent: DashboardStats['newUsersByRole'] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-stone-500">
          <th scope="col" className="pb-2 font-medium">Papel</th>
          <th scope="col" className="pb-2 text-right font-medium">Total</th>
          <th scope="col" className="pb-2 text-right font-medium">Novos (30 dias)</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-stone-100">
        {totals.map(({ role, count }) => (
          <tr key={role}>
            <th scope="row" className="py-2.5 text-left font-normal text-stone-700">{ROLE_META[role]?.label ?? role}</th>
            <td className="py-2.5 text-right tabular-nums text-stone-900">{number(count)}</td>
            <td className="py-2.5 text-right tabular-nums text-stone-500">{number(recent.find(item => item.role === role)?.count ?? 0)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function AdminDashboard() {
  const { session, status } = useRequireAdmin();
  const isAdmin = session?.user.role === 'ADMIN';
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch('/api/admin/dashboard/stats');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setStats(await response.json());
    } catch (error) {
      console.error('Erro ao carregar estatísticas:', error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void fetchStats();
  }, [isAdmin, fetchStats]);

  if (status === 'loading' || !isAdmin) {
    return <p role="status" className="flex min-h-[60vh] items-center justify-center gap-2 text-sm text-stone-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> A carregar…</p>;
  }

  const pending = stats?.pendingSubmissions ?? 0;

  return (
    <div className="min-h-screen bg-white">
      <BannerDisplay page="ADMIN" />
      <PageHeader
        compact
        eyebrow="Administração"
        title="Painel"
        description={session?.user.name ? `Bem-vindo, ${session.user.name}.` : undefined}
        actions={
          <>
            <button type="button" onClick={() => void fetchStats()} disabled={loading} className={headerButton}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Atualizar
            </button>
            <form action={syncLiturgicalCalendarAction}><SyncLiturgyButton /></form>
          </>
        }
      />

      <div className="mx-auto max-w-screen-xl space-y-6 px-5 py-8">
        <Link
          href="/studio/review"
          prefetch={false}
          className={`flex items-center gap-4 rounded-xl border p-4 transition-colors ${pending ? 'border-amber-200 bg-amber-50 hover:bg-amber-100' : 'border-stone-200 bg-white hover:bg-stone-50'}`}
        >
          {pending
            ? <Inbox className="h-6 w-6 shrink-0 text-amber-700" aria-hidden="true" />
            : <CheckCircle2 className="h-6 w-6 shrink-0 text-stone-400" aria-hidden="true" />}
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-stone-900">
              {!stats ? 'Rever submissões' : pending === 0 ? 'Nada por rever' : pending === 1 ? '1 submissão à espera' : `${number(pending)} submissões à espera`}
            </span>
            <span className="block text-sm text-stone-600">Abrir a revisão no Studio</span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-stone-500" aria-hidden="true" />
        </Link>

        <nav aria-label="Gestão">
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
            {SECTIONS.map(({ href, title, description, icon: Icon, external }) => (
              <li key={href}>
                <Link
                  href={href}
                  prefetch={false}
                  {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
                  className="group flex h-full flex-col gap-2 rounded-xl border border-stone-200 bg-white p-4 transition-colors hover:bg-stone-50"
                >
                  <span className="flex items-center justify-between">
                    <Icon className="h-5 w-5 text-rose-700" aria-hidden="true" />
                    {external && <ExternalLink className="h-4 w-4 text-stone-400" aria-label="abre noutro separador" />}
                  </span>
                  <span className="text-sm font-semibold text-stone-900 group-hover:text-rose-700">{title}</span>
                  <span className="text-xs text-stone-500">{description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {failed ? (
          <ErrorState title="Não foi possível carregar os números" className="py-10" onRetry={() => void fetchStats()} />
        ) : !stats ? (
          <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-stone-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> A contar…</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Utilizadores" value={stats.totalUsers} detail={`${number(stats.recentUsers)} novos em 7 dias`} />
              <Stat label="Cânticos" value={stats.totalSongs} detail={`${number(stats.recentSongs)} novos em 7 dias`} />
              <Stat label="Playlists" value={stats.totalPlaylists} detail="no total" />
              <Stat label="Submissões" value={stats.totalSubmissions} detail="desde sempre" />
            </dl>
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title="Submissões nos últimos 6 meses" icon={BarChart3}>
                <MonthlyColumns data={stats.submissionsByMonth} />
              </Panel>
              <Panel title="Utilizadores por papel" icon={Users}>
                <RoleTable totals={stats.usersByRole} recent={stats.newUsersByRole} />
                <p className="mt-3 border-t border-stone-100 pt-3 text-xs text-stone-500">
                  Banidos: {number(stats.moderation.bannedUsers)} · Suspensos: {number(stats.moderation.suspendedUsers)}
                </p>
              </Panel>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
