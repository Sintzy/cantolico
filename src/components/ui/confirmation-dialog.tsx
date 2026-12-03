"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

interface ConfirmationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  requireReason?: boolean;
  reasonPlaceholder?: string;
  reasonLabel?: string;
  /** "primary" for confirmations that are not destructive; the confirm button then takes focus. */
  tone?: "danger" | "primary";
}

export function ConfirmationDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = "Confirmar",
  cancelText = "Cancelar",
  requireReason = false,
  reasonPlaceholder = "Motivo...",
  reasonLabel = "Motivo",
  tone = "danger"
}: ConfirmationDialogProps) {
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleConfirm = async () => {
    // The confirm button stays disabled until the reason is long enough.
    if (requireReason && reason.trim().length < 5) return;

    setIsSubmitting(true);
    try {
      await onConfirm(reason.trim());
      setReason("");
      onClose();
    } catch (error) {
      console.error("Erro no dialog:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!isSubmitting) {
      setReason("");
      onClose();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
  <DialogContent className="w-full max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        
        {requireReason && (
          <div className="grid gap-2">
            <Label htmlFor="reason">{reasonLabel}</Label>
            <Textarea
              id="reason"
              placeholder={reasonPlaceholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              disabled={isSubmitting}
            />
            <p className="text-sm text-gray-500">
              Mínimo 5 caracteres ({reason.trim().length}/5)
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={isSubmitting}
          >
            {cancelText}
          </Button>
          <Button
            variant={tone === "danger" ? "destructive" : "default"}
            className={tone === "danger" ? "bg-red-600 hover:bg-red-700 text-white" : "bg-stone-900 text-white hover:bg-rose-700"}
            autoFocus={tone === "primary"}
            onClick={handleConfirm}
            disabled={isSubmitting || (requireReason && reason.trim().length < 5)}
          >
            {isSubmitting ? "A processar..." : confirmText}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
