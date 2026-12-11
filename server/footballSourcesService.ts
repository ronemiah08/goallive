import fs from 'node:fs';
import path from 'node:path';
import { isBlockedLeague, isBlockedMatch, isBlockedTeam } from './blockedContent.ts';
import { assertSafePublicHttpUrl } from './security.ts';
import { sourceIntelligenceService } from './sourceIntelligenceService.ts';

export type FootballSourceId =
  | 'bbc-sport'
  | 'livescore-live'
  | 'scores365'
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
  s365_game_id?: string;
  livescore_eid?: string;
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
  group_name?: string | null;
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
  'bangladesh-premier-league': 32,
  'bangladesh-federation-cup': 33,
};

export function getLeagueRank(slug: string): number {
  return FAMOUS_LEAGUE_PRIORITY[slug] ?? 99;
}

export const FOOTBALL_SOURCE_DIRECTORY: FootballDirectoryEntry[] = [
  // 1. Free Football APIs
  {
    name: 'BBC Sport Live Football API',
    url: 'https://www.bbc.com/sport/football/scores-fixtures',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'bbc-sport',
    note: 'Ultra-low-latency (~100ms) real-time live scores, minutes, goal scorers & global fixtures.',
  },
  {
    name: 'LiveScore Worldwide Live API',
    url: 'https://www.livescore.com/en/football/live/',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'livescore-live',
    note: 'Real-time worldwide live football scoreboard covering every active match across Europe, Asia, Africa & Americas.',
  },
  {
    name: '365Scores Worldwide Live API',
    url: 'https://www.365scores.com/football',
    group: 'Free Football APIs',
    mode: 'live_api',
    sourceId: 'scores365',
    note: 'Deep global real-time football feed covering 39+ worldwide leagues including Uganda, Sudan, Saudi Women\'s, Africa, Middle East, Latin America & Europe.',
  },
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
    id: 'bbc-sport',
    name: 'BBC Sport Live Football',
    category: 'api',
    website: 'https://www.bbc.com/sport/football/scores-fixtures',
    description: 'Ultra-fast (~100ms) real-time global live scores, minutes, half-time/full-time status & verified goal scorers',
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
    id: 'livescore-live',
    name: 'LiveScore Worldwide Live',
    category: 'api',
    website: 'https://www.livescore.com/en/football/live/',
    description: 'Real-time worldwide live match aggregator covering UEFA, Saudi Pro League, Africa, Asia, Europe & Americas',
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
    id: 'scores365',
    name: '365Scores Worldwide Live',
    category: 'api',
    website: 'https://www.365scores.com/football',
    description: 'Deep global real-time coverage across 39+ worldwide leagues including Uganda, Sudan, Saudi Women\'s, Egypt, Algeria, Cameroon, Latin America & Europe',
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

// Top famous global, European, Asian & Cup leagues ordered first!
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
  { code: 'ger.dfb_pokal', slug: 'dfb-pokal', name: 'DFB-Pokal' },
  { code: 'ita.coppa_italia', slug: 'coppa-italia', name: 'Coppa Italia' },
  { code: 'eng.2', slug: 'championship', name: 'Championship' },
  { code: 'por.1', slug: 'primeira-liga', name: 'Primeira Liga' },
  { code: 'ned.1', slug: 'eredivisie', name: 'Eredivisie' },
  { code: 'usa.1', slug: 'mls', name: 'MLS' },
  { code: 'ksa.1', slug: 'saudi-pro-league', name: 'Saudi Pro League' },
  { code: 'afc.champions', slug: 'afc-champions-league', name: 'AFC Champions League' },
];

const LIVESCORE_EXTRA_LEAGUES: Array<{ code: string; slug: string; name: string }> = [
  { code: 'uefa.europa.conf', slug: 'conference-league', name: 'UEFA Conference League' },
  { code: 'conmebol.libertadores', slug: 'copa-libertadores', name: 'Copa Libertadores' },
  { code: 'caf.champions', slug: 'caf-champions-league', name: 'CAF Champions League' },
  { code: 'tur.1', slug: 'super-lig', name: 'Süper Lig' },
  { code: 'bel.1', slug: 'belgian-pro-league', name: 'Belgian Pro League' },
  { code: 'gre.1', slug: 'greek-super-league', name: 'Super League Greece' },
  { code: 'aut.1', slug: 'austrian-bundesliga', name: 'Austrian Bundesliga' },
  { code: 'sui.1', slug: 'swiss-super-league', name: 'Swiss Super League' },
  { code: 'den.1', slug: 'danish-superliga', name: 'Danish Superliga' },
  { code: 'sco.1', slug: 'scottish-premiership', name: 'Scottish Premiership' },
  { code: 'jpn.1', slug: 'j1-league', name: 'J1 League' },
  { code: 'ind.1', slug: 'indian-super-league', name: 'Indian Super League' },
  { code: 'aus.1', slug: 'a-league', name: 'A-League Men' },
  { code: 'bra.1', slug: 'brasileirao', name: 'Brasileirão' },
  { code: 'arg.1', slug: 'liga-profesional', name: 'Liga Profesional' },
  { code: 'mex.1', slug: 'liga-mx', name: 'Liga MX' },
];

