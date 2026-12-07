import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Play, RotateCcw, Search } from 'lucide-react';
import { AccessTier, AudioType, ContentType, Genre, Narrator, TitleItem, WatchProgress } from '../types/cinema';
import { formatTimecode } from '../utils/formatters';
import { TitleCard } from './TitleCard';

export type SortOption = 'newest' | 'most-viewed' | 'weekly' | 'title-az';

interface CatalogViewProps {
  mode: 'movies' | 'series' | 'search' | 'mylist';
  titles: TitleItem[];
  narrators: Narrator[];
  weeklyViews?: Record<string, number>;
  myList: string[];
  progressMap: Record<string, WatchProgress>;
  searchQuery: string;
  initialGenre?: Genre | 'All';
  initialCountry?: string;
  initialYear?: string;
  initialSort?: SortOption;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  onSelectTitle: (item: TitleItem, autoPlay?: boolean) => void;
  onToggleMyList: (titleId: string) => void;
}

const GENRE_OPTIONS: (Genre | 'All')[] = [
  'All',
  'Action',
  'Drama',
  'Comedy',
  'Romance',
  'Horror',
  'Thriller',
  'Crime',
  'Sci-Fi',
];

const AUDIO_OPTIONS: (AudioType | 'All')[] = [
  'All',
  'Agasobanuye',
  'Original Audio',
  'Subtitled',
];

const PAGE_SIZE = 12;

