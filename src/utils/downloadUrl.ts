import type { Episode, TitleItem } from '../types/cinema';

export function isRealDownloadableSource(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  return (
    trimmed.startsWith('/api/media/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  );
}

export function resolveMovieDownloadHref(
  item: TitleItem,
  episode?: Episode,
  origin = '',
): string | null {
  if (item.locked || (item.type === 'series' && episode?.locked)) {
    return null;
  }

  const explicitUrl =
    item.type === 'series' ? episode?.downloadUrl ?? item.downloadUrl : item.downloadUrl;
  const sources =
    item.type === 'series' ? episode?.videoSources ?? item.videoSources : item.videoSources;

  const hasExplicit = isRealDownloadableSource(explicitUrl);
  const hasRealSource = sources.some((s) => isRealDownloadableSource(s.url));

  if (!hasExplicit && !hasRealSource) {
    return null;
  }

  const query =
    item.type === 'series' && episode
      ? `?episodeId=${encodeURIComponent(episode.id)}`
      : '';
  return `${origin}/api/titles/${encodeURIComponent(item.id)}/download${query}`;
}

export function resolveDirectSourceUrl(
  downloadUrl?: string,
  videoSources: TitleItem['videoSources'] = [],
): string | null {
  if (isRealDownloadableSource(downloadUrl)) {
    return downloadUrl!.trim();
  }
  const preferredOrder = ['1080p HD', '720p', '480p Saver'] as const;
  for (const quality of preferredOrder) {
    const match = videoSources.find(
      (s) => s.quality === quality && isRealDownloadableSource(s.url),
    );
    if (match) return match.url.trim();
  }
  const anyReal = videoSources.find((s) => isRealDownloadableSource(s.url));
  return anyReal ? anyReal.url.trim() : null;
}
