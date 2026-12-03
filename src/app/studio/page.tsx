import Link from "next/link";
import { BookOpen, ClipboardCheck, GitPullRequest, Plus } from "lucide-react";

import { SongFinder } from "@/components/studio/SongFinder";
import { SuggestionList } from "@/components/studio/SuggestionList";
import { StudioPage, surface } from "@/components/studio/kit";
import { getPageUser } from "@/lib/auth/page-guard";
import { hasRole } from "@/lib/auth/roles";
import { adminSupabase } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

/** `null` when the number cannot be read, for instance before a migration is applied. */
async function countPending(table: "SongSubmission" | "SongSuggestion", authorId?: number): Promise<number | null> {
  let query = adminSupabase.from(table).select("id", { count: "exact", head: true }).eq("status", "PENDING");
  if (authorId !== undefined) query = query.eq("authorId", authorId);
  const { count, error } = await query;
  return error ? null : count ?? 0;
}

function Tile({ href, icon: Icon, value, label }: { href: string; icon: typeof Plus; value: string; label: string }) {
  return (
    <Link href={href} prefetch={false} className={`${surface} group flex flex-col items-center gap-2 p-3 text-center transition-shadow hover:shadow-sm md:flex-row md:gap-4 md:p-4 md:text-left`}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-stone-50"><Icon className="h-5 w-5 text-rose-600" aria-hidden="true" /></span>
      <span className="min-w-0">
        <span className="block font-display text-2xl leading-tight text-stone-900 group-hover:text-rose-700">{value}</span>
        <span className="block text-xs text-stone-500 md:text-sm">{label}</span>
      </span>
    </Link>
  );
}

export default async function StudioHome() {
  const user = await getPageUser("/studio");
  // The layout explains a missing account; this page may still be rendered beside it.
  if (!user) return null;
  const isReviewer = hasRole(user.role, "REVIEWER");
  const [submissions, suggestions] = await Promise.all([
    isReviewer ? countPending("SongSubmission") : null,
    countPending("SongSuggestion", isReviewer ? undefined : user.supabaseUserId),
  ]);
  const shown = (count: number | null) => (count === null ? "—" : String(count));
  const firstName = user.name?.trim().split(/\s+/)[0];

  return (
    <StudioPage
      title={firstName ? `Olá, ${firstName}` : "Olá"}
      description={isReviewer ? "Cria, edita e revê cânticos. Cada alteração fica no histórico." : "Submete cânticos novos e sugere melhorias aos que já existem."}
    >
      <SongFinder isReviewer={isReviewer}>
        <div className="grid grid-cols-3 gap-2 md:gap-3">
          <Tile href="/studio/new" icon={Plus} value="Novo" label={isReviewer ? "Escrever e publicar" : "Enviar um cântico"} />
          <Tile href="/studio/suggestions" icon={GitPullRequest} value={shown(suggestions)} label={isReviewer ? "Sugestões por tratar" : "Sugestões à espera"} />
          {isReviewer
            ? <Tile href="/studio/review" icon={ClipboardCheck} value={shown(submissions)} label="Cânticos por rever" />
            : <Tile href="/musics" icon={BookOpen} value="Ler" label="Biblioteca de cânticos" />}
        </div>
      </SongFinder>

      <section aria-labelledby="studio-activity" className="space-y-3">
        <h2 id="studio-activity" className="text-sm font-semibold uppercase tracking-widest text-stone-500">{isReviewer ? "Sugestões pendentes" : "As tuas sugestões"}</h2>
        <SuggestionList
          query={isReviewer ? "?status=PENDING" : "?mine=1"}
          empty={isReviewer ? "Não há sugestões por tratar." : "Procura um cântico acima e propõe a primeira melhoria."}
        />
      </section>
    </StudioPage>
  );
}
