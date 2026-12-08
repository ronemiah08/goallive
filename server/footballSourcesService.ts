import fs from 'node:fs';
import path from 'node:path';
import { assertSafePublicHttpUrl } from './security.ts';

export type FootballSourceId =
  | 'espn-soccer'
  | 'openligadb'
  | 'thesportsdb'
  | 'openfootball'
  | 'livescorefootball';

export interface FootballSourceConfig {
  id: FootballSourceId;
  name: string;
  website: string;
  description: string;
  enabled: boolean;
  apiKey?: string;
  customBaseUrl?: string;
  status: 'ready' | 'syncing' | 'error' | 'disabled';
  lastSyncAt: string | null;
  matchesFetched: number;
  tablesFetched: number;
  lastError?: string | null;
}

export interface NormalizedMatch {
  id: string;
  source_id: FootballSourceId;
  espn_league_code?: string;
  espn_event_id?: string;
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
  status: string;
  status_short: string;
  minute: number | null;
  home_score: number | null;
  away_score: number | null;
  venue: string;
  referee: string;
  round: string;
  events?: any[];
  lineups?: any[];
  statistics?: any[];
  commentary?: any[];
  h2h?: any[];
}

export interface NormalizedStandingRow {
  league_slug: string;
  position: number;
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

const CONFIG_PATH = path.resolve(process.cwd(), 'server/data/football-sources.json');

const DEFAULT_SOURCES: FootballSourceConfig[] = [
  {
    id: 'espn-soccer',
    name: 'ESPN Soccer Scoreboard',
    website: 'https://site.api.espn.com/apis/site/v2/sports/soccer',
    description: 'Real-time live scores, clocks, lineups, match events & tables across Premier League, LaLiga, UCL & top leagues',
    enabled: true,
    status: 'ready',
    lastSyncAt: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'openligadb',
    name: 'OpenLigaDB',
    website: 'https://www.openligadb.de/',
    description: 'Live German Bundesliga 1 & 2, DFB-Pokal & European match results, goals & live tables',
    enabled: true,
    status: 'ready',
    lastSyncAt: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'thesportsdb',
    name: 'TheSportsDB',
    website: 'https://www.thesportsdb.com/',
    description: 'Real-time upcoming/completed fixtures & tables (default free test key 123 or custom API key)',
    enabled: true,
    apiKey: process.env.THESPORTSDB_API_KEY || '123',
    status: 'ready',
    lastSyncAt: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'openfootball',
    name: 'OpenFootball (football.json)',
    website: 'https://github.com/openfootball/football.json',
    description: 'Open public 2026-27 season match schedules & scorelines for top 5 European leagues',
    enabled: true,
    status: 'ready',
    lastSyncAt: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'livescorefootball',
    name: 'livescoreFootball',
    website: 'https://github.com/rezarahiminia/livescoreFootball',
    description: 'Global multi-league scoreboard & clubs feed (ESPN-compatible or optional custom livescoreFootball server URL)',
    enabled: true,
    customBaseUrl: '',
    status: 'ready',
    lastSyncAt: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
];

const ESPN_LEAGUES: Array<{ code: string; slug: string; name: string }> = [
  { code: 'eng.1', slug: 'premier-league', name: 'Premier League' },
  { code: 'esp.1', slug: 'laliga', name: 'LaLiga' },
  { code: 'ger.1', slug: 'bundesliga', name: 'Bundesliga' },
  { code: 'ita.1', slug: 'serie-a', name: 'Serie A' },
  { code: 'fra.1', slug: 'ligue-1', name: 'Ligue 1' },
  { code: 'uefa.champions', slug: 'champions-league', name: 'UEFA Champions League' },
  { code: 'uefa.europa', slug: 'europa-league', name: 'UEFA Europa League' },
  { code: 'eng.2', slug: 'championship', name: 'Championship' },
  { code: 'por.1', slug: 'primeira-liga', name: 'Primeira Liga' },
  { code: 'ned.1', slug: 'eredivisie', name: 'Eredivisie' },
  { code: 'usa.1', slug: 'mls', name: 'MLS' },
  { code: 'ksa.1', slug: 'saudi-pro-league', name: 'Saudi Pro League' },
];

const LIVESCORE_EXTRA_LEAGUES: Array<{ code: string; slug: string; name: string }> = [
  { code: 'uefa.europa.conf', slug: 'conference-league', name: 'UEFA Conference League' },
  { code: 'tur.1', slug: 'super-lig', name: 'Süper Lig' },
  { code: 'bra.1', slug: 'brasileirao', name: 'Brasileirão' },
  { code: 'arg.1', slug: 'liga-profesional', name: 'Liga Profesional' },
  { code: 'mex.1', slug: 'liga-mx', name: 'Liga MX' },
  { code: 'sco.1', slug: 'scottish-premiership', name: 'Scottish Premiership' },
];

const THESPORTSDB_LEAGUES: Array<{ id: string; slug: string; name: string }> = [
  { id: '4328', slug: 'premier-league', name: 'Premier League' },
  { id: '4335', slug: 'laliga', name: 'LaLiga' },
  { id: '4331', slug: 'bundesliga', name: 'Bundesliga' },
  { id: '4332', slug: 'serie-a', name: 'Serie A' },
  { id: '4334', slug: 'ligue-1', name: 'Ligue 1' },
  { id: '4480', slug: 'champions-league', name: 'UEFA Champions League' },
];

const OPENFOOTBALL_FILES: Array<{ file: string; slug: string; name: string }> = [
  { file: '2026-27/en.1.json', slug: 'premier-league', name: 'Premier League' },
  { file: '2026-27/es.1.json', slug: 'laliga', name: 'LaLiga' },
  { file: '2026-27/de.1.json', slug: 'bundesliga', name: 'Bundesliga' },
  { file: '2026-27/it.1.json', slug: 'serie-a', name: 'Serie A' },
  { file: '2026-27/fr.1.json', slug: 'ligue-1', name: 'Ligue 1' },
];

function shortCode(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}${(words[2]?.[0] || words[1][1] || '')}`.toUpperCase().slice(0, 3);
  }
  return name.slice(0, 3).toUpperCase();
}

function parseMinute(displayClock?: string): number | null {
  if (!displayClock) return null;
  const m = String(displayClock).match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function mapEspnEvent(
  ev: any,
  leagueSlug: string,
  leagueName: string,
  espnLeagueCode: string,
  sourceId: FootballSourceId
): NormalizedMatch | null {
  const comp = ev?.competitions?.[0];
  const competitors = comp?.competitors || [];
  const home = competitors.find((c: any) => c.homeAway === 'home') || competitors[0];
  const away = competitors.find((c: any) => c.homeAway === 'away') || competitors[1];
  if (!home?.team || !away?.team) return null;

  const stType = ev?.status?.type || comp?.status?.type || {};
  const state = stType.state; // 'pre' | 'in' | 'post'
  const detail = stType.shortDetail || stType.detail || '';
  let status = 'upcoming';
  let status_short = 'NS';
  let minute: number | null = null;

  if (state === 'in') {
    status = 'live';
    const dUpper = String(detail).toUpperCase();
    if (dUpper.includes('HT')) {
      status_short = 'HT';
    } else if (dUpper.includes('ET')) {
      status_short = 'ET';
    } else if (dUpper.includes('PEN')) {
      status_short = 'P';
    } else {
      minute = parseMinute(ev?.status?.displayClock || comp?.status?.displayClock || detail);
      status_short = minute !== null && minute > 45 ? '2H' : '1H';
    }
  } else if (state === 'post') {
    status = 'finished';
    status_short = String(detail).toUpperCase().includes('PEN')
      ? 'PEN'
      : String(detail).toUpperCase().includes('AET')
      ? 'AET'
      : 'FT';
  }

  const homeScore = state === 'pre' ? null : home.score !== undefined ? Number(home.score) : null;
  const awayScore = state === 'pre' ? null : away.score !== undefined ? Number(away.score) : null;

  const homeTeamId = String(home.team.id || '');
  const events = (comp?.details || [])
    .map((d: any) => {
      const m = parseMinute(d?.clock?.displayValue) ?? 0;
      const isHome = String(d?.team?.id || '') === homeTeamId;
      const playerName = d?.athletesInvolved?.[0]?.displayName || d?.athletesInvolved?.[0]?.shortName || 'Player';
      const typeText = d?.scoringPlay
        ? 'Goal'
        : d?.redCard
        ? 'Red Card'
        : d?.yellowCard
        ? 'Yellow Card'
        : d?.type?.text || 'Event';
      return {
        minute: m,
        team: isHome ? 'home' : 'away',
        type: typeText.includes('Card') ? 'Card' : typeText,
        player: playerName,
        detail: d?.penaltyKick ? 'Penalty' : d?.ownGoal ? 'Own Goal' : d?.type?.text || typeText,
      };
    })
    .filter((x: any) => x.minute >= 0);

  return {
    id: `espn-${espnLeagueCode}-${ev.id}`,
    source_id: sourceId,
    espn_league_code: espnLeagueCode,
    espn_event_id: String(ev.id),
    league_slug: leagueSlug,
    league_name: leagueName,
    home_name: home.team.displayName || home.team.name,
    home_short: home.team.abbreviation || shortCode(home.team.displayName || 'HOM'),
    home_color: home.team.color ? `#${String(home.team.color).replace(/^#/, '')}` : '#DFFF00',
    home_logo: home.team.logo || '',
    away_name: away.team.displayName || away.team.name,
    away_short: away.team.abbreviation || shortCode(away.team.displayName || 'AWY'),
    away_color: away.team.color ? `#${String(away.team.color).replace(/^#/, '')}` : '#38BDF8',
    away_logo: away.team.logo || '',
    kickoff: ev.date || new Date().toISOString(),
    status,
    status_short,
    minute,
    home_score: Number.isFinite(homeScore) ? homeScore : null,
    away_score: Number.isFinite(awayScore) ? awayScore : null,
    venue: comp?.venue?.fullName || 'Stadium',
    referee: comp?.officials?.[0]?.fullName || 'Match Official',
    round: ev?.season?.slug || 'Regular Season',
    events,
  };
}

