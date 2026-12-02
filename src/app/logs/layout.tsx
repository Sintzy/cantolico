import { buildMetadata } from '@/lib/seo';
import { requirePageRole } from '@/lib/auth/page-guard';

export const metadata = buildMetadata({
  title: 'Sistema de Logs',
  description: 'Monitorização e análise de logs do Cantólico.',
  path: '/logs',
  index: false,
});

export default async function LogsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole('REVIEWER', '/logs');
  return (
    <div className="min-h-screen bg-white">
      <div className="py-6">
        {children}
      </div>
    </div>
  );
}
