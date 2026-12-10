import fs from 'node:fs';
import path from 'node:path';
import { footballSourcesService } from './footballSourcesService.ts';
import { footballMediaService } from './footballMediaService.ts';
import { goalLiveService, type MatchItem } from './goalliveService.ts';

export type TrackerEventType =
  | 'goal'
  | 'yellow_card'
  | 'red_card'
  | 'corner'
  | 'dangerous_attack'
  | 'shot'
  | 'var'
  | 'free_kick'
  | 'half_time'
  | 'full_time'
  | 'kickoff';

export interface TrackedPlayerDot {
  id: string;
  number: number;
  name: string;
  shortName: string;
  side: 'home' | 'away';
  x: number; // 0..100 (left goal = 0, right goal = 100)
  y: number; // 0..100 (top touchline = 0, bottom touchline = 100)
  role: 'GK' | 'DEF' | 'MID' | 'FWD';
  isGoalkeeper: boolean;
  hasBall: boolean;
}

export interface TrackerActiveEvent {
  id: string;
  type: TrackerEventType;
  title: string;
  subtitle: string;
  side: 'home' | 'away' | 'neutral';
  player?: string;
  minute?: number | null;
  scoreLine?: string;
  timestamp: string;
  expiresAt: number;
}

export interface TrackingFrame {
  matchId: string;
  timestamp: string;
  source: 'live-engine' | 'external-telemetry' | 'admin-override';
  enabled: boolean;
  status: 'live' | 'upcoming' | 'finished';
  statusShort: string;
  periodLabel: string;
  clockDisplay: string;
  minute: number | null;
  home: {
    name: string;
    short: string;
    color: string;
    textColor: string;
    gkColor: string;
    formation: string;
    score: number | null;
  };
  away: {
    name: string;
    short: string;
    color: string;
    textColor: string;
    gkColor: string;
    formation: string;
    score: number | null;
  };
  possession: {
    side: 'home' | 'away';
    teamName: string;
    teamShort: string;
    color: string;
    pctHome: number;
    pctAway: number;
    zone: 'defensive' | 'midfield' | 'attacking' | 'box';
    actionLabel: string;
  };
  ball: {
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    trail: Array<{ x: number; y: number }>;
    inFlight: boolean;
  };
  activePlayer: TrackedPlayerDot | null;
  players: TrackedPlayerDot[];
  activeEvent: TrackerActiveEvent | null;
  stats: {
    possessionHome: number;
    possessionAway: number;
    shotsHome: number;
    shotsAway: number;
    onTargetHome: number;
    onTargetAway: number;
    cornersHome: number;
    cornersAway: number;
    dangerousAttacksHome: number;
    dangerousAttacksAway: number;
  };
  viewers: number;
  showPlayerNames: boolean;
  showBallTrail: boolean;
}

export interface TrackerConfig {
  enabled: boolean;
  tickIntervalMs: number; // 500..3000, default 1000
  showPlayerNames: boolean;
  showBallTrail: boolean;
  disabledMatchIds: string[];
  updatedAt: string;
}

export interface ExternalTelemetryPayload {
  ball?: { x: number; y: number };
  possessionSide?: 'home' | 'away';
  activePlayerName?: string;
  activePlayerNumber?: number;
  players?: Array<{
    number: number;
    name?: string;
    side: 'home' | 'away';
    x: number;
    y: number;
    isGoalkeeper?: boolean;
  }>;
  event?: {
    type: TrackerEventType;
    title?: string;
    subtitle?: string;
    side?: 'home' | 'away' | 'neutral';
    player?: string;
    minute?: number | null;
  };
  stats?: Partial<TrackingFrame['stats']>;
}

interface RosterSlot {
  id: string;
  number: number;
  name: string;
  shortName: string;
  role: 'GK' | 'DEF' | 'MID' | 'FWD';
  isGoalkeeper: boolean;
  baseX: number; // home attacking L->R normalized 0..100
  baseY: number;
}

interface MatchTrackerSession {
  matchId: string;
  tick: number;
  homeFormation: string;
  awayFormation: string;
  homeColor: string;
  awayColor: string;
  homeRoster: RosterSlot[];
  awayRoster: RosterSlot[];
  rosterHydratedAt: number;
  stats: TrackingFrame['stats'];
  possessionSide: 'home' | 'away';
  carrierIdx: number; // 0..10 inside possession side
  ballX: number;
  ballY: number;
  prevBallX: number;
  prevBallY: number;
  trail: Array<{ x: number; y: number }>;
  attackMomentum: number; // -1..+1 (-1 away attacking left, +1 home attacking right)
  lastHomeScore: number | null;
  lastAwayScore: number | null;
  lastEventCount: number;
  activeEvent: TrackerActiveEvent | null;
  externalOverrideUntil: number;
  externalFramePatch: ExternalTelemetryPayload | null;
  lastFrame: TrackingFrame | null;
  lastTouchedAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'tracker-config.json');

