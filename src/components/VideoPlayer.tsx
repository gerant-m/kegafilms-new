import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VideoSource } from '../types/cinema';
import { isRealDownloadableSource, resolveDirectSourceUrl } from '../utils/downloadUrl';
import { formatTimecode } from '../utils/formatters';
import { getMediaBlobUrl, isIdbMediaUri } from '../utils/mediaStorage';

interface VideoPlayerProps {
  title: string;
  subtitle?: string;
  narratorName?: string;
  posterUrl?: string;
  subtitleUrl?: string;
  durationMinutes: number;
  bunnyPlayerUrl?: string;
  videoSources: VideoSource[];
  initialTimeSeconds?: number;
  downloadUrl?: string;
  isLockedVip?: boolean;
  isSavedWatchLater: boolean;
  hasPreviousEpisode?: boolean;
  hasNextEpisode?: boolean;
  nextEpisodeLabel?: string;
  onPreviousEpisode?: () => void;
  onNextEpisode?: () => void;
  onToggleWatchLater: () => void;
  onProgressUpdate: (currentTime: number, totalDuration: number) => void;
  onOpenVip?: () => void;
  onOpenAuth?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export function normalizeBunnyEmbedUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol !== 'https:' ||
      (parsed.hostname !== 'player.mediadelivery.net' &&
        parsed.hostname !== 'iframe.mediadelivery.net')
    ) {
      return null;
    }

    // Convert /play/{libId}/{videoId} -> /embed/{libId}/{videoId}
    let pathname = parsed.pathname;
    if (pathname.startsWith('/play/')) {
      pathname = pathname.replace('/play/', '/embed/');
    }

    const embedUrl = new URL(`https://iframe.mediadelivery.net${pathname}`);
    embedUrl.searchParams.set('autoplay', 'false');
    embedUrl.searchParams.set('preload', 'true');
    embedUrl.searchParams.set('responsive', 'true');
    return embedUrl.toString();
  } catch {
    return null;
  }
}

