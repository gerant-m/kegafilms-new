import { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Crown, Info, Play, Plus } from 'lucide-react';
import { Narrator, TitleItem } from '../types/cinema';
import { formatDuration, getEpisodeCount, getNarratorById } from '../utils/formatters';
import { MediaArtwork } from './MediaArtwork';

interface HeroBannerProps {
  spotlights: TitleItem[];
  narrators: Narrator[];
  myList: string[];
  onWatch: (item: TitleItem) => void;
  onDetails: (item: TitleItem) => void;
  onToggleList: (titleId: string) => void;
  onSelectNarrator: (narratorId: string) => void;
}

export function HeroBanner({
  spotlights,
  narrators,
  myList,
  onWatch,
  onDetails,
  onToggleList,
  onSelectNarrator,
}: HeroBannerProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  if (spotlights.length === 0) return null;

  const safeIndex = activeIndex % spotlights.length;
  const current = spotlights[safeIndex];
  const narrator = getNarratorById(narrators, current.narratorId);
  const inMyList = myList.includes(current.id);
  const isVip = current.accessTier === 'vip';

  const runtimeOrEpisodes =
    current.type === 'series'
      ? `${current.seasons?.length ?? 1} Seasons · ${getEpisodeCount(current)} Episodes`
      : formatDuration(current.durationMinutes);

  return (
    <section
      aria-label="Featured spotlight"
      className="relative overflow-hidden border-b border-white/10 bg-[#09090B]"
    >
      <div className="relative min-h-[500px] w-full sm:min-h-[560px] lg:min-h-[620px]">
        <MediaArtwork
          src={current.backdropUrl ?? current.posterUrl}
          alt={`${current.title} backdrop`}
          artStyle={current.posterArtStyle}
          priority
          className="absolute inset-0 h-full w-full object-cover object-center"
        />

        {/* Cinema Scrim Layers for >= 4.5:1 legibility */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#09090B] via-[#09090B]/75 to-[#09090B]/20"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-transparent to-[#09090B]/45"
        />

        {/* Foreground Content */}
        <div className="relative z-10 mx-auto flex min-h-[500px] max-w-[1440px] flex-col justify-end px-4 pt-16 pb-10 sm:min-h-[560px] sm:px-6 sm:pb-14 lg:min-h-[620px] lg:px-10">
          <div className="max-w-2xl">
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-red-400">
              <span>{current.type === 'series' ? 'Featured Series' : 'Spotlight Feature'}</span>
              <span aria-hidden="true">·</span>
              <span>{current.audioType}</span>
              {isVip && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                    VIP
                  </span>
                </>
              )}
            </p>

            <h1
              style={{ textWrap: 'balance' }}
              className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl"
            >
              {current.title}
            </h1>

            {/* Unboxed Metadata Line */}
            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-zinc-300 tabular-nums sm:text-sm">
              <span>{current.year}</span>
              {current.country && (
                <>
                  <span aria-hidden="true" className="text-zinc-500">·</span>
                  <span>{current.country}</span>
                </>
              )}
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span>{runtimeOrEpisodes}</span>
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span>{current.maturityRating}</span>
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span>{current.genres.slice(0, 2).join(' / ')}</span>
              {narrator && (
                <>
                  <span aria-hidden="true" className="text-zinc-500">·</span>
                  <button
                    type="button"
                    onClick={() => onSelectNarrator(narrator.id)}
                    className="font-semibold text-red-400 underline-offset-4 hover:underline"
                  >
                    Interpreted by {narrator.name}
                  </button>
                </>
              )}
            </div>

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
              {current.synopsis}
            </p>

            {/* Primary CTA + Secondary Actions */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onWatch(current)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition-colors duration-150 hover:bg-red-500 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Watch Now</span>
              </button>

              <button
                type="button"
                onClick={() => onDetails(current)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors duration-150 hover:bg-white/20 whitespace-nowrap shrink-0"
              >
                <Info className="h-4 w-4" aria-hidden="true" />
                <span>More Info</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleList(current.id)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  inMyList
                    ? 'border-red-500/50 bg-red-600/20 text-red-200 hover:bg-red-600/30'
                    : 'border-white/20 bg-black/50 text-zinc-200 hover:bg-white/10'
                }`}
              >
                {inMyList ? (
                  <Check className="h-4 w-4 text-red-400" aria-hidden="true" />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{inMyList ? 'In My List' : '+ My List'}</span>
              </button>
            </div>
          </div>

          {/* Spotlight Pagination Controls */}
          {spotlights.length > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-white/10 pt-4">
              <div className="flex items-center gap-2">
                {spotlights.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Spotlight ${item.title}`}
                    className={`h-1.5 rounded-full transition-all duration-200 ${
                      idx === safeIndex
                        ? 'w-8 bg-red-600'
                        : 'w-3 bg-white/25 hover:bg-white/45'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setActiveIndex((prev) => (prev - 1 + spotlights.length) % spotlights.length)
                  }
                  aria-label="Previous spotlight"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/60 text-zinc-200 hover:bg-white/10"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveIndex((prev) => (prev + 1) % spotlights.length)}
                  aria-label="Next spotlight"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-black/60 text-zinc-200 hover:bg-white/10"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
