"use client";

import { useState } from "react";
import { toast } from "sonner";

import { StudioButton } from "@/components/music/SongStudio";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type ModerationAction = "WARN" | "BAN";

const COPY = {
  WARN: { title: "Advertir utilizador", description: "Envia uma advertência ao utilizador. Explica o motivo.", confirm: "Advertir", done: "Utilizador advertido com sucesso" },
  BAN: { title: "Banir utilizador", description: "Impede o utilizador de usar a conta durante o período escolhido. É reversível.", confirm: "Banir", done: "Utilizador banido com sucesso" },
};

export function ModerationDialog({ action, userId, onClose }: { action: ModerationAction | null; userId: number; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [days, setDays] = useState("7");
  const [sending, setSending] = useState(false);
  const copy = COPY[action ?? "WARN"];

  const close = () => { setReason(""); setNote(""); setDays("7"); onClose(); };

  const send = async () => {
    if (!reason.trim()) return void toast.error("O motivo é obrigatório");
    setSending(true);
    try {
      const response = await fetch(`/api/admin/users/${userId}/moderate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason, moderatorNote: note, ...(action === "BAN" ? { duration: Number(days) } : {}) }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Erro interno do servidor");
      toast.success(copy.done);
      close();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro de ligação");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={action !== null} onOpenChange={open => { if (!open) close(); }}>
      <DialogContent className="bg-white">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="moderation-reason">Motivo</Label>
            <Textarea id="moderation-reason" rows={3} value={reason} onChange={event => setReason(event.target.value)} />
          </div>
          {action === "BAN" && (
            <div className="space-y-1.5">
              <Label htmlFor="moderation-days">Duração</Label>
              <Select value={days} onValueChange={setDays}>
                <SelectTrigger id="moderation-days" className="h-11 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[1, 3, 7, 14, 30, 90].map(value => <SelectItem key={value} value={String(value)}>{value} dia{value > 1 ? "s" : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="moderation-note">Nota do moderador (opcional)</Label>
            <Textarea id="moderation-note" rows={2} value={note} onChange={event => setNote(event.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <StudioButton variant="secondary" onClick={close}>Cancelar</StudioButton>
          <StudioButton onClick={send} busy={sending}>{copy.confirm}</StudioButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
