import Link from "next/link";

import { Notice } from "./Notice";
import { StudioPage } from "./kit";

const action = "inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium transition-colors";

/** Shown to someone who is signed in but whose account the site cannot find. */
export function MissingAccount() {
  return (
    <StudioPage title="Não encontrámos a tua conta" description="A sessão está iniciada, mas não há uma conta do Cantólico ligada a ela.">
      <Notice tone="warning">
        Se acabaste de criar a conta, espera um momento e tenta novamente. Se o problema continuar, sai e entra com o email da conta que já tinhas.
      </Notice>
      <div className="flex flex-wrap gap-2">
        {/* A full load, so the account is looked up again. */}
        <a href="/studio" className={`${action} bg-stone-900 text-white hover:bg-rose-700`}>Tentar novamente</a>
        <Link href="/" className={`${action} border border-stone-200 text-stone-700 hover:bg-stone-50`}>Voltar ao início</Link>
      </div>
    </StudioPage>
  );
}
