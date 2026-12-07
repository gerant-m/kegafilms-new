import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  attachAuthUser,
  clearSessionCookie,
  hashPassword,
  isAdminSetupRequired,
  isGoogleAuthConfigured,
  issueSessionToken,
  requireAdmin,
  requireAuth,
  revokeSessionByToken,
  setSessionCookie,
  verifyConstantTimeSecret,
  verifyGoogleCredentials,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  claimFirstAdminAtomic,
  countRecentCommentsByUser,
  createNotification,
  deleteCommentById,
  deleteCommentsForTitle,
  deletePasswordResetCode,
  deleteSessionById,
  deleteSessionsForUser,
  getAllCommentsAdmin,
  getCommentById,
  getCommentsForTitle,
  getDb,
  getMediaFileById,
  getNotificationsForUser,
  getPasswordResetCode,
  getUserByEmail,
  getWeeklyViewsMap,
  incrementTitleViewsAtomic,
  insertComment,
  isMediaUrlRestrictedToVip,
  markBunnyUploadComplete,
  markNotificationsRead,
  recordFailedPasswordResetAttempt,
  recordMediaFile,
  redactTitleForViewer,
  sanitizeBunnyUrl,
  sanitizeStreamUrl,
  saveDb,
  savePasswordResetCode,
  toSafeUser,
  updateCommentStatus,
  UPLOADS_DIR,
  upsertBunnyUploadRecord,
  userHasActiveVip,
  type StoredUser,
} from './server/db.ts';
import {
  buildBunnyPlayerUrl,
  BUNNY_MAX_FILE_SIZE_BYTES,
  createBunnyTusSignatureSession,
  createBunnyVideoObject,
  extractBunnyIdsFromUrl,
  getBunnyConfigStatus,
  getBunnyEnvConfig,
  isValidBunnyGuid,
  isValidBunnyLibraryId,
  verifyBunnyVideoExists,
} from './server/bunny.ts';
import { SEED_DATABASE } from './src/data/seedCatalog.ts';
import type {
  AccessTier,
  AdminAnalytics,
  CatalogDatabase,
  CommentStatus,
  Genre,
  Narrator,
  Season,
  TitleComment,
  TitleItem,
  VipPlanId,
  VipRequest,
  WatchProgress,
} from './src/types/cinema.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(attachAuthUser);

// Simple sliding-window rate limiter for auth endpoints
const authRateMap = new Map<string, number[]>();
function rateLimitAuth(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const recent = (authRateMap.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({ error: 'Too many attempts. Please wait a moment and try again.' });
      return;
    }
    recent.push(now);
    authRateMap.set(key, recent);
    next();
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function cleanString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

// Serve ads.txt dynamically at root path without authentication for AdSense verification
app.get('/ads.txt', (_req, res) => {
  const db = getDb();
  res.type('text/plain').send(db.settings.adsTxtContent || 'google.com, pub-7019914801167413, DIRECT, f08c47fec0942fa0');
});

// ---------------- AUTHENTICATION ROUTES ----------------

app.get('/api/auth/session', (req: AuthenticatedRequest, res) => {
  res.json({
    user: req.authUser ? toSafeUser(req.authUser) : null,
    adminSetupRequired: isAdminSetupRequired(),
    envPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    googleAuthEnabled: isGoogleAuthConfigured(),
  });
});

app.post('/api/auth/register', rateLimitAuth(15, 60_000), (req, res) => {
  const name = cleanString(req.body?.name, 80);
  const email = cleanString(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  const db = getDb();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const newUser: StoredUser = {
    id: `usr_${crypto.randomBytes(8).toString('hex')}`,
    name,
    email,
    passwordHash: hash,
    passwordSalt: salt,
    role: 'user', // Strictly non-admin
    status: 'active',
    vipStatus: 'none',
    vipPlan: null,
    vipExpiresAt: null,
    myList: [],
    watchLater: [],
    watchHistory: [],
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  saveDb(db);

  const token = issueSessionToken(newUser.id);
  setSessionCookie(req, res, token);
  res.status(201).json({ token, user: toSafeUser(newUser) });
});

app.post('/api/auth/login', rateLimitAuth(20, 60_000), (req, res) => {
  const email = cleanString(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const user = getUserByEmail(email);
  if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (user.status === 'suspended') {
    res.status(403).json({ error: 'This account has been suspended. Contact support.' });
    return;
  }

  const token = issueSessionToken(user.id);
  setSessionCookie(req, res, token);
  res.json({ token, user: toSafeUser(user) });
});

app.post('/api/auth/google', rateLimitAuth(20, 60_000), async (req, res) => {
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
  const adminGate = Boolean(req.body?.adminGate);

  if (!idToken && !accessToken) {
    res.status(400).json({ error: 'Google sign-in credential is required.' });
    return;
  }

  let verified: { email: string; name: string };
  try {
    verified = await verifyGoogleCredentials({ idToken, accessToken });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unable to verify Google account.',
    });
    return;
  }

  const email = verified.email.toLowerCase();
  const db = getDb();
  let user = db.users.find((u) => u.email.toLowerCase() === email);

  if (!user) {
    if (adminGate) {
      res.status(403).json({
        error: 'This Google account does not have KEGAFILMS administrator access.',
      });
      return;
    }
    const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));
    user = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      name: cleanString(verified.name, 80) || email.split('@')[0] || 'KEGAFILMS Viewer',
      email,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'user', // Strictly non-admin for self-signup
      status: 'active',
      vipStatus: 'none',
      vipPlan: null,
      vipExpiresAt: null,
      myList: [],
      watchLater: [],
      watchHistory: [],
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    saveDb(db);
  } else {
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'This account has been suspended. Contact support.' });
      return;
    }
    if (adminGate && user.role !== 'admin') {
      res.status(403).json({
        error: 'This Google account does not have KEGAFILMS administrator access.',
      });
      return;
    }
  }

  const token = issueSessionToken(user.id);
  setSessionCookie(req, res, token);
  res.json({ token, user: toSafeUser(user) });
});

app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
  if (req.authSessionId) {
    deleteSessionById(req.authSessionId);
  } else if (req.authToken) {
    revokeSessionByToken(req.authToken);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/password-reset/request', rateLimitAuth(8, 60_000), (req, res) => {
  const email = cleanString(req.body?.email, 160).toLowerCase();
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }

  const user = getUserByEmail(email);
  if (user && user.status !== 'suspended') {
    const code = String(crypto.randomInt(100000, 999999));
    const { hash, salt } = hashPassword(code);
    savePasswordResetCode(email, hash, salt, Date.now() + 15 * 60 * 1000);
    // Log verification code to server console when no SMTP relay is configured
    console.info(`[KEGAFILMS Password Reset] Verification code for ${email}: ${code}`);
  }

  res.json({
    ok: true,
    message:
      'If an account exists for that email, a 6-digit verification code has been generated (check server console in preview mode).',
  });
});

