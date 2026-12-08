import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  footballSourcesService,
  type FootballSourceId,
  type NormalizedMatch,
  type NormalizedStandingRow,
} from './footballSourcesService.ts';
import { iptvService, type TvChannel } from './iptvService.ts';
import { siteSettingsService } from './siteSettingsService.ts';

export interface LeagueItem {
  name: string;
  slug: string;
  country: string;
  code: string;
  color: string;
  season: string;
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

export interface MatchItem {
  id: string;
  api_fixture_id?: number;
  source_id?: string;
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
  stream_url?: string | null;
  stream_note?: string | null;
  home_formation?: string | null;
  away_formation?: string | null;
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

interface SeedSnapshot {
  fetchedAt: string;
  leagues: LeagueItem[];
  matches: MatchItem[];
  standingsByLeague: Record<string, StandingRow[]>;
}

const BASE_UPSTREAM = 'https://goal-live.base44.app';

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

function enrichMatchDetails(match: MatchItem): MatchItem {
  const channels = iptvService.getChannelsForMatch(match.league_slug, match.league_name);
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

  return {
    ...match,
    home_formation: match.home_formation || '4-3-3',
    away_formation: match.away_formation || '4-2-3-1',
    events,
    statistics,
    lineups,
    commentary,
    recommended_channels: channels,
  };
}

function normalizeTeamKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(fc|cf|sc|ac|as|afc|fk|bk|sv|vfb|tsg|1\.|rb|cd|ud|rcd|sd)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function matchPriority(m: MatchItem): number {
  let score = 0;
  if (m.status === 'live') score += 50;
  if (m.home_logo && m.away_logo) score += 20;
  if (m.events && m.events.length > 0) score += 15;
  if (m.espn_event_id) score += 10;
  if (m.source_id === 'espn-soccer' || m.source_id === 'openligadb') score += 8;
  if (m.source_id === 'openfootball') score -= 4;
  return score;
}

class GoalLiveDataService {
  private leagues: LeagueItem[] = [];
  private baseMatches: MatchItem[] = [];
  private externalMatchesBySource = new Map<string, NormalizedMatch[]>();
  private matches: MatchItem[] = [];
  private standingsByLeague = new Map<string, StandingRow[]>();
  private lastHomeSync = 0;
  private syncingHome = false;

  constructor() {
    this.loadSeed();
    void this.refreshHomeIfStale(true);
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

  private rebuildMergedMatches(): void {
    const merged = new Map<string, MatchItem>();

    const allCandidates: MatchItem[] = [...this.baseMatches];
    for (const list of this.externalMatchesBySource.values()) {
      allCandidates.push(...list);
    }

    for (const m of allCandidates) {
      const day = (m.kickoff || '').slice(0, 10);
      const key = `${m.league_slug}::${normalizeTeamKey(m.home_name)}::${normalizeTeamKey(m.away_name)}::${day}`;
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, m);
      } else {
        const win = matchPriority(m) >= matchPriority(existing) ? m : existing;
        const lose = win === m ? existing : m;
        merged.set(key, {
          ...lose,
          ...win,
          home_logo: win.home_logo || lose.home_logo,
          away_logo: win.away_logo || lose.away_logo,
          espn_league_code: win.espn_league_code || lose.espn_league_code,
          espn_event_id: win.espn_event_id || lose.espn_event_id,
          events: win.events && win.events.length ? win.events : lose.events,
        });
      }
    }

    const list = Array.from(merged.values());
    list.sort((a, b) => {
      const aLive = a.status === 'live' ? 0 : 1;
      const bLive = b.status === 'live' ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      return Date.parse(b.kickoff || '') - Date.parse(a.kickoff || '');
    });
    this.matches = list;
  }