function mapEspnStandings(raw: any, leagueSlug: string): NormalizedStandingRow[] {
  const entries = raw?.children?.[0]?.standings?.entries || raw?.standings?.entries || [];
  const rows: NormalizedStandingRow[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const team = entry?.team;
    if (!team) continue;
    const stats = new Map<string, number>();
    let form = '';
    for (const s of entry.stats || []) {
      if (s.name && typeof s.value === 'number') stats.set(s.name, s.value);
      if (s.name === 'overall' && typeof s.displayValue === 'string') form = '';
    }
    const pos = stats.get('rank') || i + 1;
    rows.push({
      league_slug: leagueSlug,
      position: pos,
      team_name: team.displayName || team.name,
      team_short: team.abbreviation || shortCode(team.displayName || 'CLB'),
      team_logo: team.logos?.[0]?.href || '',
      team_color: team.color ? `#${String(team.color).replace(/^#/, '')}` : '#DFFF00',
      played: stats.get('gamesPlayed') ?? 0,
      won: stats.get('wins') ?? 0,
      drawn: stats.get('ties') ?? 0,
      lost: stats.get('losses') ?? 0,
      goals_for: stats.get('pointsFor') ?? 0,
      goals_against: stats.get('pointsAgainst') ?? 0,
      points: stats.get('points') ?? 0,
      form,
      description: entry?.note?.description || null,
    });
  }
  return rows.sort((a, b) => a.position - b.position);
}

