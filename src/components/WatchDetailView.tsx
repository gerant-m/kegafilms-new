import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  Film,
  Lock,
  MessageSquare,
  Play,
  Plus,
  Send,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  Episode,
  Genre,
  Narrator,
  SafeUser,
  TitleComment,
  TitleItem,
  WatchProgress,
} from '../types/cinema';
import { resolveMovieDownloadHref } from '../utils/downloadUrl';
import { formatDuration, formatViews, getNarratorById } from '../utils/formatters';
import { MediaArtwork } from './MediaArtwork';
import { TitleCard } from './TitleCard';
import { normalizeBunnyEmbedUrl, VideoPlayer } from './VideoPlayer';

interface WatchDetailViewProps {
  item: TitleItem;
  allTitles: TitleItem[];
  narrators: Narrator[];
  user: SafeUser | null;
  myList: string[];
  watchLater: string[];
  progressMap: Record<string, WatchProgress>;
  startInPlayer: boolean;
  onBack: () => void;
  onNavigateType?: (type: 'movie' | 'series') => void;
  onNavigateGenre?: (genre: Genre) => void;
  onSelectTitle: (item: TitleItem, autoPlay?: boolean) => void;
  onSelectNarrator: (narratorId: string) => void;
  onToggleMyList: (titleId: string) => void;
  onToggleWatchLater: (titleId: string) => void;
  onProgressUpdate: (progress: WatchProgress) => void;
  onRecordView: (titleId: string) => void;
  onFetchComments: (titleId: string) => Promise<TitleComment[]>;
  onPostComment: (
    titleId: string,
    body: string,
  ) => Promise<{ comment: TitleComment; moderationNotice?: string }>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onOpenVip: () => void;
  onOpenAuth: () => void;
}

function resolveTrailerEmbed(rawUrl?: string): { kind: 'iframe' | 'video'; src: string } | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const bunny = normalizeBunnyEmbedUrl(trimmed);
  if (bunny) return { kind: 'iframe', src: bunny };

  if (trimmed.startsWith('/api/media/') || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(trimmed)) {
    return { kind: 'video', src: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return { kind: 'iframe', src: `https://www.youtube.com/embed/${v}?autoplay=1` };
      if (parsed.pathname.startsWith('/embed/')) {
        return { kind: 'iframe', src: trimmed };
      }
    }
    if (parsed.hostname === 'youtu.be') {
      const id = parsed.pathname.slice(1);
      if (id) return { kind: 'iframe', src: `https://www.youtube.com/embed/${id}?autoplay=1` };
    }
    if (parsed.hostname.includes('vimeo.com')) {
      const id = parsed.pathname.replace(/\//g, '');
      if (id) return { kind: 'iframe', src: `https://player.vimeo.com/video/${id}?autoplay=1` };
    }
  } catch {
    return null;
  }
  return null;
}

