'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LoaderCircle, WandSparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

type Plan = { isPremium: boolean; limits: { masses: number }; usage: { masses: number } };
/** `undefined` while loading, `null` without a session, `false` when it could not be read. */
type PlanState = Plan | null | false | undefined;

const primary = 'inline-flex h-10 items-center justify-center gap-2 rounded-md bg-stone-900 px-4 text-sm font-medium text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700';

export function GenerateMassButton({ date, songs }: { date: string; songs: number }) {
  const router = useRouter();
  const [plan, setPlan] = useState<PlanState>(undefined);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadPlan(open: boolean) {
    if (!open) return;
    setPlan(undefined);
    setError(null);
    try {
      const response = await fetch('/api/user/plan', { cache: 'no-store' });
      setPlan(response.status === 401 ? null : response.ok ? await response.json() : false);
    } catch {
      setPlan(false);
    }
  }

  async function generate() {
    setGenerating(true);
    setError(null);
    try {
      const response = await fetch('/api/masses/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Não foi possível gerar a missa.');
      router.push(`/missas/${payload.id}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível gerar a missa.');
      setGenerating(false);
    }
  }

  const limitReached = Boolean(plan && !plan.isPremium && plan.usage.masses >= plan.limits.masses);

  return (
    <Dialog onOpenChange={loadPlan}>
      <DialogTrigger asChild>
        <button type="button" disabled={!songs} className={primary}><WandSparkles className="h-4 w-4" />Gerar missa</button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] border-stone-200 bg-white sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-stone-900">Gerar missa</DialogTitle>
          <DialogDescription className="leading-relaxed text-stone-500">Cria uma missa privada com o cântico principal de cada momento. Depois podes trocar, juntar ou retirar cânticos.</DialogDescription>
        </DialogHeader>

        {plan === undefined && <p className="flex items-center gap-2 text-sm text-stone-500"><LoaderCircle className="h-4 w-4 animate-spin text-rose-700" />A verificar a tua conta…</p>}

        {plan === null && (
          <>
            <p className="text-sm text-stone-700">Inicia sessão para guardar a missa na tua conta.</p>
            <Link href={`/sign-in?redirect_url=${encodeURIComponent(`/sugestoes?data=${date}`)}`} className={primary}>Iniciar sessão</Link>
          </>
        )}

        {limitReached && plan && (
          <>
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">Já tens {plan.usage.masses} missas e o plano gratuito permite {plan.limits.masses}. Apaga uma missa ou passa a Premium.</p>
            <div className="flex flex-wrap justify-end gap-3">
              <Link href="/missas" className="inline-flex h-10 items-center rounded-md border border-stone-200 px-4 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50">As minhas missas</Link>
              <Link href="/pricing" className={primary}>Ver planos</Link>
            </div>
          </>
        )}

        {/* When the plan cannot be read, the server still applies the limit. */}
        {(plan || plan === false) && !limitReached && (
          <>
            {plan && !plan.isPremium && <p className="text-sm text-stone-700">Plano gratuito: esta será a missa {plan.usage.masses + 1} de {plan.limits.masses}.</p>}
            <button type="button" onClick={generate} disabled={generating} className={primary}>
              {generating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <WandSparkles className="h-4 w-4" />}
              {generating ? 'A gerar…' : 'Gerar missa'}
            </button>
          </>
        )}

        {error && <p role="alert" className="text-sm text-amber-900">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
