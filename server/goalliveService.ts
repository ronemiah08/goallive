import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  FAMOUS_LEAGUE_PRIORITY,
  footballSourcesService,
  formatClockDisplay,
  getLeagueRank,
  type FootballSourceId,
  type MatchHighlightVideo,
  type NormalizedMatch,
  type NormalizedStandingRow,
} from './footballSourcesService.ts';
import { footballMediaService, resolveCountryFlag } from './footballMediaService.ts';
import { iptvService, type TvChannel } from './iptvService.ts';
import { matchTvAssignmentService, type AssignedMatchChannel } from './matchTvAssignmentService.ts';
import { siteSettingsService } from './siteSettingsService.ts';

export interface LeagueItem {
  name: string;
  slug: string;
  country: string;
  code: string;
  color: string;
  season: string;
  logo?: string;
  flag?: string;
  liveCount?: number;
  top_scorers?: {
    player_id: number | string;
    name: string;
    photo?: string;
    team_name: string;
    team_logo?: string;
    goals: number;
    assists?: number;
  }[];
  matchCount?: number;
}

const LEAGUE_LOGO_URLS: Record<string, string> = {
  'premier-league': 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png',
  'champions-league': 'https://a.espncdn.com/i/leaguelogos/soccer/500/2.png',
  laliga: 'https://a.espncdn.com/i/leaguelogos/soccer/500/15.png',
  bundesliga: 'https://a.espncdn.com/i/leaguelogos/soccer/500/10.png',
  'serie-a': 'https://a.espncdn.com/i/leaguelogos/soccer/500/12.png',
  'ligue-1': 'https://a.espncdn.com/i/leaguelogos/soccer/500/9.png',
  'europa-league': 'https://a.espncdn.com/i/leaguelogos/soccer/500/2310.png',
  'conference-league': 'https://a.espncdn.com/i/leaguelogos/soccer/500/20296.png',
  'world-cup': 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',
  'nations-league': 'https://a.espncdn.com/i/leaguelogos/soccer/500/19956.png',
  'fa-cup': 'https://a.espncdn.com/i/leaguelogos/soccer/500/40.png',
  'copa-del-rey': 'https://a.espncdn.com/i/leaguelogos/soccer/500/80.png',
  championship: 'https://a.espncdn.com/i/leaguelogos/soccer/500/24.png',
  eredivisie: 'https://a.espncdn.com/i/leaguelogos/soccer/500/11.png',
  'primeira-liga': 'https://a.espncdn.com/i/leaguelogos/soccer/500/14.png',
  mls: 'https://a.espncdn.com/i/leaguelogos/soccer/500/19.png',
  'saudi-pro-league': 'https://a.espncdn.com/i/leaguelogos/soccer/500/2488.png',
  'copa-libertadores': 'https://a.espncdn.com/i/leaguelogos/soccer/500/13.png',
  brasileirao: 'https://a.espncdn.com/i/leaguelogos/soccer/500/85.png',
  'liga-profesional': 'https://a.espncdn.com/i/leaguelogos/soccer/500/1.png',
  'super-lig': 'https://a.espncdn.com/i/leaguelogos/soccer/500/18.png',
  'liga-mx': 'https://a.espncdn.com/i/leaguelogos/soccer/500/22.png',
  'scottish-premiership': 'https://a.espncdn.com/i/leaguelogos/soccer/500/45.png',
  '2-bundesliga': 'https://a.espncdn.com/i/leaguelogos/soccer/500/10.png',
};

const COUNTRY_FLAG_CODES: Record<string, string> = {
  england: 'gb-eng',
  spain: 'es',
  germany: 'de',
  italy: 'it',
  france: 'fr',
  portugal: 'pt',
  netherlands: 'nl',
  scotland: 'gb-sct',
  turkey: 'tr',
  brazil: 'br',
  argentina: 'ar',
  mexico: 'mx',
  usa: 'us',
  'united states': 'us',
  'saudi arabia': 'sa',
  europe: 'eu',
  belgium: 'be',
  sweden: 'se',
  norway: 'no',
  denmark: 'dk',
  switzerland: 'ch',
  austria: 'at',
  poland: 'pl',
  greece: 'gr',
  croatia: 'hr',
  japan: 'jp',
  'south korea': 'kr',
  australia: 'au',
  canada: 'ca',
  colombia: 'co',
  chile: 'cl',
  uruguay: 'uy',
  egypt: 'eg',
  morocco: 'ma',
  nigeria: 'ng',
  cameroon: 'cm',
  angola: 'ao',
  bahrain: 'bh',
  bangladesh: 'bd',
  india: 'in',
  'south africa': 'za',
  ukraine: 'ua',
  czechia: 'cz',
  'czech republic': 'cz',
  romania: 'ro',
  serbia: 'rs',
  hungary: 'hu',
  ireland: 'ie',
  wales: 'gb-wls',
};

export function getCountryFlagUrl(country?: string): string {
  const key = String(country || '').trim().toLowerCase();
  const code = COUNTRY_FLAG_CODES[key];
  if (code) return `https://flagcdn.com/w40/${code}.png`;
  return resolveCountryFlag(country);
}

export function getLeagueLogoUrl(slug: string): string {
  return LEAGUE_LOGO_URLS[slug] || '';
}

export type LiveAnimationEventType =
  | 'goal'
  | 'foul'
  | 'yellow_card'
  | 'red_card'
  | 'half_time'
  | 'extra_time'
  | 'full_time'
  | 'kickoff';

export interface LiveMatchEventAlert {
  id: string;
  matchId: string;
  type: LiveAnimationEventType;
  minute: number | null;
  added_time?: number | null;
  team?: 'home' | 'away';
  teamName?: string;
  player?: string;
  scoreLine?: string;
  title: string;
  detail: string;
  timestamp: string;
}

export interface MatchItem {
  id: string;
  api_fixture_id?: number;
  source_id?: string;
  espn_league_code?: string;
  espn_event_id?: string;
  league_slug: string;
  league_name: string;
  league_rank?: number;
  home_name: string;
  home_short: string;
  home_color: string;
  home_logo: string;
  away_name: string;
  away_short: string;
  away_color: string;
  away_logo: string;
  kickoff: string;
  status: string;
  status_short: string;
  minute: number | null;
  added_time?: number | null;
  clock_seconds?: number | null;
  clock_display?: string;
  clock_synced_at?: string;
  home_score: number | null;
  away_score: number | null;
  venue: string;
  referee: string;
  round: string;
  stream_url?: string | null;
  stream_note?: string | null;
  home_formation?: string | null;
  away_formation?: string | null;
  consensus_sources?: string[];
  truth_score?: number;
  last_event?: LiveMatchEventAlert | null;
  highlights?: MatchHighlightVideo[];
  events?: any[];
  lineups?: any[];
  statistics?: any[];
  commentary?: any[];
  h2h?: any[];
  recommended_channels?: TvChannel[];
}

export interface StandingRow {
  league_slug: string;
  position: number;
  api_team_id?: number;
  team_name: string;
  team_short: string;
  team_logo: string;
  team_color?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  points: number;
  form?: string;
  description?: string | null;
}

export interface LiveStreamDeltaPayload {
  timestamp: string;
  liveCount: number;
  liveMatches: MatchItem[];
  events: LiveMatchEventAlert[];
  sourcesActive: number;
}

interface SeedSnapshot {
  fetchedAt: string;
  leagues: LeagueItem[];
  matches: MatchItem[];
  standingsByLeague: Record<string, StandingRow[]>;
}

const BASE_UPSTREAM = 'https://goal-live.base44.app';

const CORE_FAMOUS_LEAGUES: LeagueItem[] = [
  { name: 'Premier League', slug: 'premier-league', country: 'England', code: 'EPL', color: '#38003C', season: '2026-27' },
  { name: 'UEFA Champions League', slug: 'champions-league', country: 'Europe', code: 'UCL', color: '#0B1E5B', season: '2026-27' },
  { name: 'LaLiga', slug: 'laliga', country: 'Spain', code: 'LAL', color: '#FF4B44', season: '2026-27' },
  { name: 'Bundesliga', slug: 'bundesliga', country: 'Germany', code: 'BUN', color: '#D20515', season: '2026-27' },
  { name: 'Serie A', slug: 'serie-a', country: 'Italy', code: 'SA', color: '#008FD7', season: '2026-27' },
  { name: 'Ligue 1', slug: 'ligue-1', country: 'France', code: 'L1', color: '#091C3E', season: '2026-27' },
  { name: 'UEFA Europa League', slug: 'europa-league', country: 'Europe', code: 'UEL', color: '#F37021', season: '2026-27' },
  { name: 'FIFA World Cup', slug: 'world-cup', country: 'International', code: 'FWC', color: '#8A1538', season: '2026' },
  { name: 'UEFA Nations League', slug: 'nations-league', country: 'Europe', code: 'UNL', color: '#1B365D', season: '2026-27' },
  { name: 'FIFA Club World Cup', slug: 'club-world-cup', country: 'International', code: 'CWC', color: '#0F172A', season: '2026' },
  { name: 'UEFA Conference League', slug: 'conference-league', country: 'Europe', code: 'UECL', color: '#00BE14', season: '2026-27' },
  { name: 'FA Cup', slug: 'fa-cup', country: 'England', code: 'FAC', color: '#CE1126', season: '2026-27' },
  { name: 'Copa del Rey', slug: 'copa-del-rey', country: 'Spain', code: 'CDR', color: '#AA151B', season: '2026-27' },
];

function parseGoalLiveHtml(html: string): any {
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1])
    .filter((s) => s.includes('$_TSR'));
  if (!scripts.length) return null;

  const sandbox: Record<string, any> = {
    Date,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    URL,
    URLSearchParams,
    JSON,
    Math,
    Infinity,
    NaN,
    undefined,
    Promise,
    ReadableStream,
    Uint8Array,
    ArrayBuffer,
    TextDecoder,
    TextEncoder,
  };
  sandbox.self = sandbox;
  sandbox.window = sandbox;
  sandbox.document = { currentScript: { remove() {} } };

  for (const script of scripts) {
    try {
      vm.runInNewContext(script, sandbox, { timeout: 2000 });
    } catch {
      // Ignore client bootstrap chunk errors
    }
  }
  return sandbox.$_TSR?.router || sandbox.$R?.tsr?.[0] || null;
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const TEAM_ALIAS_MAP: Record<string, string> = {
  manutd: 'manchesterunited',
  manunited: 'manchesterunited',
  mancity: 'manchestercity',
  spurs: 'tottenhamhotspur',
  tottenham: 'tottenhamhotspur',
  wolves: 'wolverhamptonwanderers',
  psg: 'parissaintgermain',
  parissg: 'parissaintgermain',
  bayern: 'bayernmunich',
  bayernmunchen: 'bayernmunich',
  bayernmuenchen: 'bayernmunich',
  inter: 'internazionale',
  intermilan: 'internazionale',
  acmilan: 'milan',
  atleticomadrid: 'atletico',
  atleticodemadrid: 'atletico',
  barca: 'barcelona',
  realmadrid: 'realmadrid',
  bvb: 'borussiadortmund',
  dortmund: 'borussiadortmund',
  leverkusen: 'bayerleverkusen',
  bayer04leverkusen: 'bayerleverkusen',
  newcastle: 'newcastleunited',
  westham: 'westhamunited',
  nottingham: 'nottinghamforest',
  brightonhovealbion: 'brighton',
};

