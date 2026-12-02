"use client";

import { useDeferredValue, useMemo } from "react";

import { parseSong } from "@/lib/music";
import { SongSheet } from "./SongSheet";

/** Live preview with the parser's review notes. */
export function SongPreview({ source }: { source: string }) {
  const deferred = useDeferredValue(source);
  const warnings = useMemo(() => parseSong(deferred).warnings, [deferred]);

  if (!deferred.trim()) {
    return <p className="py-8 text-center text-sm text-muted-foreground">O preview aparece aqui enquanto escreves.</p>;
  }

  return (
    <div className="space-y-4">
      {warnings.length > 0 && (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-semibold">A rever ({warnings.length})</p>
          <ul className="mt-1 space-y-0.5">
            {warnings.map(warning => (
              <li key={`${warning.line}-${warning.code}`}>Linha {warning.line}: {warning.message}</li>
            ))}
          </ul>
        </div>
      )}
      <SongSheet source={deferred} />
    </div>
  );
}
