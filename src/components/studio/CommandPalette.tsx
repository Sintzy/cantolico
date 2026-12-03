"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Music, Search, Zap } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { LibrarySong } from "@/lib/studio/library";
import { requestJson } from "./useJson";

interface Command { id: string; label: string; group: "Neste ecrã" | "Ir para" | "Cânticos"; run: () => void }

const normalise = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const ICONS = { "Neste ecrã": Zap, "Ir para": CornerDownLeft, "Cânticos": Music };

/**
 * Ctrl+K anywhere in the Studio: open a screen or a song, or run something on
 * the current screen (any button marked with `data-command`). Inside the lyrics
 * editor Ctrl+K still inserts a chord.
 */
export function CommandPalette({ places }: { places: Array<{ href: string; label: string }> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [songs, setSongs] = useState<LibrarySong[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [actions, setActions] = useState<Command[]>([]);
  const list = useRef<HTMLUListElement>(null);

  const show = () => {
    setActions(Array.from(document.querySelectorAll<HTMLElement>("[data-command]"), (element, index) => ({
      id: `action-${index}`, label: element.dataset.command!, group: "Neste ecrã" as const, run: () => element.click(),
    })));
    setText("");
    setActive(0);
    setOpen(true);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      show();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open || songs) return;
    setFailed(false);
    requestJson<{ songs: LibrarySong[] }>("/api/studio/library").then(data => setSongs(data.songs)).catch(() => setFailed(true));
  }, [open, songs]);

  const commands = useMemo(() => {
    const query = normalise(text.trim());
    const matches = (label: string) => !query || normalise(label).includes(query);
    return [
      ...actions.filter(command => matches(command.label)),
      ...places.filter(place => matches(place.label)).map(place => ({ id: place.href, label: place.label, group: "Ir para" as const, run: () => router.push(place.href) })),
      ...(query ? (songs ?? []).filter(song => matches(song.title)).slice(0, 8).map(song => ({ id: song.id, label: song.title, group: "Cânticos" as const, run: () => router.push(`/studio/songs/${song.id}`) })) : []),
    ];
  }, [actions, places, songs, text, router]);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (command: Command | undefined) => {
    if (!command) return;
    setOpen(false);
    // Let the dialog close and return focus before the action opens anything.
    setTimeout(command.run, 50);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setActive(index => Math.min(index + 1, commands.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(index - 1, 0)); }
    else if (event.key === "Enter") { event.preventDefault(); choose(commands[active]); }
  };

  return (
    <>
      <button type="button" onClick={show} aria-label="Procurar ou executar (Ctrl+K)" title="Procurar ou executar (Ctrl+K)" className="flex min-h-11 items-center justify-center gap-2.5 rounded-lg border border-stone-200 px-3 text-sm text-stone-500 hover:bg-stone-50 hover:text-stone-900 max-lg:hidden lg:mb-2 lg:justify-start lg:group-has-[[data-studio-editor]]/studio:justify-center lg:group-has-[[data-studio-editor]]/studio:px-0">
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="lg:group-has-[[data-studio-editor]]/studio:sr-only">Procurar</span>
        <kbd className="ml-auto rounded border border-stone-200 px-1.5 text-[11px] lg:group-has-[[data-studio-editor]]/studio:hidden">⌘K</kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[12vh] translate-y-0 gap-0 overflow-hidden bg-white p-0 sm:max-w-xl">
          <DialogTitle className="sr-only">Procurar no Studio</DialogTitle>
          <DialogDescription className="sr-only">Escreve para procurar um cântico ou um ecrã. Usa as setas e Enter.</DialogDescription>
          <input
            autoFocus
            value={text}
            onChange={event => { setText(event.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls="studio-commands"
            aria-activedescendant={commands[active] ? `command-${commands[active].id}` : undefined}
            aria-label="Procurar cântico ou ação"
            placeholder="Procurar cântico ou ação…"
            className="h-14 w-full border-b border-stone-200 bg-transparent pl-4 pr-12 text-base text-stone-900 outline-none placeholder:text-stone-400"
          />
          <ul ref={list} id="studio-commands" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
            {commands.map((command, index) => {
              const Icon = ICONS[command.group];
              return (
                <li key={command.id} role="presentation">
                  {command.group !== commands[index - 1]?.group && <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-widest text-stone-500">{command.group}</p>}
                  <button
                    type="button"
                    id={`command-${command.id}`}
                    role="option"
                    aria-selected={index === active}
                    onMouseMove={() => setActive(index)}
                    onClick={() => choose(command)}
                    className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-stone-700 aria-selected:bg-stone-100 aria-selected:text-stone-900"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" /> <span className="truncate">{command.label}</span>
                  </button>
                </li>
              );
            })}
            {commands.length === 0 && <li className="px-3 py-6 text-center text-sm text-stone-500">{songs || failed ? "Nada encontrado." : "A procurar…"}</li>}
          </ul>
          {failed && <p role="alert" className="border-t border-stone-200 px-4 py-2 text-xs text-rose-700">Não foi possível carregar os cânticos.</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
