export type ConsensusStatus =
  | 'VERIFIED_CONSENSUS'
  | 'VAR_DISPUTED'
  | 'SINGLE_SOURCE_FALLBACK'
  | 'ADMIN_OVERRIDE';

export type MatchLifecycleStatus = 'LIVE' | 'HT' | 'FT' | 'SCHEDULED' | 'POSTPONED';

export type KeyEventType = 'GOAL' | 'PENALTY' | 'RED_CARD' | 'YELLOW_CARD' | 'VAR' | 'SUBSTITUTION';

export interface MatchKeyEvent {
  id: string;
  minute: number;
  addedTime?: number;
  type: KeyEventType;
  team: 'home' | 'away';
  player: string;
  assist?: string;
  detail: string;
  /** Offset in seconds from live edge (negative number, e.g. -940) for DVR jump-to-replay */
  dvrOffsetSec?: number;
}

export interface TacticalPlayer {
  id: string;
  number: number;
  name: string;
  position: 'GK' | 'DEF' | 'MID' | 'FWD';
  rating: number;
  /** Normalized coordinates on pitch (0-100) */
  x: number;
  y: number;
  goals?: number;
  assists?: number;
  yellowCard?: boolean;
  redCard?: boolean;
  isCaptain?: boolean;
}

export interface MatchTacticalLineup {
  formation: string;
  coach: string;
  starters: TacticalPlayer[];
}

export interface MatchLiveStats {
  possession: [number, number];
  expectedGoals: [number, number];
  shotsTotal: [number, number];
  shotsOnTarget: [number, number];
  bigChances: [number, number];
  passesCompleted: [number, number];
  passAccuracy: [number, number];
  corners: [number, number];
  fouls: [number, number];
  saves: [number, number];
}

export interface MomentumPoint {
  minute: number;
  /** Positive favors home (+1 to +100), negative favors away (-100 to -1) */
  pressure: number;
  homeWinProb: number;
  drawProb: number;
  awayWinProb: number;
  event?: KeyEventType;
}

export interface PitchRadarState {
  ballX: number;
  ballY: number;
  possessionTeam: 'home' | 'away';
  zone: 'HOME_BOX' | 'HOME_HALF' | 'MIDFIELD' | 'AWAY_HALF' | 'AWAY_BOX';
  actionLabel: string;
  dangerLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  updatedAt: string;
}

export interface H2HRecord {
  date: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
}

export interface LeagueStandingEntry {
  rank: number;
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalDiff: number;
  points: number;
  form: Array<'W' | 'D' | 'L'>;
}

export interface SourceVote {
  sourceId: string;
  sourceName: string;
  homeScore: number;
  awayScore: number;
  minute: number;
  status: MatchLifecycleStatus;
  latencyMs: number;
  fetchedAt: string;
  isStale: boolean;
  error?: string;
}

export interface ConsensusReport {
  matchId: string;
  matchLabel: string;
  status: ConsensusStatus;
  agreedSources: number;
  totalSources: number;
  winningScore: { home: number; away: number };
  winningMinute: number;
  verificationTimeMs: number;
  tieBreakerUsed: boolean;
  tieBreakerSource?: string;
  disputeReason?: string;
  proofSummary: string;
  verifiedAt: string;
  votes: SourceVote[];
  manualOverrideBy?: string;
}

export interface Match {
  id: string;
  slug: string;
  league: string;
  leagueCountry: string;
  venue: string;
  kickoffIso: string;
  status: MatchLifecycleStatus;
  minute: number;
  addedTime?: number;
  homeTeam: {
    id: string;
    name: string;
    shortName: string;
    primaryColor: string;
    logoUrl?: string;
  };
  awayTeam: {
    id: string;
    name: string;
    shortName: string;
    primaryColor: string;
    logoUrl?: string;
  };
  homeScore: number;
  awayScore: number;
  events: MatchKeyEvent[];
  stats: MatchLiveStats;
  lineups: {
    home: MatchTacticalLineup;
    away: MatchTacticalLineup;
  };
  momentum: MomentumPoint[];
  radar: PitchRadarState;
  h2h: H2HRecord[];
  standings: LeagueStandingEntry[];
  consensus: ConsensusReport;
  linkedChannelId?: string;
}

export type StreamProtocol = 'hls' | 'dash' | 'll-cmaf';
export type StreamHealthState = 'ONLINE' | 'DEGRADED' | 'OFFLINE' | 'PROBING';
export type VideoResolutionTier = '4K' | '1080p60' | '1080p' | '720p' | '480p' | 'SD';

export interface DRMConfig {
  widevineLicenseUrl?: string;
  playReadyLicenseUrl?: string;
  fairPlayLicenseUrl?: string;
  fairPlayCertificateUrl?: string;
  clearKeys?: Record<string, string>;
  robustness?: 'SW_SECURE_CRYPTO' | 'SW_SECURE_DECODE' | 'HW_SECURE_CRYPTO' | 'HW_SECURE_ALL';
  customHeaders?: Record<string, string>;
}

