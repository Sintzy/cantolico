"use client";

import { useRef } from "react";
import { Bold, Italic } from "lucide-react";

import { Button } from "@/components/ui/button";

interface SongEditorProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
}

/** Plain-text editor: lyrics plus [bracketed] chords. No formatting modes. */
export function SongEditor({ value, onChange, id }: SongEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const wrapSelection = (marker: string) => {
    const field = ref.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    onChange(`${value.slice(0, start)}${marker}${value.slice(start, end)}${marker}${value.slice(end)}`);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + marker.length, end + marker.length);
    });
  };

  return (
    <div className="overflow-hidden rounded-md border border-border bg-background">
      <div className="flex gap-1 border-b border-border p-1">
        <Button type="button" variant="ghost" size="sm" onClick={() => wrapSelection("**")} aria-label="Negrito (refrão)">
          <Bold className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => wrapSelection("_")} aria-label="Itálico">
          <Italic className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <textarea
        ref={ref}
        id={id}
        value={value}
        onChange={event => onChange(event.target.value)}
        spellCheck={false}
        aria-label="Letra e acordes"
        placeholder={"[G]O Senhor [D]é meu [Em]pastor"}
        className="block min-h-80 w-full resize-y bg-background p-3 font-mono text-sm leading-relaxed text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
}