app.post('/api/auth/password-reset/confirm', rateLimitAuth(10, 60_000), (req, res) => {
  const email = cleanString(req.body?.email, 160).toLowerCase();
  const code = cleanString(req.body?.code, 16);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }

  const entry = getPasswordResetCode(email);
  const db = getDb();
  const user = db.users.find((u) => u.email === email);

  if (!entry || !user || entry.expiresAt < Date.now()) {
    res.status(400).json({ error: 'Invalid or expired reset verification code.' });
    return;
  }

  if (!verifyPassword(code, entry.codeHash, entry.codeSalt)) {
    const attempts = recordFailedPasswordResetAttempt(email);
    const remaining = Math.max(0, 5 - attempts);
    res.status(400).json({
      error:
        remaining > 0
          ? `Invalid verification code. ${remaining} attempt(s) remaining.`
          : 'Too many invalid attempts. Please request a new verification code.',
    });
    return;
  }

  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  saveDb(db);
  deletePasswordResetCode(email);
  // Revoke all existing sessions for this user on password change
  deleteSessionsForUser(user.id);

  res.json({ ok: true, message: 'Password updated. You can now sign in with your new password.' });
});

// First-run Admin Claim (atomic SQLite transaction; locks permanently once claimed or if ADMIN_PASSCODE env is set)
app.post('/api/auth/admin/claim', rateLimitAuth(10, 60_000), (req, res) => {
  if (!isAdminSetupRequired()) {
    res.status(403).json({ error: 'Admin setup has already been claimed or configured via environment secret.' });
    return;
  }

  const name = cleanString(req.body?.name, 80) || 'KEGAFILMS Administrator';
  const email = cleanString(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Valid administrator email required.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const claimedAdmin = claimFirstAdminAtomic((existing) => {
    if (existing) {
      return {
        ...existing,
        name,
        passwordHash: hash,
        passwordSalt: salt,
        role: 'admin',
        status: 'active',
        vipStatus: 'active',
      };
    }
    return {
      id: `adm_${crypto.randomBytes(8).toString('hex')}`,
      name,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'admin',
      status: 'active',
      vipStatus: 'active',
      vipPlan: 'annual',
      vipExpiresAt: null,
      myList: [],
      watchLater: [],
      watchHistory: [],
      createdAt: new Date().toISOString(),
    };
  }, email);

  if (!claimedAdmin) {
    res.status(403).json({ error: 'Administrator account has already been claimed.' });
    return;
  }

  const token = issueSessionToken(claimedAdmin.id);
  setSessionCookie(req, res, token);
  res.status(201).json({ token, user: toSafeUser(claimedAdmin) });
});

// Admin Login (supports existing admin password OR server ADMIN_PASSCODE env secret)
app.post('/api/auth/admin/login', rateLimitAuth(12, 60_000), (req, res) => {
  const email = cleanString(req.body?.email, 160).toLowerCase();
  const credential = typeof req.body?.password === 'string' ? req.body.password : '';

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();

  if (envPasscode && verifyConstantTimeSecret(credential, envPasscode)) {
    const adminEmail = email || 'admin@kegafilms.net';
    if (!isValidEmail(adminEmail)) {
      res.status(400).json({ error: 'Enter a valid administrator email.' });
      return;
    }
    const db = getDb();
    let user = db.users.find((u) => u.email === adminEmail);
    if (user && user.status === 'suspended') {
      res.status(403).json({ error: 'Administrator account is suspended.' });
      return;
    }
    if (!user) {
      const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
      user = {
        id: `adm_${crypto.randomBytes(8).toString('hex')}`,
        name: 'KEGAFILMS Admin',
        email: adminEmail,
        passwordHash: hash,
        passwordSalt: salt,
        role: 'admin',
        status: 'active',
        vipStatus: 'active',
        vipPlan: 'annual',
        vipExpiresAt: null,
        myList: [],
        watchLater: [],
        watchHistory: [],
        createdAt: new Date().toISOString(),
      };
      db.users.push(user);
      db.adminClaimed = true;
      saveDb(db);
    } else if (user.role !== 'admin') {
      user.role = 'admin';
      user.vipStatus = 'active';
      db.adminClaimed = true;
      saveDb(db);
    }
    const token = issueSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.json({ token, user: toSafeUser(user) });
    return;
  }

  const user = getUserByEmail(email);
  if (!user || user.role !== 'admin' || !verifyPassword(credential, user.passwordHash, user.passwordSalt)) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }
  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Administrator account is suspended.' });
    return;
  }

  const token = issueSessionToken(user.id);
  setSessionCookie(req, res, token);
  res.json({ token, user: toSafeUser(user) });
});

// ---------------- AUTHENTICATED USER PROFILE & LISTS ----------------

app.patch('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const name = cleanString(req.body?.name, 80);
  if (name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  user.name = name;
  saveDb(db);
  res.json({ user: toSafeUser(user) });
});

