import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type express from 'express';
import { db } from './db/database.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days (1 month) persistent login
const AUTH_STORE_PATH = path.resolve(process.cwd(), 'server/data/admin-auth.json');

interface AdminAuthState {
  adminEmail: string | null;
  claimedSalt: string | null;
  claimedHash: string | null;
}

function loadAdminAuthState(): AdminAuthState {
  try {
    if (fs.existsSync(AUTH_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_STORE_PATH, 'utf8'));
      return {
        adminEmail: typeof parsed?.adminEmail === 'string' ? parsed.adminEmail.trim().toLowerCase() : null,
        claimedSalt: typeof parsed?.claimedSalt === 'string' ? parsed.claimedSalt : null,
        claimedHash: typeof parsed?.claimedHash === 'string' ? parsed.claimedHash : null,
      };
    }
  } catch {
    // Ignore unreadable state file
  }
  return { adminEmail: null, claimedSalt: null, claimedHash: null };
}

function saveAdminAuthState(state: AdminAuthState): void {
  fs.mkdirSync(path.dirname(AUTH_STORE_PATH), { recursive: true });
  const tmp = `${AUTH_STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, AUTH_STORE_PATH);
}

const adminState: AdminAuthState = loadAdminAuthState();

function hashAdminToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function normalizeToken(authHeaderOrToken?: string | null): string {
  if (!authHeaderOrToken) return '';
  return authHeaderOrToken.startsWith('Bearer ')
    ? authHeaderOrToken.slice(7).trim()
    : authHeaderOrToken.trim();
}

export function extractClientIp(req: express.Request): string {
  const xff = req.headers['x-forwarded-for'];
  let raw = '';
  if (typeof xff === 'string' && xff.trim()) {
    raw = xff.split(',')[0].trim();
  } else if (Array.isArray(xff) && xff.length > 0) {
    raw = xff[0].split(',')[0].trim();
  } else {
    raw = (req.ip || req.socket?.remoteAddress || '127.0.0.1').trim();
  }
  const cleaned = raw.replace(/^::ffff:/i, '').slice(0, 64);
  return cleaned || '127.0.0.1';
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const cleanIp = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(cleanIp)) {
    const parts = cleanIp.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(cleanIp)) {
    const lower = cleanIp.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
    return false;
  }
  return true;
}

const SAFE_DNS_CACHE = new Map<string, { safe: boolean; expiresAt: number }>();
const SAFE_DNS_CACHE_TTL_MS = 5 * 60_000;
const SAFE_DNS_CACHE_MAX = 1000;

export async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 2048) {
    throw new Error('Invalid URL length');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Malformed URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Private or internal hostname is blocked');
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Private IP address is blocked');
    }
    return parsed;
  }

  const now = Date.now();
  const cachedDns = SAFE_DNS_CACHE.get(host);
  if (cachedDns && cachedDns.expiresAt > now) {
    if (!cachedDns.safe) {
      throw new Error('Resolved IP address is private or reserved');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length) {
      throw new Error('Hostname could not be resolved');
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        SAFE_DNS_CACHE.set(host, { safe: false, expiresAt: now + SAFE_DNS_CACHE_TTL_MS });
        throw new Error('Resolved IP address is private or reserved');
      }
    }
    if (SAFE_DNS_CACHE.size >= SAFE_DNS_CACHE_MAX) {
      const oldest = SAFE_DNS_CACHE.keys().next().value;
      if (oldest) SAFE_DNS_CACHE.delete(oldest);
    }
    SAFE_DNS_CACHE.set(host, { safe: true, expiresAt: now + SAFE_DNS_CACHE_TTL_MS });
  } catch (err) {
    if (err instanceof Error && err.message.includes('private')) {
      throw err;
    }
    throw new Error('DNS resolution failed for host');
  }

  return parsed;
}

export function getConfiguredAdminEmail(): string {
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (envEmail) return envEmail;
  if (adminState.adminEmail) return adminState.adminEmail.trim().toLowerCase();
  return '';
}

export function isAdminEmail(email: string): boolean {
  const configured = getConfiguredAdminEmail();
  if (!configured || !email) return false;
  return email.trim().toLowerCase() === configured;
}

export function getAdminAuthStatus(): {
  hasEnvPasscode: boolean;
  isClaimed: boolean;
  requiresSetup: boolean;
  requiresEmail: boolean;
} {
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const isClaimed = Boolean(adminState.claimedHash);
  return {
    hasEnvPasscode,
    isClaimed,
    requiresSetup: !hasEnvPasscode && !isClaimed,
    requiresEmail: Boolean(getConfiguredAdminEmail()),
  };
}

export function hashSecret(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

export function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function bootstrapAdminPasscode(password: string, email?: string): { token: string; email: string } {
  const status = getAdminAuthStatus();
  if (!status.requiresSetup) {
    throw new Error('Admin credentials are already configured');
  }
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('A valid admin email address is required');
  }
  if (typeof password !== 'string' || password.trim().length < 6) {
    throw new Error('Password must be at least 6 characters');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  adminState.adminEmail = cleanEmail;
  adminState.claimedSalt = salt;
  adminState.claimedHash = hashSecret(password.trim(), salt);
  saveAdminAuthState(adminState);
  return { token: issueAdminToken(cleanEmail), email: cleanEmail };
}

export function verifyAdminCredentials(email: string | undefined, password: string): { token: string; email: string } | null {
  if (typeof password !== 'string' || !password.trim()) return null;
  const configuredEmail = getConfiguredAdminEmail();
  const normalizedInputEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  // Enforce strict email verification whenever an admin email is configured
  if (configuredEmail) {
    if (!normalizedInputEmail || !safeCompare(normalizedInputEmail, configuredEmail)) {
      return null;
    }
  }

  const resolvedEmail = configuredEmail || normalizedInputEmail || 'admin@goallive.app';
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const candidateHash = crypto.createHash('sha256').update(password.trim()).digest('hex');
    const targetHash = crypto.createHash('sha256').update(envPass).digest('hex');
    if (safeCompare(candidateHash, targetHash)) {
      return { token: issueAdminToken(resolvedEmail), email: resolvedEmail };
    }
    return null;
  }

  if (adminState.claimedHash && adminState.claimedSalt) {
    const candidate = hashSecret(password.trim(), adminState.claimedSalt);
    if (safeCompare(candidate, adminState.claimedHash)) {
      return { token: issueAdminToken(resolvedEmail), email: resolvedEmail };
    }
  }
  return null;
}

export function verifyAdminPasscode(password: string, email?: string): string | null {
  const res = verifyAdminCredentials(email, password);
  return res ? res.token : null;
}

export function changeAdminPasscode(currentPasscode: string, newPasscode: string, newEmail?: string): { token: string; email: string } {
  const status = getAdminAuthStatus();
  if (status.hasEnvPasscode) {
    throw new Error('ADMIN_PASSCODE is managed via server Secrets environment configuration.');
  }
  const currentEmail = getConfiguredAdminEmail();
  const verified = verifyAdminCredentials(currentEmail, currentPasscode);
  if (!verified) {
    throw new Error('Current admin password is incorrect');
  }
  if (typeof newPasscode !== 'string' || newPasscode.trim().length < 6) {
    throw new Error('New password must be at least 6 characters');
  }
  const targetEmail =
    typeof newEmail === 'string' && newEmail.trim()
      ? newEmail.trim().toLowerCase()
      : currentEmail || 'admin@goallive.app';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    throw new Error('Valid admin email address is required');
  }

  const salt = crypto.randomBytes(16).toString('hex');
  adminState.adminEmail = targetEmail;
  adminState.claimedSalt = salt;
  adminState.claimedHash = hashSecret(newPasscode.trim(), salt);
  saveAdminAuthState(adminState);
  db.prepare(`UPDATE admin_sessions SET revoked_at = ? WHERE revoked_at IS NULL`).run(Date.now());
  return { token: issueAdminToken(targetEmail), email: targetEmail };
}

function issueAdminToken(email: string): string {
  const nonce = crypto.randomBytes(32).toString('hex');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`${nonce}:${email}`).digest('hex');
  const token = `adm_${nonce}.${sig}`;
  const now = Date.now();
  const expiresAt = now + ADMIN_SESSION_TTL_MS;
  const tokenHash = hashAdminToken(token);
  db.prepare(
    `INSERT OR REPLACE INTO admin_sessions (token_hash, email, issued_at, expires_at, revoked_at)
     VALUES (?, ?, ?, ?, NULL)`
  ).run(tokenHash, email, now, expiresAt);
  return token;
}

export function getAdminSessionInfo(authHeaderOrToken?: string | null): { email: string; issuedAt: number; expiresAt: number } | null {
  const token = normalizeToken(authHeaderOrToken);
  if (!token) return null;
  const tokenHash = hashAdminToken(token);
  const rec = db
    .prepare(`SELECT email, issued_at, expires_at, revoked_at FROM admin_sessions WHERE token_hash = ?`)
    .get(tokenHash) as { email: string; issued_at: number; expires_at: number; revoked_at: number | null } | undefined;
  if (!rec || rec.revoked_at) return null;
  if (Date.now() > rec.expires_at) {
    db.prepare(`UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ?`).run(Date.now(), tokenHash);
    return null;
  }
  return { email: rec.email, issuedAt: rec.issued_at, expiresAt: rec.expires_at };
}

export function isValidAdminToken(authHeaderOrToken?: string | null): boolean {
  return Boolean(getAdminSessionInfo(authHeaderOrToken));
}

export function revokeAdminToken(authHeaderOrToken?: string | null): void {
  const token = normalizeToken(authHeaderOrToken);
  if (!token) return;
  const tokenHash = hashAdminToken(token);
  db.prepare(`UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`).run(
    Date.now(),
    tokenHash
  );
}
