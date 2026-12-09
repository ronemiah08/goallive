import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'server/data');
const DB_PATH = path.join(DATA_DIR, 'goallive-accounts.db');
const MIGRATIONS_DIR = path.resolve(process.cwd(), 'server/db/migrations');
const LEGACY_USERS_PATH = path.join(DATA_DIR, 'users.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

// Production SQLite pragmas: WAL concurrency + strict foreign-key integrity
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL UNIQUE,
    applied_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    issued_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);
`);

function runMigrations(): void {
  if (!fs.existsSync(MIGRATIONS_DIR)) return;
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const checkStmt = db.prepare('SELECT 1 FROM schema_migrations WHERE filename = ?');
  const markStmt = db.prepare('INSERT INTO schema_migrations (filename, applied_at) VALUES (?, ?)');

  for (const file of files) {
    const existing = checkStmt.get(file);
    if (existing) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    db.exec(sql);
    markStmt.run(file, new Date().toISOString());
  }
}

function makeUniqueUsername(baseRaw: string): string {
  const cleaned = baseRaw
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 22);
  const base = cleaned.length >= 3 ? cleaned : `fan_${cleaned || 'user'}`;
  const check = db.prepare('SELECT 1 FROM users WHERE username = ?');
  if (!check.get(base)) return base;
  for (let i = 1; i <= 9999; i++) {
    const candidate = `${base.slice(0, 18)}_${i}`;
    if (!check.get(candidate)) return candidate;
  }
  return `fan_${Date.now().toString(36)}`;
}

function migrateLegacyUsersJson(): void {
  if (!fs.existsSync(LEGACY_USERS_PATH)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(LEGACY_USERS_PATH, 'utf8'));
    if (!Array.isArray(raw) || raw.length === 0) return;

    const findByEmail = db.prepare('SELECT id FROM users WHERE email = ?');
    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (
        id, email, username, password_hash, password_salt, auth_provider,
        email_verified, account_status, subscription_tier,
        last_login_at, last_ip, login_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'email', 1, 'active', 'free', ?, ?, ?, ?, ?)
    `);
    const insertProfile = db.prepare(`
      INSERT OR IGNORE INTO user_profiles (
        user_id, display_name, avatar_url, bio, country, preferred_language,
        favorite_club, favorite_national_team, is_public, show_activity,
        xp, level, streak_days, updated_at
      ) VALUES (?, ?, '', '', 'Global', 'en', '', '', 1, 1, 50, 1, 1, ?)
    `);
    const insertPrefs = db.prepare(`
      INSERT OR IGNORE INTO user_preferences (user_id, updated_at) VALUES (?, ?)
    `);
    const insertNotifPrefs = db.prepare(`
      INSERT OR IGNORE INTO notification_preferences (user_id, updated_at) VALUES (?, ?)
    `);

    for (const u of raw) {
      if (!u?.email || !u?.id) continue;
      const email = String(u.email).trim().toLowerCase();
      if (findByEmail.get(email)) continue;
      const now = u.createdAt || new Date().toISOString();
      const username = makeUniqueUsername(u.name || email.split('@')[0]);
      insertUser.run(
        String(u.id),
        email,
        username,
        String(u.passwordHash || ''),
        String(u.salt || ''),
        String(u.lastLoginAt || now),
        String(u.lastIp || ''),
        Number(u.loginCount || 1),
        String(now),
        String(now)
      );
      insertProfile.run(String(u.id), String(u.name || 'GoalLive Fan'), String(now));
      insertPrefs.run(String(u.id), String(now));
      insertNotifPrefs.run(String(u.id), String(now));
    }
  } catch {
    // Non-fatal if legacy file unreadable
  }
}

runMigrations();
migrateLegacyUsersJson();

export function getDatabasePath(): string {
  return DB_PATH;
}

export function getAppliedMigrations(): Array<{ filename: string; applied_at: string }> {
  return db
    .prepare('SELECT filename, applied_at FROM schema_migrations ORDER BY id ASC')
    .all() as Array<{ filename: string; applied_at: string }>;
}

export { makeUniqueUsername };
