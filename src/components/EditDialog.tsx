"use client";

import { Eye, Globe, Loader2, Lock, Trash2 } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** The frame and pieces shared by the playlist and Mass settings dialogs. */

export const fieldLabel = "mb-1.5 block text-sm font-medium text-stone-700";

const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

interface EditDialogProps {
  open: boolean;
  onClose: () => void;
  eyebrow: string;
  title: string;
  tabs: Array<{ id: string; label: string; content: React.ReactNode }>;
  onSave: () => void;
  saving: boolean;
  canSave: boolean;
  /** Omitted for people who cannot delete. */
  onDelete?: () => void;
  deleteLabel: string;
}

export function EditDialog({ open, onClose, eyebrow, title, tabs, onSave, saving, canSave, onDelete, deleteLabel }: EditDialogProps) {
  return (
    <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}>
      <DialogContent className="flex h-[min(44rem,calc(100dvh-1rem))] max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden rounded-2xl border-stone-200 bg-white p-0 sm:max-w-2xl">
        <div className="shrink-0 px-5 pb-3 pt-5 pr-12 sm:px-6">
          <p className="mb-1.5 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-stone-500">
            <span className="text-rose-700" aria-hidden="true">✝</span> {eyebrow}
          </p>
          <DialogTitle className="truncate font-display text-2xl font-normal leading-tight text-stone-900">{title}</DialogTitle>
          <DialogDescription className="sr-only">Altera os dados e carrega em Guardar.</DialogDescription>
        </div>

        <Tabs defaultValue={tabs[0].id} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="h-auto shrink-0 justify-start gap-1 overflow-x-auto rounded-none border-b border-stone-200 bg-transparent px-3 py-0 sm:px-4">
            {tabs.map(tab => (
              <TabsTrigger key={tab.id} value={tab.id} className="min-h-11 rounded-none border-b-2 !border-transparent px-3 text-sm text-stone-500 data-[state=active]:!border-rose-700 data-[state=active]:bg-transparent data-[state=active]:text-stone-900 data-[state=active]:shadow-none">
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map(tab => (
            <TabsContent key={tab.id} value={tab.id} className="mt-0 min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
              {tab.content}
            </TabsContent>
          ))}
        </Tabs>

        <div className="flex shrink-0 items-center gap-2 border-t border-stone-200 bg-stone-50 px-3 py-3 sm:px-6">
          {onDelete && (
            <button type="button" onClick={onDelete} disabled={saving} aria-label={deleteLabel} className={`${button} !px-3 text-rose-700 hover:bg-rose-50`}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> <span className="max-sm:sr-only">{deleteLabel}</span>
            </button>
          )}
          <button type="button" onClick={onClose} disabled={saving} className={`${button} ml-auto border border-stone-200 bg-white text-stone-700 hover:bg-stone-100`}>Cancelar</button>
          <button type="button" onClick={onSave} disabled={saving || !canSave} className={`${button} bg-stone-900 px-6 text-white hover:bg-rose-700`}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Guardar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export type Visibility = "PRIVATE" | "NOT_LISTED" | "PUBLIC";

const VISIBILITY = [
  { value: "PRIVATE", label: "Privada", icon: Lock },
  { value: "NOT_LISTED", label: "Não listada", icon: Eye },
  { value: "PUBLIC", label: "Pública", icon: Globe },
] as const;

const choice = "cursor-pointer border border-stone-200 text-stone-600 transition-colors hover:bg-stone-50 has-[:checked]:bg-rose-50 has-[:checked]:font-semibold has-[:checked]:text-rose-700 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-rose-700 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60";

export function VisibilityPicker({ value, onChange, hints, disabled }: {
  value: Visibility;
  onChange: (value: Visibility) => void;
  hints: Record<Visibility, string>;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className={fieldLabel}>Quem pode ver</legend>
      <div className="grid grid-cols-3 gap-2">
        {VISIBILITY.map(({ value: option, label, icon: Icon }) => (
          <label key={option} className={`${choice} flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl px-2 text-center text-sm`}>
            <input type="radio" name="visibility" value={option} checked={value === option} onChange={() => onChange(option)} className="sr-only" />
            <Icon className="h-4 w-4" aria-hidden="true" /> {label}
          </label>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-stone-500">{hints[value]}</p>
    </fieldset>
  );
}

/** One-of choice as small pills, optionally with a colour dot. */
export function PillPicker({ label, name, value, options, onChange }: {
  label: string;
  name: string;
  value: string;
  options: Array<{ value: string; label: string; color?: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className={fieldLabel}>{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(option => (
          <label key={option.value} className={`${choice} inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm`}>
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="sr-only" />
            {option.color && <span aria-hidden="true" className="h-3 w-3 rounded-full border border-stone-300" style={{ backgroundColor: option.color }} />}
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function InviteForm({ value, onChange, onSubmit, busy, hint }: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  hint: string;
}) {
  return (
    <form onSubmit={event => { event.preventDefault(); if (value.trim() && !busy) onSubmit(); }}>
      <label htmlFor="invite-email" className={fieldLabel}>Convidar por email</label>
      <div className="flex gap-2">
        <input id="invite-email" type="email" value={value} onChange={event => onChange(event.target.value)} placeholder="nome@exemplo.pt" className="h-11 min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-3 text-base text-stone-900 outline-none focus:border-rose-700 sm:text-sm" />
        <button type="submit" disabled={busy || !value.trim()} className={`${button} bg-stone-900 text-white hover:bg-rose-700`}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Convidar
        </button>
      </div>
      <p className="mt-1.5 text-xs text-stone-500">{hint}</p>
    </form>
  );
}

export const iconButton = "inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50";

export function PersonRow({ name, detail, image, pending, children }: {
  name: string;
  detail: string;
  image?: string | null;
  pending?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      {image
        ? <img src={image} alt="" className={`h-10 w-10 shrink-0 rounded-full object-cover ${pending ? "opacity-50" : ""}`} />
        : <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-stone-100 text-sm font-semibold text-stone-600">{name.slice(0, 1).toUpperCase()}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-stone-900">{name}</span>
        <span className={`block truncate text-xs ${pending ? "text-amber-700" : "text-stone-500"}`}>{detail}</span>
      </span>
      {children}
    </li>
  );
}