export function VideoPlayer({
  title,
  subtitle,
  narratorName,
  posterUrl,
  subtitleUrl,
  durationMinutes,
  bunnyPlayerUrl,
  videoSources,
  initialTimeSeconds = 0,
  downloadUrl,
  isLockedVip = false,
  isSavedWatchLater,
  hasPreviousEpisode = false,
  hasNextEpisode = false,
  nextEpisodeLabel,
  onPreviousEpisode,
  onNextEpisode,
  onToggleWatchLater,
  onProgressUpdate,
  onOpenVip,
  onOpenAuth,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const normalizedBunnyUrl = useMemo(
    () => normalizeBunnyEmbedUrl(bunnyPlayerUrl),
    [bunnyPlayerUrl],
  );

  const [playerMode, setPlayerMode] = useState<'bunny' | 'direct'>(
    normalizedBunnyUrl ? 'bunny' : 'direct',
  );
  const [bunnyLoading, setBunnyLoading] = useState(Boolean(normalizedBunnyUrl));
  const [bunnyError, setBunnyError] = useState<string | null>(null);

  const [selectedQuality, setSelectedQuality] = useState<VideoSource['quality']>(
    videoSources[0]?.quality ?? '1080p HD',
  );
  const currentSource = useMemo(
    () => videoSources.find((s) => s.quality === selectedQuality) ?? videoSources[0],
    [videoSources, selectedQuality],
  );

  const isVirtualStream = !currentSource?.url || currentSource.url.startsWith('kega://');
  const [nativeError, setNativeError] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [resolvedVideoUrl, setResolvedVideoUrl] = useState<string | null>(null);
  const [resolvedPosterUrl, setResolvedPosterUrl] = useState<string | undefined>(posterUrl);
  const useCanvasEngine = isVirtualStream;

  const effectiveDownloadUrl = useMemo(() => {
    if (isLockedVip) return null;
    if (downloadUrl && downloadUrl.startsWith('/api/titles/')) {
      return downloadUrl;
    }
    const direct = resolveDirectSourceUrl(downloadUrl, videoSources);
    if (!direct || !isRealDownloadableSource(direct)) return null;
    if (direct.startsWith('/api/media/') && !direct.includes('download=')) {
      return `${direct}${direct.includes('?') ? '&' : '?'}download=1`;
    }
    return direct;
  }, [downloadUrl, videoSources, isLockedVip]);

  const fallbackTotalSeconds = Math.max(120, durationMinutes * 60);
  const [duration, setDuration] = useState<number>(fallbackTotalSeconds);
  const [currentTime, setCurrentTime] = useState<number>(
    Math.min(initialTimeSeconds, fallbackTotalSeconds - 5),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showCaptions, setShowCaptions] = useState(Boolean(subtitleUrl));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showEndedPrompt, setShowEndedPrompt] = useState(false);

  // Sync reset when switching title or episode
  useEffect(() => {
    const nextDuration = Math.max(120, durationMinutes * 60);
    setDuration(nextDuration);
    setCurrentTime(Math.min(initialTimeSeconds, nextDuration - 5));
    setNativeError(false);
    setIsBuffering(false);
    setShowEndedPrompt(false);
    setBunnyError(null);
    setPlayerMode(normalizedBunnyUrl ? 'bunny' : 'direct');
    setBunnyLoading(Boolean(normalizedBunnyUrl));
    setSelectedQuality(videoSources[0]?.quality ?? '1080p HD');
    setShowCaptions(Boolean(subtitleUrl));
  }, [title, subtitle, subtitleUrl, durationMinutes, initialTimeSeconds, videoSources, normalizedBunnyUrl]);

  useEffect(() => {
    if (playerMode !== 'bunny' || !bunnyLoading) return;
    const timer = window.setTimeout(() => setBunnyLoading(false), 7000);
    return () => window.clearTimeout(timer);
  }, [playerMode, bunnyLoading]);

  // Toggle HTML5 WebVTT text track mode cleanly
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !vid.textTracks) return;
    for (let i = 0; i < vid.textTracks.length; i += 1) {
      vid.textTracks[i].mode = showCaptions && subtitleUrl ? 'showing' : 'hidden';
    }
  }, [showCaptions, subtitleUrl, resolvedVideoUrl]);

  // Resolve IndexedDB MP4 stream URI to browser ObjectURL
  useEffect(() => {
    const rawUrl = currentSource?.url;
    if (!rawUrl || rawUrl.startsWith('kega://')) {
      setResolvedVideoUrl(null);
      return;
    }
    if (!isIdbMediaUri(rawUrl)) {
      setResolvedVideoUrl(rawUrl);
      return;
    }

    let active = true;
    let createdUrl: string | null = null;
    setResolvedVideoUrl(null);

    getMediaBlobUrl(rawUrl)
      .then((blobUrl) => {
        if (!active) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          return;
        }
        if (blobUrl) {
          createdUrl = blobUrl;
          setResolvedVideoUrl(blobUrl);
          setNativeError(false);
        } else {
          setNativeError(true);
        }
      })
      .catch(() => {
        if (active) setNativeError(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [currentSource?.url]);

  // Resolve IndexedDB poster image if needed
  useEffect(() => {
    if (!posterUrl || !isIdbMediaUri(posterUrl)) {
      setResolvedPosterUrl(posterUrl);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    getMediaBlobUrl(posterUrl)
      .then((blobUrl) => {
        if (!active) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          return;
        }
        createdUrl = blobUrl;
        setResolvedPosterUrl(blobUrl ?? undefined);
      })
      .catch(() => {
        if (active) setResolvedPosterUrl(undefined);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [posterUrl]);

  // Built-in Canvas Cinema Preview Engine for unlinked demo streams
  useEffect(() => {
    if (playerMode === 'bunny' || !useCanvasEngine || isLockedVip) return;

    let rafId = 0;
    let lastTick = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.2, (now - lastTick) / 1000);
      lastTick = now;

      if (isPlaying) {
        setCurrentTime((prev) => {
          const next = prev + dt * playbackSpeed;
          if (next >= duration) {
            setIsPlaying(false);
            if (hasNextEpisode) setShowEndedPrompt(true);
            return duration;
          }
          return next;
        });
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const t = now * 0.001;

          const grad = ctx.createRadialGradient(
            w * (0.5 + 0.14 * Math.sin(t * 0.45)),
            h * (0.42 + 0.08 * Math.cos(t * 0.35)),
            20,
            w * 0.5,
            h * 0.5,
            w * 0.72,
          );
          grad.addColorStop(0, '#3a0a12');
          grad.addColorStop(0.45, '#130c10');
          grad.addColorStop(1, '#060608');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          ctx.save();
          ctx.globalAlpha = isPlaying ? 0.22 : 0.09;
          const sweepX = ((t * 95) % (w + 400)) - 200;
          const beam = ctx.createLinearGradient(sweepX - 160, 0, sweepX + 160, h);
          beam.addColorStop(0, 'transparent');
          beam.addColorStop(0.5, '#ef4444');
          beam.addColorStop(1, 'transparent');
          ctx.fillStyle = beam;
          ctx.fillRect(0, 0, w, h);
          ctx.restore();

          ctx.fillStyle = '#040405';
          ctx.fillRect(0, 0, w, 34);
          ctx.fillRect(0, h - 34, w, 34);
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [playerMode, useCanvasEngine, isPlaying, playbackSpeed, duration, isLockedVip, hasNextEpisode]);

  // Save watch progress periodically
  useEffect(() => {
    if (!isPlaying || isLockedVip) return;
    const timer = window.setInterval(() => {
      onProgressUpdate(currentTime, duration);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isPlaying, currentTime, duration, onProgressUpdate, isLockedVip]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || useCanvasEngine || playerMode === 'bunny') return;
    vid.playbackRate = playbackSpeed;
    vid.volume = isMuted ? 0 : volume;
  }, [playbackSpeed, volume, isMuted, useCanvasEngine, playerMode]);

  const togglePlay = () => {
    if (playerMode === 'bunny' || isLockedVip) return;
    setShowEndedPrompt(false);
    if (useCanvasEngine) {
      setIsPlaying((p) => !p);
      return;
    }
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().then(() => {
        setIsPlaying(true);
        setNativeError(false);
      }).catch(() => setNativeError(true));
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const retryVideoLoad = () => {
    setNativeError(false);
    setIsBuffering(true);
    const vid = videoRef.current;
    if (vid) {
      vid.load();
      vid.play().then(() => setIsPlaying(true)).catch(() => {
        setIsBuffering(false);
      });
    }
  };

  const seekTo = (nextSec: number) => {
    const clamped = Math.max(0, Math.min(duration, nextSec));
    setCurrentTime(clamped);
    if (!useCanvasEngine && videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
    onProgressUpdate(clamped, duration);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (playerMode === 'bunny' || isLockedVip) return;
    if (e.key === ' ' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      seekTo(currentTime + 10);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      seekTo(currentTime - 10);
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      setIsMuted((m) => !m);
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
    }
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  // VIP Access Restriction Overlay
  if (isLockedVip) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-amber-500/30 bg-[#101014]">
        <div className="relative aspect-video w-full">
          {resolvedPosterUrl && (
            <img
              src={resolvedPosterUrl}
              alt={title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover opacity-25 blur-sm"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/80 to-[#09090B]/65" />
          <div className="relative z-10 flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
              <Lock className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="font-display mt-4 text-xl font-extrabold text-white sm:text-3xl">
              VIP Membership Required
            </h2>
            <p className="mt-2 max-w-lg text-xs leading-relaxed text-zinc-300 sm:text-sm">
              <strong>{title}</strong>{subtitle ? ` (${subtitle})` : ''} is available exclusively to active KEGAFILMS VIP members. Request VIP membership or sign in with an approved VIP account to stream.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {onOpenVip && (
                <button
                  type="button"
                  onClick={onOpenVip}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-red-500"
                >
                  <Crown className="h-4 w-4" aria-hidden="true" />
                  <span>View VIP Plans</span>
                </button>
              )}
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white hover:bg-white/20"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`Video player for ${title}`}
      className="group relative overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl focus-visible:outline-none"
    >
      {/* Top Player Control & Source Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#101014] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {normalizedBunnyUrl && (
            <button
              type="button"
              onClick={() => {
                setPlayerMode('bunny');
                setBunnyError(null);
                setBunnyLoading(true);
              }}
              className={`min-h-[32px] rounded-md px-3 text-xs font-semibold transition-colors ${
                playerMode === 'bunny'
                  ? 'bg-red-600 text-white'
                  : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              Bunny Stream Player
            </button>
          )}
          {videoSources.map((src) => {
            const active = playerMode === 'direct' && selectedQuality === src.quality;
            return (
              <button
                key={src.quality}
                type="button"
                onClick={() => {
                  setSelectedQuality(src.quality);
                  setPlayerMode('direct');
                  setNativeError(false);
                }}
                className={`min-h-[32px] rounded-md px-3 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-red-600 text-white'
                    : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
              >
                {src.quality}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {hasPreviousEpisode && onPreviousEpisode && (
            <button
              type="button"
              onClick={onPreviousEpisode}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Prev Ep</span>
            </button>
          )}
          {hasNextEpisode && onNextEpisode && (
            <button
              type="button"
              onClick={onNextEpisode}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-red-500/40 bg-red-600/15 px-2.5 text-xs font-semibold text-red-200 hover:bg-red-600/25"
            >
              <span>Next Ep</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleWatchLater}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
              isSavedWatchLater
                ? 'border-red-500/40 bg-red-600/15 text-red-300'
                : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
            }`}
          >
            {isSavedWatchLater ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSavedWatchLater ? 'Saved' : 'Watch Later'}</span>
          </button>

          {effectiveDownloadUrl && (
            <a
              href={effectiveDownloadUrl}
              download={effectiveDownloadUrl.startsWith('/') ? '' : undefined}
              target={effectiveDownloadUrl.startsWith('http') ? '_blank' : undefined}
              rel={effectiveDownloadUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download</span>
            </a>
          )}
        </div>
      </div>

      {/* 16:9 Cinema Stage */}
      <div className="relative aspect-video w-full bg-black">
        {playerMode === 'bunny' && normalizedBunnyUrl ? (
          <div className="relative h-full w-full">
            {bunnyLoading && !bunnyError && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#09090B] text-xs text-zinc-300">
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-red-600 border-t-transparent" />
                <span>Loading Bunny Stream player...</span>
              </div>
            )}
            {bunnyError ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertTriangle className="h-8 w-8 text-amber-400" aria-hidden="true" />
                <p className="text-sm font-semibold text-white">{bunnyError}</p>
                {videoSources.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPlayerMode('direct')}
                    className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
                  >
                    Switch to {selectedQuality} Source
                  </button>
                )}
              </div>
            ) : (
              <iframe
                src={normalizedBunnyUrl}
                title={`Bunny Stream player for ${title}`}
                loading="lazy"
                allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                onLoad={() => setBunnyLoading(false)}
                onError={() => {
                  setBunnyLoading(false);
                  setBunnyError('Unable to load Bunny Stream video. Try another source or check your connection.');
                }}
                className="h-full w-full border-0"
              />
            )}
          </div>
        ) : !useCanvasEngine && nativeError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center bg-[#09090B]">
            <AlertTriangle className="h-8 w-8 text-amber-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-white">
              Unable to play this video source.
            </p>
            <p className="max-w-md text-xs text-zinc-400">
              The MP4 stream could not be loaded or your browser does not support this video format.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={retryVideoLoad}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                Retry Playback
              </button>
              {normalizedBunnyUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setNativeError(false);
                    setPlayerMode('bunny');
                  }}
                  className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                >
                  Use Bunny Stream
                </button>
              )}
            </div>
          </div>
        ) : !useCanvasEngine && resolvedVideoUrl ? (
          <div className="relative h-full w-full">
            <video
              ref={videoRef}
              src={resolvedVideoUrl}
              poster={resolvedPosterUrl}
              playsInline
              crossOrigin="anonymous"
              onClick={togglePlay}
              onWaiting={() => setIsBuffering(true)}
              onCanPlay={() => setIsBuffering(false)}
              onPlaying={() => {
                setIsBuffering(false);
                setIsPlaying(true);
                setShowEndedPrompt(false);
              }}
              onPause={() => setIsPlaying(false)}
              onLoadedMetadata={(e) => {
                setIsBuffering(false);
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
                if (initialTimeSeconds > 0 && initialTimeSeconds < d) {
                  e.currentTarget.currentTime = initialTimeSeconds;
                }
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onEnded={() => {
                setIsPlaying(false);
                if (hasNextEpisode) setShowEndedPrompt(true);
              }}
              onError={() => {
                setIsBuffering(false);
                setNativeError(true);
              }}
              className="h-full w-full cursor-pointer object-contain"
            >
              {subtitleUrl && (
                <track
                  kind="subtitles"
                  src={subtitleUrl}
                  srcLang="rw"
                  label="Subtitles"
                  default={showCaptions}
                />
              )}
            </video>

            {isBuffering && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/50 text-xs text-zinc-200">
                <span className="h-7 w-7 animate-spin rounded-full border-2 border-red-600 border-t-transparent" />
                <span>Buffering stream...</span>
              </div>
            )}

            {showEndedPrompt && hasNextEpisode && onNextEpisode && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Up Next
                </p>
                <p className="font-display text-lg font-bold text-white sm:text-xl">
                  {nextEpisodeLabel || 'Next Episode Ready'}
                </p>
                <button
                  type="button"
                  onClick={onNextEpisode}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-red-600 px-5 text-xs font-semibold text-white hover:bg-red-500"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Play Next Episode</span>
                </button>
              </div>
            )}
          </div>
        ) : !useCanvasEngine && !resolvedVideoUrl ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-black text-xs text-zinc-400">
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-red-600 border-t-transparent" />
            <span>Loading stream...</span>
          </div>
        ) : (
          <div
            onClick={togglePlay}
            className="relative h-full w-full cursor-pointer select-none"
          >
            {resolvedPosterUrl && (
              <img
                src={resolvedPosterUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
                  isPlaying ? 'opacity-25' : 'opacity-45'
                }`}
              />
            )}
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              className="relative z-10 h-full w-full object-cover opacity-85 mix-blend-screen"
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent px-5 py-4">
              <div>
                <p className="font-display text-sm font-semibold text-white sm:text-base">
                  {title}
                </p>
                {subtitle && <p className="text-xs text-zinc-300">{subtitle}</p>}
              </div>
              <div className="text-right text-xs text-zinc-300 tabular-nums">
                <span>{selectedQuality}</span>
                {narratorName && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-red-400">{narratorName}</span>
                  </>
                )}
              </div>
            </div>

            {!isPlaying && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/45 px-4 text-center backdrop-blur-[1px]">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay();
                  }}
                  aria-label="Play preview"
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-xl transition-transform duration-150 hover:scale-105 hover:bg-red-500 sm:h-20 sm:w-20"
                >
                  <Play className="ml-1 h-7 w-7 fill-current sm:h-8 sm:w-8" aria-hidden="true" />
                </button>
                <p className="mt-3 text-xs font-medium text-zinc-200">
                  {currentTime > 5
                    ? `Resume preview from ${formatTimecode(currentTime)}`
                    : 'No Bunny Stream URL or MP4 file has been attached yet'}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Custom Theater Control Bar (shown for direct MP4 / fallback streams) */}
      {playerMode === 'direct' && (
        <div className="border-t border-white/10 bg-[#101014] px-3 py-3 sm:px-5">
          <div className="mb-2.5 flex items-center gap-3">
            <span className="w-14 text-right font-mono text-xs text-zinc-300 tabular-nums">
              {formatTimecode(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration}
              step={1}
              value={currentTime}
              aria-label="Seek timeline"
              onChange={(e) => seekTo(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-zinc-700 accent-red-600"
              style={{
                background: `linear-gradient(to right, #dc2626 ${progressPercent}%, #3f3f46 ${progressPercent}%)`,
              }}
            />
            <span className="w-14 font-mono text-xs text-zinc-400 tabular-nums">
              {formatTimecode(duration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-red-600 text-white transition-colors hover:bg-red-500"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => seekTo(currentTime - 10)}
                aria-label="Rewind 10 seconds"
                className="inline-flex h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span className="tabular-nums">10s</span>
              </button>

              <button
                type="button"
                onClick={() => seekTo(currentTime + 10)}
                aria-label="Forward 10 seconds"
                className="inline-flex h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <RotateCw className="h-4 w-4" aria-hidden="true" />
                <span className="tabular-nums">10s</span>
              </button>

              <div className="hidden items-center gap-2 pl-1 sm:flex">
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  aria-label="Volume"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    if (v > 0 && isMuted) setIsMuted(false);
                  }}
                  className="h-1 w-20 cursor-pointer appearance-none rounded-full bg-zinc-700 accent-red-600"
                />
              </div>
            </div>

            <div className="relative flex items-center gap-1.5">
              {subtitleUrl && (
                <button
                  type="button"
                  onClick={() => setShowCaptions((c) => !c)}
                  aria-label="Toggle subtitles"
                  className={`inline-flex h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    showCaptions
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Captions className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSettingsMenu((s) => !s)}
                aria-label="Playback speed and quality settings"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">{playbackSpeed}x</span>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span>{selectedQuality.split(' ')[0]}</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                {isFullscreen ? (
                  <Minimize className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {showSettingsMenu && (
                <div className="absolute right-0 bottom-12 z-30 w-60 rounded-xl border border-white/15 bg-[#16161b] p-3 shadow-2xl">
                  <p className="mb-2 text-xs font-semibold text-zinc-300">Playback Speed</p>
                  <div className="mb-3 grid grid-cols-5 gap-1">
                    {SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`rounded-md py-1.5 text-xs font-medium tabular-nums transition-colors ${
                          playbackSpeed === spd
                            ? 'bg-red-600 text-white'
                            : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>

                  <p className="mb-2 text-xs font-semibold text-zinc-300">Stream Quality</p>
                  <div className="flex flex-col gap-1">
                    {(videoSources.length > 0
                      ? videoSources
                      : [{ quality: '1080p HD' as const, url: '' }]
                    ).map((src) => (
                      <button
                        key={src.quality}
                        type="button"
                        onClick={() => {
                          setSelectedQuality(src.quality);
                          setShowSettingsMenu(false);
                        }}
                        className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          selectedQuality === src.quality
                            ? 'bg-red-600/20 text-red-300'
                            : 'text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        <span>{src.quality}</span>
                        {selectedQuality === src.quality && (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