const FORMATION_TEMPLATES: Record<string, Array<{ role: 'GK' | 'DEF' | 'MID' | 'FWD'; x: number; y: number }>> = {
  '4-3-3': [
    { role: 'GK', x: 6, y: 50 },
    { role: 'DEF', x: 22, y: 15 },
    { role: 'DEF', x: 20, y: 38 },
    { role: 'DEF', x: 20, y: 62 },
    { role: 'DEF', x: 22, y: 85 },
    { role: 'MID', x: 39, y: 26 },
    { role: 'MID', x: 35, y: 50 },
    { role: 'MID', x: 39, y: 74 },
    { role: 'FWD', x: 56, y: 18 },
    { role: 'FWD', x: 60, y: 50 },
    { role: 'FWD', x: 56, y: 82 },
  ],
  '4-2-3-1': [
    { role: 'GK', x: 6, y: 50 },
    { role: 'DEF', x: 22, y: 14 },
    { role: 'DEF', x: 19, y: 38 },
    { role: 'DEF', x: 19, y: 62 },
    { role: 'DEF', x: 22, y: 86 },
    { role: 'MID', x: 34, y: 37 },
    { role: 'MID', x: 34, y: 63 },
    { role: 'MID', x: 49, y: 18 },
    { role: 'MID', x: 48, y: 50 },
    { role: 'MID', x: 49, y: 82 },
    { role: 'FWD', x: 62, y: 50 },
  ],
  '4-4-2': [
    { role: 'GK', x: 6, y: 50 },
    { role: 'DEF', x: 22, y: 14 },
    { role: 'DEF', x: 19, y: 38 },
    { role: 'DEF', x: 19, y: 62 },
    { role: 'DEF', x: 22, y: 86 },
    { role: 'MID', x: 40, y: 15 },
    { role: 'MID', x: 38, y: 39 },
    { role: 'MID', x: 38, y: 61 },
    { role: 'MID', x: 40, y: 85 },
    { role: 'FWD', x: 58, y: 37 },
    { role: 'FWD', x: 58, y: 63 },
  ],
  '3-5-2': [
    { role: 'GK', x: 6, y: 50 },
    { role: 'DEF', x: 20, y: 24 },
    { role: 'DEF', x: 18, y: 50 },
    { role: 'DEF', x: 20, y: 76 },
    { role: 'MID', x: 39, y: 12 },
    { role: 'MID', x: 36, y: 34 },
    { role: 'MID', x: 34, y: 50 },
    { role: 'MID', x: 36, y: 66 },
    { role: 'MID', x: 39, y: 88 },
    { role: 'FWD', x: 58, y: 36 },
    { role: 'FWD', x: 58, y: 64 },
  ],
  '3-4-3': [
    { role: 'GK', x: 6, y: 50 },
    { role: 'DEF', x: 20, y: 24 },
    { role: 'DEF', x: 18, y: 50 },
    { role: 'DEF', x: 20, y: 76 },
    { role: 'MID', x: 39, y: 14 },
    { role: 'MID', x: 37, y: 40 },
    { role: 'MID', x: 37, y: 60 },
    { role: 'MID', x: 39, y: 86 },
    { role: 'FWD', x: 56, y: 19 },
    { role: 'FWD', x: 61, y: 50 },
    { role: 'FWD', x: 56, y: 81 },
  ],
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function formatPitchPlayerName(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return clean.slice(0, 18);
  const firstInitial = parts[0].charAt(0).toUpperCase();
  const last = parts.slice(1).join(' ');
  const combined = `${firstInitial}. ${last}`;
  return combined.length > 22 ? `${firstInitial}. ${parts[parts.length - 1].slice(0, 18)}` : combined;
}

function normalizeHexColor(hex?: string | null, fallback = '#DC2626'): string {
  const raw = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toUpperCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toUpperCase();
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex, '#222222').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function getColorLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function colorsTooClose(hexA: string, hexB: string): boolean {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const dist = Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
  return dist < 95;
}

function avoidTurfGreen(hex: string, fallback: string): string {
  const [r, g, b] = hexToRgb(hex);
  // If color blends into bright lime/grass turf, deepen or shift cleanly
  if (g > 135 && g > r * 1.25 && g > b * 1.25) {
    return fallback;
  }
  return hex;
}

function resolveKitPair(
  homeRaw?: string | null,
  awayRaw?: string | null,
  homeAltRaw?: string | null,
  awayAltRaw?: string | null
): { homeColor: string; awayColor: string; homeText: string; awayText: string } {
  let homeColor = avoidTurfGreen(normalizeHexColor(homeRaw, '#DC2626'), '#14532D');
  let awayColor = avoidTurfGreen(normalizeHexColor(awayRaw, '#18181B'), '#1E3A8A');

  if (colorsTooClose(homeColor, awayColor)) {
    const awayAlt = awayAltRaw ? avoidTurfGreen(normalizeHexColor(awayAltRaw, '#FFFFFF'), '#1E3A8A') : '';
    const homeAlt = homeAltRaw ? avoidTurfGreen(normalizeHexColor(homeAltRaw, '#DC2626'), '#991B1B') : '';
    if (awayAlt && !colorsTooClose(homeColor, awayAlt)) {
      awayColor = awayAlt;
    } else if (homeAlt && !colorsTooClose(homeAlt, awayColor)) {
      homeColor = homeAlt;
    } else {
      awayColor = getColorLuminance(homeColor) > 0.52 ? '#18181B' : '#F8FAFC';
    }
  }

  return {
    homeColor,
    awayColor,
    homeText: getColorLuminance(homeColor) > 0.58 ? '#0F172A' : '#FFFFFF',
    awayText: getColorLuminance(awayColor) > 0.58 ? '#0F172A' : '#FFFFFF',
  };
}

function buildDefaultRoster(
  side: 'home' | 'away',
  teamShort: string,
  formationKey: string,
  namedPlayers: Array<{ name: string; number?: number; role?: 'GK' | 'DEF' | 'MID' | 'FWD' }> = []
): RosterSlot[] {
  const tpl = FORMATION_TEMPLATES[formationKey] || FORMATION_TEMPLATES['4-2-3-1'];
  const defaultNums = [1, 2, 4, 5, 3, 6, 8, 7, 10, 11, 9];

  // Partition provided real players by role when available
  const gkPool = namedPlayers.filter((p) => p.role === 'GK');
  const defPool = namedPlayers.filter((p) => p.role === 'DEF');
  const midPool = namedPlayers.filter((p) => p.role === 'MID');
  const fwdPool = namedPlayers.filter((p) => p.role === 'FWD');
  const anyPool = [...namedPlayers];
  const used = new Set<string>();

  const pickPlayer = (role: 'GK' | 'DEF' | 'MID' | 'FWD') => {
    const bucket = role === 'GK' ? gkPool : role === 'DEF' ? defPool : role === 'MID' ? midPool : fwdPool;
    for (const p of [...bucket, ...anyPool]) {
      const k = `${p.name}:${p.number ?? ''}`;
      if (!used.has(k)) {
        used.add(k);
        return p;
      }
    }
    return null;
  };

  return tpl.map((slot, idx) => {
    const picked = pickPlayer(slot.role);
    const num = picked?.number && picked.number > 0 ? picked.number : defaultNums[idx] || idx + 1;
    const fullName = picked?.name || `${teamShort} #${num}`;
    const shortName = picked?.name ? formatPitchPlayerName(picked.name) : `${teamShort} #${num}`;
    return {
      id: `${side}-${idx}-${num}`,
      number: num,
      name: fullName,
      shortName,
      role: slot.role,
      isGoalkeeper: slot.role === 'GK',
      baseX: slot.x,
      baseY: slot.y,
    };
  });
}

function mapEspnPositionRole(posRaw: string): 'GK' | 'DEF' | 'MID' | 'FWD' {
  const p = String(posRaw || '').toUpperCase();
  if (p === 'G' || p === 'GK' || p.includes('GOAL')) return 'GK';
  if (p.includes('D') || p.includes('BACK') || p === 'CB' || p === 'LB' || p === 'RB' || p === 'WB') return 'DEF';
  if (p.includes('F') || p.includes('STRIK') || p.includes('WING') || p === 'ST' || p === 'CF' || p === 'LW' || p === 'RW') return 'FWD';
  return 'MID';
}

function formatPeriodAndClock(match: MatchItem): { periodLabel: string; clockDisplay: string; status: 'live' | 'upcoming' | 'finished' } {
  const st = (match.status_short || '').toUpperCase();
  if (['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes(st) || match.status === 'finished') {
    return { periodLabel: st === 'AET' ? 'AET' : st === 'PEN' ? 'PEN' : 'FT', clockDisplay: st || 'FT', status: 'finished' };
  }
  const isLive =
    match.status === 'live' ||
    ['1H', '2H', 'HT', 'ET', 'P', 'LIVE', 'IN_PLAY'].includes(st) ||
    /^\d+(\+\d+)?'?$/.test(st);
  if (!isLive) {
    return { periodLabel: 'PRE', clockDisplay: 'PRE', status: 'upcoming' };
  }
  if (st === 'HT') {
    return { periodLabel: 'HT', clockDisplay: '45:00', status: 'live' };
  }
  const syncedMs = match.clock_synced_at ? Date.parse(match.clock_synced_at) : NaN;
  const elapsedSec = Number.isFinite(syncedMs) ? clamp(Math.floor((Date.now() - syncedMs) / 1000), 0, 59) : 0;
  const baseMin = match.minute ?? (typeof match.clock_seconds === 'number' ? Math.floor(match.clock_seconds / 60) : 1);
  const rawSec = typeof match.clock_seconds === 'number' ? (match.clock_seconds % 60) + elapsedSec : elapsedSec;
  const min = baseMin + Math.floor(rawSec / 60);
  const sec = rawSec % 60;
  const pad = (v: number) => String(Math.max(0, v)).padStart(2, '0');
  const periodLabel =
    st === 'ET' || min > 90
      ? 'ET'
      : st === '2H' || min >= 46
      ? '2nd'
      : '1st';
  const clockDisplay =
    match.added_time && match.added_time > 0
      ? `${baseMin}+${match.added_time}:${pad(sec)}`
      : `${pad(min)}:${pad(sec)}`;
  return { periodLabel, clockDisplay, status: 'live' };
}

class BallTrackingService {
  private sessions = new Map<string, MatchTrackerSession>();
  private viewersByMatch = new Map<string, number>();
  private config: TrackerConfig = {
    enabled: true,
    tickIntervalMs: 1000,
    showPlayerNames: true,
    showBallTrail: true,
    disabledMatchIds: [],
    updatedAt: new Date().toISOString(),
  };

  constructor() {
    this.loadConfig();
    // Periodically clean up idle tracking sessions with 0 viewers
    setInterval(() => {
      const cutoff = Date.now() - 10 * 60_000;
      for (const [id, sess] of this.sessions.entries()) {
        if ((this.viewersByMatch.get(id) || 0) === 0 && sess.lastTouchedAt < cutoff) {
          this.sessions.delete(id);
        }
      }
    }, 60_000);
  }

  private loadConfig(): void {
    try {
      if (!fs.existsSync(CONFIG_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Partial<TrackerConfig>;
      this.config = {
        enabled: raw.enabled !== false,
        tickIntervalMs: clamp(Number(raw.tickIntervalMs ?? 1000) || 1000, 500, 3000),
        showPlayerNames: raw.showPlayerNames !== false,
        showBallTrail: raw.showBallTrail !== false,
        disabledMatchIds: Array.isArray(raw.disabledMatchIds) ? raw.disabledMatchIds.map(String) : [],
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

  getConfig(): TrackerConfig {
    return {
      ...this.config,
      disabledMatchIds: [...this.config.disabledMatchIds],
    };
  }

  updateConfig(patch: Partial<TrackerConfig>): TrackerConfig {
    if (typeof patch.enabled === 'boolean') this.config.enabled = patch.enabled;
    if (patch.tickIntervalMs !== undefined) {
      this.config.tickIntervalMs = clamp(Math.round(Number(patch.tickIntervalMs) || 1000), 500, 3000);
    }
    if (typeof patch.showPlayerNames === 'boolean') this.config.showPlayerNames = patch.showPlayerNames;
    if (typeof patch.showBallTrail === 'boolean') this.config.showBallTrail = patch.showBallTrail;
    if (Array.isArray(patch.disabledMatchIds)) {
      this.config.disabledMatchIds = Array.from(new Set(patch.disabledMatchIds.map(String).filter(Boolean)));
    }
    this.config.updatedAt = new Date().toISOString();
    this.saveConfig();
    return this.getConfig();
  }

  isEnabledForMatch(matchId: string): boolean {
    if (!this.config.enabled) return false;
    return !this.config.disabledMatchIds.includes(matchId);
  }

  addViewer(matchId: string): number {
    const next = (this.viewersByMatch.get(matchId) || 0) + 1;
    this.viewersByMatch.set(matchId, next);
    return next;
  }

  removeViewer(matchId: string): number {
    const next = Math.max(0, (this.viewersByMatch.get(matchId) || 0) - 1);
    if (next === 0) this.viewersByMatch.delete(matchId);
    else this.viewersByMatch.set(matchId, next);
    return next;
  }

  private async hydrateSessionFromRealData(session: MatchTrackerSession, match: MatchItem): Promise<void> {
    const now = Date.now();
    // Refresh ESPN summary at most every 16s for live matches, 90s otherwise
    const refreshInterval = match.status === 'live' ? 16_000 : 90_000;
    if (session.rosterHydratedAt > 0 && now - session.rosterHydratedAt < refreshInterval) return;
    session.rosterHydratedAt = now;

    try {
      const summary = await footballSourcesService.fetchEspnMatchSummary(match.espn_league_code, match.espn_event_id);
      if (summary) {
        const rosters = Array.isArray(summary.rosters) ? summary.rosters : [];
        const boxTeams = Array.isArray(summary.boxscore?.teams) ? summary.boxscore.teams : [];

        // Extract real club colors from ESPN summary if present
        const homeComp = summary.header?.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'home');
        const awayComp = summary.header?.competitions?.[0]?.competitors?.find((c: any) => c.homeAway === 'away');
        const kit = resolveKitPair(
          homeComp?.team?.color || match.home_color,
          awayComp?.team?.color || match.away_color,
          homeComp?.team?.alternateColor,
          awayComp?.team?.alternateColor
        );
        session.homeColor = kit.homeColor;
        session.awayColor = kit.awayColor;

        // Extract authentic starting XI & formations
        for (const r of rosters) {
          const isHome = String(r?.homeAway || '').toLowerCase() === 'home';
          const formation = String(r?.formation || '').trim();
          const formKey = FORMATION_TEMPLATES[formation] ? formation : isHome ? session.homeFormation : session.awayFormation;
          const entries = Array.isArray(r?.roster) ? r.roster : [];
          const starters = entries.filter((p: any) => p?.starter === true);
          const pool = (starters.length >= 7 ? starters : entries).slice(0, 11).map((p: any) => ({
            name: String(p?.athlete?.displayName || p?.athlete?.shortName || '').trim(),
            number: Number(p?.jersey) || undefined,
            role: mapEspnPositionRole(p?.position?.abbreviation || p?.position?.displayName || ''),
          }));
          if (pool.length >= 6) {
            if (isHome) {
              session.homeFormation = formKey;
              session.homeRoster = buildDefaultRoster('home', match.home_short, formKey, pool);
            } else {
              session.awayFormation = formKey;
              session.awayRoster = buildDefaultRoster('away', match.away_short, formKey, pool);
            }
          }
        }

        // Extract authentic live match statistics
        const readStat = (teamObj: any, names: string[]): number | null => {
          const list = Array.isArray(teamObj?.statistics) ? teamObj.statistics : [];
          for (const nm of names) {
            const found = list.find((s: any) => String(s?.name || s?.label || '').toLowerCase() === nm.toLowerCase());
            if (found) {
              const val = parseFloat(String(found.displayValue ?? found.value ?? ''));
              if (Number.isFinite(val)) return val;
            }
          }
          return null;
        };

        const homeBox = boxTeams.find((t: any) => String(t?.homeAway || '').toLowerCase() === 'home') || boxTeams[0];
        const awayBox = boxTeams.find((t: any) => String(t?.homeAway || '').toLowerCase() === 'away') || boxTeams[1];
        if (homeBox && awayBox) {
          const possH = readStat(homeBox, ['possessionPct', 'possession']);
          const possA = readStat(awayBox, ['possessionPct', 'possession']);
          const shotsH = readStat(homeBox, ['totalShots', 'shots']);
          const shotsA = readStat(awayBox, ['totalShots', 'shots']);
          const onTargetH = readStat(homeBox, ['shotsOnTarget', 'shotsOnGoal']);
          const onTargetA = readStat(awayBox, ['shotsOnTarget', 'shotsOnGoal']);
          const cornersH = readStat(homeBox, ['wonCorners', 'corners']);
          const cornersA = readStat(awayBox, ['wonCorners', 'corners']);

          if (possH !== null && possA !== null && possH + possA > 0) {
            const normH = Math.round((possH / (possH + possA)) * 100);
            session.stats.possessionHome = clamp(normH, 20, 80);
            session.stats.possessionAway = 100 - session.stats.possessionHome;
          }
          if (shotsH !== null) session.stats.shotsHome = Math.round(shotsH);
          if (shotsA !== null) session.stats.shotsAway = Math.round(shotsA);
          if (onTargetH !== null) session.stats.onTargetHome = Math.round(onTargetH);
          if (onTargetA !== null) session.stats.onTargetAway = Math.round(onTargetA);
          if (cornersH !== null) session.stats.cornersHome = Math.round(cornersH);
          if (cornersA !== null) session.stats.cornersAway = Math.round(cornersA);
          session.stats.dangerousAttacksHome = Math.max(
            session.stats.dangerousAttacksHome,
            session.stats.shotsHome * 3 + session.stats.cornersHome * 2
          );
          session.stats.dangerousAttacksAway = Math.max(
            session.stats.dangerousAttacksAway,
            session.stats.shotsAway * 3 + session.stats.cornersAway * 2
          );
        }
        return;
      }
    } catch {
      // Fall back to club media roster cleanly
    }

    // Secondary authentic roster hydration from footballMediaService if ESPN summary unavailable
    try {
      const [homeClubRoster, awayClubRoster] = await Promise.all([
        footballMediaService.getClubRosterByName(match.home_name).catch(() => []),
        footballMediaService.getClubRosterByName(match.away_name).catch(() => []),
      ]);
      if (homeClubRoster.length >= 6) {
        session.homeRoster = buildDefaultRoster(
          'home',
          match.home_short,
          session.homeFormation,
          homeClubRoster.slice(0, 11).map((p: any) => ({
            name: p.name,
            number: Number(p.jersey || p.number) || undefined,
            role: mapEspnPositionRole(p.position || ''),
          }))
        );
      }
      if (awayClubRoster.length >= 6) {
        session.awayRoster = buildDefaultRoster(
          'away',
          match.away_short,
          session.awayFormation,
          awayClubRoster.slice(0, 11).map((p: any) => ({
            name: p.name,
            number: Number(p.jersey || p.number) || undefined,
            role: mapEspnPositionRole(p.position || ''),
          }))
        );
      }
    } catch {
      // Keep clean numbered positional slots
    }
  }

  private getOrCreateSession(match: MatchItem): MatchTrackerSession {
    let sess = this.sessions.get(match.id);
    if (!sess) {
      const seed = hashSeed(match.id);
      const formations = Object.keys(FORMATION_TEMPLATES);
      const homeForm = formations[seed % formations.length];
      const awayForm = formations[(seed + 2) % formations.length];
      const kit = resolveKitPair(match.home_color, match.away_color);
      sess = {
        matchId: match.id,
        tick: 0,
        homeFormation: homeForm,
        awayFormation: awayForm,
        homeColor: kit.homeColor,
        awayColor: kit.awayColor,
        homeRoster: buildDefaultRoster('home', match.home_short, homeForm),
        awayRoster: buildDefaultRoster('away', match.away_short, awayForm),
        rosterHydratedAt: 0,
        stats: {
          possessionHome: 50,
          possessionAway: 50,
          shotsHome: match.home_score ?? 0,
          shotsAway: match.away_score ?? 0,
          onTargetHome: match.home_score ?? 0,
          onTargetAway: match.away_score ?? 0,
          cornersHome: 0,
          cornersAway: 0,
          dangerousAttacksHome: (match.home_score ?? 0) * 4,
          dangerousAttacksAway: (match.away_score ?? 0) * 4,
        },
        possessionSide: seed % 2 === 0 ? 'home' : 'away',
        carrierIdx: 6,
        ballX: 50,
        ballY: 50,
        prevBallX: 50,
        prevBallY: 50,
        trail: [{ x: 50, y: 50 }],
        attackMomentum: 0,
        lastHomeScore: match.home_score,
        lastAwayScore: match.away_score,
        lastEventCount: Array.isArray(match.events) ? match.events.length : 0,
        activeEvent: null,
        externalOverrideUntil: 0,
        externalFramePatch: null,
        lastFrame: null,
        lastTouchedAt: Date.now(),
      };
      this.sessions.set(match.id, sess);
    }
    sess.lastTouchedAt = Date.now();
    return sess;
  }

  private detectRealMatchEvents(session: MatchTrackerSession, match: MatchItem): void {
    const now = Date.now();
    const scoreLine = `${match.home_score ?? 0} - ${match.away_score ?? 0}`;

    // 1. Real Score Change -> Instant GOAL! event on the pitch!
    if (
      session.lastHomeScore !== null &&
      session.lastAwayScore !== null &&
      match.home_score !== null &&
      match.away_score !== null
    ) {
      if (match.home_score > session.lastHomeScore) {
        const latestGoal = [...(match.events || [])].reverse().find((e) => e.team === 'home' && e.type === 'Goal');
        session.possessionSide = 'home';
        session.ballX = 97;
        session.ballY = 50;
        session.activeEvent = {
          id: `goal-h-${now}`,
          type: 'goal',
          title: `GOAL! ${match.home_name}`,
          subtitle: latestGoal ? `${latestGoal.player} (${latestGoal.minute}') · ${scoreLine}` : `${match.home_short} scores · ${scoreLine}`,
          side: 'home',
          player: latestGoal?.player,
          minute: latestGoal?.minute ?? match.minute,
          scoreLine,
          timestamp: new Date().toISOString(),
          expiresAt: now + 9000,
        };
      } else if (match.away_score > session.lastAwayScore) {
        const latestGoal = [...(match.events || [])].reverse().find((e) => e.team === 'away' && e.type === 'Goal');
        session.possessionSide = 'away';
        session.ballX = 3;
        session.ballY = 50;
        session.activeEvent = {
          id: `goal-a-${now}`,
          type: 'goal',
          title: `GOAL! ${match.away_name}`,
          subtitle: latestGoal ? `${latestGoal.player} (${latestGoal.minute}') · ${scoreLine}` : `${match.away_short} scores · ${scoreLine}`,
          side: 'away',
          player: latestGoal?.player,
          minute: latestGoal?.minute ?? match.minute,
          scoreLine,
          timestamp: new Date().toISOString(),
          expiresAt: now + 9000,
        };
      }
    }
    session.lastHomeScore = match.home_score;
    session.lastAwayScore = match.away_score;

    // 2. Real Card/Key Event added to match.events
    const evs = Array.isArray(match.events) ? match.events : [];
    if (evs.length > session.lastEventCount && !session.activeEvent) {
      const latest = evs[evs.length - 1];
      const detail = `${latest.detail || ''} ${latest.type || ''}`.toLowerCase();
      const side: 'home' | 'away' = latest.team === 'away' ? 'away' : 'home';
      const teamName = side === 'home' ? match.home_name : match.away_name;
      if (detail.includes('red')) {
        session.activeEvent = {
          id: `red-${now}`,
          type: 'red_card',
          title: `RED CARD · ${teamName}`,
          subtitle: `${latest.player} (${latest.minute}')`,
          side,
          player: latest.player,
          minute: latest.minute,
          scoreLine,
          timestamp: new Date().toISOString(),
          expiresAt: now + 7000,
        };
      } else if (detail.includes('yellow')) {
        session.activeEvent = {
          id: `yel-${now}`,
          type: 'yellow_card',
          title: `YELLOW CARD · ${teamName}`,
          subtitle: `${latest.player} (${latest.minute}')`,
          side,
          player: latest.player,
          minute: latest.minute,
          scoreLine,
          timestamp: new Date().toISOString(),
          expiresAt: now + 6000,
        };
      }
    }
    session.lastEventCount = evs.length;

    if (session.activeEvent && now > session.activeEvent.expiresAt) {
      session.activeEvent = null;
    }
  }

  private advanceLivePhysics(session: MatchTrackerSession, match: MatchItem): void {
    const now = Date.now();
    const { status } = formatPeriodAndClock(match);
    const st = (match.status_short || '').toUpperCase();

    if (status !== 'live' || st === 'HT') {
      // Clean resting tactical formation on center spot for HT/FT/PRE
      session.prevBallX = session.ballX;
      session.prevBallY = session.ballY;
      session.ballX = 50;
      session.ballY = 50;
      session.trail = [{ x: 50, y: 50 }];
      session.attackMomentum = 0;
      return;
    }

    session.tick += 1;
    session.prevBallX = session.ballX;
    session.prevBallY = session.ballY;

    // Deterministic-yet-fluid tactical step weighted by REAL match possession & shots
    const possWeightHome = clamp(session.stats.possessionHome / 100, 0.25, 0.75);
    const phase = Math.sin(session.tick * 0.43 + hashSeed(match.id) % 31);
    const turnoverRoll = Math.abs(Math.sin(session.tick * 1.37 + 0.7));

    // Decide whether possession flips (~18% chance per second weighted by real possession stats)
    if (turnoverRoll > 0.83) {
      const targetHomeProb = session.possessionSide === 'home' ? possWeightHome * 0.65 : possWeightHome * 1.15;
      const flipRoll = Math.abs(Math.cos(session.tick * 2.13 + (match.minute ?? 1)));
      const nextSide: 'home' | 'away' = flipRoll < targetHomeProb ? 'home' : 'away';
      if (nextSide !== session.possessionSide) {
        session.possessionSide = nextSide;
        // Pick midfielder/defender nearest to current ball zone
        session.carrierIdx = 2 + (session.tick % 6);
      }
    } else if (session.tick % 2 === 0) {
      // Smooth pass progression along attacking lines (GK -> DEF -> MID -> FWD)
      const currentIdx = session.carrierIdx;
      const forwardBias = phase > -0.25 ? 1 : -1;
      const candidates =
        currentIdx === 0
          ? [1, 2, 3, 4]
          : currentIdx <= 4
          ? [2, 3, 5, 6, 7]
          : currentIdx <= 7
          ? [5, 6, 7, 8, 9, 10]
          : [7, 8, 9, 10, 6];
      const pick = candidates[(session.tick + (forwardBias > 0 ? 1 : 0)) % candidates.length];
      session.carrierIdx = clamp(pick, 0, 10);
    }

    // Shift momentum smoothly toward attacking direction
    const desiredMomentum = session.possessionSide === 'home' ? 0.55 + phase * 0.35 : -(0.55 + phase * 0.35);
    session.attackMomentum = session.attackMomentum * 0.65 + desiredMomentum * 0.35;

    // Calculate ball target from carrier's real tactical position
    const roster = session.possessionSide === 'home' ? session.homeRoster : session.awayRoster;
    const carrier = roster[session.carrierIdx] || roster[6];
    const shiftX = session.attackMomentum * 20;
    const rawCarrierX =
      session.possessionSide === 'home'
        ? clamp(carrier.baseX + shiftX + Math.cos(session.tick * 0.6) * 4, 8, 92)
        : clamp(100 - carrier.baseX + shiftX + Math.cos(session.tick * 0.6) * 4, 8, 92);
    const rawCarrierY = clamp(carrier.baseY + Math.sin(session.tick * 0.85 + session.carrierIdx) * 9, 9, 91);

    // If GOAL event is active, keep ball nestled in goalmouth
    if (session.activeEvent?.type === 'goal') {
      session.ballX = session.activeEvent.side === 'home' ? 97 : 3;
      session.ballY = 50;
    } else {
      // Smoothly move ball slightly ahead of carrier (dribbling / passing arc)
      const lead = session.possessionSide === 'home' ? 2.2 : -2.2;
      session.ballX = clamp(Math.round((rawCarrierX + lead) * 10) / 10, 4, 96);
      session.ballY = clamp(Math.round(rawCarrierY * 10) / 10, 5, 95);
    }

    session.trail = [...session.trail, { x: session.ballX, y: session.ballY }].slice(-5);

    // Surface subtle tactical zone banner when entering deep final third (only if no higher-priority real event is showing)
    if (!session.activeEvent && session.tick % 9 === 0) {
      if (session.possessionSide === 'home' && session.ballX >= 80) {
        session.stats.dangerousAttacksHome += 1;
        session.activeEvent = {
          id: `da-h-${now}`,
          type: 'dangerous_attack',
          title: `DANGEROUS ATTACK`,
          subtitle: `${match.home_name} pressing inside final third`,
          side: 'home',
          player: carrier.shortName,
          minute: match.minute,
          timestamp: new Date().toISOString(),
          expiresAt: now + 3500,
        };
      } else if (session.possessionSide === 'away' && session.ballX <= 20) {
        session.stats.dangerousAttacksAway += 1;
        session.activeEvent = {
          id: `da-a-${now}`,
          type: 'dangerous_attack',
          title: `DANGEROUS ATTACK`,
          subtitle: `${match.away_name} pressing inside final third`,
          side: 'away',
          player: carrier.shortName,
          minute: match.minute,
          timestamp: new Date().toISOString(),
          expiresAt: now + 3500,
        };
      }
    }
  }

  async getFrame(matchId: string): Promise<TrackingFrame | null> {
    const match = goalLiveService.getRawMatchById(matchId);
    if (!match) return null;

    const session = this.getOrCreateSession(match);
    // Non-blocking hydration on subsequent ticks; await first hydration cleanly with short cap
    if (session.rosterHydratedAt === 0) {
      await Promise.race([
        this.hydrateSessionFromRealData(session, match),
        new Promise<void>((resolve) => setTimeout(resolve, 1200)),
      ]);
    } else {
      void this.hydrateSessionFromRealData(session, match);
    }

    this.detectRealMatchEvents(session, match);

    const now = Date.now();
    const useExternal = Boolean(session.externalFramePatch && now < session.externalOverrideUntil);
    if (!useExternal) {
      this.advanceLivePhysics(session, match);
    }

    const { periodLabel, clockDisplay, status } = formatPeriodAndClock(match);
    const kit = resolveKitPair(session.homeColor, session.awayColor);
    const shiftX = session.attackMomentum * 20;
    const ballPullY = (session.ballY - 50) * 0.22;

    const buildTeamDots = (side: 'home' | 'away', roster: RosterSlot[]): TrackedPlayerDot[] => {
      const hasPoss = session.possessionSide === side;
      return roster.map((slot, idx) => {
        const isCarrier = status === 'live' && (match.status_short || '').toUpperCase() !== 'HT' && hasPoss && idx === session.carrierIdx;
        let x: number;
        let y: number;
        if (slot.isGoalkeeper) {
          x = side === 'home' ? clamp(5 + Math.max(0, session.attackMomentum) * 5, 4, 13) : clamp(95 + Math.min(0, session.attackMomentum) * 5, 87, 96);
          y = clamp(50 + (session.ballY - 50) * 0.24, 38, 62);
        } else if (isCarrier) {
          x = clamp(session.ballX + (side === 'home' ? -1.8 : 1.8), 6, 94);
          y = clamp(session.ballY, 7, 93);
        } else {
          const microX = Math.cos(session.tick * 0.45 + idx * 1.1) * 2.4;
          const microY = Math.sin(session.tick * 0.55 + idx * 0.9) * 3.2;
          const baseMappedX = side === 'home' ? slot.baseX : 100 - slot.baseX;
          const lineScale = slot.role === 'DEF' ? 0.72 : slot.role === 'MID' ? 0.92 : 1.05;
          x = clamp(baseMappedX + shiftX * lineScale + microX, 11, 89);
          y = clamp(slot.baseY + ballPullY * 0.75 + microY, 7, 93);
        }
        return {
          id: slot.id,
          number: slot.number,
          name: slot.name,
          shortName: slot.shortName,
          side,
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          role: slot.role,
          isGoalkeeper: slot.isGoalkeeper,
          hasBall: isCarrier,
        };
      });
    };

    let players = [...buildTeamDots('home', session.homeRoster), ...buildTeamDots('away', session.awayRoster)];
    let ballX = session.ballX;
    let ballY = session.ballY;
    let possessionSide = session.possessionSide;
    let source: TrackingFrame['source'] = session.activeEvent?.id.startsWith('admin-') ? 'admin-override' : 'live-engine';

    // Apply external coordinate/telemetry override if pushed via /api/admin/tracker/ingest/:matchId
    if (useExternal && session.externalFramePatch) {
      source = 'external-telemetry';
      const ext = session.externalFramePatch;
      if (ext.ball) {
        ballX = clamp(Number(ext.ball.x) || 50, 2, 98);
        ballY = clamp(Number(ext.ball.y) || 50, 2, 98);
        session.trail = [...session.trail, { x: ballX, y: ballY }].slice(-5);
      }
      if (ext.possessionSide === 'home' || ext.possessionSide === 'away') {
        possessionSide = ext.possessionSide;
      }
      if (Array.isArray(ext.players) && ext.players.length > 0) {
        players = ext.players.map((p, idx) => ({
          id: `ext-${p.side}-${p.number}-${idx}`,
          number: Number(p.number) || idx + 1,
          name: p.name || `#${p.number}`,
          shortName: p.name ? formatPitchPlayerName(p.name) : `#${p.number}`,
          side: p.side,
          x: clamp(Number(p.x) || 50, 2, 98),
          y: clamp(Number(p.y) || 50, 2, 98),
          role: p.isGoalkeeper ? 'GK' : 'MID',
          isGoalkeeper: Boolean(p.isGoalkeeper),
          hasBall:
            p.side === possessionSide &&
            (ext.activePlayerNumber ? p.number === ext.activePlayerNumber : Math.hypot(p.x - ballX, p.y - ballY) < 6),
        }));
      }
    }

    const activePlayer = players.find((p) => p.hasBall) || null;
    const possTeamName = possessionSide === 'home' ? match.home_name : match.away_name;
    const possTeamShort = possessionSide === 'home' ? match.home_short : match.away_short;
    const possColor = possessionSide === 'home' ? kit.homeColor : kit.awayColor;

    // Derive zone & action label from ball position relative to possessing team
    const progress = possessionSide === 'home' ? ballX : 100 - ballX;
    const zone: TrackingFrame['possession']['zone'] =
      progress >= 82 ? 'box' : progress >= 60 ? 'attacking' : progress >= 35 ? 'midfield' : 'defensive';
    const actionLabel =
      status === 'finished'
        ? 'Full Time'
        : status === 'upcoming'
        ? 'Pre-Match Tactical Preview'
        : (match.status_short || '').toUpperCase() === 'HT'
        ? 'Half Time Interval'
        : session.activeEvent
        ? session.activeEvent.title
        : zone === 'box'
        ? 'Dangerous Attack'
        : zone === 'attacking'
        ? 'Attacking Build-up'
        : zone === 'midfield'
        ? 'In Possession'
        : 'Playing Out from Back';

    const frame: TrackingFrame = {
      matchId: match.id,
      timestamp: new Date().toISOString(),
      source,
      enabled: this.isEnabledForMatch(match.id),
      status,
      statusShort: match.status_short || 'NS',
      periodLabel,
      clockDisplay,
      minute: match.minute,
      home: {
        name: match.home_name,
        short: match.home_short,
        color: kit.homeColor,
        textColor: kit.homeText,
        gkColor: '#B45309',
        formation: session.homeFormation,
        score: match.home_score,
      },
      away: {
        name: match.away_name,
        short: match.away_short,
        color: kit.awayColor,
        textColor: kit.awayText,
        gkColor: '#0E7490',
        formation: session.awayFormation,
        score: match.away_score,
      },
      possession: {
        side: possessionSide,
        teamName: possTeamName,
        teamShort: possTeamShort,
        color: possColor,
        pctHome: session.stats.possessionHome,
        pctAway: session.stats.possessionAway,
        zone,
        actionLabel,
      },
      ball: {
        x: ballX,
        y: ballY,
        prevX: session.prevBallX,
        prevY: session.prevBallY,
        trail: session.trail,
        inFlight: Math.hypot(ballX - session.prevBallX, ballY - session.prevBallY) > 7,
      },
      activePlayer,
      players,
      activeEvent: session.activeEvent,
      stats: { ...session.stats },
      viewers: this.viewersByMatch.get(match.id) || 0,
      showPlayerNames: this.config.showPlayerNames,
      showBallTrail: this.config.showBallTrail,
    };

    session.lastFrame = frame;
    return frame;
  }

  /** Admin manual event push / test trigger on a tracked match */
  triggerAdminEvent(
    matchId: string,
    payload: {
      type: TrackerEventType;
      side?: 'home' | 'away' | 'neutral';
      player?: string;
      title?: string;
      subtitle?: string;
    }
  ): TrackerActiveEvent | null {
    const match = goalLiveService.getRawMatchById(matchId);
    if (!match) return null;
    const session = this.getOrCreateSession(match);
    const side = payload.side === 'away' ? 'away' : payload.side === 'neutral' ? 'neutral' : 'home';
    const teamName = side === 'home' ? match.home_name : side === 'away' ? match.away_name : `${match.home_short} vs ${match.away_short}`;
    const scoreLine = `${match.home_score ?? 0} - ${match.away_score ?? 0}`;
    const now = Date.now();
    const labelMap: Record<TrackerEventType, string> = {
      goal: `GOAL! ${teamName}`,
      yellow_card: `YELLOW CARD · ${teamName}`,
      red_card: `RED CARD · ${teamName}`,
      corner: `CORNER KICK · ${teamName}`,
      dangerous_attack: `DANGEROUS ATTACK · ${teamName}`,
      shot: `SHOT ON TARGET · ${teamName}`,
      var: `VAR REVIEW`,
      free_kick: `FREE KICK · ${teamName}`,
      half_time: `HALF TIME`,
      full_time: `FULL TIME`,
      kickoff: `KICK OFF`,
    };
    const ev: TrackerActiveEvent = {
      id: `admin-${payload.type}-${now}`,
      type: payload.type,
      title: payload.title?.trim() || labelMap[payload.type] || 'MATCH EVENT',
      subtitle:
        payload.subtitle?.trim() ||
        (payload.player ? `${payload.player} (${match.minute ?? 0}') · ${scoreLine}` : `${teamName} · ${scoreLine}`),
      side,
      player: payload.player,
      minute: match.minute,
      scoreLine,
      timestamp: new Date().toISOString(),
      expiresAt: now + 8000,
    };
    session.activeEvent = ev;
    if (side === 'home' || side === 'away') {
      session.possessionSide = side;
      if (payload.type === 'goal') {
        session.ballX = side === 'home' ? 97 : 3;
        session.ballY = 50;
      } else if (payload.type === 'corner') {
        session.ballX = side === 'home' ? 96 : 4;
        session.ballY = 8;
      }
    }
    return ev;
  }

  /** External Telemetry Ingestion Hook (plug in future real x/y coordinate provider seamlessly) */
  ingestExternalTelemetry(matchId: string, payload: ExternalTelemetryPayload): { ok: boolean; matchId: string; activeUntil: string } | null {
    const match = goalLiveService.getRawMatchById(matchId);
    if (!match) return null;
    const session = this.getOrCreateSession(match);
    session.externalFramePatch = payload;
    session.externalOverrideUntil = Date.now() + 12_000;
    if (payload.stats) {
      session.stats = { ...session.stats, ...payload.stats };
    }
    if (payload.event) {
      this.triggerAdminEvent(matchId, payload.event);
    }
    return {
      ok: true,
      matchId: match.id,
      activeUntil: new Date(session.externalOverrideUntil).toISOString(),
    };
  }

  getAdminOverview() {
    const liveMatches = goalLiveService.getAllLiveMatchesSnapshot();
    const totalViewers = Array.from(this.viewersByMatch.values()).reduce((a, b) => a + b, 0);
    const activeMatches = liveMatches.slice(0, 30).map((m) => {
      const sess = this.sessions.get(m.id);
      return {
        id: m.id,
        league_name: m.league_name,
        home_name: m.home_name,
        away_name: m.away_name,
        home_score: m.home_score,
        away_score: m.away_score,
        clock_display: m.clock_display,
        status_short: m.status_short,
        viewers: this.viewersByMatch.get(m.id) || 0,
        disabled: this.config.disabledMatchIds.includes(m.id),
        source: sess && Date.now() < sess.externalOverrideUntil ? 'external-telemetry' : 'live-engine',
        homeFormation: sess?.homeFormation || '4-2-3-1',
        awayFormation: sess?.awayFormation || '4-3-3',
        activeEvent: sess?.activeEvent?.title || null,
      };
    });

    return {
      config: this.getConfig(),
      stats: {
        liveMatchesCount: liveMatches.length,
        activeSessionsCount: this.sessions.size,
        totalViewers,
      },
      activeMatches,
      ingestEndpointTemplate: '/api/admin/tracker/ingest/:matchId',
    };
  }
}

export const ballTrackingService = new BallTrackingService();
