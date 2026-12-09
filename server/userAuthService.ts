import crypto from 'node:crypto';
import type express from 'express';
import { db, makeUniqueUsername } from './db/database.ts';
import {
  getAdminSessionInfo,
  hashSecret,
  isAdminEmail,
  safeCompare,
  verifyAdminCredentials,
} from './security.ts';

const USER_SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
export const SESSION_COOKIE_NAME = 'goallive_sid';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days persistent login

export interface PublicUserAccount {
  id: string;
  name: string;
  username: string;
  email: string;
  avatarUrl: string;
  isAdmin: boolean;
  emailVerified: boolean;
  authProvider: string;
  accountStatus: 'active' | 'suspended' | 'banned';
  subscriptionTier: 'free' | 'pro' | 'vip';
  createdAt: string;
  lastLoginAt: string;
  lastIp?: string;
  loginCount?: number;
}

interface RawUserRow {
  id: string;
  email: string;
  username: string;
  password_hash: string | null;
  password_salt: string | null;
  auth_provider: string;
  google_sub: string | null;
  email_verified: number;
  email_verify_token: string | null;
  email_verify_expires_at: string | null;
  reset_token: string | null;
  reset_token_expires_at: string | null;
  account_status: 'active' | 'suspended' | 'banned';
  suspension_reason: string | null;
  subscription_tier: 'free' | 'pro' | 'vip';
  last_login_at: string | null;
  last_ip: string | null;
  login_count: number;
  created_at: string;
  updated_at: string;
  display_name?: string;
  avatar_url?: string;
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 180;
}

function hashSessionToken(token: string): string {
  // Deterministic SHA-256 of 256-bit CSPRNG bearer token so 30-day sessions persist across server restarts
  return crypto.createHash('sha256').update(token).digest('hex');
}

function detectDeviceLabel(ua = ''): { deviceLabel: string; platform: string } {
  const lower = ua.toLowerCase();
  if (lower.includes('goalliveapk') || lower.includes('goalliveandroid') || lower.includes('capacitor') || (lower.includes('android') && lower.includes('wv'))) {
    return { deviceLabel: 'GoalLive Android App', platform: 'android' };
  }
  if (lower.includes('android')) return { deviceLabel: 'Android Mobile', platform: 'android' };
  if (lower.includes('iphone') || lower.includes('ipad')) return { deviceLabel: 'iOS Device', platform: 'ios' };
  if (lower.includes('mac os') || lower.includes('macintosh')) return { deviceLabel: 'macOS Browser', platform: 'web' };
  if (lower.includes('windows')) return { deviceLabel: 'Windows Browser', platform: 'web' };
  if (lower.includes('linux')) return { deviceLabel: 'Linux Browser', platform: 'web' };
  return { deviceLabel: 'Web Browser', platform: 'web' };
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function extractAuthTokenFromRequest(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim() || null;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME].trim() || null;
  }
  return null;
}

export function setPersistentSessionCookie(res: express.Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const expiresUtc = new Date(Date.now() + SESSION_TTL_MS).toUTCString();
  const cookieVal = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}; Expires=${expiresUtc}`;
  res.append('Set-Cookie', cookieVal);
}

export function clearPersistentSessionCookie(res: express.Response): void {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`
  );
}

function toPublicUser(u: RawUserRow): PublicUserAccount {
  return {
    id: u.id,
    name: u.display_name || u.username || 'GoalLive Fan',
    username: u.username,
    email: u.email,
    avatarUrl: u.avatar_url || '',
    isAdmin: false,
    emailVerified: Boolean(u.email_verified),
    authProvider: u.auth_provider || 'email',
    accountStatus: u.account_status || 'active',
    subscriptionTier: u.subscription_tier || 'free',
    createdAt: u.created_at,
    lastLoginAt: u.last_login_at || u.created_at,
    lastIp: u.last_ip || '',
    loginCount: u.login_count || 1,
  };
}

