"use client";

import { startTransition, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ErrorState } from "@/components/ErrorState";

export interface RouteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export function RouteError({ error, reset, title, backHref, backLabel }: RouteErrorProps & { title: string; backHref: string; backLabel: string }) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl px-5 py-24">
      <ErrorState
        title={title}
        onRetry={() => startTransition(() => {
          // Server data has to be requested again before the boundary resets.
          router.refresh();
          reset();
        })}
      />
      <p className="mt-6 text-center">
        <Link href={backHref} className="inline-flex min-h-11 items-center text-sm font-medium text-stone-600 underline hover:text-stone-900">
          {backLabel}
        </Link>
      </p>
    </div>
  );
}