app.post('/api/user/mylist', requireAuth, (req: AuthenticatedRequest, res) => {
  const titleId = cleanString(req.body?.titleId, 128);
  if (!titleId) {
    res.status(400).json({ error: 'titleId is required.' });
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  user.myList = user.myList.includes(titleId)
    ? user.myList.filter((id) => id !== titleId)
    : [titleId, ...user.myList].slice(0, 200);

  saveDb(db);
  res.json({ myList: user.myList });
});

app.post('/api/user/watch-later', requireAuth, (req: AuthenticatedRequest, res) => {
  const titleId = cleanString(req.body?.titleId, 128);
  if (!titleId) {
    res.status(400).json({ error: 'titleId is required.' });
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  user.watchLater = user.watchLater.includes(titleId)
    ? user.watchLater.filter((id) => id !== titleId)
    : [titleId, ...user.watchLater].slice(0, 200);

  saveDb(db);
  res.json({ watchLater: user.watchLater });
});

app.post('/api/user/progress', requireAuth, (req: AuthenticatedRequest, res) => {
  const titleId = cleanString(req.body?.titleId, 128);
  const currentTimeSeconds = Number(req.body?.currentTimeSeconds) || 0;
  const durationSeconds = Number(req.body?.durationSeconds) || 0;
  if (!titleId || durationSeconds <= 0) {
    res.status(400).json({ error: 'Invalid progress payload.' });
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const nextEntry: WatchProgress = {
    titleId,
    episodeId: cleanString(req.body?.episodeId, 128) || undefined,
    seasonNumber: req.body?.seasonNumber ? Number(req.body.seasonNumber) : undefined,
    episodeNumber: req.body?.episodeNumber ? Number(req.body.episodeNumber) : undefined,
    currentTimeSeconds: Math.max(0, currentTimeSeconds),
    durationSeconds: Math.max(1, durationSeconds),
    updatedAt: new Date().toISOString(),
  };

  user.watchHistory = [
    nextEntry,
    ...user.watchHistory.filter((h) => h.titleId !== titleId),
  ].slice(0, 100);

  saveDb(db);
  res.json({ watchHistory: user.watchHistory });
});

// ---------------- PUBLIC CATALOG, MEDIA & STREAMING ROUTES ----------------

app.get('/api/catalog', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const hasVip = userHasActiveVip(req.authUser ?? null);
  const publishedTitles = db.titles
    .filter((t) => t.isPublished !== false)
    .map((t) => redactTitleForViewer(t, hasVip));

  res.json({
    titles: publishedTitles,
    narrators: db.narrators,
    weeklyViews: getWeeklyViewsMap(7),
    settings: {
      siteName: db.settings.siteName,
      tagline: db.settings.tagline,
      adsEnabled: db.settings.adsEnabled,
      adsenseClientId: db.settings.adsenseClientId,
      bannerSlotId: db.settings.bannerSlotId,
      inlineSlotId: db.settings.inlineSlotId,
      whatsappUrl: db.settings.whatsappUrl,
      instagramUrl: db.settings.instagramUrl,
      vipNoticeText: db.settings.vipNoticeText,
    },
  });
});

app.get('/api/titles/:id', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const item = db.titles.find(
    (t) => t.id === req.params.id && (t.isPublished !== false || req.authUser?.role === 'admin'),
  );
  if (!item) {
    res.status(404).json({ error: 'Title not found.' });
    return;
  }
  const hasVip = userHasActiveVip(req.authUser ?? null);
  res.json({ title: redactTitleForViewer(item, hasVip) });
});

app.post('/api/titles/:id/view', (req, res) => {
  const views = incrementTitleViewsAtomic(req.params.id);
  if (views === null) {
    res.status(404).json({ error: 'Title not found.' });
    return;
  }
  res.json({ views });
});

// ---------------- COMMENTS & SPAM PROTECTION ----------------

function analyzeCommentSpam(body: string, lastBody: string | null): {
  rejectReason?: string;
  needsModeration?: boolean;
} {
  if (body.length < 2) {
    return { rejectReason: 'Comment is too short (minimum 2 characters).' };
  }
  if (lastBody && lastBody.trim().toLowerCase() === body.trim().toLowerCase()) {
    return { rejectReason: 'Duplicate comment detected. Please wait before posting the same message again.' };
  }
  const urlMatches = body.match(/(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|xyz|ru|tk)\b)/gi) ?? [];
  if (urlMatches.length >= 2) {
    return { rejectReason: 'Links and promotional URLs are not allowed in comments.' };
  }
  if (/(.)\1{9,}/.test(body)) {
    return { rejectReason: 'Repeated spam characters detected.' };
  }
  if (urlMatches.length === 1) {
    return { needsModeration: true };
  }
  return {};
}

app.get('/api/titles/:id/comments', (req: AuthenticatedRequest, res) => {
  const comments = getCommentsForTitle(req.params.id, req.authUser?.id);
  res.json({ comments });
});

app.post(
  '/api/titles/:id/comments',
  requireAuth,
  rateLimitAuth(8, 60_000),
  (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const titleItem = db.titles.find(
      (t) => t.id === req.params.id && t.isPublished !== false,
    );
    if (!titleItem) {
      res.status(404).json({ error: 'Title not found.' });
      return;
    }

    const body = cleanString(req.body?.body, 600);
    const { recentCount, lastBody } = countRecentCommentsByUser(req.authUser!.id, 5 * 60_000);
    if (recentCount >= 4 && req.authUser!.role !== 'admin') {
      res.status(429).json({
        error: 'You are commenting too quickly. Please wait a few minutes before posting again.',
      });
      return;
    }

    const spamCheck = analyzeCommentSpam(body, lastBody);
    if (spamCheck.rejectReason) {
      res.status(400).json({ error: spamCheck.rejectReason });
      return;
    }

    const status: CommentStatus =
      spamCheck.needsModeration && req.authUser!.role !== 'admin' ? 'pending' : 'approved';

    const comment: TitleComment = {
      id: `cmt_${crypto.randomBytes(8).toString('hex')}`,
      titleId: titleItem.id,
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      body,
      status,
      createdAt: new Date().toISOString(),
    };

    insertComment(comment);
    res.status(201).json({
      comment,
      moderationNotice:
        status === 'pending'
          ? 'Your comment was held for moderator approval.'
          : undefined,
    });
  },
);

app.delete('/api/comments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const existing = getCommentById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Comment not found.' });
    return;
  }
  if (existing.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
    res.status(403).json({ error: 'You do not have permission to delete this comment.' });
    return;
  }
  deleteCommentById(existing.id);
  res.json({ ok: true });
});

// ---------------- RELEASE NOTIFICATIONS ----------------

app.get('/api/notifications', (req: AuthenticatedRequest, res) => {
  const notifications = getNotificationsForUser(req.authUser?.id, 25);
  res.json({ notifications });
});

app.post('/api/notifications/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string')
    : undefined;
  markNotificationsRead(req.authUser!.id, ids);
  res.json({ ok: true });
});

