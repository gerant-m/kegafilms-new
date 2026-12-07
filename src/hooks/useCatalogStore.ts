import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, SEED_DATABASE } from '../data/seedCatalog';
import { signInWithGooglePopup, signOutGoogle } from '../utils/googleAuth';
import type {
  AdminAnalytics,
  AppNotification,
  BunnyTusUploadSession,
  BunnyUploadConfigStatus,
  CatalogDatabase,
  CommentStatus,
  Narrator,
  SafeUser,
  TitleComment,
  TitleItem,
  UserAccountStatus,
  UserRole,
  VipPlanId,
  VipRequest,
  VipStatus,
  WatchProgress,
  WebsiteSettings,
} from '../types/cinema';

const GUEST_MY_LIST_KEY = 'kegafilms_guest_mylist_v2';
const GUEST_WATCH_LATER_KEY = 'kegafilms_guest_watchlater_v2';
const GUEST_PROGRESS_KEY = 'kegafilms_guest_progress_v2';
const GUEST_READ_NOTIFS_KEY = 'kegafilms_guest_read_notifs_v1';

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface AdminOverviewData {
  titles: TitleItem[];
  narrators: Narrator[];
  users: SafeUser[];
  vipRequests: VipRequest[];
  comments?: TitleComment[];
  weeklyViews?: Record<string, number>;
  settings: WebsiteSettings;
  analytics: AdminAnalytics;
  bunnyStatus?: BunnyUploadConfigStatus;
}

