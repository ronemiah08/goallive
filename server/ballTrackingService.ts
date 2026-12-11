import fs from 'node:fs';
import path from 'node:path';
import { footballSourcesService } from './footballSourcesService.ts';
import { goalLiveService, type MatchItem } from './goalliveService.ts';

export type TrackerEventType =
  | 'goal'
  | 'yellow_card'
  | 'red_card'
  | 'corner'
  | 'dangerous_attack'
  | 'attack'
  | 'ball_safe'
  | 'shot'
  | 'free_kick'
  | 'offside'
  | 'var'
  | 'half_time'
  | 'full_time'
  | 'injury_time'
  | 'kickoff';

export interface TrackedPlayerDot {
  id: string;
  number: number;
  name: string;
  shortName: string;
  side: 'home' | 'away';
  x: number;
  y: number;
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

export interface TrackerCenterOverlay {
  kind: 'injury_time' | 'half_time' | 'full_time' | 'pre_match' | 'goal' | 'card';
  title: string;
  subtitle: string;
  side?: 'home' | 'away' | 'neutral';
}

export interface TrackingFrame {
  matchId: string;
  timestamp: string;
  source: 'real-multi-api' | 'external-telemetry' | 'admin-override';
  hasEnoughData: boolean;
  verifiedPlayer: {
    name: string;
    shortName: string;
    number?: number;
    side: 'home' | 'away';
    actionLabel: string;
  } | null;
  activeFeeds: string[];
  lastRealUpdateAt: string;
  enabled: boolean;
  status: 'live' | 'upcoming' | 'finished';
  statusShort: string;
  addedTime: number | null;
  home: {
    name: string;
    short: string;
    color: string;
    textColor: string;
    score: number | null;
  };
  away: {
    name: string;
    short: string;
    color: string;
    textColor: string;
    score: number | null;
  };
  tacticalState: {
    side: 'home' | 'away';
    teamName: string;
    teamShort: string;
    color: string;
    actionLabel: string; // e.g. "Ball Safe", "Attack", "Dangerous Attack", "Corner", "Free Kick", "Goal!"
    detailText: string; // Real commentary / incident text when available
    zone: 'safe' | 'midfield' | 'attack' | 'danger' | 'goal';
    wedgeHalf: 'home' | 'away';
  };
  ball: {
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    trail: Array<{ x: number; y: number }>;
    visible: boolean;
  };
  centerOverlay: TrackerCenterOverlay | null;
  activeEvent: TrackerActiveEvent | null;
  recentRealEvents: Array<{
    id: string;
    minute: string;
    side: 'home' | 'away' | 'neutral';
    action: string;
    text: string;
  }>;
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
    attacksHome: number;
    attacksAway: number;
  };
  // Optical player positions ONLY populated if external optical telemetry is ingested via /api/admin/tracker/ingest/:matchId
  players: TrackedPlayerDot[];
  viewers: number;
  showBallTrail: boolean;
}

export interface TrackerConfig {
  enabled: boolean;
  tickIntervalMs: number; // 1000..10000ms for real-API polling sync (default 1000ms)
  showBallTrail: boolean;
  disabledMatchIds: string[];
  updatedAt: string;
}

export interface ExternalTelemetryPayload {
  ball?: { x: number; y: number };
  possessionSide?: 'home' | 'away';
  actionLabel?: string;
  detailText?: string;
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

interface RealTimelineEntry {
  id: string;
  sortKey: number; // minute * 100 + order
  minuteLabel: string;
  side: 'home' | 'away' | 'neutral';
  actionType: TrackerEventType;
  actionLabel: string;
  text: string;
  player?: string;
  x: number;
  y: number;
  source: string;
}

interface MatchTrackerSession {
  matchId: string;
  hydratedAt: number;
  activeFeeds: string[];
  lastRealUpdateAt: string;
  homeColor: string;
  awayColor: string;
  stats: TrackingFrame['stats'];
  prevStats: TrackingFrame['stats'];
  lastStatsDeltaSide: 'home' | 'away' | null;
  lastStatsDeltaLabel: string | null;
  lastStatsDeltaAt: number;
  timeline: RealTimelineEntry[];
  rosterNumbers: Map<string, number>;
  lastEventSig: string;
  lastTrailSide: 'home' | 'away' | null;
  ballX: number;
  ballY: number;
  prevBallX: number;
  prevBallY: number;
  trail: Array<{ x: number; y: number }>;
  lastHomeScore: number | null;
  lastAwayScore: number | null;
  lastAnnouncedAdded: number | null;
  injuryOverlayUntil: number;
  activeEvent: TrackerActiveEvent | null;
  externalOverrideUntil: number;
  externalFramePatch: ExternalTelemetryPayload | null;
  lastTouchedAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'tracker-config.json');

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function formatShortPlayerName(fullName?: string | null): string {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
}

function normalizePlayerLookupKey(name?: string | null): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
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
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2) < 90;
}

function avoidTurfGreen(hex: string, fallback: string): string {
  const [r, g, b] = hexToRgb(hex);
  if (g > 135 && g > r * 1.25 && g > b * 1.25) return fallback;
  return hex;
}

function resolveKitPair(
  homeRaw?: string | null,
  awayRaw?: string | null,
  homeAltRaw?: string | null,
  awayAltRaw?: string | null
): { homeColor: string; awayColor: string; homeText: string; awayText: string } {
  let homeColor = avoidTurfGreen(normalizeHexColor(homeRaw, '#1E1B4B'), '#1E1B4B');
  let awayColor = avoidTurfGreen(normalizeHexColor(awayRaw, '#DC2626'), '#DC2626');
  if (colorsTooClose(homeColor, awayColor)) {
    const awayAlt = awayAltRaw ? avoidTurfGreen(normalizeHexColor(awayAltRaw, '#DC2626'), '#DC2626') : '';
    const homeAlt = homeAltRaw ? avoidTurfGreen(normalizeHexColor(homeAltRaw, '#1E1B4B'), '#1E1B4B') : '';
    if (awayAlt && !colorsTooClose(homeColor, awayAlt)) awayColor = awayAlt;
    else if (homeAlt && !colorsTooClose(homeAlt, awayColor)) homeColor = homeAlt;
    else awayColor = getColorLuminance(homeColor) > 0.5 ? '#DC2626' : '#F8FAFC';
  }
  return {
    homeColor,
    awayColor,
    homeText: getColorLuminance(homeColor) > 0.58 ? '#0F172A' : '#FFFFFF',
    awayText: getColorLuminance(awayColor) > 0.58 ? '#0F172A' : '#FFFFFF',
  };
}

