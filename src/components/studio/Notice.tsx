export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "error"; children: React.ReactNode }) {
  const tones = {
    info: "border-stone-200 bg-stone-50 text-stone-700",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-rose-200 bg-rose-50 text-rose-900",
  };
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border p-4 text-sm ${tones[tone]}`}>{children}</div>;
}

export const formatDate = (value: string) =>
  new Date(value).toLocaleString("pt-PT", { dateStyle: "medium", timeStyle: "short" });