class FootballSourcesService {
  private sources: FootballSourceConfig[] = [];

  constructor() {
    this.sources = this.loadConfigs();
  }

  private loadConfigs(): FootballSourceConfig[] {
    try {
      if (fs.existsSync(CONFIG_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as FootballSourceConfig[];
        if (Array.isArray(parsed) && parsed.length) {
          return DEFAULT_SOURCES.map((def) => {
            const saved = parsed.find((p) => p.id === def.id);
            return saved ? { ...def, ...saved, website: def.website, name: def.name } : def;
          });
        }
      }
    } catch {
      // Fallback to default sources
    }
    this.saveConfigs(DEFAULT_SOURCES);
    return DEFAULT_SOURCES.map((s) => ({ ...s }));
  }

  private saveConfigs(list: FootballSourceConfig[]): void {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(list, null, 2), 'utf8');
  }

  getSources(): FootballSourceConfig[] {
    return this.sources.map((s) => ({ ...s }));
  }

  async updateSource(
    id: FootballSourceId,
    patch: { enabled?: boolean; apiKey?: string; customBaseUrl?: string }
  ): Promise<FootballSourceConfig> {
    const src = this.sources.find((s) => s.id === id);
    if (!src) throw new Error('Unknown football data source');

    if (typeof patch.enabled === 'boolean') {
      src.enabled = patch.enabled;
      if (!src.enabled) src.status = 'disabled';
    }
    if (typeof patch.apiKey === 'string') {
      src.apiKey = patch.apiKey.trim() || '123';
    }
    if (typeof patch.customBaseUrl === 'string') {
      const trimmed = patch.customBaseUrl.trim();
      if (!trimmed) {
        src.customBaseUrl = '';
      } else {
        const safe = await assertSafePublicHttpUrl(trimmed);
        src.customBaseUrl = safe.toString().replace(/\/+$/, '');
      }
    }
    this.saveConfigs(this.sources);
    return { ...src };
  }