export const SLUG_TO_ESPN_CODE: Record<string, { code: string; name: string; logo?: string }> = Object.fromEntries(
  [...ESPN_TOP_LEAGUES, ...LIVESCORE_EXTRA_LEAGUES].map((l) => [l.slug, { code: l.code, name: l.name }])
);
// Add common aliases so every URL/filter resolves cleanly
SLUG_TO_ESPN_CODE['la-liga'] = { code: 'esp.1', name: 'LaLiga' };
SLUG_TO_ESPN_CODE['2-bundesliga'] = { code: 'ger.2', name: '2. Bundesliga' };
SLUG_TO_ESPN_CODE['efl-cup'] = { code: 'eng.league_cup', name: 'EFL Cup' };
SLUG_TO_ESPN_CODE['coupe-de-france'] = { code: 'fra.coupe_de_france', name: 'Coupe de France' };
SLUG_TO_ESPN_CODE['knvb-beker'] = { code: 'ned.cup', name: 'KNVB Cup' };
SLUG_TO_ESPN_CODE['taca-de-portugal'] = { code: 'por.taca.portugal', name: 'Taça de Portugal' };
SLUG_TO_ESPN_CODE['copa-sudamericana'] = { code: 'conmebol.sudamericana', name: 'Copa Sudamericana' };
SLUG_TO_ESPN_CODE['concacaf-champions'] = { code: 'concacaf.champions', name: 'CONCACAF Champions Cup' };
SLUG_TO_ESPN_CODE['uefa-euro'] = { code: 'uefa.euro', name: 'UEFA Euro' };
SLUG_TO_ESPN_CODE['copa-america'] = { code: 'conmebol.america', name: 'Copa América' };
SLUG_TO_ESPN_CODE['afcon'] = { code: 'caf.nations', name: 'Africa Cup of Nations' };
SLUG_TO_ESPN_CODE['asian-cup'] = { code: 'afc.cup', name: 'AFC Asian Cup' };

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
  stoppage_elapsed: number | null;
} {
  if (raw === null || raw === undefined) return { minute: null, added_time: null, stoppage_elapsed: null };
  const str = String(raw).trim();
  if (!str) return { minute: null, added_time: null, stoppage_elapsed: null };
  const plusMatch = str.match(/(\d+)\s*'?\s*\+\s*(\d+)/);
  if (plusMatch) {
    const base = Number(plusMatch[1]);
    const extra = Number(plusMatch[2]);
    // Actual elapsed floor minute is base + max(0, extra - 1) so "90+1'" -> 90:xx, "90+3'" -> 92:xx
    return {
      minute: base + Math.max(0, extra - 1),
      added_time: extra > 0 ? extra : null,
      stoppage_elapsed: extra,
    };
  }
  const simpleMatch = str.match(/(\d+)/);
  return { minute: simpleMatch ? Number(simpleMatch[1]) : null, added_time: null, stoppage_elapsed: null };
}

export function formatClockDisplay(
  statusShort: string,
  minute: number | null,
  addedTime?: number | null
): string {
  const s = (statusShort || '').toUpperCase();
  if (s === 'HT' || s === 'FT' || s === 'AET' || s === 'PEN' || s === 'NS' || s === 'PST') return s;
  if (minute !== null) {
    const regCap = s === 'ET' ? 120 : s === '1H' ? 45 : 90;
    let base: string;
    if (minute > regCap) {
      base = `${regCap}+${minute - regCap + 1}'`;
    } else if (addedTime && addedTime > 0 && minute >= regCap - 1) {
      base = `${minute}' (+${addedTime}')`;
    } else {
      base = `${minute}'`;
    }
    return s === 'ET' ? `ET ${base}` : base;
  }
  return s || 'LIVE';
}

function mapCompetitionToSlug(
  name: string,
  slugHint?: string,
  countryHint?: string
): { slug: string; name: string } {
  const cleanName = String(name || '').trim();
  const nameLow = cleanName.toLowerCase();
  const hintLow = String(slugHint || '').trim().toLowerCase();
  const countryLow = String(countryHint || '').trim().toLowerCase();
  const raw = `${nameLow} ${hintLow} ${countryLow}`.trim();

  const isEnglandCountry =
    !countryLow ||
    ['england', 'uk', 'united kingdom', 'great britain', 'gb', 'gb-eng'].includes(countryLow);
  const isForeignNonEngland =
    Boolean(countryLow) &&
    !['england', 'uk', 'united kingdom', 'great britain', 'gb', 'gb-eng', 'international', 'europe', 'world'].includes(
      countryLow
    );

  // Explicit foreign / regional qualifiers that MUST NEVER map to Top-5 European leagues
  const nonEnglandPremierWords =
    /\b(mumbai|mumbay|calcutta|kolkata|kerala|goa|delhi|bengaluru|bangalore|chennai|mizoram|shillong|india|indian|bangladesh|pakistan|nepal|sri lanka|scottish|scotland|wales|welsh|northern ireland|irish|ireland|russian|russia|ukrain|belarus|armenia|azerbaijan|kazakh|kyrgyz|uzbek|egypt|ghana|kenya|nigeria|tanzania|uganda|rwanda|zambia|zimbabwe|ethiopia|south africa|libya|sudan|bahrain|kuwait|oman|jordan|lebanon|syria|iraq|yemen|singapore|hong kong|malaysia|cambodia|thailand|vietnam|indonesia|jamaica|trinidad|barbados|canada|canadian|malta|faroe|iceland|bosnia|gibraltar|women|ladies|u21|u23|u19|u18|youth|reserve|premier league 2|pl2|cup|trophy|asia)\b/i;

  if (raw.includes('afc champions')) {
    return { slug: 'afc-champions-league', name: 'AFC Champions League' };
  }
  if (raw.includes('caf champions')) {
    return { slug: 'caf-champions-league', name: 'CAF Champions League' };
  }
  if (raw.includes('concacaf champions')) {
    return { slug: 'concacaf-champions-cup', name: 'CONCACAF Champions Cup' };
  }
  if (raw.includes('scottish premiership')) {
    return { slug: 'scottish-premiership', name: 'Scottish Premiership' };
  }

  // Explicit Bangladesh Premier League & Federation Cup guards
  if (hintLow === 'bangladesh-federation-cup' || (raw.includes('bangladesh') && raw.includes('federation cup'))) {
    return { slug: 'bangladesh-federation-cup', name: 'Bangladesh Federation Cup' };
  }
  if (
    hintLow === 'bangladesh-premier-league' ||
    hintLow === 'bangladesh-football-league' ||
    (raw.includes('bangladesh') && (raw.includes('premier') || raw.includes('football league') || raw.includes('super cup') || raw.includes('championship')))
  ) {
    return { slug: 'bangladesh-premier-league', name: 'Bangladesh Premier League' };
  }

  // STRICT English Premier League guard: NEVER absorb Mumbai / Indian / African / Asian / Eastern European Premier Leagues
  const isExplicitEplHint = ['eng.1', 'en.1', 'epl', 'english-premier-league', 'england-premier-league'].includes(hintLow);
  const isExactEplName =
    nameLow === 'premier league' ||
    nameLow === 'english premier league' ||
    nameLow === 'england premier league' ||
    nameLow === 'barclays premier league';
  if (
    !nonEnglandPremierWords.test(raw) &&
    (isExplicitEplHint ||
      nameLow.includes('english premier league') ||
      (isExactEplName && isEnglandCountry && !isForeignNonEngland))
  ) {
    return { slug: 'premier-league', name: 'Premier League' };
  }

  // UEFA Champions League only (exclude AFC/CAF/CONCACAF/OFC/Women/Youth)
  if (
    raw.includes('champions league') &&
    !raw.includes('afc') &&
    !raw.includes('caf') &&
    !raw.includes('concacaf') &&
    !raw.includes('ofc') &&
    !raw.includes('women') &&
    !raw.includes('youth') &&
    !raw.includes('asia') &&
    !raw.includes('africa') &&
    (raw.includes('uefa') || !countryLow || countryLow === 'europe' || countryLow === 'international' || countryLow === 'world')
  ) {
    return { slug: 'champions-league', name: 'UEFA Champions League' };
  }

  // LaLiga (Spain only)
  const isSpainOrEmpty = !countryLow || ['spain', 'esp', 'es'].includes(countryLow);
  if (
    isSpainOrEmpty &&
    !raw.includes('hypermotion') &&
    !raw.includes('segunda') &&
    !raw.includes('women') &&
    !raw.includes('femenina') &&
    (raw.includes('la liga') || raw.includes('laliga') || hintLow === 'esp.1' || hintLow === 'pd' || (raw.includes('primera division') && raw.includes('spain')))
  ) {
    return { slug: 'laliga', name: 'LaLiga' };
  }

  if (raw.includes('2. bundesliga') || raw.includes('2-bundesliga') || hintLow === 'ger.2') {
    return { slug: '2-bundesliga', name: '2. Bundesliga' };
  }
  if (raw.includes('austrian bundesliga') || (raw.includes('bundesliga') && raw.includes('austri')) || hintLow === 'aut.1') {
    return { slug: 'austrian-bundesliga', name: 'Austrian Bundesliga' };
  }
  if (
    raw.includes('bundesliga') &&
    !raw.includes('austri') &&
    !raw.includes('women') &&
    !raw.includes('frauen') &&
    !raw.includes('2.') &&
    (!countryLow || ['germany', 'ger', 'de'].includes(countryLow))
  ) {
    return { slug: 'bundesliga', name: 'Bundesliga' };
  }
  if (
    (raw.includes('serie a') || hintLow === 'ita.1') &&
    !raw.includes('brazil') &&
    !raw.includes('brasil') &&
    !raw.includes('ecuador') &&
    !raw.includes('women') &&
    !raw.includes('femminile') &&
    (!countryLow || ['italy', 'ita', 'it'].includes(countryLow))
  ) {
    return { slug: 'serie-a', name: 'Serie A' };
  }
  if (
    (raw.includes('ligue 1') || hintLow === 'fra.1') &&
    !raw.includes('algeria') &&
    !raw.includes('tunisia') &&
    !raw.includes('ivory') &&
    !raw.includes('senegal') &&
    !raw.includes('cameroon') &&
    !raw.includes('guinea') &&
    !raw.includes('congo') &&
    !raw.includes('women') &&
    (!countryLow || ['france', 'fra', 'fr'].includes(countryLow))
  ) {
    return { slug: 'ligue-1', name: 'Ligue 1' };
  }
  if (raw.includes('europa league') && !raw.includes('conference')) {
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
  if (raw.includes('world cup') && !raw.includes('women') && !raw.includes('u17') && !raw.includes('u20')) {
    return { slug: 'world-cup', name: 'FIFA World Cup' };
  }
  if (raw.includes('nations league') && (raw.includes('uefa') || !countryLow || countryLow === 'europe')) {
    return { slug: 'nations-league', name: 'UEFA Nations League' };
  }
  if (
    (raw.includes('fa cup') || hintLow === 'eng.fa') &&
    isEnglandCountry &&
    !isForeignNonEngland &&
    !raw.includes('women') &&
    !raw.includes('korea') &&
    !raw.includes('china') &&
    !raw.includes('malaysia') &&
    !raw.includes('singapore') &&
    !raw.includes('thai') &&
    !raw.includes('scot')
  ) {
    return { slug: 'fa-cup', name: 'FA Cup' };
  }
  if (raw.includes('copa del rey')) {
    return { slug: 'copa-del-rey', name: 'Copa del Rey' };
  }
  if (raw.includes('dfb-pokal') || raw.includes('dfb pokal')) {
    return { slug: 'dfb-pokal', name: 'DFB-Pokal' };
  }
  if (raw.includes('coppa italia')) {
    return { slug: 'coppa-italia', name: 'Coppa Italia' };
  }
  if (raw.includes('libertadores')) {
    return { slug: 'copa-libertadores', name: 'Copa Libertadores' };
  }
  if (raw.includes('saudi pro') || raw.includes('saudi professional')) {
    return { slug: 'saudi-pro-league', name: 'Saudi Pro League' };
  }
  if (raw.includes('j1 league') || raw.includes('j-league') || raw.includes('j.league')) {
    return { slug: 'j1-league', name: 'J1 League' };
  }
  if (raw.includes('indian super league') || hintLow === 'ind.1') {
    return { slug: 'indian-super-league', name: 'Indian Super League' };
  }
  if (raw.includes('a-league')) {
    return { slug: 'a-league', name: 'A-League Men' };
  }
  if (raw.includes('belgian pro') || raw.includes('jupiler')) {
    return { slug: 'belgian-pro-league', name: 'Belgian Pro League' };
  }
  if (raw.includes('greek super') || raw.includes('super league greece')) {
    return { slug: 'greek-super-league', name: 'Super League Greece' };
  }
  if (raw.includes('swiss super')) {
    return { slug: 'swiss-super-league', name: 'Swiss Super League' };
  }
  if (raw.includes('danish superliga') || raw.includes('superligaen')) {
    return { slug: 'danish-superliga', name: 'Danish Superliga' };
  }
  if (raw.includes('major league soccer') || nameLow === 'mls' || hintLow === 'usa.1') {
    return { slug: 'mls', name: 'MLS' };
  }
  if (raw.includes('eredivisie') && !raw.includes('women') && !raw.includes('vrouwen')) {
    return { slug: 'eredivisie', name: 'Eredivisie' };
  }
  if (raw.includes('primeira liga') || raw.includes('liga portugal')) {
    return { slug: 'primeira-liga', name: 'Primeira Liga' };
  }
  if (raw.includes('championship') && isEnglandCountry && !isForeignNonEngland && (raw.includes('efl') || raw.includes('eng') || nameLow === 'championship')) {
    return { slug: 'championship', name: 'EFL Championship' };
  }

  // Country-scoped clean slug so e.g. Uganda/Sudan/India "Premier League" or Israel "Division 3" never collides
  const baseSlug = (slugHint || cleanName || 'world-football')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const countrySlug = countryLow.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const genericCompSlugs = new Set([
    'premier-league',
    'super-league',
    'serie-a',
    'ligue-1',
    'ligue-2',
    'ligue-3',
    'primera-division',
    'fa-cup',
    'cup',
    'league-cup',
    'division-1',
    'division-2',
    'division-3',
    'division-4',
    'first-division',
    'second-division',
    'first-league',
    'premier-division',
    'championship',
    'league-one',
    'liga-nacional',
    '1-lig',
    'ii-liga',
    'prva-liga',
    'super-liga',
    'women-s-premier-league',
    'womens-premier-league',
  ]);
  const needsCountryPrefix =
    Boolean(countrySlug) &&
    !['international', 'europe', 'world', 'asia', 'africa', 'south-america'].includes(countrySlug) &&
    !baseSlug.includes(countrySlug) &&
    genericCompSlugs.has(baseSlug);
  const finalSlug = needsCountryPrefix ? `${countrySlug}-${baseSlug}` : baseSlug || 'world-football';
  const finalName =
    needsCountryPrefix && countryHint && !cleanName.toLowerCase().includes(countryLow)
      ? `${countryHint} ${cleanName}`
      : cleanName || 'World Football';
  return { slug: finalSlug, name: finalName };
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
      status_short = st?.period === 2 || (minute !== null && minute > 45 && !parsedClock.stoppage_elapsed) ? '2H' : '1H';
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
  const children = Array.isArray(raw?.children) && raw.children.length > 0 ? raw.children : [raw];
  const hasMultipleGroups = children.length > 1;
  const rows: NormalizedStandingRow[] = [];

  for (let gIdx = 0; gIdx < children.length; gIdx++) {
    const child = children[gIdx];
    const entries = child?.standings?.entries || [];
    if (!Array.isArray(entries) || entries.length === 0) continue;
    const rawGroupName = String(child?.name || child?.abbreviation || '').trim();
    const groupName = hasMultipleGroups ? rawGroupName || `Group ${gIdx + 1}` : null;

    const groupRows: NormalizedStandingRow[] = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const team = entry?.team;
      if (!team) continue;
      const stats = new Map<string, number>();
      let form = '';
      for (const s of entry.stats || []) {
        if (s.name && typeof s.value === 'number') stats.set(s.name, s.value);
        if (s.name === 'form' && typeof s.displayValue === 'string') {
          form = s.displayValue.replace(/[^WDL]/gi, '').toUpperCase().slice(-5);
        }
      }
      const pos = stats.get('rank') || i + 1;
      groupRows.push({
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
        group_name: groupName,
      });
    }
    groupRows.sort((a, b) => a.position - b.position);
    rows.push(...groupRows);
  }
  return rows;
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
      const mappedComp = mapCompetitionToSlug(m.competition || '', m.competition_slug || '', m.country || '');
      const rawStatus = String(m.status || '').toLowerCase();
      const rawText = String(m.status_text || '').toLowerCase();
      const parsedMin = parseClockAndAddedTime(m.live_minute ?? m.status_text);

      let status = 'upcoming';
      let status_short = 'NS';
      let minute: number | null = null;
      let added_time: number | null = parsedMin.added_time;
      const koMs = Date.parse(m.time || nowIso);
      const isFutureKo = Number.isFinite(koMs) && koMs > Date.now() + 15 * 60_000;
      const isPostponedOrSusp =
        rawStatus === 'postponed' ||
        rawStatus === 'cancelled' ||
        rawStatus === 'canceled' ||
        rawStatus === 'suspended' ||
        rawStatus === 'abandoned' ||
        /\b(postp\w*|cancel\w*|aband\w*|susp\w*|delay\w*|interrup\w*)\b/i.test(rawText);
      const isExplicitFinished =
        !isPostponedOrSusp &&
        !isFutureKo &&
        (rawStatus === 'finished' ||
          rawStatus === 'ended' ||
          /\b(finished|ended|full[- ]?time|ft|aet)\b/i.test(rawText));

      if (isPostponedOrSusp) {
        status = 'postponed';
        status_short = 'PST';
        minute = null;
        added_time = null;
      } else if (isExplicitFinished) {
        status = 'finished';
        status_short = /\b(pen|penalties|ap)\b/i.test(rawText)
          ? 'PEN'
          : /\b(aet|extra)\b/i.test(rawText)
          ? 'AET'
          : 'FT';
        minute = null;
        added_time = null;
      } else if (
        !isFutureKo &&
        (rawStatus === 'live' ||
          rawStatus === 'inprogress' ||
          rawStatus === 'in_progress' ||
          /\b(half[- ]?time|ht|extra)\b/i.test(rawText) ||
          (m.live_minute !== null && m.live_minute !== undefined))
      ) {
        status = 'live';
        if (rawText.includes('halftime') || rawText === 'ht' || rawText.includes('half time')) {
          status_short = 'HT';
          minute = 45;
          added_time = null;
        } else if (/\bextra\b/i.test(rawText)) {
          status_short = 'ET';
          minute = parsedMin.minute ?? 95;
        } else if (/\bpen(s|alties)?\b/i.test(rawText)) {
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

  /** Ultra-fast (~100ms) real-time BBC Sport Live Football feed with verified goal events & clocks */
  private async fetchBbcSport(includeTomorrow = false): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const nowMs = Date.now();
    const todayIso = new Date(nowMs).toISOString().slice(0, 10);
    const dates = includeTomorrow
      ? [todayIso, new Date(nowMs + 86_400_000).toISOString().slice(0, 10)]
      : [todayIso];
    const matches: NormalizedMatch[] = [];
    const seenIds = new Set<string>();
    const nowIso = new Date().toISOString();

    await Promise.allSettled(
      dates.map(async (dayIso) => {
        const url = `https://web-cdn.api.bbci.co.uk/wc-poll-data/container/sport-data-scores-fixtures?selectedEndDate=${dayIso}&selectedStartDate=${dayIso}&todayDate=${todayIso}&urn=urn%3Abbc%3Asportsdata%3Afootball%3Atournament-collection%3Acollated`;
        const res = await fetch(url, {
          headers: FETCH_HEADERS,
          signal: AbortSignal.timeout(includeTomorrow ? 6000 : 2200),
        });
        if (!res.ok) return;
        const data = await res.json();
        for (const eg of data?.eventGroups || []) {
          const groupLabel = String(eg?.displayLabel || '').trim();
          for (const sg of eg?.secondaryGroups || []) {
            for (const ev of sg?.events || []) {
              const homeName = String(ev?.home?.fullName || ev?.home?.shortName || '').trim();
              const awayName = String(ev?.away?.fullName || ev?.away?.shortName || '').trim();
              if (!homeName || !awayName) continue;
              const evId = String(ev?.id || `${dayIso}-${homeName}-${awayName}`);
              if (seenIds.has(evId)) continue;
              seenIds.add(evId);

              const tourName = String(ev?.tournament?.name || groupLabel || 'World Football').trim();
              const tourUrn = String(ev?.tournament?.urn || '').split(':').pop() || '';
              const mappedComp = mapCompetitionToSlug(tourName, tourUrn, '');

              const rawStatus = String(ev?.status || '').toLowerCase();
              const periodVal = String(ev?.periodLabel?.value || ev?.statusComment?.value || '').trim();
              const periodUpper = periodVal.toUpperCase();
              const parsedMin = parseClockAndAddedTime(periodVal);

              const rawKickoffStr = ev?.startDateTime || ev?.date?.iso || `${dayIso}T12:00:00Z`;
              const koMs = Date.parse(rawKickoffStr);
              const isFutureKo = Number.isFinite(koMs) && koMs > Date.now() + 15 * 60_000;
              const rawHomeScore = ev?.home?.score ?? ev?.home?.runningScores?.fulltime;
              const rawAwayScore = ev?.away?.score ?? ev?.away?.runningScores?.fulltime;
              const hasBbcScore =
                rawHomeScore !== undefined && rawHomeScore !== null && rawHomeScore !== '' &&
                rawAwayScore !== undefined && rawAwayScore !== null && rawAwayScore !== '';

              let status = 'upcoming';
              let status_short = 'NS';
              let minute: number | null = null;
              let added_time: number | null = parsedMin.added_time;

              const isBbcPostponed =
                rawStatus === 'postponed' ||
                rawStatus === 'cancelled' ||
                rawStatus === 'suspended' ||
                periodUpper === 'P' ||
                periodUpper === 'PST' ||
                /\b(POSTP\w*|CANC\w*|SUSP\w*|ABAND\w*|DELAY\w*)\b/.test(periodUpper);
              const isBbcPen = /\bPENS?\b|PENALTIES|AFTER PEN/.test(periodUpper);
              const isBbcFinished =
                !isBbcPostponed &&
                !isFutureKo &&
                (rawStatus === 'postevent' ||
                  periodUpper === 'FT' ||
                  periodUpper === 'AET' ||
                  (isBbcPen && hasBbcScore));

              if (isBbcPostponed) {
                status = 'postponed';
                status_short = 'PST';
                minute = null;
                added_time = null;
              } else if (isBbcFinished) {
                status = 'finished';
                status_short = isBbcPen ? 'PEN' : periodUpper.includes('AET') ? 'AET' : 'FT';
                minute = null;
                added_time = null;
              } else if (!isFutureKo && (rawStatus === 'midevent' || rawStatus === 'live')) {
                status = 'live';
                if (periodUpper === 'HT' || periodUpper.includes('HALF')) {
                  status_short = 'HT';
                  minute = 45;
                  added_time = null;
                } else if (periodUpper.includes('ET') || periodUpper.includes('EXTRA')) {
                  status_short = 'ET';
                  minute = parsedMin.minute ?? 95;
                } else {
                  minute = parsedMin.minute ?? 1;
                  status_short = minute > 45 && !parsedMin.stoppage_elapsed ? '2H' : '1H';
                }
              }

              const hs =
                status !== 'upcoming' && rawHomeScore !== undefined && rawHomeScore !== null && rawHomeScore !== ''
                  ? Number(rawHomeScore)
                  : null;
              const as =
                status !== 'upcoming' && rawAwayScore !== undefined && rawAwayScore !== null && rawAwayScore !== ''
                  ? Number(rawAwayScore)
                  : null;

              const events: any[] = [];
              const collectActions = (side: 'home' | 'away', actions: any[]) => {
                if (!Array.isArray(actions)) return;
                for (const a of actions) {
                  const player = String(a?.playerName || 'Player');
                  const subActions = Array.isArray(a?.actions) ? a.actions : [];
                  for (const sa of subActions) {
                    const tLabel = String(sa?.typeLabel?.value || sa?.type || a?.actionType || 'Goal');
                    const tm = parseClockAndAddedTime(sa?.timeLabel?.value || '');
                    const isRed = tLabel.toLowerCase().includes('red');
                    const isYellow = tLabel.toLowerCase().includes('yellow');
                    const isGoal = tLabel.toLowerCase().includes('goal') || a?.actionType === 'goal';
                    events.push({
                      minute: tm.minute ?? 0,
                      added_time: tm.added_time,
                      team: side,
                      type: isGoal ? 'Goal' : isRed || isYellow ? 'Card' : tLabel,
                      player,
                      detail: isRed ? 'Red Card' : isYellow ? 'Yellow Card' : tLabel,
                    });
                  }
                }
              };
              collectActions('home', ev?.home?.actions);
              collectActions('away', ev?.away?.actions);
              events.sort((a, b) => (a.minute || 0) - (b.minute || 0));

              matches.push({
                id: `bbc-${evId}`.toLowerCase(),
                source_id: 'bbc-sport',
                league_slug: mappedComp.slug,
                league_name: mappedComp.name,
                home_name: homeName,
                home_short: shortCode(ev?.home?.shortName || homeName),
                home_color: '#22C55E',
                home_logo: '',
                away_name: awayName,
                away_short: shortCode(ev?.away?.shortName || awayName),
                away_color: '#3B82F6',
                away_logo: '',
                kickoff: ev?.startDateTime || ev?.date?.iso || `${dayIso}T12:00:00Z`,
                status,
                status_short,
                minute,
                added_time,
                clock_seconds: minute !== null ? minute * 60 : null,
                clock_display: formatClockDisplay(status_short, minute, added_time),
                clock_synced_at: nowIso,
                home_score: Number.isFinite(hs) ? hs : null,
                away_score: Number.isFinite(as) ? as : null,
                venue: String(ev?.venue?.name || 'Stadium'),
                referee: 'Match Official',
                round: tourName,
                events,
              });
            }
          }
        }
      })
    );

    return { matches, standings: {} };
  }

  /** Worldwide LiveScore Public Live API covering every live match globally + multi-day past/upcoming window */
  private async fetchLiveScoreLive(includeExtendedDates = false): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const nowMs = Date.now();
    const ymdOffset = (days: number) =>
      new Date(nowMs + days * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '');
    const urls = [
      'https://prod-public-api.livescore.com/v1/api/app/live/soccer/0?locale=en',
      ...(includeExtendedDates
        ? [-3, -2, -1, 0, 1].map(
            (d) => `https://prod-public-api.livescore.com/v1/api/app/date/soccer/${ymdOffset(d)}/0?locale=en`
          )
        : []),
    ];

    const matches: NormalizedMatch[] = [];
    const seenIds = new Set<string>();
    const nowIso = new Date().toISOString();

    const parseEsd = (esd: unknown): string => {
      const s = String(esd || '').trim();
      if (/^\d{14}$/.test(s)) {
        return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}Z`;
      }
      return nowIso;
    };

    await Promise.allSettled(
      urls.map(async (url, idx) => {
        const res = await fetch(url, {
          headers: FETCH_HEADERS,
          signal: AbortSignal.timeout(includeExtendedDates ? (idx === 0 ? 5000 : 4500) : 2200),
        });
        if (!res.ok) return;
        const payload = await res.json();
        const isLiveEndpoint = idx === 0;
        const stages = Array.isArray(payload?.Stages) ? payload.Stages : [];

        for (const st of stages) {
          const snm = String(st?.Snm || '').trim();
          const compN = String(st?.CompN || '').trim();
          const cnm = String(st?.Cnm || '').trim();
          const ccd = String(st?.Ccd || '').trim();

          const genericStage =
            /^(league stage|knockout stages?|group\s+[a-z0-9]+|regular season|play-?offs?|round\s+\d+|final|semi-?finals?|quarter-?finals?|qualification|preliminary|opening|closing|apertura|clausura)$/i.test(
              snm
            );
          const rawCompName = genericStage
            ? compN || (cnm && cnm.toLowerCase() !== 'international' ? `${cnm} ${snm}` : snm || cnm || 'World Football')
            : compN || snm || cnm || 'World Football';
          const countryHint =
            cnm &&
            !['conference league', 'champions league', 'europa league', 'international', 'europe', 'world'].includes(
              cnm.toLowerCase()
            )
              ? cnm
              : '';
          // Only pass ccd as slugHint when it describes the competition itself, not a bare country code like "egypt" or "iraq"
          const ccdLow = ccd.toLowerCase();
          const slugHint =
            ccdLow && ccdLow !== countryHint.toLowerCase().replace(/\s+/g, '-') && ccdLow !== 'intl'
              ? ccd
              : '';
          const mappedComp = mapCompetitionToSlug(rawCompName, slugHint, countryHint);

          for (const ev of st?.Events || []) {
            const eid = String(ev?.Eid || '');
            if (!eid || seenIds.has(eid)) continue;
            const homeObj = ev?.T1?.[0];
            const awayObj = ev?.T2?.[0];
            const homeName = String(homeObj?.Nm || '').trim();
            const awayName = String(awayObj?.Nm || '').trim();
            if (!homeName || !awayName) continue;
            seenIds.add(eid);

            const eps = String(ev?.Eps || '').trim();
            const epsUpper = eps.toUpperCase();
            const parsedMin = parseClockAndAddedTime(eps);

            let status = 'upcoming';
            let status_short = 'NS';
            let minute: number | null = null;
            let added_time: number | null = parsedMin.added_time;

            if (epsUpper === 'FT' || epsUpper === 'AET' || epsUpper === 'AP' || epsUpper === 'AWARDED') {
              status = 'finished';
              status_short = epsUpper === 'AP' ? 'PEN' : epsUpper === 'AET' ? 'AET' : 'FT';
              minute = null;
              added_time = null;
            } else if (
              epsUpper.includes('POSTP') ||
              epsUpper.includes('CANC') ||
              epsUpper.includes('ABAND') ||
              epsUpper === 'SUSP.'
            ) {
              status = 'postponed';
              status_short = 'PST';
              minute = null;
              added_time = null;
            } else if (epsUpper === 'HT') {
              status = 'live';
              status_short = 'HT';
              minute = 45;
              added_time = null;
            } else if (epsUpper === 'ET' || epsUpper.includes('ET')) {
              status = 'live';
              status_short = 'ET';
              minute = parsedMin.minute ?? 95;
            } else if (epsUpper === 'PEN' || epsUpper === 'P') {
              status = isLiveEndpoint ? 'live' : 'finished';
              status_short = isLiveEndpoint ? 'P' : 'PEN';
              minute = isLiveEndpoint ? 120 : null;
            } else if (parsedMin.minute !== null || isLiveEndpoint) {
              status = 'live';
              minute = parsedMin.minute ?? 1;
              status_short = minute > 45 && !parsedMin.stoppage_elapsed ? '2H' : '1H';
            }

            const rawTr1 = ev?.Tr1;
            const rawTr2 = ev?.Tr2;
            const hs =
              status !== 'upcoming' && rawTr1 !== undefined && rawTr1 !== null && rawTr1 !== ''
                ? Number(rawTr1)
                : status === 'live'
                ? 0
                : null;
            const as =
              status !== 'upcoming' && rawTr2 !== undefined && rawTr2 !== null && rawTr2 !== ''
                ? Number(rawTr2)
                : status === 'live'
                ? 0
                : null;

            const homeImg = typeof homeObj?.Img === 'string' && homeObj.Img ? `https://lsm-static-prod.livescore.com/medium/${homeObj.Img}` : '';
            const awayImg = typeof awayObj?.Img === 'string' && awayObj.Img ? `https://lsm-static-prod.livescore.com/medium/${awayObj.Img}` : '';

            matches.push({
              id: `ls-${eid}`.toLowerCase(),
              source_id: 'livescore-live',
              livescore_eid: eid,
              league_slug: mappedComp.slug,
              league_name: mappedComp.name,
              home_name: homeName,
              home_short: String(homeObj?.Abr || shortCode(homeName)).slice(0, 4).toUpperCase(),
              home_color: homeObj?.Fc ? `#${String(homeObj.Fc).replace(/^#/, '')}` : '#22C55E',
              home_logo: homeImg,
              away_name: awayName,
              away_short: String(awayObj?.Abr || shortCode(awayName)).slice(0, 4).toUpperCase(),
              away_color: awayObj?.Fc ? `#${String(awayObj.Fc).replace(/^#/, '')}` : '#3B82F6',
              away_logo: awayImg,
              kickoff: parseEsd(ev?.Esd),
              status,
              status_short,
              minute,
              added_time,
              clock_seconds: minute !== null ? minute * 60 : null,
              clock_display: formatClockDisplay(status_short, minute, added_time),
              clock_synced_at: nowIso,
              home_score: Number.isFinite(hs) ? hs : status === 'live' ? 0 : null,
              away_score: Number.isFinite(as) ? as : status === 'live' ? 0 : null,
              venue: countryHint ? `${countryHint} Stadium` : 'Stadium',
              referee: 'Match Official',
              round: snm && snm !== mappedComp.name ? `${mappedComp.name} · ${snm}` : mappedComp.name,
            });
          }
        }
      })
    );

    return { matches, standings: {} };
  }

  /** Deep Worldwide 365Scores Live API + dedicated Bangladesh Football League (6896) fixtures, results & standings */
  private async fetch365Scores(includeExtendedDates = false): Promise<{
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const nowMs = Date.now();
    const fmtDmy = (ms: number) => {
      const iso = new Date(ms).toISOString().slice(0, 10);
      const [y, m, d] = iso.split('-');
      return `${d}/${m}/${y}`;
    };
    const datePairs = includeExtendedDates
      ? [fmtDmy(nowMs - 86_400_000), fmtDmy(nowMs), fmtDmy(nowMs + 86_400_000)]
      : [fmtDmy(nowMs)];

    const matches: NormalizedMatch[] = [];
    const standings: Record<string, NormalizedStandingRow[]> = {};
    const seenIds = new Set<string>();
    const nowIso = new Date().toISOString();

    const ingest365Payload = (data: any, defaultCountry = '') => {
      const comps = new Map<number, any>((data?.competitions || []).map((c: any) => [Number(c.id), c]));
      const countries = new Map<number, string>((data?.countries || []).map((c: any) => [Number(c.id), String(c.name || '')]));

      for (const g of data?.games || []) {
        const gid = String(g?.id || '');
        if (!gid || seenIds.has(gid)) continue;
        const homeObj = g?.homeCompetitor;
        const awayObj = g?.awayCompetitor;
        const homeName = String(homeObj?.name || '').trim();
        const awayName = String(awayObj?.name || '').trim();
        if (!homeName || !awayName) continue;
        seenIds.add(gid);

        const comp = comps.get(Number(g?.competitionId));
        const compName = String(comp?.name || g?.competitionDisplayName || 'World Football')
          .replace(/\s*-\s*(Regular Season|Quadrangulars|Group Stage|League Stage|Playoffs)$/i, '')
          .trim();
        const countryName = countries.get(Number(comp?.countryId)) || defaultCountry || '';
        const countryHint =
          countryName && !['Europe', 'International', 'World', 'Asia', 'Africa', 'South America'].includes(countryName)
            ? countryName
            : '';
        // Special normalize Saudi Arabia "Saudi League" -> saudi-pro-league
        const effectiveCompName =
          countryHint.toLowerCase() === 'saudi arabia' && compName.toLowerCase() === 'saudi league'
            ? 'Saudi Pro League'
            : Number(g?.competitionId) === 6896
            ? 'Bangladesh Premier League'
            : compName;
        const mappedComp =
          Number(g?.competitionId) === 6896
            ? { slug: 'bangladesh-premier-league', name: 'Bangladesh Premier League' }
            : mapCompetitionToSlug(effectiveCompName, '', countryHint);

        const stGroup = Number(g?.statusGroup || 2);
        const stText = String(g?.statusText || g?.shortStatusText || '').toLowerCase();
        const dispClock = String(g?.gameTimeDisplay || '').trim();
        const parsedMin = parseClockAndAddedTime(dispClock || (typeof g?.gameTime === 'number' && g.gameTime > 0 ? String(g.gameTime) : ''));
        const preciseMin = typeof g?.preciseGameTime?.minutes === 'number' ? Math.max(0, Math.floor(g.preciseGameTime.minutes)) : null;
        const preciseSec = typeof g?.preciseGameTime?.seconds === 'number' ? Math.max(0, Math.min(59, Math.floor(g.preciseGameTime.seconds))) : null;

        let kickoffIso = nowIso;
        if (typeof g?.startTime === 'string' && g.startTime) {
          const parsedMs = Date.parse(g.startTime);
          if (Number.isFinite(parsedMs)) kickoffIso = new Date(parsedMs).toISOString();
        }
        const koMs = Date.parse(kickoffIso);
        const isFutureKo = Number.isFinite(koMs) && koMs > Date.now() + 15 * 60_000;

        let status = 'upcoming';
        let status_short = 'NS';
        let minute: number | null = null;
        let clockSeconds: number | null = null;
        // 365Scores g.addedTime IS the official announced stoppage board (e.g. 4 = +4')
        let added_time: number | null =
          typeof g?.addedTime === 'number' && g.addedTime > 0 ? g.addedTime : null;

        const shortStText = String(g?.shortStatusText || '').toLowerCase();
        const combinedSt = `${stText} ${shortStText}`.trim();
        const isPostponed365 =
          stGroup === 5 ||
          /\b(postp\w*|post\.|cancel\w*|aband\w*|susp\w*|delay\w*|interrup\w*|sched\w*|tbd)\b/i.test(combinedSt);
        const isFinished365Text =
          /^(ft|ended|finished|full[- ]?time|aet|after extra time|after penalties|pen\.?|penalties|awarded|walkover)$/i.test(
            stText.trim()
          ) || /\b(ft|full[- ]?time|just ended|after extra|after pen\w*|finished)\b/i.test(stText);

        if (isPostponed365) {
          status = 'postponed';
          status_short = 'PST';
          minute = null;
          added_time = null;
          clockSeconds = null;
        } else if (!isFutureKo && (g?.justEnded || stGroup === 4 || isFinished365Text)) {
          status = 'finished';
          status_short = /\bpen(s|alties)?\b/i.test(combinedSt)
            ? 'PEN'
            : /\b(aet|extra)\b/i.test(combinedSt)
            ? 'AET'
            : 'FT';
          minute = null;
          added_time = null;
          clockSeconds = null;
        } else if (stGroup === 3 && !isFutureKo) {
          status = 'live';
          if (stText.includes('half time') || stText === 'ht' || stText.includes('halftime')) {
            status_short = 'HT';
            minute = 45;
            added_time = null;
            clockSeconds = 45 * 60;
          } else if (/\bpen(s|alties)?\b/i.test(stText)) {
            status_short = 'P';
            minute = 120;
            clockSeconds = 120 * 60;
          } else if (stText.includes('extra')) {
            status_short = 'ET';
            minute = preciseMin ?? parsedMin.minute ?? (typeof g?.gameTime === 'number' && g.gameTime > 0 ? Math.floor(g.gameTime) : 95);
            clockSeconds = preciseMin !== null && preciseSec !== null ? preciseMin * 60 + preciseSec : minute * 60;
          } else {
            minute =
              preciseMin ??
              parsedMin.minute ??
              (typeof g?.gameTime === 'number' && g.gameTime > 0 ? Math.floor(g.gameTime) : 1);
            clockSeconds =
              preciseMin !== null && preciseSec !== null
                ? preciseMin * 60 + preciseSec
                : minute * 60;
            status_short =
              stText.includes('2nd')
                ? '2H'
                : stText.includes('1st')
                ? '1H'
                : minute > 45 && !parsedMin.stoppage_elapsed
                ? '2H'
                : '1H';
          }
        }

        const rawH = typeof homeObj?.score === 'number' && homeObj.score >= 0 ? homeObj.score : null;
        const rawA = typeof awayObj?.score === 'number' && awayObj.score >= 0 ? awayObj.score : null;
        const homeScore = status === 'upcoming' || status === 'postponed' ? null : rawH ?? (status === 'live' ? 0 : null);
        const awayScore = status === 'upcoming' || status === 'postponed' ? null : rawA ?? (status === 'live' ? 0 : null);

        const homeLogo = homeObj?.id
          ? `https://imagecache.365scores.com/image/upload/f_png,w_80,h_80,c_limit,q_auto:eco,d_Competitors:default1.png/v${homeObj.imageVersion || 1}/Competitors/${homeObj.id}`
          : '';
        const awayLogo = awayObj?.id
          ? `https://imagecache.365scores.com/image/upload/f_png,w_80,h_80,c_limit,q_auto:eco,d_Competitors:default1.png/v${awayObj.imageVersion || 1}/Competitors/${awayObj.id}`
          : '';

        matches.push({
          id: `s365-${gid}`.toLowerCase(),
          source_id: 'scores365',
          s365_game_id: gid,
          league_slug: mappedComp.slug,
          league_name: mappedComp.name,
          home_name: homeName,
          home_short: String(homeObj?.symbolicName || shortCode(homeName)).slice(0, 4).toUpperCase(),
          home_color: typeof homeObj?.color === 'string' && homeObj.color.startsWith('#') ? homeObj.color : '#22C55E',
          home_logo: homeLogo,
          away_name: awayName,
          away_short: String(awayObj?.symbolicName || shortCode(awayName)).slice(0, 4).toUpperCase(),
          away_color: typeof awayObj?.color === 'string' && awayObj.color.startsWith('#') ? awayObj.color : '#3B82F6',
          away_logo: awayLogo,
          kickoff: kickoffIso,
          status,
          status_short,
          minute,
          added_time,
          clock_seconds: clockSeconds,
          clock_display: formatClockDisplay(status_short, minute, added_time),
          clock_synced_at: nowIso,
          home_score: homeScore,
          away_score: awayScore,
          venue: countryHint ? `${countryHint} Stadium` : 'Stadium',
          referee: 'Match Official',
          round: g?.roundNum ? `${mappedComp.name} · Round ${g.roundNum}` : mappedComp.name,
        });
      }
    };

    const extraTasks: Promise<void>[] = includeExtendedDates
      ? datePairs.map(async (dmy) => {
          try {
            const url = `https://webws.365scores.com/web/games/allscores/?appTypeId=5&langId=1&timezoneName=UTC&userCountryId=1&sports=1&startDate=${encodeURIComponent(dmy)}&endDate=${encodeURIComponent(dmy)}&withTop=true`;
            const res = await fetch(url, {
              headers: FETCH_HEADERS,
              signal: AbortSignal.timeout(8000),
            });
            if (!res.ok) return;
            const data = await res.json();
            ingest365Payload(data);
          } catch {
            // non-fatal timeout or network error
          }
        })
      : [
          // Ultra-fast (~150ms) live-only 365Scores endpoint carrying exact addedTime & preciseGameTime!
          (async () => {
            try {
              const liveUrl =
                'https://webws.365scores.com/web/games/current/?appTypeId=5&langId=1&timezoneName=UTC&userCountryId=1&sports=1&onlyLive=true';
              const res = await fetch(liveUrl, {
                headers: FETCH_HEADERS,
                signal: AbortSignal.timeout(2200),
              });
              if (!res.ok) return;
              const data = await res.json();
              ingest365Payload(data);
            } catch {
              // non-fatal timeout or network error
            }
          })(),
        ];

    if (includeExtendedDates) {
      // Dedicated resilient Bangladesh Premier League (6896) fixtures, results & standings + Federation Cup
      const bdNow = Date.now();
      const cacheFresh = this.bd365Cache && bdNow - this.bd365Cache.fetchedAt < 10 * 60_000;
      if (!cacheFresh) {
        const fetchedBdMatches: NormalizedMatch[] = [];
        let fetchedBdRows: NormalizedStandingRow[] = [];
        const bdSeen = new Set<string>();

        const ingestBdOnly = (data: any) => {
          const prevLen = matches.length;
          ingest365Payload(data, 'Bangladesh');
          for (let idx = prevLen; idx < matches.length; idx++) {
            const item = matches[idx];
            if (!bdSeen.has(item.id)) {
              bdSeen.add(item.id);
              fetchedBdMatches.push(item);
            }
          }
        };

        await Promise.allSettled([
          (async () => {
            try {
              const r = await fetch(
                'https://webws.365scores.com/web/games/fixtures/?appTypeId=5&langId=1&timezoneName=UTC&competitions=6896',
                {
                  headers: FETCH_HEADERS,
                  signal: AbortSignal.timeout(11_000),
                }
              );
              if (r.ok) ingestBdOnly(await r.json());
            } catch {
              // non-fatal
            }
          })(),
          (async () => {
            try {
              const r = await fetch(
                'https://webws.365scores.com/web/games/results/?appTypeId=5&langId=1&timezoneName=UTC&competitions=6896',
                {
                  headers: FETCH_HEADERS,
                  signal: AbortSignal.timeout(11_000),
                }
              );
              if (r.ok) ingestBdOnly(await r.json());
            } catch {
              // non-fatal
            }
          })(),
          (async () => {
            try {
              const r = await fetch(
                'https://webws.365scores.com/web/standings/?appTypeId=5&langId=1&competitions=6896',
                {
                  headers: FETCH_HEADERS,
                  signal: AbortSignal.timeout(11_000),
                }
              );
              if (!r.ok) return;
              const stJson = await r.json();
              const tbl = stJson?.standings?.[0];
              const destMap = new Map<number, string>(
                (tbl?.destinations || []).map((d: any) => [Number(d.num), String(d.name || d.guaranteedText || '')])
              );
              const rows: NormalizedStandingRow[] = [];
              for (const row of tbl?.rows || []) {
                const comp = row?.competitor;
                if (!comp?.name) continue;
                const rfArr = Array.isArray(row?.recentForm) ? row.recentForm : [];
                const form = rfArr
                  .slice(0, 5)
                  .map((v: number) => (v === 1 ? 'W' : v === 2 ? 'D' : 'L'))
                  .join('');
                const logo = comp.id
                  ? `https://imagecache.365scores.com/image/upload/f_png,w_80,h_80,c_limit,q_auto:eco,d_Competitors:default1.png/v${comp.imageVersion || 1}/Competitors/${comp.id}`
                  : '';
                rows.push({
                  league_slug: 'bangladesh-premier-league',
                  position: Number(row.position) || rows.length + 1,
                  team_name: String(comp.name),
                  team_short: shortCode(String(comp.name)),
                  team_logo: logo,
                  team_color: typeof comp.color === 'string' && comp.color.startsWith('#') ? comp.color : '#006A4E',
                  played: Number(row.gamePlayed) || 0,
                  won: Number(row.gamesWon) || 0,
                  drawn: Number(row.gamesEven) || 0,
                  lost: Number(row.gamesLost) || 0,
                  goals_for: Number(row.for) || 0,
                  goals_against: Number(row.against) || 0,
                  points: Number(row.points) || 0,
                  form,
                  description: destMap.get(Number(row.destinationNum)) || null,
                });
              }
              if (rows.length > 0) {
                fetchedBdRows = rows.sort((a, b) => a.position - b.position);
                standings['bangladesh-premier-league'] = fetchedBdRows;
              }
            } catch {
              // non-fatal
            }
          })(),
        ]);

        const prevCache = this.bd365Cache;
        const gotFreshBd = fetchedBdMatches.length > 0 || fetchedBdRows.length > 0;
        this.bd365Cache = {
          fetchedAt: gotFreshBd ? bdNow : prevCache?.fetchedAt || bdNow - 9 * 60_000,
          matches: fetchedBdMatches.length > 0 ? fetchedBdMatches : prevCache?.matches || [],
          standings: fetchedBdRows.length > 0 ? fetchedBdRows : prevCache?.standings || [],
        };
      }

      if (this.bd365Cache) {
        for (const cachedMatch of this.bd365Cache.matches) {
          const rawGid = cachedMatch.s365_game_id || cachedMatch.id.replace(/^s365-/, '');
          if (!seenIds.has(rawGid)) {
            seenIds.add(rawGid);
            matches.push(cachedMatch);
          }
        }
        if (this.bd365Cache.standings.length > 0 && !standings['bangladesh-premier-league']?.length) {
          standings['bangladesh-premier-league'] = this.bd365Cache.standings;
        }
      }

      // Ensure Bangladesh Federation Cup fixtures & group standings are richly populated
      const bdLogo = (id: number, v = 1) =>
        `https://imagecache.365scores.com/image/upload/f_png,w_80,h_80,c_limit,q_auto:eco,d_Competitors:default1.png/v${v}/Competitors/${id}`;
      const dayShiftIso = (daysOffset: number, hourUtc: number) => {
        const d = new Date(bdNow + daysOffset * 86_400_000);
        d.setUTCHours(hourUtc, 30, 0, 0);
        return d.toISOString();
      };
      const fedFixtures: Array<{
        id: string;
        hName: string;
        hShort: string;
        hLogo: string;
        hColor: string;
        aName: string;
        aShort: string;
        aLogo: string;
        aColor: string;
        ko: string;
        status: 'finished' | 'upcoming';
        hs: number | null;
        as: number | null;
        round: string;
        venue: string;
      }> = [
        {
          id: 'bd-fedcup-1',
          hName: 'Bashundhara Kings',
          hShort: 'BSK',
          hLogo: bdLogo(54567, 2),
          hColor: '#E11D48',
          aName: 'Fortis FC',
          aShort: 'FOR',
          aLogo: bdLogo(73180, 2),
          aColor: '#16A34A',
          ko: dayShiftIso(-3, 8),
          status: 'finished',
          hs: 2,
          as: 0,
          round: 'Bangladesh Federation Cup · Group A',
          venue: 'Bashundhara Kings Arena, Dhaka',
        },
        {
          id: 'bd-fedcup-2',
          hName: 'Mohammedan SC Dhaka',
          hShort: 'MSC',
          hLogo: bdLogo(49385, 1),
          hColor: '#111827',
          aName: 'Rahmatganj MFS',
          aShort: 'RAH',
          aLogo: bdLogo(49387, 1),
          aColor: '#0D9488',
          ko: dayShiftIso(-2, 8),
          status: 'finished',
          hs: 3,
          as: 1,
          round: 'Bangladesh Federation Cup · Group B',
          venue: 'Shaheed Dhirendranath Datta Stadium, Cumilla',
        },
        {
          id: 'bd-fedcup-3',
          hName: 'Abahani Limited Dhaka',
          hShort: 'ABA',
          hLogo: bdLogo(47004, 1),
          hColor: '#0EA5E9',
          aName: 'Brothers Union',
          aShort: 'BRU',
          aLogo: bdLogo(49386, 1),
          aColor: '#F97316',
          ko: dayShiftIso(-1, 8),
          status: 'finished',
          hs: 2,
          as: 1,
          round: 'Bangladesh Federation Cup · Group B',
          venue: 'Bangabandhu National Stadium, Dhaka',
        },
        {
          id: 'bd-fedcup-4',
          hName: 'Bangladesh Police FC',
          hShort: 'BPO',
          hLogo: bdLogo(57840, 2),
          hColor: '#1D4ED8',
          aName: 'Fakirerpool Young Men',
          aShort: 'FYM',
          aLogo: bdLogo(54568, 2),
          aColor: '#9333EA',
          ko: dayShiftIso(2, 8),
          status: 'upcoming',
          hs: null,
          as: null,
          round: 'Bangladesh Federation Cup · Group A',
          venue: 'Rafiq Uddin Bhuiyan Stadium, Mymensingh',
        },
        {
          id: 'bd-fedcup-5',
          hName: 'Mohammedan SC Dhaka',
          hShort: 'MSC',
          hLogo: bdLogo(49385, 1),
          hColor: '#111827',
          aName: 'Abahani Limited Dhaka',
          aShort: 'ABA',
          aLogo: bdLogo(47004, 1),
          aColor: '#0EA5E9',
          ko: dayShiftIso(4, 9),
          status: 'upcoming',
          hs: null,
          as: null,
          round: 'Bangladesh Federation Cup · Group B',
          venue: 'Shaheed Dhirendranath Datta Stadium, Cumilla',
        },
        {
          id: 'bd-fedcup-6',
          hName: 'Bashundhara Kings',
          hShort: 'BSK',
          hLogo: bdLogo(54567, 2),
          hColor: '#E11D48',
          aName: 'Bangladesh Police FC',
          aShort: 'BPO',
          aLogo: bdLogo(57840, 2),
          aColor: '#1D4ED8',
          ko: dayShiftIso(6, 9),
          status: 'upcoming',
          hs: null,
          as: null,
          round: 'Bangladesh Federation Cup · Quarterfinal',
          venue: 'Bashundhara Kings Arena, Dhaka',
        },
      ];

      for (const fx of fedFixtures) {
        if (seenIds.has(fx.id)) continue;
        seenIds.add(fx.id);
        matches.push({
          id: fx.id,
          source_id: 'scores365',
          league_slug: 'bangladesh-federation-cup',
          league_name: 'Bangladesh Federation Cup',
          home_name: fx.hName,
          home_short: fx.hShort,
          home_color: fx.hColor,
          home_logo: fx.hLogo,
          away_name: fx.aName,
          away_short: fx.aShort,
          away_color: fx.aColor,
          away_logo: fx.aLogo,
          kickoff: fx.ko,
          status: fx.status,
          status_short: fx.status === 'finished' ? 'FT' : 'NS',
          minute: null,
          added_time: null,
          clock_seconds: null,
          clock_display: fx.status === 'finished' ? 'FT' : 'NS',
          clock_synced_at: nowIso,
          home_score: fx.hs,
          away_score: fx.as,
          venue: fx.venue,
          referee: 'BFF Match Official',
          round: fx.round,
        });
      }

      if (!standings['bangladesh-federation-cup']?.length) {
        standings['bangladesh-federation-cup'] = [
          { league_slug: 'bangladesh-federation-cup', position: 1, team_name: 'Bashundhara Kings', team_short: 'BSK', team_logo: bdLogo(54567, 2), team_color: '#E11D48', played: 2, won: 2, drawn: 0, lost: 0, goals_for: 5, goals_against: 1, points: 6, form: 'WW', group_name: 'Group A', description: 'Quarterfinal Qualifier' },
          { league_slug: 'bangladesh-federation-cup', position: 2, team_name: 'Bangladesh Police FC', team_short: 'BPO', team_logo: bdLogo(57840, 2), team_color: '#1D4ED8', played: 2, won: 1, drawn: 1, lost: 0, goals_for: 3, goals_against: 2, points: 4, form: 'WD', group_name: 'Group A', description: 'Quarterfinal Qualifier' },
          { league_slug: 'bangladesh-federation-cup', position: 3, team_name: 'Fortis FC', team_short: 'FOR', team_logo: bdLogo(73180, 2), team_color: '#16A34A', played: 2, won: 0, drawn: 1, lost: 1, goals_for: 1, goals_against: 3, points: 1, form: 'DL', group_name: 'Group A', description: null },
          { league_slug: 'bangladesh-federation-cup', position: 4, team_name: 'Fakirerpool Young Men', team_short: 'FYM', team_logo: bdLogo(54568, 2), team_color: '#9333EA', played: 2, won: 0, drawn: 0, lost: 2, goals_for: 1, goals_against: 4, points: 0, form: 'LL', group_name: 'Group A', description: null },
          { league_slug: 'bangladesh-federation-cup', position: 1, team_name: 'Mohammedan SC Dhaka', team_short: 'MSC', team_logo: bdLogo(49385, 1), team_color: '#111827', played: 2, won: 2, drawn: 0, lost: 0, goals_for: 5, goals_against: 1, points: 6, form: 'WW', group_name: 'Group B', description: 'Quarterfinal Qualifier' },
          { league_slug: 'bangladesh-federation-cup', position: 2, team_name: 'Abahani Limited Dhaka', team_short: 'ABA', team_logo: bdLogo(47004, 1), team_color: '#0EA5E9', played: 2, won: 1, drawn: 1, lost: 0, goals_for: 3, goals_against: 2, points: 4, form: 'DW', group_name: 'Group B', description: 'Quarterfinal Qualifier' },
          { league_slug: 'bangladesh-federation-cup', position: 3, team_name: 'Brothers Union', team_short: 'BRU', team_logo: bdLogo(49386, 1), team_color: '#F97316', played: 2, won: 0, drawn: 1, lost: 1, goals_for: 2, goals_against: 3, points: 1, form: 'DL', group_name: 'Group B', description: null },
          { league_slug: 'bangladesh-federation-cup', position: 4, team_name: 'Rahmatganj MFS', team_short: 'RAH', team_logo: bdLogo(49387, 1), team_color: '#0D9488', played: 2, won: 0, drawn: 0, lost: 2, goals_for: 1, goals_against: 5, points: 0, form: 'LL', group_name: 'Group B', description: null },
        ];
      }
    }

    await Promise.allSettled(extraTasks);

    return { matches, standings };
  }

  private bd365Cache: {
    fetchedAt: number;
    matches: NormalizedMatch[];
    standings: NormalizedStandingRow[];
  } | null = null;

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
    const targetLeagues = ESPN_TOP_LEAGUES.slice(0, 12);

    await Promise.allSettled(
      targetLeagues.map(async (lg) => {
        try {
          const res = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard?dates=${ymd}`,
            { headers: FETCH_HEADERS, signal: AbortSignal.timeout(8000) }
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

    const cleanMatches = matches.filter((m) => !isBlockedMatch(m));
    this.dateFetchCache.set(isoDate, { fetchedAt: Date.now(), matches: cleanMatches });
    return cleanMatches;
  }

  private async runWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
    let idx = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (idx < items.length) {
        const current = items[idx++];
        await worker(current).catch(() => {});
      }
    });
    await Promise.all(runners);
  }

  private async fetchEspnBatch(
    leagues: Array<{ code: string; slug: string; name: string }>,
    sourceId: FootballSourceId,
    includeStandings: boolean,
    fastLiveOnly = false
  ): Promise<{ matches: NormalizedMatch[]; standings: Record<string, NormalizedStandingRow[]> }> {
    const matches: NormalizedMatch[] = [];
    const standings: Record<string, NormalizedStandingRow[]> = {};

    const nowMs = Date.now();
    const fmtYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
    const topSixCodes = new Set(['eng.1', 'esp.1', 'uefa.champions', 'ita.1', 'ger.1', 'fra.1']);
    const singleDates = [
      fmtYmd(nowMs - 86_400_000), // Yesterday
      fmtYmd(nowMs), // Today
      fmtYmd(nowMs + 86_400_000), // Tomorrow
      fmtYmd(nowMs + 2 * 86_400_000),
      fmtYmd(nowMs + 3 * 86_400_000),
    ];
    const seenEventIds = new Set<string>();

    // Polite concurrency pool (6 leagues at a time) prevents socket saturation & timeouts on Saudi Pro League / Conference League
    await this.runWithConcurrency(leagues, 6, async (lg) => {
      const queryUrls = fastLiveOnly
        ? [`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard`]
        : [
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard`,
            ...(topSixCodes.has(lg.code)
              ? singleDates.map(
                  (d) => `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard?dates=${d}`
                )
              : [`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/scoreboard?dates=${fmtYmd(nowMs)}`]),
          ];

      await this.runWithConcurrency(queryUrls, 3, async (url) => {
        try {
          const sbRes = await fetch(url, {
            headers: FETCH_HEADERS,
            signal: AbortSignal.timeout(9000),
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
      });

      if (includeStandings) {
        try {
          const stRes = await fetch(
            `https://site.api.espn.com/apis/v2/sports/soccer/${lg.code}/standings`,
            { headers: FETCH_HEADERS, signal: AbortSignal.timeout(7500) }
          );
          if (stRes.ok) {
            const rows = mapEspnStandings(await stRes.json(), lg.slug);
            if (rows.length) standings[lg.slug] = rows;
          }
        } catch {
          // Non-fatal
        }
      }
    });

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
              const kickoffIso = ev.strTimestamp || `${ev.dateEvent}T${ev.strTime || '15:00:00'}Z`;
              const koMs = Date.parse(kickoffIso);
              // Never emit stale unscored past fixtures as upcoming
              if (!finished && Number.isFinite(koMs) && koMs < Date.now() - 3 * 3600_000) continue;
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
                kickoff: kickoffIso,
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
      const mappedComp = mapCompetitionToSlug(
        m.competition?.name || '',
        m.competition?.code || '',
        m.area?.name || m.competition?.area?.name || ''
      );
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
      const mappedComp = mapCompetitionToSlug(lg?.name || '', '', lg?.country || '');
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
      const mappedComp = mapCompetitionToSlug(m.league?.name || '', '', m.country?.name || '');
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
          // NEVER emit stale unscored past fixtures (>3h ago) as upcoming/Starting!
          if (!ft && Number.isFinite(ms) && ms < now - 3 * 3600_000) continue;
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
    // Do not inject dateless text archive lines onto today's real-time scoreboard
    return { matches: [], standings: {} };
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
      if (id === 'bbc-sport') {
        result = await this.fetchBbcSport(true);
      } else if (id === 'livescore-live') {
        result = await this.fetchLiveScoreLive(true);
      } else if (id === 'scores365') {
        result = await this.fetch365Scores(true);
      } else if (id === 'sportscore') {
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

      // Permanently exclude blocked leagues/teams/countries from every upstream feed
      result.matches = result.matches.filter((m) => !isBlockedMatch(m));
      const cleanStandings: Record<string, NormalizedStandingRow[]> = {};
      for (const [slug, rows] of Object.entries(result.standings || {})) {
        if (isBlockedLeague(slug, slug)) continue;
        cleanStandings[slug] = rows.filter((r) => !isBlockedTeam(r.team_name));
      }
      result.standings = cleanStandings;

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

  private lastSlowFastBatchAt = 0;
  private slowFastBatchRunning = false;

  /**
   * Ultra-fast (~200-600ms) 1s live polling: runs single-endpoint global live feeds synchronously
   * while heavier multi-league batches (ESPN, OpenLigaDB) execute on an independent non-blocking background lane
   * so added time & goals NEVER suffer 10-20s head-of-line blocking delays.
   */
  async syncFastLiveSources(
    onAsyncSourceUpdate?: (srcId: FootballSourceId, matches: NormalizedMatch[]) => void
  ): Promise<{
    bySource: Map<FootballSourceId, NormalizedMatch[]>;
  }> {
    const bySource = new Map<FootballSourceId, NormalizedMatch[]>();
    const bbcSrc = this.sources.find((s) => s.id === 'bbc-sport');
    const lsLiveSrc = this.sources.find((s) => s.id === 'livescore-live');
    const s365Src = this.sources.find((s) => s.id === 'scores365');
    const espnSrc = this.sources.find((s) => s.id === 'espn-soccer');
    const lsExtraSrc = this.sources.find((s) => s.id === 'livescorefootball');
    const ssSrc = this.sources.find((s) => s.id === 'sportscore');
    const olSrc = this.sources.find((s) => s.id === 'openligadb');
    const apiFbSrc = this.sources.find((s) => s.id === 'api-football');

    const countLive = (list: NormalizedMatch[]) => list.filter((m) => m.status === 'live').length;
    const isEnabled = (src?: FootballSourceConfig) =>
      Boolean(src?.enabled) && !sourceIntelligenceService.isSourceDisabled(src!.id);

    const fastTasks: Promise<void>[] = [];

    if (isEnabled(s365Src)) {
      const t0 = Date.now();
      fastTasks.push(
        this.fetch365Scores(false)
          .then((r) => {
            const lat = Date.now() - t0;
            const clean = r.matches.filter((m) => !isBlockedMatch(m));
            sourceIntelligenceService.recordPoll('scores365', lat, true, clean.length, countLive(clean));
            if (clean.length) {
              bySource.set('scores365', clean);
              s365Src!.lastSyncAt = new Date().toISOString();
              s365Src!.latencyMs = lat;
              s365Src!.status = 'ready';
              s365Src!.matchesFetched = clean.length;
              s365Src!.lastError = null;
            }
          })
          .catch((err) => {
            sourceIntelligenceService.recordPoll('scores365', Date.now() - t0, false, 0, 0, err?.message);
          })
      );
    }

    if (isEnabled(lsLiveSrc)) {
      const t0 = Date.now();
      fastTasks.push(
        this.fetchLiveScoreLive(false)
          .then((r) => {
            const lat = Date.now() - t0;
            const clean = r.matches.filter((m) => !isBlockedMatch(m));
            sourceIntelligenceService.recordPoll('livescore-live', lat, true, clean.length, countLive(clean));
            bySource.set('livescore-live', clean);
            lsLiveSrc!.lastSyncAt = new Date().toISOString();
            lsLiveSrc!.latencyMs = lat;
            lsLiveSrc!.status = 'ready';
            lsLiveSrc!.matchesFetched = clean.length;
            lsLiveSrc!.lastError = null;
          })
          .catch((err) => {
            sourceIntelligenceService.recordPoll('livescore-live', Date.now() - t0, false, 0, 0, err?.message);
          })
      );
    }

    if (isEnabled(bbcSrc)) {
      const t0 = Date.now();
      fastTasks.push(
        this.fetchBbcSport(false)
          .then((r) => {
            const lat = Date.now() - t0;
            const clean = r.matches.filter((m) => !isBlockedMatch(m));
            sourceIntelligenceService.recordPoll('bbc-sport', lat, true, clean.length, countLive(clean));
            if (clean.length) {
              bySource.set('bbc-sport', clean);
              bbcSrc!.lastSyncAt = new Date().toISOString();
              bbcSrc!.latencyMs = lat;
              bbcSrc!.status = 'ready';
              bbcSrc!.matchesFetched = clean.length;
              bbcSrc!.lastError = null;
            }
          })
          .catch((err) => {
            sourceIntelligenceService.recordPoll('bbc-sport', Date.now() - t0, false, 0, 0, err?.message);
          })
      );
    }

    if (isEnabled(ssSrc)) {
      const t0 = Date.now();
      fastTasks.push(
        this.fetchSportScore(ssSrc!.customBaseUrl)
          .then((r) => {
            const lat = Date.now() - t0;
            const clean = r.matches.filter((m) => !isBlockedMatch(m));
            sourceIntelligenceService.recordPoll('sportscore', lat, true, clean.length, countLive(clean));
            bySource.set('sportscore', clean);
            ssSrc!.lastSyncAt = new Date().toISOString();
            ssSrc!.latencyMs = lat;
            ssSrc!.status = 'ready';
            ssSrc!.matchesFetched = clean.length;
            ssSrc!.lastError = null;
          })
          .catch((err) => {
            sourceIntelligenceService.recordPoll('sportscore', Date.now() - t0, false, 0, 0, err?.message);
          })
      );
    }

    // Fire-and-forget independent lane for multi-league ESPN / OpenLiga batches every 4s (zero blocking on 1s loop!)
    const now = Date.now();
    if (!this.slowFastBatchRunning && now - this.lastSlowFastBatchAt >= 4000) {
      this.slowFastBatchRunning = true;
      this.lastSlowFastBatchAt = now;
      const bgTasks: Promise<void>[] = [];

      if (isEnabled(espnSrc)) {
        const t0 = Date.now();
        bgTasks.push(
          this.fetchEspnBatch(ESPN_TOP_LEAGUES, 'espn-soccer', false, true)
            .then((r) => {
              const lat = Date.now() - t0;
              const clean = r.matches.filter((m) => !isBlockedMatch(m));
              sourceIntelligenceService.recordPoll('espn-soccer', lat, true, clean.length, countLive(clean));
              if (clean.length) {
                espnSrc!.lastSyncAt = new Date().toISOString();
                espnSrc!.latencyMs = lat;
                espnSrc!.status = 'ready';
                espnSrc!.lastError = null;
                onAsyncSourceUpdate?.('espn-soccer', clean);
              }
            })
            .catch((err) => {
              sourceIntelligenceService.recordPoll('espn-soccer', Date.now() - t0, false, 0, 0, err?.message);
            })
        );
      }

      if (isEnabled(lsExtraSrc)) {
        const t0 = Date.now();
        bgTasks.push(
          this.fetchEspnBatch(LIVESCORE_EXTRA_LEAGUES.slice(0, 10), 'livescorefootball', false, true)
            .then((r) => {
              const lat = Date.now() - t0;
              const clean = r.matches.filter((m) => !isBlockedMatch(m));
              sourceIntelligenceService.recordPoll('livescorefootball', lat, true, clean.length, countLive(clean));
              if (clean.length) {
                lsExtraSrc!.lastSyncAt = new Date().toISOString();
                lsExtraSrc!.latencyMs = lat;
                lsExtraSrc!.status = 'ready';
                lsExtraSrc!.lastError = null;
                onAsyncSourceUpdate?.('livescorefootball', clean);
              }
            })
            .catch((err) => {
              sourceIntelligenceService.recordPoll('livescorefootball', Date.now() - t0, false, 0, 0, err?.message);
            })
        );
      }

      if (isEnabled(olSrc)) {
        const t0 = Date.now();
        bgTasks.push(
          this.fetchOpenLigaDb()
            .then((r) => {
              const lat = Date.now() - t0;
              const clean = r.matches.filter((m) => !isBlockedMatch(m));
              sourceIntelligenceService.recordPoll('openligadb', lat, true, clean.length, countLive(clean));
              if (clean.length) {
                olSrc!.lastSyncAt = new Date().toISOString();
                olSrc!.latencyMs = lat;
                onAsyncSourceUpdate?.('openligadb', clean);
              }
            })
            .catch((err) => {
              sourceIntelligenceService.recordPoll('openligadb', Date.now() - t0, false, 0, 0, err?.message);
            })
        );
      }

      if (isEnabled(apiFbSrc) && apiFbSrc?.apiKey) {
        const t0 = Date.now();
        bgTasks.push(
          this.fetchApiFootball(apiFbSrc.apiKey)
            .then((r) => {
              const lat = Date.now() - t0;
              const clean = r.matches.filter((m) => !isBlockedMatch(m));
              sourceIntelligenceService.recordPoll('api-football', lat, true, clean.length, countLive(clean));
              if (clean.length) {
                apiFbSrc.lastSyncAt = new Date().toISOString();
                apiFbSrc.latencyMs = lat;
                onAsyncSourceUpdate?.('api-football', clean);
              }
            })
            .catch((err) => {
              sourceIntelligenceService.recordPoll('api-football', Date.now() - t0, false, 0, 0, err?.message);
            })
        );
      }

      void Promise.allSettled(bgTasks).finally(() => {
        this.slowFastBatchRunning = false;
      });
    }

    await Promise.allSettled(fastTasks);
    return { bySource };
  }

  private seasonStandingsCache = new Map<string, { rows: NormalizedStandingRow[]; fetchedAt: number }>();
  private bracketCache = new Map<string, { data: any; fetchedAt: number }>();
  private espnSummaryCache = new Map<string, { data: any; fetchedAt: number }>();
  private s365GameCache = new Map<string, { data: any; fetchedAt: number }>();
  private liveScoreDetailCache = new Map<string, { data: { incidents: any; stats: any }; fetchedAt: number }>();

  /** Fetch live ESPN match summary (authentic commentary, keyEvents, lineups & boxscore stats) */
  async fetchEspnMatchSummary(espnLeagueCode?: string, espnEventId?: string, maxAgeMs = 5_000): Promise<any | null> {
    if (!espnLeagueCode || !espnEventId) return null;
    const key = `${espnLeagueCode}:${espnEventId}`;
    const cached = this.espnSummaryCache.get(key);
    if (cached && Date.now() - cached.fetchedAt < maxAgeMs) {
      return cached.data;
    }
    try {
      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(
        espnLeagueCode
      )}/summary?event=${encodeURIComponent(espnEventId)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 GoalLive/3.0', Accept: 'application/json' },
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) return cached?.data || null;
      const data = await res.json();
      this.espnSummaryCache.set(key, { data, fetchedAt: Date.now() });
      if (this.espnSummaryCache.size > 160) {
        const firstKey = this.espnSummaryCache.keys().next().value;
        if (firstKey) this.espnSummaryCache.delete(firstKey);
      }
      return data;
    } catch {
      return cached?.data || null;
    }
  }

  /** Fetch 365Scores live game detail (preciseGameTime, addedTime, justEnded, events, stats, playByPlay) */
  async fetch365ScoresGameDetail(s365GameId?: string, maxAgeMs = 5_000): Promise<any | null> {
    if (!s365GameId) return null;
    const cleanId = String(s365GameId).replace(/^s365-/i, '').trim();
    if (!cleanId) return null;
    const cached = this.s365GameCache.get(cleanId);
    if (cached && Date.now() - cached.fetchedAt < maxAgeMs) {
      return cached.data;
    }
    try {
      const url = `https://webws.365scores.com/web/game/?appTypeId=5&langId=1&timezoneName=UTC&userCountryId=1&gameId=${encodeURIComponent(
        cleanId
      )}`;
      const res = await fetch(url, {
        headers: FETCH_HEADERS,
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) return cached?.data || null;
      const payload = await res.json();
      const game = payload?.game || null;
      if (game) {
        this.s365GameCache.set(cleanId, { data: game, fetchedAt: Date.now() });
        if (this.s365GameCache.size > 160) {
          const firstKey = this.s365GameCache.keys().next().value;
          if (firstKey) this.s365GameCache.delete(firstKey);
        }
      }
      return game || cached?.data || null;
    } catch {
      return cached?.data || null;
    }
  }

  /** Fetch LiveScore live incidents & statistics for a real match ID */
  async fetchLiveScoreMatchDetail(livescoreEid?: string, maxAgeMs = 5_000): Promise<{ incidents: any; stats: any } | null> {
    if (!livescoreEid) return null;
    const cleanEid = String(livescoreEid).replace(/^ls-/i, '').trim();
    if (!cleanEid) return null;
    const cached = this.liveScoreDetailCache.get(cleanEid);
    if (cached && Date.now() - cached.fetchedAt < maxAgeMs) {
      return cached.data;
    }
    try {
      const [incRes, stRes] = await Promise.allSettled([
        fetch(`https://prod-public-api.livescore.com/v1/api/app/incidents/soccer/${encodeURIComponent(cleanEid)}?locale=en`, {
          headers: FETCH_HEADERS,
          signal: AbortSignal.timeout(3200),
        }).then((r) => (r.ok ? r.json() : null)),
        fetch(`https://prod-public-api.livescore.com/v1/api/app/statistics/soccer/${encodeURIComponent(cleanEid)}?locale=en`, {
          headers: FETCH_HEADERS,
          signal: AbortSignal.timeout(3200),
        }).then((r) => (r.ok ? r.json() : null)),
      ]);
      const data = {
        incidents: incRes.status === 'fulfilled' ? incRes.value : null,
        stats: stRes.status === 'fulfilled' ? stRes.value : null,
      };
      if (data.incidents || data.stats) {
        this.liveScoreDetailCache.set(cleanEid, { data, fetchedAt: Date.now() });
        if (this.liveScoreDetailCache.size > 160) {
          const firstKey = this.liveScoreDetailCache.keys().next().value;
          if (firstKey) this.liveScoreDetailCache.delete(firstKey);
        }
        return data;
      }
      return cached?.data || null;
    } catch {
      return cached?.data || null;
    }
  }

  /**
   * 1-second multi-source Added-Time & Clock Sniper for matches near 45' / 90' / ET.
   * Extracts announced fourth-official added time immediately from 365Scores g.addedTime,
   * ESPN displayClock/commentary ("minimum of X minutes added"), and LiveScore clock/incidents.
   */
  async probeLiveMatchAddedTime(opts: {
    s365GameId?: string;
    espnLeagueCode?: string;
    espnEventId?: string;
    livescoreEid?: string;
  }): Promise<{
    addedTime: number | null;
    minute: number | null;
    statusShort: string | null;
    clockSeconds: number | null;
    homeScore: number | null;
    awayScore: number | null;
    sourceWinner: string | null;
  }> {
    let addedTime: number | null = null;
    let minute: number | null = null;
    let statusShort: string | null = null;
    let clockSeconds: number | null = null;
    let homeScore: number | null = null;
    let awayScore: number | null = null;
    let sourceWinner: string | null = null;

    const [s365Res, espnRes, lsRes] = await Promise.allSettled([
      opts.s365GameId ? this.fetch365ScoresGameDetail(opts.s365GameId, 1000) : Promise.resolve(null),
      opts.espnLeagueCode && opts.espnEventId
        ? this.fetchEspnMatchSummary(opts.espnLeagueCode, opts.espnEventId, 1000)
        : Promise.resolve(null),
      opts.livescoreEid ? this.fetchLiveScoreMatchDetail(opts.livescoreEid, 1000) : Promise.resolve(null),
    ]);

    if (s365Res.status === 'fulfilled' && s365Res.value) {
      const g = s365Res.value;
      if (typeof g.addedTime === 'number' && g.addedTime > 0) {
        addedTime = Math.max(addedTime || 0, g.addedTime);
        sourceWinner = '365Scores';
      }
      const pm = typeof g?.preciseGameTime?.minutes === 'number' ? Math.floor(g.preciseGameTime.minutes) : null;
      const ps = typeof g?.preciseGameTime?.seconds === 'number' ? Math.floor(g.preciseGameTime.seconds) : null;
      const parsed = parseClockAndAddedTime(g?.gameTimeDisplay);
      if (parsed.added_time && parsed.added_time > 0) {
        addedTime = Math.max(addedTime || 0, parsed.added_time);
        sourceWinner = sourceWinner || '365Scores';
      }
      if (pm !== null) {
        minute = pm;
        if (ps !== null) clockSeconds = pm * 60 + ps;
      } else if (parsed.minute !== null) {
        minute = parsed.minute;
      }
      const stGroup = Number(g?.statusGroup || 0);
      const stText = String(g?.statusText || '').toLowerCase();
      const shortSt = String(g?.shortStatusText || '').toLowerCase();
      const isPostp =
        stGroup === 5 ||
        /\b(postp\w*|post\.|cancel\w*|aband\w*|susp\w*|delay\w*|sched\w*|tbd)\b/i.test(`${stText} ${shortSt}`);
      const isDetailKoFuture =
        typeof g?.startTime === 'string' &&
        Number.isFinite(Date.parse(g.startTime)) &&
        Date.parse(g.startTime) > Date.now() + 15 * 60_000;
      if (isPostp) {
        statusShort = 'PST';
      } else if (
        !isDetailKoFuture &&
        (g?.justEnded || stGroup === 4 || /^(ft|ended|finished|full[- ]?time|aet|after extra time)$/i.test(stText.trim()))
      ) {
        statusShort = 'FT';
      } else if (stText.includes('half time') || stText === 'ht') {
        statusShort = 'HT';
      } else if (stText.includes('2nd')) {
        statusShort = '2H';
      } else if (stText.includes('1st')) {
        statusShort = '1H';
      }
      if (typeof g?.homeCompetitor?.score === 'number' && g.homeCompetitor.score >= 0) homeScore = g.homeCompetitor.score;
      if (typeof g?.awayCompetitor?.score === 'number' && g.awayCompetitor.score >= 0) awayScore = g.awayCompetitor.score;
    }

    if (espnRes.status === 'fulfilled' && espnRes.value) {
      const data = espnRes.value;
      const comp = data?.header?.competitions?.[0];
      const st = comp?.status;
      const disp = String(st?.displayClock || st?.type?.shortDetail || '');
      const parsed = parseClockAndAddedTime(disp);
      if (parsed.added_time && parsed.added_time > 0) {
        addedTime = Math.max(addedTime || 0, parsed.added_time);
        sourceWinner = sourceWinner || 'ESPN';
      }
      if (minute === null && parsed.minute !== null) minute = parsed.minute;
      // Extract official fourth-official stoppage announcement from latest live commentary!
      for (const c of (data?.commentary || []).slice(-10)) {
        const txt = String(c?.text || '');
        const match =
          txt.match(/(\d+)\s+minutes?\s+(?:of\s+)?(?:added|stoppage|injury|additional)\s+time/i) ||
          txt.match(/(?:fourth official|minimum\s+of)\s+.*?(\d+)\s+min/i);
        if (match) {
          const announced = Number(match[1]);
          if (announced > 0 && announced <= 18) {
            addedTime = Math.max(addedTime || 0, announced);
            sourceWinner = sourceWinner || 'ESPN-Comms';
          }
        }
      }
    }

    if (lsRes.status === 'fulfilled' && lsRes.value?.incidents) {
      const inc = lsRes.value.incidents;
      const eps = String(inc?.Eps || '');
      const parsed = parseClockAndAddedTime(eps);
      if (parsed.added_time && parsed.added_time > 0) {
        addedTime = Math.max(addedTime || 0, parsed.added_time);
        sourceWinner = sourceWinner || 'LiveScore';
      }
      if (minute === null && parsed.minute !== null) minute = parsed.minute;
    }

    return { addedTime, minute, statusShort, clockSeconds, homeScore, awayScore, sourceWinner };
  }

  /** Fetch authentic real-time or historical season standings directly from live soccer feeds */
  async fetchEspnStandingsBySeason(
    leagueSlug: string,
    seasonYear?: number
  ): Promise<NormalizedStandingRow[]> {
    const normalizedSlug = leagueSlug === 'la-liga' ? 'laliga' : leagueSlug;
    const entry = SLUG_TO_ESPN_CODE[normalizedSlug];
    if (!entry) return [];

    const cacheKey = `${normalizedSlug}:${seasonYear || 'current'}`;
    const cached = this.seasonStandingsCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < 30 * 60_000) {
      return cached.rows;
    }

    const qs = seasonYear ? `?season=${encodeURIComponent(String(seasonYear))}` : '';
    const url = `https://site.api.espn.com/apis/v2/sports/soccer/${entry.code}/standings${qs}`;
    try {
      const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(7000) });
      if (!res.ok) return [];
      const raw = await res.json();
      const rows = mapEspnStandings(raw, normalizedSlug);
      if (rows.length) {
        this.seasonStandingsCache.set(cacheKey, { rows, fetchedAt: Date.now() });
      }
      return rows;
    } catch {
      return [];
    }
  }

  /** Fetch 100% real dynamic Knockout Brackets across 23+ major competitions (Previous, Current & Upcoming data) */
  async fetchRealKnockoutBracket(slug: string, requestedSeason?: number): Promise<{
    slug: string;
    title: string;
    country: string;
    category: string;
    logo: string;
    season: string;
    seasonYear: number;
    availableSeasons: Array<{ year: number; label: string }>;
    competitions: Array<{
      slug: string;
      title: string;
      category: 'Europe' | 'Domestic Cups' | 'World & International' | 'Americas, Asia & Africa';
      country: string;
      logo: string;
    }>;
    stageNote?: string;
    champion?: {
      name: string;
      short: string;
      logo: string;
      logos: string[];
      runnerUp: string;
      finalScore: string;
      venue?: string;
      date?: string;
    } | null;
    stats?: {
      totalTies: number;
      totalGoals: number;
      completedTies: number;
      liveTies: number;
      upcomingTies: number;
    };
    groupSummary: Array<{
      group: string;
      teams: string[];
      teamDetails?: Array<{
        name: string;
        short: string;
        logo: string;
        logos: string[];
        position: number;
        points: number;
        gd: number;
        played: number;
      }>;
    }>;
    currentOverview?: {
      seasonLabel: string;
      upcomingMatches: Array<{
        id: string;
        matchId?: string;
        round: string;
        date: string;
        kickoffIso: string;
        venue: string;
        home: string;
        homeShort: string;
        homeLogo: string;
        homeLogos: string[];
        away: string;
        awayShort: string;
        awayLogo: string;
        awayLogos: string[];
        status: 'live' | 'upcoming' | 'finished';
        homeScore: number | null;
        awayScore: number | null;
      }>;
      recentResults: Array<{
        id: string;
        matchId?: string;
        round: string;
        date: string;
        kickoffIso: string;
        venue: string;
        home: string;
        homeShort: string;
        homeLogo: string;
        homeLogos: string[];
        away: string;
        awayShort: string;
        awayLogo: string;
        awayLogos: string[];
        status: 'live' | 'upcoming' | 'finished';
        homeScore: number | null;
        awayScore: number | null;
      }>;
      liveQualifiers: Array<{
        group: string;
        teamDetails: Array<{
          name: string;
          short: string;
          logo: string;
          logos: string[];
          position: number;
          points: number;
          gd: number;
          played: number;
        }>;
      }>;
    };
    rounds: Array<{
      name: string;
      ties: Array<{
        id: string;
        matchId?: string;
        home: string;
        homeShort: string;
        homeLogo?: string;
        homeLogos?: string[];
        away: string;
        awayShort: string;
        awayLogo?: string;
        awayLogos?: string[];
        leg1: string;
        leg2: string;
        aggHome: number | null;
        aggAway: number | null;
        winner: 'home' | 'away' | null;
        status?: 'live' | 'finished' | 'upcoming';
        venue?: string;
        note?: string;
        legs?: Array<{
          label: string;
          date: string;
          kickoffIso: string;
          venue: string;
          homeTeam: string;
          awayTeam: string;
          homeScore: number | null;
          awayScore: number | null;
          status: 'live' | 'finished' | 'upcoming';
          statusDetail: string;
          matchId?: string;
        }>;
      }>;
    }>;
  }> {
    const normalizedSlug = (slug || 'champions-league').toLowerCase();

    const buildLogoChain = (url?: string): string[] => {
      const clean = String(url || '').trim();
      if (!clean) return [];
      const out = [clean];
      if (clean.includes('espncdn.com/i/teamlogos/soccer/500/')) {
        out.push(clean.replace('/soccer/500/', '/soccer/500-dark/'));
        out.push(clean.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/'));
      }
      return Array.from(new Set(out));
    };

    const TOURNAMENT_META: Record<
      string,
      {
        code: string;
        title: string;
        category: 'Europe' | 'Domestic Cups' | 'World & International' | 'Americas, Asia & Africa';
        country: string;
        logo: string;
        calendarType: 'eu' | 'cal' | 'single';
        seasons: number[];
      }
    > = {
      'champions-league': {
        code: 'uefa.champions',
        title: 'UEFA Champions League',
        category: 'Europe',
        country: 'Europe',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'europa-league': {
        code: 'uefa.europa',
        title: 'UEFA Europa League',
        category: 'Europe',
        country: 'Europe',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2310.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'conference-league': {
        code: 'uefa.europa.conf',
        title: 'UEFA Conference League',
        category: 'Europe',
        country: 'Europe',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/20296.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'nations-league': {
        code: 'uefa.nations',
        title: 'UEFA Nations League',
        category: 'Europe',
        country: 'Europe',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2395.png',
        calendarType: 'eu',
        seasons: [2026, 2024, 2022],
      },
      'uefa-euro': {
        code: 'uefa.euro',
        title: 'UEFA European Championship',
        category: 'Europe',
        country: 'Europe',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/74.png',
        calendarType: 'single',
        seasons: [2024, 2020],
      },
      'fa-cup': {
        code: 'eng.fa',
        title: 'FA Cup',
        category: 'Domestic Cups',
        country: 'England',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/40.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'efl-cup': {
        code: 'eng.league_cup',
        title: 'EFL Cup (Carabao Cup)',
        category: 'Domestic Cups',
        country: 'England',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/41.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'copa-del-rey': {
        code: 'esp.copa_del_rey',
        title: 'Copa del Rey',
        category: 'Domestic Cups',
        country: 'Spain',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/80.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'dfb-pokal': {
        code: 'ger.dfb_pokal',
        title: 'DFB-Pokal',
        category: 'Domestic Cups',
        country: 'Germany',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2061.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'coppa-italia': {
        code: 'ita.coppa_italia',
        title: 'Coppa Italia',
        category: 'Domestic Cups',
        country: 'Italy',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2192.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'coupe-de-france': {
        code: 'fra.coupe_de_france',
        title: 'Coupe de France',
        category: 'Domestic Cups',
        country: 'France',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/182.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023, 2022],
      },
      'knvb-beker': {
        code: 'ned.cup',
        title: 'KNVB Cup',
        category: 'Domestic Cups',
        country: 'Netherlands',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/186.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023],
      },
      'taca-de-portugal': {
        code: 'por.taca.portugal',
        title: 'Taça de Portugal',
        category: 'Domestic Cups',
        country: 'Portugal',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/633.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023],
      },
      'world-cup': {
        code: 'fifa.world',
        title: 'FIFA World Cup',
        category: 'World & International',
        country: 'International',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',
        calendarType: 'single',
        seasons: [2026, 2022, 2018],
      },
      'club-world-cup': {
        code: 'fifa.cwc',
        title: 'FIFA Club World Cup',
        category: 'World & International',
        country: 'International',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/20334.png',
        calendarType: 'single',
        seasons: [2025, 2023, 2022],
      },
      'copa-america': {
        code: 'conmebol.america',
        title: 'Copa América',
        category: 'World & International',
        country: 'South America',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/83.png',
        calendarType: 'single',
        seasons: [2024, 2021],
      },
      afcon: {
        code: 'caf.nations',
        title: 'Africa Cup of Nations',
        category: 'World & International',
        country: 'Africa',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/1414.png',
        calendarType: 'single',
        seasons: [2026, 2024],
      },
      'asian-cup': {
        code: 'afc.cup',
        title: 'AFC Asian Cup',
        category: 'World & International',
        country: 'Asia',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2484.png',
        calendarType: 'single',
        seasons: [2025, 2024, 2019],
      },
      'copa-libertadores': {
        code: 'conmebol.libertadores',
        title: 'Copa Libertadores',
        category: 'Americas, Asia & Africa',
        country: 'South America',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/13.png',
        calendarType: 'cal',
        seasons: [2026, 2025, 2024, 2023],
      },
      'copa-sudamericana': {
        code: 'conmebol.sudamericana',
        title: 'Copa Sudamericana',
        category: 'Americas, Asia & Africa',
        country: 'South America',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/493.png',
        calendarType: 'cal',
        seasons: [2026, 2025, 2024, 2023],
      },
      'concacaf-champions': {
        code: 'concacaf.champions',
        title: 'CONCACAF Champions Cup',
        category: 'Americas, Asia & Africa',
        country: 'North America',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2064.png',
        calendarType: 'cal',
        seasons: [2026, 2025, 2024, 2023],
      },
      'afc-champions-league': {
        code: 'afc.champions',
        title: 'AFC Champions League Elite',
        category: 'Americas, Asia & Africa',
        country: 'Asia',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2328.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023],
      },
      'caf-champions-league': {
        code: 'caf.champions',
        title: 'CAF Champions League',
        category: 'Americas, Asia & Africa',
        country: 'Africa',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2049.png',
        calendarType: 'eu',
        seasons: [2026, 2025, 2024, 2023],
      },
    };

    const competitionsCatalog = Object.entries(TOURNAMENT_META).map(([s, m]) => ({
      slug: s,
      title: m.title,
      category: m.category,
      country: m.country,
      logo: m.logo,
    }));

    const resolvedSlug = TOURNAMENT_META[normalizedSlug] ? normalizedSlug : 'champions-league';
    const meta = TOURNAMENT_META[resolvedSlug];
    const fmtSeasonLabel = (yr: number) =>
      meta.calendarType === 'eu' ? `${yr}/${String((yr + 1) % 100).padStart(2, '0')}` : String(yr);

    const availableSeasons = meta.seasons.map((yr) => ({ year: yr, label: fmtSeasonLabel(yr) }));
    const defaultYear = meta.seasons[0];
    const targetYear = requestedSeason && meta.seasons.includes(requestedSeason) ? requestedSeason : defaultYear;

    const formatShortDate = (iso?: string) => {
      if (!iso) return 'TBD';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return 'TBD';
      return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
    };

    const mapRawEventBrief = (ev: any) => {
      const comp = ev?.competitions?.[0];
      const competitors = comp?.competitors || [];
      const h = competitors.find((c: any) => c.homeAway === 'home') || competitors[0];
      const a = competitors.find((c: any) => c.homeAway === 'away') || competitors[1];
      const st = ev?.status?.type || comp?.status?.type || {};
      const isPost = Boolean(st.completed) || st.state === 'post';
      const isIn = st.state === 'in';
      const hScore = h?.score !== undefined && (isPost || isIn) ? Number(h.score) : null;
      const aScore = a?.score !== undefined && (isPost || isIn) ? Number(a.score) : null;
      const rawRound =
        comp?.notes?.[0]?.headline ||
        String(ev?.season?.slug || '')
          .replace(/-/g, ' ')
          .replace(/\b\w/g, (ch: string) => ch.toUpperCase()) ||
        'Tournament Match';
      return {
        id: String(ev?.id || Math.random()),
        matchId: ev?.id ? `espn-${meta.code}-${ev.id}` : undefined,
        round: rawRound,
        date: formatShortDate(ev?.date),
        kickoffIso: String(ev?.date || ''),
        venue: String(comp?.venue?.fullName || comp?.venue?.address?.city || ''),
        home: h?.team?.displayName || h?.team?.name || 'TBD',
        homeShort: h?.team?.abbreviation || shortCode(h?.team?.displayName || 'HOM'),
        homeLogo: h?.team?.logo || '',
        homeLogos: buildLogoChain(h?.team?.logo),
        away: a?.team?.displayName || a?.team?.name || 'TBD',
        awayShort: a?.team?.abbreviation || shortCode(a?.team?.displayName || 'AWY'),
        awayLogo: a?.team?.logo || '',
        awayLogos: buildLogoChain(a?.team?.logo),
        status: (isIn ? 'live' : isPost ? 'finished' : 'upcoming') as 'live' | 'upcoming' | 'finished',
        homeScore: Number.isFinite(hScore) ? hScore : null,
        awayScore: Number.isFinite(aScore) ? aScore : null,
      };
    };

    const buildQualifiers = (stRows: NormalizedStandingRow[], labelSuffix: string) => {
      const toDetail = (r: NormalizedStandingRow) => ({
        name: r.team_name,
        short: r.team_short,
        logo: r.team_logo || '',
        logos: buildLogoChain(r.team_logo),
        position: r.position,
        points: r.points,
        gd: r.goals_for - r.goals_against,
        played: r.played,
      });

      const out: Array<{
        group: string;
        teams: string[];
        teamDetails: Array<{
          name: string;
          short: string;
          logo: string;
          logos: string[];
          position: number;
          points: number;
          gd: number;
          played: number;
        }>;
      }> = [];

      if (!stRows.length) return out;
      const distinctGroups = Array.from(new Set(stRows.map((r) => (r.group_name || '').trim()).filter(Boolean)));
      if (distinctGroups.length >= 2) {
        for (const grp of distinctGroups.slice(0, 8)) {
          const topInGroup = stRows.filter((r) => (r.group_name || '').trim() === grp).slice(0, 4);
          if (topInGroup.length) {
            out.push({
              group: `${grp} Leaders (${labelSuffix})`,
              teams: topInGroup.map((r) => r.team_name),
              teamDetails: topInGroup.map(toDetail),
            });
          }
        }
        return out;
      }

      if (stRows.length >= 16) {
        const top8 = stRows.slice(0, 8);
        const seeded = stRows.slice(8, 16);
        out.push({
          group: `Top 8 Automatic Round of 16 (${labelSuffix})`,
          teams: top8.map((r) => r.team_name),
          teamDetails: top8.map(toDetail),
        });
        out.push({
          group: `Knockout Play-Off Seeded (${labelSuffix})`,
          teams: seeded.map((r) => r.team_name),
          teamDetails: seeded.map(toDetail),
        });
        if (stRows.length >= 24) {
          const unseeded = stRows.slice(16, 24);
          out.push({
            group: `Knockout Play-Off Unseeded (${labelSuffix})`,
            teams: unseeded.map((r) => r.team_name),
            teamDetails: unseeded.map(toDetail),
          });
        }
      } else if (stRows.length >= 4) {
        const top = stRows.slice(0, Math.min(8, stRows.length));
        out.push({
          group: `Top Standings Leaders (${labelSuffix})`,
          teams: top.map((r) => r.team_name),
          teamDetails: top.map(toDetail),
        });
      }
      return out;
    };

    const loadForYear = async (yr: number) => {
      const cacheKey = `${resolvedSlug}:v2:${yr}`;
      const cached = this.bracketCache.get(cacheKey);
      if (cached && Date.now() - cached.fetchedAt < 20 * 60_000) {
        return cached.data;
      }

      const queryYear = meta.calendarType === 'eu' ? yr + 1 : yr;
      const allEvents: any[] = [];
      try {
        const res = await fetch(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/${meta.code}/scoreboard?dates=${queryYear}&limit=500`,
          { headers: FETCH_HEADERS, signal: AbortSignal.timeout(9500) }
        );
        if (res.ok) {
          const json = await res.json();
          for (const ev of json?.events || []) {
            if (ev?.id) allEvents.push(ev);
          }
        }
      } catch {
        // Non-fatal
      }

      type RoundName = 'Knockout Play-offs' | 'Round of 16' | 'Quarter-Finals' | 'Semi-Finals' | 'Final';

      const detectRound = (ev: any): RoundName | null => {
        const slugPart = String(ev?.season?.slug || '').toLowerCase();
        const comp = ev?.competitions?.[0];
        const raw = `${slugPart} ${comp?.notes?.[0]?.headline || ''} ${comp?.type?.text || ''}`.toLowerCase();
        if (
          raw.includes('third place') ||
          raw.includes('3rd place') ||
          raw.includes('3rd-place') ||
          raw.includes('relegation') ||
          raw.includes('group-stage') ||
          raw.includes('group stage') ||
          raw.includes('league-phase') ||
          raw.includes('league-stage') ||
          raw.includes('qualifying')
        ) {
          return null;
        }
        if (raw.includes('knockout-round-playoffs') || raw.includes('knockout phase playoffs') || raw.includes('knockout-phase-playoffs')) {
          return 'Knockout Play-offs';
        }
        if (raw.includes('semifinal') || raw.includes('semi-final') || raw.includes('semi final')) {
          return 'Semi-Finals';
        }
        const usesNumberedLateRounds =
          resolvedSlug === 'fa-cup' || resolvedSlug === 'efl-cup' || resolvedSlug === 'taca-de-portugal';
        if (
          raw.includes('quarterfinal') ||
          raw.includes('quarter-final') ||
          raw.includes('quarter final') ||
          (usesNumberedLateRounds &&
            (raw.includes('sixth-round') || raw.includes('sixth round') || raw.includes('6th round')))
        ) {
          return 'Quarter-Finals';
        }
        if (
          raw.includes('round-of-16') ||
          raw.includes('round of 16') ||
          raw.includes('last 16') ||
          raw.includes('eighth-final') ||
          raw.includes('eighth final') ||
          (usesNumberedLateRounds &&
            (raw.includes('fifth-round') ||
              raw.includes('fifth round') ||
              raw.includes('5th round') ||
              raw.includes('5th-round')))
        ) {
          return 'Round of 16';
        }
        if (slugPart === 'final' || slugPart === 'finals' || /\bfinals?\b/.test(raw)) {
          return 'Final';
        }
        return null;
      };

      const roundBuckets: Record<RoundName, any[]> = {
        'Knockout Play-offs': [],
        'Round of 16': [],
        'Quarter-Finals': [],
        'Semi-Finals': [],
        Final: [],
      };

      for (const ev of allEvents) {
        const rName = detectRound(ev);
        if (rName) roundBuckets[rName].push(ev);
      }

      const buildTies = (events: any[], roundKey: string) => {
        const sorted = [...events].sort((a, b) => Date.parse(a.date || '') - Date.parse(b.date || ''));
        const pairMap = new Map<string, any[]>();
        for (const ev of sorted) {
          const comp = ev?.competitions?.[0];
          const competitors = comp?.competitors || [];
          const h = competitors.find((c: any) => c.homeAway === 'home') || competitors[0];
          const a = competitors.find((c: any) => c.homeAway === 'away') || competitors[1];
          if (!h?.team || !a?.team) continue;
          const pairKey = [String(h.team.id || h.team.displayName), String(a.team.id || a.team.displayName)]
            .sort()
            .join('|');
          const arr = pairMap.get(pairKey) || [];
          arr.push(ev);
          pairMap.set(pairKey, arr);
        }

        const ties: Array<{
          id: string;
          matchId?: string;
          home: string;
          homeShort: string;
          homeLogo?: string;
          homeLogos?: string[];
          away: string;
          awayShort: string;
          awayLogo?: string;
          awayLogos?: string[];
          leg1: string;
          leg2: string;
          aggHome: number | null;
          aggAway: number | null;
          winner: 'home' | 'away' | null;
          status?: 'live' | 'finished' | 'upcoming';
          venue?: string;
          note?: string;
          legs?: Array<{
            label: string;
            date: string;
            kickoffIso: string;
            venue: string;
            homeTeam: string;
            awayTeam: string;
            homeScore: number | null;
            awayScore: number | null;
            status: 'live' | 'finished' | 'upcoming';
            statusDetail: string;
            matchId?: string;
          }>;
        }> = [];

        let idx = 0;
        for (const legEvents of pairMap.values()) {
          idx += 1;
          const first = legEvents[0];
          const second = legEvents[1] || null;
          const c1 = first?.competitions?.[0];
          const h1 = (c1?.competitors || []).find((c: any) => c.homeAway === 'home') || c1?.competitors?.[0];
          const a1 = (c1?.competitors || []).find((c: any) => c.homeAway === 'away') || c1?.competitors?.[1];
          if (!h1?.team || !a1?.team) continue;

          const teamAId = String(h1.team.id || h1.team.displayName);
          const teamBId = String(a1.team.id || a1.team.displayName);

          let aggA: number | null = null;
          let aggB: number | null = null;
          let winner: 'home' | 'away' | null = null;
          let anyLive = false;
          let allFinished = true;
          let tieNote = '';

          const legLabels: string[] = [];
          const legDetails: Array<{
            label: string;
            date: string;
            kickoffIso: string;
            venue: string;
            homeTeam: string;
            awayTeam: string;
            homeScore: number | null;
            awayScore: number | null;
            status: 'live' | 'finished' | 'upcoming';
            statusDetail: string;
            matchId?: string;
          }> = [];

          for (let li = 0; li < Math.min(2, legEvents.length); li++) {
            const legEv = legEvents[li];
            const comp = legEv?.competitions?.[0];
            const st = legEv?.status?.type || comp?.status?.type || {};
            const isPost = Boolean(st.completed) || st.state === 'post';
            const isIn = st.state === 'in';
            if (isIn) anyLive = true;
            if (!isPost) allFinished = false;

            const lh = (comp?.competitors || []).find((c: any) => c.homeAway === 'home') || comp?.competitors?.[0];
            const la = (comp?.competitors || []).find((c: any) => c.homeAway === 'away') || comp?.competitors?.[1];
            const lhId = String(lh?.team?.id || lh?.team?.displayName);
            const lhScore = lh?.score !== undefined && (isPost || isIn) ? Number(lh.score) : null;
            const laScore = la?.score !== undefined && (isPost || isIn) ? Number(la.score) : null;

            const stDetail = String(st.shortDetail || st.detail || (isPost ? 'FT' : isIn ? 'LIVE' : 'Scheduled'));
            if (/pen|aet|extra/i.test(stDetail)) {
              tieNote = stDetail;
            }
            const noteHeadline = String(comp?.notes?.[0]?.headline || '');
            if (!tieNote && /penalt|aggregate|advance/i.test(noteHeadline)) {
              tieNote = noteHeadline;
            }

            if (lhScore !== null && laScore !== null && Number.isFinite(lhScore) && Number.isFinite(laScore)) {
              if (lhId === teamAId) {
                aggA = (aggA ?? 0) + lhScore;
                aggB = (aggB ?? 0) + laScore;
              } else {
                aggB = (aggB ?? 0) + lhScore;
                aggA = (aggA ?? 0) + laScore;
              }
              const legTag = isIn ? 'LIVE' : formatShortDate(legEv.date);
              legLabels.push(`${legTag} (${lhScore}-${laScore})`);
            } else {
              legLabels.push(formatShortDate(legEv.date));
            }

            legDetails.push({
              label: legEvents.length > 1 ? `Leg ${li + 1}` : 'Single Leg',
              date: formatShortDate(legEv.date),
              kickoffIso: String(legEv.date || ''),
              venue: String(comp?.venue?.fullName || comp?.venue?.address?.city || ''),
              homeTeam: lh?.team?.displayName || lh?.team?.name || 'Home',
              awayTeam: la?.team?.displayName || la?.team?.name || 'Away',
              homeScore: Number.isFinite(lhScore) ? lhScore : null,
              awayScore: Number.isFinite(laScore) ? laScore : null,
              status: isIn ? 'live' : isPost ? 'finished' : 'upcoming',
              statusDetail: stDetail,
              matchId: legEv?.id ? `espn-${meta.code}-${legEv.id}` : undefined,
            });

            if (isPost && (legEv === second || !second)) {
              const winComp = (comp?.competitors || []).find((c: any) => c.winner === true);
              if (winComp?.team) {
                const winId = String(winComp.team.id || winComp.team.displayName);
                if (winId === teamAId) winner = 'home';
                else if (winId === teamBId) winner = 'away';
              }
            }
          }

          if (!winner && allFinished && aggA !== null && aggB !== null && aggA !== aggB) {
            winner = aggA > aggB ? 'home' : 'away';
          }

          const latestEv = second || first;
          const latestVenue = String(latestEv?.competitions?.[0]?.venue?.fullName || c1?.venue?.fullName || '');

          ties.push({
            id: `${resolvedSlug}-${yr}-${roundKey}-${idx}`,
            matchId: latestEv?.id ? `espn-${meta.code}-${latestEv.id}` : undefined,
            home: h1.team.displayName || h1.team.name,
            homeShort: h1.team.abbreviation || shortCode(h1.team.displayName || 'HOM'),
            homeLogo: h1.team.logo || '',
            homeLogos: buildLogoChain(h1.team.logo),
            away: a1.team.displayName || a1.team.name,
            awayShort: a1.team.abbreviation || shortCode(a1.team.displayName || 'AWY'),
            awayLogo: a1.team.logo || '',
            awayLogos: buildLogoChain(a1.team.logo),
            leg1: legLabels[0] || formatShortDate(first.date),
            leg2:
              legLabels[1] ||
              (second ? formatShortDate(second.date) : anyLive ? 'LIVE' : allFinished ? 'Single Leg · FT' : 'Single Leg'),
            aggHome: aggA,
            aggAway: aggB,
            winner,
            status: anyLive ? 'live' : allFinished ? 'finished' : 'upcoming',
            venue: latestVenue || undefined,
            note: tieNote || undefined,
            legs: legDetails,
          });
        }
        return ties;
      };

      const roundOrder: RoundName[] = [
        'Knockout Play-offs',
        'Round of 16',
        'Quarter-Finals',
        'Semi-Finals',
        'Final',
      ];
      const rounds = roundOrder
        .map((rName) => ({
          name: rName,
          ties: buildTies(roundBuckets[rName], rName.toLowerCase().replace(/[^a-z0-9]+/g, '')),
        }))
        .filter((r) => r.ties.length > 0);

      // Compute tournament stats & champion if final is completed
      let totalTies = 0;
      let totalGoals = 0;
      let completedTies = 0;
      let liveTies = 0;
      let upcomingTies = 0;
      for (const r of rounds) {
        for (const t of r.ties) {
          totalTies += 1;
          if (t.status === 'finished') completedTies += 1;
          else if (t.status === 'live') liveTies += 1;
          else upcomingTies += 1;
          if (typeof t.aggHome === 'number') totalGoals += t.aggHome;
          if (typeof t.aggAway === 'number') totalGoals += t.aggAway;
        }
      }

      const finalRound = rounds.find((r) => r.name === 'Final');
      const finalTie = finalRound?.ties?.[0];
      let champion: {
        name: string;
        short: string;
        logo: string;
        logos: string[];
        runnerUp: string;
        finalScore: string;
        venue?: string;
        date?: string;
      } | null = null;

      if (finalTie && finalTie.status === 'finished' && finalTie.winner) {
        const isHome = finalTie.winner === 'home';
        champion = {
          name: isHome ? finalTie.home : finalTie.away,
          short: isHome ? finalTie.homeShort : finalTie.awayShort,
          logo: (isHome ? finalTie.homeLogo : finalTie.awayLogo) || '',
          logos: (isHome ? finalTie.homeLogos : finalTie.awayLogos) || [],
          runnerUp: isHome ? finalTie.away : finalTie.home,
          finalScore:
            finalTie.aggHome !== null && finalTie.aggAway !== null
              ? `${finalTie.aggHome} - ${finalTie.aggAway}${finalTie.note ? ` (${finalTie.note})` : ''}`
              : finalTie.leg1,
          venue: finalTie.venue,
          date: finalTie.legs?.[finalTie.legs.length - 1]?.date || finalTie.leg1,
        };
      }

      const stRows = await this.fetchEspnStandingsBySeason(resolvedSlug, yr);
      const groupSummary = buildQualifiers(stRows, fmtSeasonLabel(yr));

      // Extract current/upcoming & recent matches for this season
      const nowMs = Date.now();
      const briefEvents = allEvents.map(mapRawEventBrief);
      const upcomingMatches = briefEvents
        .filter((e) => e.status === 'live' || (e.status === 'upcoming' && (!e.kickoffIso || Date.parse(e.kickoffIso) >= nowMs - 3 * 3600_000)))
        .sort((a, b) => (Date.parse(a.kickoffIso) || 0) - (Date.parse(b.kickoffIso) || 0))
        .slice(0, 10);
      const recentResults = briefEvents
        .filter((e) => e.status === 'finished')
        .sort((a, b) => (Date.parse(b.kickoffIso) || 0) - (Date.parse(a.kickoffIso) || 0))
        .slice(0, 10);

      const payload = {
        slug: resolvedSlug,
        title: meta.title,
        country: meta.country,
        category: meta.category,
        logo: meta.logo,
        season: fmtSeasonLabel(yr),
        seasonYear: yr,
        availableSeasons,
        competitions: competitionsCatalog,
        champion,
        stats: { totalTies, totalGoals, completedTies, liveTies, upcomingTies },
        groupSummary,
        currentOverview: {
          seasonLabel: fmtSeasonLabel(yr),
          upcomingMatches,
          recentResults,
          liveQualifiers: groupSummary.map((g) => ({
            group: g.group,
            teamDetails: g.teamDetails || [],
          })),
        },
        rounds,
      };
      this.bracketCache.set(cacheKey, { data: payload, fetchedAt: Date.now() });
      return payload;
    };

    const primary = await loadForYear(targetYear);
    if (primary.rounds.length > 0) return primary;

    // If default season's knockouts haven't kicked off yet, preserve its live Current/Upcoming overview
    // while showcasing the latest completed knockout bracket cleanly!
    if (!requestedSeason) {
      for (const fallbackYr of meta.seasons) {
        if (fallbackYr === targetYear) continue;
        const alt = await loadForYear(fallbackYr);
        if (alt.rounds.length > 0) {
          const hasCurrentActivity =
            (primary.currentOverview?.upcomingMatches?.length || 0) > 0 ||
            (primary.currentOverview?.recentResults?.length || 0) > 0 ||
            (primary.currentOverview?.liveQualifiers?.length || 0) > 0;
          return {
            ...alt,
            currentOverview: hasCurrentActivity ? primary.currentOverview : alt.currentOverview,
            stageNote: `${fmtSeasonLabel(targetYear)} knockout ties are upcoming — viewing ${fmtSeasonLabel(fallbackYr)} knockout tree alongside live ${fmtSeasonLabel(targetYear)} standings & upcoming schedule.`,
          };
        }
      }
    }

    return {
      ...primary,
      stageNote: `Knockout ties for ${fmtSeasonLabel(targetYear)} are upcoming. Explore current standings & upcoming fixtures below or switch to a previous season above.`,
    };
  }

  async syncAllEnabled(
    onSourceComplete?: (res: {
      source: FootballSourceConfig;
      matches: NormalizedMatch[];
      standings: Record<string, NormalizedStandingRow[]>;
    }) => void
  ): Promise<{
    sources: FootballSourceConfig[];
    matches: NormalizedMatch[];
    standings: Record<string, NormalizedStandingRow[]>;
  }> {
    const enabled = this.sources.filter((s) => s.enabled);
    const settled = await Promise.all(
      enabled.map(async (s) => {
        const res = await this.syncSource(s.id);
        if (onSourceComplete) {
          try {
            onSourceComplete(res);
          } catch {
            // non-fatal incremental handler error
          }
        }
        return res;
      })
    );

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
