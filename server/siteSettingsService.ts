import fs from 'node:fs';
import path from 'node:path';
import { assertSafePublicHttpUrl } from './security.ts';

export type PreviewDevicePreset = 'iphone' | 'android' | 'tablet' | 'laptop' | 'tv';

export interface CustomMatchRecord {
  id: string;
  league_slug: string;
  league_name: string;
  home_name: string;
  home_short: string;
  home_color: string;
  home_logo: string;
  away_name: string;
  away_short: string;
  away_color: string;
  away_logo: string;
  kickoff: string;
  status: 'live' | 'upcoming' | 'finished' | 'postponed';
  status_short: string;
  minute: number | null;
  home_score: number | null;
  away_score: number | null;
  venue: string;
  stream_note?: string;
}

export interface MatchOverrideRecord {
  status?: string;
  status_short?: string;
  minute?: number | null;
  home_score?: number | null;
  away_score?: number | null;
  stream_note?: string;
  hidden?: boolean;
}

export interface SiteSettings {
  siteName: string;
  tagline: string;
  announcementEnabled: boolean;
  announcementText: string;
  announcementLink: string;
  defaultTheme: 'dark' | 'light';
  tvFocusModeDefault: boolean;
  defaultPreviewDevice: PreviewDevicePreset;
  showSplitPreviewByDefault: boolean;
  enableLiveTv: boolean;
  enable3dHero: boolean;
  enableMatchTicker: boolean;
  enableStandingsWidget: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  footballSyncIntervalSec: number;
  hiddenLeagueSlugs: string[];
  featuredMatchId: string | null;
  heroMode: 'auto' | 'selected_leagues' | 'manual_matches';
  heroPrioritizeLive: boolean;
  heroLeagueSlugs: string[];
  heroMatchIds: string[];
  heroIntervalSec: number;
  heroMaxSlides: number;
  customMatches: CustomMatchRecord[];
  matchOverrides: Record<string, MatchOverrideRecord>;
  iosAppStoreUrl: string;
  iosTestFlightUrl: string;
  androidPlayStoreUrl: string;
  androidTvApkUrl: string;
  appleTeamId: string;
  androidSha256Fingerprint: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'server/data');
const SETTINGS_PATH = path.join(DATA_DIR, 'site-settings.json');

const DEFAULT_SETTINGS: SiteSettings = {
  siteName: 'GoalLive',
  tagline: 'Live Football Scores, Fixtures & Multi-Source Live TV',
  announcementEnabled: false,
  announcementText: '',
  announcementLink: '',
  defaultTheme: 'dark',
  tvFocusModeDefault: false,
  defaultPreviewDevice: 'iphone',
  showSplitPreviewByDefault: false,
  enableLiveTv: true,
  enable3dHero: true,
  enableMatchTicker: true,
  enableStandingsWidget: true,
  maintenanceMode: false,
  maintenanceMessage: 'GoalLive is currently undergoing scheduled maintenance. Please check back shortly.',
  footballSyncIntervalSec: 45,
  hiddenLeagueSlugs: [],
  featuredMatchId: null,
  heroMode: 'auto',
  heroPrioritizeLive: true,
  heroLeagueSlugs: ['premier-league', 'laliga', 'champions-league', 'bundesliga', 'serie-a', 'ligue-1'],
  heroMatchIds: [],
  heroIntervalSec: 5,
  heroMaxSlides: 8,
  customMatches: [],
  matchOverrides: {},
  iosAppStoreUrl: '',
  iosTestFlightUrl: '',
  androidPlayStoreUrl: '',
  androidTvApkUrl: '',
  appleTeamId: '',
  androidSha256Fingerprint: '',
  updatedAt: new Date().toISOString(),
};

function sanitizeInternalOrPublicLink(raw: string): Promise<string> {
  const trimmed = raw.trim();
  if (!trimmed) return Promise.resolve('');
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return Promise.resolve(trimmed.slice(0, 300));
  }
  return assertSafePublicHttpUrl(trimmed).then((u) => u.toString());
}

