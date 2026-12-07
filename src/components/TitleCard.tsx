import { Check, Crown, Play, Plus } from 'lucide-react';
import { Narrator, TitleItem, WatchProgress } from '../types/cinema';
import { formatDuration, getEpisodeCount, getNarratorById } from '../utils/formatters';
import { MediaArtwork } from './MediaArtwork';

interface TitleCardProps {
  item: TitleItem;
  narrators: Narrator[];
  inMyList: boolean;
  progress?: WatchProgress;
  onSelect: (item: TitleItem) => void;
  onWatch: (item: TitleItem) => void;
  onToggleList: (titleId: string) => void;
  compact?: boolean;
}

export function TitleCard({
  item,
  narrators,
  inMyList,
  progress,
  onSelect,
  onWatch,
  onToggleList,
  compact = false,
}: TitleCardProps) {
  const narrator = getNarratorById(narrators, item.narratorId);
  const progressRatio =
    progress && progress.durationSeconds > 0
      ? Math.min(100, Math.max(4, Math.round((progress.currentTimeSeconds / progress.durationSeconds) * 100)))
      : 0;

  const secondaryInfo =
    item.type === 'series'
      ? `${item.seasons?.length ?? 1}S · ${getEpisodeCount(item)} Ep`
      : formatDuration(item.durationMinutes);

  const isVip = item.accessTier === 'vip';

  return (
    <article
      className={`group relative flex shrink-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[#121216] transition-transform duration-200 ease-out hover:-translate-y-0.5 hover:border-white/25 ${
        compact ? 'w-[168px] sm:w-[192px]' : 'w-full'
      }`}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-900">
        <button
          type="button"
          onClick={() => onSelect(item)}
          aria-label={`Open details for ${item.title}`}
          className="block h-full w-full text-left focus-visible:outline-none"
        >
          <MediaArtwork
            src={item.posterUrl}
            alt={`${item.title} poster`}
            artStyle={item.posterArtStyle}
            titleText={item.posterUrl ? undefined : item.title}
            subtitleText={item.posterUrl ? undefined : narrator?.name ?? item.audioType}
            className="transition-transform duration-300 ease-out group-hover:scale-[1.04]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/35 to-transparent"
          />
        </button>

        {/* Action controls revealed cleanly on hover / focus-within */}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex items-center justify-between px-3 opacity-100 transition-opacity duration-200 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onWatch(item);
            }}
            className="pointer-events-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-red-500 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>Watch</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleList(item.id);
            }}
            aria-label={inMyList ? `Remove ${item.title} from My List` : `Add ${item.title} to My List`}
            className="pointer-events-auto inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-white/20 bg-black/75 text-white backdrop-blur-sm transition-colors hover:border-white/40 hover:bg-zinc-900"
          >
            {inMyList ? (
              <Check className="h-4 w-4 text-red-400" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Watch progress bar if user has started watching */}
        {progressRatio > 0 && (
          <div className="absolute inset-x-0 bottom-0 z-20 h-1 bg-white/15">
            <div
              className="h-full bg-red-600"
              style={{ width: `${progressRatio}%` }}
            />
          </div>
        )}
      </div>

      {/* Unboxed clean typographic metadata (no fake numeric ratings) */}
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="flex flex-1 flex-col justify-between p-3 text-left"
      >
        <div>
          <h3 className="font-display line-clamp-1 text-sm font-semibold text-zinc-100 transition-colors group-hover:text-white sm:text-[15px]">
            {item.title}
          </h3>
          <p className="mt-1 flex items-center gap-1 truncate text-xs text-zinc-400 tabular-nums">
            <span>{item.year}</span>
            <span aria-hidden="true">·</span>
            <span>{secondaryInfo}</span>
            {isVip && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-amber-300">
                  <Crown className="h-3 w-3" aria-hidden="true" />
                  VIP
                </span>
              </>
            )}
          </p>
        </div>

        <p className="mt-1.5 truncate text-xs font-medium text-zinc-400">
          {narrator ? (
            <span className="text-red-400">{narrator.name}</span>
          ) : (
            <span>{item.audioType}</span>
          )}
          <span aria-hidden="true"> · </span>
          <span>{item.genres[0]}</span>
        </p>
      </button>
    </article>
  );
}