function getUserRowById(userId: string): RawUserRow | null {
  const row = db
    .prepare(
      `SELECT u.*, p.display_name, p.avatar_url
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as RawUserRow | undefined;
  return row || null;
}

function getUserRowByEmail(email: string): RawUserRow | null {
  const row = db
    .prepare(
      `SELECT u.*, p.display_name, p.avatar_url
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.email = ?`
    )
    .get(email) as RawUserRow | undefined;
  return row || null;
}

function seedNewUserRelatedTables(userId: string, displayName: string, now: string): void {
  db.prepare(
    `INSERT OR IGNORE INTO user_profiles (
      user_id, display_name, avatar_url, bio, country, preferred_language,
      favorite_club, favorite_national_team, is_public, show_activity,
      xp, level, streak_days, last_checkin_date, updated_at
    ) VALUES (?, ?, '', '', 'Global', 'en', '', '', 1, 1, 50, 1, 1, ?, ?)`
  ).run(userId, displayName, now.slice(0, 10), now);

  db.prepare(`INSERT OR IGNORE INTO user_preferences (user_id, updated_at) VALUES (?, ?)`).run(userId, now);
  db.prepare(`INSERT OR IGNORE INTO notification_preferences (user_id, updated_at) VALUES (?, ?)`).run(userId, now);

  // Welcome badge & welcome notification
  db.prepare(
    `INSERT OR IGNORE INTO user_badges (user_id, badge_key, badge_name, badge_tier, description, awarded_at)
     VALUES (?, 'matchday_rookie', 'Matchday Rookie', 'bronze', 'Created a GoalLive football profile', ?)`
  ).run(userId, now);

  db.prepare(
    `INSERT INTO notifications (id, user_id, category, title, body, link_url, is_read, created_at)
     VALUES (?, ?, 'system', 'Welcome to GoalLive!', 'Follow your favorite clubs, players, and leagues to personalize your live match feed and notifications.', '/account', 0, ?)`
  ).run(`ntf_${crypto.randomBytes(6).toString('hex')}`, userId, now);
}

function createPersistentSession(userId: string, ip: string, userAgent?: string): { token: string; sessionId: string } {
  const nonce = crypto.randomBytes(32).toString('hex');
  const sig = crypto.createHmac('sha256', USER_SESSION_SECRET).update(`${nonce}:${userId}`).digest('hex');
  const token = `usr_${nonce}.${sig}`;
  const tokenHash = hashSessionToken(token);
  const sessionId = `sess_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  const { deviceLabel, platform } = detectDeviceLabel(userAgent || '');

  db.prepare(
    `INSERT INTO user_sessions (
      id, user_id, token_hash, device_label, platform, ip_address, user_agent,
      created_at, last_active_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    userId,
    tokenHash,
    deviceLabel,
    platform,
    ip.slice(0, 64),
    (userAgent || '').slice(0, 220),
    now.toISOString(),
    now.toISOString(),
    expiresAt
  );

  return { token, sessionId };
}

function logUserActivity(userId: string, activityType: string, title: string, ip: string, entityType = 'account', entityId = ''): void {
  db.prepare(
    `INSERT INTO user_activity (id, user_id, activity_type, entity_type, entity_id, title, metadata, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?)`
  ).run(`act_${crypto.randomBytes(8).toString('hex')}`, userId, activityType, entityType, entityId, title, ip.slice(0, 64), new Date().toISOString());
}

export const userAuthService = {
  signup(input: { name?: string; username?: string; email: string; password: string; ip: string; userAgent?: string }): {
    token: string;
    user: PublicUserAccount;
    verificationToken: string;
  } {
    const email = normalizeEmail(String(input.email || ''));
    const password = String(input.password || '');
    if (!isValidEmail(email)) {
      throw new Error('Please enter a valid Gmail or email address.');
    }
    if (password.length < 6 || password.length > 128) {
      throw new Error('Password must be between 6 and 128 characters.');
    }
    if (isAdminEmail(email)) {
      throw new Error('This email belongs to the site administrator. Please use Sign In instead.');
    }
    if (getUserRowByEmail(email)) {
      throw new Error('An account with this email already exists. Please log in or reset your password.');
    }

    const fallbackName = email.split('@')[0].replace(/[._-]+/g, ' ').trim();
    const displayName =
      typeof input.name === 'string' && input.name.trim()
        ? input.name.trim().slice(0, 60)
        : fallbackName
        ? fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1)
        : 'GoalLive Fan';

    const username = makeUniqueUsername(input.username?.trim() || displayName || email.split('@')[0]);
    const now = new Date().toISOString();
    const userId = `u_${crypto.randomBytes(8).toString('hex')}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashSecret(password, salt);
    const verifyToken = crypto.randomBytes(20).toString('hex');
    const verifyExpires = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();

    db.prepare(
      `INSERT INTO users (
        id, email, username, password_hash, password_salt, auth_provider,
        email_verified, email_verify_token, email_verify_expires_at,
        account_status, subscription_tier, last_login_at, last_ip, login_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'email', 0, ?, ?, 'active', 'free', ?, ?, 1, ?, ?)`
    ).run(userId, email, username, passwordHash, salt, verifyToken, verifyExpires, now, input.ip, now, now);

    seedNewUserRelatedTables(userId, displayName, now);
    logUserActivity(userId, 'signup', 'Created GoalLive account', input.ip);

    const { token } = createPersistentSession(userId, input.ip, input.userAgent);
    const created = getUserRowById(userId)!;
    return { token, user: toPublicUser(created), verificationToken: verifyToken };
  },

  login(input: { email: string; password: string; ip: string; userAgent?: string }): {
    token: string;
    adminToken?: string;
    user: PublicUserAccount;
  } | null {
    const email = normalizeEmail(String(input.email || ''));
    const password = String(input.password || '');
    if (!email || !password) return null;

    // Check administrator credentials first (exclusive admin flow preserved)
    if (isAdminEmail(email)) {
      const adminAuth = verifyAdminCredentials(email, password);
      if (!adminAuth) return null;
      const now = new Date().toISOString();
      return {
        token: adminAuth.token,
        adminToken: adminAuth.token,
        user: {
          id: 'admin',
          name: 'Administrator',
          username: 'admin',
          email: adminAuth.email,
          avatarUrl: '',
          isAdmin: true,
          emailVerified: true,
          authProvider: 'admin',
          accountStatus: 'active',
          subscriptionTier: 'vip',
          createdAt: now,
          lastLoginAt: now,
          lastIp: input.ip,
        },
      };
    }

    const user = getUserRowByEmail(email);
    if (!user || !user.password_hash || !user.password_salt) return null;

    if (user.account_status === 'suspended' || user.account_status === 'banned') {
      throw new Error(
        user.suspension_reason
          ? `Account ${user.account_status}: ${user.suspension_reason}`
          : `Your account is currently ${user.account_status}. Contact support for assistance.`
      );
    }

    const candidateHash = hashSecret(password, user.password_salt);
    if (!safeCompare(candidateHash, user.password_hash)) {
      return null;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE users SET last_login_at = ?, last_ip = ?, login_count = login_count + 1, updated_at = ? WHERE id = ?`
    ).run(now, input.ip, now, user.id);

    logUserActivity(user.id, 'login', 'Signed in with email & password', input.ip);
    const { token } = createPersistentSession(user.id, input.ip, input.userAgent);
    const refreshed = getUserRowById(user.id)!;
    return { token, user: toPublicUser(refreshed) };
  },

  async authenticateWithGoogle(input: { idToken: string; ip: string; userAgent?: string }): Promise<{
    token: string;
    user: PublicUserAccount;
  }> {
    const configuredClientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!configuredClientId) {
      throw new Error(
        'Google Sign-In requires GOOGLE_CLIENT_ID to be configured in server Secrets. Email & password sign-in is active now.'
      );
    }
    const rawToken = String(input.idToken || '').trim();
    if (!rawToken || rawToken.length < 40) {
      throw new Error('Missing or invalid Google credential token.');
    }

    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(rawToken)}`
    );
    if (!verifyRes.ok) {
      throw new Error('Google credential could not be verified.');
    }
    const payload = (await verifyRes.json()) as {
      aud?: string;
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      picture?: string;
    };

    if (payload.aud !== configuredClientId) {
      throw new Error('Google token audience does not match this application.');
    }
    if (!payload.email || !payload.sub || (payload.email_verified !== 'true' && payload.email_verified !== true)) {
      throw new Error('Google account email must be verified.');
    }

    const email = normalizeEmail(payload.email);
    if (isAdminEmail(email)) {
      throw new Error('Administrator must sign in via Email + Password.');
    }

    const now = new Date().toISOString();
    let user = getUserRowByEmail(email);

    if (!user) {
      const userId = `u_${crypto.randomBytes(8).toString('hex')}`;
      const displayName = (payload.name || email.split('@')[0]).slice(0, 60);
      const username = makeUniqueUsername(displayName || email.split('@')[0]);
      db.prepare(
        `INSERT INTO users (
          id, email, username, auth_provider, google_sub, email_verified,
          account_status, subscription_tier, last_login_at, last_ip, login_count, created_at, updated_at
        ) VALUES (?, ?, ?, 'google', ?, 1, 'active', 'free', ?, ?, 1, ?, ?)`
      ).run(userId, email, username, payload.sub, now, input.ip, now, now);

      seedNewUserRelatedTables(userId, displayName, now);
      if (payload.picture && payload.picture.startsWith('https://')) {
        db.prepare(`UPDATE user_profiles SET avatar_url = ? WHERE user_id = ?`).run(payload.picture.slice(0, 400), userId);
      }
      logUserActivity(userId, 'google_signup', 'Registered via Google Sign-In', input.ip);
      user = getUserRowById(userId)!;
    } else {
      if (user.account_status !== 'active') {
        throw new Error(`Your account is currently ${user.account_status}.`);
      }
      db.prepare(
        `UPDATE users SET google_sub = COALESCE(google_sub, ?), email_verified = 1, last_login_at = ?, last_ip = ?, login_count = login_count + 1, updated_at = ? WHERE id = ?`
      ).run(payload.sub, now, input.ip, now, user.id);
      logUserActivity(user.id, 'google_login', 'Signed in via Google', input.ip);
      user = getUserRowById(user.id)!;
    }

    const { token } = createPersistentSession(user.id, input.ip, input.userAgent);
    return { token, user: toPublicUser(user) };
  },

  requestEmailVerification(userId: string): { verificationToken: string; expiresAt: string; alreadyVerified: boolean } {
    const user = getUserRowById(userId);
    if (!user) throw new Error('Account not found');
    if (user.email_verified) {
      return { verificationToken: '', expiresAt: '', alreadyVerified: true };
    }
    const token = crypto.randomBytes(20).toString('hex');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
    db.prepare(`UPDATE users SET email_verify_token = ?, email_verify_expires_at = ?, updated_at = ? WHERE id = ?`).run(
      token,
      expiresAt,
      new Date().toISOString(),
      userId
    );
    return { verificationToken: token, expiresAt, alreadyVerified: false };
  },

  verifyEmail(userId: string, token: string): PublicUserAccount {
    const cleanToken = String(token || '').trim();
    const user = getUserRowById(userId);
    if (!user) throw new Error('Account not found');
    if (user.email_verified) return toPublicUser(user);
    if (!cleanToken || !user.email_verify_token || !safeCompare(cleanToken, user.email_verify_token)) {
      throw new Error('Invalid verification token.');
    }
    if (user.email_verify_expires_at && new Date(user.email_verify_expires_at).getTime() < Date.now()) {
      throw new Error('Verification token has expired. Request a new one.');
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE users SET email_verified = 1, email_verify_token = NULL, email_verify_expires_at = NULL, updated_at = ? WHERE id = ?`
    ).run(now, userId);

    // Award verified fan badge server-side
    db.prepare(
      `INSERT OR IGNORE INTO user_badges (user_id, badge_key, badge_name, badge_tier, description, awarded_at)
       VALUES (?, 'verified_supporter', 'Verified Supporter', 'silver', 'Verified email address on GoalLive', ?)`
    ).run(userId, now);

    return toPublicUser(getUserRowById(userId)!);
  },

  requestPasswordReset(emailRaw: string, ip: string): { sent: boolean; resetToken?: string; expiresAt?: string } {
    const email = normalizeEmail(emailRaw);
    if (!isValidEmail(email) || isAdminEmail(email)) {
      return { sent: true };
    }
    const user = getUserRowByEmail(email);
    if (!user) {
      return { sent: true };
    }
    const resetToken = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString();
    db.prepare(`UPDATE users SET reset_token = ?, reset_token_expires_at = ?, updated_at = ? WHERE id = ?`).run(
      resetToken,
      expiresAt,
      new Date().toISOString(),
      user.id
    );
    logUserActivity(user.id, 'password_reset_request', 'Requested password reset token', ip);
    return { sent: true, resetToken, expiresAt };
  },

  resetPassword(input: { email: string; newPassword: string; resetToken?: string; ip: string }): {
    email: string;
    reset: boolean;
  } {
    const email = normalizeEmail(String(input.email || ''));
    const newPassword = String(input.newPassword || '');
    if (!isValidEmail(email)) {
      throw new Error('Please enter a valid email address.');
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      throw new Error('New password must be at least 6 characters.');
    }
    if (isAdminEmail(email)) {
      throw new Error('Administrator credentials can only be changed inside the Admin Security panel.');
    }

    const user = getUserRowByEmail(email);
    if (!user) {
      throw new Error('No account found with that email address. Please sign up first.');
    }

    if (input.resetToken) {
      const provided = String(input.resetToken).trim();
      if (!user.reset_token || !safeCompare(provided, user.reset_token)) {
        throw new Error('Invalid password reset token.');
      }
      if (user.reset_token_expires_at && new Date(user.reset_token_expires_at).getTime() < Date.now()) {
        throw new Error('Password reset token expired.');
      }
    }

    const now = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashSecret(newPassword, salt);

    db.prepare(
      `UPDATE users SET password_hash = ?, password_salt = ?, reset_token = NULL, reset_token_expires_at = NULL, last_ip = ?, updated_at = ? WHERE id = ?`
    ).run(hash, salt, input.ip, now, user.id);

    // Revoke all existing sessions on password reset
    db.prepare(`UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).run(now, user.id);
    logUserActivity(user.id, 'password_reset', 'Reset account password', input.ip);
    return { email: user.email, reset: true };
  },

  changePassword(userId: string, currentPassword: string, newPassword: string, ip: string): void {
    const user = getUserRowById(userId);
    if (!user) throw new Error('Account not found');
    if (newPassword.length < 6 || newPassword.length > 128) {
      throw new Error('New password must be between 6 and 128 characters.');
    }
    if (user.password_hash && user.password_salt) {
      const candidate = hashSecret(currentPassword, user.password_salt);
      if (!safeCompare(candidate, user.password_hash)) {
        throw new Error('Current password is incorrect.');
      }
    }
    const now = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashSecret(newPassword, salt);
    db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?`).run(
      hash,
      salt,
      now,
      userId
    );
    logUserActivity(userId, 'password_change', 'Updated account password', ip);
  },

  changeEmail(userId: string, newEmailRaw: string, currentPassword: string, ip: string): PublicUserAccount {
    const user = getUserRowById(userId);
    if (!user) throw new Error('Account not found');
    const newEmail = normalizeEmail(newEmailRaw);
    if (!isValidEmail(newEmail) || isAdminEmail(newEmail)) {
      throw new Error('Please enter a valid available email address.');
    }
    if (user.password_hash && user.password_salt) {
      const candidate = hashSecret(currentPassword, user.password_salt);
      if (!safeCompare(candidate, user.password_hash)) {
        throw new Error('Current password is required to change your email.');
      }
    }
    const taken = getUserRowByEmail(newEmail);
    if (taken && taken.id !== userId) {
      throw new Error('That email address is already registered.');
    }
    const now = new Date().toISOString();
    const verifyToken = crypto.randomBytes(20).toString('hex');
    const verifyExpires = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
    db.prepare(
      `UPDATE users SET email = ?, email_verified = 0, email_verify_token = ?, email_verify_expires_at = ?, updated_at = ? WHERE id = ?`
    ).run(newEmail, verifyToken, verifyExpires, now, userId);
    logUserActivity(userId, 'email_change', `Changed account email to ${newEmail}`, ip);
    return toPublicUser(getUserRowById(userId)!);
  },

  deleteAccount(userId: string, password: string): void {
    const user = getUserRowById(userId);
    if (!user) throw new Error('Account not found');
    if (user.password_hash && user.password_salt) {
      const candidate = hashSecret(password, user.password_salt);
      if (!safeCompare(candidate, user.password_hash)) {
        throw new Error('Password confirmation did not match.');
      }
    }
    // Cascading foreign keys remove profile, sessions, follows, notifications, comments, etc.
    db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
  },

  updateProfile(authHeaderOrToken: string | undefined, name: string): PublicUserAccount {
    const current = this.getUserFromAuthHeader(authHeaderOrToken);
    if (!current || current.isAdmin) {
      throw new Error('Sign in with a user account to update profile');
    }
    const clean = name.trim().slice(0, 60);
    if (!clean) throw new Error('Display name cannot be empty');
    const now = new Date().toISOString();
    db.prepare(`UPDATE user_profiles SET display_name = ?, updated_at = ? WHERE user_id = ?`).run(
      clean,
      now,
      current.id
    );
    return toPublicUser(getUserRowById(current.id)!);
  },

  getUserFromToken(token?: string | null): { user: PublicUserAccount; sessionId: string | null; expiresAt?: string } | null {
    if (!token) return null;
    const clean = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    if (!clean) return null;

    const adminInfo = getAdminSessionInfo(clean);
    if (adminInfo) {
      return {
        sessionId: 'admin',
        expiresAt: new Date(adminInfo.expiresAt).toISOString(),
        user: {
          id: 'admin',
          name: 'Administrator',
          username: 'admin',
          email: adminInfo.email,
          avatarUrl: '',
          isAdmin: true,
          emailVerified: true,
          authProvider: 'admin',
          accountStatus: 'active',
          subscriptionTier: 'vip',
          createdAt: new Date(adminInfo.issuedAt).toISOString(),
          lastLoginAt: new Date(adminInfo.issuedAt).toISOString(),
        },
      };
    }

    const tokenHash = hashSessionToken(clean);
    const sess = db
      .prepare(
        `SELECT id, user_id, expires_at, revoked_at FROM user_sessions WHERE token_hash = ?`
      )
      .get(tokenHash) as { id: string; user_id: string; expires_at: string; revoked_at: string | null } | undefined;

    if (!sess || sess.revoked_at) return null;
    if (new Date(sess.expires_at).getTime() < Date.now()) {
      db.prepare(`UPDATE user_sessions SET revoked_at = ? WHERE id = ?`).run(new Date().toISOString(), sess.id);
      return null;
    }

    const user = getUserRowById(sess.user_id);
    if (!user || user.account_status !== 'active') return null;

    db.prepare(`UPDATE user_sessions SET last_active_at = ? WHERE id = ?`).run(new Date().toISOString(), sess.id);
    return { user: toPublicUser(user), sessionId: sess.id, expiresAt: sess.expires_at };
  },

  getUserFromAuthHeader(authHeader?: string): PublicUserAccount | null {
    const resolved = this.getUserFromToken(authHeader);
    return resolved ? resolved.user : null;
  },

  getUserFromRequest(req: express.Request): { user: PublicUserAccount; sessionId: string | null; expiresAt?: string } | null {
    const tok = extractAuthTokenFromRequest(req);
    return this.getUserFromToken(tok);
  },

  listUserSessions(userId: string, currentSessionId: string | null) {
    const rows = db
      .prepare(
        `SELECT id, device_label, platform, ip_address, created_at, last_active_at, expires_at
         FROM user_sessions
         WHERE user_id = ? AND revoked_at IS NULL
         ORDER BY last_active_at DESC
         LIMIT 20`
      )
      .all(userId) as Array<{
      id: string;
      device_label: string;
      platform: string;
      ip_address: string;
      created_at: string;
      last_active_at: string;
      expires_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      deviceLabel: r.device_label,
      platform: r.platform,
      ipAddress: r.ip_address,
      createdAt: r.created_at,
      lastActiveAt: r.last_active_at,
      expiresAt: r.expires_at,
      isCurrent: r.id === currentSessionId,
    }));
  },

  revokeSessionById(userId: string, sessionId: string): boolean {
    const res = db
      .prepare(`UPDATE user_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL`)
      .run(new Date().toISOString(), sessionId, userId);
    return Number(res.changes || 0) > 0;
  },

  revokeOtherSessions(userId: string, keepSessionId: string | null): number {
    const now = new Date().toISOString();
    if (keepSessionId) {
      const res = db
        .prepare(`UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL`)
        .run(now, userId, keepSessionId);
      return Number(res.changes || 0);
    }
    const res = db
      .prepare(`UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`)
      .run(now, userId);
    return Number(res.changes || 0);
  },

  revokeToken(authHeaderOrToken?: string | null): void {
    if (!authHeaderOrToken) return;
    const clean = authHeaderOrToken.startsWith('Bearer ')
      ? authHeaderOrToken.slice(7).trim()
      : authHeaderOrToken.trim();
    if (!clean) return;
    const tokenHash = hashSessionToken(clean);
    db.prepare(`UPDATE user_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`).run(
      new Date().toISOString(),
      tokenHash
    );
  },

  getAllUsersForAdmin(): PublicUserAccount[] {
    const rows = db
      .prepare(
        `SELECT u.*, p.display_name, p.avatar_url
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         ORDER BY u.created_at DESC
         LIMIT 500`
      )
      .all() as unknown as RawUserRow[];
    return rows.map(toPublicUser);
  },

  getUserCount(): number {
    const row = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    return Number(row?.cnt || 0);
  },

  isGoogleAuthConfigured(): boolean {
    return Boolean(process.env.GOOGLE_CLIENT_ID?.trim());
  },
};
