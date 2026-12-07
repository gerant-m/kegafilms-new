import { useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  Crown,
  Download,
  Film,
  GripVertical,
  KeyRound,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { AdminOverviewData } from '../hooks/useCatalogStore';
import type {
  AccessTier,
  AudioType,
  BunnyTusUploadSession,
  CatalogDatabase,
  CommentStatus,
  ContentType,
  Episode,
  Genre,
  Narrator,
  PosterArtStyle,
  SafeUser,
  TitleItem,
  UserAccountStatus,
  UserRole,
  VipStatus,
  WebsiteSettings,
} from '../types/cinema';
import { isRealDownloadableSource, resolveMovieDownloadHref } from '../utils/downloadUrl';
import { formatViews } from '../utils/formatters';
import { isIdbMediaUri } from '../utils/mediaStorage';
import { BunnyVideoUploader } from './BunnyVideoUploader';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MediaDropzone } from './MediaDropzone';

interface AdminStudioViewProps {
  user: SafeUser | null;
  adminSetupRequired: boolean;
  googleAuthEnabled: boolean;
  adminData: AdminOverviewData | null;
  onClaimAdmin: (name: string, email: string, password: string) => Promise<SafeUser>;
  onAdminLogin: (email: string, password: string) => Promise<SafeUser>;
  onAdminGoogleLogin: () => Promise<SafeUser>;
  onLoadOverview: () => Promise<AdminOverviewData>;
  onSaveTitle: (item: TitleItem) => Promise<void>;
  onDeleteTitle: (id: string) => Promise<void>;
  onSaveNarrator: (narrator: Narrator) => Promise<void>;
  onDeleteNarrator: (id: string) => Promise<void>;
  onUpdateUser: (
    userId: string,
    patch: { status?: UserAccountStatus; role?: UserRole; vipStatus?: VipStatus },
  ) => Promise<void>;
  onReviewVipRequest: (requestId: string, action: 'approve' | 'reject') => Promise<void>;
  onModerateComment: (commentId: string, status: CommentStatus) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onSaveSettings: (settings: WebsiteSettings) => Promise<void>;
  onImportCatalog: (db: CatalogDatabase) => Promise<void>;
  onResetCatalog: () => Promise<void>;
  onUploadMedia: (file: File) => Promise<{ url: string; name: string; size: number }>;
  onCreateBunnyUpload: (params: {
    title: string;
    fileName: string;
    fileSize: number;
    existingVideoId?: string;
    titleId?: string;
    episodeId?: string;
  }) => Promise<BunnyTusUploadSession>;
  onCompleteBunnyUpload: (params: {
    videoId: string;
    libraryId: string;
    titleId?: string;
    episodeId?: string;
    seasonNumber?: number;
    episodeNumber?: number;
    durationSeconds?: number;
    titleFallback?: string;
    autoCreateTitlePayload?: Record<string, unknown>;
    episodePayload?: Record<string, unknown>;
  }) => Promise<{
    ok: boolean;
    videoId: string;
    libraryId: string;
    playerUrl: string;
    savedEpisodeId?: string;
    title: TitleItem | null;
  }>;
}

type AdminTab =
  | 'overview'
  | 'titles'
  | 'episodes'
  | 'interpreters'
  | 'comments'
  | 'users'
  | 'vip'
  | 'settings'
  | 'backup';

const ALL_GENRES: Genre[] = [
  'Action',
  'Drama',
  'Comedy',
  'Romance',
  'Horror',
  'Thriller',
  'Crime',
  'Sci-Fi',
];

const ART_STYLES: PosterArtStyle[] = [
  'noir-crimson',
  'emerald-ridge',
  'amber-desert',
  'midnight-steel',
  'indigo-street',
  'ember-horror',
];