function streamMediaFileWithRange(
  req: Request,
  res: Response,
  resolvedPath: string,
  mimeType: string,
  downloadFilename?: string,
): void {
  const stat = fs.statSync(resolvedPath);
  const totalSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Content-Type', mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  if (downloadFilename) {
    const cleanName = downloadFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${cleanName}"`);
  }

  if (range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;
    if (start >= totalSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    res.setHeader('Content-Length', end - start + 1);
    fs.createReadStream(resolvedPath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', totalSize);
  fs.createReadStream(resolvedPath).pipe(res);
}

// VIP-gated Movie / Episode Download Endpoint
app.get('/api/titles/:id/download', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const item = db.titles.find(
    (t) => t.id === req.params.id && (t.isPublished !== false || req.authUser?.role === 'admin'),
  );
  if (!item) {
    res.status(404).json({ error: 'Title not found.' });
    return;
  }

  const episodeId = typeof req.query.episodeId === 'string' ? req.query.episodeId : '';
  const requestedQuality = typeof req.query.quality === 'string' ? req.query.quality : '';

  let targetEpisode = undefined;
  if (item.type === 'series' && episodeId) {
    for (const season of item.seasons ?? []) {
      const found = season.episodes.find((ep) => ep.id === episodeId);
      if (found) {
        targetEpisode = found;
        break;
      }
    }
    if (!targetEpisode) {
      res.status(404).json({ error: 'Episode not found.' });
      return;
    }
  }

  const titleTier = item.accessTier ?? 'public';
  const effectiveTier = targetEpisode ? (targetEpisode.accessTier ?? titleTier) : titleTier;
  if (effectiveTier === 'vip' && !userHasActiveVip(req.authUser ?? null)) {
    res.status(403).json({ error: 'VIP membership required to download this title.' });
    return;
  }

  const sources = targetEpisode ? targetEpisode.videoSources : item.videoSources;
  const explicitDownload = targetEpisode ? targetEpisode.downloadUrl : item.downloadUrl;
  const isRealUrl = (u?: string) =>
    Boolean(
      u &&
        (u.startsWith('/api/media/') || u.startsWith('https://') || u.startsWith('http://')),
    );

  let resolvedTarget = '';
  if (requestedQuality) {
    const qMatch = sources.find((s) => s.quality === requestedQuality && isRealUrl(s.url));
    if (qMatch) resolvedTarget = qMatch.url;
  }
  if (!resolvedTarget && isRealUrl(explicitDownload)) {
    resolvedTarget = explicitDownload!;
  }
  if (!resolvedTarget) {
    for (const quality of ['1080p HD', '720p', '480p Saver']) {
      const match = sources.find((s) => s.quality === quality && isRealUrl(s.url));
      if (match) {
        resolvedTarget = match.url;
        break;
      }
    }
  }
  if (!resolvedTarget) {
    const anyReal = sources.find((s) => isRealUrl(s.url));
    if (anyReal) resolvedTarget = anyReal.url;
  }

  if (!resolvedTarget) {
    res.status(404).json({
      error: 'No downloadable MP4 file or external download URL has been configured for this title.',
    });
    return;
  }

  if (resolvedTarget.startsWith('/api/media/')) {
    const mediaId = resolvedTarget.slice('/api/media/'.length).split('?')[0];
    if (!/^[a-zA-Z0-9_-]+$/.test(mediaId)) {
      res.status(400).json({ error: 'Invalid media ID.' });
      return;
    }
    const record = getMediaFileById(mediaId);
    if (!record) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    const resolvedPath = path.resolve(UPLOADS_DIR, record.fileName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Media file missing on server.' });
      return;
    }
    const ext = path.extname(record.fileName) || '.mp4';
    const baseName = targetEpisode
      ? `${item.title}-E${targetEpisode.episodeNumber}`
      : item.title;
    const downloadName = `${baseName.replace(/[^a-zA-Z0-9._-]+/g, '_')}${ext}`;
    streamMediaFileWithRange(req, res, resolvedPath, record.mimeType, downloadName);
    return;
  }

  res.redirect(302, resolvedTarget);
});

// Server-hosted Media Streaming (with VIP gate + HTTP Range support for MP4 seeking)
app.get('/api/media/:id', (req: AuthenticatedRequest, res) => {
  const id = req.params.id;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    res.status(400).json({ error: 'Invalid media ID.' });
    return;
  }

  const record = getMediaFileById(id);
  if (!record) {
    res.status(404).json({ error: 'Media file not found.' });
    return;
  }

  const mediaPath = `/api/media/${id}`;
  if (isMediaUrlRestrictedToVip(mediaPath) && !userHasActiveVip(req.authUser ?? null)) {
    res.status(403).json({ error: 'VIP membership required to stream this media.' });
    return;
  }

  const resolvedPath = path.resolve(UPLOADS_DIR, record.fileName);
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    res.status(404).json({ error: 'Media file missing on server.' });
    return;
  }

  const forceDownload = req.query.download === '1' || req.query.download === 'true';
  streamMediaFileWithRange(
    req,
    res,
    resolvedPath,
    record.mimeType,
    forceDownload ? record.originalName : undefined,
  );
});

// ---------------- VIP MEMBERSHIP REQUESTS ----------------

app.get('/api/vip/my-requests', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const requests = db.vipRequests.filter((r) => r.userId === req.authUser!.id);
  res.json({ requests });
});

app.post('/api/vip/request', requireAuth, (req: AuthenticatedRequest, res) => {
  const plan = req.body?.plan as VipPlanId;
  const paymentReference = cleanString(req.body?.paymentReference, 120);
  const notes = cleanString(req.body?.notes, 400);

  if (!['monthly', 'quarterly', 'annual'].includes(plan)) {
    res.status(400).json({ error: 'Invalid VIP plan selected.' });
    return;
  }
  if (paymentReference.length < 3) {
    res.status(400).json({ error: 'Please provide your payment or transaction reference.' });
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const requestRecord: VipRequest = {
    id: `vip_${crypto.randomBytes(6).toString('hex')}`,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    plan,
    paymentReference,
    notes,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  db.vipRequests.unshift(requestRecord);
  user.vipStatus = 'pending';
  user.vipPlan = plan;
  saveDb(db);

  res.status(201).json({ request: requestRecord, user: toSafeUser(user) });
});

// ---------------- PRIVATE ADMIN DASHBOARD API ----------------

// Poster, Backdrop, Thumbnail, Avatar & Subtitle uploads ONLY (videos stream directly to Bunny Stream via TUS)
const ALLOWED_IMAGE_AND_SUBTITLE_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'text/vtt': '.vtt',
};

app.post(
  '/api/admin/upload',
  requireAdmin,
  express.raw({
    type: Object.keys(ALLOWED_IMAGE_AND_SUBTITLE_TYPES),
    limit: '20mb',
  }),
  (req: AuthenticatedRequest, res) => {
    const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (contentType.startsWith('video/')) {
      res.status(400).json({
        error:
          'Video files must upload directly to Bunny Stream via the resumable TUS uploader (supports up to 4GB without passing through the app server).',
      });
      return;
    }

    const ext = ALLOWED_IMAGE_AND_SUBTITLE_TYPES[contentType];
    if (!ext) {
      res.status(400).json({
        error: 'Unsupported file type. Poster/backdrop uploads support JPG, PNG, WebP, or VTT subtitles (max 20MB).',
      });
      return;
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'Empty media file upload.' });
      return;
    }

    const rawName = cleanString(req.headers['x-file-name'], 120) || `upload${ext}`;
    const safeOriginal = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const id = `med_${crypto.randomBytes(10).toString('hex')}`;
    const fileName = `${id}${ext}`;

    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    const destPath = path.resolve(UPLOADS_DIR, fileName);
    if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }

    fs.writeFileSync(destPath, req.body);
    recordMediaFile({
      id,
      originalName: safeOriginal,
      mimeType: contentType,
      sizeBytes: req.body.length,
      fileName,
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({
      id,
      url: `/api/media/${id}`,
      name: safeOriginal,
      mimeType: contentType,
      size: req.body.length,
    });
  },
);