  async fetchEspnSummary(espnLeagueCode: string, espnEventId: string) {
    try {
      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(
        espnLeagueCode
      )}/summary?event=${encodeURIComponent(espnEventId)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'GoalLive/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const data = await res.json();

      const boxTeams = data?.boxscore?.teams || [];
      const homeBox = boxTeams[0]?.statistics || [];
      const awayBox = boxTeams[1]?.statistics || [];
      const statistics: { label: string; home: string | number; away: string | number }[] = [];
      for (const s of homeBox.slice(0, 8)) {
        const awayMatch = awayBox.find((a: any) => a.name === s.name);
        if (s.label && s.displayValue !== undefined) {
          statistics.push({
            label: s.label,
            home: s.displayValue,
            away: awayMatch?.displayValue ?? '0',
          });
        }
      }

      const rosters = data?.rosters || [];
      const lineups = rosters
        .map((r: any) => ({
          team: r?.team?.displayName || 'Team',
          formation: r?.formation || '4-3-3',
          startXI: (r?.roster || [])
            .filter((p: any) => p.starter)
            .slice(0, 11)
            .map((p: any) => ({
              number: Number(p?.jersey || 0),
              name: p?.athlete?.displayName || 'Player',
              pos: p?.position?.abbreviation || 'M',
            })),
        }))
        .filter((l: any) => l.startXI.length > 0);

      const commentary = (data?.commentary || []).slice(0, 20).map((c: any) => ({
        minute: parseMinute(c?.time?.displayValue) ?? 0,
        text: c?.text || '',
      }));

      return { statistics, lineups, commentary };
    } catch {
      return null;
    }
  }