async function sanitizeOptionalHttpUrl(raw: string): Promise<string> {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const safe = await assertSafePublicHttpUrl(trimmed);
  return safe.toString();
}

function shortCode(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}${(words[2]?.[0] || words[1][1] || '')}`.toUpperCase().slice(0, 3);
  }
  return name.slice(0, 3).toUpperCase() || 'CLB';
}

class SiteSettingsService {
  private settings: SiteSettings;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this.settings = this.load();
  }

  private load(): SiteSettings {
    try {
      if (fs.existsSync(SETTINGS_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          hiddenLeagueSlugs: Array.isArray(parsed?.hiddenLeagueSlugs) ? parsed.hiddenLeagueSlugs : [],
          heroMode:
            parsed?.heroMode === 'selected_leagues' || parsed?.heroMode === 'manual_matches'
              ? parsed.heroMode
              : 'auto',
          heroPrioritizeLive:
            typeof parsed?.heroPrioritizeLive === 'boolean' ? parsed.heroPrioritizeLive : true,
          heroLeagueSlugs: Array.isArray(parsed?.heroLeagueSlugs)
            ? parsed.heroLeagueSlugs
            : [...DEFAULT_SETTINGS.heroLeagueSlugs],
          heroMatchIds: Array.isArray(parsed?.heroMatchIds) ? parsed.heroMatchIds : [],
          heroIntervalSec:
            typeof parsed?.heroIntervalSec === 'number' && Number.isFinite(parsed.heroIntervalSec)
              ? Math.min(Math.max(Math.round(parsed.heroIntervalSec), 3), 20)
              : 5,
          heroMaxSlides:
            typeof parsed?.heroMaxSlides === 'number' && Number.isFinite(parsed.heroMaxSlides)
              ? Math.min(Math.max(Math.round(parsed.heroMaxSlides), 1), 15)
              : 8,
          customMatches: Array.isArray(parsed?.customMatches) ? parsed.customMatches : [],
          matchOverrides:
            parsed?.matchOverrides && typeof parsed.matchOverrides === 'object' ? parsed.matchOverrides : {},
        };
      }
    } catch {
      // Fallback to default settings
    }
    this.persist(DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS };
  }

  private persist(next: SiteSettings): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${SETTINGS_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, SETTINGS_PATH);
  }

  getSettings(): SiteSettings {
    return {
      ...this.settings,
      hiddenLeagueSlugs: [...this.settings.hiddenLeagueSlugs],
      heroLeagueSlugs: [...this.settings.heroLeagueSlugs],
      heroMatchIds: [...this.settings.heroMatchIds],
      customMatches: this.settings.customMatches.map((m) => ({ ...m })),
      matchOverrides: { ...this.settings.matchOverrides },
    };
  }

  getPublicSettings() {
    const s = this.settings;
    return {
      siteName: s.siteName,
      tagline: s.tagline,
      announcementEnabled: s.announcementEnabled,
      announcementText: s.announcementText,
      announcementLink: s.announcementLink,
      defaultTheme: s.defaultTheme,
      tvFocusModeDefault: s.tvFocusModeDefault,
      defaultPreviewDevice: s.defaultPreviewDevice,
      showSplitPreviewByDefault: s.showSplitPreviewByDefault,
      enableLiveTv: s.enableLiveTv,
      enable3dHero: s.enable3dHero,
      enableMatchTicker: s.enableMatchTicker,
      enableStandingsWidget: s.enableStandingsWidget,
      maintenanceMode: s.maintenanceMode,
      maintenanceMessage: s.maintenanceMessage,
      footballSyncIntervalSec: s.footballSyncIntervalSec,
      hiddenLeagueSlugs: [...s.hiddenLeagueSlugs],
      featuredMatchId: s.featuredMatchId,
      heroMode: s.heroMode,
      heroPrioritizeLive: s.heroPrioritizeLive,
      heroLeagueSlugs: [...s.heroLeagueSlugs],
      heroMatchIds: [...s.heroMatchIds],
      heroIntervalSec: s.heroIntervalSec,
      heroMaxSlides: s.heroMaxSlides,
      iosAppStoreUrl: s.iosAppStoreUrl,
      iosTestFlightUrl: s.iosTestFlightUrl,
      androidPlayStoreUrl: s.androidPlayStoreUrl,
      androidTvApkUrl: s.androidTvApkUrl,
      updatedAt: s.updatedAt,
    };
  }

  async updateSettings(patch: Partial<SiteSettings>): Promise<SiteSettings> {
    const allowedDevices: PreviewDevicePreset[] = ['iphone', 'android', 'tablet', 'laptop', 'tv'];

    const announcementLink =
      typeof patch.announcementLink === 'string'
        ? await sanitizeInternalOrPublicLink(patch.announcementLink)
        : this.settings.announcementLink;

    const iosAppStoreUrl =
      typeof patch.iosAppStoreUrl === 'string'
        ? await sanitizeOptionalHttpUrl(patch.iosAppStoreUrl)
        : this.settings.iosAppStoreUrl;

    const iosTestFlightUrl =
      typeof patch.iosTestFlightUrl === 'string'
        ? await sanitizeOptionalHttpUrl(patch.iosTestFlightUrl)
        : this.settings.iosTestFlightUrl;

    const androidPlayStoreUrl =
      typeof patch.androidPlayStoreUrl === 'string'
        ? await sanitizeOptionalHttpUrl(patch.androidPlayStoreUrl)
        : this.settings.androidPlayStoreUrl;

    const androidTvApkUrl =
      typeof patch.androidTvApkUrl === 'string'
        ? await sanitizeOptionalHttpUrl(patch.androidTvApkUrl)
        : this.settings.androidTvApkUrl;

    const syncInterval =
      typeof patch.footballSyncIntervalSec === 'number' && Number.isFinite(patch.footballSyncIntervalSec)
        ? Math.min(Math.max(Math.round(patch.footballSyncIntervalSec), 15), 600)
        : this.settings.footballSyncIntervalSec;

    const next: SiteSettings = {
      ...this.settings,
      siteName:
        typeof patch.siteName === 'string' && patch.siteName.trim()
          ? patch.siteName.trim().slice(0, 48)
          : this.settings.siteName,
      tagline:
        typeof patch.tagline === 'string'
          ? patch.tagline.trim().slice(0, 140)
          : this.settings.tagline,
      announcementEnabled:
        typeof patch.announcementEnabled === 'boolean' ? patch.announcementEnabled : this.settings.announcementEnabled,
      announcementText:
        typeof patch.announcementText === 'string'
          ? patch.announcementText.trim().slice(0, 220)
          : this.settings.announcementText,
      announcementLink,
      defaultTheme:
        patch.defaultTheme === 'light' || patch.defaultTheme === 'dark'
          ? patch.defaultTheme
          : this.settings.defaultTheme,
      tvFocusModeDefault:
        typeof patch.tvFocusModeDefault === 'boolean' ? patch.tvFocusModeDefault : this.settings.tvFocusModeDefault,
      defaultPreviewDevice:
        patch.defaultPreviewDevice && allowedDevices.includes(patch.defaultPreviewDevice)
          ? patch.defaultPreviewDevice
          : this.settings.defaultPreviewDevice,
      showSplitPreviewByDefault:
        typeof patch.showSplitPreviewByDefault === 'boolean'
          ? patch.showSplitPreviewByDefault
          : this.settings.showSplitPreviewByDefault,
      enableLiveTv: typeof patch.enableLiveTv === 'boolean' ? patch.enableLiveTv : this.settings.enableLiveTv,
      enable3dHero: typeof patch.enable3dHero === 'boolean' ? patch.enable3dHero : this.settings.enable3dHero,
      enableMatchTicker:
        typeof patch.enableMatchTicker === 'boolean' ? patch.enableMatchTicker : this.settings.enableMatchTicker,
      enableStandingsWidget:
        typeof patch.enableStandingsWidget === 'boolean'
          ? patch.enableStandingsWidget
          : this.settings.enableStandingsWidget,
      maintenanceMode:
        typeof patch.maintenanceMode === 'boolean' ? patch.maintenanceMode : this.settings.maintenanceMode,
      maintenanceMessage:
        typeof patch.maintenanceMessage === 'string' && patch.maintenanceMessage.trim()
          ? patch.maintenanceMessage.trim().slice(0, 260)
          : this.settings.maintenanceMessage,
      footballSyncIntervalSec: syncInterval,
      hiddenLeagueSlugs: Array.isArray(patch.hiddenLeagueSlugs)
        ? patch.hiddenLeagueSlugs
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim())
            .slice(0, 120)
        : this.settings.hiddenLeagueSlugs,
      featuredMatchId:
        patch.featuredMatchId === null
          ? null
          : typeof patch.featuredMatchId === 'string'
          ? patch.featuredMatchId.trim() || null
          : this.settings.featuredMatchId,
      heroMode:
        patch.heroMode === 'auto' || patch.heroMode === 'selected_leagues' || patch.heroMode === 'manual_matches'
          ? patch.heroMode
          : this.settings.heroMode,
      heroPrioritizeLive:
        typeof patch.heroPrioritizeLive === 'boolean' ? patch.heroPrioritizeLive : this.settings.heroPrioritizeLive,
      heroLeagueSlugs: Array.isArray(patch.heroLeagueSlugs)
        ? patch.heroLeagueSlugs
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim())
            .slice(0, 40)
        : this.settings.heroLeagueSlugs,
      heroMatchIds: Array.isArray(patch.heroMatchIds)
        ? patch.heroMatchIds
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim())
            .slice(0, 20)
        : this.settings.heroMatchIds,
      heroIntervalSec:
        typeof patch.heroIntervalSec === 'number' && Number.isFinite(patch.heroIntervalSec)
          ? Math.min(Math.max(Math.round(patch.heroIntervalSec), 3), 20)
          : this.settings.heroIntervalSec,
      heroMaxSlides:
        typeof patch.heroMaxSlides === 'number' && Number.isFinite(patch.heroMaxSlides)
          ? Math.min(Math.max(Math.round(patch.heroMaxSlides), 1), 15)
          : this.settings.heroMaxSlides,
      iosAppStoreUrl,
      iosTestFlightUrl,
      androidPlayStoreUrl,
      androidTvApkUrl,
      appleTeamId:
        typeof patch.appleTeamId === 'string'
          ? patch.appleTeamId.trim().replace(/[^A-Za-z0-9]/g, '').slice(0, 16)
          : this.settings.appleTeamId,
      androidSha256Fingerprint:
        typeof patch.androidSha256Fingerprint === 'string'
          ? patch.androidSha256Fingerprint.trim().slice(0, 120)
          : this.settings.androidSha256Fingerprint,
      updatedAt: new Date().toISOString(),
    };

    this.settings = next;
    this.persist(next);
    return this.getSettings();
  }

  upsertCustomMatch(input: Partial<CustomMatchRecord>): CustomMatchRecord {
    const homeName = (input.home_name || '').trim();
    const awayName = (input.away_name || '').trim();
    if (!homeName || !awayName) {
      throw new Error('Home and Away team names are required');
    }
    const id =
      typeof input.id === 'string' && input.id.trim().startsWith('custom-')
        ? input.id.trim()
        : `custom-${Date.now()}`;
    const leagueSlug = (input.league_slug || 'custom-cup').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'custom-cup';
    const leagueName = (input.league_name || 'Featured Match').trim().slice(0, 64);

    const status =
      input.status === 'live' || input.status === 'finished' || input.status === 'postponed'
        ? input.status
        : 'upcoming';

    const defaultShort =
      status === 'live' ? '1H' : status === 'finished' ? 'FT' : status === 'postponed' ? 'PST' : 'NS';

    const record: CustomMatchRecord = {
      id,
      league_slug: leagueSlug,
      league_name: leagueName,
      home_name: homeName.slice(0, 60),
      home_short: (input.home_short || shortCode(homeName)).trim().toUpperCase().slice(0, 5),
      home_color: typeof input.home_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.home_color) ? input.home_color : '#DFFF00',
      home_logo: '',
      away_name: awayName.slice(0, 60),
      away_short: (input.away_short || shortCode(awayName)).trim().toUpperCase().slice(0, 5),
      away_color: typeof input.away_color === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.away_color) ? input.away_color : '#38BDF8',
      away_logo: '',
      kickoff:
        typeof input.kickoff === 'string' && !Number.isNaN(Date.parse(input.kickoff))
          ? new Date(input.kickoff).toISOString()
          : new Date().toISOString(),
      status,
      status_short: (input.status_short || defaultShort).trim().toUpperCase().slice(0, 6),
      minute: typeof input.minute === 'number' && Number.isFinite(input.minute) ? Math.min(Math.max(Math.round(input.minute), 0), 130) : null,
      home_score:
        input.home_score !== null && input.home_score !== undefined && Number.isFinite(Number(input.home_score))
          ? Math.max(0, Math.round(Number(input.home_score)))
          : null,
      away_score:
        input.away_score !== null && input.away_score !== undefined && Number.isFinite(Number(input.away_score))
          ? Math.max(0, Math.round(Number(input.away_score)))
          : null,
      venue: (input.venue || 'National Stadium').trim().slice(0, 80),
      stream_note: (input.stream_note || 'Admin Published Match').trim().slice(0, 80),
    };

    const nextMatches = [record, ...this.settings.customMatches.filter((m) => m.id !== id)].slice(0, 100);
    this.settings = {
      ...this.settings,
      customMatches: nextMatches,
      updatedAt: new Date().toISOString(),
    };
    this.persist(this.settings);
    return record;
  }

  deleteCustomMatch(id: string): boolean {
    const before = this.settings.customMatches.length;
    const nextMatches = this.settings.customMatches.filter((m) => m.id !== id);
    if (nextMatches.length === before) return false;
    const nextFeatured = this.settings.featuredMatchId === id ? null : this.settings.featuredMatchId;
    this.settings = {
      ...this.settings,
      customMatches: nextMatches,
      featuredMatchId: nextFeatured,
      updatedAt: new Date().toISOString(),
    };
    this.persist(this.settings);
    return true;
  }

  setMatchOverride(matchId: string, override: MatchOverrideRecord | null): SiteSettings {
    const nextOverrides = { ...this.settings.matchOverrides };
    if (!override) {
      delete nextOverrides[matchId];
    } else {
      const cleaned: MatchOverrideRecord = {};
      if (typeof override.status === 'string' && override.status.trim()) cleaned.status = override.status.trim();
      if (typeof override.status_short === 'string' && override.status_short.trim()) {
        cleaned.status_short = override.status_short.trim().toUpperCase().slice(0, 6);
      }
      if (override.minute !== undefined) {
        cleaned.minute =
          override.minute === null
            ? null
            : Math.min(Math.max(Math.round(Number(override.minute)), 0), 130);
      }
      if (override.home_score !== undefined) {
        cleaned.home_score =
          override.home_score === null ? null : Math.max(0, Math.round(Number(override.home_score)));
      }
      if (override.away_score !== undefined) {
        cleaned.away_score =
          override.away_score === null ? null : Math.max(0, Math.round(Number(override.away_score)));
      }
      if (typeof override.stream_note === 'string') {
        cleaned.stream_note = override.stream_note.trim().slice(0, 80);
      }
      if (typeof override.hidden === 'boolean') {
        cleaned.hidden = override.hidden;
      }
      nextOverrides[matchId] = cleaned;
    }

    this.settings = {
      ...this.settings,
      matchOverrides: nextOverrides,
      updatedAt: new Date().toISOString(),
    };
    this.persist(this.settings);
    return this.getSettings();
  }
}

export const siteSettingsService = new SiteSettingsService();
