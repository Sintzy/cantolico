"use client";

import { useState } from "react";

export interface ContributorView {
  id: number;
  name: string;
  image: string | null;
  contributions: number;
  /** Published the song first. */
  creator: boolean;
}

/** A person's picture, or their initials when there is none or it fails to load. */
export function PersonAvatar({ name, image, className = "h-7 w-7 text-[0.65rem]" }: { name: string | null; image?: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  const initials = (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join("") || "?";
  return image && !failed ? (
    // Pictures come from several sign-in providers, so the image optimiser is not used.
    <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`shrink-0 rounded-full bg-stone-100 object-cover ${className}`} />
  ) : (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full border border-stone-200 bg-stone-50 font-semibold text-stone-700 ${className}`}>{initials}</span>
  );
}

const plural = (count: number) => `${count} ${count === 1 ? "versão" : "versões"}`;

/** Small overlapping pictures, like a list of code contributors. */
export function ContributorStack({ people, max = 6 }: { people: ContributorView[]; max?: number }) {
  if (!people.length) return null;
  const shown = people.slice(0, max);
  const names = people.map(person => person.name);
  const summary = names.length <= 2 ? names.join(" e ") : `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}`;
  return (
    <div className="flex items-center gap-2.5">
      <ul className="flex -space-x-2" aria-label="Contribuidores">
        {shown.map(person => (
          <li key={person.id} title={`${person.name} · ${plural(person.contributions)}`} className="rounded-full ring-2 ring-card">
            <PersonAvatar name={person.name} image={person.image} />
            <span className="sr-only">{person.name}</span>
          </li>
        ))}
        {people.length > max && (
          <li className="flex h-7 w-7 items-center justify-center rounded-full bg-stone-100 text-[0.65rem] font-semibold text-stone-600 ring-2 ring-card">+{people.length - max}</li>
        )}
      </ul>
      <span className="text-sm text-stone-500">{summary}</span>
    </div>
  );
}

/** The full list, with how many versions each person wrote. */
export function ContributorList({ people, className = "space-y-2.5" }: { people: ContributorView[]; className?: string }) {
  return (
    <ul className={className}>
      {people.map(person => (
        <li key={person.id} className="flex items-center gap-3">
          <PersonAvatar name={person.name} image={person.image} className="h-8 w-8 text-xs" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-stone-900">{person.name}</span>
            <span className="block text-xs text-stone-500">{person.creator ? "Publicou · " : ""}{plural(person.contributions)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
