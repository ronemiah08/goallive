import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const AUTH_STORE_PATH = path.resolve(process.cwd(), 'server/data/admin-auth.json');

interface AdminAuthState {
  claimedSalt: string | null;
  claimedHash: string | null;
}

function loadAdminAuthState(): AdminAuthState {
  try {
    if (fs.existsSync(AUTH_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_STORE_PATH, 'utf8'));
      if (typeof parsed?.claimedSalt === 'string' && typeof parsed?.claimedHash === 'string') {
        return { claimedSalt: parsed.claimedSalt, claimedHash: parsed.claimedHash };
      }
    }
  } catch {
    // Ignore unreadable state file
  }
  return { claimedSalt: null, claimedHash: null };
}

function saveAdminAuthState(state: AdminAuthState): void {
  fs.mkdirSync(path.dirname(AUTH_STORE_PATH), { recursive: true });
  const tmp = `${AUTH_STORE_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, AUTH_STORE_PATH);
}

const adminState: AdminAuthState = loadAdminAuthState();

const activeTokens = new Map<string, { role: 'admin'; issuedAt: number; expiresAt: number }>();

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

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length) {
      throw new Error('Hostname could not be resolved');
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('Resolved IP address is private or reserved');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('private')) {
      throw err;
    }
    throw new Error('DNS resolution failed for host');
  }

  return parsed;
}

export function getAdminAuthStatus(): { hasEnvPasscode: boolean; isClaimed: boolean; requiresSetup: boolean } {
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  const isClaimed = Boolean(adminState.claimedHash);
  return {
    hasEnvPasscode,
    isClaimed,
    requiresSetup: !hasEnvPasscode && !isClaimed,
  };
}

function hashSecret(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function bootstrapAdminPasscode(password: string): string {
  const status = getAdminAuthStatus();
  if (!status.requiresSetup) {
    throw new Error('Admin passcode is already configured');
  }
  if (typeof password !== 'string' || password.trim().length < 6) {
    throw new Error('Passcode must be at least 6 characters');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  adminState.claimedSalt = salt;
  adminState.claimedHash = hashSecret(password.trim(), salt);
  saveAdminAuthState(adminState);
  return issueAdminToken();
}

export function verifyAdminPasscode(password: string): string | null {
  if (typeof password !== 'string' || !password.trim()) return null;
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const candidateHash = crypto.createHash('sha256').update(password.trim()).digest('hex');
    const targetHash = crypto.createHash('sha256').update(envPass).digest('hex');
    if (safeCompare(candidateHash, targetHash)) {
      return issueAdminToken();
    }
    return null;
  }
  if (adminState.claimedHash && adminState.claimedSalt) {
    const candidate = hashSecret(password.trim(), adminState.claimedSalt);
    if (safeCompare(candidate, adminState.claimedHash)) {
      return issueAdminToken();
    }
  }
  return null;
}

export function changeAdminPasscode(currentPasscode: string, newPasscode: string): string {
  const status = getAdminAuthStatus();
  if (status.hasEnvPasscode) {
    throw new Error('ADMIN_PASSCODE is managed via server Secrets environment configuration.');
  }
  const verified = verifyAdminPasscode(currentPasscode);
  if (!verified) {
    throw new Error('Current passcode is incorrect');
  }
  if (typeof newPasscode !== 'string' || newPasscode.trim().length < 6) {
    throw new Error('New passcode must be at least 6 characters');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  adminState.claimedSalt = salt;
  adminState.claimedHash = hashSecret(newPasscode.trim(), salt);
  saveAdminAuthState(adminState);
  activeTokens.clear();
  return issueAdminToken();
}

function issueAdminToken(): string {
  const nonce = crypto.randomBytes(24).toString('hex');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(nonce).digest('hex');
  const token = `${nonce}.${sig}`;
  const now = Date.now();
  activeTokens.set(token, { role: 'admin', issuedAt: now, expiresAt: now + 1000 * 60 * 60 * 12 });
  return token;
}

export function isValidAdminToken(authHeader?: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const rec = activeTokens.get(token);
  if (!rec) return false;
  if (Date.now() > rec.expiresAt) {
    activeTokens.delete(token);
    return false;
  }
  return true;
}

export function revokeAdminToken(authHeader?: string): void {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return;
  activeTokens.delete(authHeader.slice(7).trim());
}