  private async fetchEspnBatch(
    leagues: Array<{ code: string; slug: string; name: string }>,
    sourceId: FootballSourceId,
    includeStandings: boolean
  ): Promise<{ matches: NormalizedMatch[]; standings: Record<string, NormalizedStandingRow[]> }> {
    const matches: NormalizedMatch[] = [];
    const standings: Record<string, NormalizedStandingRow[]> = {};

    await Promise.allSettled(
      leagues.map(async (lg) => {
        try {
          const sbRes = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard`,
            { headers: { 'User-Agent': 'GoalLive/1.0' }, signal: AbortSignal.timeout(7000) }
          );
          if (sbRes.ok) {
            const sb = await sbRes.json();
            for (const ev of sb?.events || []) {
              const mapped = mapEspnEvent(ev, lg.slug, lg.name, lg.code, sourceId);
              if (mapped) matches.push(mapped);
            }
          }
        } catch {
          // Continue with remaining leagues
        }

        if (includeStandings) {
          try {
            const stRes = await fetch(
              `https://site.api.espn.com/apis/v2/sports/soccer/${lg.code}/standings`,
              { headers: { 'User-Agent': 'GoalLive/1.0' }, signal: AbortSignal.timeout(7000) }
            );
            if (stRes.ok) {
              const rows = mapEspnStandings(await stRes.json(), lg.slug);
              if (rows.length) standings[lg.slug] = rows;
            }
          } catch {
            // Non-fatal
          }
        }
      })
    );

    return { matches, standings };
  }

  private async fetchOpenLigaDb(): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const matches: NormalizedMatch[] = [];
    const standings: Record<string, NormalizedStandingRow[]> = {};
    const shortcuts = [
      { code: 'bl1', slug: 'bundesliga', name: 'Bundesliga' },
      { code: 'bl2', slug: '2-bundesliga', name: '2. Bundesliga' },
      { code: 'ucl', slug: 'champions-league', name: 'UEFA Champions League' },
    ];

    await Promise.allSettled(
      shortcuts.map(async (sc) => {
        const res = await fetch(`https://api.openligadb.de/getmatchdata/${sc.code}`, {
          headers: { 'User-Agent': 'GoalLive/1.0' },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return;
        const list = await res.json();
        if (!Array.isArray(list)) return;

        for (const m of list) {
          const t1 = m.team1;
          const t2 = m.team2;
          if (!t1 || !t2) continue;
          const finalRes =
            (m.matchResults || []).find((r: any) => r.resultTypeID === 2) ||
            (m.matchResults || [])[m.matchResults?.length - 1];
          const finished = Boolean(m.matchIsFinished);
          const kickoffStr = m.matchDateTimeUTC || m.matchDateTime || new Date().toISOString();
          const kickoffMs = Date.parse(kickoffStr);
          const nowMs = Date.now();
          const started = Number.isFinite(kickoffMs) && kickoffMs <= nowMs && nowMs - kickoffMs < 130 * 60_000;

          let status = 'upcoming';
          let status_short = 'NS';
          let minute: number | null = null;
          if (finished) {
            status = 'finished';
            status_short = 'FT';
          } else if (started) {
            status = 'live';
            minute = Math.min(90, Math.max(1, Math.round((nowMs - kickoffMs) / 60_000)));
            status_short = minute > 45 ? '2H' : '1H';
          }

          const goals = (m.goals || []).map((g: any) => ({
            minute: Number(g.matchMinute || 0),
            team: g.scoreTeam1 && (!g.isOwnGoal) ? 'home' : 'away',
            type: 'Goal',
            player: g.goalGetterName || 'Scorer',
            detail: g.isPenalty ? 'Penalty' : g.isOwnGoal ? 'Own Goal' : 'Goal',
          }));

          matches.push({
            id: `openliga-${sc.code}-${m.matchID}`,
            source_id: 'openligadb',
            league_slug: sc.slug,
            league_name: sc.name,
            home_name: t1.teamName,
            home_short: t1.shortName || shortCode(t1.teamName),
            home_color: '#DFFF00',
            home_logo: t1.teamIconUrl || '',
            away_name: t2.teamName,
            away_short: t2.shortName || shortCode(t2.teamName),
            away_color: '#38BDF8',
            away_logo: t2.teamIconUrl || '',
            kickoff: kickoffStr,
            status,
            status_short,
            minute,
            home_score: finalRes ? Number(finalRes.pointsTeam1) : null,
            away_score: finalRes ? Number(finalRes.pointsTeam2) : null,
            venue: m.location?.locationStadium || m.location?.locationCity || 'Germany',
            referee: 'DFB Official',
            round: m.group?.groupName || 'Matchday',
            events: goals,
          });
        }
      })
    );

    try {
      const season = new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1;
      const tblRes = await fetch(`https://api.openligadb.de/getbltable/bl1/${season}`, {
        headers: { 'User-Agent': 'GoalLive/1.0' },
        signal: AbortSignal.timeout(7000),
      });
      if (tblRes.ok) {
        const tbl = await tblRes.json();
        if (Array.isArray(tbl) && tbl.length) {
          standings['bundesliga'] = tbl.map((row: any, idx: number) => ({
            league_slug: 'bundesliga',
            position: idx + 1,
            team_name: row.teamName,
            team_short: row.shortName || shortCode(row.teamName),
            team_logo: row.teamIconUrl || '',
            played: row.matches ?? 0,
            won: row.won ?? 0,
            drawn: row.draw ?? 0,
            lost: row.lost ?? 0,
            goals_for: row.goals ?? 0,
            goals_against: row.opponentGoals ?? 0,
            points: row.points ?? 0,
          }));
        }
      }
    } catch {
      // Non-fatal
    }

    return { matches, standings };
  }

  private async fetchTheSportsDb(apiKey: string): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const key = apiKey.trim() || '123';
    const matches: NormalizedMatch[] = [];
    const standings: Record<string, NormalizedStandingRow[]> = {};

    await Promise.allSettled(
      THESPORTSDB_LEAGUES.map(async (lg) => {
        for (const ep of ['eventsnextleague.php', 'eventspastleague.php']) {
          try {
            const res = await fetch(`https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(key)}/${ep}?id=${lg.id}`, {
              headers: { 'User-Agent': 'GoalLive/1.0' },
              signal: AbortSignal.timeout(7000),
            });
            if (!res.ok) continue;
            const d = await res.json();
            for (const ev of d?.events || []) {
              const hs = ev.intHomeScore !== null && ev.intHomeScore !== '' ? Number(ev.intHomeScore) : null;
              const as = ev.intAwayScore !== null && ev.intAwayScore !== '' ? Number(ev.intAwayScore) : null;
              const finished = hs !== null && as !== null;
              matches.push({
                id: `tsdb-${ev.idEvent}`,
                source_id: 'thesportsdb',
                league_slug: lg.slug,
                league_name: lg.name,
                home_name: ev.strHomeTeam,
                home_short: shortCode(ev.strHomeTeam || 'HOM'),
                home_color: '#DFFF00',
                home_logo: ev.strHomeTeamBadge || '',
                away_name: ev.strAwayTeam,
                away_short: shortCode(ev.strAwayTeam || 'AWY'),
                away_color: '#38BDF8',
                away_logo: ev.strAwayTeamBadge || '',
                kickoff: ev.strTimestamp || `${ev.dateEvent}T${ev.strTime || '15:00:00'}Z`,
                status: finished ? 'finished' : 'upcoming',
                status_short: finished ? 'FT' : 'NS',
                minute: null,
                home_score: hs,
                away_score: as,
                venue: ev.strVenue || 'Stadium',
                referee: 'Official',
                round: ev.intRound ? `Round ${ev.intRound}` : 'League Match',
              });
            }
          } catch {
            // Continue
          }
        }
      })
    );

    return { matches, standings };
  }

  private async fetchOpenFootball(): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const matches: NormalizedMatch[] = [];
    const now = Date.now();
    const windowMs = 21 * 24 * 60 * 60 * 1000;

    await Promise.allSettled(
      OPENFOOTBALL_FILES.map(async (item) => {
        const res = await fetch(`https://raw.githubusercontent.com/openfootball/football.json/master/${item.file}`, {
          headers: { 'User-Agent': 'GoalLive/1.0' },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return;
        const json = await res.json();
        for (const m of json?.matches || []) {
          if (!m.team1 || !m.team2 || !m.date) continue;
          const kickoffIso = `${m.date}T${m.time || '15:00'}:00Z`;
          const ms = Date.parse(kickoffIso);
          if (Number.isFinite(ms) && Math.abs(ms - now) > windowMs) continue;
          const ft = Array.isArray(m.score?.ft) ? m.score.ft : null;
          matches.push({
            id: `openfb-${item.slug}-${m.date}-${shortCode(m.team1)}-${shortCode(m.team2)}`,
            source_id: 'openfootball',
            league_slug: item.slug,
            league_name: item.name,
            home_name: String(m.team1).replace(/\s+FC$/i, ''),
            home_short: shortCode(m.team1),
            home_color: '#DFFF00',
            home_logo: '',
            away_name: String(m.team2).replace(/\s+FC$/i, ''),
            away_short: shortCode(m.team2),
            away_color: '#38BDF8',
            away_logo: '',
            kickoff: kickoffIso,
            status: ft ? 'finished' : 'upcoming',
            status_short: ft ? 'FT' : 'NS',
            minute: null,
            home_score: ft ? Number(ft[0]) : null,
            away_score: ft ? Number(ft[1]) : null,
            venue: 'League Stadium',
            referee: 'League Official',
            round: m.round || 'Matchday',
          });
        }
      })
    );

    return { matches, standings: {} };
  }

  private async fetchLivescoreFootball(customBaseUrl?: string): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    if (customBaseUrl) {
      const matches: NormalizedMatch[] = [];
      const standings: Record<string, NormalizedStandingRow[]> = {};
      await Promise.allSettled(
        ESPN_LEAGUES.slice(0, 6).map(async (lg) => {
          const res = await fetch(`${customBaseUrl}/get/soccer/${lg.code}/scoreboard`, {
            headers: { 'User-Agent': 'GoalLive/1.0' },
            signal: AbortSignal.timeout(7000),
          });
          if (!res.ok) return;
          const sb = await res.json();
          for (const ev of sb?.events || []) {
            const mapped = mapEspnEvent(ev, lg.slug, lg.name, lg.code, 'livescorefootball');
            if (mapped) matches.push(mapped);
          }
        })
      );
      return { matches, standings };
    }

    return this.fetchEspnBatch(LIVESCORE_EXTRA_LEAGUES, 'livescorefootball', true);
  }

  async syncSource(id: FootballSourceId): Promise<{
    source: FootballSourceConfig;
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const src = this.sources.find((s) => s.id === id);
    if (!src) throw new Error('Unknown football data source');
    if (!src.enabled) {
      src.status = 'disabled';
      return { source: { ...src }, matches: [], standings: {} };
    }

    src.status = 'syncing';
    src.lastError = null;
    try {
      let result: { matches: NormalizedMatch[]; standings: Record<string, NormalizedStandingRow[]> };
      if (id === 'espn-soccer') {
        result = await this.fetchEspnBatch(ESPN_LEAGUES, 'espn-soccer', true);
      } else if (id === 'openligadb') {
        result = await this.fetchOpenLigaDb();
      } else if (id === 'thesportsdb') {
        result = await this.fetchTheSportsDb(src.apiKey || '123');
      } else if (id === 'openfootball') {
        result = await this.fetchOpenFootball();
      } else {
        result = await this.fetchLivescoreFootball(src.customBaseUrl);
      }

      src.status = 'ready';
      src.lastSyncAt = new Date().toISOString();
      src.matchesFetched = result.matches.length;
      src.tablesFetched = Object.keys(result.standings).length;
      this.saveConfigs(this.sources);
      return { source: { ...src }, ...result };
    } catch (err) {
      src.status = 'error';
      src.lastSyncAt = new Date().toISOString();
      src.lastError = err instanceof Error ? err.message : 'Sync error';
      this.saveConfigs(this.sources);
      return { source: { ...src }, matches: [], standings: {} };
    }
  }

  async syncAllEnabled(): Promise<{
    sources: FootballSourceConfig[];
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const enabled = this.sources.filter((s) => s.enabled);
    const settled = await Promise.all(enabled.map((s) => this.syncSource(s.id)));

    const allMatches: NormalizedMatch[] = [];
    const allStandings: Record<string, NormalizedStandingRow[]> = {};
    for (const res of settled) {
      allMatches.push(...res.matches);
      for (const [slug, rows] of Object.entries(res.standings)) {
        if (rows.length >= (allStandings[slug]?.length || 0)) {
          allStandings[slug] = rows;
        }
      }
    }

    return {
      sources: this.getSources(),
      matches: allMatches,
      standings: allStandings,
    };
  }
}

export const footballSourcesService = new FootballSourcesService();
