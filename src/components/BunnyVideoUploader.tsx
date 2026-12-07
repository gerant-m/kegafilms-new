import { useEffect, useId, useRef, useState } from 'react';
import * as tus from 'tus-js-client';
import {
  AlertTriangle,
  CheckCircle2,
  Film,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { BunnyTusUploadSession, BunnyUploadConfigStatus } from '../types/cinema';
import { formatBytes, probeVideoDurationSeconds } from '../utils/mediaStorage';

const MAX_BUNNY_BYTES = 4 * 1024 * 1024 * 1024; // 4GB
const RESUME_MAP_STORAGE_KEY = 'kegafilms_bunny_tus_resume_v1';

interface CachedResumeMeta {
  videoId: string;
  libraryId: string;
  playerUrl: string;
  fileName: string;
  fileSize: number;
  updatedAt: number;
}

function getResumeCache(): Record<string, CachedResumeMeta> {
  try {
    const raw = localStorage.getItem(RESUME_MAP_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, CachedResumeMeta>;
  } catch {
    return {};
  }
}

function saveResumeEntry(fingerprint: string, meta: CachedResumeMeta): void {
  try {
    const map = getResumeCache();
    map[fingerprint] = meta;
    // Prune entries older than 7 days
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    for (const [k, v] of Object.entries(map)) {
      if (!v || v.updatedAt < cutoff) delete map[k];
    }
    localStorage.setItem(RESUME_MAP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function removeResumeEntry(fingerprint: string): void {
  try {
    const map = getResumeCache();
    delete map[fingerprint];
    localStorage.setItem(RESUME_MAP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

function buildFileFingerprint(file: File): string {
  return `kega-${file.name}-${file.size}-${file.lastModified}`;
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return 'Calculating...';
  if (bytesPerSec < 1024 * 1024) {
    return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  }
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

function formatEta(secondsRemaining: number | null): string {
  if (secondsRemaining === null || !Number.isFinite(secondsRemaining) || secondsRemaining < 0) {
    return 'Calculating...';
  }
  if (secondsRemaining < 1) return 'Finishing...';
  const totalSec = Math.round(secondsRemaining);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m left`;
  if (mins > 0) return `${mins}m ${secs}s left`;
  return `${secs}s left`;
}

type UploadPhase = 'idle' | 'preparing' | 'uploading' | 'paused' | 'saving' | 'completed' | 'error';

interface BunnyVideoUploaderProps {
  label: string;
  videoTitleHint: string;
  bunnyStatus?: BunnyUploadConfigStatus;
  currentVideoId?: string;
  currentPlayerUrl?: string;
  onCreateUploadSession: (params: {
    title: string;
    fileName: string;
    fileSize: number;
    existingVideoId?: string;
  }) => Promise<BunnyTusUploadSession>;
  onUploadComplete: (result: {
    videoId: string;
    libraryId: string;
    playerUrl: string;
    durationSeconds?: number;
    fileName: string;
  }) => Promise<void>;
  onClear?: () => void;
}

export function BunnyVideoUploader({
  label,
  videoTitleHint,
  bunnyStatus,
  currentVideoId,
  currentPlayerUrl,
  onCreateUploadSession,
  onUploadComplete,
  onClear,
}: BunnyVideoUploaderProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tusUploadRef = useRef<tus.Upload | null>(null);
  const activeFileRef = useRef<File | null>(null);
  const activeSessionRef = useRef<BunnyTusUploadSession | null>(null);
  const activeFingerprintRef = useRef<string | null>(null);
  const measuredDurationRef = useRef<number | undefined>(undefined);

  // Speed calculation refs
  const speedWindowRef = useRef<{ lastBytes: number; lastTime: number; smoothedBps: number }>({
    lastBytes: 0,
    lastTime: 0,
    smoothedBps: 0,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [fileName, setFileName] = useState<string>('');
  const [bytesUploaded, setBytesUploaded] = useState(0);
  const [bytesTotal, setBytesTotal] = useState(0);
  const [speedBps, setSpeedBps] = useState(0);
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const [resumedNotice, setResumedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      // Abort active TUS upload on unmount to avoid orphaned network writes
      if (tusUploadRef.current && phase === 'uploading') {
        void tusUploadRef.current.abort();
      }
    };
  }, [phase]);

  const validateVideoFile = (file: File): string | null => {
    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|m4v|webm|mov|mkv)$/i.test(file.name);
    if (!isVideo) {
      return 'Please select a valid video file (MP4, M4V, WebM, MOV, or MKV).';
    }
    if (file.size <= 0) {
      return 'Selected video file is empty.';
    }
    if (file.size > MAX_BUNNY_BYTES) {
      return 'Video exceeds the 4 GB Bunny Stream upload limit.';
    }
    return null;
  };

  const runTusTransfer = async (file: File, forceReuseVideoId?: string) => {
    setErrorMsg(null);
    setResumedNotice(false);
    setPhase('preparing');
    setFileName(file.name);
    setBytesTotal(file.size);
    setBytesUploaded(0);
    setSpeedBps(0);
    setEtaSeconds(null);
    activeFileRef.current = file;

    const fpKey = buildFileFingerprint(file);
    activeFingerprintRef.current = fpKey;
    const cached = getResumeCache()[fpKey];
    const existingVideoId = forceReuseVideoId || cached?.videoId;

    // Probe duration asynchronously via object URL (metadata header only, zero RAM buffering)
    measuredDurationRef.current = await probeVideoDurationSeconds(file).catch(() => undefined);

    let session: BunnyTusUploadSession;
    try {
      session = await onCreateUploadSession({
        title: videoTitleHint.trim() || file.name.replace(/\.[a-z0-9]{2,5}$/i, ''),
        fileName: file.name,
        fileSize: file.size,
        existingVideoId,
      });
    } catch (err) {
      setPhase('error');
      setErrorMsg(err instanceof Error ? err.message : 'Unable to prepare Bunny Stream upload.');
      return;
    }

    activeSessionRef.current = session;
    saveResumeEntry(fpKey, {
      videoId: session.videoId,
      libraryId: session.libraryId,
      playerUrl: session.playerUrl,
      fileName: file.name,
      fileSize: file.size,
      updatedAt: Date.now(),
    });

    speedWindowRef.current = {
      lastBytes: 0,
      lastTime: performance.now(),
      smoothedBps: 0,
    };

    const upload = new tus.Upload(file, {
      endpoint: session.tusEndpoint,
      chunkSize: 5 * 1024 * 1024, // 5 MB chunks — works smoothly up to 4GB & avoids proxy limits
      retryDelays: [0, 3000, 5000, 10000, 20000],
      storeFingerprintForResuming: true,
      removeFingerprintOnSuccess: true,
      fingerprint: async () => fpKey,
      headers: {
        AuthorizationSignature: session.signature,
        AuthorizationExpire: String(session.expirationTime),
        VideoId: session.videoId,
        LibraryId: session.libraryId,
      },
      metadata: {
        filetype: file.type || 'video/mp4',
        title: videoTitleHint.trim() || file.name.replace(/\.[a-z0-9]{2,5}$/i, ''),
      },
      onBeforeRequest: async (req) => {
        const current = activeSessionRef.current;
        if (!current) return;
        const nowSec = Math.floor(Date.now() / 1000);
        // Auto-refresh TUS signature if within 5 minutes of expiry during a multi-hour 4GB upload
        if (current.expirationTime - nowSec < 300) {
          try {
            const refreshed = await onCreateUploadSession({
              title: videoTitleHint.trim() || file.name,
              fileName: file.name,
              fileSize: file.size,
              existingVideoId: current.videoId,
            });
            activeSessionRef.current = refreshed;
            req.setHeader('AuthorizationSignature', refreshed.signature);
            req.setHeader('AuthorizationExpire', String(refreshed.expirationTime));
            req.setHeader('VideoId', refreshed.videoId);
            req.setHeader('LibraryId', refreshed.libraryId);
          } catch {
            // Keep existing headers if transient refresh fails
          }
        }
      },
      onProgress: (uploaded, total) => {
        const now = performance.now();
        const win = speedWindowRef.current;
        const dtSec = (now - win.lastTime) / 1000;

        if (win.lastBytes === 0 && uploaded > 0) {
          win.lastBytes = uploaded;
          win.lastTime = now;
        } else if (dtSec >= 0.4) {
          const deltaBytes = Math.max(0, uploaded - win.lastBytes);
          const instantBps = deltaBytes / dtSec;
          const nextSmoothed =
            win.smoothedBps > 0 ? win.smoothedBps * 0.65 + instantBps * 0.35 : instantBps;
          win.smoothedBps = nextSmoothed;
          win.lastBytes = uploaded;
          win.lastTime = now;

          setSpeedBps(nextSmoothed);
          const remainingBytes = Math.max(0, total - uploaded);
          setEtaSeconds(nextSmoothed > 0 ? remainingBytes / nextSmoothed : null);
        }

        setBytesUploaded(uploaded);
        setBytesTotal(total);
      },
      onSuccess: () => {
        void (async () => {
          setPhase('saving');
          setBytesUploaded(file.size);
          setBytesTotal(file.size);
          setEtaSeconds(0);
          removeResumeEntry(fpKey);

          try {
            const completed = activeSessionRef.current ?? session;
            await onUploadComplete({
              videoId: completed.videoId,
              libraryId: completed.libraryId,
              playerUrl: completed.playerUrl,
              durationSeconds: measuredDurationRef.current,
              fileName: file.name,
            });
            setPhase('completed');
          } catch (err) {
            setPhase('error');
            setErrorMsg(
              err instanceof Error
                ? `Video uploaded to Bunny Stream, but saving to database failed: ${err.message}`
                : 'Video uploaded, but saving to movie database failed.',
            );
          }
        })();
      },
      onError: (err) => {
        setPhase('error');
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(
          msg.includes('401') || msg.includes('403')
            ? 'Bunny upload authorization expired or invalid. Click Retry to sign and resume from where it stopped.'
            : `Upload interrupted: ${msg}`,
        );
      },
    });

    tusUploadRef.current = upload;

    try {
      const previousUploads = await upload.findPreviousUploads();
      if (previousUploads.length > 0 && session.resumedExisting) {
        upload.resumeFromPreviousUpload(previousUploads[0]);
        setResumedNotice(true);
      }
    } catch {
      // Proceed cleanly from byte 0 if browser storage lookup fails
    }

    setPhase('uploading');
    upload.start();
  };

  const handleSelectedFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    const validationError = validateVideoFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      setPhase('error');
      return;
    }

    if (tusUploadRef.current && (phase === 'uploading' || phase === 'paused')) {
      void tusUploadRef.current.abort();
    }

    void runTusTransfer(file);
  };

  const handlePause = () => {
    if (!tusUploadRef.current || phase !== 'uploading') return;
    void tusUploadRef.current.abort();
    setPhase('paused');
    setSpeedBps(0);
    setEtaSeconds(null);
  };

  const handleResumeOrRetry = async () => {
    const file = activeFileRef.current;
    const prevSession = activeSessionRef.current;

    if (!file) {
      setErrorMsg('Please select the video file again to resume upload.');
      return;
    }

    // Check if signature expired or if previous upload was interrupted; refresh signature safely if needed
    const nowSec = Math.floor(Date.now() / 1000);
    if (!prevSession || prevSession.expirationTime - nowSec < 120) {
      await runTusTransfer(file, prevSession?.videoId);
      return;
    }

    if (tusUploadRef.current) {
      setErrorMsg(null);
      setPhase('uploading');
      speedWindowRef.current = {
        lastBytes: bytesUploaded,
        lastTime: performance.now(),
        smoothedBps: 0,
      };
      tusUploadRef.current.start();
    } else {
      await runTusTransfer(file, prevSession.videoId);
    }
  };

  const handleCancel = () => {
    if (tusUploadRef.current) {
      void tusUploadRef.current.abort();
      tusUploadRef.current = null;
    }
    if (activeFingerprintRef.current) {
      removeResumeEntry(activeFingerprintRef.current);
    }
    activeFileRef.current = null;
    activeSessionRef.current = null;
    setPhase('idle');
    setFileName('');
    setBytesUploaded(0);
    setBytesTotal(0);
    setSpeedBps(0);
    setEtaSeconds(null);
    setErrorMsg(null);
    setResumedNotice(false);
  };

  const percent =
    bytesTotal > 0 ? Math.min(100, (bytesUploaded / bytesTotal) * 100) : 0;

  const isConfigured = bunnyStatus ? bunnyStatus.configured : true;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-medium text-zinc-300">
          {label}
        </label>
        <span className="text-[11px] font-medium text-emerald-400">
          Direct to Bunny Stream · Up to 4 GB
        </span>
      </div>

      {!isConfigured && bunnyStatus && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            <div>
              <p className="font-semibold">Bunny Stream Upload Credentials Required</p>
              <p className="mt-0.5 text-amber-200/80">
                Add{' '}
                <code className="font-mono text-amber-100">
                  {bunnyStatus.missing.join(', ')}
                </code>{' '}
                in AI Studio Secrets (server-side) to enable direct 4GB resumable TUS uploads. Your API key always stays private on the server.
              </p>
            </div>
          </div>
        </div>
      )}

      <div
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          if (isConfigured) {
            handleSelectedFiles(e.dataTransfer.files);
          }
        }}
        className={`relative rounded-xl border-2 border-dashed p-4 transition-colors ${
          isDragging
            ? 'border-red-500 bg-red-600/10'
            : phase === 'completed' || currentPlayerUrl
              ? 'border-emerald-500/40 bg-emerald-500/5'
              : phase === 'error'
                ? 'border-red-500/40 bg-red-600/5'
                : 'border-white/15 bg-[#09090B] hover:border-white/30'
        }`}
      >
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          disabled={!isConfigured}
          accept="video/mp4,video/webm,video/quicktime,video/x-matroska,.mp4,.m4v,.webm,.mov,.mkv"
          onChange={(e) => handleSelectedFiles(e.target.files)}
          className="sr-only"
        />

        {phase === 'preparing' && (
          <div className="flex items-center justify-center gap-3 py-3 text-xs font-medium text-zinc-200">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
            <span>Creating Bunny Stream video &amp; signing resumable TUS session...</span>
          </div>
        )}

        {(phase === 'uploading' || phase === 'paused' || phase === 'saving') && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{fileName}</p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {formatBytes(bytesUploaded)} / {formatBytes(bytesTotal)} ·{' '}
                  <span className="font-semibold text-white">{percent.toFixed(1)}%</span>
                  {resumedNotice && (
                    <span className="ml-2 text-emerald-400">Resumed previous session</span>
                  )}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {phase === 'uploading' && (
                  <button
                    type="button"
                    onClick={handlePause}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/10"
                  >
                    <Pause className="h-3 w-3" aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                )}
                {phase === 'paused' && (
                  <button
                    type="button"
                    onClick={() => void handleResumeOrRetry()}
                    className="inline-flex h-8 items-center gap-1 rounded-md bg-red-600 px-2.5 text-[11px] font-semibold text-white hover:bg-red-500"
                  >
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                )}
                {phase !== 'saving' && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    aria-label="Cancel upload"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full transition-all duration-200 ${
                  phase === 'paused' ? 'bg-amber-500' : 'bg-red-600'
                }`}
                style={{ width: `${percent}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 tabular-nums">
              <span>
                {phase === 'saving'
                  ? 'Saving Bunny Video ID & Player URL to database...'
                  : phase === 'paused'
                    ? 'Paused — resume anytime'
                    : `Speed: ${formatSpeed(speedBps)}`}
              </span>
              <span>{phase === 'uploading' ? formatEta(etaSeconds) : ''}</span>
            </div>
          </div>
        )}

        {phase === 'error' && (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-red-300">
                  {errorMsg || 'Upload failed.'}
                </p>
                {bytesTotal > 0 && (
                  <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                    Progress preserved: {formatBytes(bytesUploaded)} / {formatBytes(bytesTotal)} (
                    {percent.toFixed(1)}%)
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeFileRef.current && (
                <button
                  type="button"
                  onClick={() => void handleResumeOrRetry()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-500"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry / Resume Upload</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-8 items-center rounded-md border border-white/15 bg-white/5 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                Choose Another File
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex h-8 items-center rounded-md border border-white/10 px-2.5 text-xs text-zinc-400 hover:text-white"
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {(phase === 'idle' || phase === 'completed') && (
          <>
            {currentPlayerUrl ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                    {phase === 'completed' ? (
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Film className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {phase === 'completed'
                        ? `Uploaded: ${fileName}`
                        : 'Bunny Stream Video Linked'}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-emerald-300">
                      {currentVideoId ? `Video ID: ${currentVideoId}` : currentPlayerUrl}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!isConfigured}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[32px] rounded-md border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-50"
                  >
                    Replace Video
                  </button>
                  {onClear && (
                    <button
                      type="button"
                      onClick={() => {
                        handleCancel();
                        onClear();
                      }}
                      aria-label="Clear Bunny video"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={!isConfigured}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-1.5 py-2.5 text-center disabled:opacity-50"
              >
                <UploadCloud
                  className={`h-6 w-6 ${isDragging ? 'text-red-400' : 'text-zinc-400'}`}
                  aria-hidden="true"
                />
                <p className="text-xs font-semibold text-zinc-200">
                  {isDragging
                    ? 'Drop movie MP4 file here for Bunny Stream TUS upload'
                    : 'Drag & drop MP4 movie here, or click to upload directly to Bunny Stream'}
                </p>
                <p className="text-[11px] text-zinc-500">
                  Resumable TUS transfer · Supports MP4, MKV, MOV, WebM up to 4 GB · Never hits 413 limits
                </p>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
