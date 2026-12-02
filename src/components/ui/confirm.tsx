"use client";

import { useSyncExternalStore } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

let pending: PendingConfirm | null = null;
let open = false;
let version = 0;
const listeners = new Set<() => void>();

function emit() {
  version += 1;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function settle(confirmed: boolean) {
  if (!pending || !open) return;
  open = false;
  pending.resolve(confirmed);
  // The options stay in place so the text does not vanish during the exit animation.
  emit();
}

/** Accessible replacement for `window.confirm`. Needs `<ConfirmDialogHost />` in the root layout. */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  settle(false);
  return new Promise((resolve) => {
    pending = { ...options, resolve };
    open = true;
    emit();
  });
}

export function ConfirmDialogHost() {
  useSyncExternalStore(subscribe, () => version, () => 0);

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && settle(false)}>
      <AlertDialogContent className="w-[calc(100vw-2rem)] rounded-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
          <AlertDialogDescription className={pending?.description ? undefined : "sr-only"}>
            {pending?.description ?? "Confirma ou cancela esta ação."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => settle(false)}>{pending?.cancelText ?? "Cancelar"}</AlertDialogCancel>
          <AlertDialogAction
            className={pending?.destructive ? buttonVariants({ variant: "destructive" }) : undefined}
            onClick={() => settle(true)}
          >
            {pending?.confirmText ?? "Confirmar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
