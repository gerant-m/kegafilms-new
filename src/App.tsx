import { useEffect, useMemo, useState } from 'react';
import { Crown, Globe, Instagram, MessageCircle } from 'lucide-react';
import { AdBanner } from './components/AdBanner';
import { AdminStudioView } from './components/AdminStudioView';
import { AuthView } from './components/AuthView';
import { CarouselRow } from './components/CarouselRow';
import { CatalogView, type SortOption } from './components/CatalogView';
import { HeroBanner } from './components/HeroBanner';
import { MediaArtwork } from './components/MediaArtwork';
import { AppView, Navbar } from './components/Navbar';
import { NarratorsView } from './components/NarratorsView';
import { TitleCard } from './components/TitleCard';
import { VipView } from './components/VipView';
import { WatchDetailView } from './components/WatchDetailView';
import { useCatalogStore } from './hooks/useCatalogStore';
import { Genre, TitleItem } from './types/cinema';

const GENRE_SHORTCUTS: Genre[] = [
  'Action',
  'Drama',
  'Comedy',
  'Romance',
  'Horror',
  'Thriller',
  'Crime',
  'Sci-Fi',
];

function safeExternalHref(raw?: string, fallback = '#'): string {
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function isPrivateAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hash === '#admin' ||
    window.location.pathname === '/admin'
  );
}