export function WatchDetailView({
  item,
  allTitles,
  narrators,
  user,
  myList,
  watchLater,
  progressMap,
  startInPlayer,
  onBack,
  onNavigateType,
  onNavigateGenre,
  onSelectTitle,
  onSelectNarrator,
  onToggleMyList,
  onToggleWatchLater,
  onProgressUpdate,
  onRecordView,
  onFetchComments,
  onPostComment,
  onDeleteComment,
  onOpenVip,
  onOpenAuth,
}: WatchDetailViewProps) {
  const narrator = getNarratorById(narrators, item.narratorId);
  const savedProgress = progressMap[item.id];
  const recordedTitleRef = useRef<string | null>(null);

  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number>(() => {
    if (savedProgress?.seasonNumber) return savedProgress.seasonNumber;
    return item.seasons?.[0]?.seasonNumber ?? 1;
  });

  const activeSeason = useMemo(
    () => item.seasons?.find((s) => s.seasonNumber === selectedSeasonNum) ?? item.seasons?.[0],
    [item.seasons, selectedSeasonNum],
  );

  const [selectedEpisode, setSelectedEpisode] = useState<Episode | undefined>(() => {
    if (savedProgress?.episodeId && item.seasons) {
      for (const s of item.seasons) {
        const match = s.episodes.find((ep) => ep.id === savedProgress.episodeId);
        if (match) return match;
      }
    }
    return item.seasons?.[0]?.episodes?.[0];
  });

  const [isTrailerMode, setIsTrailerMode] = useState(!startInPlayer);
  const [trailerModalOpen, setTrailerModalOpen] = useState(false);

  // Comments state
  const [comments, setComments] = useState<TitleComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentMsg, setCommentMsg] = useState<string | null>(null);
  const [commentErr, setCommentErr] = useState<string | null>(null);

  // Sync season/episode when title changes
  useEffect(() => {
    const p = progressMap[item.id];
    const firstSeasonNum = p?.seasonNumber ?? item.seasons?.[0]?.seasonNumber ?? 1;
    setSelectedSeasonNum(firstSeasonNum);

    let initialEp = item.seasons?.[0]?.episodes?.[0];
    if (p?.episodeId && item.seasons) {
      for (const s of item.seasons) {
        const found = s.episodes.find((ep) => ep.id === p.episodeId);
        if (found) {
          initialEp = found;
          break;
        }
      }
    }
    setSelectedEpisode(initialEp);
    setIsTrailerMode(!startInPlayer);
    setTrailerModalOpen(false);
  }, [item.id, startInPlayer]);

  // Track real view once per opened title
  useEffect(() => {
    if (recordedTitleRef.current !== item.id) {
      recordedTitleRef.current = item.id;
      onRecordView(item.id);
    }
  }, [item.id, onRecordView]);

  // Load real comments for current title
  useEffect(() => {
    let active = true;
    setCommentsLoading(true);
    setCommentErr(null);
    onFetchComments(item.id)
      .then((list) => {
        if (active) setComments(list);
      })
      .catch(() => {
        if (active) setComments([]);
      })
      .finally(() => {
        if (active) setCommentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [item.id, onFetchComments]);

  // Build ordered episode sequence across seasons for Previous/Next Episode controls
  const flattenedEpisodes = useMemo(() => {
    if (item.type !== 'series' || !item.seasons) return [];
    const list: { seasonNumber: number; episode: Episode }[] = [];
    const sortedSeasons = [...item.seasons].sort((a, b) => a.seasonNumber - b.seasonNumber);
    for (const s of sortedSeasons) {
      const sortedEps = [...s.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber);
      for (const ep of sortedEps) {
        list.push({ seasonNumber: s.seasonNumber, episode: ep });
      }
    }
    return list;
  }, [item.type, item.seasons]);

  const currentEpisodeIndex = useMemo(() => {
    if (!selectedEpisode) return -1;
    return flattenedEpisodes.findIndex((entry) => entry.episode.id === selectedEpisode.id);
  }, [flattenedEpisodes, selectedEpisode]);

  const previousEpisodeEntry =
    currentEpisodeIndex > 0 ? flattenedEpisodes[currentEpisodeIndex - 1] : null;
  const nextEpisodeEntry =
    currentEpisodeIndex >= 0 && currentEpisodeIndex < flattenedEpisodes.length - 1
      ? flattenedEpisodes[currentEpisodeIndex + 1]
      : null;

  const jumpToEpisodeEntry = (entry: { seasonNumber: number; episode: Episode } | null) => {
    if (!entry) return;
    setSelectedSeasonNum(entry.seasonNumber);
    setSelectedEpisode(entry.episode);
    setIsTrailerMode(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeSources =
    item.type === 'series'
      ? selectedEpisode?.videoSources ?? item.videoSources
      : item.videoSources;

  const activeBunnyUrl =
    item.type === 'series'
      ? selectedEpisode?.bunnyPlayerUrl ?? item.bunnyPlayerUrl
      : item.bunnyPlayerUrl;

  const activeSubtitleUrl =
    item.type === 'series'
      ? selectedEpisode?.subtitleUrl ?? item.subtitleUrl
      : item.subtitleUrl;

  const isCurrentLocked = Boolean(
    item.locked || (item.type === 'series' && selectedEpisode?.locked),
  );

  const activeDownloadHref = useMemo(
    () =>
      isCurrentLocked
        ? null
        : resolveMovieDownloadHref(
            item,
            item.type === 'series' ? selectedEpisode : undefined,
          ),
    [item, selectedEpisode, isCurrentLocked],
  );

  const trailerEmbed = useMemo(() => resolveTrailerEmbed(item.trailerUrl), [item.trailerUrl]);

  const activeDurationMinutes =
    item.type === 'series'
      ? selectedEpisode?.durationMinutes ?? item.durationMinutes
      : item.durationMinutes;

  const activeSubtitle =
    item.type === 'series' && selectedEpisode
      ? `Season ${selectedSeasonNum} · Episode ${selectedEpisode.episodeNumber}: ${selectedEpisode.title}`
      : `${item.audioType}${narrator ? ` · ${narrator.name}` : ''}`;

  const relatedTitles = useMemo(() => {
    return allTitles
      .filter(
        (candidate) =>
          candidate.id !== item.id &&
          (candidate.narratorId === item.narratorId ||
            candidate.genres.some((g) => item.genres.includes(g))),
      )
      .slice(0, 6);
  }, [allTitles, item]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setCommentBusy(true);
    setCommentErr(null);
    setCommentMsg(null);
    try {
      const res = await onPostComment(item.id, commentBody.trim());
      setComments((prev) => [res.comment, ...prev]);
      setCommentBody('');
      if (res.moderationNotice) {
        setCommentMsg(res.moderationNotice);
      } else {
        setCommentMsg('Comment posted.');
      }
    } catch (err) {
      setCommentErr(err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleRemoveComment = async (commentId: string) => {
    try {
      await onDeleteComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err) {
      setCommentErr(err instanceof Error ? err.message : 'Unable to delete comment.');
    }
  };

  const inMyList = myList.includes(item.id);
  const inWatchLater = watchLater.includes(item.id);
  const isVipTitle = item.accessTier === 'vip';

  return (
    <div className="min-h-screen bg-[#09090B] pb-16">
      <div className="mx-auto max-w-[1440px] px-4 pt-6 sm:px-6 lg:px-10">
        {/* Breadcrumb Navigation & Player/Details Switch */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400 sm:text-sm">
            <button
              type="button"
              onClick={onBack}
              className="font-medium text-zinc-300 hover:text-white"
            >
              Home
            </button>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              onClick={() => (onNavigateType ? onNavigateType(item.type) : onBack())}
              className="font-medium text-zinc-300 capitalize hover:text-white"
            >
              {item.type === 'series' ? 'Series' : 'Movies'}
            </button>
            {item.genres[0] && (
              <>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => (onNavigateGenre ? onNavigateGenre(item.genres[0]) : onBack())}
                  className="font-medium text-zinc-300 hover:text-white"
                >
                  {item.genres[0]}
                </button>
              </>
            )}
            <span aria-hidden="true">/</span>
            <span className="truncate font-semibold text-white">{item.title}</span>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsTrailerMode(false)}
              className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors sm:text-sm ${
                !isTrailerMode
                  ? 'bg-red-600 text-white'
                  : 'border border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              {item.type === 'series' ? 'Watch Episode' : 'Watch Movie'}
            </button>
            <button
              type="button"
              onClick={() => setIsTrailerMode(true)}
              className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors sm:text-sm ${
                isTrailerMode
                  ? 'bg-white text-zinc-950'
                  : 'border border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              Overview & Details
            </button>
          </div>
        </div>

        {/* Theater Stage: Custom/Bunny Player OR Details Banner */}
        {!isTrailerMode ? (
          <VideoPlayer
            title={item.title}
            subtitle={activeSubtitle}
            narratorName={narrator?.name}
            posterUrl={selectedEpisode?.thumbnailUrl ?? item.backdropUrl ?? item.posterUrl}
            subtitleUrl={activeSubtitleUrl}
            durationMinutes={activeDurationMinutes}
            bunnyPlayerUrl={activeBunnyUrl}
            videoSources={activeSources}
            initialTimeSeconds={
              item.type === 'series' && savedProgress?.episodeId !== selectedEpisode?.id
                ? 0
                : savedProgress?.currentTimeSeconds ?? 0
            }
            downloadUrl={activeDownloadHref ?? undefined}
            isLockedVip={isCurrentLocked}
            isSavedWatchLater={inWatchLater}
            hasPreviousEpisode={Boolean(previousEpisodeEntry)}
            hasNextEpisode={Boolean(nextEpisodeEntry)}
            nextEpisodeLabel={
              nextEpisodeEntry
                ? `S${nextEpisodeEntry.seasonNumber} E${nextEpisodeEntry.episode.episodeNumber}: ${nextEpisodeEntry.episode.title}`
                : undefined
            }
            onPreviousEpisode={() => jumpToEpisodeEntry(previousEpisodeEntry)}
            onNextEpisode={() => jumpToEpisodeEntry(nextEpisodeEntry)}
            onToggleWatchLater={() => onToggleWatchLater(item.id)}
            onProgressUpdate={(curr, dur) =>
              onProgressUpdate({
                titleId: item.id,
                episodeId: selectedEpisode?.id,
                seasonNumber: item.type === 'series' ? selectedSeasonNum : undefined,
                episodeNumber:
                  item.type === 'series' ? selectedEpisode?.episodeNumber : undefined,
                currentTimeSeconds: curr,
                durationSeconds: dur,
                updatedAt: new Date().toISOString(),
              })
            }
            onOpenVip={onOpenVip}
            onOpenAuth={onOpenAuth}
          />
        ) : (
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#121216]">
            <div className="relative aspect-[16/9] max-h-[520px] w-full">
              <MediaArtwork
                src={item.backdropUrl ?? item.posterUrl}
                alt={`${item.title} preview`}
                artStyle={item.posterArtStyle}
                priority
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/55 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-10">
                <p className="flex items-center gap-2 text-xs font-semibold text-red-400">
                  <span>{item.audioType}</span>
                  {isVipTitle && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                        VIP Release
                      </span>
                    </>
                  )}
                </p>
                <h1 className="font-display mt-1 text-2xl font-extrabold text-white sm:text-4xl">
                  {item.title}
                </h1>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsTrailerMode(false)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-red-500"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>
                      {item.type === 'series' && selectedEpisode
                        ? `Watch S${selectedSeasonNum} E${selectedEpisode.episodeNumber}`
                        : 'Watch Now'}
                    </span>
                  </button>
                  {trailerEmbed && (
                    <button
                      type="button"
                      onClick={() => setTrailerModalOpen(true)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
                    >
                      <Film className="h-4 w-4" aria-hidden="true" />
                      <span>Watch Trailer</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleMyList(item.id)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/20 bg-black/60 px-5 text-sm font-semibold text-white hover:bg-white/10"
                  >
                    {inMyList ? (
                      <Check className="h-4 w-4 text-red-400" aria-hidden="true" />
                    ) : (
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{inMyList ? 'Saved in My List' : '+ My List'}</span>
                  </button>
                  {activeDownloadHref && (
                    <a
                      href={activeDownloadHref}
                      download
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/20 bg-black/60 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>{item.type === 'series' ? 'Download Episode' : 'Download'}</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Metadata Block & Interpreter Credit */}
        <div className="mt-8 grid gap-8 border-b border-white/10 pb-10 lg:grid-cols-3">
          <div className="flex flex-col gap-5 sm:flex-row lg:col-span-2">
            {/* Poster Thumbnail on Details Block */}
            <div className="hidden w-36 shrink-0 overflow-hidden rounded-xl border border-white/10 sm:block">
              <div className="aspect-[2/3]">
                <MediaArtwork
                  src={item.posterUrl}
                  alt={item.title}
                  artStyle={item.posterArtStyle}
                />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-zinc-400 tabular-nums sm:text-sm">
                <span className="text-zinc-200">{item.year}</span>
                {item.country && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{item.country}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{formatDuration(activeDurationMinutes)}</span>
                <span aria-hidden="true">·</span>
                <span>{item.maturityRating}</span>
                <span aria-hidden="true">·</span>
                <span className={isVipTitle ? 'font-semibold text-amber-300' : 'text-zinc-300'}>
                  {isVipTitle ? 'VIP Access' : 'Public Access'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatViews(item.views)} views</span>
              </div>

              <h2 className="font-display mt-2 text-2xl font-bold text-white sm:text-3xl">
                {item.title}
              </h2>

              <p className="mt-1 text-sm text-zinc-400">
                <span>{item.genres.join(' · ')}</span>
                <span aria-hidden="true"> · </span>
                <span className="text-zinc-200">{item.audioType}</span>
              </p>

              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                {item.type === 'series' && selectedEpisode
                  ? selectedEpisode.synopsis
                  : item.synopsis}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {trailerEmbed && !isTrailerMode && (
                  <button
                    type="button"
                    onClick={() => setTrailerModalOpen(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                  >
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Watch Trailer</span>
                  </button>
                )}
                {item.type === 'series' && (previousEpisodeEntry || nextEpisodeEntry) && (
                  <>
                    {previousEpisodeEntry && (
                      <button
                        type="button"
                        onClick={() => jumpToEpisodeEntry(previousEpisodeEntry)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Previous Episode</span>
                      </button>
                    )}
                    {nextEpisodeEntry && (
                      <button
                        type="button"
                        onClick={() => jumpToEpisodeEntry(nextEpisodeEntry)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-500"
                      >
                        <span>Next Episode</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Interpreter Credit Card */}
          <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#121216] p-5">
            {narrator ? (
              <div>
                <p className="text-xs font-medium text-zinc-400">
                  Kinyarwanda Interpreter
                </p>
                <div className="mt-3 flex items-center gap-3.5">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/15">
                    <MediaArtwork
                      src={narrator.avatarUrl}
                      alt={narrator.name}
                      artStyle={narrator.avatarPreset}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display truncate text-base font-bold text-white">
                      {narrator.name}
                    </p>
                    <p className="truncate text-xs text-zinc-400">{narrator.tagline}</p>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                  {narrator.bio}
                </p>
                <button
                  type="button"
                  onClick={() => onSelectNarrator(narrator.id)}
                  className="mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>View All Titles by {narrator.name}</span>
                </button>
              </div>
            ) : (
              <div>
                <p className="text-xs font-medium text-zinc-400">Audio Presentation</p>
                <div className="mt-3 flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/5 text-zinc-300">
                    <Film className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-display text-base font-bold text-white">
                      {item.audioType}
                    </p>
                    <p className="text-xs text-zinc-400">
                      Original soundtrack presentation
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => onToggleMyList(item.id)}
                className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  inMyList
                    ? 'border-red-500/40 bg-red-600/20 text-red-200'
                    : 'border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10'
                }`}
              >
                {inMyList ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{inMyList ? 'In My List' : '+ My List'}</span>
              </button>
              {activeDownloadHref && (
                <a
                  href={activeDownloadHref}
                  download
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download</span>
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Season & Episode Selector for Series */}
        {item.type === 'series' && item.seasons && item.seasons.length > 0 && (
          <section className="border-b border-white/10 py-8" aria-label="Seasons and Episodes">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  Episodes
                </h3>
                <p className="text-xs text-zinc-400">
                  {activeSeason?.title} · {activeSeason?.episodes.length ?? 0} Episodes
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-[#121216] p-1">
                {item.seasons.map((season) => {
                  const active = season.seasonNumber === selectedSeasonNum;
                  return (
                    <button
                      key={season.seasonNumber}
                      type="button"
                      onClick={() => {
                        setSelectedSeasonNum(season.seasonNumber);
                        if (season.episodes[0]) {
                          setSelectedEpisode(season.episodes[0]);
                        }
                      }}
                      className={`min-h-[36px] rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-red-600 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Season {season.seasonNumber}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {activeSeason?.episodes.map((ep) => {
                const isCurrent = selectedEpisode?.id === ep.id;
                const epVip = ep.accessTier === 'vip' || isVipTitle;
                const epLocked = Boolean(ep.locked || item.locked);
                const epDownload = epLocked ? null : resolveMovieDownloadHref(item, ep);

                return (
                  <div
                    key={ep.id}
                    className={`flex flex-col justify-between overflow-hidden rounded-xl border text-left transition-colors ${
                      isCurrent
                        ? 'border-red-500/60 bg-red-600/10'
                        : 'border-white/10 bg-[#121216] hover:border-white/25 hover:bg-[#17171d]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEpisode(ep);
                        setIsTrailerMode(false);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="block w-full text-left"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-black/50">
                        <MediaArtwork
                          src={ep.thumbnailUrl ?? item.backdropUrl ?? item.posterUrl}
                          alt={`${ep.title} thumbnail`}
                          artStyle={item.posterArtStyle}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs font-semibold">
                          <span className="font-mono text-red-400 tabular-nums">
                            Episode {ep.episodeNumber}
                          </span>
                          <span className="font-mono text-zinc-200 tabular-nums">
                            {ep.durationMinutes}m
                          </span>
                        </div>
                      </div>

                      <div className="p-4 pb-2">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-display truncate text-base font-bold text-white">
                            {ep.title}
                          </h4>
                          {epVip && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-amber-300">
                              <Crown className="h-3 w-3" aria-hidden="true" />
                              VIP
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                          {ep.synopsis}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-2 px-4 pb-4 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEpisode(ep);
                          setIsTrailerMode(false);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white"
                      >
                        {epLocked ? (
                          <>
                            <Lock className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                            <span className="text-amber-300">VIP Unlock Required</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current text-red-500" aria-hidden="true" />
                            <span>{isCurrent && !isTrailerMode ? 'Now Playing' : 'Play Episode'}</span>
                          </>
                        )}
                      </button>

                      {epDownload && (
                        <a
                          href={epDownload}
                          download
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-white/10"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>Download</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Viewer Comments Section */}
        <section className="border-b border-white/10 py-8" aria-label="Comments">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-red-400" aria-hidden="true" />
            <h3 className="font-display text-xl font-bold text-white">
              Viewer Discussion ({comments.length})
            </h3>
          </div>

          {user ? (
            <form onSubmit={handleSubmitComment} className="mt-4 space-y-3 rounded-xl border border-white/10 bg-[#121216] p-4">
              <textarea
                rows={2}
                maxLength={600}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder={`Share your thoughts on ${item.title}...`}
                aria-label="Write a comment"
                className="w-full rounded-lg border border-white/15 bg-[#09090B] p-3 text-sm text-white placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-zinc-500">
                  Signed in as {user.name} · Protected against spam & abusive links
                </p>
                <button
                  type="submit"
                  disabled={commentBusy || commentBody.trim().length < 2}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{commentBusy ? 'Posting...' : 'Post Comment'}</span>
                </button>
              </div>
              {commentErr && <p className="text-xs font-medium text-red-400">{commentErr}</p>}
              {commentMsg && <p className="text-xs font-medium text-emerald-400">{commentMsg}</p>}
            </form>
          ) : (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121216] p-4">
              <p className="text-xs text-zinc-300 sm:text-sm">
                Sign in to join the conversation and post a comment.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[38px] rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
              >
                Sign In to Comment
              </button>
            </div>
          )}

          <div className="mt-5 space-y-3">
            {commentsLoading ? (
              <p className="text-xs text-zinc-400">Loading comments...</p>
            ) : comments.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No comments yet. Be the first to share a review.
              </p>
            ) : (
              comments.map((cmt) => {
                const canDelete = Boolean(
                  user && (user.id === cmt.userId || user.role === 'admin'),
                );
                return (
                  <div
                    key={cmt.id}
                    className="flex items-start justify-between gap-4 rounded-xl border border-white/10 bg-[#121216] p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-white">{cmt.userName}</span>
                        <span className="text-[11px] text-zinc-500">
                          {new Date(cmt.createdAt).toLocaleDateString()}
                        </span>
                        {cmt.status === 'pending' && (
                          <span className="text-[11px] font-semibold text-amber-400">
                            Pending moderation
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-sm text-zinc-300">{cmt.body}</p>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveComment(cmt.id)}
                        aria-label="Delete comment"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Related Titles Row */}
        {relatedTitles.length > 0 && (
          <section className="pt-8">
            <h3 className="font-display mb-4 text-xl font-bold text-white">
              Related Titles
            </h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {relatedTitles.map((rel) => (
                <TitleCard
                  key={rel.id}
                  item={rel}
                  narrators={narrators}
                  inMyList={myList.includes(rel.id)}
                  progress={progressMap[rel.id]}
                  onSelect={(t) => onSelectTitle(t, false)}
                  onWatch={(t) => onSelectTitle(t, true)}
                  onToggleList={onToggleMyList}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Trailer Playback Modal */}
      {trailerModalOpen && trailerEmbed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${item.title} Trailer`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#121216] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <h2 className="font-display text-sm font-bold text-white sm:text-base">
                {item.title} — Official Trailer
              </h2>
              <button
                type="button"
                onClick={() => setTrailerModalOpen(false)}
                aria-label="Close trailer"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              {trailerEmbed.kind === 'iframe' ? (
                <iframe
                  src={trailerEmbed.src}
                  title={`${item.title} Trailer`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full border-0"
                />
              ) : (
                <video
                  src={trailerEmbed.src}
                  controls
                  autoPlay
                  playsInline
                  className="h-full w-full object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
