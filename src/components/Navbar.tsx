import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Crown, Film, Menu, Search, Tv, User, X } from 'lucide-react';
import type { AppNotification, Genre, Narrator, SafeUser, TitleItem } from '../types/cinema';
import { MediaArtwork } from './MediaArtwork';

export type AppView =
  | 'home'
  | 'movies'
  | 'series'
  | 'narrators'
  | 'search'
  | 'mylist'
  | 'vip'
  | 'auth'
  | 'watch'
  | 'admin';

interface NavbarProps {
  activeView: AppView;
  searchQuery: string;
  user: SafeUser | null;
  titles: TitleItem[];
  narrators: Narrator[];
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  onNavigate: (view: AppView) => void;
  onSearchChange: (q: string) => void;
  onSelectTitle: (item: TitleItem, autoPlay?: boolean) => void;
  onSelectNarrator: (narratorId: string) => void;
  onSelectGenre: (genre: Genre) => void;
  onSelectCountry: (country: string) => void;
  onMarkNotificationsRead: (ids?: string[]) => void;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'movies', label: 'Movies' },
  { id: 'series', label: 'Series' },
  { id: 'narrators', label: 'Interpreters' },
  { id: 'search', label: 'Search' },
  { id: 'mylist', label: 'My List' },
  { id: 'vip', label: 'VIP' },
];

const GENRE_LIST: Genre[] = [
  'Action',
  'Drama',
  'Comedy',
  'Romance',
  'Horror',
  'Thriller',
  'Crime',
  'Sci-Fi',
];

