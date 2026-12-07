import { useEffect, useId, useRef, useState } from 'react';
import { Film, Image as ImageIcon, Link2, Trash2, UploadCloud } from 'lucide-react';
import {
  deleteMediaByUri,
  formatBytes,
  getMediaMeta,
  isIdbMediaUri,
  StoredMediaMeta,
} from '../utils/mediaStorage';

const MAX_IMAGE_UPLOAD_BYTES = 18 * 1024 * 1024; // 18MB (stays safely beneath proxy limits)

interface MediaDropzoneProps {
  kind: 'video' | 'image';
  label: string;
  value: string;
  placeholder?: string;
  onServerUpload?: (file: File) => Promise<{ url: string; name: string; size: number }>;
  onChange: (nextUri: string, meta?: StoredMediaMeta) => void;
}

export function MediaDropzone({
  kind,
  label,
  value,
  placeholder,
  onServerUpload,
  onChange,
}: MediaDropzoneProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [storedMeta, setStoredMeta] = useState<StoredMediaMeta | null>(null);

  useEffect(() => {
    let active = true;
    if (isIdbMediaUri(value)) {
      getMediaMeta(value)
        .then((meta) => {
          if (active) setStoredMeta(meta);
        })
        .catch(() => {
          if (active) setStoredMeta(null);
        });
    } else if (!value.startsWith('/api/media/')) {
      setStoredMeta(null);
    }
    return () => {
      active = false;
    };
  }, [value]);

  const validateImageFile = (file: File): boolean => {
    const ok =
      file.type.startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|avif)$/i.test(file.name);
    if (!ok) {
      setErrorMsg('Please drop a JPG, PNG, or WebP image file.');
      return false;
    }
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      setErrorMsg('Image exceeds 18 MB limit. Please compress the poster/backdrop image and try again.');
      return false;
    }
    return true;
  };

  const handleImageFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || kind !== 'image') return;
    setErrorMsg(null);
    if (!validateImageFile(file)) return;
    if (!onServerUpload) {
      setErrorMsg('Image upload handler unavailable.');
      return;
    }

    setIsProcessing(true);
    try {
      const uploaded = await onServerUpload(file);
      const meta: StoredMediaMeta = {
        id: uploaded.url,
        uri: uploaded.url,
        name: uploaded.name,
        mimeType: file.type,
        size: uploaded.size,
        createdAt: new Date().toISOString(),
      };
      setStoredMeta(meta);
      onChange(uploaded.url, meta);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleClear = async () => {
    if (isIdbMediaUri(value)) {
      await deleteMediaByUri(value).catch(() => {});
    }
    setStoredMeta(null);
    setErrorMsg(null);
    onChange('');
  };

  // For video URLs (such as external 1080p/480p CDN MP4 or HLS links), keep input clean & separate from Bunny TUS video uploads
  if (kind === 'video') {
    return (
      <label className="block space-y-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
          <Film className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
          <span>{label}</span>
        </span>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? 'https://cdn.example.com/movie-1080p.mp4'}
          className="h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
        />
      </label>
    );
  }

  const isServerMedia = value.startsWith('/api/media/');
  const hasUploadedFile = (isIdbMediaUri(value) || isServerMedia) && (storedMeta !== null || isServerMedia);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-medium text-zinc-400">
          {label}
        </label>
        <button
          type="button"
          onClick={() => setShowUrlInput((s) => !s)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-white"
        >
          <Link2 className="h-3 w-3" aria-hidden="true" />
          <span>{showUrlInput ? 'Hide URL field' : 'Paste URL instead'}</span>
        </button>
      </div>

      {/* Dedicated Image-Only Drag & Drop Zone (kept separate from Bunny Stream video uploads) */}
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
          void handleImageFiles(e.dataTransfer.files);
        }}
        className={`relative rounded-xl border-2 border-dashed p-4 transition-colors ${
          isDragging
            ? 'border-red-500 bg-red-600/10'
            : hasUploadedFile
              ? 'border-emerald-500/40 bg-emerald-500/5'
              : 'border-white/15 bg-[#09090B] hover:border-white/30'
        }`}
      >
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={(e) => void handleImageFiles(e.target.files)}
          className="sr-only"
        />

        {isProcessing ? (
          <div className="flex items-center justify-center gap-3 py-3 text-xs font-medium text-zinc-200">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
            <span>Uploading poster/image to server...</span>
          </div>
        ) : hasUploadedFile ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <ImageIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {storedMeta?.name ?? value}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                  {storedMeta ? formatBytes(storedMeta.size) : 'Server Hosted'}
                  {isServerMedia ? ' · Hosted on KEGAFILMS Server' : ' · Ready'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[32px] rounded-md border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/10"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => void handleClear()}
                aria-label="Remove uploaded image"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-1.5 py-2 text-center"
          >
            <UploadCloud
              className={`h-6 w-6 ${isDragging ? 'text-red-400' : 'text-zinc-400'}`}
              aria-hidden="true"
            />
            <p className="text-xs font-semibold text-zinc-200">
              {isDragging
                ? 'Drop image here'
                : 'Drag & drop image here, or click to browse'}
            </p>
            <p className="text-[11px] text-zinc-500">Supports JPG, PNG, WebP (max 18 MB)</p>
          </button>
        )}
      </div>

      {(showUrlInput || (value && !isIdbMediaUri(value) && !isServerMedia)) && (
        <input
          type="text"
          value={isIdbMediaUri(value) ? '' : value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? 'https://.../poster.jpg'}
          className="h-9 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-xs text-white placeholder:text-zinc-500 focus:border-red-600 focus:outline-none"
        />
      )}

      {errorMsg && (
        <p role="alert" className="text-xs font-medium text-red-400">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