function parseMinuteNumber(clockStr?: string | number | null): number {
  const s = String(clockStr || '').trim();
  const plus = s.match(/(\d+)\s*'?\s*\+\s*(\d+)/);
  if (plus) return Number(plus[1]) + Number(plus[2]) * 0.01;
  const num = s.match(/(\d+)/);
  return num ? Number(num[1]) : 0;
}

/** Deterministically map real commentary/incident text onto authentic pitch zone coordinates (ZERO randomness!) */
function mapRealEventToPitchZone(
  rawType: string,
  rawText: string,
  side: 'home' | 'away'
): { actionType: TrackerEventType; actionLabel: string; x: number; y: number } {
  const txt = `${rawType} ${rawText}`.toLowerCase();
  const dir = side === 'home' ? 1 : -1;
  const sideBandY = txt.includes('left') ? 22 : txt.includes('right') ? 78 : 50;

  if (txt.includes('goal') && !txt.includes('goal kick') && !txt.includes('goalkeeper') && !txt.includes('disallowed')) {
    return { actionType: 'goal', actionLabel: 'Goal!', x: side === 'home' ? 97 : 3, y: 50 };
  }
  if (txt.includes('penalty') && !txt.includes('outside')) {
    return { actionType: 'shot', actionLabel: 'Penalty', x: side === 'home' ? 88.5 : 11.5, y: 50 };
  }
  if (txt.includes('red card') || txt.includes('sent off')) {
    return { actionType: 'red_card', actionLabel: 'Red Card', x: 50 + dir * 6, y: 50 };
  }
  if (txt.includes('yellow card') || txt.includes('booked')) {
    return { actionType: 'yellow_card', actionLabel: 'Yellow Card', x: 50 + dir * 8, y: sideBandY };
  }
  if (txt.includes('corner')) {
    return { actionType: 'corner', actionLabel: 'Corner', x: side === 'home' ? 96 : 4, y: txt.includes('right') ? 92 : 8 };
  }
  if (txt.includes('offside')) {
    return { actionType: 'offside', actionLabel: 'Offside', x: side === 'home' ? 82 : 18, y: sideBandY === 50 ? 28 : sideBandY };
  }
  if (
    txt.includes('attempt') ||
    txt.includes('shot') ||
    txt.includes('saved') ||
    txt.includes('post') ||
    txt.includes('crossbar') ||
    txt.includes('header') ||
    txt.includes('blocked') ||
    txt.includes('missed')
  ) {
    return {
      actionType: 'dangerous_attack',
      actionLabel: 'Dangerous Attack',
      x: side === 'home' ? 86 : 14,
      y: sideBandY === 50 ? 46 : sideBandY,
    };
  }
  if (txt.includes('free kick') || txt.includes('foul') || txt.includes('handball')) {
    const inBox = txt.includes('box') || txt.includes('area') || txt.includes('edge');
    const inOwn = txt.includes('own half') || txt.includes('defensive');
    const x = inBox ? (side === 'home' ? 80 : 20) : inOwn ? (side === 'home' ? 32 : 68) : 50 + dir * 10;
    return { actionType: 'free_kick', actionLabel: 'Free Kick', x, y: sideBandY };
  }
  if (txt.includes('goal kick') || txt.includes('substitution')) {
    return { actionType: 'ball_safe', actionLabel: 'Ball Safe', x: side === 'home' ? 24 : 76, y: 50 };
  }
  if (txt.includes('var')) {
    return { actionType: 'var', actionLabel: 'VAR Check', x: 50, y: 50 };
  }
  if (txt.includes('attack') || txt.includes('cross') || txt.includes('into the box')) {
    return { actionType: 'attack', actionLabel: 'Attack', x: side === 'home' ? 72 : 28, y: sideBandY };
  }
  return {
    actionType: 'ball_safe',
    actionLabel: 'Ball Safe',
    x: side === 'home' ? 36 : 64,
    y: sideBandY,
  };
}

class BallTrackingService {
  private sessions = new Map<string, MatchTrackerSession>();
  private viewersByMatch = new Map<string, number>();
  private config: TrackerConfig = {
    enabled: true,
    tickIntervalMs: 1000,
    showBallTrail: true,
    disabledMatchIds: [],
    updatedAt: new Date().toISOString(),
  };

  constructor() {
    this.loadConfig();
    setInterval(() => {
      this.purgeStaleSessions(10 * 60_000);
    }, 60_000);
  }

  private loadConfig(): void {
    try {
      if (!fs.existsSync(CONFIG_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Partial<TrackerConfig>;
      this.config = {
        enabled: raw.enabled !== false,
        tickIntervalMs: clamp(Number(raw.tickIntervalMs ?? 1000) || 1000, 1000, 10000),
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
      this.config.tickIntervalMs = clamp(Math.round(Number(patch.tickIntervalMs) || 1000), 1000, 10000);
    }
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

  private pushBallPoint(session: MatchTrackerSession, x: number, y: number, side?: 'home' | 'away'): void {
    const rx = Math.round(clamp(x, 2, 98) * 10) / 10;
    const ry = Math.round(clamp(y, 4, 96) * 10) / 10;
    const sideFlipped = Boolean(side && session.lastTrailSide && side !== session.lastTrailSide);
    const jumpDist = Math.hypot(rx - session.ballX, ry - session.ballY);
    if (side) session.lastTrailSide = side;

    if (sideFlipped || jumpDist > 52) {
      session.prevBallX = rx;
      session.prevBallY = ry;
      session.ballX = rx;
      session.ballY = ry;
      session.trail = [{ x: rx, y: ry }];
      return;
    }

    if (jumpDist >= 1.5) {
      session.prevBallX = session.ballX;
      session.prevBallY = session.ballY;
      session.ballX = rx;
      session.ballY = ry;
      session.trail = [...session.trail, { x: rx, y: ry }].slice(-3);
    }
  }

  private getOrCreateSession(match: MatchItem): MatchTrackerSession {
    let sess = this.sessions.get(match.id);
    if (!sess) {
      const kit = resolveKitPair(match.home_color, match.away_color);
      const baseStats: TrackingFrame['stats'] = {
        possessionHome: 50,
        possessionAway: 50,
        shotsHome: 0,
        shotsAway: 0,
        onTargetHome: 0,
        onTargetAway: 0,
        cornersHome: 0,
        cornersAway: 0,
        dangerousAttacksHome: 0,
        dangerousAttacksAway: 0,
        attacksHome: 0,
        attacksAway: 0,
      };
      const rosterNumbers = new Map<string, number>();
      if (Array.isArray(match.lineups)) {
        for (const teamL of match.lineups) {
          for (const p of [...(teamL?.startXI || []), ...(teamL?.substitutes || [])]) {
            const nm = normalizePlayerLookupKey(p?.name);
            const num = Number(p?.number);
            if (nm && Number.isFinite(num) && num > 0) rosterNumbers.set(nm, num);
          }
        }
      }
      sess = {
        matchId: match.id,
        hydratedAt: 0,
        activeFeeds: [],
        lastRealUpdateAt: match.clock_synced_at || new Date().toISOString(),
        homeColor: kit.homeColor,
        awayColor: kit.awayColor,
        stats: { ...baseStats },
        prevStats: { ...baseStats },
        lastStatsDeltaSide: null,
        lastStatsDeltaLabel: null,
        lastStatsDeltaAt: 0,
        timeline: [],
        rosterNumbers,
        lastEventSig: '',
        lastTrailSide: null,
        ballX: 50,
        ballY: 50,
        prevBallX: 50,
        prevBallY: 50,
        trail: [{ x: 50, y: 50 }],
        lastHomeScore: match.home_score,
        lastAwayScore: match.away_score,
        lastAnnouncedAdded: match.added_time ?? null,
        injuryOverlayUntil: 0,
        activeEvent: null,
        externalOverrideUntil: 0,
        externalFramePatch: null,
        lastTouchedAt: Date.now(),
      };
      this.sessions.set(match.id, sess);
    }
    sess.lastTouchedAt = Date.now();
    return sess;
  }

  /**
   * Collect ALL authentic live match data across ESPN Summary (commentary, keyEvents, boxscore),
   * 365Scores Game Detail (events, stats, preciseGameTime, playByPlay), LiveScore Incidents & Stats,
   * and consensus MatchItem.events. ZERO synthetic or random events!
   */
  private async hydrateRealMatchTelemetry(session: MatchTrackerSession, match: MatchItem): Promise<void> {
    const now = Date.now();
    const hasViewers = (this.viewersByMatch.get(match.id) || 0) > 0;
    const minInterval = match.status === 'live' ? (hasViewers ? 1_800 : 3_200) : 30_000;
    if (session.hydratedAt > 0 && now - session.hydratedAt < minInterval) return;
    session.hydratedAt = now;

    const feeds: string[] = [];
    const collectedEvents: RealTimelineEntry[] = [];
    const nextStats = { ...session.stats };

    const [espnRes, s365Res, lsRes] = await Promise.allSettled([
      match.espn_league_code && match.espn_event_id
        ? footballSourcesService.fetchEspnMatchSummary(match.espn_league_code, match.espn_event_id)
        : Promise.resolve(null),
      match.s365_game_id
        ? footballSourcesService.fetch365ScoresGameDetail(match.s365_game_id)
        : Promise.resolve(null),
      match.livescore_eid
        ? footballSourcesService.fetchLiveScoreMatchDetail(match.livescore_eid)
        : Promise.resolve(null),
    ]);

    // 1. Parse ESPN Summary (real commentary, keyEvents, real club colors & boxscore)
    const summary = espnRes.status === 'fulfilled' ? espnRes.value : null;
    if (summary) {
      feeds.push('ESPN Match Summary');
      const comp = summary.header?.competitions?.[0];
      const homeComp = comp?.competitors?.find((c: any) => c.homeAway === 'home');
      const awayComp = comp?.competitors?.find((c: any) => c.homeAway === 'away');
      const homeTeamId = String(homeComp?.id || homeComp?.team?.id || '');
      const awayTeamId = String(awayComp?.id || awayComp?.team?.id || '');
      const kit = resolveKitPair(
        homeComp?.team?.color || match.home_color,
        awayComp?.team?.color || match.away_color,
        homeComp?.team?.alternateColor,
        awayComp?.team?.alternateColor
      );
      session.homeColor = kit.homeColor;
      session.awayColor = kit.awayColor;

      // Real Boxscore Statistics
      const boxTeams = Array.isArray(summary.boxscore?.teams) ? summary.boxscore.teams : [];
      const homeBox = boxTeams.find((t: any) => String(t?.homeAway || '').toLowerCase() === 'home') || boxTeams[0];
      const awayBox = boxTeams.find((t: any) => String(t?.homeAway || '').toLowerCase() === 'away') || boxTeams[1];
      const readEspnStat = (teamObj: any, names: string[]): number | null => {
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
      if (homeBox && awayBox) {
        const pH = readEspnStat(homeBox, ['possessionPct', 'possession']);
        const pA = readEspnStat(awayBox, ['possessionPct', 'possession']);
        const sH = readEspnStat(homeBox, ['totalShots', 'shots']);
        const sA = readEspnStat(awayBox, ['totalShots', 'shots']);
        const otH = readEspnStat(homeBox, ['shotsOnTarget', 'shotsOnGoal']);
        const otA = readEspnStat(awayBox, ['shotsOnTarget', 'shotsOnGoal']);
        const cH = readEspnStat(homeBox, ['wonCorners', 'corners']);
        const cA = readEspnStat(awayBox, ['wonCorners', 'corners']);
        if (pH !== null && pA !== null && pH + pA > 0) {
          nextStats.possessionHome = clamp(Math.round((pH / (pH + pA)) * 100), 15, 85);
          nextStats.possessionAway = 100 - nextStats.possessionHome;
        }
        if (sH !== null) nextStats.shotsHome = Math.round(sH);
        if (sA !== null) nextStats.shotsAway = Math.round(sA);
        if (otH !== null) nextStats.onTargetHome = Math.round(otH);
        if (otA !== null) nextStats.onTargetAway = Math.round(otA);
        if (cH !== null) nextStats.cornersHome = Math.round(cH);
        if (cA !== null) nextStats.cornersAway = Math.round(cA);
      }

      // Real ESPN Rosters (jersey numbers for verified active player display)
      const rosters = Array.isArray(summary.rosters) ? summary.rosters : [];
      for (const r of rosters) {
        for (const rp of Array.isArray(r?.roster) ? r.roster : []) {
          const nm = normalizePlayerLookupKey(rp?.athlete?.displayName || rp?.athlete?.shortName);
          const jersey = Number(rp?.jersey);
          if (nm && Number.isFinite(jersey) && jersey > 0) {
            session.rosterNumbers.set(nm, jersey);
          }
        }
      }

      // Real Play-by-Play Commentary
      const commentary = Array.isArray(summary.commentary) ? summary.commentary : [];
      commentary.forEach((c: any, idx: number) => {
        const text = String(c?.text || '').trim();
        if (!text) return;
        const clockDisp = String(c?.time?.displayValue || '').trim();
        const low = text.toLowerCase();
        const side: 'home' | 'away' =
          low.includes(match.away_name.toLowerCase()) || low.includes(match.away_short.toLowerCase())
            ? 'away'
            : low.includes(match.home_name.toLowerCase()) || low.includes(match.home_short.toLowerCase())
            ? 'home'
            : nextStats.possessionHome >= 50
            ? 'home'
            : 'away';
        const mapped = mapRealEventToPitchZone(String(c?.play?.type?.text || ''), text, side);
        const athleteName = c?.play?.participants?.[0]?.athlete?.displayName || undefined;
        collectedEvents.push({
          id: `espn-com-${clockDisp}-${idx}`,
          sortKey: parseMinuteNumber(clockDisp) * 1000 + idx,
          minuteLabel: clockDisp || `${match.minute ?? 0}'`,
          side,
          actionType: mapped.actionType,
          actionLabel: mapped.actionLabel,
          text,
          player: athleteName,
          x: mapped.x,
          y: mapped.y,
          source: '',
        });
      });

      // Real ESPN Key Events
      const keyEvents = Array.isArray(summary.keyEvents) ? summary.keyEvents : [];
      keyEvents.forEach((k: any, idx: number) => {
        const clockDisp = String(k?.clock?.displayValue || '').trim();
        const typeTxt = String(k?.type?.text || k?.type?.type || 'Event').trim();
        const text = String(k?.text || k?.shortText || typeTxt).trim();
        const kTeamId = String(k?.team?.id || '');
        const side: 'home' | 'away' =
          kTeamId && awayTeamId && kTeamId === awayTeamId
            ? 'away'
            : kTeamId && homeTeamId && kTeamId === homeTeamId
            ? 'home'
            : String(k?.team?.displayName || '').toLowerCase() === match.away_name.toLowerCase()
            ? 'away'
            : 'home';
        const mapped = mapRealEventToPitchZone(typeTxt, text, side);
        collectedEvents.push({
          id: `espn-ke-${clockDisp}-${idx}`,
          sortKey: parseMinuteNumber(clockDisp) * 1000 + 500 + idx,
          minuteLabel: clockDisp || `${match.minute ?? 0}'`,
          side,
          actionType: mapped.actionType,
          actionLabel: mapped.actionLabel,
          text,
          player: k?.athletesInvolved?.[0]?.displayName,
          x: mapped.x,
          y: mapped.y,
          source: '',
        });
      });
    }

    // 2. Parse 365Scores Live Game Detail (real events, statistics, addedTime, playByPlay)
    const s365Game = s365Res.status === 'fulfilled' ? s365Res.value : null;
    if (s365Game) {
      feeds.push('365Scores Game API');
      const homeCid = Number(s365Game.homeCompetitor?.id || 0);
      const awayCid = Number(s365Game.awayCompetitor?.id || 0);

      if (typeof s365Game.addedTime === 'number' && s365Game.addedTime > 0 && s365Game.addedTime !== session.lastAnnouncedAdded) {
        session.lastAnnouncedAdded = s365Game.addedTime;
        session.injuryOverlayUntil = now + 10_000;
      }

      const s365Stats = Array.isArray(s365Game.statistics) ? s365Game.statistics : [];
      for (const st of s365Stats) {
        const nm = String(st?.name || '').toLowerCase();
        const hVal = parseFloat(String(st?.homeValue ?? ''));
        const aVal = parseFloat(String(st?.awayValue ?? ''));
        if (!Number.isFinite(hVal) || !Number.isFinite(aVal)) continue;
        if (nm.includes('possession')) {
          nextStats.possessionHome = clamp(Math.round(hVal), 15, 85);
          nextStats.possessionAway = 100 - nextStats.possessionHome;
        } else if (nm === 'total shots' || nm === 'shots') {
          nextStats.shotsHome = Math.max(nextStats.shotsHome, Math.round(hVal));
          nextStats.shotsAway = Math.max(nextStats.shotsAway, Math.round(aVal));
        } else if (nm.includes('on target')) {
          nextStats.onTargetHome = Math.max(nextStats.onTargetHome, Math.round(hVal));
          nextStats.onTargetAway = Math.max(nextStats.onTargetAway, Math.round(aVal));
        } else if (nm.includes('corner')) {
          nextStats.cornersHome = Math.max(nextStats.cornersHome, Math.round(hVal));
          nextStats.cornersAway = Math.max(nextStats.cornersAway, Math.round(aVal));
        } else if (nm.includes('dangerous attack')) {
          nextStats.dangerousAttacksHome = Math.round(hVal);
          nextStats.dangerousAttacksAway = Math.round(aVal);
        } else if (nm === 'attacks') {
          nextStats.attacksHome = Math.round(hVal);
          nextStats.attacksAway = Math.round(aVal);
        }
      }

      const s365Events = Array.isArray(s365Game.events) ? s365Game.events : [];
      for (const compObj of [s365Game.homeCompetitor, s365Game.awayCompetitor]) {
        const lineupMembers = Array.isArray(compObj?.lineups?.members) ? compObj.lineups.members : [];
        for (const mem of lineupMembers) {
          const nm = normalizePlayerLookupKey(mem?.name || mem?.shortName);
          const jersey = Number(mem?.jerseyNumber);
          if (nm && Number.isFinite(jersey) && jersey > 0) {
            session.rosterNumbers.set(nm, jersey);
          }
        }
      }
      s365Events.forEach((ev: any, idx: number) => {
        const cid = Number(ev?.competitorId || 0);
        const side: 'home' | 'away' = cid && awayCid && cid === awayCid ? 'away' : 'home';
        const minStr = ev?.gameTimeDisplay || `${ev?.gameTime ?? 0}'`;
        const evName = String(ev?.eventType?.name || ev?.eventType?.subTypeName || 'Event');
        const player = ev?.playerName ? String(ev.playerName) : undefined;
        const text = player ? `${evName} · ${player}` : evName;
        const mapped = mapRealEventToPitchZone(evName, text, side);
        collectedEvents.push({
          id: `s365-ev-${minStr}-${idx}`,
          sortKey: parseMinuteNumber(minStr) * 1000 + 200 + idx,
          minuteLabel: String(minStr),
          side,
          actionType: mapped.actionType,
          actionLabel: mapped.actionLabel,
          text,
          player,
          x: mapped.x,
          y: mapped.y,
          source: '',
        });
      });
    }

    // 3. Parse LiveScore Incidents & Statistics
    const lsData = lsRes.status === 'fulfilled' ? lsRes.value : null;
    if (lsData && (lsData.incidents || lsData.stats)) {
      feeds.push('Live Incidents');
      const lsStats = Array.isArray(lsData.stats?.Stat) ? lsData.stats.Stat : [];
      for (const s of lsStats) {
        const t = Number(s?.Typ);
        const hVal = Number(s?.V1 ?? s?.Home);
        const aVal = Number(s?.V2 ?? s?.Away);
        if (!Number.isFinite(hVal) || !Number.isFinite(aVal)) continue;
        // LiveScore Typ codes: 45=Possession, 42=Shots, 43=OnTarget, 37=Corners, 44=Attacks, 112=Dangerous Attacks
        if (t === 45 && hVal + aVal > 0) {
          nextStats.possessionHome = clamp(Math.round(hVal), 15, 85);
          nextStats.possessionAway = 100 - nextStats.possessionHome;
        } else if (t === 42) {
          nextStats.shotsHome = Math.max(nextStats.shotsHome, Math.round(hVal));
          nextStats.shotsAway = Math.max(nextStats.shotsAway, Math.round(aVal));
        } else if (t === 43) {
          nextStats.onTargetHome = Math.max(nextStats.onTargetHome, Math.round(hVal));
          nextStats.onTargetAway = Math.max(nextStats.onTargetAway, Math.round(aVal));
        } else if (t === 37) {
          nextStats.cornersHome = Math.max(nextStats.cornersHome, Math.round(hVal));
          nextStats.cornersAway = Math.max(nextStats.cornersAway, Math.round(aVal));
        } else if (t === 112) {
          nextStats.dangerousAttacksHome = Math.max(nextStats.dangerousAttacksHome, Math.round(hVal));
          nextStats.dangerousAttacksAway = Math.max(nextStats.dangerousAttacksAway, Math.round(aVal));
        } else if (t === 44) {
          nextStats.attacksHome = Math.max(nextStats.attacksHome, Math.round(hVal));
          nextStats.attacksAway = Math.max(nextStats.attacksAway, Math.round(aVal));
        }
      }

      const incsObj = lsData.incidents?.Incs || {};
      const flatIncs = [...(incsObj['1'] || []), ...(incsObj['2'] || []), ...(incsObj['3'] || [])];
      flatIncs.forEach((inc: any, idx: number) => {
        const side: 'home' | 'away' = Number(inc?.Nm) === 2 ? 'away' : 'home';
        const minStr = inc?.MinEx ? `${inc.Min}+${inc.MinEx}'` : `${inc?.Min ?? 0}'`;
        const player = String(inc?.Pn || inc?.Pnm || '').trim() || undefined;
        // LiveScore IT codes: 36=Goal, 37=PenaltyGoal, 39=OwnGoal, 43=Yellow, 45=Red, 47=Sub
        const it = Number(inc?.IT || 0);
        const typeStr =
          it === 36 || it === 37 || it === 39
            ? 'Goal'
            : it === 43
            ? 'Yellow Card'
            : it === 45
            ? 'Red Card'
            : it === 47
            ? 'Substitution'
            : String(inc?.Sc ? 'Goal' : 'Event');
        const text = player ? `${typeStr} · ${player}` : typeStr;
        const mapped = mapRealEventToPitchZone(typeStr, text, side);
        collectedEvents.push({
          id: `ls-inc-${minStr}-${idx}`,
          sortKey: parseMinuteNumber(minStr) * 1000 + 300 + idx,
          minuteLabel: minStr,
          side,
          actionType: mapped.actionType,
          actionLabel: mapped.actionLabel,
          text,
          player,
          x: mapped.x,
          y: mapped.y,
          source: '',
        });
      });
    }

    // 4. Fallback/Merge MatchItem.events
    if (Array.isArray(match.events) && match.events.length > 0) {
      feeds.push('Match Events');
      match.events.forEach((ev: any, idx: number) => {
        const side: 'home' | 'away' = ev.team === 'away' ? 'away' : 'home';
        const minStr = ev.added_time ? `${ev.minute}+${ev.added_time}'` : `${ev.minute ?? 0}'`;
        const text = `${ev.detail || ev.type || 'Event'}${ev.player ? ` · ${ev.player}` : ''}`;
        const mapped = mapRealEventToPitchZone(String(ev.type || ''), text, side);
        collectedEvents.push({
          id: `cons-ev-${minStr}-${idx}`,
          sortKey: (Number(ev.minute) || 0) * 1000 + (Number(ev.added_time) || 0) * 10 + idx,
          minuteLabel: minStr,
          side,
          actionType: mapped.actionType,
          actionLabel: mapped.actionLabel,
          text,
          player: ev.player,
          x: mapped.x,
          y: mapped.y,
          source: '',
        });
      });
    }

    // Detect authentic stat deltas between real API polls
    if (nextStats.dangerousAttacksHome > session.prevStats.dangerousAttacksHome) {
      session.lastStatsDeltaSide = 'home';
      session.lastStatsDeltaLabel = 'Dangerous Attack';
      session.lastStatsDeltaAt = now;
      this.pushBallPoint(session, 82, 50, 'home');
    } else if (nextStats.dangerousAttacksAway > session.prevStats.dangerousAttacksAway) {
      session.lastStatsDeltaSide = 'away';
      session.lastStatsDeltaLabel = 'Dangerous Attack';
      session.lastStatsDeltaAt = now;
      this.pushBallPoint(session, 18, 50, 'away');
    } else if (nextStats.cornersHome > session.prevStats.cornersHome) {
      session.lastStatsDeltaSide = 'home';
      session.lastStatsDeltaLabel = 'Corner';
      session.lastStatsDeltaAt = now;
      this.pushBallPoint(session, 96, 8, 'home');
    } else if (nextStats.cornersAway > session.prevStats.cornersAway) {
      session.lastStatsDeltaSide = 'away';
      session.lastStatsDeltaLabel = 'Corner';
      session.lastStatsDeltaAt = now;
      this.pushBallPoint(session, 4, 8, 'away');
    } else if (nextStats.shotsHome > session.prevStats.shotsHome) {
      session.lastStatsDeltaSide = 'home';
      session.lastStatsDeltaLabel = 'Attack';
      session.lastStatsDeltaAt = now;
      this.pushBallPoint(session, 84, 50, 'home');
    } else if (nextStats.shotsAway > session.prevStats.shotsAway) {
      session.lastStatsDeltaSide = 'away';
      session.lastStatsDeltaLabel = 'Attack';
      session.lastStatsDeltaAt = now;
      this.pushBallPoint(session, 16, 50, 'away');
    } else if (nextStats.attacksHome > session.prevStats.attacksHome) {
      session.lastStatsDeltaSide = 'home';
      session.lastStatsDeltaLabel = 'Attack';
      session.lastStatsDeltaAt = now;
      this.pushBallPoint(session, 70, 50, 'home');
    } else if (nextStats.attacksAway > session.prevStats.attacksAway) {
      session.lastStatsDeltaSide = 'away';
      session.lastStatsDeltaLabel = 'Attack';
      session.lastStatsDeltaAt = now;
      this.pushBallPoint(session, 30, 50, 'away');
    }

    session.prevStats = { ...session.stats };
    session.stats = nextStats;
    session.activeFeeds = Array.from(new Set(feeds));

    if (collectedEvents.length > 0) {
      collectedEvents.sort((a, b) => a.sortKey - b.sortKey);
      session.timeline = collectedEvents;
      const latest = collectedEvents[collectedEvents.length - 1];
      const sig = `${latest.minuteLabel}|${latest.side}|${latest.actionLabel}|${latest.text}`;
      if (sig !== session.lastEventSig) {
        session.lastEventSig = sig;
        session.lastRealUpdateAt = new Date().toISOString();
        this.pushBallPoint(session, latest.x, latest.y, latest.side === 'away' ? 'away' : 'home');
      }
    }
  }

  private checkRealScoreAndInjuryTransitions(session: MatchTrackerSession, match: MatchItem): void {
    const now = Date.now();
    const scoreLine = `${match.home_score ?? 0} - ${match.away_score ?? 0}`;

    // Real Injury Time announcement transition (like screenshot: "Injury time 4'")
    if (typeof match.added_time === 'number' && match.added_time > 0 && match.added_time !== session.lastAnnouncedAdded) {
      session.lastAnnouncedAdded = match.added_time;
      session.injuryOverlayUntil = now + 9_000;
      session.lastRealUpdateAt = new Date().toISOString();
    } else if (!match.added_time) {
      session.lastAnnouncedAdded = null;
    }

    // Real Goal transition
    if (
      session.lastHomeScore !== null &&
      session.lastAwayScore !== null &&
      match.home_score !== null &&
      match.away_score !== null
    ) {
      if (match.home_score > session.lastHomeScore) {
        const latestGoal = [...session.timeline].reverse().find((e) => e.side === 'home' && e.actionType === 'goal');
        this.pushBallPoint(session, 97, 50);
        session.activeEvent = {
          id: `real-goal-h-${now}`,
          type: 'goal',
          title: `GOAL! ${match.home_name}`,
          subtitle: latestGoal?.text || `${match.home_short} ${scoreLine} ${match.away_short}`,
          side: 'home',
          player: latestGoal?.player,
          minute: match.minute,
          scoreLine,
          timestamp: new Date().toISOString(),
          expiresAt: now + 9000,
        };
        session.lastRealUpdateAt = new Date().toISOString();
      } else if (match.away_score > session.lastAwayScore) {
        const latestGoal = [...session.timeline].reverse().find((e) => e.side === 'away' && e.actionType === 'goal');
        this.pushBallPoint(session, 3, 50);
        session.activeEvent = {
          id: `real-goal-a-${now}`,
          type: 'goal',
          title: `GOAL! ${match.away_name}`,
          subtitle: latestGoal?.text || `${match.home_short} ${scoreLine} ${match.away_short}`,
          side: 'away',
          player: latestGoal?.player,
          minute: match.minute,
          scoreLine,
          timestamp: new Date().toISOString(),
          expiresAt: now + 9000,
        };
        session.lastRealUpdateAt = new Date().toISOString();
      }
    }

    session.lastHomeScore = match.home_score;
    session.lastAwayScore = match.away_score;

    if (session.activeEvent && now > session.activeEvent.expiresAt) {
      session.activeEvent = null;
    }
  }

  async getFrame(matchId: string): Promise<TrackingFrame | null> {
    const match = goalLiveService.getRawMatchById(matchId);
    if (!match) return null;

    const session = this.getOrCreateSession(match);
    if (session.hydratedAt === 0) {
      await Promise.race([
        this.hydrateRealMatchTelemetry(session, match),
        new Promise<void>((resolve) => setTimeout(resolve, 1200)),
      ]);
    } else {
      void this.hydrateRealMatchTelemetry(session, match);
    }

    return this.composeFrame(session, match);
  }

  /** Instant synchronous tracking frame snapshot for Match Detail bootstrap (zero-wait pitch render) */
  getSnapshotFrame(matchId: string): TrackingFrame | null {
    const match = goalLiveService.getRawMatchById(matchId);
    if (!match) return null;
    const session = this.getOrCreateSession(match);
    if (session.hydratedAt === 0) {
      void this.hydrateRealMatchTelemetry(session, match);
    }
    return this.composeFrame(session, match);
  }

  private composeFrame(session: MatchTrackerSession, match: MatchItem): TrackingFrame {
    this.checkRealScoreAndInjuryTransitions(session, match);

    const now = Date.now();
    const stShort = (match.status_short || '').toUpperCase();
    const status: TrackingFrame['status'] =
      ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes(stShort) || match.status === 'finished'
        ? 'finished'
        : match.status === 'live' || ['1H', '2H', 'HT', 'ET', 'P', 'LIVE'].includes(stShort)
        ? 'live'
        : 'upcoming';

    const kit = resolveKitPair(session.homeColor, session.awayColor);
    const useExternal = Boolean(session.externalFramePatch && now < session.externalOverrideUntil);

    // Derive real tactical pitch state deterministically (ZERO random bot guessing!)
    const latestReal = session.timeline.length > 0 ? session.timeline[session.timeline.length - 1] : null;
    const recentStatDeltaValid = session.lastStatsDeltaSide && now - session.lastStatsDeltaAt < 18_000;
    const hasStatsSignal =
      session.stats.shotsHome +
        session.stats.shotsAway +
        session.stats.cornersHome +
        session.stats.cornersAway +
        session.stats.dangerousAttacksHome +
        session.stats.dangerousAttacksAway +
        session.stats.attacksHome +
        session.stats.attacksAway >
      0 ||
      session.stats.possessionHome !== 50;
    const hasEnoughData = useExternal || session.timeline.length > 0 || hasStatsSignal;

    let possSide: 'home' | 'away' =
      recentStatDeltaValid && session.lastStatsDeltaSide
        ? session.lastStatsDeltaSide
        : latestReal
        ? latestReal.side === 'away'
          ? 'away'
          : 'home'
        : session.stats.possessionAway > session.stats.possessionHome
        ? 'away'
        : 'home';

    let actionLabel =
      recentStatDeltaValid && session.lastStatsDeltaLabel
        ? session.lastStatsDeltaLabel
        : latestReal
        ? latestReal.actionLabel
        : hasEnoughData
        ? 'Ball Safe'
        : 'Waiting';

    let detailText = latestReal
      ? `${latestReal.minuteLabel} · ${latestReal.text}`
      : hasEnoughData
      ? `${possSide === 'home' ? match.home_name : match.away_name} in control`
      : 'Waiting for next verified live event';

    // Keep ball position anchored cleanly to real latest event or real team half (no fake vibration!)
    if (!latestReal && !recentStatDeltaValid) {
      const targetX = hasEnoughData ? (possSide === 'home' ? 35 : 65) : 50;
      this.pushBallPoint(session, targetX, 50, possSide);
    }

    let ballX = session.ballX;
    let ballY = session.ballY;
    let ballVisible = status === 'live' && stShort !== 'HT' && hasEnoughData;
    let players: TrackedPlayerDot[] = [];
    let source: TrackingFrame['source'] = session.activeEvent?.id.startsWith('admin-') ? 'admin-override' : 'real-multi-api';

    if (useExternal && session.externalFramePatch) {
      source = 'external-telemetry';
      const ext = session.externalFramePatch;
      if (ext.ball) {
        ballX = clamp(Number(ext.ball.x) || 50, 2, 98);
        ballY = clamp(Number(ext.ball.y) || 50, 4, 96);
        this.pushBallPoint(session, ballX, ballY, ext.possessionSide);
        ballVisible = true;
      }
      if (ext.possessionSide === 'home' || ext.possessionSide === 'away') possSide = ext.possessionSide;
      if (ext.actionLabel) actionLabel = ext.actionLabel;
      if (ext.detailText) detailText = ext.detailText;
      if (Array.isArray(ext.players) && ext.players.length > 0) {
        players = ext.players.map((p, idx) => ({
          id: `ext-${p.side}-${p.number}-${idx}`,
          number: Number(p.number) || idx + 1,
          name: p.name || `#${p.number}`,
          shortName: p.name || `#${p.number}`,
          side: p.side,
          x: clamp(Number(p.x) || 50, 2, 98),
          y: clamp(Number(p.y) || 50, 4, 96),
          role: p.isGoalkeeper ? 'GK' : 'MID',
          isGoalkeeper: Boolean(p.isGoalkeeper),
          hasBall: Math.hypot(p.x - ballX, p.y - ballY) < 6,
        }));
      }
    }

    const activePlayerName = latestReal?.player?.trim() || session.activeEvent?.player?.trim() || '';
    const verifiedPlayer =
      activePlayerName && status === 'live'
        ? {
            name: activePlayerName,
            shortName: formatShortPlayerName(activePlayerName),
            number: session.rosterNumbers.get(normalizePlayerLookupKey(activePlayerName)),
            side: (latestReal?.side === 'away' ? 'away' : latestReal?.side === 'home' ? 'home' : possSide) as 'home' | 'away',
            actionLabel,
          }
        : null;

    // Determine Center Overlay (matches screenshot: centered translucent dark card for Injury time / HT / FT / Goal / Card)
    let centerOverlay: TrackerCenterOverlay | null = null;
    if (status === 'finished') {
      centerOverlay = {
        kind: 'full_time',
        title: `Full Time · ${match.home_score ?? 0} - ${match.away_score ?? 0}`,
        subtitle: `${match.home_name} vs ${match.away_name}`,
        side: 'neutral',
      };
    } else if (status === 'upcoming') {
      centerOverlay = {
        kind: 'pre_match',
        title: 'Pre-Match',
        subtitle: match.venue || `${match.home_short} vs ${match.away_short}`,
        side: 'neutral',
      };
    } else if (stShort === 'HT') {
      centerOverlay = {
        kind: 'half_time',
        title: 'Half time',
        subtitle: `${match.home_short} ${match.home_score ?? 0} - ${match.away_score ?? 0} ${match.away_short}`,
        side: 'neutral',
      };
    } else if (session.activeEvent?.type === 'goal') {
      centerOverlay = {
        kind: 'goal',
        title: session.activeEvent.title,
        subtitle: session.activeEvent.subtitle,
        side: session.activeEvent.side,
      };
    } else if (session.activeEvent && (session.activeEvent.type === 'red_card' || session.activeEvent.type === 'yellow_card')) {
      centerOverlay = {
        kind: 'card',
        title: session.activeEvent.title,
        subtitle: session.activeEvent.subtitle,
        side: session.activeEvent.side,
      };
    } else if (
      typeof match.added_time === 'number' &&
      match.added_time > 0 &&
      (now < session.injuryOverlayUntil || (match.minute ?? 0) === 45 || (match.minute ?? 0) === 90)
    ) {
      centerOverlay = {
        kind: 'injury_time',
        title: 'Injury time',
        subtitle: `${match.added_time}'`,
        side: 'neutral',
      };
      ballVisible = false;
    }

    const possTeamName = possSide === 'home' ? match.home_name : match.away_name;
    const possTeamShort = possSide === 'home' ? match.home_short : match.away_short;
    const possColor = possSide === 'home' ? kit.homeColor : kit.awayColor;
    const progress = possSide === 'home' ? ballX : 100 - ballX;
    const zone: TrackingFrame['tacticalState']['zone'] =
      actionLabel === 'Goal!'
        ? 'goal'
        : progress >= 80
        ? 'danger'
        : progress >= 55
        ? 'attack'
        : progress >= 42
        ? 'midfield'
        : 'safe';

    return {
      matchId: match.id,
      timestamp: new Date().toISOString(),
      source,
      hasEnoughData,
      verifiedPlayer,
      activeFeeds: [],
      lastRealUpdateAt: session.lastRealUpdateAt,
      enabled: this.isEnabledForMatch(match.id),
      status,
      statusShort: stShort || 'NS',
      addedTime: match.added_time ?? null,
      home: {
        name: match.home_name,
        short: match.home_short,
        color: kit.homeColor,
        textColor: kit.homeText,
        score: match.home_score,
      },
      away: {
        name: match.away_name,
        short: match.away_short,
        color: kit.awayColor,
        textColor: kit.awayText,
        score: match.away_score,
      },
      tacticalState: {
        side: possSide,
        teamName: possTeamName,
        teamShort: possTeamShort,
        color: possColor,
        actionLabel,
        detailText,
        zone,
        wedgeHalf: possSide,
      },
      ball: {
        x: ballX,
        y: ballY,
        prevX: session.prevBallX,
        prevY: session.prevBallY,
        trail: session.trail,
        visible: ballVisible,
      },
      centerOverlay,
      activeEvent: session.activeEvent,
      recentRealEvents: [...session.timeline]
        .slice(-8)
        .reverse()
        .map((e) => ({
          id: e.id,
          minute: e.minuteLabel,
          side: e.side,
          action: e.actionLabel,
          text: e.text,
        })),
      stats: { ...session.stats },
      players,
      viewers: this.viewersByMatch.get(match.id) || 0,
      showBallTrail: this.config.showBallTrail,
    };
  }

  /** Admin manual event push / override on a tracked match */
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
      corner: `Corner`,
      dangerous_attack: `Dangerous Attack`,
      attack: `Attack`,
      ball_safe: `Ball Safe`,
      shot: `Attack / Shot`,
      free_kick: `Free Kick`,
      offside: `Offside`,
      var: `VAR Review`,
      half_time: `Half Time`,
      full_time: `Full Time`,
      injury_time: `Injury Time`,
      kickoff: `Kick Off`,
    };
    const ev: TrackerActiveEvent = {
      id: `admin-${payload.type}-${now}`,
      type: payload.type,
      title: payload.title?.trim() || labelMap[payload.type] || 'Match Event',
      subtitle:
        payload.subtitle?.trim() ||
        (payload.player ? `${payload.player} (${match.minute ?? 0}') · ${scoreLine}` : `${teamName} · ${scoreLine}`),
      side,
      player: payload.player,
      minute: match.minute,
      scoreLine,
      timestamp: new Date().toISOString(),
      expiresAt: now + 9000,
    };
    session.activeEvent = ev;
    session.lastRealUpdateAt = new Date().toISOString();
    if (side === 'home' || side === 'away') {
      session.lastStatsDeltaSide = side;
      session.lastStatsDeltaLabel = labelMap[payload.type];
      session.lastStatsDeltaAt = now;
      if (payload.type === 'goal') this.pushBallPoint(session, side === 'home' ? 97 : 3, 50, side);
      else if (payload.type === 'corner') this.pushBallPoint(session, side === 'home' ? 96 : 4, 8, side);
      else if (payload.type === 'dangerous_attack' || payload.type === 'shot') this.pushBallPoint(session, side === 'home' ? 84 : 16, 50, side);
      else this.pushBallPoint(session, side === 'home' ? 36 : 64, 50, side);
    }
    return ev;
  }

  /** External Telemetry Ingestion Hook (plug in future real x/y coordinate provider seamlessly) */
  ingestExternalTelemetry(
    matchId: string,
    payload: ExternalTelemetryPayload
  ): { ok: boolean; matchId: string; activeUntil: string } | null {
    const match = goalLiveService.getRawMatchById(matchId);
    if (!match) return null;
    const session = this.getOrCreateSession(match);
    session.externalFramePatch = payload;
    session.externalOverrideUntil = Date.now() + 15_000;
    session.lastRealUpdateAt = new Date().toISOString();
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
    const activeMatches = liveMatches.slice(0, 35).map((m) => {
      const sess = this.sessions.get(m.id);
      const latest = sess?.timeline?.[sess.timeline.length - 1];
      return {
        id: m.id,
        league_name: m.league_name,
        home_name: m.home_name,
        away_name: m.away_name,
        home_score: m.home_score,
        away_score: m.away_score,
        clock_display: m.clock_display,
        status_short: m.status_short,
        added_time: m.added_time ?? null,
        viewers: this.viewersByMatch.get(m.id) || 0,
        disabled: this.config.disabledMatchIds.includes(m.id),
        source: sess && Date.now() < sess.externalOverrideUntil ? 'external-telemetry' : 'real-multi-api',
        activeFeeds: sess?.activeFeeds || [],
        latestAction: latest ? `${latest.minuteLabel} ${latest.actionLabel}: ${latest.text}` : sess?.lastStatsDeltaLabel || null,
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

  /** Pre-hydrates real multi-source telemetry for a live match in background (called by Football Agents) */
  async syncMatchTelemetryNow(match: MatchItem): Promise<void> {
    if (!this.config.enabled || this.config.disabledMatchIds.includes(match.id)) return;
    const session = this.getOrCreateSession(match);
    await this.hydrateRealMatchTelemetry(session, match);
    this.checkRealScoreAndInjuryTransitions(session, match);
  }

  /** Fast O(N) cleanup of idle/expired telemetry sessions & overlays (called by 1s Cache Cleaner Agent) */
  purgeStaleSessions(maxIdleMs = 8 * 60_000): number {
    const now = Date.now();
    const cutoff = now - maxIdleMs;
    let purged = 0;
    for (const [id, sess] of this.sessions.entries()) {
      if (sess.activeEvent && now > sess.activeEvent.expiresAt) {
        sess.activeEvent = null;
      }
      if ((this.viewersByMatch.get(id) || 0) === 0 && sess.lastTouchedAt < cutoff) {
        this.sessions.delete(id);
        purged++;
      }
    }
    return purged;
  }

  /** Flush all cached sessions on explicit Admin cache flush */
  flushAllSessions(): number {
    const count = this.sessions.size;
    this.sessions.clear();
    return count;
  }

  getWarmStats(): { activeSessionsCount: number; totalViewers: number; watchedMatchIds: string[] } {
    const watchedMatchIds = Array.from(this.viewersByMatch.entries())
      .filter(([, count]) => count > 0)
      .map(([id]) => id);
    const totalViewers = Array.from(this.viewersByMatch.values()).reduce((a, b) => a + b, 0);
    return {
      activeSessionsCount: this.sessions.size,
      totalViewers,
      watchedMatchIds,
    };
  }
}

export const ballTrackingService = new BallTrackingService();
