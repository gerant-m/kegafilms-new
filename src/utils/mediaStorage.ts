export interface StoredMediaMeta {
  id: string;
  uri: string;
  name: string;
  size: number;
  mimeType: string;
  durationSeconds?: number;
  createdAt: string;
}

interface StoredMediaRecord extends StoredMediaMeta {
  blob: Blob;
}

const DB_NAME = 'kegafilms_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'files';

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open media database.'));
  });
}

export function isIdbMediaUri(uri?: string): boolean {
  return Boolean(uri && uri.startsWith('idb://media/'));
}

export function extractIdbMediaId(uri: string): string {
  return uri.replace('idb://media/', '');
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function probeVideoDurationSeconds(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';

    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve(undefined);
    }, 4000);

    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const d = Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : undefined;
      cleanup();
      resolve(d);
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(undefined);
    };

    video.src = url;
  });
}

export async function saveMediaFile(file: File): Promise<StoredMediaMeta> {
  const isVideo = file.type.startsWith('video/') || /\.(mp4|m4v|webm|mov)$/i.test(file.name);
  const durationSeconds = isVideo ? await probeVideoDurationSeconds(file) : undefined;

  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const record: StoredMediaRecord = {
    id,
    uri: `idb://media/${id}`,
    name: file.name,
    size: file.size,
    mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
    durationSeconds,
    createdAt: new Date().toISOString(),
    blob: file,
  };

  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to store media file.'));
  });

  return {
    id: record.id,
    uri: record.uri,
    name: record.name,
    size: record.size,
    mimeType: record.mimeType,
    durationSeconds: record.durationSeconds,
    createdAt: record.createdAt,
  };
}

export async function getMediaMeta(uri: string): Promise<StoredMediaMeta | null> {
  if (!isIdbMediaUri(uri)) return null;
  const id = extractIdbMediaId(uri);
  const db = await openMediaDb();

  const record = await new Promise<StoredMediaRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredMediaRecord | undefined);
    req.onerror = () => reject(req.error ?? new Error('Failed to read media file.'));
  });

  if (!record) return null;
  return {
    id: record.id,
    uri: record.uri,
    name: record.name,
    size: record.size,
    mimeType: record.mimeType,
    durationSeconds: record.durationSeconds,
    createdAt: record.createdAt,
  };
}

export async function getMediaBlobUrl(uri: string): Promise<string | null> {
  if (!isIdbMediaUri(uri)) return null;
  const id = extractIdbMediaId(uri);
  const db = await openMediaDb();

  const record = await new Promise<StoredMediaRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredMediaRecord | undefined);
    req.onerror = () => reject(req.error ?? new Error('Failed to read media blob.'));
  });

  if (!record?.blob) return null;
  return URL.createObjectURL(record.blob);
}

export async function deleteMediaByUri(uri: string): Promise<void> {
  if (!isIdbMediaUri(uri)) return;
  const id = extractIdbMediaId(uri);
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete media file.'));
  });
}
