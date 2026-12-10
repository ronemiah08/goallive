export type ConnectionQualityLabel =
  | 'Excellent Connection'
  | 'Good Connection'
  | 'Reconnecting'
  | 'Switching Stream'
  | 'Backup Source Active'
  | 'All Sources Unavailable';

export interface TvChannel {
  id: string;
  name: string;
  alternativeNames?: string[];
  stream_url: string;
  proxy_url: string;
  stream_type: 'hls' | 'direct' | 'youtube' | 'twitch';
  logo: string;
  country: string;
  language?: string;
  group: string;
  category:
    | 'Sports 4K'
    | 'Sports'
    | 'Movies'
    | 'News'
    | 'Entertainment'
    | 'Kids'
    | 'Documentary'
    | 'Music'
    | 'Bangladesh'
    | 'Middle East'
    | 'India / JioTV'
    | 'Public TV';
  source_pack: string;
  is_uhd: boolean;
  leagues: string[];
  epg_id?: string;
  status: 'live' | 'offline' | 'unchecked';
  source_count?: number;
  healthy_source_count?: number;
  active_source_number?: number;
  active_quality?: string | null;
  active_latency_ms?: number | null;
  last_checked_at?: string | null;
  is_free_stream?: boolean;
}

export interface ActiveStreamSourceInfo {
  sourceId: string;
  streamUrl: string;
  proxyUrl: string;
  streamType: 'hls' | 'direct' | 'youtube' | 'twitch';
  protocol: string;
  status: 'healthy' | 'degraded' | 'offline' | 'unchecked';
  quality: string | null;
  bandwidthBps: number | null;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  healthScore: number;
  sourceNumber: number;
  totalSources: number;
}

export interface PlaylistPack {
  id: string;
  name: string;
  source: string;
  type: 'builtin' | 'remote' | 'custom';
  channelCount: number;
  lastSynced: string | null;
  status: 'ready' | 'syncing' | 'upstream_unavailable';
  note?: string;
}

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
  matchCount?: number;
  top_scorers?: {
    player_id: number | string;
    name: string;
    photo?: string;
    team_name: string;
    team_logo?: string;
    goals: number;
    assists?: number;
  }[];
}

export interface MatchEvent {
  minute: number;
  added_time?: number | null;
  team: 'home' | 'away';
  type: string;
  player: string;
  detail: string;
}