export function Navbar({
  activeView,
  searchQuery,
  user,
  titles,
  narrators,
  notifications,
  unreadNotificationsCount,
  onNavigate,
  onSearchChange,
  onSelectTitle,
  onSelectNarrator,
  onSelectGenre,
  onSelectCountry,
  onMarkNotificationsRead,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(e.target as Node)
      ) {
        setNotifOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const suggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { titles: [] as TitleItem[], narrators: [] as Narrator[], genres: [] as Genre[], countries: [] as string[] };

    const matchingTitles = titles
      .filter((t) => {
        const narratorName = narrators.find((n) => n.id === t.narratorId)?.name ?? '';
        return [t.title, t.originalTitle ?? '', t.country ?? '', String(t.year), narratorName, ...t.genres]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 5);

    const matchingNarrators = narrators
      .filter((n) => n.name.toLowerCase().includes(q) || n.handle.toLowerCase().includes(q))
      .slice(0, 2);

    const matchingGenres = GENRE_LIST.filter((g) => g.toLowerCase().includes(q)).slice(0, 2);

    const countries = Array.from(
      new Set(titles.map((t) => t.country?.trim()).filter((c): c is string => Boolean(c))),
    );
    const matchingCountries = countries.filter((c) => c.toLowerCase().includes(q)).slice(0, 2);

    return {
      titles: matchingTitles,
      narrators: matchingNarrators,
      genres: matchingGenres,
      countries: matchingCountries,
    };
  }, [searchQuery, titles, narrators]);

  const hasAnySuggestion =
    suggestions.titles.length > 0 ||
    suggestions.narrators.length > 0 ||
    suggestions.genres.length > 0 ||
    suggestions.countries.length > 0;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#09090B]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:gap-6 lg:px-10">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            onNavigate('home');
            setMobileMenuOpen(false);
          }}
          className="font-display shrink-0 whitespace-nowrap text-xl font-extrabold tracking-tight text-white transition-opacity hover:opacity-90 sm:text-2xl"
        >
          KEGA<span className="text-red-600">FILMS</span>
        </button>

        {/* Zone 2: Single-line Public Navigation */}
        <nav aria-label="Primary" className="hidden items-center gap-5 xl:gap-6 lg:flex">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            const isVip = item.id === 'vip';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap py-1 text-sm font-medium transition-colors ${
                  isActive
                    ? 'text-white'
                    : isVip
                      ? 'text-amber-300 hover:text-amber-200'
                      : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {isVip && <Crown className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-1 h-0.5 bg-red-600"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Instant Search Suggestions + Notifications + User Account */}
        <div className="flex flex-1 items-center justify-end gap-2 lg:flex-none">
          <div ref={searchContainerRef} className="relative w-full max-w-[190px] sm:max-w-[240px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search movies, interpreters..."
              aria-label="Search movies, series, and interpreters"
              className="h-10 w-full rounded-lg border border-white/10 bg-[#141418] pr-3 pl-9 text-xs text-white placeholder:text-zinc-500 focus:border-red-600 focus:outline-none sm:text-sm"
            />

            {searchFocused && searchQuery.trim().length > 0 && (
              <div className="absolute right-0 left-0 top-12 z-50 w-[min(92vw,340px)] sm:left-auto sm:w-80 overflow-hidden rounded-xl border border-white/15 bg-[#121216] shadow-2xl">
                {hasAnySuggestion ? (
                  <div className="max-h-96 divide-y divide-white/10 overflow-y-auto">
                    {suggestions.titles.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          onSelectTitle(item, false);
                        }}
                        className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-white/10"
                      >
                        <div className="h-11 w-8 shrink-0 overflow-hidden rounded border border-white/10">
                          <MediaArtwork
                            src={item.posterUrl}
                            alt={item.title}
                            artStyle={item.posterArtStyle}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-white">{item.title}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
                            {item.type === 'series' ? (
                              <Tv className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Film className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span className="capitalize">{item.type}</span>
                            <span>·</span>
                            <span>{item.year}</span>
                            {item.country && (
                              <>
                                <span>·</span>
                                <span className="truncate">{item.country}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </button>
                    ))}

                    {suggestions.narrators.map((nar) => (
                      <button
                        key={nar.id}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          onSelectNarrator(nar.id);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs hover:bg-white/10"
                      >
                        <span className="font-semibold text-white">{nar.name}</span>
                        <span className="text-[11px] text-red-400">Interpreter</span>
                      </button>
                    ))}

                    {suggestions.genres.map((genre) => (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          onSelectGenre(genre);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs hover:bg-white/10"
                      >
                        <span className="font-semibold text-white">{genre}</span>
                        <span className="text-[11px] text-zinc-400">Genre</span>
                      </button>
                    ))}

                    {suggestions.countries.map((country) => (
                      <button
                        key={country}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          onSelectCountry(country);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs hover:bg-white/10"
                      >
                        <span className="font-semibold text-white">{country}</span>
                        <span className="text-[11px] text-zinc-400">Country</span>
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        setSearchFocused(false);
                        onNavigate('search');
                      }}
                      className="w-full px-3.5 py-2.5 text-center text-xs font-semibold text-red-400 hover:bg-white/5"
                    >
                      View all results for “{searchQuery.trim()}”
                    </button>
                  </div>
                ) : (
                  <div className="p-4 text-center text-xs text-zinc-400">
                    No instant matches for “{searchQuery.trim()}”
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Release Notifications Bell */}
          <div ref={notifContainerRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="New release notifications"
              aria-expanded={notifOpen}
              className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 z-50 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-white/15 bg-[#121216] shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                  <h2 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-200">
                    Release Alerts
                  </h2>
                  {unreadNotificationsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onMarkNotificationsRead()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-400 hover:underline"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <p className="p-5 text-center text-xs text-zinc-400">
                    No new movie or episode releases yet.
                  </p>
                ) : (
                  <div className="max-h-80 divide-y divide-white/10 overflow-y-auto">
                    {notifications.slice(0, 12).map((notif) => {
                      const matchedTitle = titles.find((t) => t.id === notif.titleId);
                      return (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            onMarkNotificationsRead([notif.id]);
                            setNotifOpen(false);
                            if (matchedTitle) {
                              onSelectTitle(matchedTitle, false);
                            }
                          }}
                          className={`block w-full px-4 py-3 text-left transition-colors hover:bg-white/10 ${
                            notif.read ? 'opacity-70' : 'bg-red-600/5'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-white">{notif.title}</p>
                            {!notif.read && (
                              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-red-500" />
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-400">{notif.message}</p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onNavigate('auth');
              setMobileMenuOpen(false);
            }}
            className={`hidden h-10 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:inline-flex ${
              activeView === 'auth'
                ? 'bg-red-600 text-white'
                : 'border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{user ? user.name.split(' ')[0] : 'Sign In'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((o) => !o)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200 lg:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="border-t border-white/10 bg-[#0d0d11] px-4 py-3 lg:hidden">
          <nav aria-label="Mobile" className="grid grid-cols-2 gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-red-600 text-white'
                      : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  {item.id === 'vip' && (
                    <Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onNavigate('auth');
                setMobileMenuOpen(false);
              }}
              className={`col-span-2 flex min-h-[44px] items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors ${
                activeView === 'auth'
                  ? 'border-red-500 bg-red-600 text-white'
                  : 'border-white/15 bg-white/5 text-zinc-200'
              }`}
            >
              <User className="h-4 w-4" aria-hidden="true" />
              <span>{user ? `Account (${user.name})` : 'Sign In / Create Account'}</span>
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