export default function App() {
  const {
    user,
    adminSetupRequired,
    googleAuthEnabled,
    titles,
    narrators,
    weeklyViews,
    notifications,
    unreadNotificationsCount,
    settings,
    myList,
    watchLater,
    progressMap,
    myVipRequests,
    adminData,
    register,
    login,
    loginWithGoogle,
    logout,
    requestPasswordReset,
    confirmPasswordReset,
    claimAdminAccount,
    adminLogin,
    updateProfileName,
    toggleMyList,
    toggleWatchLater,
    recordProgress,
    recordView,
    markNotificationsRead,
    fetchTitleComments,
    postTitleComment,
    deleteTitleComment,
    submitVipRequest,
    loadAdminOverview,
    adminSaveTitle,
    adminDeleteTitle,
    adminSaveNarrator,
    adminDeleteNarrator,
    adminUpdateUser,
    adminReviewVipRequest,
    adminModerateComment,
    adminDeleteComment,
    adminSaveSettings,
    adminImportCatalog,
    adminResetCatalog,
    adminUploadMedia,
    adminCreateBunnyUpload,
    adminCompleteBunnyUpload,
  } = useCatalogStore();

  const [activeView, setActiveView] = useState<AppView>(() =>
    isPrivateAdminLocation() ? 'admin' : 'home',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTitleId, setSelectedTitleId] = useState<string | null>(null);
  const [startInPlayer, setStartInPlayer] = useState(false);
  const [selectedNarratorId, setSelectedNarratorId] = useState<string | null>(null);
  const [genrePreset, setGenrePreset] = useState<Genre | 'All'>('All');
  const [countryPreset, setCountryPreset] = useState<string>('all');
  const [sortPreset, setSortPreset] = useState<SortOption>('newest');

  useEffect(() => {
    const handleHashChange = () => {
      if (isPrivateAdminLocation()) {
        setActiveView('admin');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleNavigate = (view: AppView) => {
    setActiveView(view);
    if (view !== 'admin' && window.location.hash === '#admin') {
      window.history.replaceState(null, '', window.location.pathname || '/');
    }
    if (view !== 'narrators') {
      setSelectedNarratorId(null);
    }
    if (view !== 'search' && view !== 'movies' && view !== 'series') {
      setGenrePreset('All');
      setCountryPreset('all');
      setSortPreset('newest');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    if (q.trim() && activeView === 'home') {
      setActiveView('search');
    }
  };

  const openTitle = (item: TitleItem, autoPlay = false) => {
    setSelectedTitleId(item.id);
    setStartInPlayer(autoPlay);
    setActiveView('watch');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openNarrator = (narratorId: string | null) => {
    setSelectedNarratorId(narratorId);
    setActiveView('narrators');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openGenre = (genre: Genre | 'All') => {
    setGenrePreset(genre);
    setCountryPreset('all');
    setSortPreset('newest');
    setActiveView('search');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCountry = (country: string) => {
    setCountryPreset(country);
    setGenrePreset('All');
    setSortPreset('newest');
    setActiveView('search');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCatalogPreset = (view: 'movies' | 'series' | 'search', sort: SortOption) => {
    setSortPreset(sort);
    setGenrePreset('All');
    setCountryPreset('all');
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const spotlightTitles = useMemo(() => {
    const flagged = titles.filter((t) => t.isSpotlight);
    return flagged.length > 0 ? flagged : titles.slice(0, 3);
  }, [titles]);

  const continueWatchingTitles = useMemo(() => {
    const entries = Object.values(progressMap).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
    return entries
      .map((p) => titles.find((t) => t.id === p.titleId))
      .filter((t): t is TitleItem => Boolean(t));
  }, [titles, progressMap]);

  const featuredTitles = useMemo(
    () => titles.filter((t) => t.isSpotlight || t.isTrending).slice(0, 10),
    [titles],
  );

  const trendingMovies = useMemo(
    () =>
      titles
        .filter((t) => t.type === 'movie' && t.isTrending)
        .sort((a, b) => {
          const aScore = (weeklyViews[a.id] ?? 0) * 10 + a.views;
          const bScore = (weeklyViews[b.id] ?? 0) * 10 + b.views;
          return bScore - aScore;
        }),
    [titles, weeklyViews],
  );

  const topMoviesThisWeek = useMemo(
    () =>
      titles
        .filter((t) => t.type === 'movie')
        .sort((a, b) => {
          const aWk = weeklyViews[a.id] ?? 0;
          const bWk = weeklyViews[b.id] ?? 0;
          if (bWk !== aWk) return bWk - aWk;
          return b.views - a.views;
        })
        .slice(0, 10),
    [titles, weeklyViews],
  );

  const recentlyAddedMovies = useMemo(
    () =>
      titles
        .filter((t) => t.type === 'movie')
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt) || b.year - a.year),
    [titles],
  );

  const popularSeries = useMemo(
    () =>
      titles
        .filter((t) => t.type === 'series')
        .sort((a, b) => b.views - a.views),
    [titles],
  );

  const recommendedTitles = useMemo(() => {
    return [...titles]
      .sort((a, b) => {
        const aBoost = a.audioType === 'Agasobanuye' ? 1 : 0;
        const bBoost = b.audioType === 'Agasobanuye' ? 1 : 0;
        if (bBoost !== aBoost) return bBoost - aBoost;
        return b.views - a.views;
      })
      .slice(0, 10);
  }, [titles]);

  const availableCountries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of titles) {
      const c = item.country?.trim();
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([country, count]) => ({ country, count }));
  }, [titles]);

  const activeWatchTitle = useMemo(
    () => titles.find((t) => t.id === selectedTitleId) ?? titles[0],
    [titles, selectedTitleId],
  );

  const showSearchCatalog = searchQuery.trim().length > 0 && activeView === 'home';
  const whatsappHref = safeExternalHref(settings.whatsappUrl, 'https://wa.me/250794186614');
  const instagramHref = safeExternalHref(
    settings.instagramUrl,
    'https://www.instagram.com/kega_update',
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#09090B] text-zinc-100">
      <Navbar
        activeView={activeView}
        searchQuery={searchQuery}
        user={user}
        titles={titles}
        narrators={narrators}
        notifications={notifications}
        unreadNotificationsCount={unreadNotificationsCount}
        onNavigate={handleNavigate}
        onSearchChange={handleSearchChange}
        onSelectTitle={openTitle}
        onSelectNarrator={(id) => openNarrator(id)}
        onSelectGenre={openGenre}
        onSelectCountry={openCountry}
        onMarkNotificationsRead={markNotificationsRead}
      />

      <main className="flex-1">
        {activeView === 'watch' && activeWatchTitle && (
          <WatchDetailView
            item={activeWatchTitle}
            allTitles={titles}
            narrators={narrators}
            user={user}
            myList={myList}
            watchLater={watchLater}
            progressMap={progressMap}
            startInPlayer={startInPlayer}
            onBack={() => handleNavigate('home')}
            onNavigateType={(type) => handleNavigate(type === 'series' ? 'series' : 'movies')}
            onNavigateGenre={(genre) => openGenre(genre)}
            onSelectTitle={openTitle}
            onSelectNarrator={(id) => openNarrator(id)}
            onToggleMyList={toggleMyList}
            onToggleWatchLater={toggleWatchLater}
            onProgressUpdate={recordProgress}
            onRecordView={recordView}
            onFetchComments={fetchTitleComments}
            onPostComment={postTitleComment}
            onDeleteComment={deleteTitleComment}
            onOpenVip={() => handleNavigate('vip')}
            onOpenAuth={() => handleNavigate('auth')}
          />
        )}

        {activeView === 'narrators' && (
          <NarratorsView
            narrators={narrators}
            titles={titles}
            selectedNarratorId={selectedNarratorId}
            myList={myList}
            progressMap={progressMap}
            onSelectNarrator={openNarrator}
            onSelectTitle={openTitle}
            onToggleMyList={toggleMyList}
          />
        )}

        {activeView === 'vip' && (
          <VipView
            user={user}
            settings={settings}
            myVipRequests={myVipRequests}
            onSubmitRequest={submitVipRequest}
            onOpenAuth={() => handleNavigate('auth')}
          />
        )}

        {activeView === 'auth' && (
          <AuthView
            user={user}
            titles={titles}
            googleAuthEnabled={googleAuthEnabled}
            onLogin={login}
            onGoogleLogin={() => loginWithGoogle({ adminGate: false })}
            onRegister={register}
            onLogout={logout}
            onRequestPasswordReset={requestPasswordReset}
            onConfirmPasswordReset={confirmPasswordReset}
            onUpdateProfileName={updateProfileName}
            onSelectTitle={openTitle}
            onOpenVip={() => handleNavigate('vip')}
            onOpenAdmin={() => handleNavigate('admin')}
            onBack={() => handleNavigate('home')}
          />
        )}

        {activeView === 'admin' && (
          <AdminStudioView
            user={user}
            adminSetupRequired={adminSetupRequired}
            googleAuthEnabled={googleAuthEnabled}
            adminData={adminData}
            onClaimAdmin={claimAdminAccount}
            onAdminLogin={adminLogin}
            onAdminGoogleLogin={() => loginWithGoogle({ adminGate: true })}
            onLoadOverview={loadAdminOverview}
            onSaveTitle={adminSaveTitle}
            onDeleteTitle={adminDeleteTitle}
            onSaveNarrator={adminSaveNarrator}
            onDeleteNarrator={adminDeleteNarrator}
            onUpdateUser={adminUpdateUser}
            onReviewVipRequest={adminReviewVipRequest}
            onModerateComment={adminModerateComment}
            onDeleteComment={adminDeleteComment}
            onSaveSettings={adminSaveSettings}
            onImportCatalog={adminImportCatalog}
            onResetCatalog={adminResetCatalog}
            onUploadMedia={adminUploadMedia}
            onCreateBunnyUpload={adminCreateBunnyUpload}
            onCompleteBunnyUpload={adminCompleteBunnyUpload}
          />
        )}

        {(activeView === 'movies' ||
          activeView === 'series' ||
          activeView === 'search' ||
          activeView === 'mylist' ||
          showSearchCatalog) && (
          <>
            <CatalogView
              key={`${activeView}-${genrePreset}-${countryPreset}-${sortPreset}`}
              mode={
                showSearchCatalog
                  ? 'search'
                  : (activeView as 'movies' | 'series' | 'search' | 'mylist')
              }
              titles={titles}
              narrators={narrators}
              weeklyViews={weeklyViews}
              myList={myList}
              progressMap={progressMap}
              searchQuery={searchQuery}
              initialGenre={genrePreset}
              initialCountry={countryPreset}
              initialSort={sortPreset}
              onSearchChange={setSearchQuery}
              onClearSearch={() => setSearchQuery('')}
              onSelectTitle={openTitle}
              onToggleMyList={toggleMyList}
            />
            <AdBanner settings={settings} slotId={settings.inlineSlotId} />
          </>
        )}

        {activeView === 'home' && !showSearchCatalog && (
          <div className="pb-12">
            {titles.length === 0 ? (
              <section className="mx-auto max-w-[1440px] px-4 pt-10 sm:px-6 lg:px-10">
                <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center sm:p-12">
                  <p className="text-xs font-semibold uppercase tracking-widest text-red-400">
                    KEGAFILMS.NET
                  </p>
                  <h1 className="font-display mt-2 text-2xl font-extrabold text-white sm:text-4xl">
                    Kinyarwanda Movies & Series Catalog
                  </h1>
                  <p className="mx-auto mt-2 max-w-xl text-sm text-zinc-400">
                    No published movies or series are currently in the catalog. Explore our Kinyarwanda interpreters or sign in to upload your library.
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => openNarrator(null)}
                      className="min-h-[42px] rounded-lg bg-red-600 px-5 text-xs font-semibold text-white hover:bg-red-500"
                    >
                      Explore Interpreters
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('vip')}
                      className="min-h-[42px] rounded-lg border border-amber-500/40 bg-amber-500/10 px-5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                    >
                      VIP Membership
                    </button>
                  </div>
                </div>
              </section>
            ) : (
              <>
                <HeroBanner
                  spotlights={spotlightTitles}
                  narrators={narrators}
                  myList={myList}
                  onWatch={(item) => openTitle(item, true)}
                  onDetails={(item) => openTitle(item, false)}
                  onToggleList={toggleMyList}
                  onSelectNarrator={(id) => openNarrator(id)}
                />

                {/* Continue Watching (only when user has real progress data) */}
                {continueWatchingTitles.length > 0 && (
                  <CarouselRow
                    title="Continue Watching"
                    subtitle="Resume movies and episodes right where you paused"
                    actionLabel="View More"
                    onAction={() => handleNavigate('mylist')}
                  >
                    {continueWatchingTitles.map((item) => (
                      <TitleCard
                        key={item.id}
                        item={item}
                        narrators={narrators}
                        inMyList={myList.includes(item.id)}
                        progress={progressMap[item.id]}
                        onSelect={(t) => openTitle(t, false)}
                        onWatch={(t) => openTitle(t, true)}
                        onToggleList={toggleMyList}
                        compact
                      />
                    ))}
                  </CarouselRow>
                )}

                {/* Featured Movies & Series */}
                {featuredTitles.length > 0 && (
                  <CarouselRow
                    title="Featured Movies & Series"
                    subtitle="Curated Kinyarwanda highlights on KEGAFILMS.NET"
                    actionLabel="View More"
                    onAction={() => openCatalogPreset('search', 'newest')}
                  >
                    {featuredTitles.map((item) => (
                      <TitleCard
                        key={item.id}
                        item={item}
                        narrators={narrators}
                        inMyList={myList.includes(item.id)}
                        progress={progressMap[item.id]}
                        onSelect={(t) => openTitle(t, false)}
                        onWatch={(t) => openTitle(t, true)}
                        onToggleList={toggleMyList}
                        compact
                      />
                    ))}
                  </CarouselRow>
                )}

                {/* Top 10 Movies This Week (backed by real SQLite view events) */}
                {topMoviesThisWeek.length > 0 && (
                  <CarouselRow
                    title="Top 10 Movies This Week"
                    subtitle="Ranked by real stream activity on KEGAFILMS.NET"
                    actionLabel="View More"
                    onAction={() => openCatalogPreset('movies', 'weekly')}
                  >
                    {topMoviesThisWeek.map((item, idx) => (
                      <div key={item.id} className="relative shrink-0">
                        <span
                          aria-label={`Rank ${idx + 1}`}
                          className="font-display pointer-events-none absolute top-2 left-2 z-20 rounded bg-black/85 px-2 py-0.5 text-xs font-extrabold text-white ring-1 ring-white/20 tabular-nums"
                        >
                          #{idx + 1}
                        </span>
                        <TitleCard
                          item={item}
                          narrators={narrators}
                          inMyList={myList.includes(item.id)}
                          progress={progressMap[item.id]}
                          onSelect={(t) => openTitle(t, false)}
                          onWatch={(t) => openTitle(t, true)}
                          onToggleList={toggleMyList}
                          compact
                        />
                      </div>
                    ))}
                  </CarouselRow>
                )}

                {/* Trending Movies */}
                {trendingMovies.length > 0 && (
                  <CarouselRow
                    title="Trending Movies"
                    subtitle="Most watched Kinyarwanda action and drama films"
                    actionLabel="View More"
                    onAction={() => openCatalogPreset('movies', 'most-viewed')}
                  >
                    {trendingMovies.map((item) => (
                      <TitleCard
                        key={item.id}
                        item={item}
                        narrators={narrators}
                        inMyList={myList.includes(item.id)}
                        progress={progressMap[item.id]}
                        onSelect={(t) => openTitle(t, false)}
                        onWatch={(t) => openTitle(t, true)}
                        onToggleList={toggleMyList}
                        compact
                      />
                    ))}
                  </CarouselRow>
                )}

                {/* AdSense Banner Placement (Public Home Only, Never Interferes With Video) */}
                <AdBanner settings={settings} slotId={settings.bannerSlotId} />

                {/* Recently Added Movies */}
                {recentlyAddedMovies.length > 0 && (
                  <CarouselRow
                    title="Recently Added Movies"
                    subtitle="Freshly published movies and Agasobanuye releases"
                    actionLabel="View More"
                    onAction={() => openCatalogPreset('movies', 'newest')}
                  >
                    {recentlyAddedMovies.map((item) => (
                      <TitleCard
                        key={item.id}
                        item={item}
                        narrators={narrators}
                        inMyList={myList.includes(item.id)}
                        progress={progressMap[item.id]}
                        onSelect={(t) => openTitle(t, false)}
                        onWatch={(t) => openTitle(t, true)}
                        onToggleList={toggleMyList}
                        compact
                      />
                    ))}
                  </CarouselRow>
                )}

                {/* Popular Series */}
                {popularSeries.length > 0 && (
                  <CarouselRow
                    title="Popular Series"
                    subtitle="Multi-season dramas, thrillers, and Kinyarwanda series"
                    actionLabel="View More"
                    onAction={() => openCatalogPreset('series', 'most-viewed')}
                  >
                    {popularSeries.map((item) => (
                      <TitleCard
                        key={item.id}
                        item={item}
                        narrators={narrators}
                        inMyList={myList.includes(item.id)}
                        progress={progressMap[item.id]}
                        onSelect={(t) => openTitle(t, false)}
                        onWatch={(t) => openTitle(t, true)}
                        onToggleList={toggleMyList}
                        compact
                      />
                    ))}
                  </CarouselRow>
                )}

                {/* Recommended Content */}
                {recommendedTitles.length > 0 && (
                  <CarouselRow
                    title="Recommended Content"
                    subtitle="Hand-picked movies and series across every genre"
                    actionLabel="View More"
                    onAction={() => openCatalogPreset('search', 'most-viewed')}
                  >
                    {recommendedTitles.map((item) => (
                      <TitleCard
                        key={item.id}
                        item={item}
                        narrators={narrators}
                        inMyList={myList.includes(item.id)}
                        progress={progressMap[item.id]}
                        onSelect={(t) => openTitle(t, false)}
                        onWatch={(t) => openTitle(t, true)}
                        onToggleList={toggleMyList}
                        compact
                      />
                    ))}
                  </CarouselRow>
                )}
              </>
            )}

            {/* Popular Interpreters */}
            <CarouselRow
              title="Kinyarwanda Interpreters"
              subtitle="Explore movies and series by your favorite Agasobanuye voice"
              actionLabel="View More"
              onAction={() => openNarrator(null)}
            >
              {narrators.map((narrator) => {
                const count = titles.filter((t) => t.narratorId === narrator.id).length;
                return (
                  <button
                    key={narrator.id}
                    type="button"
                    onClick={() => openNarrator(narrator.id)}
                    className="group flex w-[236px] shrink-0 items-center gap-3.5 rounded-xl border border-white/10 bg-[#121216] p-3.5 text-left transition-colors hover:border-red-500/50 hover:bg-[#17171d] sm:w-[264px]"
                  >
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-white/15">
                      <MediaArtwork
                        src={narrator.avatarUrl}
                        alt={narrator.name}
                        artStyle={narrator.avatarPreset}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display truncate text-sm font-bold text-white transition-colors group-hover:text-red-400">
                        {narrator.name}
                      </p>
                      <p className="truncate text-xs text-zinc-400">
                        {narrator.specialtyGenres.slice(0, 2).join(' · ')}
                      </p>
                      <p className="mt-1 text-xs font-medium text-zinc-300 tabular-nums">
                        {count} {count === 1 ? 'Title' : 'Titles'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </CarouselRow>

            {/* Movie Categories: Genres & Countries */}
            <section className="mx-auto mt-10 max-w-[1440px] px-4 sm:px-6 lg:px-10">
              <div className="rounded-2xl border border-white/10 bg-[#121216] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white sm:text-xl">
                      Browse by Genre & Country
                    </h2>
                    <p className="text-xs text-zinc-400 sm:text-sm">
                      Jump straight into your favorite cinema category or production country
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNavigate('vip')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                  >
                    <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Explore VIP Membership</span>
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {GENRE_SHORTCUTS.map((genre) => (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => openGenre(genre)}
                      className="min-h-[38px] rounded-lg border border-white/10 bg-[#09090B] px-4 text-xs font-semibold text-zinc-200 transition-colors hover:border-red-500/50 hover:text-white"
                    >
                      {genre}
                    </button>
                  ))}
                </div>

                {availableCountries.length > 0 && (
                  <div className="mt-5 border-t border-white/10 pt-5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
                      <Globe className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
                      <span>Browse by Country</span>
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {availableCountries.map(({ country, count }) => (
                        <button
                          key={country}
                          type="button"
                          onClick={() => openCountry(country)}
                          className="min-h-[36px] rounded-lg border border-white/10 bg-[#09090B] px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-red-500/50 hover:text-white"
                        >
                          {country} <span className="text-zinc-500 tabular-nums">({count})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Clean Cinema Footer (Public Links + Official Social Channels, Zero Admin Links) */}
      <footer className="border-t border-white/10 bg-[#070709] py-10">
        <div className="mx-auto flex max-w-[1440px] flex-col justify-between gap-8 px-4 lg:flex-row lg:items-center lg:px-10">
          <div>
            <p className="font-display text-lg font-extrabold tracking-tight text-white">
              {settings.siteName || 'KEGAFILMS.NET'}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {settings.tagline || 'Movies & Series in Kinyarwanda.'}
            </p>

            {/* Official WhatsApp & Instagram Links */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>WhatsApp Support</span>
              </a>

              <a
                href={instagramHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-pink-500/30 bg-pink-500/10 px-3.5 text-xs font-semibold text-pink-300 transition-colors hover:bg-pink-500/20"
              >
                <Instagram className="h-4 w-4" aria-hidden="true" />
                <span>Instagram @kega_update</span>
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-zinc-400">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="hover:text-white"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('movies')}
              className="hover:text-white"
            >
              Movies
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('series')}
              className="hover:text-white"
            >
              Series
            </button>
            <button
              type="button"
              onClick={() => openNarrator(null)}
              className="hover:text-white"
            >
              Interpreters
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('search')}
              className="hover:text-white"
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('mylist')}
              className="hover:text-white"
            >
              My List
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('vip')}
              className="text-amber-300 hover:text-amber-200"
            >
              VIP
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
