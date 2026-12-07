import { Narrator, TitleItem } from '../types/cinema';

export function formatDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return '0m';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatViews(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1)}M`;
  }
  if (count >= 1_000) {
    return `${Math.round(count / 1_000)}K`;
  }
  return String(count);
}

export function getNarratorById(
  narrators: Narrator[],
  narratorId: string | null,
): Narrator | undefined {
  if (!narratorId) return undefined;
  return narrators.find((n) => n.id === narratorId);
}

export function getEpisodeCount(item: TitleItem): number {
  if (item.type !== 'series' || !item.seasons) return 0;
  return item.seasons.reduce((acc, s) => acc + s.episodes.length, 0);
}
