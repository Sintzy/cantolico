import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CalendarDays, CheckCircle2, ChevronLeft, Database, RefreshCw, TriangleAlert, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getClerkSession } from '@/lib/api-middleware';
import { SNL_CALENDAR_URL } from '@/lib/liturgical-suggestions';
import { importLiturgicalAgendaAction, syncLiturgicalCalendarAction } from './actions';

type SearchParams = Promise<{
  success?: string;
  error?: string;
  warning?: string;
  calendarDays?: string;
  generatedDays?: string;
  generatedSuggestions?: string;
}>;

export const dynamic = 'force-dynamic';

export default async function LiturgicalCalendarAdminPage({ searchParams }: { searchParams: SearchParams }) {
  const [session, params] = await Promise.all([getClerkSession(), searchParams]);
  if (!session || session.user.role !== 'ADMIN') redirect('/sign-in');

  const didSync = params.success === '1';

  return (
    <div className="container mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium text-muted-foreground"><CalendarDays className="h-4 w-4" />Liturgia</p>
          <h1 className="text-2xl font-bold sm:text-3xl">Calendário litúrgico</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">Atualiza o calendário do SNL e prepara sugestões rotativas de cânticos na base de dados.</p>
        </div>
        <Button asChild variant="outline"><Link href="/admin/dashboard"><ChevronLeft className="mr-2 h-4 w-4" />Dashboard</Link></Button>
      </div>

      {didSync && (
        <div role="status" className="flex gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Calendário sincronizado.</p>
            <p className="mt-1 text-sm">{params.calendarDays || '0'} celebrações guardadas · {params.generatedDays || '0'} dias preparados · {params.generatedSuggestions || '0'} sugestões gravadas.</p>
          </div>
        </div>
      )}

      {didSync && params.warning && (
        <div role="status" className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm">O calendário do SNL não foi importado ({params.warning}). As sugestões foram preparadas com o calendário já guardado.</p>
        </div>
      )}

      {params.error && (
        <div role="alert" className="flex gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-destructive">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm font-medium">{params.error}</p>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Database className="h-5 w-5" />Sincronizar e preparar sugestões</CardTitle>
          <CardDescription>Usa o calendário oficial do Secretariado Nacional de Liturgia. De hoje em diante, as sugestões são recalculadas quando a celebração ou a biblioteca de cânticos mudam.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-3">
            <p><strong className="block text-foreground">Calendário completo</strong>Guarda todas as celebrações recebidas.</p>
            <p><strong className="block text-foreground">Planeamento anual</strong>Prepara 120 dias anteriores e 400 futuros.</p>
            <p><strong className="block text-foreground">Pelas leituras do dia</strong>Escolhe os cânticos pelo texto das leituras e pelo tempo litúrgico, sem repetir sem necessidade.</p>
          </div>
          <form action={syncLiturgicalCalendarAction}>
            <Button type="submit"><RefreshCw className="mr-2 h-4 w-4" />Sincronizar calendário e sugestões</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" />Importar o ficheiro do SNL</CardTitle>
          <CardDescription>Quando a importação automática falha, descarrega o <a href={SNL_CALENDAR_URL} className="underline">agenda.ics</a> no teu browser e envia-o aqui. As sugestões são preparadas a seguir.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={importLiturgicalAgendaAction} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input type="file" name="agenda" accept=".ics,text/calendar" required aria-label="Ficheiro agenda.ics" className="sm:max-w-sm" />
            <Button type="submit" variant="outline"><Upload className="mr-2 h-4 w-4" />Importar ficheiro</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
