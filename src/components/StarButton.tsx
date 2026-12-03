"use client";

import { useEffect, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { useSongStar } from '@/hooks/useStarStore';
import { trackEvent } from '@/lib/umami';

interface StarButtonProps {
  songId: string;
  className?: string;
  showCount?: boolean;
  size?: 'sm' | 'md' | 'lg';
  /** Pre-loaded values from the server. Omit anything that is not actually known. */
  initialStarCount?: number;
  initialIsStarred?: boolean;
}

const iconSizes = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6'
};

export default function StarButton({
  songId,
  className,
  showCount = true,
  size = 'md',
  initialStarCount,
  initialIsStarred
}: StarButtonProps) {
  const { starCount, isStarred, pending, failed, ready, signedIn, toggle, retry } = useSongStar(songId, {
    starCount: initialStarCount,
    isStarred: initialIsStarred,
  });
  const [isAnimating, setIsAnimating] = useState(false);
  const animationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (animationTimer.current) clearTimeout(animationTimer.current);
  }, []);

  const handleStar = async () => {
    if (!ready || pending) return;

    if (!signedIn) {
      trackEvent('song_star_login_required');
      toast.error('Precisas de fazer login para dares estrela às músicas');
      return;
    }

    if (isStarred === undefined) {
      retry();
      if (failed) toast.error('Não foi possível carregar os favoritos. A tentar novamente…');
      return;
    }

    setIsAnimating(true);

    try {
      const starred = await toggle();
      if (starred === true) {
        trackEvent('song_star_added');
        toast.success('⭐ Música adicionada aos favoritos!');
      } else if (starred === false) {
        trackEvent('song_star_removed');
        toast.success('Música removida dos favoritos');
      }
    } catch (error) {
      console.error('Error toggling star:', error);
      const message = error instanceof Error && !(error instanceof TypeError) ? error.message : null;
      trackEvent('song_star_failed', { reason: message || 'network_error' });
      toast.error(message || 'Erro ao atualizar o favorito');
    } finally {
      if (animationTimer.current) clearTimeout(animationTimer.current);
      animationTimer.current = setTimeout(() => setIsAnimating(false), 600);
    }
  };

  const countLabel = showCount && starCount !== undefined ? ` (${starCount} ${starCount === 1 ? 'estrela' : 'estrelas'})` : '';

  return (
    <Button
      type="button"
      variant={isStarred ? "default" : "outline"}
      size={size === 'md' ? 'default' : size}
      onClick={handleStar}
      aria-pressed={isStarred}
      aria-busy={pending || undefined}
      aria-label={`Favorito${countLabel}`}
      className={cn(
        "relative overflow-hidden transition-all duration-200 min-h-9",
        pending && "opacity-70",
        isStarred && "bg-yellow-500 hover:bg-yellow-600 text-white border-yellow-500",
        className
      )}
    >
      <span className="flex items-center gap-2" aria-hidden="true">
        <span className="relative">
          <Star
            className={cn(
              iconSizes[size],
              "transition-all duration-300",
              isStarred ? "fill-current" : "fill-none",
              isAnimating && "motion-safe:animate-pulse scale-110"
            )}
          />

          {/* Animação de particles quando dá star */}
          {isAnimating && isStarred && (
            <span className="absolute inset-0 pointer-events-none motion-reduce:hidden">
              {[...Array(3)].map((_, i) => (
                <span
                  key={i}
                  className="absolute top-1/2 left-1/2 w-1 h-1 bg-yellow-300 rounded-full animate-ping"
                  style={{
                    animationDelay: `${i * 100}ms`,
                    transform: `translate(-50%, -50%) translate(${(i - 1) * 8}px, ${Math.sin(i) * 8}px)`,
                  }}
                />
              ))}
            </span>
          )}
        </span>

        {showCount && (
          <span className={cn(
            "font-medium tabular-nums transition-all duration-200",
            isAnimating && "scale-110"
          )}>
            {starCount ?? '–'}
          </span>
        )}
      </span>

      {/* Efeito de ondas ao clicar */}
      {isAnimating && (
        <span className="absolute inset-0 -z-10 motion-reduce:hidden" aria-hidden="true">
          <span className="absolute inset-0 bg-yellow-200 rounded-md animate-ping opacity-25" />
          <span className="absolute inset-0 bg-yellow-100 rounded-md animate-ping opacity-20" style={{ animationDelay: '150ms' }} />
        </span>
      )}
    </Button>
  );
}
