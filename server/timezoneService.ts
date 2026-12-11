import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';

export type TimezoneMode = 'auto' | 'fixed';

export interface TimezonePreset {
  countryCode: string;
  countryName: string;
  timeZone: string;
  utcOffsetLabel: string;
}

export interface TimezoneConfig {
  mode: TimezoneMode;
  defaultTimezone: string;
  fixedTimezone: string;
  fixedCountry: string;
  allowVisitorOverride: boolean;
  updatedAt: string;
}

export const COUNTRY_TIMEZONE_MAP: Record<string, { countryName: string; timeZone: string; utcOffsetLabel: string }> = {
  BD: { countryName: 'Bangladesh', timeZone: 'Asia/Dhaka', utcOffsetLabel: 'UTC+6' },
  IN: { countryName: 'India', timeZone: 'Asia/Kolkata', utcOffsetLabel: 'UTC+5:30' },
  PK: { countryName: 'Pakistan', timeZone: 'Asia/Karachi', utcOffsetLabel: 'UTC+5' },
  AE: { countryName: 'UAE', timeZone: 'Asia/Dubai', utcOffsetLabel: 'UTC+4' },
  SA: { countryName: 'Saudi Arabia', timeZone: 'Asia/Riyadh', utcOffsetLabel: 'UTC+3' },
  QA: { countryName: 'Qatar', timeZone: 'Asia/Qatar', utcOffsetLabel: 'UTC+3' },
  EG: { countryName: 'Egypt', timeZone: 'Africa/Cairo', utcOffsetLabel: 'UTC+2' },
  MA: { countryName: 'Morocco', timeZone: 'Africa/Casablanca', utcOffsetLabel: 'UTC+1' },
  NG: { countryName: 'Nigeria', timeZone: 'Africa/Lagos', utcOffsetLabel: 'UTC+1' },
  KE: { countryName: 'Kenya', timeZone: 'Africa/Nairobi', utcOffsetLabel: 'UTC+3' },
  ZA: { countryName: 'South Africa', timeZone: 'Africa/Johannesburg', utcOffsetLabel: 'UTC+2' },
  GB: { countryName: 'United Kingdom', timeZone: 'Europe/London', utcOffsetLabel: 'UTC+0' },
  IE: { countryName: 'Ireland', timeZone: 'Europe/Dublin', utcOffsetLabel: 'UTC+0' },
  PT: { countryName: 'Portugal', timeZone: 'Europe/Lisbon', utcOffsetLabel: 'UTC+0' },
  ES: { countryName: 'Spain', timeZone: 'Europe/Madrid', utcOffsetLabel: 'UTC+1' },
  FR: { countryName: 'France', timeZone: 'Europe/Paris', utcOffsetLabel: 'UTC+1' },
  DE: { countryName: 'Germany', timeZone: 'Europe/Berlin', utcOffsetLabel: 'UTC+1' },
  IT: { countryName: 'Italy', timeZone: 'Europe/Rome', utcOffsetLabel: 'UTC+1' },
  NL: { countryName: 'Netherlands', timeZone: 'Europe/Amsterdam', utcOffsetLabel: 'UTC+1' },
  BE: { countryName: 'Belgium', timeZone: 'Europe/Brussels', utcOffsetLabel: 'UTC+1' },
  CH: { countryName: 'Switzerland', timeZone: 'Europe/Zurich', utcOffsetLabel: 'UTC+1' },
  AT: { countryName: 'Austria', timeZone: 'Europe/Vienna', utcOffsetLabel: 'UTC+1' },
  PL: { countryName: 'Poland', timeZone: 'Europe/Warsaw', utcOffsetLabel: 'UTC+1' },
  TR: { countryName: 'Turkey', timeZone: 'Europe/Istanbul', utcOffsetLabel: 'UTC+3' },
  GR: { countryName: 'Greece', timeZone: 'Europe/Athens', utcOffsetLabel: 'UTC+2' },
  US: { countryName: 'United States', timeZone: 'America/New_York', utcOffsetLabel: 'UTC-5' },
  CA: { countryName: 'Canada', timeZone: 'America/Toronto', utcOffsetLabel: 'UTC-5' },
  MX: { countryName: 'Mexico', timeZone: 'America/Mexico_City', utcOffsetLabel: 'UTC-6' },
  BR: { countryName: 'Brazil', timeZone: 'America/Sao_Paulo', utcOffsetLabel: 'UTC-3' },
  AR: { countryName: 'Argentina', timeZone: 'America/Argentina/Buenos_Aires', utcOffsetLabel: 'UTC-3' },
  MY: { countryName: 'Malaysia', timeZone: 'Asia/Kuala_Lumpur', utcOffsetLabel: 'UTC+8' },
  ID: { countryName: 'Indonesia', timeZone: 'Asia/Jakarta', utcOffsetLabel: 'UTC+7' },
  SG: { countryName: 'Singapore', timeZone: 'Asia/Singapore', utcOffsetLabel: 'UTC+8' },
  TH: { countryName: 'Thailand', timeZone: 'Asia/Bangkok', utcOffsetLabel: 'UTC+7' },
  JP: { countryName: 'Japan', timeZone: 'Asia/Tokyo', utcOffsetLabel: 'UTC+9' },
  KR: { countryName: 'South Korea', timeZone: 'Asia/Seoul', utcOffsetLabel: 'UTC+9' },
  AU: { countryName: 'Australia', timeZone: 'Australia/Sydney', utcOffsetLabel: 'UTC+11' },
  INTL: { countryName: 'International (UTC)', timeZone: 'UTC', utcOffsetLabel: 'UTC+0' },
};

