export type StreamProtocol = 'hls' | 'direct' | 'youtube' | 'twitch' | 'dash';

export type StreamHealthStatus = 'healthy' | 'degraded' | 'offline' | 'unchecked';

export type ConnectionQualityLabel =
  | 'Excellent Connection'
  | 'Good Connection'
  | 'Reconnecting'
  | 'Switching Stream'
  | 'Backup Source Active'
  | 'All Sources Unavailable';

export type ChannelCategory =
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

export interface StreamHeaders {
  referer?: string;
  userAgent?: string;
}

export interface StreamCheckHistoryEntry {
  ts: string;
  status: StreamHealthStatus;
  latencyMs: number | null;
  startupMs: number | null;
  note: string;
}

export interface StreamSourceRecord {
  id: string;
  channelId: string;
  repositoryId: string;
  repositoryName: string;
  repositoryUrl: string;
  playlistRef: string;
  originalName: string;
  streamUrl: string;
  proxyUrl: string;
  streamHeaders?: StreamHeaders;
  protocol: StreamProtocol;
  priority: number; // manual priority boost (default 50, range 1..100)
  disabled: boolean;
  removedFromSource: boolean;
  healthStatus: StreamHealthStatus;
  healthScore: number; // 0..100 weighted ranking score
  latencyMs: number | null;
  startupMs: number | null;
  segmentSuccessRate: number; // 0..1
  bufferingCount: number;
  resolution: string | null;
  bandwidthBps: number | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastFailedAt: string | null;
  lastError: string | null;
  failureCount: number;
  consecutiveFailures: number;
  cooldownUntil: number;
  history: StreamCheckHistoryEntry[];
}

export interface UnifiedChannelRecord {
  id: string;
  canonicalName: string;
  alternativeNames: string[];
  logo: string;
  country: string;
  language: string;
  category: ChannelCategory;
  group: string;
  epgId: string;
  active: boolean;
  preferredSourceId: string | null;
  activeSourceId: string | null;
  sourceIds: string[];
  lastHealthCheckAt: string | null;
  leagues: string[];
  isUhd: boolean;
  manualMergeLocked: boolean;
  manualOrder?: number | null;
}

export interface RawDiscoveredEntry {
  originalName: string;
  streamUrl: string;
  streamHeaders?: StreamHeaders;
  logo: string;
  country: string;
  language: string;
  group: string;
  epgId: string;
  repositoryId: string;
  repositoryName: string;
  repositoryUrl: string;
  playlistRef: string;
  protocolHint?: StreamProtocol;
  resolutionHint?: string | null;
  explicitCategory?: ChannelCategory;
}

export interface RepositorySourceRecord {
  id: string;
  name: string;
  url: string;
  urls?: string[];
  type: 'builtin' | 'github-repo' | 'm3u-url' | 'json-url' | 'xmltv-url';
  enabled: boolean;
  status: 'ready' | 'syncing' | 'upstream_unavailable';
  lastSynced: string | null;
  channelCount: number;
  sourceCount: number;
  addedUrlsCount: number;
  removedUrlsCount: number;
  discoveredFiles: string[];
  epgUrls: string[];
  defaultCountry?: string;
  note?: string;
}

export type ReferenceSourceCategory =
  | 'web-portal'
  | 'github-topic'
  | 'github-app'
  | 'android-app'
  | 'playlist-shortlink';

export interface ReferenceSourceRecord {
  id: string;
  name: string;
  url: string;
  category: ReferenceSourceCategory;
  country?: string;
  description: string;
  notes?: string;
  enabled: boolean;
  addedAt: string;
}

export interface HealthMonitorConfig {
  intervalMs: number;
  timeoutMs: number;
  retryLimit: number;
  failureThreshold: number;
  recoveryIntervalMs: number;
  maxConcurrentChecks: number;
  cacheTtlMs: number;
}

export interface DuplicateCandidate {
  channelAId: string;
  channelAName: string;
  channelBId: string;
  channelBName: string;
  confidence: number;
  reasons: string[];
}

export interface PublicTvChannel {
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
  category: ChannelCategory;
  source_pack: string;
  is_uhd: boolean;
  leagues: string[];
  epg_id?: string;
  status: 'live' | 'offline' | 'unchecked';
  source_count: number;
  healthy_source_count: number;
  active_source_number: number;
  active_quality: string | null;
  active_latency_ms: number | null;
  last_checked_at: string | null;
}