export interface MatchStat {
  label: string;
  home: string | number;
  away: string | number;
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

export interface MatchHighlightVideo {
  title: string;
  competition: string;
  matchviewUrl: string;
  thumbnail: string;
  embedHtml?: string;
  date: string;
}

export interface FootballSourceConfig {
  id: string;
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
  sourceId?: string;
  note: string;
}

export interface MatchItem {
  id: string;
  source_id?: string;
  league_slug: string;
  league_name: string;
  league_rank?: number;
  home_name: string;
  home_short: string;
  home_color: string;
  home_logo: string;
  home_logos?: string[];
  away_name: string;
  away_short: string;
  away_color: string;
  away_logo: string;
  away_logos?: string[];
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
  referee?: string;
  round?: string;
  stream_url?: string | null;
  stream_note?: string | null;
  home_formation?: string | null;
  away_formation?: string | null;
  consensus_sources?: string[];
  truth_score?: number;
  broadcasts?: string[];
  last_event?: LiveMatchEventAlert | null;
  highlights?: MatchHighlightVideo[];
  events?: MatchEvent[];
  statistics?: MatchStat[];
  lineups?: {
    team: string;
    formation: string;
    startXI: { number: number; name: string; pos: string }[];
  }[];
  commentary?: { minute: number; added_time?: number | null; text: string }[];
  recommended_channels?: TvChannel[];
}

export interface StandingRow {
  league_slug: string;
  position: number;
  team_name: string;
  team_short: string;
  team_logo: string;
  team_logos?: string[];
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

export interface NotificationPrefs {
  goalAlerts: boolean;
  kickoffReminders: boolean;
  channelHealthAlerts: boolean;
  favoriteOnly: boolean;
}

export interface PublicReleaseInfo {
  version: string;
  buildNumber: string;
  releaseNotes: string;
  showMobileApkBanner: boolean;
  appDisplayName: string;
  supportEmail: string;
  hasDirectApk: boolean;
  apkSourceType: 'hosted' | 'mirror' | 'source-kit';
  apkFileSize: number;
  apkSha256: string;
  uploadedAt: string | null;
  directApkUrl: string | null;
  androidKitZipUrl: string;
  updatedAt: string;
}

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

export interface PublicSiteSettings {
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
  iosAppStoreUrl: string;
  iosTestFlightUrl: string;
  androidPlayStoreUrl: string;
  androidTvApkUrl: string;
  updatedAt: string;
}

export interface AdminMatchSummary {
  id: string;
  league_slug: string;
  league_name: string;
  home_name: string;
  home_short: string;
  away_name: string;
  away_short: string;
  kickoff: string;
  status: string;
  status_short: string;
  minute: number | null;
  home_score: number | null;
  away_score: number | null;
  venue: string;
  stream_note: string;
  source_id: string;
  isCustom: boolean;
  isFeatured: boolean;
  hasOverride: boolean;
  isHidden: boolean;
}

export type BrandAssetSlot = 'logo' | 'icon' | 'app-icon' | 'favicon' | 'social';

export interface BrandConceptPalette {
  primaryDark: string;
  primaryLight: string;
  secondaryAccent: string;
  darkBg: string;
  lightBg: string;
}

export interface BrandConceptAssets {
  logo: string;
  icon: string;
  appIcon: string;
  favicon: string;
  social: string;
}

export interface BrandConceptItem {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  styleNote: string;
  weekOrder: number;
  enabledInRotation: boolean;
  isBuiltIn: boolean;
  palette: BrandConceptPalette;
  uploadedAssets: Partial<Record<BrandAssetSlot, string>>;
  uploadedSlots?: BrandAssetSlot[];
  assets: BrandConceptAssets;
  createdAt: string;
  updatedAt: string;
}

export interface PublicBrandState {
  rotationMode: 'manual' | 'weekly';
  rotationIntervalDays: number;
  rotationStartAt: string;
  currentWeekNumber: number;
  nextRotationAt: string;
  activeConcept: BrandConceptItem & {
    paletteHsl: {
      primaryDark: string;
      primaryDarkFg: string;
      primaryLight: string;
      primaryLightFg: string;
    };
  };
  nextScheduledConcept: {
    id: string;
    name: string;
    weekOrder: number;
  };
  activeAssets: Record<BrandAssetSlot, string>;
  hasIndividualOverrides: boolean;
  slotOverrides: Partial<Record<BrandAssetSlot, string>>;
  rotationCount: number;
  updatedAt: string;
}

export interface AdminBrandOverview extends PublicBrandState {
  concepts: BrandConceptItem[];
}

export interface MatchAlertSubscription {
  matchId: string;
  home_name: string;
  away_name: string;
  home_short: string;
  away_short: string;
  league_name: string;
  kickoff: string;
  venue: string;
  subscribedAt: string;
  lastStatus?: string;
  lastScoreKey?: string;
  liveSummary?: {
    title: string;
    body: string;
    statusLabel: string;
  };
}

export interface LiveAlertNotification {
  id: string;
  matchId: string;
  title: string;
  body: string;
  statusLabel: string;
  timestamp: string;
}

export interface AdminAnalyticsData {
  summary: {
    totalVisits: number;
    todayVisits: number;
    uniqueVisitors: number;
    todayUniqueVisitors: number;
    registeredUsersCount: number;
    todaySignups: number;
    guestIpProfilesCount: number;
    totalAlertSubscribers: number;
    totalActiveAlerts: number;
    totalSavedFavorites: number;
  };
  dailySeries: Array<{
    date: string;
    visits: number;
    uniqueVisitors: number;
    signups: number;
  }>;
  deviceBreakdown: Array<{
    device: string;
    count: number;
  }>;
  topPages: Array<{
    path: string;
    title: string;
    entityType: 'home' | 'match' | 'tv_channel' | 'league' | 'team' | 'player' | 'page';
    entityId?: string;
    visits: number;
    uniqueVisitors: number;
    lastVisitedAt: string;
  }>;
  registeredUsers: Array<{
    id: string;
    name: string;
    email: string;
    isAdmin: boolean;
    createdAt: string;
    lastLoginAt: string;
    lastIp?: string;
    loginCount?: number;
    visitCount: number;
    favoriteChannelsCount: number;
    favoriteMatchesCount: number;
    matchAlertsCount: number;
    device: string;
    os: string;
    browser: string;
    lastPath: string;
  }>;
  guestVisitors: Array<{
    ip: string;
    device: string;
    browser: string;
    os: string;
    visitCount: number;
    favoriteChannelsCount: number;
    favoriteMatchesCount: number;
    matchAlertsCount: number;
    matchAlerts: Array<{
      matchId: string;
      label: string;
      league: string;
    }>;
    firstSeenAt: string;
    lastSeenAt: string;
    lastPath: string;
  }>;
  recentEvents: Array<{
    id: string;
    type:
      | 'page_visit'
      | 'user_signup'
      | 'user_login'
      | 'password_reset'
      | 'favorite_tv'
      | 'favorite_match'
      | 'match_alert_on'
      | 'match_alert_off'
      | 'tv_play';
    path: string;
    title: string;
    ip: string;
    userId?: string;
    userEmail?: string;
    userName?: string;
    device: string;
    browser: string;
    os: string;
    referrer?: string;
    meta?: string;
    timestamp: string;
  }>;
}