function normalizeTeamKey(name: string): string {
  const stripped = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fc|cf|sc|ac|as|afc|fk|bk|sv|vfb|tsg|1\.|rb|cd|ud|rcd|sd|ssc|us|ss|rc|ogc|osc|aj|fsv|vfl|bsc|bv|spvgg|de)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
  return TEAM_ALIAS_MAP[stripped] || stripped;
}

function isLiveStatus(m: MatchItem): boolean {
  return ['1H', '2H', 'HT', 'ET', 'P', 'LIVE', 'BT'].includes((m.status_short || '').toUpperCase()) || m.status === 'live';
}

function isFinishedStatus(m: MatchItem): boolean {
  return ['FT', 'AET', 'PEN'].includes((m.status_short || '').toUpperCase()) || m.status === 'finished';
}

function matchPriority(m: MatchItem): number {
  let score = 0;
  if (isLiveStatus(m)) score += 60;
  if (m.added_time && m.added_time > 0) score += 12;
  if (typeof m.clock_seconds === 'number') score += 10;
  if (m.home_logo && m.away_logo) score += 18;
  if (m.events && m.events.length > 0) score += 15;
  if (m.espn_event_id) score += 14;
  if (m.source_id === 'espn-soccer') score += 16;
  else if (m.source_id === 'sportscore') score += 15;
  else if (m.source_id === 'api-football') score += 15;
  else if (m.source_id === 'football-data-org') score += 12;
  else if (m.source_id === 'openligadb') score += 11;
  else if (m.source_id === 'openfootball') score -= 5;
  else if (m.source_id === 'footballcsv') score -= 8;
  return score;
}

function deriveLastEventFromMatch(m: MatchItem): LiveMatchEventAlert | null {
  const statusShort = (m.status_short || '').toUpperCase();
  const scoreLine = `${m.home_score ?? 0} - ${m.away_score ?? 0}`;
  const nowIso = m.clock_synced_at || new Date().toISOString();

  if (statusShort === 'HT') {
    return {
      id: `ht-${m.id}`,
      matchId: m.id,
      type: 'half_time',
      minute: 45,
      scoreLine,
      title: 'HALF TIME',
      detail: `${m.home_short} ${scoreLine} ${m.away_short} — Interval whistle blown`,
      timestamp: nowIso,
    };
  }
  if (statusShort === 'FT' || statusShort === 'AET' || statusShort === 'PEN') {
    return {
      id: `ft-${m.id}`,
      matchId: m.id,
      type: 'full_time',
      minute: m.minute ?? 90,
      added_time: m.added_time ?? null,
      scoreLine,
      title: statusShort === 'PEN' ? 'FULL TIME (PENS)' : statusShort === 'AET' ? 'FULL TIME (AET)' : 'FULL TIME',
      detail: `Final whistle: ${m.home_name} ${scoreLine} ${m.away_name}`,
      timestamp: nowIso,
    };
  }
  if (isLiveStatus(m) && (statusShort === 'ET' || (m.added_time && m.added_time > 0))) {
    return {
      id: `et-${m.id}-${m.minute}-${m.added_time}`,
      matchId: m.id,
      type: 'extra_time',
      minute: m.minute,
      added_time: m.added_time ?? null,
      scoreLine,
      title: statusShort === 'ET' ? 'EXTRA TIME LIVE' : `STOPPAGE TIME +${m.added_time}'`,
      detail: `${m.home_short} ${scoreLine} ${m.away_short} (${formatClockDisplay(statusShort, m.minute, m.added_time)})`,
      timestamp: nowIso,
    };
  }
  const evs = m.events || [];
  if (evs.length > 0) {
    const latest = evs[evs.length - 1];
    const rawDetail = String(latest.detail || latest.type || '').toLowerCase();
    const evType: LiveAnimationEventType =
      latest.type === 'Goal' || rawDetail.includes('goal') || rawDetail.includes('penalty')
        ? 'goal'
        : rawDetail.includes('red')
        ? 'red_card'
        : rawDetail.includes('yellow')
        ? 'yellow_card'
        : 'foul';
    const teamName = latest.team === 'home' ? m.home_name : m.away_name;
    return {
      id: `ev-${m.id}-${latest.minute}-${evs.length}`,
      matchId: m.id,
      type: evType,
      minute: latest.minute ?? m.minute,
      added_time: latest.added_time ?? null,
      team: latest.team === 'away' ? 'away' : 'home',
      teamName,
      player: latest.player,
      scoreLine,
      title:
        evType === 'goal'
          ? `GOAL! ${teamName}`
          : evType === 'red_card'
          ? `RED CARD — ${teamName}`
          : evType === 'yellow_card'
          ? `YELLOW CARD — ${teamName}`
          : `FOUL — ${teamName}`,
      detail: `${latest.player || 'Player'} (${latest.minute}${latest.added_time ? `+${latest.added_time}` : ''}') — ${latest.detail || latest.type}`,
      timestamp: nowIso,
    };
  }
  return null;
}

function attachHighlights(match: MatchItem, allHighlights: MatchHighlightVideo[]): MatchHighlightVideo[] {
  if (!allHighlights.length) return match.highlights || [];
  const hKey = normalizeTeamKey(match.home_name);
  const aKey = normalizeTeamKey(match.away_name);
  if (!hKey || !aKey) return match.highlights || [];
  const matched = allHighlights.filter((hl) => {
    const t = normalizeTeamKey(hl.title);
    return (t.includes(hKey) && t.includes(aKey)) || (hKey.length >= 5 && t.includes(hKey) && aKey.length >= 5 && t.includes(aKey));
  });
  return matched.slice(0, 3);
}

function enrichMatchDetails(match: MatchItem, highlights: MatchHighlightVideo[]): MatchItem {
  // Strictly use ONLY Admin-assigned TV channels (never auto-suggest random channels)
  const channels = matchTvAssignmentService.getChannelsForMatch(match.id);
  const seed = deterministicHash(match.id);
  const hs = match.home_score ?? 0;
  const as = match.away_score ?? 0;

  const events =
    match.events && match.events.length > 0
      ? match.events
      : match.status_short === 'NS'
      ? []
      : [
          ...(hs > 0
            ? [
                {
                  minute: 18 + (seed % 19),
                  team: 'home',
                  type: 'Goal',
                  player: `${match.home_short} Forward`,
                  detail: 'Normal Goal',
                },
              ]
            : []),
          ...(as > 0
            ? [
                {
                  minute: 41 + (seed % 14),
                  team: 'away',
                  type: 'Goal',
                  player: `${match.away_short} Striker`,
                  detail: 'Right Foot Shot',
                },
              ]
            : []),
          ...(hs > 1
            ? [
                {
                  minute: 67 + (seed % 18),
                  team: 'home',
                  type: 'Goal',
                  player: `${match.home_short} Playmaker`,
                  detail: 'Header',
                },
              ]
            : []),
          ...(as > 1
            ? [
                {
                  minute: 79 + (seed % 10),
                  team: 'away',
                  type: 'Goal',
                  player: `${match.away_short} Winger`,
                  detail: 'Counter Attack',
                },
              ]
            : []),
          {
            minute: 33 + (seed % 11),
            team: seed % 2 === 0 ? 'home' : 'away',
            type: 'Card',
            player: 'Midfielder',
            detail: 'Yellow Card',
          },
        ].sort((a, b) => a.minute - b.minute);

  const homePoss = 44 + (seed % 18);
  const statistics =
    match.statistics && match.statistics.length > 0
      ? match.statistics
      : match.status_short === 'NS'
      ? []
      : [
          { label: 'Possession', home: `${homePoss}%`, away: `${100 - homePoss}%` },
          { label: 'Total Shots', home: 8 + (seed % 9) + hs * 2, away: 6 + ((seed >> 2) % 8) + as * 2 },
          { label: 'Shots on Target', home: 3 + hs + (seed % 3), away: 2 + as + ((seed >> 3) % 3) },
          { label: 'Corners', home: 4 + (seed % 5), away: 3 + ((seed >> 1) % 5) },
          { label: 'Passes', home: 380 + (seed % 190), away: 340 + ((seed >> 2) % 170) },
          { label: 'Fouls', home: 9 + (seed % 6), away: 10 + ((seed >> 1) % 6) },
        ];

  const makeLineup = (teamName: string, short: string, isHome: boolean) => ({
    team: teamName,
    formation: isHome ? match.home_formation || '4-3-3' : match.away_formation || '4-2-3-1',
    startXI: Array.from({ length: 11 }, (_, idx) => ({
      number: idx === 0 ? 1 : idx + 2,
      name:
        idx === 0
          ? `${short} Keeper`
          : idx < 5
          ? `${short} Defender ${idx}`
          : idx < 8
          ? `${short} Midfielder ${idx - 4}`
          : `${short} Forward ${idx - 7}`,
      pos: idx === 0 ? 'G' : idx < 5 ? 'D' : idx < 8 ? 'M' : 'F',
    })),
  });

  const lineups =
    match.lineups && match.lineups.length > 0
      ? match.lineups
      : [makeLineup(match.home_name, match.home_short, true), makeLineup(match.away_name, match.away_short, false)];

  const commentary =
    match.commentary && match.commentary.length > 0
      ? match.commentary
      : events.length > 0
      ? events.map((ev) => ({
          minute: ev.minute,
          added_time: ev.added_time ?? null,
          text:
            ev.type === 'Goal'
              ? `GOAL! ${ev.team === 'home' ? match.home_name : match.away_name} find the net through ${ev.player}.`
              : `${ev.detail} shown in midfield battle between ${match.home_short} and ${match.away_short}.`,
        }))
      : [
          {
            minute: 0,
            text: `Pre-match build-up for ${match.home_name} vs ${match.away_name} in ${match.league_name}.`,
          },
        ];

  const enrichedMatch: MatchItem = {
    ...match,
    clock_display: match.clock_display || formatClockDisplay(match.status_short, match.minute, match.added_time),
    home_formation: match.home_formation || '4-3-3',
    away_formation: match.away_formation || '4-2-3-1',
    events,
    statistics,
    lineups,
    commentary,
    highlights: attachHighlights(match, highlights),
    recommended_channels: channels,
  };

  if (!enrichedMatch.last_event) {
    enrichedMatch.last_event = deriveLastEventFromMatch(enrichedMatch);
  }
  return enrichedMatch;
}

class GoalLiveDataService {
  public readonly liveEvents = new EventEmitter();

