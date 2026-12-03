import { SongSheet } from "@/components/music/SongSheet";
import { alignStanzas } from "@/lib/studio/diff";

const side = "min-w-0 rounded-lg p-3";

/** Two versions of the lyrics as readers would see them, with changed stanzas marked. */
export function SongCompare({ before, after }: { before: string; after: string }) {
  const pairs = alignStanzas(before, after);
  return (
    <div className="p-2 sm:p-3">
      <div className="hidden grid-cols-2 gap-3 px-3 pb-1 text-xs font-medium uppercase tracking-wide text-stone-500 md:grid" aria-hidden="true">
        <span>Antes</span><span>Depois</span>
      </div>
      <ol className="space-y-2">
        {pairs.map((pair, index) => (
          <li key={index} className="grid gap-2 md:grid-cols-2 md:gap-3">
            {([["Antes", pair.before, "bg-rose-500/10"], ["Depois", pair.after, "bg-emerald-500/10"]] as const).map(([label, text, tint]) => (
              // On small screens an unchanged stanza is shown once.
              <div key={label} className={`${side} ${pair.changed ? tint : ""} ${!pair.changed && label === "Antes" ? "hidden md:block" : ""}`}>
                <span className={pair.changed ? "mb-1 block text-xs font-medium uppercase tracking-wide text-stone-500 md:sr-only" : "sr-only"}>{label}{pair.changed ? " (alterado)" : ""}</span>
                {text === null
                  ? <p className="text-sm italic text-stone-500">{label === "Antes" ? "Não existia." : "Removido."}</p>
                  : <SongSheet source={text} className="text-sm" />}
              </div>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}
