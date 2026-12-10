"use client";

import { Bold, ChevronDown, Italic, Maximize2, Minimize2, Minus, MousePointerClick, Plus, Redo2, Undo2, Wand2 } from "lucide-react";

import { ChordGuideButton } from "@/components/ChordGuidePopup";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const SNIPPETS = [
  { label: "Introdução", hint: "Intro: [C] [G]", text: "Intro:\n[C] [G]\n" },
  { label: "Ponte", hint: "Ponte:", text: "Ponte:\n" },
  { label: "Final", hint: "Coda:", text: "Coda:\n" },
  { label: "Refrão em negrito", hint: "**…**", text: "**Refrão**\n" },
  { label: "Repetir", hint: "[Bis]", text: " [Bis]" },
  { label: "Acorde de passagem", hint: "[(G)]", text: "[()]", cursor: 2 },
] as const;

export function ToolButton({ label, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      {...props}
      className={`inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2 text-sm text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:opacity-40 aria-pressed:bg-stone-900 aria-pressed:text-white ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}

interface EditorToolbarProps {
  chords: { used: string[]; inKey: string[] };
  legacyLines: number;
  focused: boolean;
  placing: boolean;
  onTogglePlacing: () => void;
  onInsertChord: (chord: string) => void;
  onWrap: (marker: string) => void;
  onSnippet: (text: string, cursor?: number) => void;
  onTranspose: (semitones: number) => void;
  onGroupRows: () => void;
  onHistory: (command: "undo" | "redo") => void;
  onToggleFocus: () => void;
}

export function EditorToolbar(props: EditorToolbarProps) {
  const palette = [...new Set([...props.chords.used, ...props.chords.inKey])].slice(0, 16);
  const divider = <span aria-hidden="true" className="mx-1 h-6 w-px bg-stone-200" />;

  return (
    <div className="border-b border-stone-200 bg-white">
      <div className="flex items-center gap-0.5 overflow-x-auto px-2 py-1.5 [&>*]:shrink-0 sm:flex-wrap" role="toolbar" aria-label="Ferramentas do editor">
        <ToolButton label="Anular (Ctrl+Z)" onClick={() => props.onHistory("undo")}><Undo2 className="h-4 w-4" /></ToolButton>
        <ToolButton label="Refazer (Ctrl+Shift+Z)" onClick={() => props.onHistory("redo")}><Redo2 className="h-4 w-4" /></ToolButton>
        {!props.placing && (
          <>
            {divider}
            <ToolButton label="Inserir acorde (Ctrl+K)" onClick={() => props.onInsertChord("")} className="font-mono font-semibold">[ ]</ToolButton>
            <ToolButton label="Negrito, para o refrão (Ctrl+B)" onClick={() => props.onWrap("**")}><Bold className="h-4 w-4" /></ToolButton>
            <ToolButton label="Itálico (Ctrl+I)" onClick={() => props.onWrap("_")}><Italic className="h-4 w-4" /></ToolButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ToolButton label="Inserir secção">Secção <ChevronDown className="h-3.5 w-3.5" /></ToolButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                {SNIPPETS.map(snippet => (
                  <DropdownMenuItem key={snippet.label} onSelect={() => setTimeout(() => props.onSnippet(snippet.text, "cursor" in snippet ? snippet.cursor : undefined))} className="justify-between">
                    {snippet.label}
                    <span className="font-mono text-xs text-stone-500">{snippet.hint}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
        {divider}
        <span className="px-1 text-xs font-medium uppercase tracking-widest text-stone-500">Tom</span>
        <ToolButton label="Descer a música meio tom" onClick={() => props.onTranspose(-1)}><Minus className="h-4 w-4" /></ToolButton>
        <ToolButton label="Subir a música meio tom" onClick={() => props.onTranspose(1)}><Plus className="h-4 w-4" /></ToolButton>
        <div className="ml-auto flex items-center gap-1">
          <ToolButton label="Colocar acordes a carregar nas sílabas" data-command="Colocar acordes com o rato" aria-pressed={props.placing} onClick={props.onTogglePlacing}>
            <MousePointerClick className="h-4 w-4" /> {props.placing ? "Concluir" : "Colocar"}
          </ToolButton>
          <ChordGuideButton />
          <ToolButton label={props.focused ? "Sair do modo de escrita" : "Modo de escrita (ecrã inteiro)"} aria-pressed={props.focused} onClick={props.onToggleFocus}>
            {props.focused ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </ToolButton>
        </div>
      </div>

      {/* The placer brings its own chords, next to what is picked. */}
      {!props.placing && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-stone-100 bg-stone-50/60 px-3 py-2" aria-label="Acordes sugeridos">
          <span className="shrink-0 text-xs font-medium uppercase tracking-widest text-stone-500">Acordes</span>
          {palette.map(chord => (
            <button
              key={chord}
              type="button"
              onClick={() => props.onInsertChord(chord)}
              aria-label={`Inserir acorde ${chord}`}
              className="h-9 shrink-0 rounded-lg border border-stone-200 bg-white px-3 font-mono text-sm font-semibold text-blue-700 dark:text-blue-300 transition-colors hover:border-rose-300 hover:bg-rose-50"
            >
              {chord}
            </button>
          ))}
        </div>
      )}

      {props.legacyLines > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>{props.legacyLines === 1 ? "1 linha" : `${props.legacyLines} linhas`} no formato antigo de acordes.</span>
          <button type="button" onClick={props.onGroupRows} data-command="Rever o formato antigo dos acordes" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 font-medium hover:bg-amber-100">
            <Wand2 className="h-4 w-4" aria-hidden="true" /> Rever e corrigir
          </button>
        </div>
      )}
    </div>
  );
}