export const TIMEZONE_PRESETS: TimezonePreset[] = Object.entries(COUNTRY_TIMEZONE_MAP).map(
  ([countryCode, meta]) => ({
    countryCode,
    countryName: meta.countryName,
    timeZone: meta.timeZone,
    utcOffsetLabel: meta.utcOffsetLabel,
  })
);

const TIMEZONE_TO_COUNTRY: Record<string, string> = Object.fromEntries(
  Object.values(COUNTRY_TIMEZONE_MAP).map((m) => [m.timeZone.toLowerCase(), m.countryName])
);

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'timezone-config.json');

export function isValidTimeZone(tz?: string | null): boolean {
  const s = String(tz || '').trim();
  if (!s || s.length > 80) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: s }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function formatDayKeyInTimeZone(dateOrIso: Date | string, timeZone: string): string {
  const d = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso;
  if (Number.isNaN(d.getTime())) return '';
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {
    // Fallback below
  }
  return d.toISOString().slice(0, 10);
}

export function inferCountryFromTimeZone(tz: string): string {
  const clean = String(tz || '').trim().toLowerCase();
  if (TIMEZONE_TO_COUNTRY[clean]) return TIMEZONE_TO_COUNTRY[clean];
  if (clean === 'utc' || clean === 'etc/utc') return 'International (UTC)';
  const parts = tz.split('/');
  return parts[parts.length - 1]?.replace(/_/g, ' ') || 'International';
}

class TimezoneService {
  private config: TimezoneConfig = {
    mode: 'auto',
    defaultTimezone: 'Asia/Dhaka',
    fixedTimezone: 'Asia/Dhaka',
    fixedCountry: 'Bangladesh',
    allowVisitorOverride: true,
    updatedAt: new Date().toISOString(),
  };

  constructor() {
    this.loadConfig();
  }

  private loadConfig(): void {
    try {
      if (!fs.existsSync(CONFIG_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Partial<TimezoneConfig>;
      this.config = {
        mode: raw.mode === 'fixed' ? 'fixed' : 'auto',
        defaultTimezone: isValidTimeZone(raw.defaultTimezone) ? String(raw.defaultTimezone) : 'Asia/Dhaka',
        fixedTimezone: isValidTimeZone(raw.fixedTimezone) ? String(raw.fixedTimezone) : 'Asia/Dhaka',
        fixedCountry: typeof raw.fixedCountry === 'string' && raw.fixedCountry.trim() ? raw.fixedCountry.trim() : 'Bangladesh',
        allowVisitorOverride: raw.allowVisitorOverride !== false,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      };
    } catch {
      // Keep default config
    }
  }

  private saveConfig(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${CONFIG_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), 'utf8');
      fs.renameSync(tmp, CONFIG_PATH);
    } catch {
      // Non-fatal
    }
  }

