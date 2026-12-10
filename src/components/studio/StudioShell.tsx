"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ClipboardCheck, FolderHeart, LayoutGrid, Library, Plus, Search } from "lucide-react";
import { openCommandMenu, useCommandKeyLabel } from "@/components/CommandMenu";

/** While a song editor is on screen the sidebar narrows to icons, leaving room to write. */
const LABEL = "lg:group-has-[[data-studio-editor]]/studio:sr-only";
const ICON_ONLY = "lg:group-has-[[data-studio-editor]]/studio:justify-center lg:group-has-[[data-studio-editor]]/studio:px-0";

/** The Studio's own navigation, below the site bar: a sidebar, or a row on small screens. */
export function StudioShell({ isReviewer, children }: { isReviewer: boolean; children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const keyLabel = useCommandKeyLabel();
  const suggestion = pathname.startsWith("/studio/suggestions");
  const links = [
    { href: "/studio/new", label: "Novo cântico", short: "Novo", icon: Plus, active: pathname === "/studio/new" },
    { href: "/studio", label: "Mesa", icon: LayoutGrid, active: pathname === "/studio" },
    { href: "/studio/library", label: "Biblioteca", icon: Library, active: pathname.startsWith("/studio/library") || pathname.startsWith("/studio/songs") },
    { href: "/studio/activity", label: "Atividade", icon: Activity, active: pathname.startsWith("/studio/activity") },
    { href: "/studio/mine", label: "Os meus", icon: FolderHeart, active: pathname.startsWith("/studio/mine") || (suggestion && !isReviewer) },
    ...(isReviewer ? [{ href: "/studio/review", label: "Revisão", icon: ClipboardCheck, active: pathname.startsWith("/studio/review") || suggestion }] : []),
  ];

  return (
    <div className="group/studio flex w-full flex-col bg-white lg:flex-row">
      <aside className="shrink-0 border-b border-stone-100 lg:w-60 lg:border-b-0 lg:border-r lg:group-has-[[data-studio-editor]]/studio:w-16">
        <nav aria-label="Cantólico Studio" className="flex gap-1 px-3 py-2 lg:sticky lg:top-16 lg:flex-col lg:py-6">
          <p className={`mb-3 hidden items-center gap-2 px-3 text-xs font-medium uppercase tracking-widest text-stone-500 lg:flex ${ICON_ONLY}`}>
            <span className="text-rose-700" aria-hidden="true">✝</span>
            <span className={LABEL}>Studio</span>
          </p>
          <button type="button" onClick={openCommandMenu} aria-label={`Procurar ou executar (${keyLabel})`} title={`Procurar ou executar (${keyLabel})`} className="flex min-h-11 items-center justify-center gap-2.5 rounded-lg border border-stone-200 px-3 text-sm text-stone-500 hover:bg-stone-50 hover:text-stone-900 max-lg:hidden lg:mb-2 lg:justify-start lg:group-has-[[data-studio-editor]]/studio:justify-center lg:group-has-[[data-studio-editor]]/studio:px-0">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={LABEL}>Procurar</span>
            <kbd className="ml-auto rounded border border-stone-200 px-1.5 text-[11px] lg:group-has-[[data-studio-editor]]/studio:hidden">{keyLabel}</kbd>
          </button>
          {links.map(link => (
            <Link
              key={link.href}
              href={link.href}
              prefetch={false}
              title={link.label}
              aria-current={link.active ? "page" : undefined}
              className={`flex min-h-12 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-xs font-medium lg:min-h-11 lg:flex-none lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:text-sm text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 aria-[current=page]:bg-stone-100 aria-[current=page]:text-stone-900 ${ICON_ONLY}`}
            >
              <link.icon className="h-4 w-4 shrink-0" aria-hidden="true" /> <span className={LABEL}>
                {"short" in link ? <><span className="lg:hidden">{link.short}</span><span className="max-lg:hidden">{link.label}</span></> : link.label}
              </span>
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
