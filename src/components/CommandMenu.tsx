"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { CornerDownLeft, Music, Plus, Settings2, Zap } from "lucide-react";

import { LyricSnippet } from "@/components/SongMatch";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useSession } from "@/hooks/useClerkSession";
import { useSongSearch } from "@/hooks/useSongSearch";
import type { Snippet } from "@/lib/song-search";

const GROUPS = { "Neste ecrã": Zap, Criar: Plus, "Ir para": CornerDownLeft, Preferências: Settings2, Cânticos: Music };

interface Command { id: string; label: string; group: keyof typeof GROUPS; snippet?: Snippet | null; run: () => void }

const normalise = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const OPEN_EVENT = "cantolico:commands";
export const openCommandMenu = () => window.dispatchEvent(new Event(OPEN_EVENT));

/** "⌘K" or "Ctrl K", for the machine in use. */
export function useCommandKeyLabel() {
  const [label, setLabel] = useState("Ctrl K");
  useEffect(() => { if (/Mac|iPhone|iPad/.test(navigator.platform)) setLabel("⌘K"); }, []);
  return label;
}

/**
 * ⌘K / Ctrl+K anywhere: open a screen or a song (searched by title or lyrics),
 * create something, or run what the current screen offers (any button marked
 * with `data-command`). Inside the lyrics editor Ctrl+K still inserts a chord.
 */
export function CommandMenu() {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const { data: session } = useSession();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [actions, setActions] = useState<Command[]>([]);
  const list = useRef<HTMLUListElement>(null);
  const search = useSongSearch(open ? text : "", { limit: 8, delayMs: 200 });

  useEffect(() => {
    const show = () => {
      setActions(Array.from(document.querySelectorAll<HTMLElement>("[data-command]"), (element, index) => ({
        id: `action-${index}`, label: element.dataset.command!, group: "Neste ecrã" as const, run: () => element.click(),
      })));
      setText("");
      setActive(0);
      setOpen(true);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      if (document.querySelector("[data-command-menu]")) setOpen(false);
      // Never on top of another window, such as the live mode.
      else if (!document.querySelector('[role="dialog"][data-state="open"]')) show();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, show);
    };
  }, []);

  const role = session?.user?.role;
  const signedIn = Boolean(session?.user);
  const commands = useMemo(() => {
    const go = (group: Command["group"], label: string, href: string): Command => ({ id: `${group}-${href}`, label, group, run: () => router.push(href) });
    const reviewer = role === "REVIEWER" || role === "ADMIN";
    const fixed: Command[] = [
      ...actions,
      ...(signedIn ? [go("Criar", "Nova missa", "/missas/create"), go("Criar", "Nova playlist", "/playlists/create"), go("Criar", "Novo cântico", "/studio/new")] : []),
      go("Ir para", "Início", "/"),
      go("Ir para", "Cânticos", "/musics"),
      go("Ir para", "Sugestões para a missa", "/sugestoes"),
      ...(signedIn ? [go("Ir para", "As minhas missas", "/missas")] : []),
      go("Ir para", "Explorar missas", "/missas/explore"),
      ...(signedIn ? [go("Ir para", "As minhas playlists", "/playlists")] : []),
      go("Ir para", "Playlists públicas", "/playlists/explore"),
      ...(signedIn ? [
        go("Ir para", "Favoritos", "/starred-songs"),
        go("Ir para", "Studio", "/studio"),
        go("Ir para", "Studio: biblioteca", "/studio/library"),
        go("Ir para", "Studio: os meus", "/studio/mine"),
      ] : []),
      ...(reviewer ? [go("Ir para", "Studio: revisão", "/studio/review")] : []),
      ...(role === "ADMIN" ? [go("Ir para", "Administração", "/admin/dashboard"), go("Ir para", "Administração: utilizadores", "/admin/dashboard/users")] : []),
      signedIn ? go("Ir para", "A minha conta", "/account") : go("Ir para", "Entrar", "/sign-in"),
      { id: "theme", label: resolvedTheme === "dark" ? "Mudar para modo claro" : "Mudar para modo escuro", group: "Preferências", run: () => setTheme(resolvedTheme === "dark" ? "light" : "dark") },
    ];
    const query = normalise(text.trim());
    // In the Studio a song opens in its editor.
    const songs: Command[] = search.results.map(song => ({
      id: song.id, label: song.title, group: "Cânticos", snippet: song.snippet,
      run: () => router.push(pathname.startsWith("/studio") ? `/studio/songs/${song.id}` : `/musics/${song.slug || song.id}`),
    }));
    return [...fixed.filter(command => !query || normalise(command.label).includes(query)), ...songs];
  }, [actions, signedIn, role, resolvedTheme, setTheme, text, search.results, pathname, router]);

  const current = Math.min(active, Math.max(commands.length - 1, 0));

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const choose = (command: Command | undefined) => {
    if (!command) return;
    setOpen(false);
    // Let the dialog close and return focus before the action opens anything.
    setTimeout(command.run, 50);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setActive(Math.min(current + 1, commands.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(Math.max(current - 1, 0)); }
    else if (event.key === "Enter") { event.preventDefault(); choose(commands[current]); }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent data-command-menu showCloseButton={false} className="top-[10vh] translate-y-0 gap-0 overflow-hidden rounded-2xl border-stone-200 bg-white p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Procurar ou executar</DialogTitle>
        <DialogDescription className="sr-only">Escreve para procurar um cântico, pela letra também, ou um ecrã. Usa as setas e Enter.</DialogDescription>
        <input
          autoFocus
          value={text}
          onChange={event => { setText(event.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="command-list"
          aria-activedescendant={commands[current] ? `command-${commands[current].id}` : undefined}
          aria-label="Procurar cântico ou ação"
          placeholder="Procurar cântico, letra ou ação…"
          className="h-14 w-full border-b border-stone-200 bg-transparent px-4 text-base text-stone-900 outline-none placeholder:text-stone-400"
        />
        <ul ref={list} id="command-list" role="listbox" className="max-h-[55vh] overflow-y-auto p-2">
          {commands.map((command, index) => {
            const Icon = GROUPS[command.group];
            return (
              <li key={command.id} role="presentation">
                {command.group !== commands[index - 1]?.group && <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-widest text-stone-500">{command.group}</p>}
                <button
                  type="button"
                  id={`command-${command.id}`}
                  role="option"
                  aria-selected={index === current}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(command)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left text-sm text-stone-700 aria-selected:bg-stone-100 aria-selected:text-stone-900"
                >
                  <Icon className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate">{command.label}</span>
                    {command.snippet && <LyricSnippet snippet={command.snippet} />}
                  </span>
                </button>
              </li>
            );
          })}
          {search.status === "loading" && <li role="status" className="px-3 py-3 text-sm text-stone-500">A procurar cânticos…</li>}
          {commands.length === 0 && search.status !== "loading" && <li className="px-3 py-6 text-center text-sm text-stone-500">Nada encontrado.</li>}
        </ul>
        {search.status === "error" && <p role="alert" className="border-t border-stone-200 px-4 py-2 text-xs text-rose-700">Não foi possível procurar cânticos.</p>}
        <p className="border-t border-stone-200 px-4 py-2 text-xs text-stone-500 max-sm:hidden">↑ ↓ para escolher · Enter para abrir · Esc para fechar</p>
      </DialogContent>
    </Dialog>
  );
}
