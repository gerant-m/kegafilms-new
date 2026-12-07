import { ReactNode, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface CarouselRowProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  children: ReactNode;
}

export function CarouselRow({
  title,
  subtitle,
  actionLabel,
  onAction,
  children,
}: CarouselRowProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);

  const scrollTrack = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(300, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section className="py-6 sm:py-8">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-2xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-zinc-400 sm:text-sm">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actionLabel && onAction && (
              <button
                type="button"
                onClick={onAction}
                className="mr-1 text-xs font-semibold text-red-400 transition-colors hover:text-red-300 sm:text-sm whitespace-nowrap"
              >
                {actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => scrollTrack('left')}
              aria-label={`Scroll ${title} left`}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141418] text-zinc-300 transition-colors hover:border-white/25 hover:text-white sm:inline-flex"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollTrack('right')}
              aria-label={`Scroll ${title} right`}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141418] text-zinc-300 transition-colors hover:border-white/25 hover:text-white sm:inline-flex"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          ref={trackRef}
          className="no-scrollbar flex gap-3.5 overflow-x-auto pb-2 sm:gap-4"
        >
          {children}
        </div>
      </div>
    </section>
  );
}
