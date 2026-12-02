import type { LucideIcon } from 'lucide-react';

interface PanelProps {
  title?: string;
  icon?: LucideIcon;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** Cartão das páginas de administração. */
export function Panel({ title, icon: Icon, actions, className = '', children }: PanelProps) {
  return (
    <section className={`rounded-xl border border-stone-200 bg-white p-5 ${className}`}>
      {title && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-stone-900">
            {Icon && <Icon className="h-4 w-4 text-rose-700" aria-hidden="true" />}
            {title}
          </h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
