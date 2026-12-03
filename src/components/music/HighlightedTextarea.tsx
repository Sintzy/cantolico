"use client";

import { forwardRef } from "react";

import { highlightLine, type PieceKind } from "@/lib/music";

const COLOURS: Record<PieceKind, string> = {
  chord: "rounded-sm bg-blue-50 text-blue-700 dark:text-blue-300",
  annotation: "text-stone-400 italic",
  section: "text-rose-700",
  marker: "text-stone-400",
  text: "text-stone-900",
};

/** Both layers must share every metric that affects where a character lands. */
const LAYER = "col-start-1 row-start-1 m-0 whitespace-pre-wrap break-words p-4 font-mono text-base leading-8 [tab-size:4]";

type Props = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value"> & { value: string };

/** A textarea whose chords, sections and annotations are coloured as you type. */
export const HighlightedTextarea = forwardRef<HTMLTextAreaElement, Props>(function HighlightedTextarea(
  { value, ...props },
  ref,
) {
  const lines = value.split("\n");
  return (
    <div className="grid min-h-[26rem] flex-1 transition-shadow focus-within:shadow-[inset_3px_0_0_0_#be123c]">
      <pre aria-hidden="true" className={`${LAYER} pointer-events-none`}>
        {lines.map((line, index) => (
          <span key={index}>
            {highlightLine(line).map((piece, position) => (
              <span key={position} className={COLOURS[piece.kind]}>{piece.text}</span>
            ))}
            {"\n"}
          </span>
        ))}
      </pre>
      <textarea
        ref={ref}
        value={value}
        spellCheck={false}
        autoCapitalize="sentences"
        autoCorrect="off"
        {...props}
        className={`${LAYER} resize-none overflow-hidden bg-transparent text-transparent caret-stone-900 dark:caret-stone-100 !outline-none placeholder:text-stone-400`}
      />
    </div>
  );
});
