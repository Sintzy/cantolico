"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Eye, PencilLine } from "lucide-react";

import {
  detectKey, explainLine, extractChords, formatKeyLabel, parseSong, proposeLegacyFixes, suggestChords, transposeSource,
} from "@/lib/music";
import { ChordPlacer } from "./ChordPlacer";
import { EditorToolbar, ToolButton } from "./EditorToolbar";
import { HighlightedTextarea } from "./HighlightedTextarea";
import { LegacyFixDialog } from "./LegacyFixDialog";
import { PreviewPane } from "./PreviewPane";
import { RehearsalMode } from "./RehearsalMode";
import { applyExternalEdit, lineIndexAt, offsetOfLine, replaceRange } from "./textarea-edits";

interface SongComposerProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  /** The song around the lyrics, for rehearsal mode. */
  song?: { title: string; youtubeLink: string; spotifyLink: string; mediaUrl?: string };
}

/**
 * The song editor used everywhere songs are written: lyrics with [bracketed]
 * chords on the left, the published result on the right.
 */
export function SongComposer({ value, onChange, id = "song-source", song }: SongComposerProps) {
  const [rehearsing, setRehearsing] = useState(false);
  const stopRehearsing = useCallback(() => setRehearsing(false), []);
  const field = useRef<HTMLTextAreaElement>(null);
  const [cursor, setCursor] = useState(0);
  const [view, setView] = useState<"write" | "preview">("write");
  const [focused, setFocused] = useState(false);
  const [placing, setPlacing] = useState(false);

  const chords = useMemo(() => suggestChords(value), [value]);
  const warnings = useMemo(() => parseSong(value).warnings, [value]);
  const fixes = useMemo(() => proposeLegacyFixes(value), [value]);
  const [reviewing, setReviewing] = useState(false);
  const key = useMemo(() => detectKey(value), [value]);
  const chordCount = useMemo(() => extractChords(value).length, [value]);
  const line = lineIndexAt(value, Math.min(cursor, value.length));

  useEffect(() => {
    if (!focused) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [focused]);

  const edit = (build: (start: number, end: number, selected: string) => { start?: number; end?: number; text: string; selection?: [number, number] }) => {
    const element = field.current;
    if (!element) return;
    setView("write");
    const { selectionStart, selectionEnd } = element;
    const change = build(selectionStart, selectionEnd, value.slice(selectionStart, selectionEnd));
    replaceRange(element, change.start ?? selectionStart, change.end ?? selectionEnd, change.text, onChange, change.selection);
  };

  const insertChord = (chord: string) => edit(start => ({
    text: `[${chord}]`,
    // An empty pair keeps the cursor between the brackets.
    selection: chord ? undefined : [start + 1, start + 1],
  }));

  const wrap = (marker: string) => edit((start, end, selected) => ({
    text: `${marker}${selected}${marker}`,
    selection: [start + marker.length, end + marker.length],
  }));

  const snippet = (text: string) => edit((start, end) => {
    const needsBreak = text.endsWith("\n") && start > 0 && value[start - 1] !== "\n";
    return { start, end, text: needsBreak ? `\n${text}` : text };
  });

  const replaceAll = (next: string) => {
    const element = field.current;
    if (element && next !== value) replaceRange(element, 0, value.length, next, onChange, [0, 0]);
  };

  const transpose = (semitones: number) => replaceAll(transposeSource(value, semitones));

  const place = (next: string) => {
    if (field.current && next !== value) applyExternalEdit(field.current, next, onChange);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const element = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = element;
    if (event.metaKey || event.ctrlKey) {
      const key = event.key.toLowerCase();
      if (key === "b") { event.preventDefault(); wrap("**"); }
      else if (key === "i") { event.preventDefault(); wrap("_"); }
      else if (key === "k") { event.preventDefault(); insertChord(value.slice(start, end)); }
      return;
    }
    if (event.key === "[") {
      event.preventDefault();
      edit((_, __, selected) => ({ text: `[${selected}]`, selection: [start + 1, end + 1] }));
    } else if (event.key === "]" && start === end && value[start] === "]") {
      event.preventDefault();
      element.setSelectionRange(start + 1, start + 1);
    } else if (event.key === "Escape" && focused) {
      setFocused(false);
    }
  };

  const goToLine = (number: number) => {
    const element = field.current;
    if (!element) return;
    setView("write");
    const start = offsetOfLine(value, number - 1);
    const end = start + (value.split("\n")[number - 1]?.length ?? 0);
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start, end);
      element.scrollIntoView({ block: "nearest" });
      setCursor(start);
    });
  };

  const tab = (name: "write" | "preview", label: string, Icon: typeof Eye) => (
    <ToolButton label={label} aria-pressed={view === name} onClick={() => setView(name)} className="flex-1">
      <Icon className="h-4 w-4" aria-hidden="true" /> {label}
    </ToolButton>
  );

  return (
    <section
      aria-label="Editor de letra e acordes"
      className={focused
        ? "fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-white"
        : "overflow-clip rounded-2xl border border-stone-200 bg-white"}
    >
      <div className={focused ? "sticky top-0 z-10" : undefined}>
        <EditorToolbar
          chords={chords}
          legacyLines={fixes.length}
          focused={focused}
          placing={placing}
          onTogglePlacing={() => { setPlacing(current => !current); setView(placing ? "write" : "preview"); }}
          onInsertChord={insertChord}
          onWrap={wrap}
          onSnippet={snippet}
          onTranspose={transpose}
          onRehearse={() => setRehearsing(true)}
          onGroupRows={() => setReviewing(true)}
          onHistory={command => { field.current?.focus(); document.execCommand(command); }}
          onToggleFocus={() => setFocused(current => !current)}
        />
      </div>

      <div className="flex gap-1 border-b border-stone-200 p-1.5 xl:hidden">
        {tab("write", "Escrever", PencilLine)}
        {tab("preview", placing ? "Colocar acordes" : "Pré-visualizar", Eye)}
      </div>

      <div className="grid flex-1 xl:grid-cols-2 xl:divide-x xl:divide-stone-200">
        <div className={`${view === "write" ? "flex" : "hidden"} min-w-0 flex-col xl:flex`}>
          <HighlightedTextarea
            ref={field}
            id={id}
            aria-label="Letra e acordes"
            aria-describedby={`${id}-status`}
            value={value}
            placeholder={"[G]O Senhor [D]é meu [Em]pastor\nNada me [C]faltará"}
            onChange={event => { onChange(event.target.value); setCursor(event.target.selectionStart); }}
            onSelect={event => setCursor(event.currentTarget.selectionStart)}
            onKeyDown={handleKeyDown}
          />
        </div>
        <div className={`${view === "preview" ? "block" : "hidden"} min-w-0 xl:block`}>
          {placing ? <ChordPlacer source={value} onChange={place} /> : <PreviewPane source={value} />}
        </div>
      </div>

      <div id={`${id}-status`} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-600">
        <span><strong className="font-semibold text-stone-900">Linha {line + 1}:</strong> {explainLine(value, line)}</span>
        <span className="ml-auto tabular-nums">Tom: {formatKeyLabel(key)} · {chordCount} acordes diferentes</span>
      </div>

      {warnings.length > 0 && (
        <details id="song-warnings" className="scroll-mt-24 border-t border-amber-200 bg-amber-50 text-sm text-amber-900">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 font-medium">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> {warnings.length} ponto(s) a rever
          </summary>
          <ul className="max-h-56 overflow-y-auto px-2 pb-2">
            {warnings.map(warning => (
              <li key={`${warning.line}-${warning.code}`}>
                <button type="button" onClick={() => goToLine(warning.line)} className="w-full rounded-lg px-2 py-2 text-left hover:bg-amber-100">
                  <strong className="font-semibold">Linha {warning.line}:</strong> {warning.message}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <RehearsalMode
        key={rehearsing ? "rehearsing" : "idle"}
        open={rehearsing}
        onClose={stopRehearsing}
        title={song?.title ?? ""}
        source={value}
        youtubeLink={song?.youtubeLink}
        spotifyLink={song?.spotifyLink}
        mediaUrl={song?.mediaUrl}
        onApplyKey={semitones => { transpose(semitones); setRehearsing(false); }}
      />

      <LegacyFixDialog
        key={reviewing ? "open" : "closed"}
        open={reviewing && fixes.length > 0}
        source={value}
        fixes={fixes}
        onClose={() => setReviewing(false)}
        onApply={next => { replaceAll(next); setReviewing(false); }}
      />
    </section>
  );
}