export function useCatalogStore() {
  // Bearer token kept strictly in React memory (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<SafeUser | null>(null);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(true);

  const [titles, setTitles] = useState<TitleItem[]>(SEED_DATABASE.titles);
  const [narrators, setNarrators] = useState<Narrator[]>(SEED_DATABASE.narrators);
  const [weeklyViews, setWeeklyViews] = useState<Record<string, number>>({});
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [guestReadNotifIds, setGuestReadNotifIds] = useState<string[]>(() =>
    safeParse<string[]>(localStorage.getItem(GUEST_READ_NOTIFS_KEY), []),
  );
  const [settings, setSettings] = useState<WebsiteSettings>(DEFAULT_SETTINGS);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);

  const [guestMyList, setGuestMyList] = useState<string[]>(() =>
    safeParse<string[]>(localStorage.getItem(GUEST_MY_LIST_KEY), [
      'kigali-shadow-protocol',
      'crimson-code-series',
    ]),
  );
  const [guestWatchLater, setGuestWatchLater] = useState<string[]>(() =>
    safeParse<string[]>(localStorage.getItem(GUEST_WATCH_LATER_KEY), []),
  );
  const [guestProgressMap, setGuestProgressMap] = useState<Record<string, WatchProgress>>(() =>
    safeParse<Record<string, WatchProgress>>(localStorage.getItem(GUEST_PROGRESS_KEY), {}),
  );

  const [myVipRequests, setMyVipRequests] = useState<VipRequest[]>([]);
  const [adminData, setAdminData] = useState<AdminOverviewData | null>(null);

  useEffect(() => {
    localStorage.setItem(GUEST_READ_NOTIFS_KEY, JSON.stringify(guestReadNotifIds));
  }, [guestReadNotifIds]);

  useEffect(() => {
    localStorage.setItem(GUEST_MY_LIST_KEY, JSON.stringify(guestMyList));
  }, [guestMyList]);

  useEffect(() => {
    localStorage.setItem(GUEST_WATCH_LATER_KEY, JSON.stringify(guestWatchLater));
  }, [guestWatchLater]);

  useEffect(() => {
    localStorage.setItem(GUEST_PROGRESS_KEY, JSON.stringify(guestProgressMap));
  }, [guestProgressMap]);

  const apiFetch = useCallback(
    async <T,>(url: string, options: RequestInit = {}, overrideToken?: string | null): Promise<T> => {
      const tokenToUse = overrideToken !== undefined ? overrideToken : authToken;
      const headers = new Headers(options.headers);
      if (!headers.has('Content-Type') && options.body && !(options.body instanceof File) && !(options.body instanceof Blob)) {
        headers.set('Content-Type', 'application/json');
      }
      headers.set('X-Requested-With', 'KEGAFILMS');
      if (tokenToUse) {
        headers.set('Authorization', `Bearer ${tokenToUse}`);
      }
      const res = await fetch(url, { ...options, headers, credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [authToken],
  );

  const refreshNotifications = useCallback(
    async (overrideToken?: string | null) => {
      try {
        const data = await apiFetch<{ notifications: AppNotification[] }>(
          '/api/notifications',
          {},
          overrideToken,
        );
        setNotifications(data.notifications);
      } catch {
        // ignore transient errors
      }
    },
    [apiFetch],
  );

  const refreshCatalog = useCallback(
    async (overrideToken?: string | null) => {
      setIsLoadingCatalog(true);
      try {
        const data = await apiFetch<{
          titles: TitleItem[];
          narrators: Narrator[];
          weeklyViews?: Record<string, number>;
          settings: WebsiteSettings;
        }>('/api/catalog', {}, overrideToken);
        setTitles(data.titles);
        setNarrators(data.narrators);
        if (data.weeklyViews) {
          setWeeklyViews(data.weeklyViews);
        }
        setSettings(data.settings);
      } catch {
        // Keep seeded fallback if server is restarting
      } finally {
        setIsLoadingCatalog(false);
      }
    },
    [apiFetch],
  );

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: SafeUser | null;
        adminSetupRequired: boolean;
        googleAuthEnabled?: boolean;
      }>('/api/auth/session');
      setUser(data.user);
      setAdminSetupRequired(data.adminSetupRequired);
      if (typeof data.googleAuthEnabled === 'boolean') {
        setGoogleAuthEnabled(data.googleAuthEnabled);
      }
      if (data.user) {
        await Promise.all([refreshCatalog(null), refreshNotifications(null)]);
      }
    } catch {
      // Ignore transient startup failure
    }
  }, [apiFetch, refreshCatalog, refreshNotifications]);

  useEffect(() => {
    void refreshSession();
    void refreshCatalog(null);
    void refreshNotifications(null);
  }, [refreshSession, refreshCatalog, refreshNotifications]);

  const refreshMyVipRequests = useCallback(
    async (overrideToken?: string | null) => {
      const tkn = overrideToken !== undefined ? overrideToken : authToken;
      if (!tkn) {
        setMyVipRequests([]);
        return;
      }
      try {
        const data = await apiFetch<{ requests: VipRequest[] }>('/api/vip/my-requests', {}, tkn);
        setMyVipRequests(data.requests);
      } catch {
        // ignore
      }
    },
    [apiFetch, authToken],
  );

  // Auth actions
  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const data = await apiFetch<{ token: string; user: SafeUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      setAuthToken(data.token);
      setUser(data.user);
      await refreshCatalog(data.token);
      await refreshMyVipRequests(data.token);
      return data.user;
    },
    [apiFetch, refreshCatalog, refreshMyVipRequests],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiFetch<{ token: string; user: SafeUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(data.token);
      setUser(data.user);
      await refreshCatalog(data.token);
      await refreshMyVipRequests(data.token);
      return data.user;
    },
    [apiFetch, refreshCatalog, refreshMyVipRequests],
  );

  const loginWithGoogle = useCallback(
    async (options?: { adminGate?: boolean }) => {
      const credentials = await signInWithGooglePopup();
      const data = await apiFetch<{ token: string; user: SafeUser }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          idToken: credentials.idToken,
          accessToken: credentials.accessToken,
          adminGate: Boolean(options?.adminGate),
        }),
      });
      setAuthToken(data.token);
      setUser(data.user);
      await refreshCatalog(data.token);
      await refreshMyVipRequests(data.token);
      return data.user;
    },
    [apiFetch, refreshCatalog, refreshMyVipRequests],
  );

  const logout = useCallback(async () => {
    if (authToken) {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    }
    await signOutGoogle();
    setAuthToken(null);
    setUser(null);
    setAdminData(null);
    setMyVipRequests([]);
    await refreshCatalog(null);
  }, [apiFetch, authToken, refreshCatalog]);

  const requestPasswordReset = useCallback(
    async (email: string) => {
      return apiFetch<{ ok: boolean; message: string }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
    },
    [apiFetch],
  );

  const confirmPasswordReset = useCallback(
    async (email: string, code: string, newPassword: string) => {
      return apiFetch<{ ok: boolean; message: string }>('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ email, code, newPassword }),
      });
    },
    [apiFetch],
  );

  const claimAdminAccount = useCallback(
    async (name: string, email: string, password: string) => {
      const data = await apiFetch<{ token: string; user: SafeUser }>('/api/auth/admin/claim', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      setAuthToken(data.token);
      setUser(data.user);
      setAdminSetupRequired(false);
      await refreshCatalog(data.token);
      return data.user;
    },
    [apiFetch, refreshCatalog],
  );

  const adminLogin = useCallback(
    async (email: string, password: string) => {
      const data = await apiFetch<{ token: string; user: SafeUser }>('/api/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(data.token);
      setUser(data.user);
      await refreshCatalog(data.token);
      return data.user;
    },
    [apiFetch, refreshCatalog],
  );

  const updateProfileName = useCallback(
    async (name: string) => {
      const data = await apiFetch<{ user: SafeUser }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      });
      setUser(data.user);
      return data.user;
    },
    [apiFetch],
  );

  // Derived active lists (account-backed when signed in, localStorage for guest)
  const myList = user ? user.myList : guestMyList;
  const watchLater = user ? user.watchLater : guestWatchLater;
  const progressMap: Record<string, WatchProgress> = user
    ? Object.fromEntries(user.watchHistory.map((h) => [h.titleId, h]))
    : guestProgressMap;

  const toggleMyList = useCallback(
    async (titleId: string) => {
      if (user) {
        const data = await apiFetch<{ myList: string[] }>('/api/user/mylist', {
          method: 'POST',
          body: JSON.stringify({ titleId }),
        });
        setUser((prev) => (prev ? { ...prev, myList: data.myList } : prev));
        return;
      }
      setGuestMyList((prev) =>
        prev.includes(titleId) ? prev.filter((id) => id !== titleId) : [titleId, ...prev],
      );
    },
    [user, apiFetch],
  );

  const toggleWatchLater = useCallback(
    async (titleId: string) => {
      if (user) {
        const data = await apiFetch<{ watchLater: string[] }>('/api/user/watch-later', {
          method: 'POST',
          body: JSON.stringify({ titleId }),
        });
        setUser((prev) => (prev ? { ...prev, watchLater: data.watchLater } : prev));
        return;
      }
      setGuestWatchLater((prev) =>
        prev.includes(titleId) ? prev.filter((id) => id !== titleId) : [titleId, ...prev],
      );
    },
    [user, apiFetch],
  );

  const recordProgress = useCallback(
    async (progress: WatchProgress) => {
      if (user) {
        try {
          const data = await apiFetch<{ watchHistory: WatchProgress[] }>('/api/user/progress', {
            method: 'POST',
            body: JSON.stringify(progress),
          });
          setUser((prev) => (prev ? { ...prev, watchHistory: data.watchHistory } : prev));
        } catch {
          // Non-blocking progress save
        }
        return;
      }
      setGuestProgressMap((prev) => ({
        ...prev,
        [progress.titleId]: progress,
      }));
    },
    [user, apiFetch],
  );

  const recordView = useCallback(
    async (titleId: string) => {
      try {
        const data = await apiFetch<{ views: number }>(`/api/titles/${encodeURIComponent(titleId)}/view`, {
          method: 'POST',
        });
        setTitles((prev) =>
          prev.map((t) => (t.id === titleId ? { ...t, views: data.views } : t)),
        );
        setWeeklyViews((prev) => ({
          ...prev,
          [titleId]: (prev[titleId] ?? 0) + 1,
        }));
      } catch {
        // Non-blocking view increment
      }
    },
    [apiFetch],
  );

  const markNotificationsRead = useCallback(
    async (ids?: string[]) => {
      const targetIds = ids && ids.length > 0 ? ids : notifications.map((n) => n.id);
      if (targetIds.length === 0) return;

      setNotifications((prev) =>
        prev.map((n) => (targetIds.includes(n.id) ? { ...n, read: true } : n)),
      );

      if (user) {
        await apiFetch('/api/notifications/read', {
          method: 'POST',
          body: JSON.stringify({ ids: targetIds }),
        }).catch(() => {});
      } else {
        setGuestReadNotifIds((prev) => Array.from(new Set([...targetIds, ...prev])).slice(0, 100));
      }
    },
    [user, notifications, apiFetch],
  );

  const fetchTitleComments = useCallback(
    async (titleId: string) => {
      const data = await apiFetch<{ comments: TitleComment[] }>(
        `/api/titles/${encodeURIComponent(titleId)}/comments`,
      );
      return data.comments;
    },
    [apiFetch],
  );

  const postTitleComment = useCallback(
    async (titleId: string, body: string) => {
      return apiFetch<{ comment: TitleComment; moderationNotice?: string }>(
        `/api/titles/${encodeURIComponent(titleId)}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ body }),
        },
      );
    },
    [apiFetch],
  );

  const deleteTitleComment = useCallback(
    async (commentId: string) => {
      await apiFetch(`/api/comments/${encodeURIComponent(commentId)}`, {
        method: 'DELETE',
      });
    },
    [apiFetch],
  );

  const submitVipRequest = useCallback(
    async (plan: VipPlanId, paymentReference: string, notes: string) => {
      const data = await apiFetch<{ request: VipRequest; user: SafeUser }>('/api/vip/request', {
        method: 'POST',
        body: JSON.stringify({ plan, paymentReference, notes }),
      });
      setUser(data.user);
      setMyVipRequests((prev) => [data.request, ...prev]);
      return data.request;
    },
    [apiFetch],
  );

  // Admin Operations
  const loadAdminOverview = useCallback(async () => {
    const data = await apiFetch<AdminOverviewData>('/api/admin/overview');
    setAdminData(data);
    return data;
  }, [apiFetch]);

  const adminSaveTitle = useCallback(
    async (item: TitleItem) => {
      await apiFetch('/api/admin/titles', {
        method: 'POST',
        body: JSON.stringify(item),
      });
      await Promise.all([loadAdminOverview(), refreshCatalog(), refreshNotifications()]);
    },
    [apiFetch, loadAdminOverview, refreshCatalog, refreshNotifications],
  );

  const adminDeleteTitle = useCallback(
    async (titleId: string) => {
      await apiFetch(`/api/admin/titles/${encodeURIComponent(titleId)}`, {
        method: 'DELETE',
      });
      await Promise.all([loadAdminOverview(), refreshCatalog()]);
    },
    [apiFetch, loadAdminOverview, refreshCatalog],
  );

  const adminSaveNarrator = useCallback(
    async (narrator: Narrator) => {
      await apiFetch('/api/admin/narrators', {
        method: 'POST',
        body: JSON.stringify(narrator),
      });
      await Promise.all([loadAdminOverview(), refreshCatalog()]);
    },
    [apiFetch, loadAdminOverview, refreshCatalog],
  );

  const adminDeleteNarrator = useCallback(
    async (narratorId: string) => {
      await apiFetch(`/api/admin/narrators/${encodeURIComponent(narratorId)}`, {
        method: 'DELETE',
      });
      await Promise.all([loadAdminOverview(), refreshCatalog()]);
    },
    [apiFetch, loadAdminOverview, refreshCatalog],
  );

  const adminUpdateUser = useCallback(
    async (
      userId: string,
      patch: { status?: UserAccountStatus; role?: UserRole; vipStatus?: VipStatus },
    ) => {
      await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadAdminOverview();
    },
    [apiFetch, loadAdminOverview],
  );

  const adminReviewVipRequest = useCallback(
    async (requestId: string, action: 'approve' | 'reject') => {
      await apiFetch(`/api/admin/vip-requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await loadAdminOverview();
    },
    [apiFetch, loadAdminOverview],
  );

  const adminSaveSettings = useCallback(
    async (nextSettings: WebsiteSettings) => {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(nextSettings),
      });
      await Promise.all([loadAdminOverview(), refreshCatalog()]);
    },
    [apiFetch, loadAdminOverview, refreshCatalog],
  );

  const adminImportCatalog = useCallback(
    async (db: CatalogDatabase) => {
      await apiFetch('/api/admin/import', {
        method: 'POST',
        body: JSON.stringify(db),
      });
      await Promise.all([loadAdminOverview(), refreshCatalog()]);
    },
    [apiFetch, loadAdminOverview, refreshCatalog],
  );

  const adminResetCatalog = useCallback(async () => {
    await apiFetch('/api/admin/reset', { method: 'POST' });
    await Promise.all([loadAdminOverview(), refreshCatalog()]);
  }, [apiFetch, loadAdminOverview, refreshCatalog]);

  const adminUploadMedia = useCallback(
    async (file: File) => {
      const headers = new Headers();
      headers.set('Content-Type', file.type || 'application/octet-stream');
      headers.set('X-File-Name', file.name);
      headers.set('X-Requested-With', 'KEGAFILMS');
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers,
        body: file,
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `Upload failed (${res.status})`);
      }
      return data as { id: string; url: string; name: string; size: number };
    },
    [authToken],
  );

  const adminModerateComment = useCallback(
    async (commentId: string, status: CommentStatus) => {
      await apiFetch(`/api/admin/comments/${encodeURIComponent(commentId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAdminOverview();
    },
    [apiFetch, loadAdminOverview],
  );

  const adminDeleteComment = useCallback(
    async (commentId: string) => {
      await apiFetch(`/api/admin/comments/${encodeURIComponent(commentId)}`, {
        method: 'DELETE',
      });
      await loadAdminOverview();
    },
    [apiFetch, loadAdminOverview],
  );

  const adminCreateBunnyUpload = useCallback(
    async (params: {
      title: string;
      fileName: string;
      fileSize: number;
      existingVideoId?: string;
      titleId?: string;
      episodeId?: string;
    }) => {
      return apiFetch<BunnyTusUploadSession>('/api/admin/bunny/create-upload', {
        method: 'POST',
        body: JSON.stringify(params),
      });
    },
    [apiFetch],
  );

  const adminCompleteBunnyUpload = useCallback(
    async (params: {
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
    }) => {
      const result = await apiFetch<{
        ok: boolean;
        videoId: string;
        libraryId: string;
        playerUrl: string;
        savedEpisodeId?: string;
        title: TitleItem | null;
      }>('/api/admin/bunny/complete', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      await Promise.all([loadAdminOverview(), refreshCatalog(), refreshNotifications()]);
      return result;
    },
    [apiFetch, loadAdminOverview, refreshCatalog, refreshNotifications],
  );

  const effectiveNotifications = notifications.map((n) => ({
    ...n,
    read: user ? Boolean(n.read) : guestReadNotifIds.includes(n.id),
  }));
  const unreadNotificationsCount = effectiveNotifications.filter((n) => !n.read).length;

  return {
    user,
    authToken,
    adminSetupRequired,
    googleAuthEnabled,
    titles,
    narrators,
    weeklyViews,
    notifications: effectiveNotifications,
    unreadNotificationsCount,
    settings,
    isLoadingCatalog,
    myList,
    watchLater,
    progressMap,
    myVipRequests,
    adminData,
    register,
    login,
    loginWithGoogle,
    logout,
    requestPasswordReset,
    confirmPasswordReset,
    claimAdminAccount,
    adminLogin,
    updateProfileName,
    toggleMyList,
    toggleWatchLater,
    recordProgress,
    recordView,
    markNotificationsRead,
    fetchTitleComments,
    postTitleComment,
    deleteTitleComment,
    submitVipRequest,
    refreshMyVipRequests,
    loadAdminOverview,
    adminSaveTitle,
    adminDeleteTitle,
    adminSaveNarrator,
    adminDeleteNarrator,
    adminUpdateUser,
    adminReviewVipRequest,
    adminSaveSettings,
    adminImportCatalog,
    adminResetCatalog,
    adminUploadMedia,
    adminModerateComment,
    adminDeleteComment,
    adminCreateBunnyUpload,
    adminCompleteBunnyUpload,
  };
}
