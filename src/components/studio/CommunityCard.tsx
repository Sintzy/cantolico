import { PersonAvatar } from "@/components/Contributors";
import type { Community } from "@/lib/studio/contributors";
import { surface } from "./kit";

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

/** A thank-you: what you improved and who else has been helping. */
export function CommunityCard({ community: { people, mine } }: { community: Community }) {
  if (!people.length) return null;
  return (
    <section aria-labelledby="studio-community" className="space-y-3">
      <h2 id="studio-community" className="text-sm font-semibold uppercase tracking-widest text-stone-500">Quem tem ajudado</h2>
      <div className={`${surface} space-y-4 p-5`}>
        <p className="text-sm text-stone-600">
          {mine.contributions
            ? <>Obrigado! Já ajudaste com <strong className="text-stone-900">{count(mine.contributions, "versão", "versões")}</strong> em <strong className="text-stone-900">{count(mine.songs, "cântico", "cânticos")}</strong>.</>
            : "A tua primeira melhoria publicada aparece aqui."}
        </p>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {people.map(person => (
            <li key={person.id} className="flex min-w-0 items-center gap-3">
              <PersonAvatar name={person.name} image={person.image} className="h-9 w-9 text-xs" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-stone-900">{person.name}</span>
                <span className="block text-xs text-stone-500">{count(person.contributions, "versão", "versões")}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
