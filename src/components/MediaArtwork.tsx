import { useEffect, useState } from 'react';
import { Film } from 'lucide-react';
import { PosterArtStyle } from '../types/cinema';
import { getMediaBlobUrl, isIdbMediaUri } from '../utils/mediaStorage';

interface MediaArtworkProps {
  src?: string;
  alt: string;
  artStyle?: PosterArtStyle;
  titleText?: string;
  subtitleText?: string;
  className?: string;
  priority?: boolean;
}

const ART_PALETTES: Record<
  PosterArtStyle,
  { bg: string; glow: string; accent: string; secondary: string }
> = {
  'noir-crimson': {
    bg: 'from-[#1a070b] via-[#0e0a0d] to-[#08080a]',
    glow: 'rgba(220, 38, 38, 0.34)',
    accent: '#dc2626',
    secondary: '#7f1d1d',
  },
  'emerald-ridge': {
    bg: 'from-[#071a14] via-[#0b1311] to-[#08080a]',
    glow: 'rgba(16, 185, 129, 0.25)',
    accent: '#10b981',
    secondary: '#064e3b',
  },
  'amber-desert': {
    bg: 'from-[#1c1207] via-[#130e09] to-[#09090b]',
    glow: 'rgba(245, 158, 11, 0.28)',
    accent: '#f59e0b',
    secondary: '#78350f',
  },
  'midnight-steel': {
    bg: 'from-[#0b1320] via-[#0d1017] to-[#08090c]',
    glow: 'rgba(59, 130, 246, 0.24)',
    accent: '#60a5fa',
    secondary: '#1e3a8a',
  },
  'indigo-street': {
    bg: 'from-[#120e24] via-[#100d1a] to-[#09090b]',
    glow: 'rgba(129, 140, 248, 0.26)',
    accent: '#818cf8',
    secondary: '#312e81',
  },
  'ember-horror': {
    bg: 'from-[#1a0808] via-[#100909] to-[#070709]',
    glow: 'rgba(185, 28, 28, 0.32)',
    accent: '#ef4444',
    secondary: '#450a0a',
  },
};

export function MediaArtwork({
  src,
  alt,
  artStyle = 'noir-crimson',
  titleText,
  subtitleText,
  className = '',
  priority = false,
}: MediaArtworkProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(
    src && !isIdbMediaUri(src) ? src : undefined,
  );
  const palette = ART_PALETTES[artStyle] || ART_PALETTES['noir-crimson'];

  useEffect(() => {
    setImgFailed(false);
    if (!src) {
      setResolvedSrc(undefined);
      return;
    }
    if (!isIdbMediaUri(src)) {
      setResolvedSrc(src);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    getMediaBlobUrl(src)
      .then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setResolvedSrc(url ?? undefined);
      })
      .catch(() => {
        if (active) setResolvedSrc(undefined);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (resolvedSrc && !imgFailed) {
    return (
      <img
        src={resolvedSrc}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt}
      className={`relative h-full w-full overflow-hidden bg-gradient-to-br ${palette.bg} ${className}`}
    >
      {/* Bespoke geometric cinema lighting artwork */}
      <svg
        viewBox="0 0 400 533"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={`glow-${artStyle}`} cx="50%" cy="32%" r="65%">
            <stop offset="0%" stopColor={palette.glow} />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
        </defs>
        <rect width="400" height="533" fill={`url(#glow-${artStyle})`} />
        <circle
          cx="200"
          cy="170"
          r="118"
          fill="none"
          stroke={palette.accent}
          strokeOpacity="0.22"
          strokeWidth="1"
        />
        <circle
          cx="200"
          cy="170"
          r="165"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.06"
          strokeWidth="1"
        />
        <path
          d="M0 370 L145 275 L255 340 L400 245 L400 533 L0 533 Z"
          fill={palette.secondary}
          fillOpacity="0.28"
        />
        <path
          d="M0 420 L110 355 L230 405 L330 330 L400 375 L400 533 L0 533 Z"
          fill="#050507"
          fillOpacity="0.65"
        />
        <line
          x1="36"
          y1="36"
          x2="364"
          y2="36"
          stroke="#ffffff"
          strokeOpacity="0.09"
          strokeWidth="1"
        />
      </svg>

      <div className="relative z-10 flex h-full flex-col justify-between p-4">
        <div className="flex items-center justify-between text-[11px] font-medium tracking-wider text-zinc-400">
          <span>KEGAFILMS</span>
          <Film className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
        </div>

        {titleText && (
          <div className="mt-auto pb-8">
            {subtitleText && (
              <p className="mb-1 truncate text-[11px] font-medium text-zinc-300/80">
                {subtitleText}
              </p>
            )}
            <p className="font-display line-clamp-3 text-lg font-bold leading-tight tracking-tight text-white">
              {titleText}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
