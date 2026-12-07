import { useMemo, useState } from 'react';
import { ArrowLeft, Play, Search } from 'lucide-react';
import { Genre, Narrator, TitleItem, WatchProgress } from '../types/cinema';
import { formatViews } from '../utils/formatters';
import { MediaArtwork } from './MediaArtwork';
import { TitleCard } from './TitleCard';

interface NarratorsViewProps {
  narrators: Narrator[];
  titles: TitleItem[];
  selectedNarratorId: string | null;
  myList: string[];
  progressMap: Record<string, WatchProgress>;
  onSelectNarrator: (narratorId: string | null) => void;
  onSelectTitle: (item: TitleItem, autoPlay?: boolean) => void;
  onToggleMyList: (titleId: string) => void;
}

export function NarratorsView({
  narrators,
  titles,
  selectedNarratorId,
  myList,
  progressMap,
  onSelectNarrator,
  onSelectTitle,
  onToggleMyList,
}: NarratorsViewProps) {
  const [genreFilter, setGenreFilter] = useState<Genre | 'All'>('All');
  const [profileQuery, setProfileQuery] = useState('');
  const [profileFormat, setProfileFormat] = useState<'all' | 'movie' | 'series'>('all');
  const [profileSort, setProfileSort] = useState<'newest' | 'most-viewed' | 'title-az'>('newest');
  const [directoryQuery, setDirectoryQuery] = useState('');

  const activeNarrator = useMemo(
    () => narrators.find((n) => n.id === selectedNarratorId) ?? null,
    [narrators, selectedNarratorId],
  );

  const narratorTitles = useMemo(() => {
    if (!activeNarrator) return [];
    const q = profileQuery.trim().toLowerCase();
    return titles
      .filter((t) => {
        if (t.narratorId !== activeNarrator.id) return false;
        if (genreFilter !== 'All' && !t.genres.includes(genreFilter)) return false;
        if (profileFormat !== 'all' && t.type !== profileFormat) return false;
        if (q) {
          const hay = [t.title, t.country ?? '', String(t.year), ...t.genres].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (profileSort === 'most-viewed') return b.views - a.views;
        if (profileSort === 'title-az') return a.title.localeCompare(b.title);
        return b.year - a.year || b.views - a.views;
      });
  }, [titles, activeNarrator, genreFilter, profileQuery, profileFormat, profileSort]);

  const filteredDirectory = useMemo(() => {
    const q = directoryQuery.trim().toLowerCase();
    if (!q) return narrators;
    return narrators.filter((n) =>
      [n.name, n.handle, n.tagline, n.bio, ...n.specialtyGenres]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [narrators, directoryQuery]);

  if (activeNarrator) {
    const allByNarrator = titles.filter((t) => t.narratorId === activeNarrator.id);
    const totalViews = allByNarrator.reduce((sum, t) => sum + t.views, 0);
    const latestRelease = [...allByNarrator].sort((a, b) => b.year - a.year)[0];

    return (
      <div className="min-h-screen bg-[#09090B] pb-16">
        <div className="mx-auto max-w-[1440px] px-4 pt-6 sm:px-6 lg:px-10">
          <button
            type="button"
            onClick={() => {
              setGenreFilter('All');
              setProfileQuery('');
              setProfileFormat('all');
              setProfileSort('newest');
              onSelectNarrator(null);
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/10 bg-[#141418] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>All Interpreters</span>
          </button>

          {/* Interpreter Profile Header */}
          <section className="mt-6 grid gap-6 rounded-2xl border border-white/10 bg-[#121216] p-6 sm:p-8 lg:grid-cols-[auto_1fr] lg:items-center lg:gap-8">
            <div className="h-28 w-28 overflow-hidden rounded-2xl border border-white/15 sm:h-36 sm:w-36">
              <MediaArtwork
                src={activeNarrator.avatarUrl}
                alt={activeNarrator.name}
                artStyle={activeNarrator.avatarPreset}
              />
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold text-red-400">
                Kinyarwanda Interpreter · {activeNarrator.handle}
              </p>
              <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                {activeNarrator.name}
              </h1>
              <p className="mt-1 text-sm font-medium text-zinc-300">
                {activeNarrator.tagline}
              </p>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-zinc-400">
                {activeNarrator.bio}
              </p>

              {activeNarrator.featuredQuote && (
                <p className="mt-3 text-sm italic text-zinc-300">
                  “{activeNarrator.featuredQuote}”
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/10 pt-4 text-xs font-medium text-zinc-300 tabular-nums sm:text-sm">
                <span>
                  <strong className="text-white">{allByNarrator.length}</strong> Catalog Titles
                </span>
                <span aria-hidden="true" className="text-zinc-600">·</span>
                <span>
                  <strong className="text-white">{formatViews(totalViews)}</strong> Tracked Views
                </span>

                {latestRelease && (
                  <button
                    type="button"
                    onClick={() => onSelectTitle(latestRelease, true)}
                    className="ml-auto inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-500"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Play Latest: {latestRelease.title}</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Filter & Search within Interpreter's Filmography */}
          <div className="mt-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-display text-xl font-bold text-white">
                Filmography by {activeNarrator.name} ({narratorTitles.length})
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', ...activeNarrator.specialtyGenres] as (Genre | 'All')[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGenreFilter(g)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                      genreFilter === g
                        ? 'bg-red-600 text-white'
                        : 'border border-white/10 bg-[#121216] text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 rounded-xl border border-white/10 bg-[#121216] p-3.5 sm:grid-cols-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={profileQuery}
                  onChange={(e) => setProfileQuery(e.target.value)}
                  placeholder={`Search ${activeNarrator.name}'s titles...`}
                  className="h-10 w-full rounded-lg border border-white/15 bg-[#09090B] pr-3 pl-9 text-xs text-white placeholder:text-zinc-500 focus:border-red-600 focus:outline-none sm:text-sm"
                />
              </div>

              <select
                value={profileFormat}
                onChange={(e) => setProfileFormat(e.target.value as 'all' | 'movie' | 'series')}
                aria-label="Filter by format"
                className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white focus:border-red-600 focus:outline-none sm:text-sm"
              >
                <option value="all">All Movies & Series</option>
                <option value="movie">Movies Only</option>
                <option value="series">Series Only</option>
              </select>

              <select
                value={profileSort}
                onChange={(e) =>
                  setProfileSort(e.target.value as 'newest' | 'most-viewed' | 'title-az')
                }
                aria-label="Sort filmography"
                className="h-10 rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white focus:border-red-600 focus:outline-none sm:text-sm"
              >
                <option value="newest">Newest Releases</option>
                <option value="most-viewed">Most Viewed</option>
                <option value="title-az">Title (A–Z)</option>
              </select>
            </div>
          </div>

          {narratorTitles.length > 0 ? (
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {narratorTitles.map((item) => (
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
          ) : (
            <div className="mt-6 rounded-xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
              No titles match your filters for {activeNarrator.name}.
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] pb-16">
      <div className="mx-auto max-w-[1440px] px-4 pt-8 sm:px-6 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              Kinyarwanda Interpreters
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-zinc-400">
              Explore Rwanda’s signature Agasobanuye storytellers. Select any interpreter to view their complete catalog of movies and series.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={directoryQuery}
              onChange={(e) => setDirectoryQuery(e.target.value)}
              placeholder="Filter interpreters..."
              className="h-10 w-full rounded-lg border border-white/15 bg-[#121216] pr-3 pl-9 text-sm text-white placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredDirectory.map((narrator) => {
            const count = titles.filter((t) => t.narratorId === narrator.id).length;
            const streams = titles
              .filter((t) => t.narratorId === narrator.id)
              .reduce((acc, t) => acc + t.views, 0);

            return (
              <button
                key={narrator.id}
                type="button"
                onClick={() => onSelectNarrator(narrator.id)}
                className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5 text-left transition-colors hover:border-red-500/50 hover:bg-[#16161c]"
              >
                <div>
                  <div className="flex items-center gap-4">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-white/15">
                      <MediaArtwork
                        src={narrator.avatarUrl}
                        alt={narrator.name}
                        artStyle={narrator.avatarPreset}
                      />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display truncate text-lg font-bold text-white transition-colors group-hover:text-red-400">
                        {narrator.name}
                      </h2>
                      <p className="truncate text-xs text-zinc-400">{narrator.tagline}</p>
                      <p className="mt-1 truncate text-xs font-medium text-zinc-500">
                        {narrator.specialtyGenres.join(' · ')}
                      </p>
                    </div>
                  </div>

                  <p className="mt-4 line-clamp-2 text-xs leading-relaxed text-zinc-400 sm:text-sm">
                    {narrator.bio}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3.5 text-xs text-zinc-300 tabular-nums">
                  <span>
                    <strong className="text-white">{count}</strong> Titles
                    <span aria-hidden="true"> · </span>
                    <strong className="text-white">{formatViews(streams)}</strong> Views
                  </span>
                  <span className="font-semibold text-red-400 group-hover:underline">
                    View Catalog
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