// ---------------- BUNNY STREAM DIRECT RESUMABLE TUS UPLOAD ROUTES ----------------

app.get('/api/admin/bunny/status', requireAdmin, (_req, res) => {
  res.json(getBunnyConfigStatus());
});

app.post('/api/admin/bunny/create-upload', requireAdmin, async (req, res) => {
  try {
    const status = getBunnyConfigStatus();
    if (!status.configured) {
      res.status(503).json({
        error: `Bunny Stream upload is not configured on the server yet. Missing secret(s): ${status.missing.join(', ')}. Add them in AI Studio Secrets.`,
        missing: status.missing,
      });
      return;
    }

    const fileName = cleanString(req.body?.fileName, 180) || 'movie.mp4';
    const rawTitle = cleanString(req.body?.title, 160);
    const derivedTitle =
      rawTitle ||
      fileName.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim() ||
      'KEGAFILMS Video';

    const fileSize = Number(req.body?.fileSize) || 0;
    if (fileSize <= 0) {
      res.status(400).json({ error: 'Valid video file size is required.' });
      return;
    }
    if (fileSize > BUNNY_MAX_FILE_SIZE_BYTES) {
      res.status(400).json({ error: 'Video exceeds the 4GB maximum supported upload size.' });
      return;
    }

    const titleId = cleanString(req.body?.titleId, 128) || undefined;
    const episodeId = cleanString(req.body?.episodeId, 128) || undefined;
    const existingVideoId = cleanString(req.body?.existingVideoId, 64);

    let videoId = '';
    let libraryId = status.libraryId!;
    let resumedExisting = false;

    if (existingVideoId && isValidBunnyGuid(existingVideoId)) {
      const check = await verifyBunnyVideoExists(existingVideoId);
      if (check.exists) {
        videoId = existingVideoId;
        resumedExisting = true;
      }
    }

    if (!videoId) {
      const created = await createBunnyVideoObject(derivedTitle);
      videoId = created.videoId;
      libraryId = created.libraryId;
    }

    const tusSession = createBunnyTusSignatureSession(videoId, resumedExisting);
    const now = new Date().toISOString();
    upsertBunnyUploadRecord({
      videoId,
      libraryId,
      title: derivedTitle,
      fileName,
      fileSize,
      titleId,
      episodeId,
      playerUrl: tusSession.playerUrl,
      status: 'created',
      createdAt: now,
      updatedAt: now,
    });

    res.status(201).json(tusSession);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to initialize Bunny Stream TUS upload.',
    });
  }
});

app.post('/api/admin/bunny/complete', requireAdmin, async (req, res) => {
  try {
    const videoId = cleanString(req.body?.videoId, 64);
    if (!isValidBunnyGuid(videoId)) {
      res.status(400).json({ error: 'Valid Bunny Video ID (GUID) is required.' });
      return;
    }

    const { libraryId: envLibraryId } = getBunnyEnvConfig();
    const rawLibraryId = cleanString(req.body?.libraryId, 20);
    const libraryId = isValidBunnyLibraryId(envLibraryId)
      ? envLibraryId
      : isValidBunnyLibraryId(rawLibraryId)
        ? rawLibraryId
        : '';

    if (!libraryId) {
      res.status(400).json({ error: 'Bunny Stream Library ID is not configured.' });
      return;
    }

    const playerUrl = buildBunnyPlayerUrl(libraryId, videoId);
    const titleId = cleanString(req.body?.titleId, 128);
    const episodeId = cleanString(req.body?.episodeId, 128);
    const seasonNumber = Number(req.body?.seasonNumber) || 1;
    const episodeNumber = Number(req.body?.episodeNumber) || 1;
    const durationSeconds = Number(req.body?.durationSeconds) || 0;
    const measuredMinutes =
      durationSeconds > 0 ? Math.max(1, Math.round(durationSeconds / 60)) : undefined;

    let resolvedMinutes = measuredMinutes;

    // Optional remote verification with Bunny API if configured
    if (envLibraryId && !resolvedMinutes) {
      const check = await verifyBunnyVideoExists(videoId);
      if (check.lengthSeconds) {
        resolvedMinutes = Math.max(1, Math.round(check.lengthSeconds / 60));
      }
    }

    markBunnyUploadComplete(videoId, titleId || undefined, episodeId || undefined);

    const db = getDb();
    let savedTitle: TitleItem | null = null;
    let savedEpisodeId: string | undefined = episodeId || undefined;

    if (titleId) {
      const idx = db.titles.findIndex((t) => t.id === titleId);
      if (idx >= 0) {
        const current = db.titles[idx];
        if (current.type === 'series') {
          const seasons = structuredClone(current.seasons ?? []);
          let matchedEp = false;
          for (const season of seasons) {
            for (const ep of season.episodes) {
              if (
                (episodeId && ep.id === episodeId) ||
                (!episodeId &&
                  season.seasonNumber === seasonNumber &&
                  ep.episodeNumber === episodeNumber)
              ) {
                ep.bunnyVideoId = videoId;
                ep.bunnyLibraryId = libraryId;
                ep.bunnyPlayerUrl = playerUrl;
                if (resolvedMinutes) ep.durationMinutes = resolvedMinutes;
                savedEpisodeId = ep.id;
                matchedEp = true;
                break;
              }
            }
            if (matchedEp) break;
          }

          if (!matchedEp && req.body?.episodePayload && typeof req.body.episodePayload === 'object') {
            const epPayload = req.body.episodePayload as Record<string, unknown>;
            const newEpId =
              episodeId ||
              `${current.id}-s${seasonNumber}e${episodeNumber}-${Date.now().toString().slice(-3)}`;
            const newEp = {
              id: newEpId,
              episodeNumber,
              title: cleanString(epPayload.title, 160) || `Episode ${episodeNumber}`,
              durationMinutes:
                resolvedMinutes ||
                Math.max(1, Math.min(600, Number(epPayload.durationMinutes) || 45)),
              synopsis: cleanString(epPayload.synopsis, 1000) || '',
              thumbnailUrl: sanitizeStreamUrl(epPayload.thumbnailUrl) || undefined,
              subtitleUrl: sanitizeStreamUrl(epPayload.subtitleUrl) || undefined,
              accessTier: (epPayload.accessTier === 'vip' ? 'vip' : 'public') as AccessTier,
              bunnyVideoId: videoId,
              bunnyLibraryId: libraryId,
              bunnyPlayerUrl: playerUrl,
              downloadUrl: sanitizeStreamUrl(epPayload.downloadUrl) || undefined,
              videoSources: [],
            };
            const existingSeason = seasons.find((s) => s.seasonNumber === seasonNumber);
            if (existingSeason) {
              existingSeason.episodes.push(newEp);
              existingSeason.episodes.sort((a, b) => a.episodeNumber - b.episodeNumber);
            } else {
              seasons.push({
                seasonNumber,
                title: `Season ${seasonNumber}`,
                episodes: [newEp],
              });
              seasons.sort((a, b) => a.seasonNumber - b.seasonNumber);
            }
            savedEpisodeId = newEpId;
          }

          current.seasons = seasons;
          db.titles[idx] = current;
          saveDb(db);
          savedTitle = current;
        } else {
          current.bunnyVideoId = videoId;
          current.bunnyLibraryId = libraryId;
          current.bunnyPlayerUrl = playerUrl;
          if (resolvedMinutes) {
            current.durationMinutes = resolvedMinutes;
          }
          db.titles[idx] = current;
          saveDb(db);
          savedTitle = current;
        }
      }
    }

    if (!savedTitle && req.body?.autoCreateTitlePayload && typeof req.body.autoCreateTitlePayload === 'object') {
      const payload = req.body.autoCreateTitlePayload as Record<string, unknown>;
      const fallbackTitle =
        cleanString(payload.title, 160) ||
        cleanString(req.body?.titleFallback, 160) ||
        `KEGAFILMS Upload ${new Date().toISOString().slice(0, 10)}`;

      const createdItem = validateTitlePayload({
        ...payload,
        title: fallbackTitle,
        bunnyVideoId: videoId,
        bunnyLibraryId: libraryId,
        bunnyPlayerUrl: playerUrl,
        durationMinutes: resolvedMinutes || payload.durationMinutes || 90,
      });

      const existingIdx = db.titles.findIndex((t) => t.id === createdItem.id);
      if (existingIdx >= 0) {
        db.titles[existingIdx] = createdItem;
      } else {
        db.titles.unshift(createdItem);
      }
      saveDb(db);
      emitTitlePublishNotifications(undefined, createdItem);
      savedTitle = createdItem;
      markBunnyUploadComplete(videoId, createdItem.id, savedEpisodeId);
    }

    res.json({
      ok: true,
      videoId,
      libraryId,
      playerUrl,
      savedEpisodeId,
      title: savedTitle,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to save Bunny video metadata.',
    });
  }
});

