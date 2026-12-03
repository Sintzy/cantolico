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

/** Everyone who helped: picture and name. */
export function ContributorList({ people, className = "space-y-2.5" }: { people: ContributorView[]; className?: string }) {
  return (
    <ul className={className}>
      {people.map(person => (
        <li key={person.id} className="flex items-center gap-3">
          <PersonAvatar name={person.name} image={person.image} className="h-8 w-8 text-xs" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-stone-900">{person.name}</span>
        </li>
      ))}
    </ul>
  );
}
