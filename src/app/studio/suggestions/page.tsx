"use client";

import { useState } from "react";

import { StudioPage, Tabs } from "@/components/studio/kit";
import { SuggestionList } from "@/components/studio/SuggestionList";
import { useSession } from "@/hooks/useClerkSession";
import { hasRole, parseRole } from "@/lib/auth/roles";

const TABS = [
  { query: "?status=PENDING", label: "Pendentes", empty: "Não há sugestões por tratar.", staff: true },
  { query: "?status=ACCEPTED", label: "Aceites", empty: "Ainda não foi aceite nenhuma sugestão.", staff: true },
  { query: "?status=REJECTED", label: "Rejeitadas", empty: "Não há sugestões rejeitadas.", staff: true },
  { query: "?mine=1", label: "As minhas", empty: "Ainda não sugeriste alterações.", staff: false },
];

export default function SuggestionsPage() {
  const { data: session } = useSession();
  const role = parseRole(session?.user?.role);
  const tabs = TABS.filter(tab => !tab.staff || (role && hasRole(role, "REVIEWER")));
  const [selected, setSelected] = useState<string | null>(null);
  const current = tabs.find(tab => tab.query === selected) ?? tabs[0];

  return (
    <StudioPage title="Sugestões" description="Melhorias propostas aos cânticos publicados.">
      {tabs.length > 1 && (
        <Tabs label="Filtrar sugestões" value={current.query} onChange={setSelected} options={tabs.map(tab => ({ value: tab.query, label: tab.label }))} />
      )}
      <SuggestionList key={current.query} query={current.query} empty={current.empty} />
    </StudioPage>
  );
}
