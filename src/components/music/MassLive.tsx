"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Link2, LoaderCircle, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

type Status = "loading" | "off" | "on" | "unavailable" | "error";

const leaderKey = (massId: string) => `mass-live:${massId}`;
const RETRY_MS = 5000;

/**
 * The leader's side of following a celebration. Only the device that turned it
 * on (or took it over) moves the assembly, so a colleague browsing the same
 * Mass changes nothing.
 */
export function useMassLive(massId: string | undefined, itemId: string) {
  const [status, setStatus] = useState<Status>("loading");
  const [token, setToken] = useState<string | null>(null);
  const [leading, setLeading] = useState(false);
  const [behind, setBehind] = useState(false);
  const [busy, setBusy] = useState(false);
  const queue = useRef(Promise.resolve());
  const wanted = useRef(itemId);
  wanted.current = itemId;

  const send = useCallback(async (method: "GET" | "POST" | "PUT" | "DELETE", item?: string) => {
    const response = await fetch(`/api/masses/${massId}/live`, {
      method,
      cache: "no-store",
      ...(item ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: item }) } : {}),
    });
    if (response.status === 503) { setStatus("unavailable"); return null; }
    if (response.status === 404) { setStatus("off"); setToken(null); setLeading(false); return null; }
    if (!response.ok) throw new Error(String(response.status));
    const { live } = await response.json();
    setStatus(live ? "on" : "off");
    setToken(live?.token ?? null);
    return live as { token: string } | null;
  }, [massId]);

  const load = useCallback(async () => {
    if (!massId) return;
    setStatus("loading");
    try {
      const live = await send("GET");
      setLeading(Boolean(live) && localStorage.getItem(leaderKey(massId)) === live!.token);
    } catch {
      setStatus("error");
    }
  }, [massId, send]);

  useEffect(() => { void load(); }, [load]);

  // One request at a time, so a quick swipe through songs cannot arrive out of order.
  useEffect(() => {
    if (!leading) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stale = false;
    const push = () => {
      queue.current = queue.current.then(async () => {
        if (stale || wanted.current !== itemId) return;
        try {
          await send("PUT", itemId);
          setBehind(false);
        } catch {
          setBehind(true);
          if (!stale) timer = setTimeout(push, RETRY_MS);
        }
      });
    };
    push();
    return () => { stale = true; clearTimeout(timer); };
  }, [itemId, leading, send]);

  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      toast.error("Não foi possível alterar o acompanhamento");
    } finally {
      setBusy(false);
    }
  };

  const lead = (method: "POST" | "PUT") => act(async () => {
    const live = await send(method, itemId);
    if (!live) return;
    localStorage.setItem(leaderKey(massId!), live.token);
    setLeading(true);
  });

  const stop = () => act(async () => {
    await send("DELETE");
    localStorage.removeItem(leaderKey(massId!));
    setLeading(false);
  });

  return { status, token, leading, behind, busy, load, start: () => lead("POST"), takeOver: () => lead("PUT"), stop };
}

const primary = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 text-sm font-medium text-white active:bg-rose-800 disabled:opacity-60";
const secondary = "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 text-sm font-medium text-stone-700 active:bg-stone-100 disabled:opacity-60";

/** The QR code the assembly scans, and the switch that makes it work. */
export function MassLivePanel({ live, title }: { live: ReturnType<typeof useMassLive>; title: string }) {
  const url = live.token ? `${window.location.origin}/seguir/${live.token}` : "";

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Ligação copiada");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast.error("Não foi possível partilhar a ligação");
    }
  };

  if (live.status === "loading") return <p className="flex items-center justify-center gap-2 py-6 text-sm text-stone-500"><LoaderCircle className="h-4 w-4 animate-spin text-rose-700" aria-hidden="true" />A verificar…</p>;
  if (live.status === "unavailable") return <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">O acompanhamento ainda não está disponível.</p>;
  if (live.status === "error") return <button type="button" className={`${secondary} w-full`} onClick={live.load}>Sem ligação. Tentar de novo</button>;

  if (live.status === "off") {
    return (
      <div className="space-y-3">
        <p className="font-display text-xl text-stone-900">Acompanhar a celebração</p>
        <p className="text-sm leading-relaxed text-stone-600">Quem ler o código QR vê a letra do cântico em que estás, sem precisar de conta. Quando desligares, o código deixa de funcionar.</p>
        <button type="button" className={primary} onClick={live.start} disabled={live.busy}><QrCode className="h-4 w-4" aria-hidden="true" />Ligar e mostrar o QR</button>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-center">
      {/* Always dark on white: cameras read it in either theme. */}
      <div className="mx-auto w-fit rounded-2xl border border-stone-200 p-4" style={{ background: "#fff" }}>
        <QRCodeSVG value={url} size={220} marginSize={0} bgColor="#fff" fgColor="#1c1917" title={`Código QR para acompanhar ${title}`} className="h-auto w-full max-w-[min(220px,40dvh)]" />
      </div>
      <p role="status" className="text-sm text-stone-600">
        {!live.leading ? "Ligado a partir de outro aparelho." : live.behind ? "Sem ligação: a assembleia pode estar atrasada. A tentar de novo…" : "A assembleia segue o cântico que tens aberto."}
      </p>
      {!live.leading && <button type="button" className={primary} onClick={live.takeOver} disabled={live.busy}>Conduzir a partir deste aparelho</button>}
      <div className="flex gap-2">
        <button type="button" className={secondary} onClick={share}><Link2 className="h-4 w-4" aria-hidden="true" />Partilhar ligação</button>
        <button type="button" className={secondary} onClick={live.stop} disabled={live.busy}>Desligar</button>
      </div>
    </div>
  );
}
