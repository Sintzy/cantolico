"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Church, Crown, Globe, Heart, ListMusic, Music, PenLine, Plus, Settings, ShieldCheck, Sparkles, Star, type LucideIcon } from "lucide-react";

interface Item { href: string; label: string; icon: LucideIcon }

const item = "group flex min-h-12 items-center gap-2.5 rounded-lg border border-stone-200 px-3 text-sm font-medium leading-tight text-stone-700 hover:bg-stone-50 aria-[current=page]:bg-rose-50 aria-[current=page]:text-rose-700";
const solid = "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors";

/** The phone menu's links, grouped by what the person came to do. */
export function MobileMenu({ signedIn, admin, onNavigate }: { signedIn: boolean; admin: boolean; onNavigate: () => void }) {
  const pathname = usePathname();

  const groups: Array<{ title: string; items: Item[] }> = [
    {
      title: "Explorar",
      items: [
        { href: "/musics", label: "Cânticos", icon: Music },
        { href: "/sugestoes", label: "Sugestões", icon: Sparkles },
        { href: "/missas/explore", label: "Missas públicas", icon: Globe },
        { href: "/playlists/explore", label: "Playlists públicas", icon: ListMusic },
      ],
    },
    ...(signedIn ? [{
      title: "O que é meu",
      items: [
        { href: "/missas", label: "Missas", icon: Church },
        { href: "/playlists", label: "Playlists", icon: Heart },
        { href: "/starred-songs", label: "Favoritos", icon: Star },
        { href: "/studio", label: "Studio", icon: PenLine },
      ],
    }] : []),
    {
      title: "Conta",
      items: [
        ...(signedIn ? [{ href: "/account", label: "Minha conta", icon: Settings }] : []),
        { href: "/pricing", label: "Planos", icon: Crown },
        ...(admin ? [{ href: "/admin/dashboard", label: "Admin", icon: ShieldCheck }] : []),
      ],
    },
  ];

  const link = (href: string) => ({ href, prefetch: false, onClick: onNavigate, "aria-current": pathname === href ? "page" as const : undefined });

  return (
    <div className="space-y-5">
      {signedIn && (
        <div className="flex gap-2">
          <Link {...link("/missas/create")} className={`${solid} bg-stone-900 text-white hover:bg-rose-700`}><Plus className="h-4 w-4" aria-hidden="true" /> Nova missa</Link>
          <Link {...link("/studio/new")} className={`${solid} border border-stone-200 text-stone-700 hover:bg-stone-50`}><Plus className="h-4 w-4" aria-hidden="true" /> Novo cântico</Link>
        </div>
      )}
      {groups.map(group => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-stone-500">{group.title}</h2>
          <ul className="grid grid-cols-2 gap-2">
            {group.items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link {...link(href)} className={item}>
                  <Icon className="h-4 w-4 shrink-0 text-stone-400 group-aria-[current=page]:text-rose-700" aria-hidden="true" /> {label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!signedIn && (
        <div className="flex gap-2">
          <Link {...link("/sign-in")} className={`${solid} border border-stone-200 text-stone-700 hover:bg-stone-50`}>Entrar</Link>
          <Link {...link("/sign-up")} className={`${solid} bg-stone-900 text-white hover:bg-rose-700`}>Criar conta</Link>
        </div>
      )}
    </div>
  );
}
