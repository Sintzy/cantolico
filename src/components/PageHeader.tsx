import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  /** Less space above, for pages that already have navigation there. */
  compact?: boolean;
}

/** Cabeçalho de página com a mesma linguagem visual das páginas públicas. */
export function PageHeader({ eyebrow, title, description, back, actions, compact }: PageHeaderProps) {
  return (
    <header className={`border-b border-stone-100 bg-white pb-8 ${compact ? 'pt-8' : 'pt-20'}`}>
      <div className="mx-auto max-w-screen-xl px-5">
        {back && (
          <Link
            href={back.href}
            className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-stone-500 transition-colors hover:text-stone-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {back.label}
          </Link>
        )}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-stone-500">
              <span className="text-rose-700" aria-hidden="true">✝</span>
              <span>{eyebrow}</span>
            </div>
            <h1 className="font-display text-3xl leading-tight text-stone-900 break-words sm:text-4xl">{title}</h1>
            {description && <div className="mt-2 max-w-xl text-sm text-stone-500">{description}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </div>
    </header>
  );
}

export default PageHeader;
