import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SETTINGS, SEED_DATABASE } from '../src/data/seedCatalog.ts';
import type {
  AccessTier,
  AppNotification,
  CommentStatus,
  Narrator,
  NotificationKind,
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
} from '../src/types/cinema.ts';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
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

export interface PasswordResetEntry {
  codeHash: string;
  codeSalt: string;
  attempts: number;
  expiresAt: number;
}

export interface StoredMediaRecord {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
  createdAt: string;
}

export interface ServerDatabase {
  schemaVersion: string;
  adminClaimed: boolean;
  titles: TitleItem[];
  narrators: Narrator[];
  users: StoredUser[];
  vipRequests: VipRequest[];
  settings: WebsiteSettings;
  passwordResets: Record<string, PasswordResetEntry>;
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const SQLITE_PATH = path.resolve(DATA_DIR, 'kegafilms.sqlite');
const LEGACY_JSON_PATH = path.resolve(DATA_DIR, 'kegafilms-db.json');

let sqliteInstance: DatabaseSync | null = null;

function upgradePlaceholderSettings(raw?: Partial<WebsiteSettings>): WebsiteSettings {
  const merged = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  if (!merged.adsenseClientId || merged.adsenseClientId.includes('0000000000000000')) {
    merged.adsenseClientId = DEFAULT_SETTINGS.adsenseClientId;
  }
  if (!merged.adsTxtContent || merged.adsTxtContent.includes('0000000000000000')) {
    merged.adsTxtContent = DEFAULT_SETTINGS.adsTxtContent;
  }
  return merged;
}

function runSchemaInit(sqlite: DatabaseSync): void {
  sqlite.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS titles (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      access_tier TEXT NOT NULL,
      is_published INTEGER NOT NULL,
      views INTEGER NOT NULL,
      added_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS narrators (
      id TEXT PRIMARY KEY,
      sort_order INTEGER NOT NULL,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      vip_status TEXT NOT NULL,
      vip_plan TEXT,
      vip_expires_at TEXT,
      created_at TEXT NOT NULL,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vip_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS password_resets (
      email TEXT PRIMARY KEY,
      code_hash TEXT NOT NULL,
      code_salt TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_files (
      id TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS title_views (
      id TEXT PRIMARY KEY,
      title_id TEXT NOT NULL,
      viewed_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_title_views_viewed_at ON title_views(viewed_at);
    CREATE INDEX IF NOT EXISTS idx_title_views_title_id ON title_views(title_id);

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      title_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_comments_title_id ON comments(title_id);
    CREATE INDEX IF NOT EXISTS idx_comments_status ON comments(status);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      title_id TEXT NOT NULL,
      episode_id TEXT,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at DESC);

    CREATE TABLE IF NOT EXISTS notification_reads (
      user_id TEXT NOT NULL,
      notification_id TEXT NOT NULL,
      read_at TEXT NOT NULL,
      PRIMARY KEY (user_id, notification_id)
    );

    CREATE TABLE IF NOT EXISTS bunny_uploads (
      video_id TEXT PRIMARY KEY,
      library_id TEXT NOT NULL,
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      title_id TEXT,
      episode_id TEXT,
      player_url TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function writeSnapshotToSqlite(sqlite: DatabaseSync, snapshot: ServerDatabase): void {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const upsertMeta = sqlite.prepare(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    );
    upsertMeta.run('schema_version', snapshot.schemaVersion);
    upsertMeta.run('admin_claimed', snapshot.adminClaimed ? '1' : '0');

    sqlite.exec('DELETE FROM titles');
    const insertTitle = sqlite.prepare(
      'INSERT INTO titles (id, type, access_tier, is_published, views, added_at, sort_order, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    snapshot.titles.forEach((t, index) => {
      insertTitle.run(
        t.id,
        t.type,
        t.accessTier ?? 'public',
        t.isPublished === false ? 0 : 1,
        Number(t.views) || 0,
        t.addedAt || '',
        index,
        JSON.stringify(t),
      );
    });

    sqlite.exec('DELETE FROM narrators');
    const insertNarrator = sqlite.prepare(
      'INSERT INTO narrators (id, sort_order, data) VALUES (?, ?, ?)',
    );
    snapshot.narrators.forEach((n, index) => {
      insertNarrator.run(n.id, index, JSON.stringify(n));
    });

    sqlite.exec('DELETE FROM users');
    const insertUser = sqlite.prepare(
      'INSERT INTO users (id, email, role, status, vip_status, vip_plan, vip_expires_at, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    snapshot.users.forEach((u) => {
      insertUser.run(
        u.id,
        u.email.toLowerCase(),
        u.role,
        u.status,
        u.vipStatus,
        u.vipPlan,
        u.vipExpiresAt,
        u.createdAt,
        JSON.stringify(u),
      );
    });

    sqlite.exec('DELETE FROM vip_requests');
    const insertVip = sqlite.prepare(
      'INSERT INTO vip_requests (id, user_id, status, created_at, data) VALUES (?, ?, ?, ?, ?)',
    );
    snapshot.vipRequests.forEach((r) => {
      insertVip.run(r.id, r.userId, r.status, r.createdAt, JSON.stringify(r));
    });

    sqlite
      .prepare(
        'INSERT INTO settings (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
      )
      .run(JSON.stringify(snapshot.settings));

    sqlite.exec('COMMIT');
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

export function getSqlite(): DatabaseSync {
  if (sqliteInstance) return sqliteInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }

  const sqlite = new DatabaseSync(SQLITE_PATH);
  runSchemaInit(sqlite);

  const initialized = sqlite
    .prepare("SELECT value FROM meta WHERE key = 'schema_version'")
    .get() as { value: string } | undefined;

  if (!initialized) {
    let seedSource: ServerDatabase = {
      schemaVersion: '2.1.0',
      adminClaimed: false,
      titles: structuredClone(SEED_DATABASE.titles),
      narrators: structuredClone(SEED_DATABASE.narrators),
      users: [],
      vipRequests: [],
      settings: structuredClone(DEFAULT_SETTINGS),
      passwordResets: {},
    };

    if (fs.existsSync(LEGACY_JSON_PATH)) {
      try {
        const raw = fs.readFileSync(LEGACY_JSON_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<ServerDatabase>;
        seedSource = {
          schemaVersion: '2.1.0',
          adminClaimed: Boolean(parsed.adminClaimed),
          titles: Array.isArray(parsed.titles) ? parsed.titles : structuredClone(SEED_DATABASE.titles),
          narrators: Array.isArray(parsed.narrators)
            ? parsed.narrators
            : structuredClone(SEED_DATABASE.narrators),
          users: Array.isArray(parsed.users) ? parsed.users : [],
          vipRequests: Array.isArray(parsed.vipRequests) ? parsed.vipRequests : [],
          settings: upgradePlaceholderSettings(parsed.settings),
          passwordResets: {},
        };
      } catch {
        // Fall back to default seed if legacy JSON was unreadable
      }
    }

    writeSnapshotToSqlite(sqlite, seedSource);
  }

  sqliteInstance = sqlite;
  return sqliteInstance;
}

export function getDb(): ServerDatabase {
  const sqlite = getSqlite();

  const schemaRow = sqlite
    .prepare("SELECT value FROM meta WHERE key = 'schema_version'")
    .get() as { value: string } | undefined;
  const claimedRow = sqlite
    .prepare("SELECT value FROM meta WHERE key = 'admin_claimed'")
    .get() as { value: string } | undefined;

  const titleRows = sqlite
    .prepare('SELECT data FROM titles ORDER BY sort_order ASC')
    .all() as { data: string }[];
  const narratorRows = sqlite
    .prepare('SELECT data FROM narrators ORDER BY sort_order ASC')
    .all() as { data: string }[];
  const userRows = sqlite
    .prepare('SELECT data FROM users ORDER BY created_at DESC')
    .all() as { data: string }[];
  const vipRows = sqlite
    .prepare('SELECT data FROM vip_requests ORDER BY created_at DESC')
    .all() as { data: string }[];
  const settingsRow = sqlite
    .prepare('SELECT data FROM settings WHERE id = 1')
    .get() as { data: string } | undefined;

  return {
    schemaVersion: schemaRow?.value ?? '2.1.0',
    adminClaimed: claimedRow?.value === '1',
    titles: titleRows.map((r) => JSON.parse(r.data) as TitleItem),
    narrators: narratorRows.map((r) => JSON.parse(r.data) as Narrator),
    users: userRows.map((r) => JSON.parse(r.data) as StoredUser),
    vipRequests: vipRows.map((r) => JSON.parse(r.data) as VipRequest),
    settings: upgradePlaceholderSettings(
      settingsRow ? (JSON.parse(settingsRow.data) as Partial<WebsiteSettings>) : undefined,
    ),
    passwordResets: {},
  };
}

export function saveDb(nextDb: ServerDatabase): void {
  const sqlite = getSqlite();
  writeSnapshotToSqlite(sqlite, nextDb);
}

export function getUserById(userId: string): StoredUser | null {
  const sqlite = getSqlite();
  const row = sqlite
    .prepare('SELECT data FROM users WHERE id = ?')
    .get(userId) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as StoredUser) : null;
}

export function getUserByEmail(email: string): StoredUser | null {
  const sqlite = getSqlite();
  const row = sqlite
    .prepare('SELECT data FROM users WHERE email = ?')
    .get(email.toLowerCase()) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as StoredUser) : null;
}

export function hasAnyAdminInDb(): boolean {
  const sqlite = getSqlite();
  const claimedRow = sqlite
    .prepare("SELECT value FROM meta WHERE key = 'admin_claimed'")
    .get() as { value: string } | undefined;
  if (claimedRow?.value === '1') return true;
  const adminRow = sqlite
    .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    .get() as { id: string } | undefined;
  return Boolean(adminRow);
}

export function claimFirstAdminAtomic(
  buildUser: (existing: StoredUser | null) => StoredUser,
  email: string,
): StoredUser | null {
  const sqlite = getSqlite();
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const claimedRow = sqlite
      .prepare("SELECT value FROM meta WHERE key = 'admin_claimed'")
      .get() as { value: string } | undefined;
    const adminRow = sqlite
      .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
      .get() as { id: string } | undefined;

    if (claimedRow?.value === '1' || adminRow) {
      sqlite.exec('ROLLBACK');
      return null;
    }

    const existingRow = sqlite
      .prepare('SELECT data FROM users WHERE email = ?')
      .get(email.toLowerCase()) as { data: string } | undefined;
    const existingUser = existingRow ? (JSON.parse(existingRow.data) as StoredUser) : null;

    const adminUser = buildUser(existingUser);

    sqlite
      .prepare(
        `INSERT INTO users (id, email, role, status, vip_status, vip_plan, vip_expires_at, created_at, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           email = excluded.email,
           role = excluded.role,
           status = excluded.status,
           vip_status = excluded.vip_status,
           vip_plan = excluded.vip_plan,
           vip_expires_at = excluded.vip_expires_at,
           data = excluded.data`,
      )
      .run(
        adminUser.id,
        adminUser.email.toLowerCase(),
        adminUser.role,
        adminUser.status,
        adminUser.vipStatus,
        adminUser.vipPlan,
        adminUser.vipExpiresAt,
        adminUser.createdAt,
        JSON.stringify(adminUser),
      );

    sqlite
      .prepare(
        "INSERT INTO meta (key, value) VALUES ('admin_claimed', '1') ON CONFLICT(key) DO UPDATE SET value = '1'",
      )
      .run();

    sqlite.exec('COMMIT');
    return adminUser;
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

export function incrementTitleViewsAtomic(titleId: string): number | null {
  const sqlite = getSqlite();
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const row = sqlite
      .prepare('SELECT data FROM titles WHERE id = ?')
      .get(titleId) as { data: string } | undefined;
    if (!row) {
      sqlite.exec('ROLLBACK');
      return null;
    }
    const item = JSON.parse(row.data) as TitleItem;
    item.views = (Number(item.views) || 0) + 1;
    sqlite
      .prepare('UPDATE titles SET views = ?, data = ? WHERE id = ?')
      .run(item.views, JSON.stringify(item), titleId);
    sqlite
      .prepare('INSERT INTO title_views (id, title_id, viewed_at) VALUES (?, ?, ?)')
      .run(`vw_${crypto.randomBytes(8).toString('hex')}`, titleId, Date.now());
    sqlite.exec('COMMIT');
    return item.views;
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

export function getWeeklyViewsMap(days = 7): Record<string, number> {
  const sqlite = getSqlite();
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const rows = sqlite
    .prepare('SELECT title_id, COUNT(*) AS cnt FROM title_views WHERE viewed_at >= ? GROUP BY title_id')
    .all(cutoff) as { title_id: string; cnt: number }[];
  const map: Record<string, number> = {};
  for (const row of rows) {
    map[row.title_id] = Number(row.cnt) || 0;
  }
  return map;
}

// Comments Persistence & Moderation
export function getCommentsForTitle(titleId: string, viewerUserId?: string): TitleComment[] {
  const sqlite = getSqlite();
  const rows = sqlite
    .prepare(
      `SELECT id, title_id, user_id, user_name, body, status, created_at
       FROM comments
       WHERE title_id = ? AND (status = 'approved' OR (status = 'pending' AND user_id = ?))
       ORDER BY created_at DESC
       LIMIT 100`,
    )
    .all(titleId, viewerUserId ?? '') as {
    id: string;
    title_id: string;
    user_id: string;
    user_name: string;
    body: string;
    status: CommentStatus;
    created_at: string;
  }[];

  return rows.map((r) => ({
    id: r.id,
    titleId: r.title_id,
    userId: r.user_id,
    userName: r.user_name,
    body: r.body,
    status: r.status,
    createdAt: r.created_at,
  }));
}

export function getAllCommentsAdmin(): TitleComment[] {
  const sqlite = getSqlite();
  const db = getDb();
  const titleNameMap = new Map(db.titles.map((t) => [t.id, t.title]));
  const rows = sqlite
    .prepare(
      `SELECT id, title_id, user_id, user_name, body, status, created_at
       FROM comments
       ORDER BY created_at DESC
       LIMIT 250`,
    )
    .all() as {
    id: string;
    title_id: string;
    user_id: string;
    user_name: string;
    body: string;
    status: CommentStatus;
    created_at: string;
  }[];

  return rows.map((r) => ({
    id: r.id,
    titleId: r.title_id,
    titleName: titleNameMap.get(r.title_id) ?? r.title_id,
    userId: r.user_id,
    userName: r.user_name,
    body: r.body,
    status: r.status,
    createdAt: r.created_at,
  }));
}

export function getCommentById(id: string): TitleComment | null {
  const sqlite = getSqlite();
  const row = sqlite
    .prepare('SELECT id, title_id, user_id, user_name, body, status, created_at FROM comments WHERE id = ?')
    .get(id) as
    | {
        id: string;
        title_id: string;
        user_id: string;
        user_name: string;
        body: string;
        status: CommentStatus;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    titleId: row.title_id,
    userId: row.user_id,
    userName: row.user_name,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function countRecentCommentsByUser(userId: string, windowMs: number): {
  recentCount: number;
  lastBody: string | null;
} {
  const sqlite = getSqlite();
  const cutoffIso = new Date(Date.now() - windowMs).toISOString();
  const rows = sqlite
    .prepare('SELECT body FROM comments WHERE user_id = ? AND created_at >= ? ORDER BY created_at DESC')
    .all(userId, cutoffIso) as { body: string }[];
  return {
    recentCount: rows.length,
    lastBody: rows[0]?.body ?? null,
  };
}

export function insertComment(comment: TitleComment): void {
  const sqlite = getSqlite();
  sqlite
    .prepare(
      'INSERT INTO comments (id, title_id, user_id, user_name, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      comment.id,
      comment.titleId,
      comment.userId,
      comment.userName,
      comment.body,
      comment.status,
      comment.createdAt,
    );
}

export function updateCommentStatus(id: string, status: CommentStatus): boolean {
  const sqlite = getSqlite();
  const res = sqlite.prepare('UPDATE comments SET status = ? WHERE id = ?').run(status, id);
  return res.changes > 0;
}

export function deleteCommentById(id: string): boolean {
  const sqlite = getSqlite();
  const res = sqlite.prepare('DELETE FROM comments WHERE id = ?').run(id);
  return res.changes > 0;
}

export function deleteCommentsForTitle(titleId: string): void {
  const sqlite = getSqlite();
  sqlite.prepare('DELETE FROM comments WHERE title_id = ?').run(titleId);
}

// Notifications Store
export function createNotification(input: {
  titleId: string;
  episodeId?: string;
  kind: NotificationKind;
  title: string;
  message: string;
}): AppNotification {
  const sqlite = getSqlite();
  const notif: AppNotification = {
    id: `ntf_${crypto.randomBytes(8).toString('hex')}`,
    titleId: input.titleId,
    episodeId: input.episodeId,
    kind: input.kind,
    title: input.title,
    message: input.message,
    createdAt: new Date().toISOString(),
  };
  sqlite
    .prepare(
      'INSERT INTO notifications (id, title_id, episode_id, kind, title, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      notif.id,
      notif.titleId,
      notif.episodeId ?? null,
      notif.kind,
      notif.title,
      notif.message,
      notif.createdAt,
    );
  return notif;
}

export function getNotificationsForUser(userId?: string, limit = 25): AppNotification[] {
  const sqlite = getSqlite();
  const rows = sqlite
    .prepare(
      'SELECT id, title_id, episode_id, kind, title, message, created_at FROM notifications ORDER BY created_at DESC LIMIT ?',
    )
    .all(limit) as {
    id: string;
    title_id: string;
    episode_id: string | null;
    kind: NotificationKind;
    title: string;
    message: string;
    created_at: string;
  }[];

  let readIds = new Set<string>();
  if (userId) {
    const readRows = sqlite
      .prepare('SELECT notification_id FROM notification_reads WHERE user_id = ?')
      .all(userId) as { notification_id: string }[];
    readIds = new Set(readRows.map((r) => r.notification_id));
  }

  return rows.map((r) => ({
    id: r.id,
    titleId: r.title_id,
    episodeId: r.episode_id ?? undefined,
    kind: r.kind,
    title: r.title,
    message: r.message,
    createdAt: r.created_at,
    read: userId ? readIds.has(r.id) : false,
  }));
}

export function markNotificationsRead(userId: string, notificationIds?: string[]): void {
  const sqlite = getSqlite();
  const now = new Date().toISOString();
  const idsToMark =
    Array.isArray(notificationIds) && notificationIds.length > 0
      ? notificationIds
      : (
          sqlite
            .prepare('SELECT id FROM notifications ORDER BY created_at DESC LIMIT 50')
            .all() as { id: string }[]
        ).map((r) => r.id);

  const stmt = sqlite.prepare(
    'INSERT INTO notification_reads (user_id, notification_id, read_at) VALUES (?, ?, ?) ON CONFLICT(user_id, notification_id) DO NOTHING',
  );
  for (const id of idsToMark) {
    stmt.run(userId, id, now);
  }
}

// Persistent Session Store (SQLite)
export function createSessionRecord(
  sid: string,
  userId: string,
  tokenHash: string,
  expiresAt: number,
): void {
  const sqlite = getSqlite();
  sqlite.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  sqlite
    .prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(sid, userId, tokenHash, expiresAt, new Date().toISOString());
}

export function findValidSessionByTokenHash(
  tokenHash: string,
): { sid: string; userId: string; expiresAt: number } | null {
  const sqlite = getSqlite();
  const row = sqlite
    .prepare('SELECT id, user_id, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { id: string; user_id: string; expires_at: number } | undefined;

  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    sqlite.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
    return null;
  }
  return { sid: row.id, userId: row.user_id, expiresAt: row.expires_at };
}

export function deleteSessionById(sid: string): void {
  const sqlite = getSqlite();
  sqlite.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
}

export function deleteSessionsForUser(userId: string): void {
  const sqlite = getSqlite();
  sqlite.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

// Password Reset Persistence with Attempt Limiting
export function savePasswordResetCode(
  email: string,
  codeHash: string,
  codeSalt: string,
  expiresAt: number,
): void {
  const sqlite = getSqlite();
  sqlite
    .prepare(
      `INSERT INTO password_resets (email, code_hash, code_salt, attempts, expires_at)
       VALUES (?, ?, ?, 0, ?)
       ON CONFLICT(email) DO UPDATE SET
         code_hash = excluded.code_hash,
         code_salt = excluded.code_salt,
         attempts = 0,
         expires_at = excluded.expires_at`,
    )
    .run(email.toLowerCase(), codeHash, codeSalt, expiresAt);
}

export function getPasswordResetCode(email: string): PasswordResetEntry | null {
  const sqlite = getSqlite();
  const row = sqlite
    .prepare('SELECT code_hash, code_salt, attempts, expires_at FROM password_resets WHERE email = ?')
    .get(email.toLowerCase()) as
    | { code_hash: string; code_salt: string; attempts: number; expires_at: number }
    | undefined;
  if (!row) return null;
  return {
    codeHash: row.code_hash,
    codeSalt: row.code_salt,
    attempts: row.attempts,
    expiresAt: row.expires_at,
  };
}

export function recordFailedPasswordResetAttempt(email: string): number {
  const sqlite = getSqlite();
  const normalized = email.toLowerCase();
  sqlite
    .prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE email = ?')
    .run(normalized);
  const row = sqlite
    .prepare('SELECT attempts FROM password_resets WHERE email = ?')
    .get(normalized) as { attempts: number } | undefined;
  const attempts = row?.attempts ?? 0;
  if (attempts >= 5) {
    sqlite.prepare('DELETE FROM password_resets WHERE email = ?').run(normalized);
  }
  return attempts;
}

export function deletePasswordResetCode(email: string): void {
  const sqlite = getSqlite();
  sqlite.prepare('DELETE FROM password_resets WHERE email = ?').run(email.toLowerCase());
}

// Persistent Media Uploads
export function recordMediaFile(meta: StoredMediaRecord): void {
  const sqlite = getSqlite();
  sqlite
    .prepare(
      'INSERT INTO media_files (id, original_name, mime_type, size_bytes, file_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(
      meta.id,
      meta.originalName,
      meta.mimeType,
      meta.sizeBytes,
      meta.fileName,
      meta.createdAt,
    );
}

export function getMediaFileById(id: string): StoredMediaRecord | null {
  const sqlite = getSqlite();
  const row = sqlite
    .prepare('SELECT id, original_name, mime_type, size_bytes, file_name, created_at FROM media_files WHERE id = ?')
    .get(id) as
    | {
        id: string;
        original_name: string;
        mime_type: string;
        size_bytes: number;
        file_name: string;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    fileName: row.file_name,
    createdAt: row.created_at,
  };
}

export interface BunnyUploadRecord {
  videoId: string;
  libraryId: string;
  title: string;
  fileName: string;
  fileSize: number;
  titleId?: string;
  episodeId?: string;
  playerUrl: string;
  status: 'created' | 'uploaded';
  createdAt: string;
  updatedAt: string;
}

export function upsertBunnyUploadRecord(record: BunnyUploadRecord): void {
  const sqlite = getSqlite();
  sqlite
    .prepare(
      `INSERT INTO bunny_uploads (video_id, library_id, title, file_name, file_size, title_id, episode_id, player_url, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(video_id) DO UPDATE SET
         title = excluded.title,
         file_name = excluded.file_name,
         file_size = excluded.file_size,
         title_id = COALESCE(excluded.title_id, bunny_uploads.title_id),
         episode_id = COALESCE(excluded.episode_id, bunny_uploads.episode_id),
         player_url = excluded.player_url,
         status = excluded.status,
         updated_at = excluded.updated_at`,
    )
    .run(
      record.videoId,
      record.libraryId,
      record.title,
      record.fileName,
      record.fileSize,
      record.titleId ?? null,
      record.episodeId ?? null,
      record.playerUrl,
      record.status,
      record.createdAt,
      record.updatedAt,
    );
}

export function getBunnyUploadByVideoId(videoId: string): BunnyUploadRecord | null {
  const sqlite = getSqlite();
  const row = sqlite
    .prepare(
      `SELECT video_id, library_id, title, file_name, file_size, title_id, episode_id, player_url, status, created_at, updated_at
       FROM bunny_uploads WHERE video_id = ?`,
    )
    .get(videoId) as
    | {
        video_id: string;
        library_id: string;
        title: string;
        file_name: string;
        file_size: number;
        title_id: string | null;
        episode_id: string | null;
        player_url: string;
        status: 'created' | 'uploaded';
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    videoId: row.video_id,
    libraryId: row.library_id,
    title: row.title,
    fileName: row.file_name,
    fileSize: row.file_size,
    titleId: row.title_id ?? undefined,
    episodeId: row.episode_id ?? undefined,
    playerUrl: row.player_url,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function markBunnyUploadComplete(
  videoId: string,
  titleId?: string,
  episodeId?: string,
): void {
  const sqlite = getSqlite();
  sqlite
    .prepare(
      `UPDATE bunny_uploads
       SET status = 'uploaded',
           title_id = COALESCE(?, title_id),
           episode_id = COALESCE(?, episode_id),
           updated_at = ?
       WHERE video_id = ?`,
    )
    .run(titleId ?? null, episodeId ?? null, new Date().toISOString(), videoId);
}

export function isMediaUrlRestrictedToVip(mediaPath: string): boolean {
  const db = getDb();
  let referencedPublic = false;
  let referencedVip = false;

  for (const title of db.titles) {
    const titleTier: AccessTier = title.accessTier ?? 'public';
    const titleHasUrl =
      title.posterUrl === mediaPath ||
      title.backdropUrl === mediaPath ||
      title.trailerUrl === mediaPath ||
      title.subtitleUrl === mediaPath ||
      title.downloadUrl === mediaPath ||
      title.videoSources.some((s) => s.url === mediaPath);

    if (titleHasUrl) {
      if (titleTier === 'vip') referencedVip = true;
      else referencedPublic = true;
    }

    for (const season of title.seasons ?? []) {
      for (const ep of season.episodes) {
        const epTier: AccessTier = ep.accessTier ?? titleTier;
        const epHasUrl =
          ep.thumbnailUrl === mediaPath ||
          ep.subtitleUrl === mediaPath ||
          ep.downloadUrl === mediaPath ||
          ep.videoSources.some((s) => s.url === mediaPath);
        if (epHasUrl) {
          if (epTier === 'vip') referencedVip = true;
          else referencedPublic = true;
        }
      }
    }
  }

  return referencedVip && !referencedPublic;
}

export function userHasActiveVip(user: StoredUser | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.vipStatus !== 'active') return false;
  if (!user.vipExpiresAt) return true;
  return new Date(user.vipExpiresAt).getTime() > Date.now();
}

export function toSafeUser(user: StoredUser): SafeUser {
  const effectiveVipStatus: VipStatus =
    user.vipStatus === 'active' &&
    user.role !== 'admin' &&
    user.vipExpiresAt &&
    new Date(user.vipExpiresAt).getTime() <= Date.now()
      ? 'none'
      : user.vipStatus;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    vipStatus: effectiveVipStatus,
    vipPlan: user.vipPlan,
    vipExpiresAt: user.vipExpiresAt,
    myList: user.myList,
    watchLater: user.watchLater,
    watchHistory: user.watchHistory,
    createdAt: user.createdAt,
  };
}

export function sanitizeStreamUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const allowed = ['https:', 'http:', 'kega:', 'idb:'];
    if (!allowed.includes(parsed.protocol)) {
      return '';
    }
    return trimmed;
  } catch {
    return '';
  }
}

export function sanitizeBunnyUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'player.mediadelivery.net' ||
        parsed.hostname === 'iframe.mediadelivery.net')
    ) {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

export function redactTitleForViewer(item: TitleItem, hasVip: boolean): TitleItem {
  const titleTier: AccessTier = item.accessTier ?? 'public';
  const titleLocked = titleTier === 'vip' && !hasVip;

  const redactedSeasons = item.seasons?.map((season) => ({
    ...season,
    episodes: season.episodes.map((ep) => {
      const epTier: AccessTier = ep.accessTier ?? titleTier;
      const epLocked = epTier === 'vip' && !hasVip;
      if (epLocked) {
        return {
          ...ep,
          bunnyVideoId: undefined,
          bunnyLibraryId: undefined,
          bunnyPlayerUrl: undefined,
          videoSources: [],
          downloadUrl: undefined,
          locked: true,
        };
      }
      return { ...ep, locked: false };
    }),
  }));

  if (titleLocked) {
    return {
      ...item,
      bunnyVideoId: undefined,
      bunnyLibraryId: undefined,
      bunnyPlayerUrl: undefined,
      videoSources: [],
      downloadUrl: undefined,
      seasons: redactedSeasons,
      locked: true,
    };
  }

  return {
    ...item,
    seasons: redactedSeasons,
    locked: false,
  };
}
