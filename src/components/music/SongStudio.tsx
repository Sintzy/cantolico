"use client";

import Link from "next/link";
import { ArrowLeft, CheckCircle2, CircleAlert, Loader2 } from "lucide-react";

interface SongStudioProps {
  eyebrow: string;
  back: { href: string; label: string };
  title: string;
  author: string;
  onTitleChange: (title: string) => void;
  onAuthorChange: (author: string) => void;
  /** Status badges shown beside the eyebrow. */
  badges?: React.ReactNode;
  sidebar: React.ReactNode;
  children: React.ReactNode;
  missing: string[];
  /** Shown in the bottom bar, e.g. "Rascunho guardado". */
  note?: React.ReactNode;
  actions: React.ReactNode;
}

/** Page frame shared by every screen that writes a song, matching the song page. */
export function SongStudio(props: SongStudioProps) {
  return (
    <div data-studio-editor className="min-h-screen w-full bg-white">
      <header className="border-b border-stone-100 pt-8 pb-8">
        <div className="mx-auto max-w-[100rem] px-4 sm:px-6 md:px-8">
          <Link href={props.back.href} className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-stone-500 transition-colors hover:text-stone-900">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {props.back.label}
          </Link>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="text-sm text-rose-700" aria-hidden="true">✝</span>
            <span className="h-px w-6 bg-stone-300" />
            <span className="text-xs font-medium uppercase tracking-[0.18em] text-stone-500">{props.eyebrow}</span>
            {props.badges}
          </div>
          <h1 className="sr-only">{props.eyebrow}: {props.title || "sem título"}</h1>
          <input
            value={props.title}
            onChange={event => props.onTitleChange(event.target.value)}
            aria-label="Título do cântico"
            placeholder="Título do cântico"
            maxLength={200}
            className="w-full border-b border-transparent bg-transparent font-display text-3xl leading-tight text-stone-900 outline-none transition-colors placeholder:text-stone-300 hover:border-stone-200 focus:border-rose-700 sm:text-4xl md:text-5xl"
          />
          <input
            value={props.author}
            id="song-author"
            onChange={event => props.onAuthorChange(event.target.value)}
            aria-label="Autor (opcional)"
            placeholder="Autor (opcional)"
            maxLength={200}
            className="mt-2 w-full max-w-md border-b border-transparent bg-transparent py-1 text-sm text-stone-600 outline-none placeholder:text-stone-400 hover:border-stone-200 focus:border-rose-700"
          />
        </div>
      </header>

      <div className="mx-auto flex max-w-[100rem] flex-col gap-6 px-3 py-6 sm:px-6 md:px-8 lg:flex-row">
        <div className="order-1 min-w-0 flex-1 space-y-6 lg:order-2">{props.children}</div>
        <aside className="order-2 space-y-5 lg:order-1 lg:w-80 lg:shrink-0">{props.sidebar}</aside>
      </div>

      <div className="sticky bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur safe-area-pb">
        <div className="mx-auto flex max-w-[100rem] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 md:px-8">
          <p role="status" className="flex items-center gap-2 text-sm text-stone-600">
            {props.missing.length ? (
              <><CircleAlert className="h-4 w-4 text-amber-600" aria-hidden="true" /> Falta: {props.missing.join(", ")}</>
            ) : (
              <><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" /> Pronto</>
            )}
            {props.note && <span className="hidden text-stone-400 sm:inline">· {props.note}</span>}
          </p>
          <div className="flex flex-wrap items-center gap-2">{props.actions}</div>
        </div>
      </div>
    </div>
  );
}

const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const variants = {
  primary: "bg-stone-900 text-white hover:bg-rose-700",
  secondary: "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50",
  danger: "border border-rose-200 bg-white text-rose-700 hover:bg-rose-50",
};

export function StudioButton({ variant = "primary", busy, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; busy?: boolean }) {
  return (
    <button type="button" {...props} disabled={props.disabled || busy} className={`${button} ${variants[variant]} ${props.className ?? ""}`}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function StudioLoading({ label }: { label: string }) {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center gap-3 bg-white text-stone-600">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> {label}
    </div>
  );
}
