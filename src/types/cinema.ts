export type ContentType = 'movie' | 'series';

export type AudioType = 'Agasobanuye' | 'Original Audio' | 'Subtitled';

export type AccessTier = 'public' | 'vip';

export type Genre =
  | 'Action'
  | 'Drama'
  | 'Comedy'
  | 'Romance'
  | 'Horror'
  | 'Thriller'
  | 'Crime'
  | 'Sci-Fi';

export type PosterArtStyle =
  | 'noir-crimson'
  | 'emerald-ridge'
  | 'amber-desert'
  | 'midnight-steel'
  | 'indigo-street'
  | 'ember-horror';

export interface VideoSource {
  quality: '1080p HD' | '720p' | '480p Saver';
  url: string;
}

export interface Episode {
  id: string;
  episodeNumber: number;
  title: string;
  durationMinutes: number;
  synopsis: string;
  thumbnailUrl?: string;
  subtitleUrl?: string;
  accessTier?: AccessTier;
  bunnyVideoId?: string;
  bunnyLibraryId?: string;
  bunnyPlayerUrl?: string;
  videoSources: VideoSource[];
  downloadUrl?: string;
  locked?: boolean;
}

export interface Season {
  seasonNumber: number;
  title: string;
  episodes: Episode[];
}

export interface Narrator {
  id: string;
  name: string;
  handle: string;
  tagline: string;
  bio: string;
  specialtyGenres: Genre[];
  featuredQuote: string;
  accentColor: string;
  avatarPreset: PosterArtStyle;
  avatarUrl?: string;
  followersCount: number;
}

export type Interpreter = Narrator;

export interface TitleItem {
  id: string;
  title: string;
  originalTitle?: string;
  type: ContentType;
  year: number;
  country?: string;
  durationMinutes: number; // for movies, or avg episode duration for series
  rating: number;
  maturityRating: string; // e.g., "16+", "13+", "18+"
  genres: Genre[];
  audioType: AudioType;
  narratorId: string | null; // Interpreter ID, null if Original Audio
  synopsis: string;
  posterUrl?: string;
  backdropUrl?: string;
  posterArtStyle: PosterArtStyle;
  bunnyVideoId?: string;
  bunnyLibraryId?: string;
  bunnyPlayerUrl?: string;
  trailerUrl?: string;
  subtitleUrl?: string;
  videoSources: VideoSource[]; // used when type === 'movie'
  downloadUrl?: string;
  seasons?: Season[]; // used when type === 'series'
  accessTier?: AccessTier; // 'public' | 'vip'
  isPublished?: boolean;
  locked?: boolean; // set by server when VIP content is viewed by non-VIP caller
  views: number;
  isSpotlight?: boolean;
  isTrending?: boolean;
  addedAt: string; // ISO date
}

export interface WatchProgress {
  titleId: string;
  episodeId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  currentTimeSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}

export type CommentStatus = 'approved' | 'pending' | 'hidden' | 'rejected';

export interface TitleComment {
  id: string;
  titleId: string;
  titleName?: string;
  userId: string;
  userName: string;
  body: string;
  status: CommentStatus;
  createdAt: string;
}

export type NotificationKind = 'new_movie' | 'new_series' | 'new_episode';

export interface AppNotification {
  id: string;
  titleId: string;
  episodeId?: string;
  kind: NotificationKind;
  title: string;
  message: string;
  createdAt: string;
  read?: boolean;
}

export type UserRole = 'user' | 'admin';
export type UserAccountStatus = 'active' | 'suspended';
export type VipStatus = 'none' | 'pending' | 'active' | 'rejected';
export type VipPlanId = 'monthly' | 'quarterly' | 'annual';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserAccountStatus;
  vipStatus: VipStatus;
  vipPlan: VipPlanId | null;
  vipExpiresAt: string | null;
  myList: string[];
  watchLater: string[];
  watchHistory: WatchProgress[];
  createdAt: string;
}

export interface VipRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  plan: VipPlanId;
  paymentReference: string;
  notes: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface WebsiteSettings {
  siteName: string;
  tagline: string;
  adsEnabled: boolean;
  adsenseClientId: string;
  bannerSlotId: string;
  inlineSlotId: string;
  adsTxtContent: string;
  whatsappUrl: string;
  instagramUrl: string;
  vipNoticeText: string;
}

export interface AdminAnalytics {
  totalTitles: number;
  publishedTitles: number;
  totalMovies: number;
  totalSeries: number;
  totalEpisodes: number;
  vipTitlesCount: number;
  totalViews: number;
  weeklyViews: number;
  totalUsers: number;
  activeVipUsers: number;
  pendingVipRequests: number;
  totalComments: number;
  pendingComments: number;
  topViewedTitles: { id: string; title: string; type: ContentType; views: number; accessTier: AccessTier }[];
}

export interface CatalogDatabase {
  schemaVersion: string;
  titles: TitleItem[];
  narrators: Narrator[];
}

export interface BunnyUploadConfigStatus {
  configured: boolean;
  missing: string[];
  libraryId: string | null;
  maxFileSizeBytes: number;
}

export interface BunnyTusUploadSession {
  videoId: string;
  libraryId: string;
  expirationTime: number;
  signature: string;
  tusEndpoint: string;
  playerUrl: string;
  embedUrl: string;
  resumedExisting: boolean;
}

