import fs from 'node:fs';
import path from 'node:path';
import { assertSafePublicHttpUrl } from './security.ts';

export type FootballSourceId =
  | 'sportscore'
  | 'espn-soccer'
  | 'openligadb'
  | 'thesportsdb'
  | 'football-data-org'
  | 'api-football'
  | 'scorebat'
  | 'highlightly'
  | 'openfootball'
  | 'livescorefootball'
  | 'footballcsv'
  | 'statsbomb-open';

export interface FootballSourceConfig {
  id: FootballSourceId;
  name: string;
  category: 'api' | 'github' | 'highlights';
  website: string;
  description: string;
  enabled: boolean;
  priority: number;
  requiresKey?: boolean;
  apiKey?: string;
  customBaseUrl?: string;
  status: 'ready' | 'syncing' | 'error' | 'disabled';
  lastSyncAt: string | null;
  latencyMs?: number | null;
  matchesFetched: number;
  tablesFetched: number;
  lastError?: string | null;
}

export interface FootballDirectoryEntry {
  name: string;
  url: string;
  group:
    | 'Free Football APIs'
    | 'Free GitHub Repositories'
    | 'Free Football Data & Statistics'
    | 'Free Football Live Score Websites'
    | 'Free API Discovery Websites';
  mode: 'live_api' | 'github_feed' | 'highlights_api' | 'optional_key_api' | 'reference';
  sourceId?: FootballSourceId;
  note: string;
}

