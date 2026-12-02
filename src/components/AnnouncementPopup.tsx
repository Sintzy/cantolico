'use client';

import { useState, useEffect } from 'react';
import { Bell, FileText, AlertCircle, AlertTriangle, Info, CheckCircle, HelpCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { trackEvent } from '@/lib/umami';

interface PopupBanner {
  id: string;
  title: string;
  message: string;
  type: 'ANNOUNCEMENT' | 'ALERT' | 'CHANGELOG' | 'WARNING' | 'REQUEST' | 'INFO' | 'SUCCESS' | 'ERROR';
  position: 'POPUP';
  priority: number;
}

const STORAGE_KEY = 'dismissedPopups';
const SESSION_KEY = 'closedPopups';

/** Never interrupt someone who is singing from a song page or following a Mass. */
function isStagePage(pathname: string) {
  const onSong = pathname.startsWith('/musics/') && !pathname.startsWith('/musics/create');
  return onSong || new URLSearchParams(window.location.search).has('massId');
}

function readIds(storage: () => Storage, key: string): Set<string> {
  try {
    return new Set<string>(JSON.parse(storage().getItem(key) || '[]'));
  } catch {
    return new Set();
  }
}

function addId(storage: () => Storage, key: string, id: string) {
  try {
    storage().setItem(key, JSON.stringify([...readIds(storage, key).add(id)]));
  } catch {
    // Storage can be unavailable (private mode); the popup then returns on reload.
  }
}

const getPopupStyles = (type: PopupBanner['type']) => {
  switch (type) {
    case 'ANNOUNCEMENT': return { icon: Bell,          accent: 'text-blue-600',   badge: 'bg-blue-100 text-blue-700'   };
    case 'ALERT':        return { icon: AlertCircle,   accent: 'text-red-600',    badge: 'bg-red-100 text-red-700'     };
    case 'CHANGELOG':    return { icon: FileText,      accent: 'text-purple-600', badge: 'bg-purple-100 text-purple-700' };
    case 'WARNING':      return { icon: AlertTriangle, accent: 'text-yellow-600', badge: 'bg-yellow-100 text-yellow-700' };
    case 'REQUEST':      return { icon: HelpCircle,    accent: 'text-orange-600', badge: 'bg-orange-100 text-orange-700' };
    case 'SUCCESS':      return { icon: CheckCircle,   accent: 'text-green-600',  badge: 'bg-green-100 text-green-700'  };
    default:             return { icon: Info,          accent: 'text-gray-600',   badge: 'bg-gray-100 text-gray-700'   };
  }
};

const typeLabels: Record<PopupBanner['type'], string> = {
  ANNOUNCEMENT: 'Anúncio',
  ALERT: 'Alerta',
  CHANGELOG: 'Novidades',
  WARNING: 'Aviso',
  REQUEST: 'Pedido',
  INFO: 'Informação',
  SUCCESS: 'Sucesso',
  ERROR: 'Erro',
};

function parseMessage(message: string): (string | React.ReactNode)[] {
  const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
  const parts: (string | React.ReactNode)[] = [];
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = linkRegex.exec(message)) !== null) {
    if (match.index > lastIndex) parts.push(message.substring(lastIndex, match.index));
    const [, text, url] = match;
    const isExternal = url.startsWith('http');
    parts.push(
      isExternal
        ? <a key={key++} href={url} target="_blank" rel="noopener noreferrer" className="underline font-semibold hover:opacity-75">{text}</a>
        : <Link key={key++} href={url} className="underline font-semibold hover:opacity-75">{text}</Link>
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < message.length) parts.push(message.substring(lastIndex));
  return parts;
}

export default function AnnouncementPopup() {
  const pathname = usePathname();
  const [popup, setPopup] = useState<PopupBanner | null>(null);
  const [closed, setClosed] = useState(false);
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    setAllowed(!isStagePage(pathname));
  }, [pathname]);

  useEffect(() => {
    const controller = new AbortController();
    const scheduleFetch = () => {
      const dismissed = readIds(() => localStorage, STORAGE_KEY);
      const closedNow = readIds(() => sessionStorage, SESSION_KEY);

      fetch('/api/banners/active?page=ALL', { signal: controller.signal })
        .then(r => r.ok ? r.json() : [])
        .then((banners: PopupBanner[]) => {
          const candidate = banners
            .filter(b => b.position === 'POPUP' && !dismissed.has(b.id) && !closedNow.has(b.id))
            .sort((a, b) => b.priority - a.priority)[0];

          if (candidate) setPopup(candidate);
        })
        // Announcements are optional; a failure must not interrupt the page.
        .catch(() => {});
    };

    if ('requestIdleCallback' in window) {
      const handle = window.requestIdleCallback(scheduleFetch, { timeout: 2000 });
      return () => {
        window.cancelIdleCallback(handle);
        controller.abort();
      };
    }
    const timeout = setTimeout(scheduleFetch, 400);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  const open = Boolean(popup) && allowed && !closed;

  useEffect(() => {
    if (open && popup) trackEvent('popup_shown', { popupId: popup.id, type: popup.type });
  }, [open, popup]);

  const dismiss = (permanent: boolean) => {
    if (!popup) return;
    if (permanent) addId(() => localStorage, STORAGE_KEY, popup.id);
    addId(() => sessionStorage, SESSION_KEY, popup.id);
    trackEvent('popup_dismissed', { popupId: popup.id, permanent });
    setClosed(true);
  };

  if (!popup) return null;

  const styles = getPopupStyles(popup.type);
  const Icon = styles.icon;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) dismiss(false); }}>
      <DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className={`p-2 rounded-lg ${styles.badge}`}>
              <Icon className={`h-5 w-5 ${styles.accent}`} />
            </div>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${styles.badge}`}>
              {typeLabels[popup.type]}
            </span>
          </div>
          <DialogTitle className="text-lg font-semibold leading-snug">{popup.title}</DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
          {parseMessage(popup.message)}
        </p>

        <div className="flex items-center justify-between pt-2 gap-3">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground text-xs h-8 px-3"
            onClick={() => dismiss(true)}
          >
            Não mostrar novamente
          </Button>
          <Button size="sm" onClick={() => dismiss(false)} className="h-8">
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