export function CatalogView({
  mode,
  titles,
  narrators,
  weeklyViews = {},
  myList,
  progressMap,
  searchQuery,
  initialGenre = 'All',
  initialCountry = 'all',
  initialYear = 'all',
  initialSort = 'newest',
  onSearchChange,
  onClearSearch,
  onSelectTitle,
  onToggleMyList,
}: CatalogViewProps) {
  const [typeFilter, setTypeFilter] = useState<ContentType | 'all'>(
    mode === 'movies' ? 'movie' : mode === 'series' ? 'series' : 'all',
  );
  const [genreFilter, setGenreFilter] = useState<Genre | 'All'>(initialGenre);
  const [narratorFilter, setNarratorFilter] = useState<string>('all');
  const [audioFilter, setAudioFilter] = useState<AudioType | 'All'>('All');
  const [countryFilter, setCountryFilter] = useState<string>(initialCountry);
  const [yearFilter, setYearFilter] = useState<string>(initialYear);
  const [accessFilter, setAccessFilter] = useState<AccessTier | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortOption>(initialSort);
  const [page, setPage] = useState(1);
  const [extraLoaded, setExtraLoaded] = useState(0);

  const effectiveTypeFilter: ContentType | 'all' =
    mode === 'movies' ? 'movie' : mode === 'series' ? 'series' : typeFilter;

  const countryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const t of titles) {
      if (t.country?.trim()) set.add(t.country.trim());
    }
    return Array.from(set).sort();
  }, [titles]);

  const yearOptions = useMemo(() => {
    const set = new Set<number>();
    for (const t of titles) {
      if (t.year) set.add(t.year);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [titles]);

  const recentlyWatchedItems = useMemo(() => {
    if (mode !== 'mylist') return [];
    return Object.values(progressMap)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((entry) => {
        const title = titles.find((t) => t.id === entry.titleId);
        return title ? { title, progress: entry } : null;
      })
      .filter((x): x is { title: TitleItem; progress: WatchProgress } => Boolean(x))
      .slice(0, 8);
  }, [mode, progressMap, titles]);

  const filteredTitles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = titles.filter((item) => {
      if (mode === 'mylist' && !myList.includes(item.id)) return false;
      if (effectiveTypeFilter !== 'all' && item.type !== effectiveTypeFilter) return false;
      if (genreFilter !== 'All' && !item.genres.includes(genreFilter)) return false;
      if (narratorFilter !== 'all' && item.narratorId !== narratorFilter) return false;
      if (audioFilter !== 'All' && item.audioType !== audioFilter) return false;
      if (countryFilter !== 'all' && (item.country ?? '') !== countryFilter) return false;
      if (yearFilter !== 'all' && String(item.year) !== yearFilter) return false;
      if (accessFilter !== 'all' && (item.accessTier ?? 'public') !== accessFilter) return false;

      if (q) {
        const narratorName =
          narrators.find((n) => n.id === item.narratorId)?.name.toLowerCase() ?? '';
        const haystack = [
          item.title,
          item.originalTitle ?? '',
          item.synopsis,
          item.audioType,
          item.country ?? '',
          String(item.year),
          narratorName,
          ...item.genres,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'weekly') {
        const aWk = weeklyViews[a.id] ?? 0;
        const bWk = weeklyViews[b.id] ?? 0;
        if (bWk !== aWk) return bWk - aWk;
        return b.views - a.views;
      }
      if (sortBy === 'most-viewed') return b.views - a.views;
      if (sortBy === 'title-az') return a.title.localeCompare(b.title);
      return b.addedAt.localeCompare(a.addedAt) || b.year - a.year;
    });
  }, [
    titles,
    narrators,
    weeklyViews,
    myList,
    mode,
    effectiveTypeFilter,
    genreFilter,
    narratorFilter,
    audioFilter,
    countryFilter,
    yearFilter,
    accessFilter,
    searchQuery,
    sortBy,
  ]);

  const effectiveLimit = PAGE_SIZE + extraLoaded;
  const totalPages = Math.max(1, Math.ceil(filteredTitles.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const paginatedTitles = filteredTitles.slice(startIndex, startIndex + effectiveLimit);
  const hasMoreToLoad = startIndex + effectiveLimit < filteredTitles.length;

  useEffect(() => {
    setPage(1);
    setExtraLoaded(0);
  }, [
    mode,
    effectiveTypeFilter,
    genreFilter,
    narratorFilter,
    audioFilter,
    countryFilter,
    yearFilter,
    accessFilter,
    searchQuery,
    sortBy,
  ]);

  const heading =
    searchQuery.trim()
      ? `Search results for "${searchQuery.trim()}"`
      : mode === 'movies'
        ? 'Movies in Kinyarwanda'
        : mode === 'series'
          ? 'Series & Seasons'
          : mode === 'mylist'
            ? 'My Saved List & Watch History'
            : 'Search & Filter Catalog';

  const resetAllFilters = () => {
    setTypeFilter('all');
    setGenreFilter('All');
    setNarratorFilter('all');
    setAudioFilter('All');
    setCountryFilter('all');
    setYearFilter('all');
    setAccessFilter('all');
    setSortBy('newest');
    setPage(1);
    setExtraLoaded(0);
    if (searchQuery) onClearSearch();
  };

  return (
    <div className="min-h-screen bg-[#09090B] pb-16">
      <div className="mx-auto max-w-[1440px] px-4 pt-8 sm:px-6 lg:px-10">
        {/* Page Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              {heading}
            </h1>
            <p className="mt-1 text-sm text-zinc-400 tabular-nums">
              {filteredTitles.length} {filteredTitles.length === 1 ? 'title' : 'titles'} found
            </p>
          </div>

          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Filters</span>
          </button>
        </div>

        {/* Dedicated Search Input when on Search view */}
        {mode === 'search' && (
          <div className="mt-5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search by movie title, series, interpreter, genre, country, or year..."
                className="h-12 w-full rounded-xl border border-white/15 bg-[#121216] pr-4 pl-11 text-sm text-white placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Recently Watched Quick Bar on My List */}
        {mode === 'mylist' && recentlyWatchedItems.length > 0 && (
          <section className="mt-6 rounded-2xl border border-white/10 bg-[#121216] p-5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-red-400" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-white">Recently Watched</h2>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {recentlyWatchedItems.map(({ title, progress }) => {
                const pct =
                  progress.durationSeconds > 0
                    ? Math.min(100, Math.round((progress.currentTimeSeconds / progress.durationSeconds) * 100))
                    : 0;
                return (
                  <button
                    key={title.id}
                    type="button"
                    onClick={() => onSelectTitle(title, true)}
                    className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-left transition-colors hover:border-red-500/50"
                  >
                    <div>
                      <p className="font-display truncate text-sm font-bold text-white">
                        {title.title}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                        {progress.episodeNumber
                          ? `S${progress.seasonNumber ?? 1} E${progress.episodeNumber} · `
                          : ''}
                        Paused at {formatTimecode(progress.currentTimeSeconds)}
                      </p>
                    </div>
                    <div className="mt-3 space-y-2">
                      <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                        <div className="h-full bg-red-600" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-400">
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        Resume
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Genre Filter Buttons */}
        <div className="mt-6 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by genre">
          {GENRE_OPTIONS.map((genre) => {
            const active = genreFilter === genre;
            return (
              <button
                key={genre}
                type="button"
                onClick={() => setGenreFilter(genre)}
                className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'border border-white/10 bg-[#121216] text-zinc-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {genre}
              </button>
            );
          })}
        </div>

        {/* Secondary Filter Bar */}
        <div className="mt-4 grid gap-3 rounded-xl border border-white/10 bg-[#121216] p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7">
          {(mode === 'search' || mode === 'mylist') && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-zinc-400">Format</span>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as ContentType | 'all')}
                className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
              >
                <option value="all">All Movies & Series</option>
                <option value="movie">Movies Only</option>
                <option value="series">Series Only</option>
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Interpreter</span>
            <select
              value={narratorFilter}
              onChange={(e) => setNarratorFilter(e.target.value)}
              className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
            >
              <option value="all">All Interpreters</option>
              {narrators.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Language / Audio</span>
            <select
              value={audioFilter}
              onChange={(e) => setAudioFilter(e.target.value as AudioType | 'All')}
              className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
            >
              {AUDIO_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === 'All' ? 'All Audio Types' : opt}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Country</span>
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
            >
              <option value="all">All Countries</option>
              {countryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Release Year</span>
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
            >
              <option value="all">All Years</option>
              {yearOptions.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Access</span>
            <select
              value={accessFilter}
              onChange={(e) => setAccessFilter(e.target.value as AccessTier | 'all')}
              className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
            >
              <option value="all">All Access Levels</option>
              <option value="public">Public (Free)</option>
              <option value="vip">VIP Only</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-zinc-400">Sort By</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
            >
              <option value="newest">Newest Releases</option>
              <option value="weekly">Top This Week</option>
              <option value="most-viewed">Most Viewed</option>
              <option value="title-az">Title (A–Z)</option>
            </select>
          </label>
        </div>

        {/* Results Grid */}
        {paginatedTitles.length > 0 ? (
          <>
            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {paginatedTitles.map((item) => (
                <TitleCard
                  key={item.id}
                  item={item}
                  narrators={narrators}
                  inMyList={myList.includes(item.id)}
                  progress={progressMap[item.id]}
                  onSelect={(t) => onSelectTitle(t, false)}
                  onWatch={(t) => onSelectTitle(t, true)}
                  onToggleList={onToggleMyList}
                />
              ))}
            </div>

            {(hasMoreToLoad || totalPages > 1) && (
              <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
                {hasMoreToLoad && (
                  <button
                    type="button"
                    onClick={() => setExtraLoaded((prev) => prev + PAGE_SIZE)}
                    className="inline-flex min-h-[42px] items-center rounded-lg bg-red-600 px-6 text-xs font-semibold text-white transition-colors hover:bg-red-500"
                  >
                    Load More ({filteredTitles.length - (startIndex + effectiveLimit)} remaining)
                  </button>
                )}

                {totalPages > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => {
                        setExtraLoaded(0);
                        setPage((p) => Math.max(1, p - 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/15 bg-[#121216] px-4 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Previous</span>
                    </button>

                    <span className="text-xs font-medium text-zinc-400 tabular-nums">
                      Page {safePage} of {totalPages}
                    </span>

                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => {
                        setExtraLoaded(0);
                        setPage((p) => Math.min(totalPages, p + 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/15 bg-[#121216] px-4 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-40"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="mt-12 rounded-2xl border border-white/10 bg-[#121216] p-10 text-center">
            <h2 className="font-display text-lg font-bold text-white">
              No matching titles found
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-400">
              {mode === 'mylist'
                ? 'Your saved list is currently empty or filtered out. Add movies and series using the + My List button.'
                : 'Try adjusting your genre, interpreter, country, year, or access filters.'}
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-5 inline-flex min-h-[42px] items-center rounded-lg bg-red-600 px-5 text-xs font-semibold text-white hover:bg-red-500"
            >
              Show All Titles
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