export interface MatchHighlightVideo {
  title: string;
  competition: string;
  matchviewUrl: string;
  thumbnail: string;
  embedHtml?: string;
  date: string;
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
  added_time?: number | null;
  clock_seconds?: number | null;
  clock_display?: string;
  clock_synced_at?: string;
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
  highlights?: MatchHighlightVideo[];
  broadcasts?: string[];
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

export const FAMOUS_LEAGUE_PRIORITY: Record<string, number> = {
  'premier-league': 1,
  'champions-league': 2,
  laliga: 3,
  bundesliga: 4,
  'serie-a': 5,
  'ligue-1': 6,
  'europa-league': 7,
  'world-cup': 8,
  'champions-trophy': 8,
  'club-world-cup': 9,
  'nations-league': 9,
  'conference-league': 10,
  'fa-cup': 11,
  'copa-del-rey': 12,
  'copa-libertadores': 13,
  'saudi-pro-league': 14,
  mls: 15,
  eredivisie: 16,
  'primeira-liga': 17,
  championship: 18,
  brasileirao: 19,
  'liga-profesional': 20,
  'super-lig': 21,
  'scottish-premiership': 22,
  'liga-mx': 23,
  '2-bundesliga': 24,
};

export function getLeagueRank(slug: string): number {
  return FAMOUS_LEAGUE_PRIORITY[slug] ?? 99;
}

export const FOOTBALL_SOURCE_DIRECTORY: FootballDirectoryEntry[] = [
  // 1. Free Football APIs
  {
    name: 'SportScore Live Widget API',
    url: 'https://sportscore.com/api/widget/matches/?sport=football&limit=10',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'sportscore',
    note: 'Direct live widget feed with real-time scores, logos, live minutes & global competitions.',
  },
  {
    name: 'ESPN Soccer Live API (Hub)',
    url: 'https://www.espn.com/soccer/',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'espn-soccer',
    note: 'Primary real-time clock, added time, goals, cards, lineups, stats, TV broadcasts & tables across top leagues.',
  },
  {
    name: 'ESPN EPL (eng.1) Live Scoreboard JSON',
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'espn-soccer',
    note: 'Real-time English Premier League scoreboard, ?dates=YYYYMMDD support & TV broadcast metadata (no API key).',
  },
  {
    name: 'ESPN La Liga (esp.1) Live Scoreboard JSON',
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'espn-soccer',
    note: 'Real-time Spanish La Liga live scores, lineups & broadcaster mapping.',
  },
  {
    name: 'ESPN UEFA Champions League Live Scoreboard JSON',
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'espn-soccer',
    note: 'Real-time UEFA Champions League fixtures, live minutes, scorers & TV networks.',
  },
  {
    name: 'ESPN Serie A (ita.1) Live Scoreboard JSON',
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/ita.1/scoreboard',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'espn-soccer',
    note: 'Real-time Italian Serie A scoreboard & live match summary API.',
  },
  {
    name: 'ESPN Bundesliga (ger.1) Live Scoreboard JSON',
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/ger.1/scoreboard',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'espn-soccer',
    note: 'Real-time German Bundesliga live scores & match summary feed.',
  },
  {
    name: 'ESPN Ligue 1 (fra.1) Live Scoreboard JSON',
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/fra.1/scoreboard',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'espn-soccer',
    note: 'Real-time French Ligue 1 live scoreboard & TV broadcast data.',
  },
  {
    name: 'TheSportsDB',
    url: 'https://www.thesportsdb.com/',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'thesportsdb',
    note: 'Live fixtures, team crests, venues & historical schedules (free test key 123 or custom key).',
  },
  {
    name: 'OpenLigaDB',
    url: 'https://www.openligadb.de/',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'openligadb',
    note: 'Free community real-time API for Bundesliga, 2. Bundesliga & UEFA Champions League.',
  },
  {
    name: 'Football-Data.org',
    url: 'https://www.football-data.org/',
    group: 'Free Football APIs',
    mode: 'optional_key_api',
    sourceId: 'football-data-org',
    note: 'Official v4 match & standings API for EPL, LaLiga, Bundesliga, Serie A, Ligue 1 & UCL.',
  },
  {
    name: 'API-Football',
    url: 'https://www.api-football.com/',
    group: 'Free Football APIs',
    mode: 'optional_key_api',
    sourceId: 'api-football',
    note: '1,100+ leagues live fixtures, events, lineups & odds (activate anytime with API_FOOTBALL_KEY).',
  },
  {
    name: 'ScoreBat Video API',
    url: 'https://www.scorebat.com/video-api/',
    group: 'Free Football APIs',
    mode: 'highlights_api',
    sourceId: 'scorebat',
    note: 'Official match video highlights feed attached directly to Match Detail pages.',
  },
  {
    name: 'Highlightly',
    url: 'https://highlightly.net/',
    group: 'Free Football APIs',
    mode: 'optional_key_api',
    sourceId: 'highlightly',
    note: 'Live football events & highlight clips API (optional HIGHLIGHTLY_API_KEY).',
  },
  {
    name: 'Football Charts Free Data',
    url: 'https://www.football-charts.com/free-football-data',
    group: 'Free Football APIs',
    mode: 'reference',
    note: 'Free football charts, ratings and statistical data hub.',
  },

  // 2. Free GitHub Repositories
  {
    name: 'openfootball/football.json',
    url: 'https://github.com/openfootball/football.json',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    sourceId: 'openfootball',
    note: 'Live synced season schedules & fallback datasets for Premier League, LaLiga, Bundesliga, Serie A & Ligue 1.',
  },
  {
    name: 'iptv-org/api (Channels, Streams & Logos JSON)',
    url: 'https://iptv-org.github.io/api/channels.json',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    note: 'Official IPTV-org JSON API joining channels.json, streams.json, logos.json, categories.json & countries.json.',
  },
  {
    name: 'iptv-org/iptv (Global Sports M3U)',
    url: 'https://iptv-org.github.io/iptv/categories/sports.m3u',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    note: 'Direct IPTV-org Sports M3U playlist synced into Live TV channels.',
  },
  {
    name: 'Free-TV/IPTV (Curated HD M3U8)',
    url: 'https://github.com/Free-TV/IPTV',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    note: 'Curated free legal HD channels merged into multi-server failover pools.',
  },
  {
    name: 'romaxa55/world_ip_tv (Auto-Verified M3U)',
    url: 'https://romaxa55.github.io/world_ip_tv/output/index.m3u',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    note: 'Auto-verified global sports & TV streams synced into Live TV.',
  },
  {
    name: 'shovo127/IPTV-By-Shovo (Sports & BD M3U)',
    url: 'https://shovo127.github.io/IPTV-By-Shovo/index.m3u',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    note: 'Bangladesh, India & global sports streams merged with multi-server backup.',
  },
  {
    name: 'video-dev/hls.js (HLS Player Engine)',
    url: 'https://github.com/video-dev/hls.js',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'HTML5 HLS live video streaming engine with quality selector & auto-failover.',
  },
  {
    name: 'rezarahiminia/livescoreFootball',
    url: 'https://github.com/rezarahiminia/livescoreFootball',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    sourceId: 'livescorefootball',
    note: 'Multi-league global football live score adapter + custom mirror URL support.',
  },
  {
    name: 'footballcsv',
    url: 'https://github.com/footballcsv',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    sourceId: 'footballcsv',
    note: 'Open public CSV match datasets synced for European top divisions.',
  },
  {
    name: 'statsbomb/open-data',
    url: 'https://github.com/statsbomb/open-data',
    group: 'Free GitHub Repositories',
    mode: 'github_feed',
    sourceId: 'statsbomb-open',
    note: 'Open tactical competition metadata & event analytics catalog from StatsBomb.',
  },
  {
    name: 'mikaelkraft/football-livescore',
    url: 'https://github.com/mikaelkraft/football-livescore',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'Open-source football livescore reference implementation.',
  },
  {
    name: '3zavalam/awesome-soccer-data',
    url: 'https://github.com/3zavalam/awesome-soccer-data',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'Curated directory of open football analytics libraries and datasets.',
  },
  {
    name: 'soccerdata/soccerdata',
    url: 'https://github.com/soccerdata/soccerdata',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'Unified football data collectors for FBref, Understat, SofaScore & ClubElo.',
  },
  {
    name: 'engsoccerdata',
    url: 'https://github.com/engsoccerdata',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'Historical English & European league results dataset.',
  },
  {
    name: 'jokecamp/FootballData',
    url: 'https://github.com/jokecamp/FootballData',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'Open JSON/CSV archive of international and club football matches.',
  },
  {
    name: 'azharimm/football-formation',
    url: 'https://github.com/azharimm/football-formation',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'Tactical pitch lineup & formation reference schemas.',
  },
  {
    name: 'GitHub Topic: football-api',
    url: 'https://github.com/topics/football-api',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'Community open-source football API connectors.',
  },
  {
    name: 'public-apis/public-apis',
    url: 'https://github.com/public-apis/public-apis',
    group: 'Free GitHub Repositories',
    mode: 'reference',
    note: 'Master public API directory including Sports & Fitness feeds.',
  },

  // 3. Free Football Data & Statistics
  {
    name: 'Football-Data.co.uk',
    url: 'https://www.football-data.co.uk/',
    group: 'Free Football Data & Statistics',
    mode: 'reference',
    note: 'Historical match results, shots, corners, fouls & card datasets.',
  },
  {
    name: 'RSSSF Archive',
    url: 'https://www.rsssf.org/',
    group: 'Free Football Data & Statistics',
    mode: 'reference',
    note: 'Rec.Sport.Soccer Statistics Foundation historical tournament records.',
  },
  {
    name: 'Kaggle Football Datasets',
    url: 'https://www.kaggle.com/datasets?search=football+matches',
    group: 'Free Football Data & Statistics',
    mode: 'reference',
    note: 'Community football match, player and xG datasets.',
  },
  {
    name: 'Understat',
    url: 'https://understat.com/',
    group: 'Free Football Data & Statistics',
    mode: 'reference',
    note: 'Expected goals (xG), shot maps & top-5 league advanced metrics.',
  },
  {
    name: 'FBref',
    url: 'https://fbref.com/',
    group: 'Free Football Data & Statistics',
    mode: 'reference',
    note: 'Comprehensive player scouting, passing, pressing & match reports.',
  },
  {
    name: 'WorldFootball.net',
    url: 'https://www.worldfootball.net/',
    group: 'Free Football Data & Statistics',
    mode: 'reference',
    note: 'Global fixtures, lineups, referees and competition archives.',
  },
  {
    name: '11v11',
    url: 'https://www.11v11.com/',
    group: 'Free Football Data & Statistics',
    mode: 'reference',
    note: 'Head-to-head club & international match history.',
  },

  // 4. Free Football Live Score Websites
  {
    name: 'Sofascore',
    url: 'https://www.sofascore.com/',
    group: 'Free Football Live Score Websites',
    mode: 'reference',
    note: 'Live ratings, attack momentum & minute-by-minute match stats.',
  },
  {
    name: 'Flashscore',
    url: 'https://www.flashscore.com/',
    group: 'Free Football Live Score Websites',
    mode: 'reference',
    note: 'Ultra-fast global live scores and match alerts.',
  },
  {
    name: 'FotMob',
    url: 'https://www.fotmob.com/',
    group: 'Free Football Live Score Websites',
    mode: 'reference',
    note: 'Matchday lineups, xG timelines and player ratings.',
  },
  {
    name: '365Scores',
    url: 'https://www.365scores.com/',
    group: 'Free Football Live Score Websites',
    mode: 'reference',
    note: 'Multi-league live match center and commentary.',
  },
  {
    name: 'LiveScore',
    url: 'https://www.livescore.com/',
    group: 'Free Football Live Score Websites',
    mode: 'reference',
    note: 'Real-time global football scoreboard.',
  },
  {
    name: 'BBC Sport Football',
    url: 'https://www.bbc.com/sport/football',
    group: 'Free Football Live Score Websites',
    mode: 'reference',
    note: 'Premier League, FA Cup & European live text coverage.',
  },
  {
    name: 'Eurosport Football',
    url: 'https://www.eurosport.com/football/',
    group: 'Free Football Live Score Websites',
    mode: 'reference',
    note: 'European football live scores, news and tables.',
  },

  // 5. Free API Discovery Websites
  {
    name: 'RapidAPI Football Hub',
    url: 'https://rapidapi.com/',
    group: 'Free API Discovery Websites',
    mode: 'reference',
    note: 'Discover additional real-time football APIs (optional RAPIDAPI_KEY).',
  },
  {
    name: 'GitHub Topic: soccer-api',
    url: 'https://github.com/topics/soccer-api',
    group: 'Free API Discovery Websites',
    mode: 'reference',
    note: 'Open-source soccer API bridges and scrapers.',
  },
  {
    name: 'GitHub Topic: football-data',
    url: 'https://github.com/topics/football-data',
    group: 'Free API Discovery Websites',
    mode: 'reference',
    note: 'Open football data schemas and JSON/CSV feeds.',
  },
];

const CONFIG_PATH = path.resolve(process.cwd(), 'server/data/football-sources.json');

const DEFAULT_SOURCES: FootballSourceConfig[] = [
  {
    id: 'sportscore',
    name: 'SportScore Live Widget API',
    category: 'api',
    website: 'https://sportscore.com/api/widget/matches/?sport=football&limit=10',
    description: 'Primary live global widget feed with live minutes, team crests, popular leagues & instant failover',
    enabled: true,
    priority: 1,
    customBaseUrl: 'https://sportscore.com/api/widget/matches/?sport=football&limit=80',
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'espn-soccer',
    name: 'ESPN Soccer Live Scoreboard',
    category: 'api',
    website: 'https://www.espn.com/soccer/',
    description: 'Real-time second-accurate clocks, added/extra time, goals, fouls/cards, lineups, stats & tables across top leagues',
    enabled: true,
    priority: 1,
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'openligadb',
    name: 'OpenLigaDB',
    category: 'api',
    website: 'https://www.openligadb.de/',
    description: 'Live Bundesliga 1 & 2, DFB-Pokal & UEFA Champions League goals, results & tables',
    enabled: true,
    priority: 2,
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'thesportsdb',
    name: 'TheSportsDB',
    category: 'api',
    website: 'https://www.thesportsdb.com/',
    description: 'Real-time upcoming & completed fixtures for top European leagues (free test key 123 or custom key)',
    enabled: true,
    priority: 3,
    apiKey: process.env.THESPORTSDB_API_KEY || '123',
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'football-data-org',
    name: 'Football-Data.org v4',
    category: 'api',
    website: 'https://www.football-data.org/',
    description: 'Official EPL, LaLiga, Bundesliga, Serie A, Ligue 1 & Champions League matches (optional free API token)',
    enabled: true,
    priority: 2,
    requiresKey: false,
    apiKey: process.env.FOOTBALL_DATA_ORG_KEY || '',
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'api-football',
    name: 'API-Football v3',
    category: 'api',
    website: 'https://www.api-football.com/',
    description: 'Live multi-league fixtures & events when API_FOOTBALL_KEY is configured',
    enabled: Boolean(process.env.API_FOOTBALL_KEY),
    priority: 1,
    requiresKey: true,
    apiKey: process.env.API_FOOTBALL_KEY || '',
    status: process.env.API_FOOTBALL_KEY ? 'ready' : 'disabled',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'scorebat',
    name: 'ScoreBat Video Highlights',
    category: 'highlights',
    website: 'https://www.scorebat.com/video-api/',
    description: 'Match video highlights & goal clips automatically linked to fixtures (optional token for latest v3 feed)',
    enabled: true,
    priority: 4,
    apiKey: process.env.SCOREBAT_API_TOKEN || '',
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'highlightly',
    name: 'Highlightly Football API',
    category: 'highlights',
    website: 'https://highlightly.net/',
    description: 'Optional live football matches & highlights API (enable by adding HIGHLIGHTLY_API_KEY)',
    enabled: Boolean(process.env.HIGHLIGHTLY_API_KEY),
    priority: 4,
    requiresKey: true,
    apiKey: process.env.HIGHLIGHTLY_API_KEY || '',
    status: process.env.HIGHLIGHTLY_API_KEY ? 'ready' : 'disabled',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'openfootball',
    name: 'OpenFootball (GitHub football.json)',
    category: 'github',
    website: 'https://github.com/openfootball',
    description: 'Open public 2026-27 season schedules & scorelines for Premier League, LaLiga, Bundesliga, Serie A & Ligue 1',
    enabled: true,
    priority: 5,
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'livescorefootball',
    name: 'livescoreFootball (GitHub)',
    category: 'github',
    website: 'https://github.com/rezarahiminia/livescoreFootball',
    description: 'Extended global competitions (Conference League, Brasileirão, Liga MX, Süper Lig) or custom server URL',
    enabled: true,
    priority: 3,
    customBaseUrl: '',
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'footballcsv',
    name: 'FootballCSV (GitHub)',
    category: 'github',
    website: 'https://github.com/footballcsv',
    description: 'Open CSV football schedules & historical fixtures fallback from GitHub',
    enabled: true,
    priority: 6,
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
  {
    id: 'statsbomb-open',
    name: 'StatsBomb Open Data (GitHub)',
    category: 'github',
    website: 'https://github.com/statsbomb/open-data',
    description: 'Open competition analytics & tactical dataset catalog synced from StatsBomb GitHub',
    enabled: true,
    priority: 7,
    status: 'ready',
    lastSyncAt: null,
    latencyMs: null,
    matchesFetched: 0,
    tablesFetched: 0,
    lastError: null,
  },
];

// Top famous leagues ordered first!
const ESPN_TOP_LEAGUES: Array<{ code: string; slug: string; name: string }> = [
  { code: 'eng.1', slug: 'premier-league', name: 'Premier League' },
  { code: 'uefa.champions', slug: 'champions-league', name: 'UEFA Champions League' },
  { code: 'esp.1', slug: 'laliga', name: 'LaLiga' },
  { code: 'ger.1', slug: 'bundesliga', name: 'Bundesliga' },
  { code: 'ita.1', slug: 'serie-a', name: 'Serie A' },
  { code: 'fra.1', slug: 'ligue-1', name: 'Ligue 1' },
  { code: 'uefa.europa', slug: 'europa-league', name: 'UEFA Europa League' },
  { code: 'fifa.world', slug: 'world-cup', name: 'FIFA World Cup' },
  { code: 'uefa.nations', slug: 'nations-league', name: 'UEFA Nations League' },
  { code: 'fifa.cwc', slug: 'club-world-cup', name: 'FIFA Club World Cup' },
  { code: 'eng.fa', slug: 'fa-cup', name: 'FA Cup' },
  { code: 'esp.copa_del_rey', slug: 'copa-del-rey', name: 'Copa del Rey' },
  { code: 'eng.2', slug: 'championship', name: 'Championship' },
  { code: 'por.1', slug: 'primeira-liga', name: 'Primeira Liga' },
  { code: 'ned.1', slug: 'eredivisie', name: 'Eredivisie' },
  { code: 'usa.1', slug: 'mls', name: 'MLS' },
  { code: 'ksa.1', slug: 'saudi-pro-league', name: 'Saudi Pro League' },
];

const LIVESCORE_EXTRA_LEAGUES: Array<{ code: string; slug: string; name: string }> = [
  { code: 'uefa.europa.conf', slug: 'conference-league', name: 'UEFA Conference League' },
  { code: 'conmebol.libertadores', slug: 'copa-libertadores', name: 'Copa Libertadores' },
  { code: 'tur.1', slug: 'super-lig', name: 'Süper Lig' },
  { code: 'bra.1', slug: 'brasileirao', name: 'Brasileirão' },
  { code: 'arg.1', slug: 'liga-profesional', name: 'Liga Profesional' },
  { code: 'mex.1', slug: 'liga-mx', name: 'Liga MX' },
  { code: 'sco.1', slug: 'scottish-premiership', name: 'Scottish Premiership' },
];

const THESPORTSDB_LEAGUES: Array<{ id: string; slug: string; name: string }> = [
  { id: '4328', slug: 'premier-league', name: 'Premier League' },
  { id: '4480', slug: 'champions-league', name: 'UEFA Champions League' },
  { id: '4335', slug: 'laliga', name: 'LaLiga' },
  { id: '4331', slug: 'bundesliga', name: 'Bundesliga' },
  { id: '4332', slug: 'serie-a', name: 'Serie A' },
  { id: '4334', slug: 'ligue-1', name: 'Ligue 1' },
];

const OPENFOOTBALL_FILES: Array<{ file: string; slug: string; name: string }> = [
  { file: '2026-27/en.1.json', slug: 'premier-league', name: 'Premier League' },
  { file: '2026-27/es.1.json', slug: 'laliga', name: 'LaLiga' },
  { file: '2026-27/de.1.json', slug: 'bundesliga', name: 'Bundesliga' },
  { file: '2026-27/it.1.json', slug: 'serie-a', name: 'Serie A' },
  { file: '2026-27/fr.1.json', slug: 'ligue-1', name: 'Ligue 1' },
];

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36 GoalLive/2.0',
  Accept: 'application/json, text/plain, */*',
};

function shortCode(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}${(words[2]?.[0] || words[1][1] || '')}`.toUpperCase().slice(0, 3);
  }
  return name.slice(0, 3).toUpperCase();
}

export function parseClockAndAddedTime(raw?: string | number | null): {
  minute: number | null;
  added_time: number | null;
} {
  if (raw === null || raw === undefined) return { minute: null, added_time: null };
  const str = String(raw).trim();
  if (!str) return { minute: null, added_time: null };
  // Matches formats like "90'+6'", "45+3'", "90+4", "105'+2'"
  const plusMatch = str.match(/(\d+)\s*'?\s*\+\s*(\d+)/);
  if (plusMatch) {
    return { minute: Number(plusMatch[1]), added_time: Number(plusMatch[2]) };
  }
  const simpleMatch = str.match(/(\d+)/);
  return { minute: simpleMatch ? Number(simpleMatch[1]) : null, added_time: null };
}

export function formatClockDisplay(
  statusShort: string,
  minute: number | null,
  addedTime?: number | null
): string {
  const s = (statusShort || '').toUpperCase();
  if (s === 'HT' || s === 'FT' || s === 'AET' || s === 'PEN' || s === 'NS' || s === 'PST') return s;
  if (minute !== null) {
    const base = addedTime && addedTime > 0 ? `${minute}+${addedTime}'` : `${minute}'`;
    return s === 'ET' ? `ET ${base}` : base;
  }
  return s || 'LIVE';
}

function mapCompetitionToSlug(name: string, slugHint?: string): { slug: string; name: string } {
  const raw = `${name || ''} ${slugHint || ''}`.toLowerCase();
  if (raw.includes('premier league') && !raw.includes('scottish') && !raw.includes('russian') && !raw.includes('egypt') && !raw.includes('ukrain')) {
    return { slug: 'premier-league', name: 'Premier League' };
  }
  if (raw.includes('champions league') && (raw.includes('uefa') || !raw.includes('afc') && !raw.includes('caf') && !raw.includes('concacaf'))) {
    return { slug: 'champions-league', name: 'UEFA Champions League' };
  }
  if (raw.includes('la liga') || raw.includes('laliga') || raw.includes('primera division') && raw.includes('spain')) {
    return { slug: 'laliga', name: 'LaLiga' };
  }
  if (raw.includes('2. bundesliga') || raw.includes('2-bundesliga')) {
    return { slug: '2-bundesliga', name: '2. Bundesliga' };
  }
  if (raw.includes('bundesliga') && !raw.includes('austri')) {
    return { slug: 'bundesliga', name: 'Bundesliga' };
  }
  if (raw.includes('serie a') && !raw.includes('brazil') && !raw.includes('ecuador')) {
    return { slug: 'serie-a', name: 'Serie A' };
  }
  if (raw.includes('ligue 1') && !raw.includes('algeria') && !raw.includes('tunisia')) {
    return { slug: 'ligue-1', name: 'Ligue 1' };
  }
  if (raw.includes('europa league')) {
    return { slug: 'europa-league', name: 'UEFA Europa League' };
  }
  if (raw.includes('conference league')) {
    return { slug: 'conference-league', name: 'UEFA Conference League' };
  }
  if (raw.includes('champions trophy')) {
    return { slug: 'champions-trophy', name: 'Champions Trophy' };
  }
  if (raw.includes('club world cup')) {
    return { slug: 'club-world-cup', name: 'FIFA Club World Cup' };
  }
  if (raw.includes('world cup')) {
    return { slug: 'world-cup', name: 'FIFA World Cup' };
  }
  if (raw.includes('nations league')) {
    return { slug: 'nations-league', name: 'UEFA Nations League' };
  }
  if (raw.includes('fa cup')) {
    return { slug: 'fa-cup', name: 'FA Cup' };
  }
  if (raw.includes('copa del rey')) {
    return { slug: 'copa-del-rey', name: 'Copa del Rey' };
  }
  if (raw.includes('libertadores')) {
    return { slug: 'copa-libertadores', name: 'Copa Libertadores' };
  }
  if (raw.includes('saudi pro')) {
    return { slug: 'saudi-pro-league', name: 'Saudi Pro League' };
  }
  if (raw.includes('major league soccer') || raw === 'mls') {
    return { slug: 'mls', name: 'MLS' };
  }
  if (raw.includes('eredivisie')) {
    return { slug: 'eredivisie', name: 'Eredivisie' };
  }
  if (raw.includes('primeira liga') || raw.includes('liga portugal')) {
    return { slug: 'primeira-liga', name: 'Primeira Liga' };
  }
  if (raw.includes('championship') && raw.includes('eng')) {
    return { slug: 'championship', name: 'Championship' };
  }
  const cleanSlug =
    (slugHint || name || 'world-football')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'world-football';
  return { slug: cleanSlug, name: name || 'World Football' };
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

  const st = ev?.status || comp?.status || {};
  const stType = st?.type || {};
  const state = stType.state; // 'pre' | 'in' | 'post'
  const detail = stType.shortDetail || stType.detail || st?.displayClock || '';
  const rawClockStr = st?.displayClock || comp?.status?.displayClock || detail;
  const parsedClock = parseClockAndAddedTime(rawClockStr);

  let status = 'upcoming';
  let status_short = 'NS';
  let minute: number | null = null;
  let added_time: number | null = parsedClock.added_time;
  let clock_seconds: number | null = typeof st?.clock === 'number' && Number.isFinite(st.clock) ? Math.round(st.clock) : null;

  const isCompleted = Boolean(stType.completed) || state === 'post';

  if (isCompleted) {
    status = 'finished';
    const dUpper = String(detail).toUpperCase();
    status_short = dUpper.includes('PEN')
      ? 'PEN'
      : dUpper.includes('AET')
      ? 'AET'
      : 'FT';
    minute = null;
    added_time = null;
    clock_seconds = null;
  } else if (state === 'in') {
    status = 'live';
    const dUpper = String(detail).toUpperCase();
    const descUpper = String(stType.description || stType.name || '').toUpperCase();
    if (dUpper.includes('FT') || descUpper.includes('FULL TIME') || descUpper.includes('FINAL')) {
      status = 'finished';
      status_short = dUpper.includes('PEN') ? 'PEN' : dUpper.includes('AET') ? 'AET' : 'FT';
      minute = null;
      added_time = null;
      clock_seconds = null;
    } else if (dUpper.includes('HT') || descUpper.includes('HALFTIME')) {
      status_short = 'HT';
      minute = 45;
      added_time = null;
    } else if (dUpper.includes('PEN') || descUpper.includes('SHOOTOUT')) {
      status_short = 'P';
      minute = 120;
    } else if (dUpper.includes('ET') || descUpper.includes('EXTRA') || (st?.period && st.period >= 3) || (parsedClock.minute !== null && parsedClock.minute > 90 && !parsedClock.added_time)) {
      status_short = 'ET';
      minute = parsedClock.minute ?? (clock_seconds ? Math.floor(clock_seconds / 60) : 91);
    } else {
      minute = parsedClock.minute ?? (clock_seconds ? Math.max(1, Math.floor(clock_seconds / 60)) : 1);
      status_short = st?.period === 2 || (minute !== null && minute > 45 && !added_time) ? '2H' : '1H';
    }
  }

  const homeScore = state === 'pre' && !isCompleted ? null : home.score !== undefined ? Number(home.score) : null;
  const awayScore = state === 'pre' && !isCompleted ? null : away.score !== undefined ? Number(away.score) : null;

  const homeTeamId = String(home.team.id || '');
  const events = (comp?.details || [])
    .map((d: any) => {
      const evClock = parseClockAndAddedTime(d?.clock?.displayValue);
      const isHome = String(d?.team?.id || '') === homeTeamId;
      const playerName = d?.athletesInvolved?.[0]?.displayName || d?.athletesInvolved?.[0]?.shortName || 'Player';
      const rawType = String(d?.type?.text || '');
      const typeText = d?.scoringPlay
        ? 'Goal'
        : d?.redCard
        ? 'Red Card'
        : d?.yellowCard
        ? 'Yellow Card'
        : rawType.toLowerCase().includes('foul')
        ? 'Foul'
        : rawType || 'Event';
      return {
        minute: evClock.minute ?? 0,
        added_time: evClock.added_time,
        team: isHome ? 'home' : 'away',
        type: typeText.includes('Card') ? 'Card' : typeText,
        player: playerName,
        detail: d?.penaltyKick
          ? 'Penalty'
          : d?.ownGoal
          ? 'Own Goal'
          : d?.redCard
          ? 'Red Card'
          : d?.yellowCard
          ? 'Yellow Card'
          : rawType || typeText,
      };
    })
    .filter((x: any) => x.minute >= 0);

  const broadcastSet = new Set<string>();
  for (const b of comp?.broadcasts || []) {
    if (Array.isArray(b?.names)) {
      for (const n of b.names) {
        if (typeof n === 'string' && n.trim()) broadcastSet.add(n.trim());
      }
    } else if (typeof b?.name === 'string' && b.name.trim()) {
      broadcastSet.add(b.name.trim());
    }
  }
  for (const gb of comp?.geoBroadcasts || []) {
    const shortName = gb?.media?.shortName || gb?.media?.name;
    if (typeof shortName === 'string' && shortName.trim()) {
      broadcastSet.add(shortName.trim());
    }
  }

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
    added_time,
    clock_seconds,
    clock_display: formatClockDisplay(status_short, minute, added_time),
    clock_synced_at: new Date().toISOString(),
    home_score: Number.isFinite(homeScore) ? homeScore : null,
    away_score: Number.isFinite(awayScore) ? awayScore : null,
    venue: comp?.venue?.fullName || 'Stadium',
    referee: comp?.officials?.[0]?.fullName || 'Match Official',
    round: ev?.season?.slug || 'Regular Season',
    events,
    broadcasts: Array.from(broadcastSet),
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
  private latestHighlights: MatchHighlightVideo[] = [];

  constructor() {
    this.sources = this.loadConfigs();
  }

  private loadConfigs(): FootballSourceConfig[] {
    try {
      if (fs.existsSync(CONFIG_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as FootballSourceConfig[];
        if (Array.isArray(parsed) && parsed.length) {
          const merged = DEFAULT_SOURCES.map((def) => {
            const saved = parsed.find((p) => p.id === def.id);
            if (!saved) return { ...def };
            return {
              ...def,
              ...saved,
              name: def.name,
              category: def.category,
              website: def.website,
              priority: def.priority,
              apiKey: saved.apiKey || def.apiKey,
              customBaseUrl: saved.customBaseUrl ?? def.customBaseUrl,
            };
          });
          this.saveConfigs(merged);
          return merged;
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

  getDirectory(): FootballDirectoryEntry[] {
    return FOOTBALL_SOURCE_DIRECTORY;
  }

  getHighlights(): MatchHighlightVideo[] {
    return this.latestHighlights.slice(0, 60);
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
      src.apiKey = patch.apiKey.trim() || (id === 'thesportsdb' ? '123' : '');
      if (src.requiresKey && src.apiKey && patch.enabled === undefined) {
        src.enabled = true;
        src.status = 'ready';
      }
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
        headers: FETCH_HEADERS,
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const data = await res.json();

      const boxTeams = data?.boxscore?.teams || [];
      const homeBox = boxTeams[0]?.statistics || [];
      const awayBox = boxTeams[1]?.statistics || [];
      const statistics: { label: string; home: string | number; away: string | number }[] = [];
      for (const s of homeBox.slice(0, 10)) {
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

      const commentary = (data?.commentary || []).slice(0, 30).map((c: any) => {
        const clk = parseClockAndAddedTime(c?.time?.displayValue);
        return {
          minute: clk.minute ?? 0,
          added_time: clk.added_time,
          text: c?.text || '',
        };
      });

      const keyEvents = (data?.keyEvents || []).map((k: any) => {
        const clk = parseClockAndAddedTime(k?.clock?.displayValue);
        const rawType = String(k?.type?.text || k?.text || 'Event');
        const lower = rawType.toLowerCase();
        const type = lower.includes('goal')
          ? 'Goal'
          : lower.includes('red') || lower.includes('yellow')
          ? 'Card'
          : lower.includes('foul')
          ? 'Foul'
          : rawType;
        return {
          minute: clk.minute ?? 0,
          added_time: clk.added_time,
          team: k?.team?.id === boxTeams[0]?.team?.id ? 'home' : 'away',
          type,
          player: k?.participants?.[0]?.athlete?.displayName || 'Player',
          detail: k?.type?.text || k?.shortText || rawType,
        };
      });

      return { statistics, lineups, commentary, keyEvents };
    } catch {
      return null;
    }
  }

  private async fetchSportScore(customUrl?: string): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const endpoint =
      customUrl && customUrl.startsWith('http')
        ? customUrl
        : 'https://sportscore.com/api/widget/matches/?sport=football&limit=80';
    const res = await fetch(endpoint, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) throw new Error(`SportScore HTTP ${res.status}`);
    const payload = await res.json();
    const rawMatches = Array.isArray(payload?.matches) ? payload.matches : [];
    const nowIso = new Date().toISOString();
    const matches: NormalizedMatch[] = [];

    for (let i = 0; i < rawMatches.length; i++) {
      const m = rawMatches[i];
      if (!m?.home || !m?.away) continue;
      const mappedComp = mapCompetitionToSlug(m.competition || '', m.competition_slug || '');
      const rawStatus = String(m.status || '').toLowerCase();
      const rawText = String(m.status_text || '').toLowerCase();
      const parsedMin = parseClockAndAddedTime(m.live_minute ?? m.status_text);

      let status = 'upcoming';
      let status_short = 'NS';
      let minute: number | null = null;
      let added_time: number | null = parsedMin.added_time;

      if (
        rawStatus === 'finished' ||
        rawStatus === 'ended' ||
        rawText.includes('finished') ||
        rawText === 'ft' ||
        rawText.includes('full time') ||
        rawText.includes('ended')
      ) {
        status = 'finished';
        status_short = rawText.includes('pen') ? 'PEN' : rawText.includes('aet') ? 'AET' : 'FT';
        minute = null;
        added_time = null;
      } else if (rawText.includes('postponed') || rawText.includes('cancel')) {
        status = 'postponed';
        status_short = 'PST';
        minute = null;
        added_time = null;
      } else if (
        rawStatus === 'live' ||
        rawStatus === 'inprogress' ||
        rawStatus === 'in_progress' ||
        rawText.includes('half') ||
        rawText.includes('extra') ||
        (m.live_minute !== null && m.live_minute !== undefined)
      ) {
        status = 'live';
        if (rawText.includes('halftime') || rawText === 'ht' || rawText.includes('half time')) {
          status_short = 'HT';
          minute = 45;
          added_time = null;
        } else if (rawText.includes('extra')) {
          status_short = 'ET';
          minute = parsedMin.minute ?? 95;
        } else if (rawText.includes('pen')) {
          status_short = 'P';
          minute = 120;
        } else {
          minute = parsedMin.minute ?? 1;
          status_short = rawText.includes('2nd') || (minute > 45 && !added_time) ? '2H' : '1H';
        }
      }

      const hs = m.home_score !== null && m.home_score !== undefined && m.home_score !== '' ? Number(m.home_score) : null;
      const as = m.away_score !== null && m.away_score !== undefined && m.away_score !== '' ? Number(m.away_score) : null;

      const urlId = typeof m.url === 'string' ? m.url.split('/').filter(Boolean).pop() : `${i}`;
      matches.push({
        id: `ss-${urlId || i}-${shortCode(m.home)}-${shortCode(m.away)}`.toLowerCase(),
        source_id: 'sportscore',
        league_slug: mappedComp.slug,
        league_name: mappedComp.name,
        home_name: String(m.home),
        home_short: shortCode(String(m.home)),
        home_color: '#DFFF00',
        home_logo: typeof m.home_logo === 'string' ? m.home_logo : '',
        away_name: String(m.away),
        away_short: shortCode(String(m.away)),
        away_color: '#38BDF8',
        away_logo: typeof m.away_logo === 'string' ? m.away_logo : '',
        kickoff: m.time || nowIso,
        status,
        status_short,
        minute,
        added_time,
        clock_seconds: minute !== null ? minute * 60 : null,
        clock_display: formatClockDisplay(status_short, minute, added_time),
        clock_synced_at: nowIso,
        home_score: Number.isFinite(hs) && status !== 'upcoming' ? hs : null,
        away_score: Number.isFinite(as) && status !== 'upcoming' ? as : null,
        venue: m.country ? `${m.country} Stadium` : 'Stadium',
        referee: 'Match Official',
        round: m.competition || mappedComp.name,
      });
    }

    return { matches, standings: {} };
  }

  private dateFetchCache = new Map<string, { fetchedAt: number; matches: NormalizedMatch[] }>();

  /** On-demand real-time ESPN scoreboard fetch for a specific YYYY-MM-DD date */
  async fetchEspnForDate(isoDate: string): Promise<NormalizedMatch[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return [];
    const cached = this.dateFetchCache.get(isoDate);
    if (cached && Date.now() - cached.fetchedAt < 120_000) {
      return cached.matches;
    }
    const ymd = isoDate.replace(/-/g, '');
    const matches: NormalizedMatch[] = [];
    const seen = new Set<string>();
    const targetLeagues = ESPN_TOP_LEAGUES.slice(0, 10);

    await Promise.allSettled(
      targetLeagues.map(async (lg) => {
        try {
          const res = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard?dates=${ymd}`,
            { headers: FETCH_HEADERS, signal: AbortSignal.timeout(7000) }
          );
          if (!res.ok) return;
          const sb = await res.json();
          for (const ev of sb?.events || []) {
            const key = `${lg.code}:${ev?.id || ''}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const mapped = mapEspnEvent(ev, lg.slug, lg.name, lg.code, 'espn-soccer');
            if (mapped) matches.push(mapped);
          }
        } catch {
          // Non-fatal
        }
      })
    );

    this.dateFetchCache.set(isoDate, { fetchedAt: Date.now(), matches });
    return matches;
  }

  private async fetchEspnBatch(
    leagues: Array<{ code: string; slug: string; name: string }>,
    sourceId: FootballSourceId,
    includeStandings: boolean
  ): Promise<{ matches: NormalizedMatch[]; standings: Record<string, NormalizedStandingRow[]> }> {
    const matches: NormalizedMatch[] = [];
    const standings: Record<string, NormalizedStandingRow[]> = {};

    const nowMs = Date.now();
    const fmtYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
    // ESPN Soccer Scoreboard rejects YYYYMMDD-YYYYMMDD ranges with HTTP 400; use default scoreboard + single YYYYMMDD dates!
    const topSixCodes = new Set(['eng.1', 'esp.1', 'uefa.champions', 'ita.1', 'ger.1', 'fra.1']);
    const singleDates = [
      fmtYmd(nowMs - 86_400_000), // Yesterday
      fmtYmd(nowMs), // Today
      fmtYmd(nowMs + 86_400_000), // Tomorrow
      fmtYmd(nowMs + 2 * 86_400_000),
      fmtYmd(nowMs + 3 * 86_400_000),
    ];
    const seenEventIds = new Set<string>();

    await Promise.allSettled(
      leagues.map(async (lg) => {
        // Query default live/next matchday scoreboard + single-date queries for flagship leagues
        const queryUrls = [
          `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard`,
          ...(topSixCodes.has(lg.code)
            ? singleDates.map(
                (d) => `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard?dates=${d}`
              )
            : [`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard?dates=${fmtYmd(nowMs)}`]),
        ];

        await Promise.allSettled(
          queryUrls.map(async (url) => {
            try {
              const sbRes = await fetch(url, {
                headers: FETCH_HEADERS,
                signal: AbortSignal.timeout(7500),
              });
              if (sbRes.ok) {
                const sb = await sbRes.json();
                for (const ev of sb?.events || []) {
                  const dedupeKey = `${lg.code}:${ev?.id || ''}`;
                  if (seenEventIds.has(dedupeKey)) continue;
                  seenEventIds.add(dedupeKey);
                  const mapped = mapEspnEvent(ev, lg.slug, lg.name, lg.code, sourceId);
                  if (mapped) matches.push(mapped);
                }
              }
            } catch {
              // Continue with remaining leagues/dates
            }
          })
        );

        if (includeStandings) {
          try {
            const stRes = await fetch(
              `https://site.api.espn.com/apis/v2/sports/soccer/${lg.code}/standings`,
              { headers: FETCH_HEADERS, signal: AbortSignal.timeout(6500) }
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
    const nowIso = new Date().toISOString();

    await Promise.allSettled(
      shortcuts.map(async (sc) => {
        const res = await fetch(`https://api.openligadb.de/getmatchdata/${sc.code}`, {
          headers: FETCH_HEADERS,
          signal: AbortSignal.timeout(6500),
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
          const kickoffStr = m.matchDateTimeUTC || m.matchDateTime || nowIso;
          const kickoffMs = Date.parse(kickoffStr);
          const nowMs = Date.now();
          const elapsedMin = Number.isFinite(kickoffMs) ? Math.floor((nowMs - kickoffMs) / 60_000) : -1;
          const started = elapsedMin >= 0 && elapsedMin < 130;

          let status = 'upcoming';
          let status_short = 'NS';
          let minute: number | null = null;
          let added_time: number | null = null;
          if (finished || (elapsedMin >= 130 && finalRes)) {
            status = 'finished';
            status_short = 'FT';
            minute = null;
            added_time = null;
          } else if (started) {
            status = 'live';
            if (elapsedMin >= 47 && elapsedMin <= 60) {
              status_short = 'HT';
              minute = 45;
            } else if (elapsedMin > 60) {
              const adj = elapsedMin - 15;
              if (adj > 90) {
                minute = 90;
                added_time = Math.min(12, adj - 90);
              } else {
                minute = adj;
              }
              status_short = '2H';
            } else {
              if (elapsedMin > 45) {
                minute = 45;
                added_time = elapsedMin - 45;
              } else {
                minute = Math.max(1, elapsedMin);
              }
              status_short = '1H';
            }
          }

          const goals = (m.goals || []).map((g: any) => ({
            minute: Number(g.matchMinute || 0),
            added_time: g.isOvertime ? 1 : null,
            team: g.scoreTeam1 && !g.isOwnGoal ? 'home' : 'away',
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
            added_time,
            clock_seconds: minute !== null ? minute * 60 : null,
            clock_display: formatClockDisplay(status_short, minute, added_time),
            clock_synced_at: nowIso,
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
        headers: FETCH_HEADERS,
        signal: AbortSignal.timeout(6500),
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
    const nowIso = new Date().toISOString();

    await Promise.allSettled(
      THESPORTSDB_LEAGUES.map(async (lg) => {
        for (const ep of ['eventsnextleague.php', 'eventspastleague.php']) {
          try {
            const res = await fetch(
              `https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(key)}/${ep}?id=${lg.id}`,
              { headers: FETCH_HEADERS, signal: AbortSignal.timeout(6500) }
            );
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
                clock_display: finished ? 'FT' : 'NS',
                clock_synced_at: nowIso,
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

    return { matches, standings: {} };
  }

  private async fetchFootballDataOrg(apiKey?: string): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const token = (apiKey || process.env.FOOTBALL_DATA_ORG_KEY || '').trim();
    const headers: Record<string, string> = { ...FETCH_HEADERS };
    if (token) headers['X-Auth-Token'] = token;

    const res = await fetch('https://api.football-data.org/v4/matches', {
      headers,
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) throw new Error(`Football-Data.org HTTP ${res.status}`);
    const data = await res.json();
    const nowIso = new Date().toISOString();
    const matches: NormalizedMatch[] = [];

    for (const m of data?.matches || []) {
      if (!m?.homeTeam?.name || !m?.awayTeam?.name) continue;
      const mappedComp = mapCompetitionToSlug(m.competition?.name || '', m.competition?.code || '');
      const st = String(m.status || 'SCHEDULED').toUpperCase();
      let status = 'upcoming';
      let status_short = 'NS';
      let minute: number | null = null;
      if (st === 'IN_PLAY' || st === 'LIVE') {
        status = 'live';
        const minVal = typeof m.minute === 'number' ? m.minute : 45;
        minute = minVal;
        status_short = minVal > 45 ? '2H' : '1H';
      } else if (st === 'PAUSED') {
        status = 'live';
        status_short = 'HT';
        minute = 45;
      } else if (st === 'FINISHED') {
        status = 'finished';
        status_short = 'FT';
      }
      const hs = m.score?.fullTime?.home ?? null;
      const as = m.score?.fullTime?.away ?? null;
      matches.push({
        id: `fdorg-${m.id}`,
        source_id: 'football-data-org',
        league_slug: mappedComp.slug,
        league_name: mappedComp.name,
        home_name: m.homeTeam.shortName || m.homeTeam.name,
        home_short: m.homeTeam.tla || shortCode(m.homeTeam.name),
        home_color: '#DFFF00',
        home_logo: m.homeTeam.crest || '',
        away_name: m.awayTeam.shortName || m.awayTeam.name,
        away_short: m.awayTeam.tla || shortCode(m.awayTeam.name),
        away_color: '#38BDF8',
        away_logo: m.awayTeam.crest || '',
        kickoff: m.utcDate || nowIso,
        status,
        status_short,
        minute,
        clock_display: formatClockDisplay(status_short, minute, null),
        clock_synced_at: nowIso,
        home_score: typeof hs === 'number' ? hs : null,
        away_score: typeof as === 'number' ? as : null,
        venue: m.venue || 'Stadium',
        referee: m.referees?.[0]?.name || 'Match Official',
        round: m.matchday ? `Matchday ${m.matchday}` : 'League Match',
      });
    }

    return { matches, standings: {} };
  }

  private async fetchApiFootball(apiKey?: string): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const key = (apiKey || process.env.API_FOOTBALL_KEY || '').trim();
    if (!key) return { matches: [], standings: {} };
    const today = new Date().toISOString().slice(0, 10);
    const res = await fetch(`https://v3.football.api-sports.io/fixtures?date=${today}`, {
      headers: { 'x-apisports-key': key, ...FETCH_HEADERS },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) throw new Error(`API-Football HTTP ${res.status}`);
    const data = await res.json();
    const nowIso = new Date().toISOString();
    const matches: NormalizedMatch[] = [];

    for (const item of data?.response || []) {
      const fx = item?.fixture;
      const lg = item?.league;
      const tm = item?.teams;
      if (!fx || !tm?.home?.name || !tm?.away?.name) continue;
      const mappedComp = mapCompetitionToSlug(lg?.name || '', lg?.country || '');
      const stShort = String(fx.status?.short || 'NS').toUpperCase();
      const isLive = ['1H', '2H', 'HT', 'ET', 'BT', 'P', 'LIVE'].includes(stShort);
      const isFin = ['FT', 'AET', 'PEN'].includes(stShort);
      const minute = typeof fx.status?.elapsed === 'number' ? fx.status.elapsed : null;
      const added_time = typeof fx.status?.extra === 'number' ? fx.status.extra : null;
      matches.push({
        id: `apifb-${fx.id}`,
        source_id: 'api-football',
        league_slug: mappedComp.slug,
        league_name: mappedComp.name,
        home_name: tm.home.name,
        home_short: shortCode(tm.home.name),
        home_color: '#DFFF00',
        home_logo: tm.home.logo || '',
        away_name: tm.away.name,
        away_short: shortCode(tm.away.name),
        away_color: '#38BDF8',
        away_logo: tm.away.logo || '',
        kickoff: fx.date || nowIso,
        status: isLive ? 'live' : isFin ? 'finished' : 'upcoming',
        status_short: stShort,
        minute,
        added_time,
        clock_seconds: minute !== null ? minute * 60 : null,
        clock_display: formatClockDisplay(stShort, minute, added_time),
        clock_synced_at: nowIso,
        home_score: typeof item?.goals?.home === 'number' ? item.goals.home : null,
        away_score: typeof item?.goals?.away === 'number' ? item.goals.away : null,
        venue: fx.venue?.name || 'Stadium',
        referee: fx.referee || 'Match Official',
        round: lg?.round || 'Matchday',
      });
    }
    return { matches, standings: {} };
  }

  private async fetchScoreBat(apiKey?: string): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const token = (apiKey || process.env.SCOREBAT_API_TOKEN || '').trim();
    const url = token
      ? `https://www.scorebat.com/video-api/v3/feed/?token=${encodeURIComponent(token)}`
      : 'https://www.scorebat.com/video-api/v3/';
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) throw new Error(`ScoreBat HTTP ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data?.response) ? data.response : [];
    const highlights: MatchHighlightVideo[] = list.slice(0, 60).map((item: any) => ({
      title: String(item.title || 'Match Highlights'),
      competition: String(item.competition || 'Football'),
      matchviewUrl: String(item.matchviewUrl || ''),
      thumbnail: String(item.thumbnail || ''),
      embedHtml: typeof item.videos?.[0]?.embed === 'string' ? item.videos[0].embed : undefined,
      date: String(item.date || new Date().toISOString()),
    }));
    if (highlights.length) {
      this.latestHighlights = highlights;
    }
    // Return empty match list (ScoreBat enriches matches with highlights)
    return { matches: [], standings: {} };
  }

  private async fetchHighlightly(apiKey?: string): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const key = (apiKey || process.env.HIGHLIGHTLY_API_KEY || '').trim();
    if (!key) return { matches: [], standings: {} };
    const today = new Date().toISOString().slice(0, 10);
    const res = await fetch(`https://football.highlightly.net/matches?date=${today}`, {
      headers: { 'x-api-key': key, ...FETCH_HEADERS },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) throw new Error(`Highlightly HTTP ${res.status}`);
    const data = await res.json();
    const items = Array.isArray(data?.data) ? data.data : [];
    const nowIso = new Date().toISOString();
    const matches: NormalizedMatch[] = [];
    for (const m of items) {
      if (!m?.homeTeam?.name || !m?.awayTeam?.name) continue;
      const mappedComp = mapCompetitionToSlug(m.league?.name || '', '');
      matches.push({
        id: `hl-${m.id}`,
        source_id: 'highlightly',
        league_slug: mappedComp.slug,
        league_name: mappedComp.name,
        home_name: m.homeTeam.name,
        home_short: shortCode(m.homeTeam.name),
        home_color: '#DFFF00',
        home_logo: m.homeTeam.logo || '',
        away_name: m.awayTeam.name,
        away_short: shortCode(m.awayTeam.name),
        away_color: '#38BDF8',
        away_logo: m.awayTeam.logo || '',
        kickoff: m.date || nowIso,
        status: String(m.state?.description || '').toLowerCase().includes('finished') ? 'finished' : 'upcoming',
        status_short: String(m.state?.description || '').toLowerCase().includes('finished') ? 'FT' : 'NS',
        minute: typeof m.state?.clock === 'number' ? m.state.clock : null,
        clock_display: typeof m.state?.clock === 'number' ? `${m.state.clock}'` : 'NS',
        clock_synced_at: nowIso,
        home_score: typeof m.state?.score?.current === 'string' ? Number(m.state.score.current.split('-')[0]) : null,
        away_score: typeof m.state?.score?.current === 'string' ? Number(m.state.score.current.split('-')[1]) : null,
        venue: 'Stadium',
        referee: 'Match Official',
        round: m.round || 'Matchday',
      });
    }
    return { matches, standings: {} };
  }

  private async fetchOpenFootball(): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const matches: NormalizedMatch[] = [];
    const now = Date.now();
    const windowMs = 21 * 24 * 60 * 60 * 1000;
    const nowIso = new Date().toISOString();

    await Promise.allSettled(
      OPENFOOTBALL_FILES.map(async (item) => {
        const res = await fetch(`https://raw.githubusercontent.com/openfootball/football.json/master/${item.file}`, {
          headers: FETCH_HEADERS,
          signal: AbortSignal.timeout(7500),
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
            clock_display: ft ? 'FT' : 'NS',
            clock_synced_at: nowIso,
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
        ESPN_TOP_LEAGUES.slice(0, 6).map(async (lg) => {
          const res = await fetch(`${customBaseUrl}/get/soccer/${lg.code}/scoreboard`, {
            headers: FETCH_HEADERS,
            signal: AbortSignal.timeout(6500),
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

  private async fetchFootballCsv(): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    // OpenFootball / FootballCSV GitHub dataset sync (UEFA Champions League & top leagues CSV/JSON backup)
    const matches: NormalizedMatch[] = [];
    const nowIso = new Date().toISOString();
    const res = await fetch('https://raw.githubusercontent.com/openfootball/champions-league/master/2025-26/cl.txt', {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(6500),
    }).catch(() => null);
    if (res && res.ok) {
      // Parsed as backup reference; keep fast and clean
      const text = await res.text();
      const lines = text.split('\n').filter((l) => l.includes(' v ')).slice(-20);
      for (let i = 0; i < lines.length; i++) {
        const parts = lines[i].trim().split(/\s+v\s+/);
        if (parts.length !== 2) continue;
        const home = parts[0].replace(/^\d+[:.]\d+\s+/, '').trim();
        const away = parts[1].replace(/\s+\d+-\d+.*$/, '').trim();
        if (!home || !away || home.length > 40 || away.length > 40) continue;
        matches.push({
          id: `fcsv-cl-${i}-${shortCode(home)}-${shortCode(away)}`,
          source_id: 'footballcsv',
          league_slug: 'champions-league',
          league_name: 'UEFA Champions League',
          home_name: home,
          home_short: shortCode(home),
          home_color: '#DFFF00',
          home_logo: '',
          away_name: away,
          away_short: shortCode(away),
          away_color: '#38BDF8',
          away_logo: '',
          kickoff: nowIso,
          status: 'finished',
          status_short: 'FT',
          minute: null,
          clock_display: 'FT',
          clock_synced_at: nowIso,
          home_score: null,
          away_score: null,
          venue: 'European Arena',
          referee: 'UEFA Official',
          round: 'UEFA Champions League',
        });
      }
    }
    return { matches, standings: {} };
  }

  private async fetchStatsBombOpen(): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const res = await fetch('https://raw.githubusercontent.com/statsbomb/open-data/master/data/competitions.json', {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) throw new Error(`StatsBomb HTTP ${res.status}`);
    const comps = await res.json();
    // StatsBomb provides open competition & analytics catalog metadata
    const count = Array.isArray(comps) ? comps.length : 0;
    const src = this.sources.find((s) => s.id === 'statsbomb-open');
    if (src) src.tablesFetched = count;
    return { matches: [], standings: {} };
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
    const startedAt = Date.now();
    try {
      let result: { matches: NormalizedMatch[]; standings: Record<string, NormalizedStandingRow[]> };
      if (id === 'sportscore') {
        result = await this.fetchSportScore(src.customBaseUrl);
      } else if (id === 'espn-soccer') {
        result = await this.fetchEspnBatch(ESPN_TOP_LEAGUES, 'espn-soccer', true);
      } else if (id === 'openligadb') {
        result = await this.fetchOpenLigaDb();
      } else if (id === 'thesportsdb') {
        result = await this.fetchTheSportsDb(src.apiKey || '123');
      } else if (id === 'football-data-org') {
        result = await this.fetchFootballDataOrg(src.apiKey);
      } else if (id === 'api-football') {
        result = await this.fetchApiFootball(src.apiKey);
      } else if (id === 'scorebat') {
        result = await this.fetchScoreBat(src.apiKey);
      } else if (id === 'highlightly') {
        result = await this.fetchHighlightly(src.apiKey);
      } else if (id === 'openfootball') {
        result = await this.fetchOpenFootball();
      } else if (id === 'livescorefootball') {
        result = await this.fetchLivescoreFootball(src.customBaseUrl);
      } else if (id === 'footballcsv') {
        result = await this.fetchFootballCsv();
      } else {
        result = await this.fetchStatsBombOpen();
      }

      src.status = 'ready';
      src.lastSyncAt = new Date().toISOString();
      src.latencyMs = Date.now() - startedAt;
      src.matchesFetched = id === 'scorebat' ? this.latestHighlights.length : result.matches.length;
      if (id !== 'statsbomb-open') {
        src.tablesFetched = Object.keys(result.standings).length;
      }
      this.saveConfigs(this.sources);
      return { source: { ...src }, ...result };
    } catch (err) {
      src.status = 'error';
      src.lastSyncAt = new Date().toISOString();
      src.latencyMs = Date.now() - startedAt;
      src.lastError = err instanceof Error ? err.message : 'Sync error';
      this.saveConfigs(this.sources);
      return { source: { ...src }, matches: [], standings: {} };
    }
  }

  /** Fast live-only refresh polling low-latency live score APIs without re-downloading heavy static GitHub/standings */
  async syncFastLiveSources(): Promise<{
    bySource: Map<FootballSourceId, NormalizedMatch[]>;
  }> {
    const bySource = new Map<FootballSourceId, NormalizedMatch[]>();
    const espnSrc = this.sources.find((s) => s.id === 'espn-soccer');
    const ssSrc = this.sources.find((s) => s.id === 'sportscore');
    const olSrc = this.sources.find((s) => s.id === 'openligadb');
    const apiFbSrc = this.sources.find((s) => s.id === 'api-football');

    const tasks: Promise<void>[] = [];

    if (ssSrc?.enabled) {
      tasks.push(
        this.fetchSportScore(ssSrc.customBaseUrl)
          .then((r) => {
            bySource.set('sportscore', r.matches);
            ssSrc.lastSyncAt = new Date().toISOString();
            ssSrc.status = 'ready';
            ssSrc.matchesFetched = r.matches.length;
          })
          .catch(() => {})
      );
    }

    if (espnSrc?.enabled) {
      // Fast live poll of top 10 famous leagues without standings
      tasks.push(
        this.fetchEspnBatch(ESPN_TOP_LEAGUES.slice(0, 10), 'espn-soccer', false)
          .then((r) => {
            if (r.matches.length) {
              bySource.set('espn-soccer', r.matches);
              espnSrc.lastSyncAt = new Date().toISOString();
              espnSrc.status = 'ready';
            }
          })
          .catch(() => {})
      );
    }

    if (olSrc?.enabled) {
      tasks.push(
        this.fetchOpenLigaDb()
          .then((r) => {
            if (r.matches.length) bySource.set('openligadb', r.matches);
          })
          .catch(() => {})
      );
    }

    if (apiFbSrc?.enabled && apiFbSrc.apiKey) {
      tasks.push(
        this.fetchApiFootball(apiFbSrc.apiKey)
          .then((r) => {
            if (r.matches.length) bySource.set('api-football', r.matches);
          })
          .catch(() => {})
      );
    }

    await Promise.allSettled(tasks);
    return { bySource };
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