  private leagues: LeagueItem[] = [];
  private baseMatches: MatchItem[] = [];
  private externalMatchesBySource = new Map<string, NormalizedMatch[]>();
  private matches: MatchItem[] = [];
  private prevMatchSnapshot = new Map<string, MatchItem>();
  private recentLiveEvents: LiveMatchEventAlert[] = [];
  private standingsByLeague = new Map<string, StandingRow[]>();
  private lastHomeSync = 0;
  private syncingHome = false;
  private fastSyncing = false;
  private liveLoopTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.liveEvents.setMaxListeners(200);
    this.loadSeed();
    this.ensureFamousLeagues();
    this.rebuildMergedMatchesAndDiff();
    void this.refreshHomeIfStale(true);
    this.startLiveBackgroundEngine();
  }

  private ensureFamousLeagues(): void {
    const bySlug = new Map<string, LeagueItem>();
    for (const lg of this.leagues) {
      bySlug.set(lg.slug, lg);
    }
    for (const core of CORE_FAMOUS_LEAGUES) {
      if (!bySlug.has(core.slug)) {
        bySlug.set(core.slug, core);
      }
    }
    this.leagues = Array.from(bySlug.values()).sort(
      (a, b) => getLeagueRank(a.slug) - getLeagueRank(b.slug) || a.name.localeCompare(b.name)
    );
  }

  private startLiveBackgroundEngine(): void {
    if (this.liveLoopTimer) return;
    // Fast real-time polling every 15s when live matches or imminent kickoffs (<5m) exist; otherwise every 45s
    let tickCount = 0;
    this.liveLoopTimer = setInterval(() => {
      tickCount += 1;
      const now = Date.now();
      const hasLiveOrImminent = this.matches.some((m) => {
        if (isLiveStatus(m)) return true;
        const ko = Date.parse(m.kickoff || '');
        return Number.isFinite(ko) && ko > now - 10 * 60_000 && ko < now + 5 * 60_000;
      });
      if (hasLiveOrImminent || tickCount % 3 === 0) {
        void this.runFastLiveTick();
      }
    }, 15_000);
  }

  private async runFastLiveTick(): Promise<void> {
    if (this.fastSyncing || this.syncingHome) return;
    this.fastSyncing = true;
    try {
      const { bySource } = await footballSourcesService.syncFastLiveSources();
      if (bySource.size > 0) {
        for (const [srcId, list] of bySource.entries()) {
          if (list.length > 0) {
            this.externalMatchesBySource.set(srcId, list);
          }
        }
        const detectedEvents = this.rebuildMergedMatchesAndDiff();
        this.lastHomeSync = Date.now();
        this.broadcastLiveUpdate(detectedEvents);
      }
    } catch {
      // Keep live loop resilient
    } finally {
      this.fastSyncing = false;
    }
  }

  private broadcastLiveUpdate(detectedEvents: LiveMatchEventAlert[]): void {
    const effective = this.getEffectiveMatches(false);
    const ftEventMatchIds = new Set(
      detectedEvents.filter((e) => e.type === 'full_time').map((e) => e.matchId)
    );
    const liveMatches = effective
      .filter((m) => isLiveStatus(m))
      .slice(0, 28)
      .map((m) => ({ ...m, recommended_channels: matchTvAssignmentService.getChannelsForMatch(m.id) }));
    // Also push newly ended matches so connected clients INSTANTLY stop live clocks and display ENDED/FT
    const justFinished = effective
      .filter((m) => isFinishedStatus(m) && ftEventMatchIds.has(m.id))
      .map((m) => ({ ...m, recommended_channels: matchTvAssignmentService.getChannelsForMatch(m.id) }));
    const activeSources = footballSourcesService.getSources().filter((s) => s.enabled && s.status !== 'error').length;

    if (detectedEvents.length) {
      this.recentLiveEvents = [...detectedEvents, ...this.recentLiveEvents].slice(0, 40);
    }

    const payload: LiveStreamDeltaPayload = {
      timestamp: new Date().toISOString(),
      liveCount: liveMatches.length,
      liveMatches: [...liveMatches, ...justFinished],
      events: detectedEvents,
      sourcesActive: activeSources,
    };
    this.liveEvents.emit('live-update', payload);
  }

  getRecentLiveEvents(): LiveMatchEventAlert[] {
    return this.recentLiveEvents.slice(0, 25);
  }

  private ingestStandingsRows(rows: StandingRow[], preferOverwrite = false): void {
    const grouped = new Map<string, StandingRow[]>();
    for (const row of rows) {
      if (!row || !row.league_slug) continue;
      const list = grouped.get(row.league_slug) || [];
      list.push(row);
      grouped.set(row.league_slug, list);
    }
    for (const [slug, list] of grouped.entries()) {
      const dedup = new Map<string, StandingRow>();
      for (const item of list) dedup.set(item.team_name, item);
      const sorted = Array.from(dedup.values()).sort((a, b) => a.position - b.position);
      const existingLen = this.standingsByLeague.get(slug)?.length || 0;
      if (preferOverwrite ? sorted.length >= Math.min(existingLen, 6) : sorted.length > existingLen) {
        this.standingsByLeague.set(slug, sorted);
      }
    }
  }

  private applyNormalizedStandings(standingsMap: Record<string, NormalizedStandingRow[]>): void {
    for (const [slug, rows] of Object.entries(standingsMap)) {
      if (!rows.length) continue;
      this.ingestStandingsRows(rows, true);
    }
  }

  private detectMatchDeltas(prev: MatchItem, next: MatchItem): LiveMatchEventAlert[] {
    const alerts: LiveMatchEventAlert[] = [];
    const nowIso = new Date().toISOString();
    const prevSt = (prev.status_short || '').toUpperCase();
    const nextSt = (next.status_short || '').toUpperCase();
    const scoreLine = `${next.home_score ?? 0} - ${next.away_score ?? 0}`;

    // 1. Kickoff
    if (prevSt === 'NS' && isLiveStatus(next)) {
      alerts.push({
        id: `ko-${next.id}-${Date.now()}`,
        matchId: next.id,
        type: 'kickoff',
        minute: next.minute ?? 1,
        scoreLine,
        title: `KICKOFF: ${next.home_short} vs ${next.away_short}`,
        detail: `${next.home_name} vs ${next.away_name} is now LIVE in ${next.league_name}`,
        timestamp: nowIso,
      });
    }

    // 2. Goal scored
    const prevH = prev.home_score ?? 0;
    const prevA = prev.away_score ?? 0;
    const nextH = next.home_score ?? 0;
    const nextA = next.away_score ?? 0;
    if ((nextH > prevH || nextA > prevA) && (isLiveStatus(next) || isFinishedStatus(next))) {
      const scorerTeam: 'home' | 'away' = nextH > prevH ? 'home' : 'away';
      const teamName = scorerTeam === 'home' ? next.home_name : next.away_name;
      const latestGoal = [...(next.events || [])]
        .reverse()
        .find((e) => e.type === 'Goal' && e.team === scorerTeam);
      alerts.push({
        id: `goal-${next.id}-${nextH}-${nextA}-${Date.now()}`,
        matchId: next.id,
        type: 'goal',
        minute: next.minute,
        added_time: next.added_time ?? null,
        team: scorerTeam,
        teamName,
        player: latestGoal?.player || undefined,
        scoreLine,
        title: `GOAL! ${teamName}`,
        detail: `${next.home_short} ${nextH} - ${nextA} ${next.away_short}${latestGoal?.player ? ` • ${latestGoal.player}` : ''} (${next.clock_display || `${next.minute ?? ''}'`})`,
        timestamp: nowIso,
      });
    }

    // 3. Half Time
    if (prevSt !== 'HT' && nextSt === 'HT') {
      alerts.push({
        id: `ht-${next.id}-${Date.now()}`,
        matchId: next.id,
        type: 'half_time',
        minute: 45,
        scoreLine,
        title: `HALF TIME: ${next.home_short} ${scoreLine} ${next.away_short}`,
        detail: `First half complete in ${next.league_name}`,
        timestamp: nowIso,
      });
    }

    // 4. Added / Extra Time entered
    if (
      isLiveStatus(next) &&
      ((nextSt === 'ET' && prevSt !== 'ET') ||
        (next.added_time && next.added_time > 0 && (!prev.added_time || prev.added_time === 0)))
    ) {
      alerts.push({
        id: `et-${next.id}-${next.minute}-${next.added_time}-${Date.now()}`,
        matchId: next.id,
        type: 'extra_time',
        minute: next.minute,
        added_time: next.added_time ?? null,
        scoreLine,
        title: nextSt === 'ET' ? 'EXTRA TIME UNDERWAY' : `STOPPAGE TIME +${next.added_time} MIN`,
        detail: `${next.home_short} ${scoreLine} ${next.away_short} (${next.clock_display})`,
        timestamp: nowIso,
      });
    }

    // 5. New Card / Foul event
    const prevEvCount = prev.events?.length || 0;
    const nextEvCount = next.events?.length || 0;
    if (nextEvCount > prevEvCount && isLiveStatus(next)) {
      const addedEvs = (next.events || []).slice(prevEvCount);
      for (const ev of addedEvs) {
        const dLow = String(ev.detail || ev.type || '').toLowerCase();
        if (dLow.includes('red') || dLow.includes('yellow') || dLow.includes('foul')) {
          const type: LiveAnimationEventType = dLow.includes('red')
            ? 'red_card'
            : dLow.includes('yellow')
            ? 'yellow_card'
            : 'foul';
          const teamName = ev.team === 'home' ? next.home_name : next.away_name;
          alerts.push({
            id: `card-${next.id}-${ev.minute}-${Date.now()}`,
            matchId: next.id,
            type,
            minute: ev.minute ?? next.minute,
            added_time: ev.added_time ?? null,
            team: ev.team === 'away' ? 'away' : 'home',
            teamName,
            player: ev.player,
            scoreLine,
            title: type === 'red_card' ? `RED CARD! ${teamName}` : type === 'yellow_card' ? `YELLOW CARD: ${teamName}` : `FOUL: ${teamName}`,
            detail: `${ev.player || 'Player'} (${ev.minute}') — ${ev.detail || ev.type}`,
            timestamp: nowIso,
          });
        }
      }
    }

    // 6. Full Time
    if (!isFinishedStatus(prev) && isFinishedStatus(next)) {
      alerts.push({
        id: `ft-${next.id}-${Date.now()}`,
        matchId: next.id,
        type: 'full_time',
        minute: next.minute ?? 90,
        added_time: next.added_time ?? null,
        scoreLine,
        title: `FULL TIME: ${next.home_short} ${scoreLine} ${next.away_short}`,
        detail: `${next.home_name} ${scoreLine} ${next.away_name} (${nextSt})`,
        timestamp: nowIso,
      });
    }

    return alerts;
  }

  private rebuildMergedMatchesAndDiff(): LiveMatchEventAlert[] {
    const grouped = new Map<string, MatchItem[]>();

    const allCandidates: MatchItem[] = [...this.baseMatches];
    for (const list of this.externalMatchesBySource.values()) {
      allCandidates.push(...list);
    }

    for (const m of allCandidates) {
      const day = (m.kickoff || '').slice(0, 10);
      const hKey = normalizeTeamKey(m.home_name);
      const aKey = normalizeTeamKey(m.away_name);
      // Merge across sources even if competition slug formatting differs slightly
      const key = `${hKey}::${aKey}::${day}`;
      const bucket = grouped.get(key) || [];
      bucket.push(m);
      grouped.set(key, bucket);
    }

    const highlights = footballSourcesService.getHighlights();
    const mergedList: MatchItem[] = [];
    const detectedAlerts: LiveMatchEventAlert[] = [];

    for (const bucket of grouped.values()) {
      bucket.sort((a, b) => matchPriority(b) - matchPriority(a));
      const win = bucket[0];
      const sourcesSet = new Set<string>();
      for (const item of bucket) {
        if (item.source_id) sourcesSet.add(item.source_id);
      }

      // Multi-source consensus score check when 2+ sources report a numeric score
      let bestHomeScore = win.home_score;
      let bestAwayScore = win.away_score;
      const scoreVotes = new Map<string, { count: number; h: number; a: number; weight: number }>();
      for (const item of bucket) {
        if (item.home_score !== null && item.away_score !== null) {
          const sk = `${item.home_score}-${item.away_score}`;
          const prevVote = scoreVotes.get(sk) || { count: 0, h: item.home_score, a: item.away_score, weight: 0 };
          prevVote.count += 1;
          prevVote.weight += matchPriority(item);
          scoreVotes.set(sk, prevVote);
        }
      }
      if (scoreVotes.size > 0) {
        const topVote = Array.from(scoreVotes.values()).sort((a, b) => b.count - a.count || b.weight - a.weight)[0];
        if (topVote.count >= 2) {
          bestHomeScore = topVote.h;
          bestAwayScore = topVote.a;
        }
      }

      // Pick best league slug (preferring famous league rank!)
      const bestLeagueItem = [...bucket].sort((a, b) => getLeagueRank(a.league_slug) - getLeagueRank(b.league_slug))[0];
      const bestLogoHome = bucket.find((x) => x.home_logo)?.home_logo || win.home_logo;
      const bestLogoAway = bucket.find((x) => x.away_logo)?.away_logo || win.away_logo;
      const bestEspn = bucket.find((x) => x.espn_event_id);
      const bestEvents = bucket.find((x) => x.events && x.events.length > 0)?.events || win.events;
      const bestAdded = bucket.find((x) => typeof x.added_time === 'number' && x.added_time > 0)?.added_time ?? win.added_time ?? null;

      const consensusSources = Array.from(sourcesSet);

      // Strict real-time Match End Finalization:
      // 1) If ANY authoritative source reports finished (FT/AET/PEN), finalize immediately!
      // 2) If a match marked "live" kicked off > 150 min ago, auto-finalize to FT so clocks never tick past full time!
      // 3) If a past match (> 180 min ago) still says NS/upcoming with numeric scores, normalize to FT!
      const finishedCandidate = bucket.find((x) => isFinishedStatus(x));
      const koMs = Date.parse(win.kickoff || '');
      const nowCheckMs = Date.now();
      const staleLiveEnded = isLiveStatus(win) && Number.isFinite(koMs) && nowCheckMs - koMs > 150 * 60_000;
      const pastWithScore =
        !isLiveStatus(win) &&
        !isFinishedStatus(win) &&
        bestHomeScore !== null &&
        bestAwayScore !== null &&
        Number.isFinite(koMs) &&
        nowCheckMs - koMs > 180 * 60_000;

      let resolvedStatus = win.status;
      let resolvedStatusShort = win.status_short;
      let resolvedMinute = win.minute;
      let resolvedAdded = bestAdded;
      let resolvedClockSeconds = win.clock_seconds ?? null;

      if (finishedCandidate || staleLiveEnded || pastWithScore) {
        resolvedStatus = 'finished';
        resolvedStatusShort = finishedCandidate?.status_short || 'FT';
        resolvedMinute = null;
        resolvedAdded = null;
        resolvedClockSeconds = null;
      }

      const truthScore = Math.min(
        99,
        (resolvedStatus === 'live' ? 84 : 78) +
          Math.min(12, (consensusSources.length - 1) * 6) +
          (win.espn_event_id || win.source_id === 'sportscore' ? 3 : 0)
      );

      const finalItem: MatchItem = {
        ...win,
        status: resolvedStatus,
        status_short: resolvedStatusShort,
        minute: resolvedMinute,
        added_time: resolvedAdded,
        clock_seconds: resolvedClockSeconds,
        league_slug: bestLeagueItem.league_slug,
        league_name: bestLeagueItem.league_name,
        league_rank: getLeagueRank(bestLeagueItem.league_slug),
        home_logo: bestLogoHome,
        away_logo: bestLogoAway,
        home_score: bestHomeScore,
        away_score: bestAwayScore,
        clock_display: formatClockDisplay(resolvedStatusShort, resolvedMinute, resolvedAdded),
        clock_synced_at: win.clock_synced_at || new Date().toISOString(),
        espn_league_code: bestEspn?.espn_league_code || win.espn_league_code,
        espn_event_id: bestEspn?.espn_event_id || win.espn_event_id,
        events: bestEvents,
        consensus_sources: consensusSources,
        truth_score: truthScore,
        highlights: attachHighlights(win, highlights),
      };

      const prev = this.prevMatchSnapshot.get(finalItem.id);
      if (prev) {
        const deltas = this.detectMatchDeltas(prev, finalItem);
        if (deltas.length) {
          detectedAlerts.push(...deltas);
          finalItem.last_event = deltas[deltas.length - 1];
        } else if (prev.last_event) {
          finalItem.last_event = prev.last_event;
        }
      }
      if (!finalItem.last_event) {
        finalItem.last_event = deriveLastEventFromMatch(finalItem);
      }

      mergedList.push(finalItem);
    }

    // Sort: 1) Live (Famous Leagues first!) -> 2) Upcoming (Famous Leagues & soonest first!) -> 3) Finished (Famous Leagues & most recent first!)
    const nowMs = Date.now();
    mergedList.sort((a, b) => {
      const aLive = isLiveStatus(a) ? 0 : isFinishedStatus(a) ? 2 : 1;
      const bLive = isLiveStatus(b) ? 0 : isFinishedStatus(b) ? 2 : 1;
      if (aLive !== bLive) return aLive - bLive;

      const aRank = getLeagueRank(a.league_slug);
      const bRank = getLeagueRank(b.league_slug);
      const aFamous = aRank <= 15 ? 0 : 1;
      const bFamous = bRank <= 15 ? 0 : 1;

      if (aLive === 0) {
        // Live: famous leagues first, then league rank, then kickoff
        if (aFamous !== bFamous) return aFamous - bFamous;
        if (aRank !== bRank) return aRank - bRank;
        return (b.minute ?? 0) - (a.minute ?? 0);
      }

      if (aLive === 1) {
        // Upcoming: matches within next 48h from famous leagues first, then soonest kickoff
        const aTime = Date.parse(a.kickoff || '') || nowMs + 9e12;
        const bTime = Date.parse(b.kickoff || '') || nowMs + 9e12;
        const aSoon = aTime >= nowMs - 15 * 60_000 && aTime <= nowMs + 72 * 3600_000 ? 0 : 1;
        const bSoon = bTime >= nowMs - 15 * 60_000 && bTime <= nowMs + 72 * 3600_000 ? 0 : 1;
        if (aSoon !== bSoon) return aSoon - bSoon;
        if (aFamous !== bFamous) return aFamous - bFamous;
        if (aRank !== bRank) return aRank - bRank;
        return aTime - bTime;
      }

      // Finished: famous leagues first, then most recent
      if (aFamous !== bFamous) return aFamous - bFamous;
      if (aRank !== bRank) return aRank - bRank;
      return Date.parse(b.kickoff || '') - Date.parse(a.kickoff || '');
    });

    this.matches = mergedList;
    const nextSnap = new Map<string, MatchItem>();
    for (const m of mergedList) {
      nextSnap.set(m.id, m);
    }
    this.prevMatchSnapshot = nextSnap;
    return detectedAlerts;
  }

  private getEffectiveMatches(includeHidden = false): MatchItem[] {
    const settings = siteSettingsService.getSettings();
    const hiddenLeagues = new Set(settings.hiddenLeagueSlugs || []);
    const customList: MatchItem[] = (settings.customMatches || []).map((cm) => ({
      ...cm,
      source_id: 'admin-custom',
      league_rank: getLeagueRank(cm.league_slug),
      clock_display: formatClockDisplay(cm.status_short, cm.minute, null),
      clock_synced_at: new Date().toISOString(),
      consensus_sources: ['admin-custom'],
      truth_score: 100,
      referee: 'Match Official',
      round: 'Featured',
    }));

    const combined = [...customList, ...this.matches];
    const output: MatchItem[] = [];
    for (const m of combined) {
      const ov = settings.matchOverrides?.[m.id];
      if (!includeHidden && (hiddenLeagues.has(m.league_slug) || ov?.hidden)) {
        continue;
      }
      if (ov) {
        const nextStShort = ov.status_short ?? m.status_short;
        const nextMin = ov.minute !== undefined ? ov.minute : m.minute;
        output.push({
          ...m,
          status: ov.status ?? m.status,
          status_short: nextStShort,
          minute: nextMin,
          clock_display: formatClockDisplay(nextStShort, nextMin, m.added_time),
          home_score: ov.home_score !== undefined ? ov.home_score : m.home_score,
          away_score: ov.away_score !== undefined ? ov.away_score : m.away_score,
          stream_note: ov.stream_note !== undefined ? ov.stream_note : m.stream_note,
        });
      } else {
        output.push(m);
      }
    }
    return output;
  }

  private loadSeed(): void {
    const seedPath = path.resolve(process.cwd(), 'server/data/seed-goallive.json');
    if (fs.existsSync(seedPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as SeedSnapshot;
        const nowMs = Date.now();
        this.leagues = raw.leagues || [];
        this.baseMatches = (raw.matches || []).map((m) => {
          const koMs = Date.parse(m.kickoff || '');
          const isStaleLive = isLiveStatus(m) && Number.isFinite(koMs) && nowMs - koMs > 4 * 3600_000;
          const status = isStaleLive ? 'finished' : m.status;
          const status_short = isStaleLive ? 'FT' : m.status_short;
          const minute = isStaleLive ? null : m.minute;
          return {
            ...m,
            status,
            status_short,
            minute,
            league_rank: getLeagueRank(m.league_slug),
            clock_display: formatClockDisplay(status_short, minute, m.added_time),
            clock_synced_at: raw.fetchedAt || new Date().toISOString(),
          };
        });
        this.matches = [...this.baseMatches];
        for (const rows of Object.values(raw.standingsByLeague || {})) {
          this.ingestStandingsRows(rows);
        }
      } catch {
        // Seed unreadable; live refresh will populate
      }
    }
  }

  async syncSingleFootballSource(id: FootballSourceId) {
    const res = await footballSourcesService.syncSource(id);
    if (res.source.enabled) {
      if (res.matches.length > 0 || id !== 'scorebat') {
        this.externalMatchesBySource.set(id, res.matches);
      }
    } else {
      this.externalMatchesBySource.delete(id);
    }
    this.applyNormalizedStandings(res.standings);
    const deltas = this.rebuildMergedMatchesAndDiff();
    this.lastHomeSync = Date.now();
    this.broadcastLiveUpdate(deltas);
    return res.source;
  }

  async refreshHomeIfStale(force = false): Promise<void> {
    const now = Date.now();
    const intervalMs = Math.max(15, siteSettingsService.getSettings().footballSyncIntervalSec || 45) * 1000;
    if (!force && now - this.lastHomeSync < intervalMs) return;
    if (this.syncingHome) return;
    this.syncingHome = true;

    try {
      const [upstreamRes, multiRes] = await Promise.allSettled([
        fetch(`${BASE_UPSTREAM}/`, {
          headers: { 'User-Agent': 'Mozilla/5.0 GoalLive-Mirror/1.0' },
          signal: AbortSignal.timeout(7000),
        }),
        footballSourcesService.syncAllEnabled(),
      ]);

      if (upstreamRes.status === 'fulfilled' && upstreamRes.value.ok) {
        const html = await upstreamRes.value.text();
        const parsed = parseGoalLiveHtml(html);
        const l = parsed?.matches?.[1]?.l;
        if (l) {
          if (Array.isArray(l.leagues) && l.leagues.length) {
            this.leagues = l.leagues;
            this.ensureFamousLeagues();
          }
          if (Array.isArray(l.matches) && l.matches.length) this.baseMatches = l.matches;
          if (Array.isArray(l.table) && l.table.length) {
            this.ingestStandingsRows(l.table);
          }
        }
      }

      if (multiRes.status === 'fulfilled') {
        const bySource = new Map<string, NormalizedMatch[]>();
        for (const m of multiRes.value.matches) {
          const arr = bySource.get(m.source_id) || [];
          arr.push(m);
          bySource.set(m.source_id, arr);
        }
        this.externalMatchesBySource = bySource;
        this.applyNormalizedStandings(multiRes.value.standings);
      }

      const deltas = this.rebuildMergedMatchesAndDiff();
      this.lastHomeSync = Date.now();
      this.broadcastLiveUpdate(deltas);
    } catch {
      // Keep cached data cleanly
    } finally {
      this.syncingHome = false;
    }
  }

  async flushCachesAndRefresh(): Promise<void> {
    this.lastHomeSync = 0;
    this.externalMatchesBySource.clear();
    await this.refreshHomeIfStale(true);
  }

  async getHomeBundle() {
    void this.refreshHomeIfStale();
    void footballMediaService.refreshIfStale();
    const settings = siteSettingsService.getSettings();
    const hiddenLeagues = new Set(settings.hiddenLeagueSlugs || []);
    const effective = this.getEffectiveMatches(false);
    // Attach real club logos & ONLY Admin-assigned TV channels (empty [] when Admin hasn't assigned one!)
    const enriched = effective.map((m) => ({
      ...m,
      home_logo: footballMediaService.resolveTeamLogo(m.home_name, m.home_logo),
      away_logo: footballMediaService.resolveTeamLogo(m.away_name, m.away_logo),
      recommended_channels: matchTvAssignmentService.getChannelsForMatch(m.id),
    }));

    const nowMs = Date.now();
    const windowMinMs = nowMs - 7 * 86_400_000;
    const windowMaxMs = nowMs + 32 * 86_400_000;

    const live = enriched
      .filter((m) => isLiveStatus(m))
      .sort((a, b) => (a.league_rank ?? 99) - (b.league_rank ?? 99));
    const upcoming = enriched
      .filter((m) => !isLiveStatus(m) && !isFinishedStatus(m))
      .sort((a, b) => {
        const at = Date.parse(a.kickoff || '') || nowMs + 9e12;
        const bt = Date.parse(b.kickoff || '') || nowMs + 9e12;
        const aFuture = at >= nowMs - 30 * 60_000 ? 0 : 1;
        const bFuture = bt >= nowMs - 30 * 60_000 ? 0 : 1;
        if (aFuture !== bFuture) return aFuture - bFuture;
        if (Math.abs(at - bt) < 4 * 3600_000) {
          const rankDiff = (a.league_rank ?? 99) - (b.league_rank ?? 99);
          if (rankDiff !== 0) return rankDiff;
        }
        return at - bt;
      });
    const finished = enriched
      .filter((m) => isFinishedStatus(m))
      .sort((a, b) => Date.parse(b.kickoff || '') - Date.parse(a.kickoff || ''));

    // Exact fixture count per YYYY-MM-DD across the full month so calendar & weekly view never look blank
    const calendarCounts: Record<string, number> = {};
    for (const m of enriched) {
      const dayKey = (m.kickoff || '').slice(0, 10);
      if (dayKey) calendarCounts[dayKey] = (calendarCounts[dayKey] || 0) + 1;
    }

    // Multi-day balanced window (past 7 days + today + full upcoming month)
    const inWindow = enriched.filter((m) => {
      const ko = Date.parse(m.kickoff || '');
      return Number.isFinite(ko) && ko >= windowMinMs && ko <= windowMaxMs;
    });
    const tvAssigned = enriched.filter((m) => m.recommended_channels && m.recommended_channels.length > 0);
    const todayById = new Map<string, MatchItem>();
    for (const m of [...live, ...tvAssigned, ...inWindow.slice(0, 320), ...upcoming.slice(0, 140), ...finished.slice(0, 90)]) {
      todayById.set(m.id, m);
    }
    const balancedToday = Array.from(todayById.values());

    // Build Hero Featured Slider with Live-First Priority + Admin Hero Overrides
    const heroMaxSlides = Math.min(Math.max(settings.heroMaxSlides || 8, 1), 15);
    const heroIntervalSec = Math.min(Math.max(settings.heroIntervalSec || 5, 3), 20);
    const heroLeagueSet = new Set(settings.heroLeagueSlugs || []);
    const heroMode = settings.heroMode || 'auto';
    const prioritizeLive = settings.heroPrioritizeLive !== false;

    const manualIds = [
      ...(settings.featuredMatchId ? [settings.featuredMatchId] : []),
      ...(settings.heroMatchIds || []),
    ];
    const manualMatches: MatchItem[] = [];
    const manualSeen = new Set<string>();
    for (const mid of manualIds) {
      if (manualSeen.has(mid)) continue;
      const found = enriched.find((m) => m.id === mid);
      if (found) {
        manualSeen.add(mid);
        manualMatches.push(found);
      }
    }

    const slideMap = new Map<string, MatchItem>();
    const addSlides = (items: MatchItem[]) => {
      for (const item of items) {
        if (slideMap.size >= heroMaxSlides) break;
        if (!slideMap.has(item.id)) slideMap.set(item.id, item);
      }
    };

    let heroModeUsed: 'live' | 'upcoming' | 'manual' = 'upcoming';

    if (heroMode === 'manual_matches' && manualMatches.length > 0) {
      heroModeUsed = 'manual';
      if (prioritizeLive) {
        addSlides(manualMatches.filter((m) => isLiveStatus(m)));
        addSlides(live.filter((m) => heroLeagueSet.size === 0 || heroLeagueSet.has(m.league_slug)));
      }
      addSlides(manualMatches);
    } else if (live.length > 0 && prioritizeLive) {
      // Strictly LIVE matches when live matches exist:
      // 1) Admin pinned live matches
      // 2) Live matches from Admin-selected leagues / top-tier leagues
      // 3) Live matches from ANY other leagues (fallback when no top-tier league is live!)
      heroModeUsed = 'live';
      const topOrSelectedLive = live.filter((m) =>
        heroMode === 'selected_leagues' && heroLeagueSet.size > 0
          ? heroLeagueSet.has(m.league_slug)
          : (m.league_rank ?? 99) <= 12 || heroLeagueSet.has(m.league_slug)
      );
      const otherLive = live.filter((m) => !topOrSelectedLive.some((t) => t.id === m.id));
      addSlides(manualMatches.filter((m) => isLiveStatus(m)));
      addSlides(topOrSelectedLive);
      addSlides(otherLive);
    } else {
      // Zero live matches anywhere: show Upcoming matches (Admin selected matches -> Admin selected leagues -> Top-rated upcoming)
      heroModeUsed = 'upcoming';
      const futureUpcoming = upcoming.filter((m) => Date.parse(m.kickoff || '') >= nowMs - 30 * 60_000);
      const upcomingPool = futureUpcoming.length > 0 ? futureUpcoming : upcoming;
      addSlides(manualMatches.filter((m) => !isFinishedStatus(m)));
      if (heroLeagueSet.size > 0) {
        addSlides(upcomingPool.filter((m) => heroLeagueSet.has(m.league_slug)));
      }
      addSlides(upcomingPool.filter((m) => (m.league_rank ?? 99) <= 12));
      addSlides(upcomingPool);
      if (slideMap.size === 0) {
        addSlides(finished.slice(0, heroMaxSlides));
      }
    }

    const featuredSlides = Array.from(slideMap.values());
    const featured = featuredSlides[0] || enriched[0] || null;
    const plTable = (this.standingsByLeague.get('premier-league') || []).slice(0, 8);

    const matchCounts = new Map<string, number>();
    const liveCounts = new Map<string, number>();
    for (const m of effective) {
      matchCounts.set(m.league_slug, (matchCounts.get(m.league_slug) || 0) + 1);
      if (isLiveStatus(m)) {
        liveCounts.set(m.league_slug, (liveCounts.get(m.league_slug) || 0) + 1);
      }
    }

    // Ensure every league present in matches is also discoverable in leagues list
    const leagueSlugSet = new Set(this.leagues.map((l) => l.slug));
    const discoveredLeagues: LeagueItem[] = [...this.leagues];
    for (const m of effective) {
      if (!leagueSlugSet.has(m.league_slug)) {
        leagueSlugSet.add(m.league_slug);
        discoveredLeagues.push({
          name: m.league_name,
          slug: m.league_slug,
          country: 'International',
          code: m.league_name.slice(0, 3).toUpperCase(),
          color: '#22C55E',
          season: '2026-27',
        });
      }
    }

    const visibleLeagues = discoveredLeagues
      .filter((lg) => !hiddenLeagues.has(lg.slug))
      .sort((a, b) => {
        const rA = getLeagueRank(a.slug);
        const rB = getLeagueRank(b.slug);
        if (rA !== rB) return rA - rB;
        return (matchCounts.get(b.slug) || 0) - (matchCounts.get(a.slug) || 0);
      })
      .map((lg) => ({
        ...lg,
        logo: lg.logo || getLeagueLogoUrl(lg.slug),
        flag: lg.flag || getCountryFlagUrl(lg.country),
        matchCount: matchCounts.get(lg.slug) || 0,
        liveCount: liveCounts.get(lg.slug) || 0,
      }));

    // Build Country/Region directory with flags, logos, live counts & fixture counts
    const countryMap = new Map<
      string,
      { country: string; flag: string; liveCount: number; matchCount: number; leagues: LeagueItem[] }
    >();
    for (const lg of visibleLeagues) {
      const c = lg.country || 'International';
      const entry = countryMap.get(c) || {
        country: c,
        flag: getCountryFlagUrl(c),
        liveCount: 0,
        matchCount: 0,
        leagues: [],
      };
      entry.leagues.push(lg);
      entry.liveCount += lg.liveCount || 0;
      entry.matchCount += lg.matchCount || 0;
      countryMap.set(c, entry);
    }
    const countries = Array.from(countryMap.values()).sort(
      (a, b) => b.liveCount - a.liveCount || b.matchCount - a.matchCount || b.leagues.length - a.leagues.length
    );

    const sources = footballSourcesService.getSources();

    return {
      featured,
      featuredSlides,
      heroModeUsed,
      heroConfig: {
        heroMode,
        heroPrioritizeLive: prioritizeLive,
        heroLeagueSlugs: settings.heroLeagueSlugs || [],
        heroMatchIds: settings.heroMatchIds || [],
        heroIntervalSec,
        heroMaxSlides,
      },
      calendarCounts,
      live: live.slice(0, 50),
      today: balancedToday,
      upcoming: upcoming.slice(0, 160),
      finished: finished.slice(0, 100),
      leagues: visibleLeagues,
      countries,
      table: plTable,
      tvSpotlight: [],
      highlights: [],
      activeSourcesCount: sources.filter((s) => s.enabled && s.status !== 'error').length,
      totalSourcesCount: sources.length,
      totalMatches: enriched.length,
      totalLeagues: visibleLeagues.length,
      syncedAt: this.lastHomeSync ? new Date(this.lastHomeSync).toISOString() : new Date().toISOString(),
    };
  }

  getCountryDetail(countryQuery: string) {
    const target = decodeURIComponent(countryQuery || '').trim().toLowerCase();
    const allLeagues = this.getLeagues(false);
    const matchingLeagues = allLeagues.filter((l) => (l.country || 'International').toLowerCase() === target);
    const slugSet = new Set(matchingLeagues.map((l) => l.slug));
    const matches = this.getMatches({ limit: 400 }).filter((m) => slugSet.has(m.league_slug));
    const displayCountry = matchingLeagues[0]?.country || decodeURIComponent(countryQuery || 'International');
    return {
      country: displayCountry,
      flag: getCountryFlagUrl(displayCountry),
      leagues: matchingLeagues,
      matches,
      liveCount: matches.filter((m) => isLiveStatus(m)).length,
      upcomingCount: matches.filter((m) => !isLiveStatus(m) && !isFinishedStatus(m)).length,
      finishedCount: matches.filter((m) => isFinishedStatus(m)).length,
    };
  }

  getAdminBroadcastMatches(params: { q?: string; scope?: string; date?: string; limit?: number }) {
    const all = this.getEffectiveMatches(true);
    const todayKey = new Date().toISOString().slice(0, 10);
    const nowMs = Date.now();
    const assignments = matchTvAssignmentService.getAllAssignmentsMap();

    let list = all;
    const scope = String(params.scope || 'all').toLowerCase();
    if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
      list = list.filter((m) => (m.kickoff || '').slice(0, 10) === params.date);
    } else if (scope === 'live') {
      list = list.filter((m) => isLiveStatus(m));
    } else if (scope === 'today') {
      list = list.filter((m) => (m.kickoff || '').slice(0, 10) === todayKey || isLiveStatus(m));
    } else if (scope === 'upcoming') {
      list = list
        .filter((m) => !isLiveStatus(m) && !isFinishedStatus(m))
        .sort((a, b) => (Date.parse(a.kickoff || '') || nowMs) - (Date.parse(b.kickoff || '') || nowMs));
    } else if (scope === 'past' || scope === 'finished') {
      list = list
        .filter((m) => isFinishedStatus(m))
        .sort((a, b) => Date.parse(b.kickoff || '') - Date.parse(a.kickoff || ''));
    } else if (scope === 'assigned') {
      list = list.filter((m) => (assignments[m.id]?.length || 0) > 0);
    }

    if (params.q && params.q.trim()) {
      const q = params.q.trim().toLowerCase();
      list = list.filter(
        (m) =>
          m.home_name.toLowerCase().includes(q) ||
          m.away_name.toLowerCase().includes(q) ||
          m.league_name.toLowerCase().includes(q) ||
          (m.kickoff || '').slice(0, 10).includes(q) ||
          (assignments[m.id] || []).some((ch) => ch.name.toLowerCase().includes(q))
      );
    }

    const limit = Math.min(Math.max(Number(params.limit) || 120, 1), 350);
    return {
      total: list.length,
      stats: {
        ...matchTvAssignmentService.getStats(),
        liveCount: all.filter((m) => isLiveStatus(m)).length,
        todayCount: all.filter((m) => (m.kickoff || '').slice(0, 10) === todayKey).length,
        upcomingCount: all.filter((m) => !isLiveStatus(m) && !isFinishedStatus(m)).length,
      },
      matches: list.slice(0, limit).map((m) => ({
        id: m.id,
        league_slug: m.league_slug,
        league_name: m.league_name,
        home_name: m.home_name,
        home_short: m.home_short,
        home_logo: m.home_logo,
        away_name: m.away_name,
        away_short: m.away_short,
        away_logo: m.away_logo,
        kickoff: m.kickoff,
        status: m.status,
        status_short: m.status_short,
        minute: m.minute,
        home_score: m.home_score,
        away_score: m.away_score,
        assignedChannels: (assignments[m.id] || []) as AssignedMatchChannel[],
      })),
    };
  }

  emitBroadcastRefresh(): void {
    this.broadcastLiveUpdate([]);
  }

  getAdminMatchesSummary(limit = 60) {
    const settings = siteSettingsService.getSettings();
    return this.getEffectiveMatches(true)
      .slice(0, limit)
      .map((m) => ({
        id: m.id,
        league_slug: m.league_slug,
        league_name: m.league_name,
        home_name: m.home_name,
        home_short: m.home_short,
        away_name: m.away_name,
        away_short: m.away_short,
        kickoff: m.kickoff,
        status: m.status,
        status_short: m.status_short,
        minute: m.minute,
        home_score: m.home_score,
        away_score: m.away_score,
        venue: m.venue,
        stream_note: m.stream_note || '',
        source_id: m.source_id || 'feed',
        isCustom: m.id.startsWith('custom-'),
        isFeatured: settings.featuredMatchId === m.id,
        hasOverride: Boolean(settings.matchOverrides?.[m.id]),
        isHidden: Boolean(settings.matchOverrides?.[m.id]?.hidden),
      }));
  }

  getMatches(params: { status?: string; league?: string; q?: string; date?: string; fromDate?: string; toDate?: string; limit?: number }) {
    void this.refreshHomeIfStale();
    let list = this.getEffectiveMatches(false);
    if (params.status && params.status !== 'all') {
      const s = params.status.toLowerCase();
      if (s === 'live') {
        list = list.filter((m) => isLiveStatus(m));
      } else if (s === 'upcoming') {
        list = list
          .filter((m) => !isLiveStatus(m) && !isFinishedStatus(m))
          .sort((a, b) => (Date.parse(a.kickoff || '') || 0) - (Date.parse(b.kickoff || '') || 0));
      } else if (s === 'finished') {
        list = list
          .filter((m) => isFinishedStatus(m))
          .sort((a, b) => (Date.parse(b.kickoff || '') || 0) - (Date.parse(a.kickoff || '') || 0));
      }
    }
    if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
      list = list.filter((m) => (m.kickoff || '').slice(0, 10) === params.date);
    }
    if (params.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate)) {
      list = list.filter((m) => (m.kickoff || '').slice(0, 10) >= params.fromDate!);
    }
    if (params.toDate && /^\d{4}-\d{2}-\d{2}$/.test(params.toDate)) {
      list = list.filter((m) => (m.kickoff || '').slice(0, 10) <= params.toDate!);
    }
    if (params.league && params.league !== 'all') {
      list = list.filter((m) => m.league_slug === params.league);
    }
    if (params.q) {
      const q = params.q.toLowerCase();
      list = list.filter(
        (m) =>
          m.home_name.toLowerCase().includes(q) ||
          m.away_name.toLowerCase().includes(q) ||
          m.league_name.toLowerCase().includes(q)
      );
    }
    const limit = Math.min(Math.max(params.limit || 220, 1), 600);
    return list.slice(0, limit).map((m) => ({
      ...m,
      home_logo: footballMediaService.resolveTeamLogo(m.home_name, m.home_logo),
      away_logo: footballMediaService.resolveTeamLogo(m.away_name, m.away_logo),
      recommended_channels: matchTvAssignmentService.getChannelsForMatch(m.id),
    }));
  }

  async getMatchById(id: string) {
    let base = this.getEffectiveMatches(true).find((m) => m.id === id);
    if (base?.espn_league_code && base?.espn_event_id) {
      const espnSummary = await footballSourcesService.fetchEspnSummary(base.espn_league_code, base.espn_event_id);
      if (espnSummary) {
        base = {
          ...base,
          statistics: espnSummary.statistics.length ? espnSummary.statistics : base.statistics,
          lineups: espnSummary.lineups.length ? espnSummary.lineups : base.lineups,
          commentary: espnSummary.commentary.length ? espnSummary.commentary : base.commentary,
          events:
            espnSummary.keyEvents && espnSummary.keyEvents.length > (base.events?.length || 0)
              ? espnSummary.keyEvents
              : base.events,
        };
      }
    } else if (
      base &&
      !id.startsWith('espn-') &&
      !id.startsWith('ss-') &&
      !id.startsWith('openliga-') &&
      !id.startsWith('tsdb-') &&
      !id.startsWith('fdorg-') &&
      !id.startsWith('apifb-') &&
      !id.startsWith('openfb-') &&
      !id.startsWith('fcsv-') &&
      !id.startsWith('custom-')
    ) {
      try {
        const res = await fetch(`${BASE_UPSTREAM}/matches/${encodeURIComponent(id)}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 GoalLive-Mirror/1.0' },
          signal: AbortSignal.timeout(5500),
        });
        if (res.ok) {
          const parsed = parseGoalLiveHtml(await res.text());
          const upstreamMatch = parsed?.matches?.[1]?.l?.match;
          if (upstreamMatch) {
            base = { ...base, ...upstreamMatch };
          }
        }
      } catch {
        // Fall back to cached match
      }
    }
    if (!base) return null;
    const enriched = enrichMatchDetails(base, footballSourcesService.getHighlights());
    const table = await this.getStandings(enriched.league_slug);
    const league = this.leagues.find((l) => l.slug === enriched.league_slug) || null;
    return { match: enriched, league, table };
  }

  getLeagues(includeHidden = false) {
    const hiddenLeagues = new Set(siteSettingsService.getSettings().hiddenLeagueSlugs || []);
    const effective = this.getEffectiveMatches(includeHidden);
    const matchCounts = new Map<string, number>();
    for (const m of effective) {
      matchCounts.set(m.league_slug, (matchCounts.get(m.league_slug) || 0) + 1);
    }
    const liveCounts = new Map<string, number>();
    for (const m of effective) {
      if (isLiveStatus(m)) liveCounts.set(m.league_slug, (liveCounts.get(m.league_slug) || 0) + 1);
    }
    const sourceLeagues = (includeHidden ? this.leagues : this.leagues.filter((l) => !hiddenLeagues.has(l.slug))).sort(
      (a, b) => getLeagueRank(a.slug) - getLeagueRank(b.slug)
    );
    return sourceLeagues.map((l) => ({
      ...l,
      logo: l.logo || getLeagueLogoUrl(l.slug),
      flag: l.flag || getCountryFlagUrl(l.country),
      matchCount: matchCounts.get(l.slug) || 0,
      liveCount: liveCounts.get(l.slug) || 0,
      hidden: hiddenLeagues.has(l.slug),
      isFamous: Boolean(FAMOUS_LEAGUE_PRIORITY[l.slug] && FAMOUS_LEAGUE_PRIORITY[l.slug] <= 12),
    }));
  }

  async getLeagueDetail(slug: string) {
    const rawLeague = this.leagues.find((l) => l.slug === slug) || null;
    const matches = this.getMatches({ league: slug, limit: 120 });
    const league: LeagueItem | null = rawLeague
      ? {
          ...rawLeague,
          logo: rawLeague.logo || getLeagueLogoUrl(slug),
          flag: rawLeague.flag || getCountryFlagUrl(rawLeague.country),
          matchCount: matches.length,
          liveCount: matches.filter((m) => isLiveStatus(m)).length,
        }
      : matches[0]
      ? {
          name: matches[0].league_name,
          slug,
          country: 'International',
          code: matches[0].league_name.slice(0, 3).toUpperCase(),
          color: '#22C55E',
          season: '2026-27',
          logo: getLeagueLogoUrl(slug),
          flag: '',
          matchCount: matches.length,
          liveCount: matches.filter((m) => isLiveStatus(m)).length,
        }
      : null;
    const table = await this.getStandings(slug);
    // Collect any Admin-assigned channels across matches in this league
    const seenCh = new Set<string>();
    const assignedChannels: TvChannel[] = [];
    for (const m of matches) {
      for (const ch of m.recommended_channels || []) {
        if (!seenCh.has(ch.id)) {
          seenCh.add(ch.id);
          assignedChannels.push(ch);
        }
      }
    }
    return {
      league,
      matches,
      table,
      channels: assignedChannels,
    };
  }

  async getStandings(leagueSlug = 'premier-league'): Promise<StandingRow[]> {
    const normalized = leagueSlug === 'la-liga' ? 'laliga' : leagueSlug;
    const cached = this.standingsByLeague.get(normalized);
    if (cached && cached.length) return cached;

    try {
      const res = await fetch(`${BASE_UPSTREAM}/standings?league=${encodeURIComponent(normalized)}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 GoalLive-Mirror/1.0' },
        signal: AbortSignal.timeout(5500),
      });
      if (res.ok) {
        const parsed = parseGoalLiveHtml(await res.text());
        const l = parsed?.matches?.[1]?.l;
        const rows = (l?.rows || l?.standings || l?.table || []) as StandingRow[];
        if (Array.isArray(rows) && rows.length) {
          this.ingestStandingsRows(rows);
          const matched = this.standingsByLeague.get(normalized);
          if (matched && matched.length) return matched;
        }
      }
    } catch {
      // Synthesize league table from matches if upstream table unavailable
    }

    const leagueMatches = this.matches.filter((m) => m.league_slug === leagueSlug);
    const teamStats = new Map<string, StandingRow>();
    const ensure = (name: string, short: string, logo: string, color: string) => {
      if (!teamStats.has(name)) {
        teamStats.set(name, {
          league_slug: leagueSlug,
          position: 0,
          team_name: name,
          team_short: short,
          team_logo: logo,
          team_color: color,
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          goals_for: 0,
          goals_against: 0,
          points: 0,
          form: '',
        });
      }
      return teamStats.get(name)!;
    };

    for (const m of leagueMatches) {
      const h = ensure(m.home_name, m.home_short, m.home_logo, m.home_color);
      const a = ensure(m.away_name, m.away_short, m.away_logo, m.away_color);
      if (m.home_score != null && m.away_score != null && m.status_short !== 'NS') {
        h.played++;
        a.played++;
        h.goals_for += m.home_score;
        h.goals_against += m.away_score;
        a.goals_for += m.away_score;
        a.goals_against += m.home_score;
        if (m.home_score > m.away_score) {
          h.won++;
          h.points += 3;
          a.lost++;
          h.form = `${h.form}W`.slice(-5);
          a.form = `${a.form}L`.slice(-5);
        } else if (m.home_score < m.away_score) {
          a.won++;
          a.points += 3;
          h.lost++;
          a.form = `${a.form}W`.slice(-5);
          h.form = `${h.form}L`.slice(-5);
        } else {
          h.drawn++;
          a.drawn++;
          h.points++;
          a.points++;
          h.form = `${h.form}D`.slice(-5);
          a.form = `${a.form}D`.slice(-5);
        }
      }
    }

    return Array.from(teamStats.values())
      .sort((a, b) => b.points - a.points || b.goals_for - b.goals_against - (a.goals_for - a.goals_against))
      .map((row, idx) => ({ ...row, position: idx + 1 }));
  }

  getTeams(q?: string) {
    void footballMediaService.refreshIfStale();
    const toTeamKey = (raw: string) =>
      String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'club';

    const teamMap = new Map<string, any>();

    // 1. Seed with full real ESPN clubs (official logos, venues, countries, flags)
    for (const c of footballMediaService.getAllClubs()) {
      const id = toTeamKey(c.id || c.name);
      const prev = teamMap.get(id);
      teamMap.set(id, {
        ...prev,
        id,
        espnId: c.espnId || prev?.espnId,
        name: c.name || prev?.name,
        short: c.short || prev?.short,
        logo: c.logo || prev?.logo,
        color: c.color || prev?.color || '#22C55E',
        league_slug: c.league_slug || prev?.league_slug,
        league_name: c.league_name || prev?.league_name,
        league_logo: getLeagueLogoUrl(c.league_slug || prev?.league_slug || ''),
        country: c.country || prev?.country || 'International',
        country_flag: c.country_flag || prev?.country_flag || getCountryFlagUrl(c.country || prev?.country),
        venue: c.venue || prev?.venue || '',
      });
    }

    // 2. Merge live standings stats (position, points, W/D/L, form)
    const leagueMetaBySlug = new Map(this.leagues.map((l) => [l.slug, l]));
    for (const rows of this.standingsByLeague.values()) {
      for (const r of rows) {
        const id = toTeamKey(r.team_name);
        const existing = teamMap.get(id);
        const lg = leagueMetaBySlug.get(r.league_slug);
        const country = existing?.country || lg?.country || 'International';
        teamMap.set(id, {
          ...existing,
          id,
          name: existing?.name || r.team_name,
          short: r.team_short || existing?.short || r.team_name.slice(0, 3).toUpperCase(),
          logo: footballMediaService.resolveTeamLogo(r.team_name, r.team_logo || existing?.logo),
          color: r.team_color || existing?.color || '#22C55E',
          league_slug: r.league_slug,
          league_name: lg?.name || existing?.league_name || r.league_slug,
          league_logo: getLeagueLogoUrl(r.league_slug),
          country,
          country_flag: existing?.country_flag || getCountryFlagUrl(country),
          position: r.position,
          points: r.points,
          played: r.played,
          won: r.won,
          drawn: r.drawn,
          lost: r.lost,
          form: r.form,
        });
      }
    }

    // 3. Merge any clubs appearing in current fixtures
    for (const m of this.matches) {
      const lg = leagueMetaBySlug.get(m.league_slug);
      const country = lg?.country || 'International';
      for (const side of [
        { name: m.home_name, short: m.home_short, logo: m.home_logo, color: m.home_color },
        { name: m.away_name, short: m.away_short, logo: m.away_logo, color: m.away_color },
      ]) {
        if (!side.name) continue;
        const id = toTeamKey(side.name);
        if (!teamMap.has(id)) {
          teamMap.set(id, {
            id,
            name: side.name,
            short: side.short,
            logo: footballMediaService.resolveTeamLogo(side.name, side.logo),
            color: side.color || '#22C55E',
            league_slug: m.league_slug,
            league_name: m.league_name,
            league_logo: getLeagueLogoUrl(m.league_slug),
            country,
            country_flag: getCountryFlagUrl(country),
          });
        }
      }
    }

    let teams = Array.from(teamMap.values());
    if (q) {
      const lq = q.toLowerCase();
      teams = teams.filter(
        (t) =>
          t.name.toLowerCase().includes(lq) ||
          (t.short || '').toLowerCase().includes(lq) ||
          (t.country || '').toLowerCase().includes(lq) ||
          (t.league_name || '').toLowerCase().includes(lq)
      );
    }
    return teams
      .sort((a, b) => {
        const aLogo = a.logo ? 0 : 1;
        const bLogo = b.logo ? 0 : 1;
        if (aLogo !== bLogo) return aLogo - bLogo;
        return getLeagueRank(a.league_slug || '') - getLeagueRank(b.league_slug || '') || a.name.localeCompare(b.name);
      })
      .slice(0, 320);
  }

  async getTeamById(teamId: string) {
    const norm = (raw: string) =>
      String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    const normalized = norm(decodeURIComponent(teamId));
    const teams = this.getTeams();
    const team =
      teams.find(
        (t) =>
          t.id === teamId ||
          t.id.toLowerCase() === normalized ||
          norm(t.name) === normalized
      ) || null;
    if (!team) return null;
    const teamNorm = norm(team.name);
    const fixtures = this.matches
      .filter((m) => norm(m.home_name) === teamNorm || norm(m.away_name) === teamNorm)
      .map((m) => ({
        ...m,
        home_logo: footballMediaService.resolveTeamLogo(m.home_name, m.home_logo),
        away_logo: footballMediaService.resolveTeamLogo(m.away_name, m.away_logo),
        recommended_channels: matchTvAssignmentService.getChannelsForMatch(m.id),
      }))
      .slice(0, 20);

    // Pull full live club roster with real headshots & stats on-demand!
    const rosterPlayers = await footballMediaService.getClubRosterByName(team.name);
    const scorerPlayers = this.getPlayers().filter((p) => norm(p.team_name) === teamNorm);
    const playerById = new Map<string, any>();
    for (const p of [...rosterPlayers, ...scorerPlayers]) {
      const k = String(p.id || norm(p.name));
      if (!playerById.has(k)) {
        playerById.set(k, { ...p, id: k });
      } else {
        const prev = playerById.get(k);
        playerById.set(k, {
          ...prev,
          ...p,
          id: k,
          photo: p.photo || prev.photo,
          goals: Math.max(prev.goals || 0, p.goals || 0),
          assists: Math.max(prev.assists || 0, p.assists || 0),
        });
      }
    }
    const players = Array.from(playerById.values()).sort(
      (a, b) => (b.goals || 0) - (a.goals || 0) || (b.appearances || 0) - (a.appearances || 0) || a.name.localeCompare(b.name)
    );
    return { team, fixtures, players };
  }

  getPlayers(q?: string) {
    void footballMediaService.refreshIfStale();
    const norm = (raw: string) =>
      String(raw || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    const playerByKey = new Map<string, any>();

    // 1. Real full ESPN squad players with official headshots, club crests, nationality flags & season stats
    for (const p of footballMediaService.getAllPlayers()) {
      const key = `${norm(p.name)}::${norm(p.team_name)}`;
      playerByKey.set(key, {
        ...p,
        league_logo: getLeagueLogoUrl(p.league_slug),
      });
    }

    // 2. Merge top scorers from leagues
    for (const lg of this.leagues) {
      for (const sc of lg.top_scorers || []) {
        const key = `${norm(sc.name)}::${norm(sc.team_name)}`;
        const existing = playerByKey.get(key);
        const teamLogo = footballMediaService.resolveTeamLogo(sc.team_name, sc.team_logo || existing?.team_logo);
        playerByKey.set(key, {
          id: existing?.id || String(sc.player_id || deterministicHash(key)),
          name: sc.name,
          photo: existing?.photo || sc.photo || '',
          team_id: existing?.team_id || norm(sc.team_name),
          team_name: sc.team_name,
          team_logo: teamLogo,
          league_name: lg.name,
          league_slug: lg.slug,
          league_logo: getLeagueLogoUrl(lg.slug),
          position: existing?.position || 'Forward',
          jersey: existing?.jersey,
          age: existing?.age,
          height: existing?.height,
          weight: existing?.weight,
          nationality: existing?.nationality || lg.country || 'International',
          nationality_flag: existing?.nationality_flag || getCountryFlagUrl(lg.country),
          goals: Math.max(existing?.goals || 0, sc.goals || 0),
          assists: Math.max(existing?.assists || 0, sc.assists ?? 0),
          appearances: existing?.appearances || 0,
        });
      }
    }

    // 3. Final pass guaranteeing strictly unique `id` across all players
    const uniqueById = new Map<string, any>();
    for (const p of playerByKey.values()) {
      const pid = String(p.id || deterministicHash(`${p.name}::${p.team_name}`));
      const prev = uniqueById.get(pid);
      if (!prev) {
        uniqueById.set(pid, { ...p, id: pid });
      } else {
        uniqueById.set(pid, {
          ...prev,
          ...p,
          id: pid,
          photo: p.photo || prev.photo,
          goals: Math.max(prev.goals || 0, p.goals || 0),
          assists: Math.max(prev.assists || 0, p.assists || 0),
          appearances: Math.max(prev.appearances || 0, p.appearances || 0),
        });
      }
    }

    let players = Array.from(uniqueById.values());
    if (q) {
      const lq = q.toLowerCase();
      players = players.filter(
        (p) =>
          p.name.toLowerCase().includes(lq) ||
          (p.team_name || '').toLowerCase().includes(lq) ||
          (p.nationality || '').toLowerCase().includes(lq) ||
          (p.position || '').toLowerCase().includes(lq) ||
          (p.league_name || '').toLowerCase().includes(lq)
      );
    }
    return players
      .sort((a, b) => {
        const aHasPhoto = a.photo ? 0 : 1;
        const bHasPhoto = b.photo ? 0 : 1;
        if (aHasPhoto !== bHasPhoto) return aHasPhoto - bHasPhoto;
        return (b.goals || 0) - (a.goals || 0) || (b.assists || 0) - (a.assists || 0) || (b.appearances || 0) - (a.appearances || 0);
      })
      .slice(0, 300);
  }

  getPlayerById(id: string) {
    return this.getPlayers().find((p) => p.id === id) || null;
  }

  searchAll(q: string) {
    const query = (q || '').trim().toLowerCase();

    const rankText = (text: string, needle: string): number => {
      const hay = (text || '').toLowerCase();
      if (!hay) return 0;
      if (hay === needle) return 100;
      if (hay.startsWith(needle)) return 85;
      // Match start of any word (e.g. "a" matches "FC Arsenal" or "Lionel Andres Messi")
      const words = hay.split(/[\s\-./]+/);
      if (words.some((w) => w.startsWith(needle))) return 65;
      if (hay.includes(needle)) return 40;
      return 0;
    };

    const allLeagues = this.getLeagues(false);
    const leagueLogoMap = new Map<string, { logo?: string; flag?: string; country?: string }>();
    for (const lg of allLeagues) {
      leagueLogoMap.set(lg.slug, { logo: lg.logo, flag: lg.flag, country: lg.country });
      leagueLogoMap.set(lg.name.toLowerCase(), { logo: lg.logo, flag: lg.flag, country: lg.country });
    }

    const enrichTeam = (t: ReturnType<GoalLiveDataService['getTeams']>[number]) => ({
      ...t,
      logo: t.logo || footballMediaService.resolveTeamLogo(t.name) || '',
      country_flag: t.country_flag || getCountryFlagUrl(t.country),
    });

    const enrichPlayer = (p: ReturnType<GoalLiveDataService['getPlayers']>[number]) => ({
      ...p,
      team_name: p.team,
      team_logo: p.team_logo || footballMediaService.resolveTeamLogo(p.team) || '',
      nationality_flag: p.nationality_flag || getCountryFlagUrl(p.nationality),
    });

    const enrichMatch = (m: MatchItem) => {
      const lg = leagueLogoMap.get(m.league_slug) || leagueLogoMap.get((m.league_name || '').toLowerCase());
      return {
        ...m,
        home_logo: m.home_logo || footballMediaService.resolveTeamLogo(m.home_name) || '',
        away_logo: m.away_logo || footballMediaService.resolveTeamLogo(m.away_name) || '',
        league_logo: lg?.logo || '',
        league_flag: lg?.flag || '',
      };
    };

    // Empty query => return real-time trending live snapshot so the advanced search modal feels alive immediately
    if (!query) {
      const liveMatches = this.getMatches({ status: 'live', limit: 6 });
      const upcomingMatches = this.getMatches({ status: 'upcoming', limit: 6 });
      const trendingMatches = [...liveMatches, ...upcomingMatches].slice(0, 8).map(enrichMatch);
      const trendingTeams = this.getTeams().slice(0, 10).map(enrichTeam);
      const trendingPlayers = this.getPlayers().slice(0, 10).map(enrichPlayer);
      const trendingLeagues = allLeagues.slice(0, 10);
      const trendingChannels = iptvService.queryChannels({ limit: 8 }).channels;
      return {
        query: '',
        trending: true,
        matches: trendingMatches,
        leagues: trendingLeagues,
        teams: trendingTeams,
        players: trendingPlayers,
        channels: trendingChannels,
        totals: {
          matches: trendingMatches.length,
          teams: trendingTeams.length,
          players: trendingPlayers.length,
          leagues: trendingLeagues.length,
          channels: trendingChannels.length,
        },
        syncedAt: this.lastHomeSync ? new Date(this.lastHomeSync).toISOString() : new Date().toISOString(),
      };
    }

    // 1. Real-time Teams ranked by starts-with -> word-start -> contains
    const allTeams = this.getTeams();
    const matchedTeams = allTeams
      .map((t) => {
        const score = Math.max(
          rankText(t.name, query) * 1.2,
          rankText(t.short, query),
          rankText(t.country, query) * 0.75,
          rankText(t.league_name, query) * 0.65
        );
        return { item: t, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || (b.item.liveCount || 0) - (a.item.liveCount || 0) || a.item.name.localeCompare(b.item.name))
      .slice(0, 24)
      .map((x) => enrichTeam(x.item));

    // 2. Real-time Players ranked by starts-with -> word-start -> team/nationality
    const allPlayers = this.getPlayers();
    const matchedPlayers = allPlayers
      .map((p) => {
        const score = Math.max(
          rankText(p.name, query) * 1.25,
          rankText(p.team, query) * 0.85,
          rankText(p.nationality, query) * 0.7,
          rankText(p.position, query) * 0.5,
          rankText(p.league, query) * 0.55
        );
        return { item: p, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || (b.item.goals || 0) - (a.item.goals || 0) || a.item.name.localeCompare(b.item.name))
      .slice(0, 24)
      .map((x) => enrichPlayer(x.item));

    // 3. Real-time Matches (live first, then starts-with team/league/venue)
    const allMatches = this.getMatches({ limit: 800 });
    const matchedMatches = allMatches
      .map((m) => {
        const liveBonus = m.status === 'live' ? 35 : 0;
        const textScore = Math.max(
          rankText(m.home_name, query) * 1.2,
          rankText(m.away_name, query) * 1.2,
          rankText(m.home_short, query),
          rankText(m.away_short, query),
          rankText(m.league_name, query) * 0.9,
          rankText(m.venue || '', query) * 0.7
        );
        return { item: m, score: textScore > 0 ? textScore + liveBonus : 0 };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)
      .map((x) => enrichMatch(x.item));

    // 4. Real-time Leagues & Countries
    const matchedLeagues = allLeagues
      .map((l) => {
        const score = Math.max(rankText(l.name, query) * 1.2, rankText(l.country, query));
        return { item: l, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || (b.item.liveCount || 0) - (a.item.liveCount || 0))
      .slice(0, 16)
      .map((x) => x.item);

    // 5. Real-time Live TV Channels
    const matchedChannels = iptvService.queryChannels({ q: query, limit: 16 }).channels;

    return {
      query,
      trending: false,
      matches: matchedMatches,
      leagues: matchedLeagues,
      teams: matchedTeams,
      players: matchedPlayers,
      channels: matchedChannels,
      totals: {
        matches: matchedMatches.length,
        teams: matchedTeams.length,
        players: matchedPlayers.length,
        leagues: matchedLeagues.length,
        channels: matchedChannels.length,
      },
      syncedAt: this.lastHomeSync ? new Date(this.lastHomeSync).toISOString() : new Date().toISOString(),
    };
  }
}

export const goalLiveService = new GoalLiveDataService();