export interface StreamHealth {
  state: StreamHealthState;
  httpStatus: number;
  validManifest: boolean;
  segmentsAdvancing: boolean;
  lastMediaSequence: number | null;
  ttfbMs: number;
  detectedResolution: VideoResolutionTier;
  bandwidthKbps: number;
  checkedAt: string;
  consecutiveFailures: number;
  errorReason?: string;
}

export interface StreamSourceCandidate {
  id: string;
  label: string;
  cdnName: string;
  url: string;
  protocol: StreamProtocol;
  priority: number;
  requiresProxy: boolean;
  headers?: Record<string, string>;
  drm?: DRMConfig;
  health: StreamHealth;
}

export interface EPGItem {
  id: string;
  channelId: string;
  title: string;
  subtitle?: string;
  category: string;
  startTimeIso: string;
  endTimeIso: string;
  isLiveEvent: boolean;
  is4K?: boolean;
  isHDR?: boolean;
  isAtmos?: boolean;
}

export interface StreamChannel {
  id: string;
  number: number;
  name: string;
  shortName: string;
  category: 'Live Sports' | 'News' | 'Entertainment' | '4K UHD' | 'MENA Sports' | 'Movies & Series';
  country: string;
  logoUrl?: string;
  badges: Array<'4K' | 'HDR' | 'ATMOS' | 'HD' | 'LL-HLS' | 'DRM'>;
  activeSourceIndex: number;
  sources: StreamSourceCandidate[];
  epg: EPGItem[];
  dvrWindowSec: number;
  keyMarkers: MatchKeyEvent[];
  linkedMatchId?: string;
  viewers: number;
}

export interface SignedTokenPayload {
  channelId: string;
  sourceId: string;
  url: string;
  exp: number;
  sig: string;
  proxiedUrl: string;
}

export interface WatchPartyMessage {
  id: string;
  roomId: string;
  userId: string;
  userName: string;
  userColor: string;
  text: string;
  createdAt: string;
  isSystem?: boolean;
}

export interface WatchPartyPollOption {
  id: string;
  label: string;
  votes: number;
}

export interface WatchPartyPoll {
  id: string;
  roomId: string;
  question: string;
  options: WatchPartyPollOption[];
  totalVotes: number;
  updatedAt: string;
}

export interface WatchPartyReaction {
  id: string;
  roomId: string;
  emoji: string;
  userName: string;
  createdAt: string;
}

export interface WatchPartyRoomSnapshot {
  roomId: string;
  onlineCount: number;
  messages: WatchPartyMessage[];
  poll: WatchPartyPoll;
}

export type AuditSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'CRITICAL';
export type AuditCategory = 'CONSENSUS' | 'FAILOVER' | 'DISCOVERY' | 'SECURITY' | 'ADMIN' | 'QUARANTINE';

export interface AdminAuditLog {
  id: string;
  timestamp: string;
  category: AuditCategory;
  severity: AuditSeverity;
  title: string;
  detail: string;
  entityId?: string;
  latencyMs?: number;
}

export interface ApiSourceQuota {
  sourceId: string;
  sourceName: string;
  status: 'HEALTHY' | 'DEGRADED' | 'QUARANTINED';
  requestsUsed: number;
  requestsLimit: number;
  avgLatencyMs: number;
  errorRatePct: number;
  lastSuccessAt: string | null;
  quarantineUntil: string | null;
}

export interface PlatformTelemetrySnapshot {
  engineStartedAt: string;
  consensusCycles: number;
  streamProbeCycles: number;
  activeWsClients: number;
  activeWatchPartyUsers: number;
  cacheBackend: 'redis' | 'memory';
  cacheHitRatioPct: number;
  cacheEntries: number;
  estimatedBandwidthMbps: number;
  apiQuotas: ApiSourceQuota[];
  latencySeries: Array<{ ts: string; consensusMs: number; streamTtfbMs: number; viewers: number }>;
}

export interface PlayerStatsForNerds {
  engine: 'Shaka Player' | 'HLS.js' | 'Native HLS';
  protocol: string;
  resolution: string;
  framerate: number;
  bitrateKbps: number;
  estimatedBandwidthKbps: number;
  bufferAheadSec: number;
  liveLatencySec: number;
  droppedFrames: number;
  decodedFrames: number;
  streamUrl: string;
  activeCdn: string;
  drmSystem: string;
}

export type RealtimeWsMessage =
  | { type: 'welcome'; clientId: string; serverTime: string }
  | { type: 'scores:snapshot'; matches: Match[] }
  | { type: 'scores:update'; matches: Match[]; reports: ConsensusReport[] }
  | { type: 'streams:snapshot'; channels: StreamChannel[] }
  | { type: 'streams:failover'; channelId: string; fromSourceId: string; toSourceId: string; reason: string; channel: StreamChannel }
  | { type: 'admin:audit'; log: AdminAuditLog }
  | { type: 'admin:telemetry'; telemetry: PlatformTelemetrySnapshot }
  | { type: 'party:snapshot'; snapshot: WatchPartyRoomSnapshot }
  | { type: 'party:message'; message: WatchPartyMessage }
  | { type: 'party:reaction'; reaction: WatchPartyReaction }
  | { type: 'party:poll'; poll: WatchPartyPoll }
  | { type: 'party:presence'; roomId: string; onlineCount: number };
