import crypto from 'node:crypto';
import type { BunnyTusUploadSession, BunnyUploadConfigStatus } from '../src/types/cinema.ts';

export const BUNNY_TUS_ENDPOINT = 'https://video.bunnycdn.com/tusupload';
export const BUNNY_MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024 * 1024; // 4 GB

const GUID_REGEX = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const LIBRARY_ID_REGEX = /^\d{1,20}$/;

export function getBunnyEnvConfig(): {
  libraryId: string;
  apiKey: string;
  cdnHostname: string;
} {
  return {
    libraryId: (process.env.BUNNY_STREAM_LIBRARY_ID || '').trim(),
    apiKey: (process.env.BUNNY_STREAM_API_KEY || '').trim(),
    cdnHostname: (process.env.BUNNY_STREAM_CDN_HOSTNAME || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''),
  };
}

export function getBunnyConfigStatus(): BunnyUploadConfigStatus {
  const { libraryId, apiKey } = getBunnyEnvConfig();
  const missing: string[] = [];
  if (!libraryId) missing.push('BUNNY_STREAM_LIBRARY_ID');
  if (!apiKey) missing.push('BUNNY_STREAM_API_KEY');

  return {
    configured: missing.length === 0,
    missing,
    libraryId: libraryId || null,
    maxFileSizeBytes: BUNNY_MAX_FILE_SIZE_BYTES,
  };
}

export function isValidBunnyGuid(value: unknown): value is string {
  return typeof value === 'string' && GUID_REGEX.test(value.trim());
}

export function isValidBunnyLibraryId(value: unknown): value is string {
  return typeof value === 'string' && LIBRARY_ID_REGEX.test(value.trim());
}

export function buildBunnyPlayerUrl(libraryId: string, videoId: string): string {
  return `https://player.mediadelivery.net/play/${libraryId}/${videoId}`;
}

export function buildBunnyEmbedUrl(libraryId: string, videoId: string): string {
  return `https://iframe.mediadelivery.net/embed/${libraryId}/${videoId}`;
}

export function extractBunnyIdsFromUrl(rawUrl?: string): {
  libraryId?: string;
  videoId?: string;
} {
  if (!rawUrl) return {};
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.hostname !== 'player.mediadelivery.net' &&
      parsed.hostname !== 'iframe.mediadelivery.net'
    ) {
      return {};
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 3 && (parts[0] === 'play' || parts[0] === 'embed')) {
      const libraryId = isValidBunnyLibraryId(parts[1]) ? parts[1] : undefined;
      const videoId = isValidBunnyGuid(parts[2]) ? parts[2] : undefined;
      return { libraryId, videoId };
    }
    return {};
  } catch {
    return {};
  }
}

export async function createBunnyVideoObject(title: string): Promise<{
  videoId: string;
  libraryId: string;
}> {
  const { libraryId, apiKey } = getBunnyEnvConfig();
  if (!libraryId || !apiKey) {
    throw new Error(
      'Bunny Stream server credentials are not configured. Set BUNNY_STREAM_LIBRARY_ID and BUNNY_STREAM_API_KEY in AI Studio Secrets.',
    );
  }
  if (!isValidBunnyLibraryId(libraryId)) {
    throw new Error('BUNNY_STREAM_LIBRARY_ID must be a numeric Bunny Video Library ID.');
  }

  const endpoint = `https://video.bunnycdn.com/library/${encodeURIComponent(libraryId)}/videos`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      AccessKey: apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ title: title.slice(0, 160) || 'KEGAFILMS Video' }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Bunny Stream create video failed (${response.status})${detail ? `: ${detail.slice(0, 180)}` : ''}`,
    );
  }

  const payload = (await response.json()) as { guid?: string; videoLibraryId?: number | string };
  if (!payload.guid || !isValidBunnyGuid(payload.guid)) {
    throw new Error('Bunny Stream did not return a valid video GUID.');
  }

  return {
    videoId: payload.guid,
    libraryId,
  };
}

export async function verifyBunnyVideoExists(videoId: string): Promise<{
  exists: boolean;
  lengthSeconds?: number;
  status?: number;
  encodeProgress?: number;
}> {
  const { libraryId, apiKey } = getBunnyEnvConfig();
  if (!libraryId || !apiKey || !isValidBunnyGuid(videoId) || !isValidBunnyLibraryId(libraryId)) {
    return { exists: false };
  }

  const endpoint = `https://video.bunnycdn.com/library/${encodeURIComponent(libraryId)}/videos/${encodeURIComponent(videoId)}`;
  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        AccessKey: apiKey,
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      return { exists: false };
    }
    const data = (await response.json()) as {
      guid?: string;
      length?: number;
      status?: number;
      encodeProgress?: number;
    };
    return {
      exists: Boolean(data.guid),
      lengthSeconds: typeof data.length === 'number' && data.length > 0 ? data.length : undefined,
      status: data.status,
      encodeProgress: data.encodeProgress,
    };
  } catch {
    return { exists: false };
  }
}

export function createBunnyTusSignatureSession(
  videoId: string,
  resumedExisting = false,
  ttlSeconds = 6 * 3600,
): BunnyTusUploadSession {
  const { libraryId, apiKey } = getBunnyEnvConfig();
  if (!libraryId || !apiKey) {
    throw new Error(
      'Bunny Stream server credentials are not configured. Set BUNNY_STREAM_LIBRARY_ID and BUNNY_STREAM_API_KEY in AI Studio Secrets.',
    );
  }
  if (!isValidBunnyGuid(videoId)) {
    throw new Error('Invalid Bunny video GUID.');
  }

  const expirationTime = Math.floor(Date.now() / 1000) + ttlSeconds;
  // Official Bunny Stream TUS signature: SHA256(library_id + api_key + expiration_time + video_id)
  const signaturePayload = `${libraryId}${apiKey}${expirationTime}${videoId}`;
  const signature = crypto.createHash('sha256').update(signaturePayload).digest('hex');

  return {
    videoId,
    libraryId,
    expirationTime,
    signature,
    tusEndpoint: BUNNY_TUS_ENDPOINT,
    playerUrl: buildBunnyPlayerUrl(libraryId, videoId),
    embedUrl: buildBunnyEmbedUrl(libraryId, videoId),
    resumedExisting,
  };
}
