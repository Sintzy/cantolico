import { Music } from "lucide-react";

import { PageHeader, type PageHeaderProps } from "@/components/PageHeader";

/** Shared building blocks of the Studio screens, in the same style as the public pages. */

export const surface = "rounded-xl border border-stone-200 bg-white";

export function StudioPage({ children, ...header }: Omit<PageHeaderProps, "eyebrow" | "compact"> & { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <PageHeader compact eyebrow="Cantólico Studio" {...header} />
      <div className="mx-auto max-w-screen-xl space-y-6 px-5 py-8">{children}</div>
    </div>
  );
}

/** The song tile of the library list. */
export function SongIcon() {
  return (
    <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-stone-50">
      <Music className="h-6 w-6 text-rose-600" />
    </span>
  );
}

export function Initials({ name }: { name: string | null }) {
  const letters = (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join("");
  return (
    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-stone-200 bg-stone-50 text-xs font-semibold text-stone-700">
      {letters}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children?: React.ReactNode }) {
  return (
    <div className={`${surface} px-6 py-12 text-center`}>
      <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-stone-100"><Icon className="h-6 w-6 text-stone-400" /></span>
      <p className="mb-1 text-lg font-medium text-stone-900">{title}</p>
      {children && <div className="mx-auto max-w-sm text-sm text-stone-500">{children}</div>}
    </div>
  );
}

/** Filter chips. */
export function Tabs<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string; count?: number }>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-stone-200 px-4 text-sm font-medium text-stone-600 transition-colors aria-pressed:bg-stone-900 aria-pressed:text-white dark:aria-pressed:bg-stone-700">
          {option.label}
          {option.count !== undefined && <span className="text-xs tabular-nums opacity-70">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** How complete a song is, as a short bar. */
export function QualityMeter({ score }: { score: number }) {
  return (
    <span className="inline-flex items-center gap-2" title={`${score}% completo`}>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-stone-200" aria-hidden="true">
        <span className={`block h-full rounded-full ${score === 100 ? "bg-emerald-500" : "bg-rose-500"}`} style={{ width: `${score}%` }} />
      </span>
      <span className="text-xs tabular-nums text-stone-500"><span className="sr-only">Completo a </span>{score}%</span>
    </span>
  );
}
