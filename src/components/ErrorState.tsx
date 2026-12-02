"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ErrorStateProps {
  title: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}

/** A failed load, which must never look like an empty result. */
export function ErrorState({ title, description = "Verifica a ligação à Internet e tenta novamente.", onRetry, className }: ErrorStateProps) {
  return (
    <div role="alert" className={cn("rounded-xl border border-amber-300 bg-amber-50 px-5 py-10 text-center dark:border-amber-300/25 dark:bg-amber-950/30", className)}>
      <AlertCircle className="mx-auto mb-3 h-8 w-8 text-amber-700 dark:text-amber-300" aria-hidden="true" />
      <p className="text-base font-semibold text-amber-950 dark:text-amber-100">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-amber-900 dark:text-amber-200">{description}</p>
      {onRetry && (
        <Button type="button" variant="outline" className="mt-5 min-h-11 gap-2" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Tentar novamente
        </Button>
      )}
    </div>
  );
}