function validateTitlePayload(raw: Record<string, unknown>, existing?: TitleItem): TitleItem {
  const title = cleanString(raw.title, 160);
  if (!title) {
    throw new Error('Title name is required.');
  }

  const id =
    existing?.id ||
    cleanString(raw.id, 128) ||
    `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now().toString().slice(-4)}`;

  const rawSources = Array.isArray(raw.videoSources) ? raw.videoSources : [];
  const videoSources = rawSources
    .map((s) => {
      const src = s as { quality?: string; url?: string };
      const url = sanitizeStreamUrl(src.url);
      if (!url) return null;
      const quality =
        src.quality === '480p Saver' || src.quality === '720p' ? src.quality : '1080p HD';
      return { quality, url } as TitleItem['videoSources'][number];
    })
    .filter((v): v is TitleItem['videoSources'][number] => v !== null);

  const rawSeasons = Array.isArray(raw.seasons) ? (raw.seasons as Season[]) : existing?.seasons;
  const sanitizedSeasons = rawSeasons?.map((season) => ({
    seasonNumber: Number(season.seasonNumber) || 1,
    title: cleanString(season.title, 120) || `Season ${season.seasonNumber}`,
    episodes: Array.isArray(season.episodes)
      ? season.episodes.map((ep, idx) => {
          const sanitizedPlayer = sanitizeBunnyUrl(ep.bunnyPlayerUrl) || undefined;
          const parsedIds = extractBunnyIdsFromUrl(sanitizedPlayer);
          const epVideoId = isValidBunnyGuid(ep.bunnyVideoId)
            ? ep.bunnyVideoId.trim()
            : parsedIds.videoId;
          const epLibraryId = isValidBunnyLibraryId(ep.bunnyLibraryId)
            ? ep.bunnyLibraryId.trim()
            : parsedIds.libraryId;
          const finalPlayerUrl =
            sanitizedPlayer ||
            (epVideoId && epLibraryId ? buildBunnyPlayerUrl(epLibraryId, epVideoId) : undefined);

          return {
            id: cleanString(ep.id, 128) || `${id}-s${season.seasonNumber}e${idx + 1}`,
            episodeNumber: Number(ep.episodeNumber) || idx + 1,
            title: cleanString(ep.title, 160) || `Episode ${idx + 1}`,
            durationMinutes: Math.max(1, Math.min(600, Number(ep.durationMinutes) || 45)),
            synopsis: cleanString(ep.synopsis, 1000) || '',
            thumbnailUrl: sanitizeStreamUrl(ep.thumbnailUrl) || undefined,
            subtitleUrl: sanitizeStreamUrl(ep.subtitleUrl) || undefined,
            accessTier: (ep.accessTier === 'vip' ? 'vip' : 'public') as AccessTier,
            bunnyVideoId: epVideoId,
            bunnyLibraryId: epLibraryId,
            bunnyPlayerUrl: finalPlayerUrl,
            downloadUrl: sanitizeStreamUrl(ep.downloadUrl) || undefined,
            videoSources: Array.isArray(ep.videoSources)
              ? ep.videoSources
                  .map((s) => {
                    const url = sanitizeStreamUrl(s.url);
                    if (!url) return null;
                    const quality =
                      s.quality === '480p Saver' || s.quality === '720p' ? s.quality : '1080p HD';
                    return { quality, url } as TitleItem['videoSources'][number];
                  })
                  .filter((v): v is TitleItem['videoSources'][number] => v !== null)
              : [],
          };
        })
      : [],
  }));

  const genres = Array.isArray(raw.genres) && raw.genres.length > 0
    ? (raw.genres.slice(0, 6) as Genre[])
    : (['Drama'] as Genre[]);

  const sanitizedPlayerUrl = sanitizeBunnyUrl(raw.bunnyPlayerUrl) || undefined;
  const extracted = extractBunnyIdsFromUrl(sanitizedPlayerUrl);
  const bunnyVideoId = isValidBunnyGuid(raw.bunnyVideoId)
    ? (raw.bunnyVideoId as string).trim()
    : extracted.videoId;
  const bunnyLibraryId = isValidBunnyLibraryId(raw.bunnyLibraryId)
    ? (raw.bunnyLibraryId as string).trim()
    : extracted.libraryId;
  const finalBunnyPlayerUrl =
    sanitizedPlayerUrl ||
    (bunnyVideoId && bunnyLibraryId ? buildBunnyPlayerUrl(bunnyLibraryId, bunnyVideoId) : undefined);

  return {
    id,
    title,
    originalTitle: cleanString(raw.originalTitle, 160) || undefined,
    type: raw.type === 'series' ? 'series' : 'movie',
    year: Math.max(1950, Math.min(2040, Number(raw.year) || 2026)),
    country: cleanString(raw.country, 80) || 'Rwanda',
    durationMinutes: Math.max(1, Math.min(600, Number(raw.durationMinutes) || 90)),
    rating: Number(raw.rating) || 8.5,
    maturityRating: cleanString(raw.maturityRating, 12) || '16+',
    genres,
    audioType:
      raw.audioType === 'Original Audio' || raw.audioType === 'Subtitled'
        ? raw.audioType
        : 'Agasobanuye',
    narratorId: cleanString(raw.narratorId, 128) || null,
    synopsis: cleanString(raw.synopsis, 2000) || 'No description provided.',
    posterUrl: sanitizeStreamUrl(raw.posterUrl) || undefined,
    backdropUrl: sanitizeStreamUrl(raw.backdropUrl) || undefined,
    posterArtStyle: (raw.posterArtStyle as TitleItem['posterArtStyle']) || 'noir-crimson',
    bunnyVideoId,
    bunnyLibraryId,
    bunnyPlayerUrl: finalBunnyPlayerUrl,
    trailerUrl: sanitizeStreamUrl(raw.trailerUrl) || undefined,
    subtitleUrl: sanitizeStreamUrl(raw.subtitleUrl) || undefined,
    downloadUrl: sanitizeStreamUrl(raw.downloadUrl) || undefined,
    videoSources,
    seasons: sanitizedSeasons,
    accessTier: raw.accessTier === 'vip' ? 'vip' : 'public',
    isPublished: raw.isPublished !== false,
    views: existing?.views ?? Math.max(0, Number(raw.views) || 0),
    isSpotlight: Boolean(raw.isSpotlight),
    isTrending: Boolean(raw.isTrending),
    addedAt: existing?.addedAt ?? new Date().toISOString().slice(0, 10),
  };
}

