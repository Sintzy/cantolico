"use client";

import { useCallback, useEffect, useState } from "react";

/** Sends or reads JSON; failures carry the server's message. */
export async function requestJson<T = unknown>(url: string, init?: { method: string; body: unknown }): Promise<T> {
  const response = await fetch(url, init && {
    method: init.method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(init.body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw new Error(data?.error || "Erro de ligação. Tenta novamente.");
  return data as T;
}

export function useJson<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let stale = false;
    setError(null);
    requestJson<T>(url)
      .then(result => { if (!stale) setData(result); })
      .catch(problem => { if (!stale) setError(problem.message); });
    return () => { stale = true; };
  }, [url, round]);

  return { data, error, setData, reload: useCallback(() => setRound(value => value + 1), []) };
}