export function AdminStudioView({
  user,
  adminSetupRequired,
  googleAuthEnabled,
  adminData,
  onClaimAdmin,
  onAdminLogin,
  onAdminGoogleLogin,
  onLoadOverview,
  onSaveTitle,
  onDeleteTitle,
  onSaveNarrator,
  onDeleteNarrator,
  onUpdateUser,
  onReviewVipRequest,
  onModerateComment,
  onDeleteComment,
  onSaveSettings,
  onImportCatalog,
  onResetCatalog,
  onUploadMedia,
  onCreateBunnyUpload,
  onCompleteBunnyUpload,
}: AdminStudioViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin Gate Form State
  const [gateName, setGateName] = useState('KEGAFILMS Administrator');
  const [gateEmail, setGateEmail] = useState('');
  const [gatePassword, setGatePassword] = useState('');
  const [gateBusy, setGateBusy] = useState(false);
  const [googleGateBusy, setGoogleGateBusy] = useState(false);

  // Title Form State
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [titleName, setTitleName] = useState('');
  const [contentType, setContentType] = useState<ContentType>('movie');
  const [year, setYear] = useState(2026);
  const [country, setCountry] = useState('Rwanda');
  const [durationMinutes, setDurationMinutes] = useState(118);
  const [selectedGenres, setSelectedGenres] = useState<Genre[]>(['Action', 'Thriller']);
  const [audioType, setAudioType] = useState<AudioType>('Agasobanuye');
  const [narratorId, setNarratorId] = useState<string>('');
  const [accessTier, setAccessTier] = useState<AccessTier>('public');
  const [isPublished, setIsPublished] = useState(true);
  const [posterUrl, setPosterUrl] = useState('');
  const [backdropUrl, setBackdropUrl] = useState('');
  const [posterArtStyle, setPosterArtStyle] = useState<PosterArtStyle>('noir-crimson');
  const [bunnyVideoId, setBunnyVideoId] = useState('');
  const [bunnyLibraryId, setBunnyLibraryId] = useState('');
  const [bunnyPlayerUrl, setBunnyPlayerUrl] = useState('');
  const [video1080Url, setVideo1080Url] = useState('');
  const [video480Url, setVideo480Url] = useState('');
  const [trailerUrl, setTrailerUrl] = useState('');
  const [subtitleUrl, setSubtitleUrl] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [isTrending, setIsTrending] = useState(true);
  const [isSpotlight, setIsSpotlight] = useState(false);

  // Episode Manager State
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('');
  const [editingEpisodeId, setEditingEpisodeId] = useState<string | null>(null);
  const [seasonNumberInput, setSeasonNumberInput] = useState(1);
  const [epNumberInput, setEpNumberInput] = useState(1);
  const [epTitleInput, setEpTitleInput] = useState('');
  const [epDurationInput, setEpDurationInput] = useState(46);
  const [epAccessTier, setEpAccessTier] = useState<AccessTier>('public');
  const [epThumbnailUrl, setEpThumbnailUrl] = useState('');
  const [epBunnyVideoId, setEpBunnyVideoId] = useState('');
  const [epBunnyLibraryId, setEpBunnyLibraryId] = useState('');
  const [epBunnyUrl, setEpBunnyUrl] = useState('');
  const [epVideo1080Url, setEpVideo1080Url] = useState('');
  const [epVideo480Url, setEpVideo480Url] = useState('');
  const [epSubtitleUrl, setEpSubtitleUrl] = useState('');
  const [epDownloadUrl, setEpDownloadUrl] = useState('');
  const [epSynopsisInput, setEpSynopsisInput] = useState('');
  const [draggedEpisode, setDraggedEpisode] = useState<{ seasonNum: number; epId: string } | null>(null);

  // Interpreter Form State
  const [narIdEdit, setNarIdEdit] = useState<string | null>(null);
  const [narName, setNarName] = useState('');
  const [narHandle, setNarHandle] = useState('');
  const [narTagline, setNarTagline] = useState('');
  const [narBio, setNarBio] = useState('');
  const [narQuote, setNarQuote] = useState('');
  const [narAvatarUrl, setNarAvatarUrl] = useState('');
  const [narGenres, setNarGenres] = useState<Genre[]>(['Action']);

  // Settings & Ads Form State
  const [settingsForm, setSettingsForm] = useState<WebsiteSettings | null>(null);

  // JSON Import
  const [importJsonText, setImportJsonText] = useState('');

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (!isAdmin) return;
    void onLoadOverview().catch((err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin overview.');
    });
  }, [isAdmin, onLoadOverview]);

  useEffect(() => {
    if (adminData?.settings) {
      setSettingsForm(adminData.settings);
    }
    if (adminData?.titles) {
      const firstSeries = adminData.titles.find((t) => t.type === 'series');
      if (firstSeries && !selectedSeriesId) {
        setSelectedSeriesId(firstSeries.id);
      }
    }
    if (adminData?.narrators && !narratorId && adminData.narrators[0]) {
      setNarratorId(adminData.narrators[0].id);
    }
  }, [adminData, selectedSeriesId, narratorId]);

  const showNotice = (msg: string) => {
    setErrorMsg(null);
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3200);
  };

  const copyDownloadUrl = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showNotice(`Copied download URL for ${label}`);
    } catch {
      setErrorMsg('Clipboard unavailable. Select and copy the URL directly.');
    }
  };

  const handleGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateBusy(true);
    setErrorMsg(null);
    try {
      if (adminSetupRequired) {
        await onClaimAdmin(gateName, gateEmail, gatePassword);
      } else {
        await onAdminLogin(gateEmail, gatePassword);
      }
      setGatePassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Administrator verification failed.');
    } finally {
      setGateBusy(false);
    }
  };

  // Private Admin Gate for non-admins
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#09090B] pb-16">
        <div className="mx-auto max-w-md px-4 pt-12 sm:px-6">
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-6 sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-600/15 text-red-400">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display mt-4 text-2xl font-extrabold text-white">
              {adminSetupRequired ? 'First-Run Admin Setup' : 'Administrator Access'}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              {adminSetupRequired
                ? 'No administrator has been configured yet. Claim the primary KEGAFILMS.NET administrator account below.'
                : 'This area is restricted to authorized KEGAFILMS.NET administrators.'}
            </p>

            <form onSubmit={handleGateSubmit} className="mt-6 space-y-4">
              {adminSetupRequired && (
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Administrator Name</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={gateName}
                    onChange={(e) => setGateName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
                  />
                </label>
              )}

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Administrator Email</span>
                <input
                  type="email"
                  required
                  value={gateEmail}
                  onChange={(e) => setGateEmail(e.target.value)}
                  placeholder="admin@kegafilms.net"
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">
                  {adminSetupRequired ? 'Create Admin Password (min 8 chars)' : 'Password or Admin Passcode'}
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={gatePassword}
                  onChange={(e) => setGatePassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
                />
              </label>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-red-400">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={gateBusy || googleGateBusy}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>
                  {gateBusy
                    ? 'Verifying...'
                    : adminSetupRequired
                      ? 'Claim Admin Account'
                      : 'Sign In to Dashboard'}
                </span>
              </button>
            </form>

            {!adminSetupRequired && googleAuthEnabled && (
              <div className="mt-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    or
                  </span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>
                <GoogleSignInButton
                  label="Sign in with Google"
                  busy={googleGateBusy}
                  disabled={gateBusy}
                  onClick={() => {
                    setErrorMsg(null);
                    setGoogleGateBusy(true);
                    void onAdminGoogleLogin()
                      .catch((err) => {
                        const msg =
                          err instanceof Error ? err.message : 'Google sign-in failed.';
                        setErrorMsg(
                          msg.includes('popup-closed-by-user')
                            ? 'Google sign-in window was closed before completing.'
                            : msg,
                        );
                      })
                      .finally(() => setGoogleGateBusy(false));
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const titles = adminData?.titles ?? [];
  const narrators = adminData?.narrators ?? [];
  const usersList = adminData?.users ?? [];
  const vipRequests = adminData?.vipRequests ?? [];
  const commentsList = adminData?.comments ?? [];
  const analytics = adminData?.analytics;
  const seriesList = titles.filter((t) => t.type === 'series');
  const selectedSeriesObj = titles.find((t) => t.id === selectedSeriesId) ?? seriesList[0];

  const resetTitleForm = () => {
    setEditingTitleId(null);
    setTitleName('');
    setContentType('movie');
    setYear(2026);
    setCountry('Rwanda');
    setDurationMinutes(118);
    setSelectedGenres(['Action', 'Thriller']);
    setAudioType('Agasobanuye');
    setNarratorId(narrators[0]?.id ?? '');
    setAccessTier('public');
    setIsPublished(true);
    setPosterUrl('');
    setBackdropUrl('');
    setPosterArtStyle('noir-crimson');
    setBunnyVideoId('');
    setBunnyLibraryId('');
    setBunnyPlayerUrl('');
    setVideo1080Url('');
    setVideo480Url('');
    setTrailerUrl('');
    setSubtitleUrl('');
    setDownloadUrl('');
    setSynopsis('');
    setIsTrending(true);
    setIsSpotlight(false);
  };

  const loadTitleForEdit = (item: TitleItem) => {
    setEditingTitleId(item.id);
    setTitleName(item.title);
    setContentType(item.type);
    setYear(item.year);
    setCountry(item.country ?? 'Rwanda');
    setDurationMinutes(item.durationMinutes);
    setSelectedGenres(item.genres);
    setAudioType(item.audioType);
    setNarratorId(item.narratorId ?? '');
    setAccessTier(item.accessTier ?? 'public');
    setIsPublished(item.isPublished !== false);
    setPosterUrl(item.posterUrl ?? '');
    setBackdropUrl(item.backdropUrl ?? '');
    setPosterArtStyle(item.posterArtStyle);
    setBunnyVideoId(item.bunnyVideoId ?? '');
    setBunnyLibraryId(item.bunnyLibraryId ?? '');
    setBunnyPlayerUrl(item.bunnyPlayerUrl ?? '');
    setVideo1080Url(item.videoSources.find((s) => s.quality === '1080p HD')?.url ?? '');
    setVideo480Url(item.videoSources.find((s) => s.quality === '480p Saver')?.url ?? '');
    setTrailerUrl(item.trailerUrl ?? '');
    setSubtitleUrl(item.subtitleUrl ?? '');
    setDownloadUrl(item.downloadUrl ?? '');
    setSynopsis(item.synopsis);
    setIsTrending(Boolean(item.isTrending));
    setIsSpotlight(Boolean(item.isSpotlight));
    setActiveTab('titles');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const buildCurrentTitleDraftPayload = (
    overrideTitle?: string,
    overrideVideoId?: string,
    overrideLibraryId?: string,
    overridePlayerUrl?: string,
    overrideDuration?: number,
  ): TitleItem => {
    const existing = titles.find((t) => t.id === editingTitleId);
    const effectiveTitle = (overrideTitle ?? titleName).trim();
    const id =
      editingTitleId ??
      `${effectiveTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'movie'}-${Date.now().toString().slice(-4)}`;

    const effectiveBunnyUrl = (overridePlayerUrl ?? bunnyPlayerUrl).trim();
    const sources: TitleItem['videoSources'] = [];
    if (video1080Url.trim()) {
      sources.push({ quality: '1080p HD', url: video1080Url.trim() });
    }
    if (video480Url.trim()) {
      sources.push({ quality: '480p Saver', url: video480Url.trim() });
    }
    if (sources.length === 0 && !effectiveBunnyUrl && contentType === 'movie') {
      sources.push({ quality: '1080p HD', url: `kega://preview/${id}/1080p` });
    }

    return {
      id,
      title: effectiveTitle,
      type: contentType,
      year: Number(year) || 2026,
      country: country.trim() || 'Rwanda',
      durationMinutes: overrideDuration ?? (Number(durationMinutes) || 90),
      rating: existing?.rating ?? 8.5,
      maturityRating: existing?.maturityRating ?? '16+',
      genres: selectedGenres.length > 0 ? selectedGenres : ['Drama'],
      audioType,
      narratorId: narratorId || null,
      accessTier,
      isPublished,
      synopsis: synopsis.trim() || 'Added via KEGAFILMS Admin Dashboard.',
      posterUrl: posterUrl.trim() || undefined,
      backdropUrl: backdropUrl.trim() || undefined,
      posterArtStyle,
      bunnyVideoId: (overrideVideoId ?? bunnyVideoId).trim() || undefined,
      bunnyLibraryId: (overrideLibraryId ?? bunnyLibraryId).trim() || undefined,
      bunnyPlayerUrl: effectiveBunnyUrl || undefined,
      trailerUrl: trailerUrl.trim() || undefined,
      subtitleUrl: subtitleUrl.trim() || undefined,
      downloadUrl: downloadUrl.trim() || undefined,
      videoSources: contentType === 'movie' ? sources : [],
      seasons: existing?.seasons,
      views: existing?.views ?? 0,
      isTrending,
      isSpotlight,
      addedAt: existing?.addedAt ?? new Date().toISOString().slice(0, 10),
    };
  };

  const handleSaveTitleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleName.trim()) return;
    setErrorMsg(null);
    const payload = buildCurrentTitleDraftPayload();

    try {
      await onSaveTitle(payload);
      showNotice(editingTitleId ? `Updated "${payload.title}"` : `Published "${payload.title}"`);
      resetTitleForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save title.');
    }
  };

  const handleToggleTitleFlag = async (item: TitleItem, field: 'isSpotlight' | 'isPublished' | 'accessTier') => {
    try {
      if (field === 'accessTier') {
        await onSaveTitle({
          ...item,
          accessTier: item.accessTier === 'vip' ? 'public' : 'vip',
        });
      } else if (field === 'isSpotlight') {
        await onSaveTitle({ ...item, isSpotlight: !item.isSpotlight });
      } else {
        await onSaveTitle({ ...item, isPublished: item.isPublished === false });
      }
      showNotice(`Updated "${item.title}"`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleAddEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSeriesObj || !epTitleInput.trim()) return;

    const sources: TitleItem['videoSources'] = [];
    if (epVideo1080Url.trim()) sources.push({ quality: '1080p HD', url: epVideo1080Url.trim() });
    if (epVideo480Url.trim()) sources.push({ quality: '480p Saver', url: epVideo480Url.trim() });
    if (sources.length === 0 && !epBunnyUrl.trim()) {
      sources.push({
        quality: '1080p HD',
        url: `kega://preview/${selectedSeriesObj.id}/s${seasonNumberInput}e${epNumberInput}`,
      });
    }

    const epId =
      editingEpisodeId ||
      `${selectedSeriesObj.id}-s${seasonNumberInput}e${epNumberInput}-${Date.now().toString().slice(-3)}`;

    const newEp: Episode = {
      id: epId,
      episodeNumber: Number(epNumberInput) || 1,
      title: epTitleInput.trim(),
      durationMinutes: Number(epDurationInput) || 45,
      thumbnailUrl: epThumbnailUrl.trim() || undefined,
      subtitleUrl: epSubtitleUrl.trim() || undefined,
      accessTier: epAccessTier,
      bunnyVideoId: epBunnyVideoId.trim() || undefined,
      bunnyLibraryId: epBunnyLibraryId.trim() || undefined,
      bunnyPlayerUrl: epBunnyUrl.trim() || undefined,
      downloadUrl: epDownloadUrl.trim() || undefined,
      synopsis: epSynopsisInput.trim() || 'Episode description.',
      videoSources: sources,
    };

    const existingSeasons = selectedSeriesObj.seasons ?? [];
    const hasSeason = existingSeasons.some((s) => s.seasonNumber === Number(seasonNumberInput));
    const updatedSeasons = hasSeason
      ? existingSeasons.map((s) => {
          if (s.seasonNumber !== Number(seasonNumberInput)) return s;
          const filtered = editingEpisodeId
            ? s.episodes.filter((ep) => ep.id !== editingEpisodeId)
            : s.episodes;
          return {
            ...s,
            episodes: [...filtered, newEp].sort((a, b) => a.episodeNumber - b.episodeNumber),
          };
        })
      : [
          ...existingSeasons,
          {
            seasonNumber: Number(seasonNumberInput),
            title: `Season ${seasonNumberInput}`,
            episodes: [newEp],
          },
        ].sort((a, b) => a.seasonNumber - b.seasonNumber);

    try {
      await onSaveTitle({ ...selectedSeriesObj, seasons: updatedSeasons });
      setEditingEpisodeId(null);
      setEpTitleInput('');
      setEpThumbnailUrl('');
      setEpSubtitleUrl('');
      setEpBunnyVideoId('');
      setEpBunnyLibraryId('');
      setEpBunnyUrl('');
      setEpVideo1080Url('');
      setEpVideo480Url('');
      setEpDownloadUrl('');
      setEpSynopsisInput('');
      if (!editingEpisodeId) {
        setEpNumberInput((n) => n + 1);
      }
      showNotice(
        editingEpisodeId
          ? `Updated S${seasonNumberInput}E${newEp.episodeNumber} in ${selectedSeriesObj.title}`
          : `Added S${seasonNumberInput}E${newEp.episodeNumber} to ${selectedSeriesObj.title}`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add episode.');
    }
  };

  const handleDeleteEpisode = async (series: TitleItem, seasonNum: number, epId: string) => {
    const updatedSeasons = (series.seasons ?? [])
      .map((s) =>
        s.seasonNumber === seasonNum
          ? { ...s, episodes: s.episodes.filter((ep) => ep.id !== epId) }
          : s,
      )
      .filter((s) => s.episodes.length > 0);
    await onSaveTitle({ ...series, seasons: updatedSeasons });
    showNotice('Episode removed');
  };

  const handleReorderEpisode = async (series: TitleItem, seasonNum: number, targetEpId: string) => {
    if (!draggedEpisode || draggedEpisode.seasonNum !== seasonNum || draggedEpisode.epId === targetEpId) {
      return;
    }
    const updatedSeasons = (series.seasons ?? []).map((s) => {
      if (s.seasonNumber !== seasonNum) return s;
      const list = [...s.episodes];
      const fromIndex = list.findIndex((e) => e.id === draggedEpisode.epId);
      const toIndex = list.findIndex((e) => e.id === targetEpId);
      if (fromIndex === -1 || toIndex === -1) return s;
      const [moved] = list.splice(fromIndex, 1);
      list.splice(toIndex, 0, moved);
      return { ...s, episodes: list.map((ep, idx) => ({ ...ep, episodeNumber: idx + 1 })) };
    });
    await onSaveTitle({ ...series, seasons: updatedSeasons });
    setDraggedEpisode(null);
    showNotice('Episodes reordered');
  };

  const handleSaveNarratorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!narName.trim()) return;
    const id =
      narIdEdit ||
      narName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    await onSaveNarrator({
      id,
      name: narName.trim(),
      handle: narHandle.trim() || `@${id.replace(/-/g, '')}`,
      tagline: narTagline.trim() || 'Kinyarwanda Film Interpreter',
      bio: narBio.trim() || 'Featured interpreter on KEGAFILMS.NET.',
      specialtyGenres: narGenres.length > 0 ? narGenres : ['Action'],
      featuredQuote: narQuote.trim() || '',
      accentColor: '#DC2626',
      avatarPreset: 'noir-crimson',
      avatarUrl: narAvatarUrl.trim() || undefined,
      followersCount: 0,
    });
    setNarIdEdit(null);
    setNarName('');
    setNarHandle('');
    setNarTagline('');
    setNarBio('');
    setNarQuote('');
    setNarAvatarUrl('');
    showNotice(`Saved interpreter "${narName.trim()}"`);
  };

  const handleExportJson = () => {
    const dbPayload: CatalogDatabase = {
      schemaVersion: '2.0.0',
      titles,
      narrators,
    };
    const blob = new Blob([JSON.stringify(dbPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kegafilms-catalog.json';
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Exported kegafilms-catalog.json');
  };

  const handleImportJson = async () => {
    try {
      const parsed = JSON.parse(importJsonText) as CatalogDatabase;
      await onImportCatalog(parsed);
      setImportJsonText('');
      showNotice('Catalog JSON imported');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid JSON syntax');
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] pb-16">
      <div className="mx-auto max-w-[1440px] px-4 pt-8 sm:px-6 lg:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <p className="text-xs font-semibold text-red-400">Private Admin Console · {user.email}</p>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              KEGAFILMS.NET Dashboard
            </h1>
          </div>

          {feedback && (
            <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300">
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>{feedback}</span>
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="rounded-lg border border-red-500/30 bg-red-600/10 px-4 py-2 text-xs font-semibold text-red-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Admin Section Tabs */}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-white/10 pb-4">
          {(
            [
              { id: 'overview', label: 'Overview & Analytics' },
              { id: 'titles', label: `Movies & Series (${titles.length})` },
              { id: 'episodes', label: `Episodes (${seriesList.length})` },
              { id: 'interpreters', label: `Interpreters (${narrators.length})` },
              {
                id: 'comments',
                label: `Comments (${commentsList.filter((c) => c.status === 'pending').length || commentsList.length})`,
              },
              { id: 'users', label: `Users (${usersList.length})` },
              {
                id: 'vip',
                label: `VIP Requests (${vipRequests.filter((r) => r.status === 'pending').length})`,
              },
              { id: 'settings', label: 'Settings & Ads' },
              { id: 'backup', label: 'Upload & Backup' },
            ] as { id: AdminTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-red-600 text-white'
                  : 'border border-white/10 bg-[#121216] text-zinc-300 hover:border-white/25'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 1. OVERVIEW & ANALYTICS */}
        {activeTab === 'overview' && analytics && (
          <div className="mt-8 space-y-8">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-[#121216] p-5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Published Catalog</span>
                  <Film className="h-4 w-4 text-red-400" aria-hidden="true" />
                </div>
                <p className="font-display mt-2 text-3xl font-extrabold text-white tabular-nums">
                  {analytics.publishedTitles}
                </p>
                <p className="mt-1 text-xs text-zinc-400 tabular-nums">
                  {analytics.totalMovies} Movies · {analytics.totalSeries} Series · {analytics.totalEpisodes} Episodes
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#121216] p-5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Tracked Views</span>
                  <BarChart3 className="h-4 w-4 text-red-400" aria-hidden="true" />
                </div>
                <p className="font-display mt-2 text-3xl font-extrabold text-white tabular-nums">
                  {formatViews(analytics.totalViews)}
                </p>
                <p className="mt-1 text-xs text-zinc-400 tabular-nums">
                  {formatViews(analytics.weeklyViews)} this week · {analytics.vipTitlesCount} VIP
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#121216] p-5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Registered Users</span>
                  <Users className="h-4 w-4 text-red-400" aria-hidden="true" />
                </div>
                <p className="font-display mt-2 text-3xl font-extrabold text-white tabular-nums">
                  {analytics.totalUsers}
                </p>
                <p className="mt-1 text-xs text-zinc-400 tabular-nums">
                  {analytics.activeVipUsers} Active VIP Members
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#121216] p-5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Pending VIP Requests</span>
                  <Crown className="h-4 w-4 text-amber-400" aria-hidden="true" />
                </div>
                <p className="font-display mt-2 text-3xl font-extrabold text-white tabular-nums">
                  {analytics.pendingVipRequests}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('vip')}
                  className="mt-1 text-xs font-semibold text-red-400 hover:underline"
                >
                  Review Requests
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#121216]">
              <div className="border-b border-white/10 px-5 py-4">
                <h2 className="font-display text-base font-bold text-white">
                  Top Viewed Titles
                </h2>
              </div>
              <div className="divide-y divide-white/10">
                {analytics.topViewedTitles.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-4 px-5 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white">{row.title}</p>
                      <p className="text-xs text-zinc-400 capitalize">
                        {row.type} · {row.accessTier === 'vip' ? 'VIP Only' : 'Public'}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-zinc-200 tabular-nums">
                      {row.views.toLocaleString()} views
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 2. MOVIES & SERIES MANAGEMENT */}
        {activeTab === 'titles' && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleSaveTitleSubmit}
              className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-5 sm:p-6 lg:col-span-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-white">
                  {editingTitleId ? 'Edit Title' : 'Add Movie or Series'}
                </h2>
                {editingTitleId && (
                  <button
                    type="button"
                    onClick={resetTitleForm}
                    className="text-xs font-semibold text-red-400 hover:underline"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Title</span>
                <input
                  type="text"
                  required
                  value={titleName}
                  onChange={(e) => setTitleName(e.target.value)}
                  placeholder="e.g. Kigali Shadow"
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Format</span>
                  <select
                    value={contentType}
                    onChange={(e) => setContentType(e.target.value as ContentType)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2.5 text-sm text-white"
                  >
                    <option value="movie">Movie</option>
                    <option value="series">Series</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Year</span>
                  <input
                    type="number"
                    min={1950}
                    max={2040}
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Min</span>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Country</span>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Rwanda"
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Access Tier</span>
                  <select
                    value={accessTier}
                    onChange={(e) => setAccessTier(e.target.value as AccessTier)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2.5 text-sm text-white"
                  >
                    <option value="public">Public (Free)</option>
                    <option value="vip">VIP Only</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Interpreter</span>
                  <select
                    value={narratorId}
                    onChange={(e) => setNarratorId(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2.5 text-sm text-white"
                  >
                    <option value="">None (Original Audio)</option>
                    {narrators.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Audio Type</span>
                  <select
                    value={audioType}
                    onChange={(e) => setAudioType(e.target.value as AudioType)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2.5 text-sm text-white"
                  >
                    <option value="Agasobanuye">Agasobanuye</option>
                    <option value="Original Audio">Original Audio</option>
                    <option value="Subtitled">Subtitled</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Poster Theme</span>
                  <select
                    value={posterArtStyle}
                    onChange={(e) => setPosterArtStyle(e.target.value as PosterArtStyle)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2.5 text-sm text-white"
                  >
                    {ART_STYLES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <span className="text-xs font-medium text-zinc-400">Genres</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ALL_GENRES.map((g) => {
                    const selected = selectedGenres.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() =>
                          setSelectedGenres((prev) =>
                            prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g],
                          )
                        }
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          selected
                            ? 'bg-red-600 text-white'
                            : 'border border-white/10 bg-[#09090B] text-zinc-400'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>

              <MediaDropzone
                kind="image"
                label="Poster Image (Drag & Drop or URL)"
                value={posterUrl}
                onServerUpload={onUploadMedia}
                onChange={(uri) => setPosterUrl(uri)}
              />

              <MediaDropzone
                kind="image"
                label="Backdrop Image (Drag & Drop or URL)"
                value={backdropUrl}
                onServerUpload={onUploadMedia}
                onChange={(uri) => setBackdropUrl(uri)}
              />

              <BunnyVideoUploader
                label="Bunny Stream Video Upload (Direct Resumable TUS · Up to 4 GB)"
                videoTitleHint={titleName}
                bunnyStatus={adminData?.bunnyStatus}
                currentVideoId={bunnyVideoId}
                currentPlayerUrl={bunnyPlayerUrl}
                onCreateUploadSession={(params) =>
                  onCreateBunnyUpload({
                    ...params,
                    titleId: editingTitleId ?? undefined,
                  })
                }
                onUploadComplete={async ({
                  videoId,
                  libraryId,
                  playerUrl,
                  durationSeconds,
                  fileName,
                }) => {
                  const measuredMin =
                    durationSeconds && durationSeconds > 0
                      ? Math.max(1, Math.round(durationSeconds / 60))
                      : undefined;
                  if (measuredMin) {
                    setDurationMinutes(measuredMin);
                  }
                  setBunnyVideoId(videoId);
                  setBunnyLibraryId(libraryId);
                  setBunnyPlayerUrl(playerUrl);

                  const cleanFallback =
                    titleName.trim() ||
                    fileName.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();
                  if (!titleName.trim()) {
                    setTitleName(cleanFallback);
                  }

                  const draftPayload = !editingTitleId
                    ? buildCurrentTitleDraftPayload(
                        cleanFallback,
                        videoId,
                        libraryId,
                        playerUrl,
                        measuredMin,
                      )
                    : undefined;

                  const saved = await onCompleteBunnyUpload({
                    videoId,
                    libraryId,
                    titleId: editingTitleId ?? undefined,
                    durationSeconds,
                    titleFallback: cleanFallback,
                    autoCreateTitlePayload: draftPayload
                      ? (draftPayload as unknown as Record<string, unknown>)
                      : undefined,
                  });

                  if (saved.title) {
                    setEditingTitleId(saved.title.id);
                    showNotice(
                      `Saved Bunny Video ID & Player URL to "${saved.title.title}"`,
                    );
                  } else {
                    showNotice('Bunny upload complete — Video ID and Player URL attached.');
                  }
                }}
                onClear={() => {
                  setBunnyVideoId('');
                  setBunnyLibraryId('');
                  setBunnyPlayerUrl('');
                }}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">
                    Bunny Stream Player URL
                  </span>
                  <input
                    type="url"
                    value={bunnyPlayerUrl}
                    onChange={(e) => setBunnyPlayerUrl(e.target.value)}
                    placeholder="https://player.mediadelivery.net/play/831639/..."
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white focus:border-red-600 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">
                    Bunny Video ID (Auto-filled on upload)
                  </span>
                  <input
                    type="text"
                    value={bunnyVideoId}
                    onChange={(e) => setBunnyVideoId(e.target.value)}
                    placeholder="e.g. b22b4caf-771f-40cc-bb8f-78360575c63a"
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 font-mono text-xs text-white focus:border-red-600 focus:outline-none"
                  />
                </label>
              </div>

              {contentType === 'movie' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <MediaDropzone
                    kind="video"
                    label="1080p HD External Video URL (Optional)"
                    value={video1080Url}
                    onChange={(uri) => {
                      setVideo1080Url(uri);
                      if (
                        isRealDownloadableSource(uri) &&
                        (!downloadUrl.trim() || downloadUrl.trim() === '#offline-ready')
                      ) {
                        setDownloadUrl(uri);
                      }
                    }}
                  />
                  <MediaDropzone
                    kind="video"
                    label="480p Data Saver External URL (Optional)"
                    value={video480Url}
                    onChange={(uri) => {
                      setVideo480Url(uri);
                      if (
                        isRealDownloadableSource(uri) &&
                        (!downloadUrl.trim() || downloadUrl.trim() === '#offline-ready')
                      ) {
                        setDownloadUrl(uri);
                      }
                    }}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Trailer URL</span>
                  <input
                    type="text"
                    value={trailerUrl}
                    onChange={(e) => setTrailerUrl(e.target.value)}
                    placeholder="https://youtube.com/... or .mp4"
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white"
                  />
                </label>
                <div className="block">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-400">Download URL</span>
                    {isRealDownloadableSource(video1080Url) && (
                      <button
                        type="button"
                        onClick={() => setDownloadUrl(video1080Url)}
                        className="text-[11px] font-semibold text-red-400 hover:underline"
                      >
                        Use 1080p MP4
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={downloadUrl}
                    onChange={(e) => setDownloadUrl(e.target.value)}
                    placeholder="https://... or /api/media/..."
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white"
                  />
                </div>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Subtitles URL (.vtt)</span>
                <input
                  type="text"
                  value={subtitleUrl}
                  onChange={(e) => setSubtitleUrl(e.target.value)}
                  placeholder="https://.../subtitles.vtt or /api/media/..."
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white"
                />
              </label>

              {editingTitleId &&
                (isRealDownloadableSource(downloadUrl) ||
                  isRealDownloadableSource(video1080Url) ||
                  isRealDownloadableSource(video480Url)) && (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-emerald-300">
                        KEGAFILMS Movie Download URL
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyDownloadUrl(
                            `${window.location.origin}/api/titles/${encodeURIComponent(editingTitleId)}/download`,
                            titleName || editingTitleId,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy URL</span>
                      </button>
                    </div>
                    <p className="mt-1 truncate font-mono text-[11px] text-zinc-300">
                      {`${window.location.origin}/api/titles/${encodeURIComponent(editingTitleId)}/download`}
                    </p>
                  </div>
                )}

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Description / Synopsis</span>
                <textarea
                  rows={3}
                  value={synopsis}
                  onChange={(e) => setSynopsis(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#09090B] p-3 text-sm text-white"
                />
              </label>

              <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-zinc-300">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="h-4 w-4 accent-red-600"
                  />
                  <span>Published</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isTrending}
                    onChange={(e) => setIsTrending(e.target.checked)}
                    className="h-4 w-4 accent-red-600"
                  />
                  <span>Trending</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isSpotlight}
                    onChange={(e) => setIsSpotlight(e.target.checked)}
                    className="h-4 w-4 accent-red-600"
                  />
                  <span>Featured Hero</span>
                </label>
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-500"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{editingTitleId ? 'Save Title Changes' : 'Publish Title'}</span>
              </button>
            </form>

            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#121216]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
                  <h3 className="font-display text-base font-bold text-white">
                    Catalog Records ({titles.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const lines = titles
                        .map((item) => {
                          const href = resolveMovieDownloadHref(
                            item,
                            undefined,
                            window.location.origin,
                          );
                          return href ? `${item.title}: ${href}` : null;
                        })
                        .filter((line): line is string => Boolean(line));
                      if (lines.length === 0) {
                        setErrorMsg(
                          'No movies currently have an uploaded MP4 or external Download URL. Edit a movie and upload an MP4 or paste a Download URL first.',
                        );
                        return;
                      }
                      void copyDownloadUrl(lines.join('\n'), `${lines.length} title(s)`);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy All Download URLs</span>
                  </button>
                </div>
                <div className="divide-y divide-white/10">
                  {titles.map((item) => {
                    const nar = narrators.find((n) => n.id === item.narratorId);
                    const downloadHref = resolveMovieDownloadHref(
                      item,
                      undefined,
                      typeof window !== 'undefined' ? window.location.origin : '',
                    );
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-display truncate text-sm font-bold text-white">
                            {item.title}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-zinc-400 tabular-nums">
                            {item.type === 'series' ? 'Series' : 'Movie'} · {item.year} ·{' '}
                            {item.country ?? 'Rwanda'} · {nar ? nar.name : item.audioType} ·{' '}
                            <span className={item.accessTier === 'vip' ? 'text-amber-400' : 'text-zinc-300'}>
                              {item.accessTier === 'vip' ? 'VIP' : 'Public'}
                            </span>
                            {item.bunnyPlayerUrl && (
                              <span className="text-emerald-400"> · Bunny Stream</span>
                            )}
                            {item.videoSources.some((v) => isIdbMediaUri(v.url) || v.url.startsWith('/api/media/')) && (
                              <span className="text-emerald-400"> · MP4</span>
                            )}
                            {downloadHref && (
                              <span className="text-sky-400"> · Download Ready</span>
                            )}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {downloadHref && (
                            <button
                              type="button"
                              onClick={() => void copyDownloadUrl(downloadHref, item.title)}
                              title="Copy direct download URL"
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 text-[11px] font-medium text-sky-300 hover:bg-sky-500/20"
                            >
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              <span>Download URL</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleToggleTitleFlag(item, 'isSpotlight')}
                            title="Feature or unfeature"
                            className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
                              item.isSpotlight
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : 'border-white/10 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Star className="h-3 w-3" aria-hidden="true" />
                            <span>{item.isSpotlight ? 'Featured' : 'Feature'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleTitleFlag(item, 'accessTier')}
                            className={`inline-flex h-8 items-center rounded-md border px-2 text-[11px] font-medium ${
                              item.accessTier === 'vip'
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : 'border-white/10 text-zinc-300 hover:text-white'
                            }`}
                          >
                            {item.accessTier === 'vip' ? 'VIP' : 'Public'}
                          </button>

                          <button
                            type="button"
                            onClick={() => loadTitleForEdit(item)}
                            className="h-8 rounded-md border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteTitle(item.id).then(() => showNotice('Title deleted'))}
                            aria-label={`Delete ${item.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. EPISODES MANAGEMENT */}
        {activeTab === 'episodes' && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleAddEpisode}
              className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-6 lg:col-span-5"
            >
              <h2 className="font-display text-lg font-bold text-white">Add Series Episode</h2>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Series</span>
                <select
                  value={selectedSeriesObj?.id ?? ''}
                  onChange={(e) => setSelectedSeriesId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                >
                  {seriesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-4 gap-2.5">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Season</span>
                  <input
                    type="number"
                    min={1}
                    value={seasonNumberInput}
                    onChange={(e) => setSeasonNumberInput(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2.5 text-sm text-white tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Ep #</span>
                  <input
                    type="number"
                    min={1}
                    value={epNumberInput}
                    onChange={(e) => setEpNumberInput(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2.5 text-sm text-white tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Min</span>
                  <input
                    type="number"
                    min={1}
                    value={epDurationInput}
                    onChange={(e) => setEpDurationInput(Number(e.target.value))}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2.5 text-sm text-white tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Access</span>
                  <select
                    value={epAccessTier}
                    onChange={(e) => setEpAccessTier(e.target.value as AccessTier)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-2 text-xs text-white"
                  >
                    <option value="public">Public</option>
                    <option value="vip">VIP</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Episode Title</span>
                <input
                  type="text"
                  required
                  value={epTitleInput}
                  onChange={(e) => setEpTitleInput(e.target.value)}
                  placeholder="Episode title"
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                />
              </label>

              <MediaDropzone
                kind="image"
                label="Episode Thumbnail (Drag & Drop or URL)"
                value={epThumbnailUrl}
                onServerUpload={onUploadMedia}
                onChange={(uri) => setEpThumbnailUrl(uri)}
              />

              <BunnyVideoUploader
                label="Episode Bunny Stream Video (Direct Resumable TUS · Up to 4 GB)"
                videoTitleHint={
                  selectedSeriesObj
                    ? `${selectedSeriesObj.title} S${seasonNumberInput}E${epNumberInput} ${epTitleInput}`.trim()
                    : epTitleInput
                }
                bunnyStatus={adminData?.bunnyStatus}
                currentVideoId={epBunnyVideoId}
                currentPlayerUrl={epBunnyUrl}
                onCreateUploadSession={(params) =>
                  onCreateBunnyUpload({
                    ...params,
                    titleId: selectedSeriesObj?.id,
                    episodeId: editingEpisodeId ?? undefined,
                  })
                }
                onUploadComplete={async ({
                  videoId,
                  libraryId,
                  playerUrl,
                  durationSeconds,
                  fileName,
                }) => {
                  const measuredMin =
                    durationSeconds && durationSeconds > 0
                      ? Math.max(1, Math.round(durationSeconds / 60))
                      : undefined;
                  if (measuredMin) setEpDurationInput(measuredMin);
                  setEpBunnyVideoId(videoId);
                  setEpBunnyLibraryId(libraryId);
                  setEpBunnyUrl(playerUrl);

                  const fallbackEpTitle =
                    epTitleInput.trim() ||
                    fileName.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim() ||
                    `Episode ${epNumberInput}`;
                  if (!epTitleInput.trim()) setEpTitleInput(fallbackEpTitle);

                  if (selectedSeriesObj) {
                    const res = await onCompleteBunnyUpload({
                      videoId,
                      libraryId,
                      titleId: selectedSeriesObj.id,
                      episodeId: editingEpisodeId ?? undefined,
                      seasonNumber: Number(seasonNumberInput) || 1,
                      episodeNumber: Number(epNumberInput) || 1,
                      durationSeconds,
                      episodePayload: {
                        title: fallbackEpTitle,
                        durationMinutes: measuredMin ?? (Number(epDurationInput) || 45),
                        synopsis: epSynopsisInput.trim() || 'Episode description.',
                        thumbnailUrl: epThumbnailUrl.trim() || undefined,
                        subtitleUrl: epSubtitleUrl.trim() || undefined,
                        accessTier: epAccessTier,
                        downloadUrl: epDownloadUrl.trim() || undefined,
                      },
                    });
                    if (res.savedEpisodeId) {
                      setEditingEpisodeId(res.savedEpisodeId);
                    }
                    showNotice(
                      `Saved Bunny Video ID & Player URL to ${selectedSeriesObj.title} S${seasonNumberInput}E${epNumberInput}`,
                    );
                  } else {
                    showNotice('Bunny episode upload complete — select a series and save.');
                  }
                }}
                onClear={() => {
                  setEpBunnyVideoId('');
                  setEpBunnyLibraryId('');
                  setEpBunnyUrl('');
                }}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Bunny Stream Player URL</span>
                  <input
                    type="url"
                    value={epBunnyUrl}
                    onChange={(e) => setEpBunnyUrl(e.target.value)}
                    placeholder="https://player.mediadelivery.net/play/..."
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Episode Bunny Video ID</span>
                  <input
                    type="text"
                    value={epBunnyVideoId}
                    onChange={(e) => setEpBunnyVideoId(e.target.value)}
                    placeholder="Auto-filled after upload"
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 font-mono text-xs text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <MediaDropzone
                  kind="video"
                  label="Episode 1080p External URL (Optional)"
                  value={epVideo1080Url}
                  onChange={(uri) => {
                    setEpVideo1080Url(uri);
                    if (isRealDownloadableSource(uri) && !epDownloadUrl.trim()) {
                      setEpDownloadUrl(uri);
                    }
                  }}
                />

                <MediaDropzone
                  kind="video"
                  label="Episode 480p External URL (Optional)"
                  value={epVideo480Url}
                  onChange={(uri) => {
                    setEpVideo480Url(uri);
                    if (isRealDownloadableSource(uri) && !epDownloadUrl.trim()) {
                      setEpDownloadUrl(uri);
                    }
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Episode Download URL</span>
                  <input
                    type="text"
                    value={epDownloadUrl}
                    onChange={(e) => setEpDownloadUrl(e.target.value)}
                    placeholder="https://... or /api/media/..."
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Episode Subtitles (.vtt)</span>
                  <input
                    type="text"
                    value={epSubtitleUrl}
                    onChange={(e) => setEpSubtitleUrl(e.target.value)}
                    placeholder="https://.../ep.vtt"
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Episode Description</span>
                <textarea
                  rows={2}
                  value={epSynopsisInput}
                  onChange={(e) => setEpSynopsisInput(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#09090B] p-3 text-sm text-white"
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-500"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{editingEpisodeId ? 'Save Episode Changes' : 'Add Episode'}</span>
                </button>
                {editingEpisodeId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEpisodeId(null);
                      setEpTitleInput('');
                      setEpThumbnailUrl('');
                      setEpSubtitleUrl('');
                      setEpBunnyVideoId('');
                      setEpBunnyLibraryId('');
                      setEpBunnyUrl('');
                      setEpVideo1080Url('');
                      setEpVideo480Url('');
                      setEpDownloadUrl('');
                      setEpSynopsisInput('');
                    }}
                    className="min-h-[44px] rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-zinc-300 hover:bg-white/10"
                  >
                    New
                  </button>
                )}
              </div>
            </form>

            <div className="space-y-4 lg:col-span-7">
              {selectedSeriesObj ? (
                (selectedSeriesObj.seasons ?? []).map((season) => (
                  <div
                    key={season.seasonNumber}
                    className="overflow-hidden rounded-2xl border border-white/10 bg-[#121216]"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                      <h3 className="font-display text-sm font-bold text-white">
                        {selectedSeriesObj.title} · {season.title}
                      </h3>
                      <span className="text-[11px] text-zinc-400">Drag rows to reorder</span>
                    </div>
                    <div className="divide-y divide-white/10">
                      {season.episodes.map((ep) => (
                        <div
                          key={ep.id}
                          draggable
                          onDragStart={() =>
                            setDraggedEpisode({ seasonNum: season.seasonNumber, epId: ep.id })
                          }
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() =>
                            void handleReorderEpisode(selectedSeriesObj, season.seasonNumber, ep.id)
                          }
                          onDragEnd={() => setDraggedEpisode(null)}
                          className="flex cursor-grab items-center justify-between gap-3 px-5 py-3 hover:bg-white/5"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <GripVertical className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white">
                                <span className="font-mono text-red-400">E{ep.episodeNumber}</span> ·{' '}
                                {ep.title}
                              </p>
                              <p className="truncate text-xs text-zinc-400 tabular-nums">
                                {ep.durationMinutes}m · {ep.accessTier === 'vip' ? 'VIP' : 'Public'}
                                {ep.bunnyPlayerUrl ? ' · Bunny Stream' : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEpisodeId(ep.id);
                                setSeasonNumberInput(season.seasonNumber);
                                setEpNumberInput(ep.episodeNumber);
                                setEpTitleInput(ep.title);
                                setEpDurationInput(ep.durationMinutes);
                                setEpAccessTier(ep.accessTier ?? 'public');
                                setEpThumbnailUrl(ep.thumbnailUrl ?? '');
                                setEpBunnyVideoId(ep.bunnyVideoId ?? '');
                                setEpBunnyLibraryId(ep.bunnyLibraryId ?? '');
                                setEpBunnyUrl(ep.bunnyPlayerUrl ?? '');
                                setEpVideo1080Url(
                                  ep.videoSources.find((s) => s.quality === '1080p HD')?.url ?? '',
                                );
                                setEpVideo480Url(
                                  ep.videoSources.find((s) => s.quality === '480p Saver')?.url ?? '',
                                );
                                setEpSubtitleUrl(ep.subtitleUrl ?? '');
                                setEpDownloadUrl(ep.downloadUrl ?? '');
                                setEpSynopsisInput(ep.synopsis ?? '');
                              }}
                              className="h-8 rounded-md border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteEpisode(selectedSeriesObj, season.seasonNumber, ep.id)
                              }
                              aria-label={`Delete episode ${ep.title}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-zinc-400">Create a series first to manage episodes.</p>
              )}
            </div>
          </div>
        )}

        {/* 4. INTERPRETERS MANAGEMENT */}
        {activeTab === 'interpreters' && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleSaveNarratorSubmit}
              className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-6 lg:col-span-5"
            >
              <h2 className="font-display text-lg font-bold text-white">
                {narIdEdit ? 'Edit Interpreter' : 'Add Interpreter'}
              </h2>
              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Name</span>
                <input
                  type="text"
                  required
                  value={narName}
                  onChange={(e) => setNarName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Handle</span>
                  <input
                    type="text"
                    value={narHandle}
                    onChange={(e) => setNarHandle(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Tagline</span>
                  <input
                    type="text"
                    value={narTagline}
                    onChange={(e) => setNarTagline(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                  />
                </label>
              </div>
              <MediaDropzone
                kind="image"
                label="Profile Photo (Drag & Drop or URL)"
                value={narAvatarUrl}
                onServerUpload={onUploadMedia}
                onChange={(uri) => setNarAvatarUrl(uri)}
              />
              <div>
                <span className="text-xs font-medium text-zinc-400">Specialty Genres</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ALL_GENRES.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() =>
                        setNarGenres((prev) =>
                          prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g],
                        )
                      }
                      className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                        narGenres.includes(g)
                          ? 'bg-red-600 text-white'
                          : 'border border-white/10 bg-[#09090B] text-zinc-400'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Biography</span>
                <textarea
                  rows={2}
                  value={narBio}
                  onChange={(e) => setNarBio(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#09090B] p-3 text-sm text-white"
                />
              </label>
              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-500"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{narIdEdit ? 'Update Interpreter' : 'Save Interpreter'}</span>
              </button>
            </form>

            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#121216] lg:col-span-7">
              <div className="border-b border-white/10 px-5 py-4">
                <h3 className="font-display text-base font-bold text-white">
                  Interpreters ({narrators.length})
                </h3>
              </div>
              <div className="divide-y divide-white/10">
                {narrators.map((n) => (
                  <div key={n.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-white">{n.name}</p>
                      <p className="truncate text-xs text-zinc-400">
                        {n.tagline} · {n.specialtyGenres.join(', ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNarIdEdit(n.id);
                          setNarName(n.name);
                          setNarHandle(n.handle);
                          setNarTagline(n.tagline);
                          setNarBio(n.bio);
                          setNarQuote(n.featuredQuote);
                          setNarAvatarUrl(n.avatarUrl ?? '');
                          setNarGenres(n.specialtyGenres);
                        }}
                        className="h-8 rounded-md border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteNarrator(n.id).then(() => showNotice('Interpreter removed'))}
                        aria-label={`Delete ${n.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 4B. COMMENTS MODERATION */}
        {activeTab === 'comments' && (
          <div className="mt-8 overflow-hidden rounded-2xl border border-white/10 bg-[#121216]">
            <div className="border-b border-white/10 px-5 py-4">
              <h2 className="font-display text-base font-bold text-white">
                Viewer Comments Moderation ({commentsList.length})
              </h2>
            </div>
            {commentsList.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">No comments submitted yet.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {commentsList.map((cmt) => (
                  <div
                    key={cmt.id}
                    className="flex flex-wrap items-start justify-between gap-4 px-5 py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white">
                        {cmt.userName}{' '}
                        <span className="font-normal text-zinc-400">
                          on {cmt.titleName ?? cmt.titleId} ·{' '}
                          {new Date(cmt.createdAt).toLocaleString()}
                        </span>
                      </p>
                      <p className="mt-1 text-sm text-zinc-300">{cmt.body}</p>
                      <p className="mt-1 text-[11px] font-semibold capitalize text-zinc-400">
                        Status:{' '}
                        <span
                          className={
                            cmt.status === 'approved'
                              ? 'text-emerald-400'
                              : cmt.status === 'pending'
                                ? 'text-amber-400'
                                : 'text-red-400'
                          }
                        >
                          {cmt.status}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {cmt.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() =>
                            void onModerateComment(cmt.id, 'approved').then(() =>
                              showNotice('Comment approved'),
                            )
                          }
                          className="h-8 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          Approve
                        </button>
                      )}
                      {cmt.status !== 'hidden' && (
                        <button
                          type="button"
                          onClick={() =>
                            void onModerateComment(cmt.id, 'hidden').then(() =>
                              showNotice('Comment hidden'),
                            )
                          }
                          className="h-8 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10"
                        >
                          Hide
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void onDeleteComment(cmt.id).then(() =>
                            showNotice('Comment deleted'),
                          )
                        }
                        aria-label="Delete comment"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. USERS MANAGEMENT */}
        {activeTab === 'users' && (
          <div className="mt-8 overflow-hidden rounded-2xl border border-white/10 bg-[#121216]">
            <div className="border-b border-white/10 px-5 py-4">
              <h2 className="font-display text-base font-bold text-white">
                Registered Accounts ({usersList.length})
              </h2>
            </div>
            {usersList.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">No registered users yet.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {usersList.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                  >
                    <div>
                      <p className="text-sm font-bold text-white">
                        {u.name} <span className="font-normal text-zinc-400">({u.email})</span>
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-400 capitalize">
                        Role: {u.role} · Status: {u.status} · VIP: {u.vipStatus}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateUser(u.id, {
                            vipStatus: u.vipStatus === 'active' ? 'none' : 'active',
                          }).then(() => showNotice('Updated VIP status'))
                        }
                        className="h-8 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10"
                      >
                        {u.vipStatus === 'active' ? 'Revoke VIP' : 'Grant VIP'}
                      </button>
                      {u.id !== user.id && (
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateUser(u.id, {
                              status: u.status === 'active' ? 'suspended' : 'active',
                            }).then(() => showNotice('Updated account status'))
                          }
                          className={`h-8 rounded-md border px-3 text-xs font-medium ${
                            u.status === 'suspended'
                              ? 'border-emerald-500/40 text-emerald-300'
                              : 'border-red-500/40 text-red-300'
                          }`}
                        >
                          {u.status === 'suspended' ? 'Activate' : 'Suspend'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 6. VIP REQUESTS */}
        {activeTab === 'vip' && (
          <div className="mt-8 overflow-hidden rounded-2xl border border-white/10 bg-[#121216]">
            <div className="border-b border-white/10 px-5 py-4">
              <h2 className="font-display text-base font-bold text-white">
                VIP Membership Requests ({vipRequests.length})
              </h2>
            </div>
            {vipRequests.length === 0 ? (
              <p className="p-6 text-sm text-zinc-400">No VIP requests submitted yet.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {vipRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                  >
                    <div>
                      <p className="text-sm font-bold text-white">
                        {req.userName} ({req.userEmail}) —{' '}
                        <span className="capitalize text-amber-400">{req.plan} Plan</span>
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        Ref: <span className="font-mono text-zinc-200">{req.paymentReference}</span>
                        {req.notes ? ` · ${req.notes}` : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500 capitalize">
                        Status: {req.status} · Submitted {new Date(req.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {req.status === 'pending' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void onReviewVipRequest(req.id, 'approve').then(() =>
                              showNotice(`Approved VIP for ${req.userName}`),
                            )
                          }
                          className="h-9 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          Approve VIP
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onReviewVipRequest(req.id, 'reject').then(() =>
                              showNotice(`Rejected VIP for ${req.userName}`),
                            )
                          }
                          className="h-9 rounded-lg border border-red-500/40 bg-red-600/10 px-3.5 text-xs font-semibold text-red-300 hover:bg-red-600/20"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs font-semibold capitalize text-zinc-400">
                        {req.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 7. WEBSITE SETTINGS & ADVERTISEMENTS */}
        {activeTab === 'settings' && settingsForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onSaveSettings(settingsForm).then(() =>
                showNotice('Website & AdSense settings saved'),
              );
            }}
            className="mt-8 grid gap-8 lg:grid-cols-2"
          >
            <div className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-6">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-red-400" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-white">Website & Social Links</h2>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Site Name</span>
                <input
                  type="text"
                  value={settingsForm.siteName}
                  onChange={(e) => setSettingsForm({ ...settingsForm, siteName: e.target.value })}
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Tagline</span>
                <input
                  type="text"
                  value={settingsForm.tagline}
                  onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })}
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">WhatsApp URL</span>
                <input
                  type="url"
                  value={settingsForm.whatsappUrl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, whatsappUrl: e.target.value })}
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Instagram URL</span>
                <input
                  type="url"
                  value={settingsForm.instagramUrl}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, instagramUrl: e.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">VIP Notice Message</span>
                <textarea
                  rows={2}
                  value={settingsForm.vipNoticeText}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, vipNoticeText: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#09090B] p-3 text-sm text-white"
                />
              </label>
            </div>

            <div className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-6">
              <h2 className="font-display text-lg font-bold text-white">
                Google AdSense & ads.txt
              </h2>
              <p className="text-xs leading-relaxed text-zinc-400">
                Ads never render inside the Admin Dashboard or over video players. Live ads appear only after Google approves your domain and you supply your Publisher Client ID and Slot IDs.
              </p>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-200">
                <input
                  type="checkbox"
                  checked={settingsForm.adsEnabled}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, adsEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-red-600"
                />
                <span>Enable AdSense Placements on Public Pages</span>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">
                  AdSense Publisher Client ID (e.g. ca-pub-1234567890123456)
                </span>
                <input
                  type="text"
                  value={settingsForm.adsenseClientId}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, adsenseClientId: e.target.value })
                  }
                  placeholder="ca-pub-..."
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 font-mono text-xs text-white"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Banner Slot ID</span>
                  <input
                    type="text"
                    value={settingsForm.bannerSlotId}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, bannerSlotId: e.target.value })
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 font-mono text-xs text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-zinc-400">Inline Slot ID</span>
                  <input
                    type="text"
                    value={settingsForm.inlineSlotId}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, inlineSlotId: e.target.value })
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 font-mono text-xs text-white"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-zinc-400">
                  ads.txt Content (served at /ads.txt)
                </span>
                <textarea
                  rows={3}
                  value={settingsForm.adsTxtContent}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, adsTxtContent: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#09090B] p-3 font-mono text-xs text-white"
                />
              </label>

              <button
                type="submit"
                className="min-h-[44px] w-full rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-500"
              >
                Save All Settings
              </button>
            </div>
          </form>
        )}

        {/* 8. UPLOAD & BACKUP */}
        {activeTab === 'backup' && (
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#121216] p-6">
              <h2 className="font-display text-lg font-bold text-white">
                Base44 / Catalog Migration & Backup
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Export your current KEGAFILMS database as JSON or import an exported Base44 movie, series, and interpreter JSON payload directly.
              </p>

              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Export Catalog JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onResetCatalog().then(() => showNotice('Demo catalog restored'))}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Reset Seed Catalog</span>
                </button>
              </div>

              <h3 className="font-display mt-6 text-sm font-bold text-white">Import JSON</h3>
              <textarea
                rows={6}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder='{"schemaVersion": "2.0.0", "titles": [...], "narrators": [...]}'
                className="mt-2 w-full rounded-lg border border-white/15 bg-[#09090B] p-3 font-mono text-xs text-zinc-200"
              />
              <button
                type="button"
                onClick={() => void handleImportJson()}
                className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Catalog JSON</span>
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#121216] p-6">
              <h2 className="font-display text-lg font-bold text-white">Database Schema Preview</h2>
              <pre className="mt-3 max-h-[420px] overflow-auto rounded-lg border border-white/10 bg-[#09090B] p-4 font-mono text-xs text-zinc-300">
                {JSON.stringify(
                  {
                    counts: { titles: titles.length, narrators: narrators.length },
                    sampleTitle: titles[0],
                  },
                  null,
                  2,
                )}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