function emitTitlePublishNotifications(previous: TitleItem | undefined, next: TitleItem): void {
  if (next.isPublished === false) return;

  if (!previous || previous.isPublished === false) {
    createNotification({
      titleId: next.id,
      kind: next.type === 'series' ? 'new_series' : 'new_movie',
      title: `New ${next.type === 'series' ? 'Series' : 'Movie'}: ${next.title}`,
      message: `${next.title} (${next.year}) is now streaming on KEGAFILMS.NET.`,
    });
    return;
  }

  if (next.type === 'series') {
    const prevEpisodeIds = new Set(
      (previous.seasons ?? []).flatMap((s) => s.episodes.map((e) => e.id)),
    );
    for (const season of next.seasons ?? []) {
      for (const ep of season.episodes) {
        if (!prevEpisodeIds.has(ep.id)) {
          createNotification({
            titleId: next.id,
            episodeId: ep.id,
            kind: 'new_episode',
            title: `New Episode: ${next.title} S${season.seasonNumber} E${ep.episodeNumber}`,
            message: `${ep.title} is now available to stream.`,
          });
        }
      }
    }
  }
}

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const db = getDb();
  const totalEpisodes = db.titles.reduce(
    (sum, t) => sum + (t.seasons?.reduce((s, sn) => s + sn.episodes.length, 0) ?? 0),
    0,
  );
  const weeklyMap = getWeeklyViewsMap(7);
  const weeklyViews = Object.values(weeklyMap).reduce((sum, v) => sum + v, 0);
  const comments = getAllCommentsAdmin();

  const analytics: AdminAnalytics = {
    totalTitles: db.titles.length,
    publishedTitles: db.titles.filter((t) => t.isPublished !== false).length,
    totalMovies: db.titles.filter((t) => t.type === 'movie').length,
    totalSeries: db.titles.filter((t) => t.type === 'series').length,
    totalEpisodes,
    vipTitlesCount: db.titles.filter((t) => t.accessTier === 'vip').length,
    totalViews: db.titles.reduce((sum, t) => sum + (t.views || 0), 0),
    weeklyViews,
    totalUsers: db.users.length,
    activeVipUsers: db.users.filter((u) => userHasActiveVip(u)).length,
    pendingVipRequests: db.vipRequests.filter((r) => r.status === 'pending').length,
    totalComments: comments.length,
    pendingComments: comments.filter((c) => c.status === 'pending').length,
    topViewedTitles: [...db.titles]
      .sort((a, b) => (b.views || 0) - (a.views || 0))
      .slice(0, 8)
      .map((t) => ({
        id: t.id,
        title: t.title,
        type: t.type,
        views: t.views || 0,
        accessTier: t.accessTier ?? 'public',
      })),
  };

  res.json({
    titles: db.titles,
    narrators: db.narrators,
    users: db.users.map(toSafeUser),
    vipRequests: db.vipRequests,
    comments,
    weeklyViews: weeklyMap,
    settings: db.settings,
    analytics,
    bunnyStatus: getBunnyConfigStatus(),
  });
});

app.post('/api/admin/titles', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const existing = db.titles.find((t) => t.id === cleanString(req.body?.id, 128));
    const item = validateTitlePayload(req.body ?? {}, existing);
    const idx = db.titles.findIndex((t) => t.id === item.id);
    if (idx >= 0) {
      db.titles[idx] = item;
    } else {
      db.titles.unshift(item);
    }
    saveDb(db);
    emitTitlePublishNotifications(existing, item);
    res.status(201).json({ title: item });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid title payload.' });
  }
});

app.put('/api/admin/titles/:id', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const idx = db.titles.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Title not found.' });
      return;
    }
    const previous = db.titles[idx];
    const updated = validateTitlePayload({ ...(req.body ?? {}), id: req.params.id }, previous);
    db.titles[idx] = updated;
    saveDb(db);
    emitTitlePublishNotifications(previous, updated);
    res.json({ title: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid title payload.' });
  }
});

app.delete('/api/admin/titles/:id', requireAdmin, (req, res) => {
  const db = getDb();
  db.titles = db.titles.filter((t) => t.id !== req.params.id);
  saveDb(db);
  deleteCommentsForTitle(req.params.id);
  res.json({ ok: true });
});