  getConfig(): TimezoneConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<TimezoneConfig>): TimezoneConfig {
    if (patch.mode === 'auto' || patch.mode === 'fixed') {
      this.config.mode = patch.mode;
    }
    if (patch.defaultTimezone && isValidTimeZone(patch.defaultTimezone)) {
      this.config.defaultTimezone = String(patch.defaultTimezone).trim();
    }
    if (patch.fixedTimezone && isValidTimeZone(patch.fixedTimezone)) {
      this.config.fixedTimezone = String(patch.fixedTimezone).trim();
      if (!patch.fixedCountry) {
        this.config.fixedCountry = inferCountryFromTimeZone(this.config.fixedTimezone);
      }
    }
    if (typeof patch.fixedCountry === 'string' && patch.fixedCountry.trim()) {
      this.config.fixedCountry = patch.fixedCountry.trim().slice(0, 64);
    }
    if (typeof patch.allowVisitorOverride === 'boolean') {
      this.config.allowVisitorOverride = patch.allowVisitorOverride;
    }
    this.config.updatedAt = new Date().toISOString();
    this.saveConfig();
    return this.getConfig();
  }

  resolveForRequest(req?: Request | null, explicitTz?: string | null): {
    mode: TimezoneMode;
    effectiveTimezone: string;
    effectiveCountry: string;
    detectedCountryCode: string | null;
    detectedHeaderTimezone: string | null;
    allowVisitorOverride: boolean;
    utcNow: string;
    localDateKey: string;
    localTimeFormatted: string;
    presets: TimezonePreset[];
  } {
    const rawCountryHeader = req
      ? String(
          req.headers['cf-ipcountry'] ||
            req.headers['x-vercel-ip-country'] ||
            req.headers['x-appengine-country'] ||
            req.headers['x-country-code'] ||
            req.headers['x-country'] ||
            ''
        )
          .trim()
          .toUpperCase()
      : '';

    const detectedCountryCode =
      rawCountryHeader && rawCountryHeader !== 'XX' && rawCountryHeader !== 'T1' && COUNTRY_TIMEZONE_MAP[rawCountryHeader]
        ? rawCountryHeader
        : null;

    const headerTzRaw = req ? String(req.headers['x-timezone'] || '').trim() : '';
    const detectedHeaderTimezone = isValidTimeZone(headerTzRaw) ? headerTzRaw : null;

    const reqTzQuery = explicitTz || (req?.query?.tz ? String(req.query.tz).trim() : '') || (req?.query?.clientTz ? String(req.query.clientTz).trim() : '');

    let effectiveTimezone = this.config.defaultTimezone;
    let effectiveCountry = inferCountryFromTimeZone(effectiveTimezone);

    if (this.config.mode === 'fixed') {
      effectiveTimezone = this.config.fixedTimezone;
      effectiveCountry = this.config.fixedCountry || inferCountryFromTimeZone(effectiveTimezone);
      if (this.config.allowVisitorOverride && reqTzQuery && isValidTimeZone(reqTzQuery)) {
        effectiveTimezone = reqTzQuery;
        effectiveCountry = inferCountryFromTimeZone(reqTzQuery);
      }
    } else {
      // Auto mode: Client explicit/browser timezone -> Proxy Geo-country header -> Default (Asia/Dhaka)
      if (reqTzQuery && isValidTimeZone(reqTzQuery)) {
        effectiveTimezone = reqTzQuery;
        effectiveCountry = inferCountryFromTimeZone(reqTzQuery);
      } else if (detectedHeaderTimezone) {
        effectiveTimezone = detectedHeaderTimezone;
        effectiveCountry = inferCountryFromTimeZone(detectedHeaderTimezone);
      } else if (detectedCountryCode && COUNTRY_TIMEZONE_MAP[detectedCountryCode]) {
        effectiveTimezone = COUNTRY_TIMEZONE_MAP[detectedCountryCode].timeZone;
        effectiveCountry = COUNTRY_TIMEZONE_MAP[detectedCountryCode].countryName;
      }
    }

    const now = new Date();
    const localDateKey = formatDayKeyInTimeZone(now, effectiveTimezone);
    let localTimeFormatted = '';
    try {
      localTimeFormatted = new Intl.DateTimeFormat('en-US', {
        timeZone: effectiveTimezone,
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(now);
    } catch {
      localTimeFormatted = now.toISOString();
    }

    return {
      mode: this.config.mode,
      effectiveTimezone,
      effectiveCountry,
      detectedCountryCode,
      detectedHeaderTimezone,
      allowVisitorOverride: this.config.allowVisitorOverride,
      utcNow: now.toISOString(),
      localDateKey,
      localTimeFormatted,
      presets: TIMEZONE_PRESETS,
    };
  }
}

export const timezoneService = new TimezoneService();
