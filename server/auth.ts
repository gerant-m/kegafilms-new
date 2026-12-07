import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import {
  createSessionRecord,
  deleteSessionById,
  deleteSessionsForUser,
  findValidSessionByTokenHash,
  getUserById,
  hasAnyAdminInDb,
  type StoredUser,
} from './db.ts';

const SESSION_COOKIE_NAME = 'kegafilms_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, storedSalt, 64);
    const expected = Buffer.from(storedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyConstantTimeSecret(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function issueSessionToken(userId: string): string {
  const sid = `sid_${crypto.randomBytes(12).toString('hex')}`;
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  createSessionRecord(sid, userId, tokenHash, expiresAt);
  return rawToken;
}

export function revokeSessionByToken(token: string): void {
  const session = findValidSessionByTokenHash(hashSessionToken(token));
  if (session) {
    deleteSessionById(session.sid);
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const value = part.slice(eqIndex + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(value);
      } catch {
        result[key] = value;
      }
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  return typeof proto === 'string' && proto.split(',')[0].trim() === 'https';
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export interface AuthenticatedRequest extends Request {
  authUser?: StoredUser | null;
  authToken?: string;
  authSessionId?: string;
  authViaCookie?: boolean;
}

export function attachAuthUser(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  let token = '';
  let viaCookie = false;

  if (header && header.startsWith('Bearer ')) {
    token = header.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      viaCookie = true;
    }
  }

  if (!token) {
    req.authUser = null;
    next();
    return;
  }

  const session = findValidSessionByTokenHash(hashSessionToken(token));
  if (!session) {
    req.authUser = null;
    next();
    return;
  }

  const user = getUserById(session.userId);
  if (!user || user.status === 'suspended') {
    deleteSessionsForUser(session.userId);
    req.authUser = null;
    next();
    return;
  }

  req.authUser = user;
  req.authToken = token;
  req.authSessionId = session.sid;
  req.authViaCookie = viaCookie;
  next();
}

function hasValidCookieCsrf(req: AuthenticatedRequest): boolean {
  if (!req.authViaCookie) return true;
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }

  const customHeader = req.headers['x-requested-with'];
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host.split(',')[0].trim()) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return customHeader === 'KEGAFILMS' || Boolean(origin && host);
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!hasValidCookieCsrf(req)) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }
  if (!hasValidCookieCsrf(req)) {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access denied.' });
    return;
  }
  next();
}

export function isAdminSetupRequired(): boolean {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    return false;
  }
  return !hasAnyAdminInDb();
}

interface FirebaseAppletConfig {
  apiKey?: string;
  projectId?: string;
  oAuthClientId?: string;
}

function loadFirebaseClientConfig(): FirebaseAppletConfig | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
    return parsed?.apiKey ? parsed : null;
  } catch {
    return null;
  }
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(loadFirebaseClientConfig()?.apiKey);
}

export async function verifyGoogleCredentials(params: {
  idToken?: string;
  accessToken?: string;
}): Promise<{ email: string; name: string }> {
  const config = loadFirebaseClientConfig();
  if (!config?.apiKey) {
    throw new Error('Google Sign-In is not configured on this server.');
  }

  const idToken = params.idToken?.trim() ?? '';
  const accessToken = params.accessToken?.trim() ?? '';

  if (idToken) {
    if (idToken.length > 8192) {
      throw new Error('Invalid Google ID token.');
    }
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(config.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!lookupRes.ok) {
      throw new Error('Google sign-in token verification failed.');
    }
    const lookupJson = (await lookupRes.json()) as {
      users?: Array<{
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        disabled?: boolean;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const account = lookupJson.users?.[0];
    const hasGoogleProvider = account?.providerUserInfo?.some(
      (p) => p.providerId === 'google.com',
    );
    if (!account || account.disabled || !account.email || !account.emailVerified || !hasGoogleProvider) {
      throw new Error('Google account email could not be verified.');
    }
    return {
      email: account.email.toLowerCase(),
      name: account.displayName?.trim() || account.email.split('@')[0] || 'KEGAFILMS Viewer',
    };
  }

  if (accessToken) {
    if (accessToken.length > 4096) {
      throw new Error('Invalid Google access token.');
    }
    const tokenInfoRes = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!tokenInfoRes.ok) {
      throw new Error('Google access token verification failed.');
    }
    const tokenInfo = (await tokenInfoRes.json()) as {
      aud?: string;
      azp?: string;
      email?: string;
      email_verified?: boolean | string;
    };
    const clientMatch =
      !config.oAuthClientId ||
      tokenInfo.aud === config.oAuthClientId ||
      tokenInfo.azp === config.oAuthClientId;
    const isVerified = tokenInfo.email_verified === true || tokenInfo.email_verified === 'true';
    if (!clientMatch || !tokenInfo.email || !isVerified) {
      throw new Error('Google account token is invalid or unverified.');
    }

    let displayName = tokenInfo.email.split('@')[0] || 'KEGAFILMS Viewer';
    try {
      const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000),
      });
      if (profileRes.ok) {
        const profile = (await profileRes.json()) as { name?: string };
        if (profile.name?.trim()) {
          displayName = profile.name.trim();
        }
      }
    } catch {
      // Fall back to email prefix if userinfo fetch fails
    }

    return {
      email: tokenInfo.email.toLowerCase(),
      name: displayName,
    };
  }

  throw new Error('Google sign-in credential is required.');
}