app.get('/api/admin/comments', requireAdmin, (_req, res) => {
  res.json({ comments: getAllCommentsAdmin() });
});

app.patch('/api/admin/comments/:id', requireAdmin, (req, res) => {
  const status = req.body?.status;
  if (!['approved', 'pending', 'hidden', 'rejected'].includes(status)) {
    res.status(400).json({ error: 'Invalid comment status.' });
    return;
  }
  const ok = updateCommentStatus(req.params.id, status as CommentStatus);
  if (!ok) {
    res.status(404).json({ error: 'Comment not found.' });
    return;
  }
  res.json({ ok: true });
});

app.delete('/api/admin/comments/:id', requireAdmin, (req, res) => {
  const ok = deleteCommentById(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Comment not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/admin/narrators', requireAdmin, (req, res) => {
  const name = cleanString(req.body?.name, 100);
  if (!name) {
    res.status(400).json({ error: 'Interpreter name is required.' });
    return;
  }
  const db = getDb();
  const id =
    cleanString(req.body?.id, 128) ||
    name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

  const narrator: Narrator = {
    id,
    name,
    handle: cleanString(req.body?.handle, 60) || `@${id.replace(/-/g, '')}`,
    tagline: cleanString(req.body?.tagline, 140) || 'Kinyarwanda Film Interpreter',
    bio: cleanString(req.body?.bio, 1200) || 'Interpreter on KEGAFILMS.NET.',
    specialtyGenres: Array.isArray(req.body?.specialtyGenres) && req.body.specialtyGenres.length > 0
      ? (req.body.specialtyGenres.slice(0, 5) as Genre[])
      : ['Action'],
    featuredQuote: cleanString(req.body?.featuredQuote, 240) || '',
    accentColor: '#DC2626',
    avatarPreset: req.body?.avatarPreset || 'noir-crimson',
    avatarUrl: sanitizeStreamUrl(req.body?.avatarUrl) || undefined,
    followersCount: Number(req.body?.followersCount) || 0,
  };

  const idx = db.narrators.findIndex((n) => n.id === id);
  if (idx >= 0) {
    db.narrators[idx] = narrator;
  } else {
    db.narrators.push(narrator);
  }
  saveDb(db);
  res.status(201).json({ narrator });
});

app.delete('/api/admin/narrators/:id', requireAdmin, (req, res) => {
  const db = getDb();
  db.narrators = db.narrators.filter((n) => n.id !== req.params.id);
  db.titles = db.titles.map((t) => (t.narratorId === req.params.id ? { ...t, narratorId: null } : t));
  saveDb(db);
  res.json({ ok: true });
});

app.patch('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (target.id === req.authUser!.id && (req.body?.status === 'suspended' || req.body?.role === 'user')) {
    res.status(400).json({ error: 'You cannot suspend or demote your own active admin account.' });
    return;
  }

  if (req.body?.status === 'active' || req.body?.status === 'suspended') {
    target.status = req.body.status;
    if (req.body.status === 'suspended') {
      deleteSessionsForUser(target.id);
    }
  }
  if (req.body?.role === 'user' || req.body?.role === 'admin') {
    target.role = req.body.role;
  }
  if (['none', 'pending', 'active', 'rejected'].includes(req.body?.vipStatus)) {
    target.vipStatus = req.body.vipStatus;
    if (req.body.vipStatus === 'active' && !target.vipExpiresAt) {
      target.vipExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    }
  }

  saveDb(db);
  res.json({ user: toSafeUser(target) });
});

app.post('/api/admin/vip-requests/:id/review', requireAdmin, (req: AuthenticatedRequest, res) => {
  const action = req.body?.action;
  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ error: 'Action must be approve or reject.' });
    return;
  }

  const db = getDb();
  const vipReq = db.vipRequests.find((r) => r.id === req.params.id);
  if (!vipReq) {
    res.status(404).json({ error: 'VIP request not found.' });
    return;
  }

  vipReq.status = action === 'approve' ? 'approved' : 'rejected';
  vipReq.reviewedAt = new Date().toISOString();
  vipReq.reviewedBy = req.authUser!.email;

  const user = db.users.find((u) => u.id === vipReq.userId);
  if (user) {
    if (action === 'approve') {
      const days = vipReq.plan === 'annual' ? 365 : vipReq.plan === 'quarterly' ? 90 : 30;
      user.vipStatus = 'active';
      user.vipPlan = vipReq.plan;
      user.vipExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    } else {
      user.vipStatus = 'rejected';
    }
  }

  saveDb(db);
  res.json({ request: vipReq, user: user ? toSafeUser(user) : null });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const db = getDb();
  const body = req.body ?? {};
  db.settings = {
    siteName: cleanString(body.siteName, 80) || db.settings.siteName,
    tagline: cleanString(body.tagline, 160) || db.settings.tagline,
    adsEnabled: Boolean(body.adsEnabled),
    adsenseClientId: cleanString(body.adsenseClientId, 64),
    bannerSlotId: cleanString(body.bannerSlotId, 64),
    inlineSlotId: cleanString(body.inlineSlotId, 64),
    adsTxtContent: cleanString(body.adsTxtContent, 4000) || db.settings.adsTxtContent,
    whatsappUrl: sanitizeStreamUrl(body.whatsappUrl) || db.settings.whatsappUrl,
    instagramUrl: sanitizeStreamUrl(body.instagramUrl) || db.settings.instagramUrl,
    vipNoticeText: cleanString(body.vipNoticeText, 400) || db.settings.vipNoticeText,
  };
  saveDb(db);
  res.json({ settings: db.settings });
});

app.post('/api/admin/import', requireAdmin, (req, res) => {
  const payload = req.body as CatalogDatabase;
  if (!payload || !Array.isArray(payload.titles) || !Array.isArray(payload.narrators)) {
    res.status(400).json({ error: 'Invalid schema: titles[] and narrators[] are required.' });
    return;
  }
  const db = getDb();
  db.titles = payload.titles.map((t) => validateTitlePayload(t as unknown as Record<string, unknown>));
  db.narrators = payload.narrators;
  saveDb(db);
  res.json({ ok: true, counts: { titles: db.titles.length, narrators: db.narrators.length } });
});

app.post('/api/admin/reset', requireAdmin, (_req, res) => {
  const db = getDb();
  db.titles = structuredClone(SEED_DATABASE.titles);
  db.narrators = structuredClone(SEED_DATABASE.narrators);
  saveDb(db);
  res.json({ ok: true });
});

// ---------------- VITE DEV / STATIC SERVING ----------------

async function startServer() {
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event !== 'dev' &&
      fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html')));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.info(`KEGAFILMS server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
