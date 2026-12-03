import Link from "next/link";
import { ArrowRight, ClipboardCheck, GitPullRequest, Library, Plus } from "lucide-react";

import { CommunityCard } from "@/components/studio/CommunityCard";
import { DraftCard } from "@/components/studio/DraftCard";
import { SuggestionList } from "@/components/studio/SuggestionList";
import { QualityMeter, SongIcon, StudioPage, surface } from "@/components/studio/kit";
import { Notice } from "@/components/studio/Notice";
import { getPageUser } from "@/lib/auth/page-guard";
import { hasRole } from "@/lib/auth/roles";
import { getCommunity } from "@/lib/studio/contributors";
import { NEED_LABELS, NEED_ORDER } from "@/lib/studio/health";
import { loadLibrary, type LibrarySong } from "@/lib/studio/library";
import { adminSupabase } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

/** `null` when the number cannot be read, for instance before a migration is applied. */
async function countPending(table: "SongSubmission" | "SongSuggestion", authorId?: number): Promise<number | null> {
  let query = adminSupabase.from(table).select("id", { count: "exact", head: true }).eq("status", "PENDING");
  if (authorId !== undefined) query = query.eq("authorId", authorId);
  const { count, error } = await query;
  return error ? null : count ?? 0;
}

const heading = "text-sm font-semibold uppercase tracking-widest text-stone-500";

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

/** A few songs worth improving, favouring problems that affect people singing. */
function pickForHelp(songs: LibrarySong[]) {
  const weight = (song: LibrarySong) => Math.min(...song.missing.map(id => NEED_ORDER.indexOf(id)));
  return songs.filter(song => song.missing.length).sort((a, b) => weight(a) - weight(b) || a.score - b.score).slice(0, 6);
}

export default async function StudioHome() {
  const user = await getPageUser("/studio");
  // The layout explains a missing account; this page may still be rendered beside it.
  if (!user) return null;
  const isReviewer = hasRole(user.role, "REVIEWER");
  const [submissions, suggestions, library, community] = await Promise.all([
    isReviewer ? countPending("SongSubmission") : null,
    countPending("SongSuggestion", isReviewer ? undefined : user.supabaseUserId),
    loadLibrary(adminSupabase).catch(error => {
      console.error("[STUDIO_HOME] Library failed", { message: error?.message });
      return null;
    }),
    getCommunity(adminSupabase, user.supabaseUserId).catch(error => {
      console.error("[STUDIO_HOME] Community failed", { message: error?.message });
      return null;
    }),
  ]);
  const shown = (count: number | null) => (count === null ? "—" : String(count));
  const firstName = user.name?.trim().split(/\s+/)[0];
  const help = library ? pickForHelp(library) : [];
  const complete = library?.filter(song => song.score === 100).length ?? 0;

  return (
    <StudioPage
      title={firstName ? `Olá, ${firstName}` : "Olá"}
      description={isReviewer ? "A tua mesa de trabalho: o que está à espera e onde podes ajudar." : "Partilha cânticos novos e ajuda a completar os que já existem."}
    >
      <div className="grid grid-cols-3 gap-2 md:gap-3">
        <Tile href="/studio/new" icon={Plus} value="Novo" label={isReviewer ? "Escrever e publicar" : "Enviar um cântico"} />
        {isReviewer ? (
          <>
            <Tile href="/studio/review" icon={ClipboardCheck} value={shown(submissions)} label="Cânticos por rever" />
            <Tile href="/studio/review?tab=sugestoes" icon={GitPullRequest} value={shown(suggestions)} label="Sugestões por tratar" />
          </>
        ) : (
          <>
            <Tile href="/studio/mine?tab=sugestoes" icon={GitPullRequest} value={shown(suggestions)} label="Sugestões à espera" />
            <Tile href="/studio/library" icon={Library} value={library ? `${complete}/${library.length}` : "—"} label="Cânticos completos" />
          </>
        )}
      </div>

      <DraftCard />

      <section aria-labelledby="studio-help" className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="studio-help" className={heading}>Onde podes ajudar</h2>
          <Link href="/studio/library?falta=format" prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-stone-600 hover:text-stone-900">
            Biblioteca <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        {!library ? (
          <Notice tone="warning">Não foi possível ver o estado dos cânticos agora.</Notice>
        ) : help.length === 0 ? (
          <Notice>Todos os cânticos estão completos. Obrigado!</Notice>
        ) : (
          <ul className="grid gap-3 xl:grid-cols-2">
            {help.map(song => (
              <li key={song.id}>
                <Link href={`/studio/songs/${song.id}`} prefetch={false} className={`${surface} group flex items-center gap-4 p-4 transition-shadow hover:shadow-sm`}>
                  <SongIcon />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-stone-900 group-hover:text-rose-700">{song.title}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <QualityMeter score={song.score} />
                      <span className="text-xs text-stone-600">{NEED_LABELS[song.missing.toSorted((a, b) => NEED_ORDER.indexOf(a) - NEED_ORDER.indexOf(b))[0]]}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="studio-waiting" className="space-y-3">
        <h2 id="studio-waiting" className={heading}>{isReviewer ? "Sugestões à tua espera" : "As tuas sugestões"}</h2>
        <SuggestionList
          query={isReviewer ? "?status=PENDING" : "?mine=1"}
          empty={isReviewer ? "Não há sugestões por tratar." : "Escolhe um cântico acima e propõe a primeira melhoria."}
        />
      </section>

      {community && <CommunityCard community={community} />}
    </StudioPage>
  );
}
