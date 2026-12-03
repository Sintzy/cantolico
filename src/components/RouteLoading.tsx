import { Skeleton } from "@/components/ui/skeleton";

export function RouteLoading({ label = "A carregar…" }: { label?: string }) {
  return (
    <div role="status" className="mx-auto max-w-screen-xl px-5 pb-16 pt-20">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-4">
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <div className="space-y-3 pt-8">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
        </div>
      </div>
    </div>
  );
}