  private getEffectiveMatches(includeHidden = false): MatchItem[] {
    const settings = siteSettingsService.getSettings();
    const hiddenLeagues = new Set(settings.hiddenLeagueSlugs || []);
    const customList: MatchItem[] = (settings.customMatches || []).map((cm) => ({
      ...cm,
      source_id: 'admin-custom',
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
        output.push({
          ...m,
          status: ov.status ?? m.status,
          status_short: ov.status_short ?? m.status_short,
          minute: ov.minute !== undefined ? ov.minute : m.minute,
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
        this.leagues = raw.leagues || [];
        this.baseMatches = raw.matches || [];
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
      this.externalMatchesBySource.set(id, res.matches);
    } else {
      this.externalMatchesBySource.delete(id);
    }
    this.applyNormalizedStandings(res.standings);
    this.rebuildMergedMatches();
    this.lastHomeSync = Date.now();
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
          if (Array.isArray(l.leagues) && l.leagues.length) this.leagues = l.leagues;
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

      this.rebuildMergedMatches();
      this.lastHomeSync = Date.now();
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
    const settings = siteSettingsService.getSettings();
    const hiddenLeagues = new Set(settings.hiddenLeagueSlugs || []);
    const effective = this.getEffectiveMatches(false);
    const enriched = effective.map((m) => ({
      ...m,
      recommended_channels: iptvService.getChannelsForMatch(m.league_slug, m.league_name).slice(0, 3),
    }));

    const live = enriched.filter((m) => ['1H', '2H', 'HT', 'ET', 'P', 'LIVE'].includes(m.status_short) || m.status === 'live');
    const upcoming = enriched.filter((m) => m.status_short === 'NS' || m.status === 'upcoming');
    const finished = enriched.filter((m) => ['FT', 'AET', 'PEN'].includes(m.status_short) || m.status === 'finished');
    const pinnedFeatured = settings.featuredMatchId
      ? enriched.find((m) => m.id === settings.featuredMatchId) || null
      : null;
    const featured = pinnedFeatured || live[0] || upcoming[0] || finished[0] || enriched[0] || null;
    const plTable = (this.standingsByLeague.get('premier-league') || []).slice(0, 6);

    const matchCounts = new Map<string, number>();
    for (const m of effective) {
      matchCounts.set(m.league_slug, (matchCounts.get(m.league_slug) || 0) + 1);
    }
    const visibleLeagues = this.leagues.filter((lg) => !hiddenLeagues.has(lg.slug));

    return {
      featured,
      live: live.slice(0, 16),
      today: enriched.slice(0, 90),
      upcoming: upcoming.slice(0, 24),
      leagues: visibleLeagues.map((lg) => ({
        ...lg,
        matchCount: matchCounts.get(lg.slug) || 0,
      })),
      table: plTable,
      tvSpotlight: settings.enableLiveTv ? iptvService.queryChannels({ category: 'Sports 4K', limit: 12 }).channels : [],
      totalMatches: enriched.length,
      totalLeagues: visibleLeagues.length,
      syncedAt: this.lastHomeSync ? new Date(this.lastHomeSync).toISOString() : new Date().toISOString(),
    };
  }

  getAdminMatchesSummary(limit = 50) {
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

  getMatches(params: { status?: string; league?: string; q?: string; limit?: number }) {
    void this.refreshHomeIfStale();
    let list = this.getEffectiveMatches(false);
    if (params.status && params.status !== 'all') {
      const s = params.status.toLowerCase();
      if (s === 'live') {
        list = list.filter((m) => ['1H', '2H', 'HT', 'ET', 'P', 'LIVE'].includes(m.status_short) || m.status === 'live');
      } else if (s === 'upcoming') {
        list = list.filter((m) => m.status_short === 'NS' || m.status === 'upcoming');
      } else if (s === 'finished') {
        list = list.filter((m) => ['FT', 'AET', 'PEN'].includes(m.status_short) || m.status === 'finished');
      }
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
    const limit = Math.min(Math.max(params.limit || 120, 1), 500);
    return list.slice(0, limit).map((m) => ({
      ...m,
      recommended_channels: iptvService.getChannelsForMatch(m.league_slug, m.league_name).slice(0, 3),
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
        };
      }
    } else if (!id.startsWith('espn-') && !id.startsWith('openliga-') && !id.startsWith('tsdb-') && !id.startsWith('openfb-') && !id.startsWith('custom-')) {
      try {
        const res = await fetch(`${BASE_UPSTREAM}/matches/${encodeURIComponent(id)}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 GoalLive-Mirror/1.0' },
          signal: AbortSignal.timeout(6000),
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
    const enriched = enrichMatchDetails(base);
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
    const sourceLeagues = includeHidden ? this.leagues : this.leagues.filter((l) => !hiddenLeagues.has(l.slug));
    return sourceLeagues.map((l) => ({
      ...l,
      matchCount: matchCounts.get(l.slug) || 0,
      hidden: hiddenLeagues.has(l.slug),
    }));
  }

  async getLeagueDetail(slug: string) {
    const league = this.leagues.find((l) => l.slug === slug) || null;
    const matches = this.getMatches({ league: slug, limit: 80 });
    const table = await this.getStandings(slug);
    return {
      league,
      matches,
      table,
      channels: iptvService.getChannelsForMatch(slug, league?.name || slug),
    };
  }

  async getStandings(leagueSlug = 'premier-league'): Promise<StandingRow[]> {
    const normalized = leagueSlug === 'la-liga' ? 'laliga' : leagueSlug;
    const cached = this.standingsByLeague.get(normalized);
    if (cached && cached.length) return cached;

    try {
      const res = await fetch(`${BASE_UPSTREAM}/standings?league=${encodeURIComponent(normalized)}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 GoalLive-Mirror/1.0' },
        signal: AbortSignal.timeout(6000),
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

    // Build fallback standings from teams appearing in that league's matches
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
          h.form = (`${h.form}W`).slice(-5);
          a.form = (`${a.form}L`).slice(-5);
        } else if (m.home_score < m.away_score) {
          a.won++;
          a.points += 3;
          h.lost++;
          a.form = (`${a.form}W`).slice(-5);
          h.form = (`${h.form}L`).slice(-5);
        } else {
          h.drawn++;
          a.drawn++;
          h.points++;
          a.points++;
          h.form = (`${h.form}D`).slice(-5);
          a.form = (`${a.form}D`).slice(-5);
        }
      }
    }

    return Array.from(teamStats.values())
      .sort((a, b) => b.points - a.points || (b.goals_for - b.goals_against) - (a.goals_for - a.goals_against))
      .map((row, idx) => ({ ...row, position: idx + 1 }));
  }

  getTeams(q?: string) {
    const teamMap = new Map<string, any>();
    for (const rows of this.standingsByLeague.values()) {
      for (const r of rows) {
        const id = encodeURIComponent(r.team_name.toLowerCase().replace(/\s+/g, '-'));
        teamMap.set(r.team_name, {
          id,
          name: r.team_name,
          short: r.team_short,
          logo: r.team_logo,
          color: r.team_color || '#DFFF00',
          league_slug: r.league_slug,
          position: r.position,
          points: r.points,
        });
      }
    }
    for (const m of this.matches) {
      if (!teamMap.has(m.home_name)) {
        teamMap.set(m.home_name, {
          id: encodeURIComponent(m.home_name.toLowerCase().replace(/\s+/g, '-')),
          name: m.home_name,
          short: m.home_short,
          logo: m.home_logo,
          color: m.home_color,
          league_slug: m.league_slug,
        });
      }
      if (!teamMap.has(m.away_name)) {
        teamMap.set(m.away_name, {
          id: encodeURIComponent(m.away_name.toLowerCase().replace(/\s+/g, '-')),
          name: m.away_name,
          short: m.away_short,
          logo: m.away_logo,
          color: m.away_color,
          league_slug: m.league_slug,
        });
      }
    }
    let teams = Array.from(teamMap.values());
    if (q) {
      const lq = q.toLowerCase();
      teams = teams.filter((t) => t.name.toLowerCase().includes(lq) || t.short.toLowerCase().includes(lq));
    }
    return teams.slice(0, 120);
  }

  getTeamById(teamId: string) {
    const normalized = decodeURIComponent(teamId).toLowerCase();
    const teams = this.getTeams();
    const team =
      teams.find((t) => t.id === teamId || t.name.toLowerCase().replace(/\s+/g, '-') === normalized || t.name.toLowerCase() === normalized) ||
      null;
    if (!team) return null;
    const fixtures = this.matches
      .filter((m) => m.home_name === team.name || m.away_name === team.name)
      .slice(0, 15);
    const players = this.getPlayers().filter((p) => p.team_name.toLowerCase() === team.name.toLowerCase());
    return { team, fixtures, players };
  }

  getPlayers(q?: string) {
    const players: any[] = [];
    const seen = new Set<string>();
    for (const lg of this.leagues) {
      for (const sc of lg.top_scorers || []) {
        const key = `${sc.name}::${sc.team_name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        players.push({
          id: String(sc.player_id || deterministicHash(key)),
          name: sc.name,
          photo: sc.photo || '',
          team_name: sc.team_name,
          team_logo: sc.team_logo || '',
          league_name: lg.name,
          league_slug: lg.slug,
          goals: sc.goals,
          assists: sc.assists ?? 0,
        });
      }
    }
    if (q) {
      const lq = q.toLowerCase();
      return players.filter((p) => p.name.toLowerCase().includes(lq) || p.team_name.toLowerCase().includes(lq));
    }
    return players.sort((a, b) => b.goals - a.goals).slice(0, 120);
  }

  getPlayerById(id: string) {
    return this.getPlayers().find((p) => p.id === id) || null;
  }

  searchAll(q: string) {
    const query = (q || '').trim().toLowerCase();
    if (!query) {
      return { matches: [], leagues: [], teams: [], players: [], channels: [] };
    }
    return {
      matches: this.getMatches({ q: query, limit: 15 }),
      leagues: this.leagues.filter((l) => l.name.toLowerCase().includes(query) || l.country.toLowerCase().includes(query)).slice(0, 12),
      teams: this.getTeams(query).slice(0, 15),
      players: this.getPlayers(query).slice(0, 15),
      channels: iptvService.queryChannels({ q: query, limit: 18 }).channels,
    };
  }
}

export const goalLiveService = new GoalLiveDataService();
