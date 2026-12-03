"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/hooks/useClerkSession";
import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import Image from "next/image";
import * as Icons from "@/lib/site-images";
import { MobileMenu } from "./MobileMenu";
import { ThemeToggle } from "./ThemeToggle";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSongSearch } from "@/hooks/useSongSearch";
import { useRouter } from "next/navigation";
import { SongMatch } from "./SongMatch";
import { CommandMenu, openCommandMenu, useCommandKeyLabel } from "./CommandMenu";
import {
  ChevronDown,
  Church,
  Crown,
  PenLine,
  Globe,
  Heart,
  ListMusic,
  Menu,
  Music,
  Sparkles,
  Plus,
  Search,
  Settings,
  X,
} from "lucide-react";

export default function Navbar() {
  const { data: session } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const router = useRouter();
  const keyLabel = useCommandKeyLabel();
  const [searchQuery, setSearchQuery] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const search = useSongSearch(searchQuery, { limit: 8, delayMs: 250 });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setIsPremium(false);
      return;
    }

    let mounted = true;

    fetch('/api/user/plan')
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (mounted) setIsPremium(Boolean(data?.isPremium));
      })
      .catch(() => {
        if (mounted) setIsPremium(false);
      });

    return () => {
      mounted = false;
    };
  }, [session?.user?.id]);

  const role = session?.user?.role;
  const showAdmin = role === "ADMIN";
  const close = () => { setMobileOpen(false); setSearchQuery(""); };

  const linkCls = "flex items-center gap-2 px-3 lg:max-xl:gap-1.5 lg:max-xl:px-2 py-2 text-sm font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors";
  const menuCls = "w-52 overflow-hidden rounded-xl border border-stone-200 bg-white p-0 shadow-lg shadow-stone-200/50";
  const menuItemCls = "flex cursor-pointer items-center gap-2.5 rounded-none px-4 py-3 text-sm text-stone-700 focus:bg-stone-50";

  const allResults = `/musics?q=${encodeURIComponent(searchQuery.trim())}`;
  const onSearchKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || !searchQuery.trim()) return;
    router.push(allResults);
    close();
  };

  const searchPanel = (visible: number) => (
    <div aria-live="polite">
      {search.status === "loading" ? (
        <p className="px-4 py-3 text-sm text-stone-500">A procurar...</p>
      ) : search.status === "error" ? (
        <p className="flex items-center justify-between gap-2 px-4 py-2 text-sm text-stone-700">
          A pesquisa falhou.
          <button type="button" onClick={search.retry} className="min-h-9 font-medium underline">Tentar novamente</button>
        </p>
      ) : search.results.length ? (
        <>
          {search.results.slice(0, visible).map(r => (
            <Link key={r.id} href={`/musics/${r.slug || r.id}`} onClick={close} className="block border-b border-stone-100 px-4 py-2.5 hover:bg-stone-50">
              <SongMatch song={r} />
            </Link>
          ))}
          <Link href={allResults} onClick={close} className="block px-4 py-2.5 text-center text-xs font-medium text-stone-600 hover:bg-stone-50">Ver todos os resultados</Link>
        </>
      ) : (
        <p className="px-4 py-3 text-sm text-stone-500">Nenhum resultado encontrado.</p>
      )}
    </div>
  );

  return (
    <header className={`fixed top-0 inset-x-0 z-50 transition-shadow duration-200 bg-white ${scrolled ? "border-b border-stone-200 shadow-sm" : "border-b border-stone-100"}`}>
      <div className="mx-auto flex h-16 max-w-screen-xl items-center gap-4 px-5">

        {/* Logo */}
        <Link href="/" onClick={close} aria-label="Cantólico — página inicial" className="flex items-center gap-2 shrink-0 mr-2">
          <Image src={Icons.SITE_IMAGES.logo} alt="Cantólico" width={26} height={26} className="dark:invert" />
          <span className="text-base font-semibold text-stone-900 tracking-tight">
            Can<span className="text-rose-700">♱</span>ólico!
          </span>
          <span className="hidden sm:inline lg:max-xl:hidden text-[10px] font-semibold tracking-wide text-stone-500 bg-stone-100 rounded px-1 py-0.5 leading-none select-none">v2.2</span>
        </Link>

        {/* Desktop nav */}
        <nav aria-label="Principal" className="hidden lg:flex items-center gap-0.5 flex-1">
          <Link href="/musics" prefetch={false} onClick={close} className={linkCls}>
            <Music className="h-3.5 w-3.5" />
            Cânticos
          </Link>

          <Link href="/sugestoes" prefetch={false} onClick={close} className={linkCls}>
            <Sparkles className="h-3.5 w-3.5" />
            Sugestões
          </Link>

          <div className="flex items-center">
            <Link href="/missas" prefetch={false} onClick={close} className={`${linkCls} pr-1`}>
              <Church className="h-3.5 w-3.5" aria-hidden="true" />
              Missas
            </Link>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger
                aria-label="Abrir opções de Missas"
                className="group -ml-1 inline-flex h-8 w-6 items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-700"
              >
                <ChevronDown className="h-3 w-3 transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6} className={menuCls}>
                <DropdownMenuItem asChild className={menuItemCls}>
                  <Link href="/missas" prefetch={false} onClick={close}>
                    <Church className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                    As minhas Missas
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className={`${menuItemCls} border-t border-stone-100`}>
                  <Link href="/missas/explore" prefetch={false} onClick={close}>
                    <Globe className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                    Explorar Missas
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className={`${menuItemCls} border-t border-stone-100`}>
                  <Link href={session?.user ? "/missas/create" : "/sign-in"} prefetch={false} onClick={close}>
                    <Plus className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                    Nova Missa
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className={`${linkCls} group`}>
              <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
              Playlists
              <ChevronDown className="h-3 w-3 transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" sideOffset={6} className={menuCls}>
              <DropdownMenuItem asChild className={menuItemCls}>
                <Link href="/playlists/explore" prefetch={false} onClick={close}>
                  <Globe className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                  Playlists públicas
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className={`${menuItemCls} border-t border-stone-100`}>
                <Link href={session?.user ? "/playlists" : "/sign-in"} prefetch={false} onClick={close}>
                  <Heart className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                  {session?.user ? "Minhas playlists" : "Iniciar sessão"}
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Link href="/pricing" prefetch={false} onClick={close} className={linkCls}>
            <Crown className="h-3.5 w-3.5 text-stone-400" />
            Planos
          </Link>

          {showAdmin && (
            <Link href="/admin/dashboard" prefetch={false} onClick={close} className={linkCls}>
              <Crown className="h-3.5 w-3.5" />
              Admin
            </Link>
          )}
          {session?.user && (
            <Link href="/studio" prefetch={false} onClick={close} className={linkCls}>
              <PenLine className="h-3.5 w-3.5 text-stone-400" />
              Studio
            </Link>
          )}
        </nav>

        {/* Search + auth */}
        <div className="hidden lg:flex items-center gap-2.5 ml-auto">
          {/* Narrow desktops have no room for a field: the same search opens in the quick actions menu. */}
          <button type="button" onClick={openCommandMenu} aria-label={`Pesquisar (${keyLabel})`} title={`Pesquisar (${keyLabel})`} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 text-stone-500 hover:bg-stone-50 hover:text-stone-900 xl:hidden">
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="relative max-xl:hidden" role="search" onKeyDown={e => { if (e.key === "Escape") setSearchQuery(""); }}>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" aria-hidden="true" />
            <input
              type="search"
              aria-label="Pesquisar cânticos"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Título ou letra…"
              className="h-9 w-52 rounded-lg border border-stone-200 bg-stone-50 pl-9 pr-14 text-sm text-stone-800 placeholder:text-stone-500 outline-none focus:border-stone-400 focus:bg-white transition-colors"
            />
            {!searchQuery && (
              <button type="button" onClick={openCommandMenu} aria-label={`Abrir ações rápidas (${keyLabel})`} title="Ações rápidas" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] text-stone-500 hover:text-stone-900">
                {keyLabel}
              </button>
            )}
            {searchQuery.trim() && (
              <div className="absolute right-0 top-full z-50 mt-1.5 w-80 rounded-xl border border-stone-200 bg-white shadow-lg shadow-stone-200/50 overflow-hidden">
                {searchPanel(6)}
              </div>
            )}
          </div>

          {session?.user ? (
            <AppUserButton isPremium={isPremium} />
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/sign-in" prefetch={false} className="px-4 py-2 text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors">
                Entrar
              </Link>
              <Link href="/sign-up" prefetch={false} className="px-4 py-2 text-sm font-medium text-white bg-stone-900 rounded-lg hover:bg-rose-700 transition-colors duration-200">
                Criar conta
              </Link>
            </div>
          )}
          <ThemeToggle />
        </div>

        {/* Mobile menu */}
        <div className="ml-auto flex items-center gap-2 lg:hidden">
          {session?.user && <AppUserButton isPremium={isPremium} />}
          <ThemeToggle />
          <DialogPrimitive.Root open={mobileOpen} onOpenChange={open => { setMobileOpen(open); if (!open) setSearchQuery(""); }}>
            <DialogPrimitive.Trigger
              aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 transition-colors"
            >
              {mobileOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
            </DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
              <DialogPrimitive.Overlay className="fixed inset-x-0 bottom-0 top-16 z-[60] bg-black/20 lg:hidden" />
              <DialogPrimitive.Content
                aria-describedby={undefined}
                onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus(); }}
                className="fixed inset-x-0 top-16 z-[61] max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-b border-t border-stone-200 bg-white shadow-lg lg:hidden"
              >
                <DialogPrimitive.Title className="sr-only">Menu de navegação</DialogPrimitive.Title>
                <div className="mx-auto max-w-screen-sm space-y-4 px-5 py-4 safe-area-pb">
                  <div className="relative" role="search">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" aria-hidden="true" />
                    <input
                      type="search"
                      aria-label="Pesquisar cânticos"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      onKeyDown={onSearchKey}
                      placeholder="Título ou letra…"
                      className="h-11 w-full rounded-lg border border-stone-200 bg-stone-50 pl-9 pr-3 text-base text-stone-800 outline-none focus:border-stone-400"
                    />
                  </div>
                  {searchQuery.trim() ? (
                    <div className="overflow-hidden rounded-xl border border-stone-200">
                      {searchPanel(8)}
                    </div>
                  ) : (
                    <MobileMenu signedIn={Boolean(session?.user)} admin={showAdmin} onNavigate={close} />
                  )}
                  <DialogPrimitive.Close className="sr-only focus:not-sr-only focus:block focus:w-full focus:py-3 focus:text-center focus:text-sm">Fechar menu</DialogPrimitive.Close>
                </div>
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          </DialogPrimitive.Root>
        </div>
      </div>
      <CommandMenu />
    </header>
  );
}

function AppUserButton({ isPremium }: { isPremium?: boolean }) {
  return (
    <span title={isPremium ? 'Conta Premium' : undefined} className="inline-flex rounded-full">
    <UserButton
      afterSwitchSessionUrl="/"
      appearance={{
        elements: {
          avatarBox: `h-8 w-8 ${isPremium ? "ring-2 ring-amber-400 ring-offset-2 ring-offset-white" : ""}`,
          userButtonPopoverCard: "border border-stone-200 bg-white shadow-lg shadow-stone-200/50 dark:border-border dark:bg-card dark:shadow-black/40",
          userButtonPopoverActionButton: "text-stone-700 hover:bg-stone-50 dark:text-card-foreground dark:hover:bg-muted",
          userButtonPopoverActionButtonText: "text-sm",
          userButtonPopoverFooter: "hidden",
        },
      }}
    >
      <UserButton.MenuItems>
        <UserButton.Link href="/account" label="Conta Cantólico" labelIcon={<Settings className="h-4 w-4" />} />
        <UserButton.Link href="/starred-songs" label="Favoritos" labelIcon={<Heart className="h-4 w-4" />} />
      </UserButton.MenuItems>
    </UserButton>
    </span>
  );
}
