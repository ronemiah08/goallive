import fs from 'node:fs';
import path from 'node:path';
import { isBlockedCountry, isBlockedTvChannel } from '../blockedContent.ts';
import { CUSTOM_MENA_VERIFIED_M3U } from '../data/customMenaM3u.ts';
import { CUSTOM_PLAYZTV_ISCREEN_M3U } from '../data/customPlayzTvM3u.ts';
import { CUSTOM_UK_SPORTS_M3U } from '../data/customSportsM3u.ts';
import { assertSafePublicHttpUrl } from '../security.ts';
import {
  buildIdentitySignature,
  chooseBetterCanonicalName,
  detectStreamProtocol,
  findCandidateDuplicates,
  inferEntryCategory,
  inferLeagues,
  scoreChannelMatch,
  slugId,
  type ChannelIdentitySignature,
} from './channelMatcher.ts';
import {
  applyProbeResultToSource,
  checkStreamHealthWithDedupe,
  computeStreamHealthScore,
  DEFAULT_HEALTH_CONFIG,
} from './healthMonitor.ts';
import {
  cleanTrackedSourceUrl,
  ensureIptvOrgCountriesLoaded,
  getIptvOrgMetadata,
  isAdultChannelEntry,
  parseM3uEntries,
  scanAndImportRepository,
  type XmlTvChannelMeta,
} from './sourceParsers.ts';
import type {
  ChannelCategory,
  ConnectionQualityLabel,
  DuplicateCandidate,
  HealthMonitorConfig,
  PublicTvChannel,
  RawDiscoveredEntry,
  ReferenceSourceCategory,
  ReferenceSourceRecord,
  RepositorySourceRecord,
  StreamHeaders,
  StreamSourceRecord,
  UnifiedChannelRecord,
} from './types.ts';
import { isoCodeToFlag, WORLD_COUNTRIES_FALLBACK, WORLD_COUNTRY_NAME_BY_CODE } from './worldCountries.ts';

const VALID_CHANNEL_CATEGORIES: ChannelCategory[] = [
  'Sports 4K',
  'Sports',
  'Movies',
  'News',
  'Entertainment',
  'Kids',
  'Documentary',
  'Music',
  'Bangladesh',
  'Middle East',
  'India / JioTV',
  'Public TV',
];

const STATE_PATH = path.resolve(process.cwd(), 'server/data/iptv-engine-state.json');
const JIOTV_PLAYLIST_URL = 'https://m3u8playlistterminal-jiotv.lovable.app/api/playlist';

const DEFAULT_REMOTE_REPOS: Array<
  Omit<
    RepositorySourceRecord,
    'status' | 'lastSynced' | 'channelCount' | 'sourceCount' | 'addedUrlsCount' | 'removedUrlsCount' | 'discoveredFiles' | 'epgUrls'
  >
> = [
  {
    id: 'iptv-org-api',
    name: 'IPTV-Org Official JSON API (Channels + Streams + Logos)',
    url: 'https://iptv-org.github.io/api/channels.json',
    urls: ['https://iptv-org.github.io/api/channels.json'],
    type: 'json-url',
    enabled: true,
    note: 'Joins channels.json, streams.json, logos.json, categories.json & countries.json by channel ID',
  },
  {
    id: 'iptv-org-sports',
    name: 'IPTV-Org Global Sports',
    url: 'https://iptv-org.github.io/iptv/categories/sports.m3u',
    urls: ['https://iptv-org.github.io/iptv/categories/sports.m3u'],
    type: 'm3u-url',
    enabled: true,
    note: 'Verified public global sports streams from iptv-org/iptv',
  },
  {
    id: 'world-ip-tv',
    name: 'World IPTV Auto-Verified M3U',
    url: 'https://romaxa55.github.io/world_ip_tv/output/index.m3u',
    urls: ['https://romaxa55.github.io/world_ip_tv/output/index.m3u'],
    type: 'm3u-url',
    enabled: true,
    note: 'Auto-verified global sports & live TV M3U from romaxa55/world_ip_tv',
  },
  {
    id: 'iptv-by-shovo',
    name: 'IPTV-By-Shovo Sports & TV M3U',
    url: 'https://shovo127.github.io/IPTV-By-Shovo/index.m3u',
    urls: ['https://shovo127.github.io/IPTV-By-Shovo/index.m3u'],
    type: 'm3u-url',
    enabled: true,
    defaultCountry: 'BD',
    note: 'BD, India & global sports live streams from shovo127/IPTV-By-Shovo',
  },
  {
    id: 'iptv-org-uk',
    name: 'IPTV-Org UK Channels',
    url: 'https://iptv-org.github.io/iptv/countries/uk.m3u',
    urls: ['https://iptv-org.github.io/iptv/countries/uk.m3u'],
    type: 'm3u-url',
    enabled: true,
    defaultCountry: 'GB',
    note: 'United Kingdom public, sports & news streams from iptv-org/iptv',
  },
  {
    id: 'jiotv',
    name: 'JioTV Live Playlist API',
    url: JIOTV_PLAYLIST_URL,
    urls: [JIOTV_PLAYLIST_URL],
    type: 'm3u-url',
    enabled: true,
    defaultCountry: 'IN',
    note: 'Indian live TV & sports playlist terminal',
  },
  {
    id: 'mrgify-bdix',
    name: 'Mrgify BDIX IPTV (GitHub)',
    url: 'https://github.com/abusaeeidx/Mrgify-BDIX-IPTV',
    urls: [
      'https://raw.githubusercontent.com/abusaeeidx/Mrgify-BDIX-IPTV/main/playlist.m3u',
      'https://raw.githubusercontent.com/abusaeeidx/Mrgify-BDIX-IPTV/main/Channels_data.json',
    ],
    type: 'github-repo',
    enabled: true,
    defaultCountry: 'BD',
    note: 'BDIX playlist.m3u & Channels_data.json from abusaeeidx/Mrgify-BDIX-IPTV',
  },
  {
    id: 'saeidrahman-bdix',
    name: 'SaeidRahman BDIX & International IPTV',
    url: 'https://github.com/saeidrahmanbd/BDIX-IPTV',
    urls: [
      'https://raw.githubusercontent.com/saeidrahmanbd/BDIX-IPTV/main/IPTV-Playlist.m3u',
      'https://raw.githubusercontent.com/saeidrahmanbd/BDIX-IPTV/main/International-Playlist.m3u',
    ],
    type: 'github-repo',
    enabled: true,
    defaultCountry: 'BD',
    note: 'IPTV-Playlist.m3u + International-Playlist.m3u from saeidrahmanbd/BDIX-IPTV',
  },
  {
    id: 'mrgify-clean',
    name: 'Mrgify Clean Sports & BD (ashik4u)',
    url: 'https://github.com/ashik4u/mrgify-clean',
    urls: ['https://raw.githubusercontent.com/ashik4u/mrgify-clean/main/playlist.m3u'],
    type: 'github-repo',
    enabled: true,
    defaultCountry: 'BD',
    note: 'T-Sports, A Sports, Willow TV, BT/TNT Sports & BD channels from ashik4u/mrgify-clean',
  },
  {
    id: 'tsports-auto-update',
    name: 'T Sports Auto-Update Live Playlist',
    url: 'https://github.com/abusaeeidx/T-Sports-Playlist-Auto-Update',
    urls: ['https://raw.githubusercontent.com/abusaeeidx/T-Sports-Playlist-Auto-Update/main/combine_playlist.m3u'],
    type: 'github-repo',
    enabled: true,
    defaultCountry: 'BD',
    note: 'Auto-updating T Sports HD & SD live streams from abusaeeidx/T-Sports-Playlist-Auto-Update',
  },
  {
    id: 'toffee-bd',
    name: 'Toffee BD Live Playlist (srhady)',
    url: 'https://github.com/srhady/toffee-bd',
    urls: [
      'https://raw.githubusercontent.com/srhady/toffee-bd/main/toffee_playlist.m3u',
      'https://raw.githubusercontent.com/srhady/toffee-bd/main/toffee_playlist.json',
    ],
    type: 'github-repo',
    enabled: true,
    defaultCountry: 'BD',
    note: 'Toffee Live TV sports, news & entertainment feeds from srhady/toffee-bd',
  },
  {
    id: 'axsports',
    name: 'Axsports Football & Racing Playlist',
    url: 'https://github.com/srhady/axsports',
    urls: ['https://raw.githubusercontent.com/srhady/axsports/refs/heads/main/playlist.m3u'],
    type: 'github-repo',
    enabled: true,
    note: 'European football, UCL, UEL, tennis & racing links from srhady/axsports',
  },
  {
    id: 'codewithrabbi-bdix',
    name: 'CodeWithRabbi BDIX & FIFA Live',
    url: 'https://github.com/codewithrabbi/bdix-iptv',
    urls: [
      'https://raw.githubusercontent.com/codewithrabbi/bdix-iptv/main/channels.m3u8',
      'https://raw.githubusercontent.com/codewithrabbi/bdix-iptv/main/120%2B%20FIFA%20LIVE.m3u8',
    ],
    type: 'github-repo',
    enabled: true,
    defaultCountry: 'BD',
    note: 'BD sports/news & 120+ FIFA Live streams from codewithrabbi/bdix-iptv',
  },
  {
    id: 'streamline-iptv',
    name: 'Streamline Curated IPTV',
    url: 'https://github.com/streamline-iptv/iptv-playlists',
    urls: [
      'https://raw.githubusercontent.com/streamline-iptv/iptv-playlists/main/sources/sports.m3u',
      'https://raw.githubusercontent.com/streamline-iptv/iptv-playlists/main/sources/reviewed.m3u',
      'https://raw.githubusercontent.com/streamline-iptv/iptv-playlists/main/sources/sea-curated.m3u',
    ],
    type: 'github-repo',
    enabled: true,
    note: 'Curated official sports, SEA & reviewed streams from streamline-iptv/iptv-playlists',
  },
  {
    id: 'free-tv-iptv',
    name: 'Free-TV Global Legal IPTV',
    url: 'https://github.com/Free-TV/IPTV',
    urls: ['https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8'],
    type: 'github-repo',
    enabled: true,
    note: 'Community-maintained free legal worldwide IPTV playlist from Free-TV/IPTV',
  },
  {
    id: 'samuelyi-free-legal',
    name: 'FreeLegalCountries IPTV Collection',
    url: 'https://github.com/samuelyi/IPTV-FreeLegalCountries',
    urls: ['https://github.com/samuelyi/IPTV-FreeLegalCountries'],
    type: 'github-repo',
    enabled: true,
    note: 'Country-by-country free legal public TV streams from samuelyi/IPTV-FreeLegalCountries',
  },
  {
    id: 'dearbulut-iptv',
    name: 'Dearbulut IPTV Discovered Feed',
    url: 'https://github.com/dearbulut/iptv',
    urls: ['https://raw.githubusercontent.com/dearbulut/iptv/main/config/discovered.m3u'],
    type: 'github-repo',
    enabled: true,
    note: 'Discovered playlist repository from dearbulut/iptv',
  },
  {
    id: 'oopstv-bd-sports',
    name: 'OopsTv BD & Sports Playlist',
    url: 'https://github.com/IPTVFlixBD/OopsTv',
    urls: [
      'https://raw.githubusercontent.com/IPTVFlixBD/OopsTv/refs/heads/main/bd-test.m3u',
      'https://raw.githubusercontent.com/IPTVFlixBD/OopsTv/refs/heads/main/sports-s1.m3u',
      'https://github.com/IPTVFlixBD/OopsTv',
    ],
    type: 'github-repo',
    enabled: true,
    defaultCountry: 'BD',
    note: 'IPTVFlixBD OopsTv BD & Sports playlists (mirror/URL editable if upstream changes)',
  },
  {
    id: 'toffee-playlist-abusaeeid',
    name: 'Abusaeeid Toffee Playlist',
    url: 'https://github.com/abusaeeidx/Toffee-playlist',
    urls: ['https://github.com/abusaeeidx/Toffee-playlist'],
    type: 'github-repo',
    enabled: true,
    defaultCountry: 'BD',
    note: 'abusaeeidx/Toffee-playlist (editable in Admin if upstream mirror moves)',
  },
];

const DEFAULT_REFERENCE_SOURCES: ReferenceSourceRecord[] = [
  {
    id: 'ref-roarzone-tv',
    name: 'RoarZone Live Web TV',
    url: 'https://tv.roarzone.net/',
    category: 'web-portal',
    country: 'BD',
    description: 'BDIX live web TV portal.',
    notes: 'Web player portal; keep as reference directory entry.',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'ref-nagordola-tv',
    name: 'Nagordola Live Web TV',
    url: 'http://tv.nagordola.live/',
    category: 'web-portal',
    country: 'BD',
    description: 'Bangladesh web TV portal.',
    notes: 'External web portal reference.',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'ref-github-bdix-topic',
    name: 'GitHub BDIX-M3U Topic Directory',
    url: 'https://github.com/topics/bdix-m3u',
    category: 'github-topic',
    country: 'BD',
    description: 'Public GitHub index of community BDIX M3U playlist repositories.',
    notes: 'Discovery hub for adding new BDIX GitHub repositories.',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'ref-kufa-tv',
    name: 'Kufa TV (Next.js Web App Repo)',
    url: 'https://github.com/SudipMHX/kufa-tv',
    category: 'github-app',
    description: 'Open-source live TV & World Cup 2026 frontend web app repository.',
    notes: 'Reference web app repository (JS frontend, no standalone root .m3u playlist).',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'ref-iptv-forge',
    name: 'IPTV Forge Repository',
    url: 'https://github.com/FragmentMayorCairn/iptv-forge',
    category: 'github-app',
    description: 'Submitted GitHub IPTV tooling repository.',
    notes: 'Placeholder/tooling repository (no playlist files currently published).',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'ref-pulsetv-repo',
    name: 'PulseTV App Repository',
    url: 'https://github.com/time2shine/PulseTV',
    category: 'github-app',
    description: 'PulseTV companion mobile/TV app GitHub repository.',
    notes: 'Companion app repository (no raw M3U files in tree).',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'ref-pulsetv-tinyurl',
    name: 'PulseTV APK Direct Link',
    url: 'https://tinyurl.com/downloadPulseTV',
    category: 'android-app',
    description: 'Direct APK download shortlink for PulseTV Android app.',
    notes: 'External APK download link.',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'ref-pulsetv-aftv',
    name: 'PulseTV Downloader Code (AFTV 1712630)',
    url: 'https://aftv.news/1712630',
    category: 'android-app',
    description: 'Android TV Downloader code 1712630 for Fire TV / Smart TV sideloading.',
    notes: 'TV Downloader shortlink.',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'ref-mrgify-shortlink',
    name: 'Mrgify IPTV Playlist Shortlink',
    url: 'https://is.gd/mrgifytv',
    category: 'playlist-shortlink',
    country: 'BD',
    description: 'Shortlink mirror for Mrgify IPTV playlist (NS Player / OTT Navigator).',
    notes: 'Shortlink pointing to Mrgify playlist mirror.',
    enabled: true,
    addedAt: '2026-12-08T00:00:00.000Z',
  },
];

interface RepositoryOverride {
  name?: string;
  url?: string;
  urls?: string[];
  defaultCountry?: string;
  enabled?: boolean;
  note?: string;
}

interface ChannelOverride {
  canonicalName?: string;
  category?: ChannelCategory;
  country?: string;
  group?: string;
  logo?: string;
  isUhd?: boolean;
}

interface PersistedEngineState {
  customRepositories: RepositorySourceRecord[];
  repositoryOverrides: Record<string, RepositoryOverride>;
  removedRepositoryIds: string[];
  referenceSourcesInitialized?: boolean;
  referenceSources: ReferenceSourceRecord[];
  customChannels: RawDiscoveredEntry[];
  deletedChannelIds?: string[];
  channelOverrides?: Record<string, ChannelOverride>;
  channelOrder?: Record<string, number>;
  manualMerges: Record<string, string>; // sourceId -> forced channelId
  manualUnmergedSourceIds: string[];
  preferredSourcesByChannel: Record<string, string>;
  sourceOverrides: Record<string, { priority?: number; disabled?: boolean }>;
  sourceHealthSnapshot: Record<
    string,
    Pick<
      StreamSourceRecord,
      | 'healthStatus'
      | 'healthScore'
      | 'latencyMs'
      | 'startupMs'
      | 'segmentSuccessRate'
      | 'bufferingCount'
      | 'resolution'
      | 'bandwidthBps'
      | 'lastCheckedAt'
      | 'lastSuccessAt'
      | 'lastFailedAt'
      | 'lastError'
      | 'failureCount'
      | 'consecutiveFailures'
      | 'cooldownUntil'
      | 'history'
    >
  >;
  monitorConfig: HealthMonitorConfig;
}

export class MultiSourceChannelEngine {
  private channels: UnifiedChannelRecord[] = [];
  private channelsById = new Map<string, UnifiedChannelRecord>();
  private signaturesByChannelId = new Map<string, ChannelIdentitySignature>();
  private bucketByKey = new Map<string, string[]>(); // baseKey / epgBase -> channelIds
  private sourcesById = new Map<string, StreamSourceRecord>();
  private sourcesByUrl = new Map<string, StreamSourceRecord>();
  private repositories: RepositorySourceRecord[] = [];
  private repositoryOverrides: Record<string, RepositoryOverride> = {};
  private removedRepositoryIds = new Set<string>();
  private referenceSources: ReferenceSourceRecord[] = [];
  private xmlTvMeta = new Map<string, XmlTvChannelMeta>();

  private customChannels: RawDiscoveredEntry[] = [];
  private deletedChannelIds = new Set<string>();
  private channelOverrides: Record<string, ChannelOverride> = {};
  private channelOrder: Record<string, number> = {};
  private adultBlockedCount = 0;
  private manualMerges: Record<string, string> = {};
  private manualUnmergedSourceIds = new Set<string>();
  private preferredSourcesByChannel: Record<string, string> = {};
  private sourceOverrides: Record<string, { priority?: number; disabled?: boolean }> = {};
  private monitorConfig: HealthMonitorConfig = { ...DEFAULT_HEALTH_CONFIG };

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private workerTimer: ReturnType<typeof setInterval> | null = null;
  private workerRunning = false;
  private workerCursor = 0;
  private prewarmCursor = 0;
  private repoSyncCursor = 0;
  private prewarmedSessionCache = new Map<string, { expiresAt: number; payload: any }>();
  private initialized = false;

  constructor() {
    this.bootstrap();
  }

  private loadPersistedState(): Partial<PersistedEngineState> {
    try {
      if (fs.existsSync(STATE_PATH)) {
        return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')) as Partial<PersistedEngineState>;
      }
    } catch {
      // Ignore corrupt persisted state cleanly
    }
    return {};
  }

  private schedulePersist(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNow();
    }, 1500);
  }

  private persistNow(): void {
    try {
      const customRepositories = this.repositories.filter(
        (r) => r.type !== 'builtin' && !DEFAULT_REMOTE_REPOS.some((d) => d.id === r.id)
      );

      const sourceHealthSnapshot: PersistedEngineState['sourceHealthSnapshot'] = {};
      for (const src of this.sourcesById.values()) {
        if (src.lastCheckedAt || src.failureCount > 0 || src.bufferingCount > 0) {
          sourceHealthSnapshot[src.id] = {
            healthStatus: src.healthStatus,
            healthScore: src.healthScore,
            latencyMs: src.latencyMs,
            startupMs: src.startupMs,
            segmentSuccessRate: src.segmentSuccessRate,
            bufferingCount: src.bufferingCount,
            resolution: src.resolution,
            bandwidthBps: src.bandwidthBps,
            lastCheckedAt: src.lastCheckedAt,
            lastSuccessAt: src.lastSuccessAt,
            lastFailedAt: src.lastFailedAt,
            lastError: src.lastError,
            failureCount: src.failureCount,
            consecutiveFailures: src.consecutiveFailures,
            cooldownUntil: src.cooldownUntil,
            history: src.history,
          };
        }
      }

      const payload: PersistedEngineState = {
        customRepositories,
        repositoryOverrides: this.repositoryOverrides,
        removedRepositoryIds: Array.from(this.removedRepositoryIds),
        referenceSourcesInitialized: true,
        referenceSources: this.referenceSources,
        customChannels: this.customChannels,
        deletedChannelIds: Array.from(this.deletedChannelIds),
        channelOverrides: this.channelOverrides,
        channelOrder: this.channelOrder,
        manualMerges: this.manualMerges,
        manualUnmergedSourceIds: Array.from(this.manualUnmergedSourceIds),
        preferredSourcesByChannel: this.preferredSourcesByChannel,
        sourceOverrides: this.sourceOverrides,
        sourceHealthSnapshot,
        monitorConfig: this.monitorConfig,
      };
      const serialized = JSON.stringify(payload);
      const tmp = `${STATE_PATH}.tmp`;
      void fs.promises
        .mkdir(path.dirname(STATE_PATH), { recursive: true })
        .then(() => fs.promises.writeFile(tmp, serialized, 'utf8'))
        .then(() => fs.promises.rename(tmp, STATE_PATH))
        .catch(() => {});
    } catch {
      // Non-fatal persistence error
    }
  }

  private bootstrap(): void {
    if (this.initialized) return;
    this.initialized = true;

    const saved = this.loadPersistedState();
    this.customChannels = (Array.isArray(saved.customChannels) ? saved.customChannels : []).filter(
      (entry) => !isAdultChannelEntry(entry.originalName, entry.group, entry.streamUrl)
    );
    this.deletedChannelIds = new Set(saved.deletedChannelIds || []);
    this.channelOverrides = saved.channelOverrides || {};
    this.channelOrder = saved.channelOrder || {};
    this.manualMerges = saved.manualMerges || {};
    this.manualUnmergedSourceIds = new Set(saved.manualUnmergedSourceIds || []);
    this.preferredSourcesByChannel = saved.preferredSourcesByChannel || {};
    this.sourceOverrides = saved.sourceOverrides || {};
    this.repositoryOverrides = saved.repositoryOverrides || {};
    this.removedRepositoryIds = new Set(saved.removedRepositoryIds || []);
    if (saved.referenceSourcesInitialized && Array.isArray(saved.referenceSources)) {
      this.referenceSources = saved.referenceSources;
    } else {
      this.referenceSources = DEFAULT_REFERENCE_SOURCES.map((r) => ({ ...r }));
    }
    if (saved.monitorConfig) {
      this.monitorConfig = { ...DEFAULT_HEALTH_CONFIG, ...saved.monitorConfig };
    }
    const healthSnap = saved.sourceHealthSnapshot || {};

    // 1. Built-in UK Sports + 4K UHD Pack
    const ukOv = this.repositoryOverrides['uk-sports-uhd'];
    const ukEntries = parseM3uEntries(CUSTOM_UK_SPORTS_M3U, {
      repositoryId: 'uk-sports-uhd',
      repositoryName: ukOv?.name || 'UK, EU & 4K Sports Pack',
      repositoryUrl: 'builtin://uk-sports-uhd',
      playlistRef: 'builtin://customSportsM3u',
    });
    const ukStats = this.ingestEntries(ukEntries, healthSnap);
    this.repositories.push({
      id: 'uk-sports-uhd',
      name: ukOv?.name || 'UK, EU & 4K Sports Pack',
      url: 'builtin://uk-sports-uhd',
      type: 'builtin',
      enabled: ukOv?.enabled ?? true,
      status: 'ready',
      lastSynced: new Date().toISOString(),
      channelCount: ukStats.channelsTouched,
      sourceCount: ukStats.sourcesActive,
      addedUrlsCount: ukStats.added,
      removedUrlsCount: 0,
      discoveredFiles: ['customSportsM3u.ts'],
      epgUrls: [],
      note:
        ukOv?.note ||
        'TNT Sports Ultimate 4K, Roland Garros TNT, Sky Sports UK 1-5, BT Sport, Champions League 4K, M+ LaLiga & iQIYI feeds',
    });

    // 1b. Curated PlayzTV BD/Sports & iScreen Pack
    const playzOv = this.repositoryOverrides['playztv-bd-sports'];
    const playzEntries = parseM3uEntries(CUSTOM_PLAYZTV_ISCREEN_M3U, {
      repositoryId: 'playztv-bd-sports',
      repositoryName: playzOv?.name || 'PlayzTV BD, Cricket & iScreen CDN',
      repositoryUrl: 'builtin://playztv-bd-sports',
      playlistRef: 'builtin://customPlayzTvM3u',
      defaultCountry: 'BD',
    });
    const playzStats = this.ingestEntries(playzEntries, healthSnap);
    this.repositories.push({
      id: 'playztv-bd-sports',
      name: playzOv?.name || 'PlayzTV BD, Cricket & iScreen CDN',
      url: 'builtin://playztv-bd-sports',
      type: 'builtin',
      enabled: playzOv?.enabled ?? true,
      status: 'ready',
      lastSynced: new Date().toISOString(),
      channelCount: playzStats.channelsTouched,
      sourceCount: playzStats.sourcesActive,
      addedUrlsCount: playzStats.added,
      removedUrlsCount: 0,
      discoveredFiles: ['customPlayzTvM3u.ts'],
      epgUrls: [],
      defaultCountry: 'BD',
      note:
        playzOv?.note ||
        'Live-verified Willow TV, A Sports, Gazi TV, beIN Sports 1, PTV Sports, iScreen & 17 Bangladeshi channels merged into failover pools',
    });

    // 1c. Curated Live-Verified MENA (Middle East & North Africa) Sports & 1080p Pack
    const menaOv = this.repositoryOverrides['mena-verified-pack'];
    const menaEntries = parseM3uEntries(CUSTOM_MENA_VERIFIED_M3U, {
      repositoryId: 'mena-verified-pack',
      repositoryName: menaOv?.name || 'MENA Sports & 1080p Middle East Pack',
      repositoryUrl: 'builtin://mena-verified-pack',
      playlistRef: 'builtin://customMenaM3u',
    });
    const menaStats = this.ingestEntries(menaEntries, healthSnap);
    this.repositories.push({
      id: 'mena-verified-pack',
      name: menaOv?.name || 'MENA Sports & 1080p Middle East Pack',
      url: 'builtin://mena-verified-pack',
      type: 'builtin',
      enabled: menaOv?.enabled ?? true,
      status: 'ready',
      lastSynced: new Date().toISOString(),
      channelCount: menaStats.channelsTouched,
      sourceCount: menaStats.sourcesActive,
      addedUrlsCount: menaStats.added,
      removedUrlsCount: 0,
      discoveredFiles: ['customMenaM3u.ts'],
      epgUrls: [],
      note:
        menaOv?.note ||
        'Verified smooth MENA sports & 1080p TV: beIN English 1-3, beIN XTRA, KTV Sport Plus, Oman Sports, Bahrain Sports 1-2, Jordan Sport, Arryadia, Al Saudiya, SBC, MBC Masr 1-2, Al Jazeera & Sky News Arabia',
    });

    // 2. Popular Sports IPTV (local workspace bundle)
    const sportsPath = path.resolve(process.cwd(), 'public/assets/aistudio/Paste_December_08__2026_-_3_38AM_78c75523');
    if (fs.existsSync(sportsPath)) {
      const spOv = this.repositoryOverrides['popular-sports-iptv'];
      const raw = fs.readFileSync(sportsPath, 'utf8');
      const entries = parseM3uEntries(raw, {
        repositoryId: 'popular-sports-iptv',
        repositoryName: spOv?.name || 'Popular Sports IPTV',
        repositoryUrl: 'builtin://popular-sports-iptv',
        playlistRef: 'Paste_December_08__2026_-_3_38AM_78c75523',
      });
      const st = this.ingestEntries(entries, healthSnap);
      this.repositories.push({
        id: 'popular-sports-iptv',
        name: spOv?.name || 'Popular Sports IPTV',
        url: 'builtin://popular-sports-iptv',
        type: 'builtin',
        enabled: spOv?.enabled ?? true,
        status: 'ready',
        lastSynced: new Date().toISOString(),
        channelCount: st.channelsTouched,
        sourceCount: st.sourcesActive,
        addedUrlsCount: st.added,
        removedUrlsCount: 0,
        discoveredFiles: ['Paste_December_08__2026_-_3_38AM_78c75523'],
        epgUrls: [],
        note: spOv?.note || 'Global sports networks with EPG channel IDs & logos',
      });
    }

    // 3. Global Public / Free-TV IPTV (local workspace bundle)
    const globalPath = path.resolve(process.cwd(), 'public/assets/aistudio/Paste_December_08__2026_-_3_38AM_630ea05b');
    if (fs.existsSync(globalPath)) {
      const glOv = this.repositoryOverrides['public-free-tv'];
      const raw = fs.readFileSync(globalPath, 'utf8');
      const entries = parseM3uEntries(raw, {
        repositoryId: 'public-free-tv',
        repositoryName: glOv?.name || 'Free-TV / Public / Legal IPTV',
        repositoryUrl: 'builtin://public-free-tv',
        playlistRef: 'Paste_December_08__2026_-_3_38AM_630ea05b',
      });
      const st = this.ingestEntries(entries, healthSnap);
      this.repositories.push({
        id: 'public-free-tv',
        name: glOv?.name || 'Free-TV / Public / Legal IPTV',
        url: 'builtin://public-free-tv',
        type: 'builtin',
        enabled: glOv?.enabled ?? true,
        status: 'ready',
        lastSynced: new Date().toISOString(),
        channelCount: st.channelsTouched,
        sourceCount: st.sourcesActive,
        addedUrlsCount: st.added,
        removedUrlsCount: 0,
        discoveredFiles: ['Paste_December_08__2026_-_3_38AM_630ea05b'],
        epgUrls: [],
        note: glOv?.note || 'Worldwide public broadcasters across Europe, Middle East, India & Americas',
      });
    }

    // 4. Custom manual channels persisted across restarts
    if (this.customChannels.length) {
      this.ingestEntries(this.customChannels, healthSnap);
    }

    // 5. Register default remote repositories (applying admin overrides & exclusions) + custom repositories
    for (const def of DEFAULT_REMOTE_REPOS) {
      if (this.removedRepositoryIds.has(def.id)) continue;
      const ov = this.repositoryOverrides[def.id];
      this.repositories.push({
        ...def,
        name: ov?.name ?? def.name,
        url: ov?.url ?? def.url,
        urls: ov?.urls ?? def.urls,
        defaultCountry: ov?.defaultCountry !== undefined ? ov.defaultCountry || undefined : def.defaultCountry,
        enabled: ov?.enabled ?? def.enabled,
        note: ov?.note ?? def.note,
        status: (ov?.enabled ?? def.enabled) ? 'syncing' : 'ready',
        lastSynced: null,
        channelCount: 0,
        sourceCount: 0,
        addedUrlsCount: 0,
        removedUrlsCount: 0,
        discoveredFiles: [],
        epgUrls: [],
      });
    }
    for (const customRepo of saved.customRepositories || []) {
      if (!this.removedRepositoryIds.has(customRepo.id) && !this.repositories.some((r) => r.id === customRepo.id)) {
        this.repositories.push({ ...customRepo, status: customRepo.enabled ? 'syncing' : 'ready' });
      }
    }

    // Respect disabled repositories for any builtin sources already ingested
    for (const repo of this.repositories) {
      if (!repo.enabled) {
        this.applyRepositoryEnabledState(repo.id, false);
      }
    }

    // Enforce adult filter across any loaded channels right after bootstrap
    this.purgeAdultChannels(false);

    // Async initial sync of remote repositories & start background health monitor worker
    void this.syncAllRemoteRepositories().then(() => {
      this.purgeAdultChannels(false);
      void this.runPriorityRegionSweep();
      void this.runHealthSweep(120);
    });
    this.startBackgroundWorker();
  }

  private async runPriorityRegionSweep(): Promise<void> {
    // Verify unchecked MENA & Sports channels in small gentle batches so unplayable/geo-blocked ones are automatically hidden
    const menaSet = new Set(['AE', 'QA', 'SA', 'EG', 'KW', 'BH', 'OM', 'JO', 'LB', 'MA', 'DZ', 'TN', 'IQ', 'SY']);
    const candidates = this.channels
      .filter((c) => c.active && (menaSet.has(c.country.toUpperCase()) || c.category === 'Middle East' || c.category === 'Sports' || c.category === 'Sports 4K'))
      .flatMap((c) =>
        c.sourceIds
          .map((sid) => this.sourcesById.get(sid))
          .filter((s): s is StreamSourceRecord => Boolean(s && !s.disabled && !s.removedFromSource && !s.lastCheckedAt))
      )
      .slice(0, 140);

    const concurrency = 3;
    let idx = 0;
    const worker = async () => {
      while (idx < candidates.length) {
        const src = candidates[idx++];
        if (!src) break;
        try {
          const probe = await checkStreamHealthWithDedupe(src, this.monitorConfig, false);
          applyProbeResultToSource(src, probe, this.monitorConfig);
          const ch = this.channelsById.get(src.channelId);
          if (ch) this.recomputeActiveSourceForChannel(ch);
        } catch {
          // ignore individual probe error
        }
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    this.schedulePersist();
  }

  public getChannelCountryForUrl(streamUrl: string): string | undefined {
    const src = this.sourcesByUrl.get(streamUrl);
    if (!src) return undefined;
    const ch = this.channelsById.get(src.channelId);
    if (!ch) return undefined;
    if (ch.country) return ch.country.toUpperCase();
    if (ch.category === 'Middle East') return 'MENA';
    if (ch.category === 'Bangladesh') return 'BD';
    if (ch.category === 'India / JioTV') return 'IN';
    return undefined;
  }

  private indexChannelSignature(channelId: string, sig: ChannelIdentitySignature): void {
    this.signaturesByChannelId.set(channelId, sig);
    const keys = [sig.baseKey, sig.baseKey.replace(/sports/g, 'sport')];
    if (sig.epgBase) keys.push(`epg:${sig.epgBase}`);
    for (const k of keys) {
      if (!k) continue;
      const arr = this.bucketByKey.get(k) || [];
      if (!arr.includes(channelId)) {
        arr.push(channelId);
        this.bucketByKey.set(k, arr);
      }
    }
  }

  private findMatchingUnifiedChannel(
    entry: RawDiscoveredEntry,
    sig: ChannelIdentitySignature,
    sourceId: string
  ): UnifiedChannelRecord | null {
    // 1. Respect manual unmerge lock
    if (this.manualUnmergedSourceIds.has(sourceId)) {
      return null;
    }

    // 2. Respect explicit manual merge override
    const forcedId = this.manualMerges[sourceId];
    if (forcedId && this.channelsById.has(forcedId)) {
      return this.channelsById.get(forcedId)!;
    }

    // 3. Fast O(1) candidate lookup via baseKey & epgBase buckets
    const candidateIds = new Set<string>();
    for (const k of [
      sig.baseKey,
      sig.baseKey.replace(/sports/g, 'sport'),
      sig.epgBase ? `epg:${sig.epgBase}` : '',
    ]) {
      if (!k) continue;
      for (const cid of this.bucketByKey.get(k) || []) {
        candidateIds.add(cid);
      }
    }

    let bestMatch: UnifiedChannelRecord | null = null;
    let bestConfidence = 0;

    for (const cid of candidateIds) {
      const ch = this.channelsById.get(cid);
      const chSig = this.signaturesByChannelId.get(cid);
      if (!ch || !chSig) continue;
      const res = scoreChannelMatch(sig, chSig);
      if (res.shouldMerge && res.confidence > bestConfidence) {
        bestConfidence = res.confidence;
        bestMatch = ch;
      }
    }

    return bestMatch;
  }

  public ingestEntries(
    entries: RawDiscoveredEntry[],
    healthSnap: PersistedEngineState['sourceHealthSnapshot'] = {}
  ): { added: number; updated: number; channelsTouched: number; sourcesActive: number } {
    let added = 0;
    let updated = 0;
    const touchedChannels = new Set<string>();
    const activeSources = new Set<string>();

    for (const entry of entries) {
      const url = entry.streamUrl.trim();
      if (!url.startsWith('http://') && !url.startsWith('https://')) continue;
      if (isAdultChannelEntry(entry.originalName, entry.group, url)) {
        this.adultBlockedCount += 1;
        continue;
      }
      // Skip defunct MENA/sports redirectors and hard IP-geo-blocked endpoints (unless a regional GEO_RELAY_URL is configured)
      const hasGeoRelay = Boolean((process.env.GEO_RELAY_URL || '').trim());
      if (
        /aloula-redirect\.vercel\.app|foxbleu-cdn\.com|andro\.226503\.xyz|s\.only4\.tv|imn-live\.esite-lab\.com|admdn2\.cdn\.mangomolo\.com|live\.elheddaftv\.com|185\.9\.2\.18\/chid_(205|247)/i.test(
          url
        )
      ) {
        continue;
      }
      if (
        !hasGeoRelay &&
        /liveeu-gcp\.alkassdigital\.net|admn-live-cdn-lb\.starzplayarabia\.com|shls-cartoon-net-prod-dub\.shahid\.net|svs\.itworkscdn\.net\/smc4sportslive|live-hls-apps-ajd-fa\.getaj\.net|cdn\.bestream\.io\/prime|rotana\.hibridcdn\.net\/rotananet\/(cinema_net|music_net|risala_net|drama_net|clip_net|comedy_net|khaleejiya_net)|shls-live-ak\.akamaized\.net\/out\/v1\/dfbdea4c|radio-loud-fm\.mbc\.net/i.test(
          url
        )
      ) {
        continue;
      }

      // Enrich with XMLTV metadata if available
      if (entry.epgId) {
        const xml = this.xmlTvMeta.get(entry.epgId.toLowerCase());
        if (xml) {
          if (!entry.logo && xml.logo) entry.logo = xml.logo;
          if (!entry.language && xml.language) entry.language = xml.language;
        }
      }

      const sig = buildIdentitySignature({
        originalName: entry.originalName,
        country: entry.country,
        language: entry.language,
        epgId: entry.epgId,
        logo: entry.logo,
        group: entry.group,
      });

      const existingSource = this.sourcesByUrl.get(url);
      if (existingSource) {
        if (this.deletedChannelIds.has(existingSource.channelId)) {
          existingSource.removedFromSource = true;
          continue;
        }
        // Update existing stream source record cleanly without duplicating
        existingSource.removedFromSource = false;
        existingSource.originalName = entry.originalName || existingSource.originalName;
        existingSource.playlistRef = entry.playlistRef || existingSource.playlistRef;
        if (entry.streamHeaders && !existingSource.streamHeaders) {
          existingSource.streamHeaders = entry.streamHeaders;
        }
        activeSources.add(existingSource.id);
        touchedChannels.add(existingSource.channelId);

        const parent = this.channelsById.get(existingSource.channelId);
        if (parent && !this.deletedChannelIds.has(parent.id)) {
          parent.active = true;
          if (entry.originalName && !parent.alternativeNames.includes(entry.originalName)) {
            parent.alternativeNames.push(entry.originalName);
          }
          if (!parent.logo && entry.logo) parent.logo = entry.logo;
          if (!parent.country && sig.country) parent.country = sig.country;
          if (!parent.language && sig.language) parent.language = sig.language;
          if (!parent.epgId && entry.epgId) parent.epgId = entry.epgId;
          this.applyChannelOverride(parent);
        }
        updated++;
        continue;
      }

      const sourceId = slugId(`${entry.repositoryId}::${url}`);
      const override = this.sourceOverrides[sourceId] || {};
      const snap = healthSnap[sourceId];

      let channel = this.findMatchingUnifiedChannel(entry, sig, sourceId);
      if (!channel && !this.manualUnmergedSourceIds.has(sourceId)) {
        const deterministicKey = `${sig.baseKey || slugId(entry.originalName)}::${sig.editionKey}::${sig.country || 'global'}`;
        const existingById = this.channelsById.get(slugId(deterministicKey));
        if (existingById) {
          channel = existingById;
        }
      }

      if (channel && this.deletedChannelIds.has(channel.id)) {
        continue;
      }

      if (!channel) {
        const channelKey = this.manualUnmergedSourceIds.has(sourceId)
          ? `unmerged::${sourceId}`
          : `${sig.baseKey || slugId(entry.originalName)}::${sig.editionKey}::${sig.country || 'global'}`;
        let channelId = slugId(channelKey);
        if (this.deletedChannelIds.has(channelId)) {
          continue;
        }
        if (this.channelsById.has(channelId)) {
          channelId = slugId(`${channelKey}::${sourceId}`);
          if (this.deletedChannelIds.has(channelId)) {
            continue;
          }
        }
        const category = entry.explicitCategory || inferEntryCategory(entry);
        channel = {
          id: channelId,
          canonicalName: sig.canonicalDisplay,
          alternativeNames: [entry.originalName],
          logo: entry.logo,
          country: sig.country,
          language: sig.language,
          category,
          group: entry.group || category,
          epgId: entry.epgId,
          active: true,
          preferredSourceId: this.preferredSourcesByChannel[channelId] || null,
          activeSourceId: sourceId,
          sourceIds: [],
          lastHealthCheckAt: snap?.lastCheckedAt || null,
          leagues: inferLeagues(entry.originalName, entry.group),
          isUhd: /4k|uhd|1080p|2160p/i.test(entry.originalName) || entry.repositoryId === 'uk-sports-uhd',
          manualMergeLocked: false,
          manualOrder: typeof this.channelOrder[channelId] === 'number' ? this.channelOrder[channelId] : null,
        };
        this.applyChannelOverride(channel);
        this.channels.push(channel);
        this.channelsById.set(channel.id, channel);
        if (!this.manualUnmergedSourceIds.has(sourceId)) {
          this.indexChannelSignature(channel.id, sig);
        }
      } else {
        channel.active = true;
        const ov = this.channelOverrides[channel.id];
        if (!channel.manualMergeLocked && !ov?.canonicalName) {
          channel.canonicalName = chooseBetterCanonicalName(channel.canonicalName, sig.canonicalDisplay);
        }
        if (entry.originalName && !channel.alternativeNames.includes(entry.originalName)) {
          channel.alternativeNames.push(entry.originalName);
        }
        if (!channel.logo && entry.logo) channel.logo = entry.logo;
        if (!channel.country && sig.country) channel.country = sig.country;
        if (!channel.language && sig.language) channel.language = sig.language;
        if (!channel.epgId && entry.epgId) channel.epgId = entry.epgId;
        for (const lg of inferLeagues(entry.originalName, entry.group)) {
          if (!channel.leagues.includes(lg)) channel.leagues.push(lg);
        }
        if (/4k|uhd|2160p/i.test(entry.originalName)) {
          channel.isUhd = true;
        }
        this.applyChannelOverride(channel);
      }

      const sourceRecord: StreamSourceRecord = {
        id: sourceId,
        channelId: channel.id,
        repositoryId: entry.repositoryId,
        repositoryName: entry.repositoryName,
        repositoryUrl: entry.repositoryUrl,
        playlistRef: entry.playlistRef,
        originalName: entry.originalName,
        streamUrl: url,
        proxyUrl: `/api/tv/proxy?url=${encodeURIComponent(url)}${
          entry.streamHeaders?.referer ? `&referer=${encodeURIComponent(entry.streamHeaders.referer)}` : ''
        }`,
        streamHeaders: entry.streamHeaders,
        protocol: entry.protocolHint || 'hls',
        priority: override.priority ?? (entry.repositoryId === 'mena-verified-pack' || entry.repositoryId === 'playztv-bd-sports' ? 82 : 50),
        disabled: override.disabled ?? false,
        removedFromSource: false,
        healthStatus:
          snap?.healthStatus ||
          (entry.repositoryId === 'mena-verified-pack' ? 'healthy' : 'unchecked'),
        healthScore: 0,
        latencyMs: snap?.latencyMs ?? null,
        startupMs: snap?.startupMs ?? null,
        segmentSuccessRate: snap?.segmentSuccessRate ?? (entry.repositoryId === 'mena-verified-pack' ? 0.96 : 0.85),
        bufferingCount: snap?.bufferingCount ?? 0,
        resolution: snap?.resolution ?? entry.resolutionHint ?? null,
        bandwidthBps: snap?.bandwidthBps ?? null,
        lastCheckedAt: snap?.lastCheckedAt ?? (entry.repositoryId === 'mena-verified-pack' ? new Date().toISOString() : null),
        lastSuccessAt: snap?.lastSuccessAt ?? (entry.repositoryId === 'mena-verified-pack' ? new Date().toISOString() : null),
        lastFailedAt: snap?.lastFailedAt ?? null,
        lastError: snap?.lastError ?? null,
        failureCount: snap?.failureCount ?? 0,
        consecutiveFailures: snap?.consecutiveFailures ?? 0,
        cooldownUntil: snap?.cooldownUntil ?? 0,
        history: Array.isArray(snap?.history) ? snap.history : [],
      };
      sourceRecord.healthScore = computeStreamHealthScore(sourceRecord);

      this.sourcesById.set(sourceRecord.id, sourceRecord);
      this.sourcesByUrl.set(url, sourceRecord);
      if (!channel.sourceIds.includes(sourceRecord.id)) {
        channel.sourceIds.push(sourceRecord.id);
      }

      this.recomputeActiveSourceForChannel(channel);
      touchedChannels.add(channel.id);
      activeSources.add(sourceRecord.id);
      added++;
    }

    return {
      added,
      updated,
      channelsTouched: touchedChannels.size,
      sourcesActive: activeSources.size,
    };
  }

  public getRankedSourcesForChannel(channelId: string): StreamSourceRecord[] {
    const ch = this.channelsById.get(channelId);
    if (!ch) return [];
    const now = Date.now();
    const list = ch.sourceIds
      .map((sid) => this.sourcesById.get(sid))
      .filter((s): s is StreamSourceRecord => Boolean(s && !s.removedFromSource));

    for (const s of list) {
      s.healthScore = computeStreamHealthScore(s, now);
    }

    const healthTier = (s: StreamSourceRecord) => {
      if (s.healthStatus === 'healthy') {
        const lastOkMs = s.lastSuccessAt ? Date.parse(s.lastSuccessAt) : 0;
        if (lastOkMs > 0 && now - lastOkMs <= 20 * 60_000) return 5;
        return 4;
      }
      if (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt)) return 3;
      if (s.healthStatus === 'unchecked') return 2;
      if (s.healthStatus === 'degraded') return 1;
      return 0;
    };

    list.sort((a, b) => {
      if (a.disabled !== b.disabled) return a.disabled ? 1 : -1;

      const tierA = healthTier(a);
      const tierB = healthTier(b);

      // Honor explicit admin manual preferred source override when it is working or unchecked
      const aPref = ch.preferredSourceId === a.id && tierA >= 2 && (tierB < 4 || tierA >= 4);
      const bPref = ch.preferredSourceId === b.id && tierB >= 2 && (tierA < 4 || tierB >= 4);
      if (aPref !== bPref) return aPref ? -1 : 1;

      if (tierB !== tierA) return tierB - tierA;
      if (b.healthScore !== a.healthScore) return b.healthScore - a.healthScore;

      const aLat = a.startupMs ?? a.latencyMs ?? 9999;
      const bLat = b.startupMs ?? b.latencyMs ?? 9999;
      if (aLat !== bLat) return aLat - bLat;

      return (b.priority || 50) - (a.priority || 50);
    });

    return list;
  }

  public recomputeActiveSourceForChannel(channel: UnifiedChannelRecord): StreamSourceRecord | null {
    const ranked = this.getRankedSourcesForChannel(channel.id).filter((s) => !s.disabled);
    const best = ranked[0] || null;
    channel.activeSourceId = best?.id || null;
    channel.active = ranked.length > 0;
    const latestCheck = ranked
      .map((s) => s.lastCheckedAt)
      .filter((t): t is string => Boolean(t))
      .sort()
      .pop();
    if (latestCheck) channel.lastHealthCheckAt = latestCheck;
    return best;
  }

  public async syncRepository(repoId: string): Promise<RepositorySourceRecord | null> {
    const repo = this.repositories.find((r) => r.id === repoId);
    if (!repo || repo.type === 'builtin') return repo || null;
    if (!repo.enabled) return repo;

    repo.status = 'syncing';
    const targetUrls = repo.urls && repo.urls.length ? repo.urls : [repo.url];
    const discoveredFiles = new Set<string>(repo.discoveredFiles || []);
    const epgUrls = new Set<string>(repo.epgUrls || []);
    const incomingEntries: RawDiscoveredEntry[] = [];
    let anySuccess = false;

    let lastErrMsg = '';
    for (const rawTarget of targetUrls) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await scanAndImportRepository({
            repositoryId: repo.id,
            name: repo.name,
            url: rawTarget,
            defaultCountry: repo.defaultCountry,
          });
          anySuccess = true;
          res.discoveredFiles.forEach((f) => discoveredFiles.add(f));
          res.epgUrls.forEach((u) => epgUrls.add(u));
          for (const [k, v] of res.xmlTvMetadata.entries()) {
            this.xmlTvMeta.set(k, v);
          }
          incomingEntries.push(...res.entries);
          break;
        } catch (err) {
          lastErrMsg = err instanceof Error ? err.message : String(err || 'fetch error');
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 600));
          }
        }
      }
    }

    repo.lastSynced = new Date().toISOString();
    repo.discoveredFiles = Array.from(discoveredFiles);
    repo.epgUrls = Array.from(epgUrls);

    if (!anySuccess) {
      repo.status = 'upstream_unavailable';
      repo.note = `${repo.name} temporarily unreachable (${lastErrMsg || 'upstream error'}) — existing cached sources remain active`;
      this.schedulePersist();
      return repo;
    }

    // Detect removed URLs ONLY if upstream delivered a valid non-empty response
    const incomingUrls = new Set(incomingEntries.map((e) => e.streamUrl.trim()));
    let removedCount = 0;
    if (incomingEntries.length > 0) {
      for (const src of this.sourcesById.values()) {
        if (src.repositoryId === repo.id && !src.removedFromSource && !incomingUrls.has(src.streamUrl)) {
          src.removedFromSource = true;
          removedCount++;
          const ch = this.channelsById.get(src.channelId);
          if (ch) this.recomputeActiveSourceForChannel(ch);
        }
      }
    }

    const ingestStats = this.ingestEntries(incomingEntries);
    const repoSources = Array.from(this.sourcesById.values()).filter(
      (s) => s.repositoryId === repo.id && !s.removedFromSource
    );
    const repoChannels = new Set(repoSources.map((s) => s.channelId));

    repo.status = 'ready';
    repo.addedUrlsCount = ingestStats.added;
    repo.removedUrlsCount = removedCount;
    repo.sourceCount = repoSources.length;
    repo.channelCount = repoChannels.size;
    repo.note =
      repoSources.length === 0 && ingestStats.updated > 0
        ? `${ingestStats.updated} shared URLs matched across ${ingestStats.channelsTouched} existing channels`
        : `${repoSources.length} unique streams across ${repoChannels.size} channels (${ingestStats.added} new, ${ingestStats.updated} shared, ${removedCount} removed)`;
    this.schedulePersist();
    return repo;
  }

  public async syncAllRemoteRepositories(): Promise<RepositorySourceRecord[]> {
    const remotes = this.repositories.filter((r) => r.type !== 'builtin' && r.enabled);
    for (let i = 0; i < remotes.length; i += 2) {
      await Promise.allSettled(remotes.slice(i, i + 2).map((r) => this.syncRepository(r.id)));
    }
    return this.getRepositories();
  }

  private applyRepositoryEnabledState(repoId: string, enabled: boolean): void {
    for (const src of this.sourcesById.values()) {
      if (src.repositoryId === repoId) {
        const manualDisabled = this.sourceOverrides[src.id]?.disabled;
        src.disabled = enabled ? (manualDisabled ?? false) : true;
        src.healthScore = computeStreamHealthScore(src);
        const ch = this.channelsById.get(src.channelId);
        if (ch) this.recomputeActiveSourceForChannel(ch);
      }
    }
  }

  public async addRepository(input: {
    name?: string;
    url: string;
    urls?: string[];
    defaultCountry?: string;
    note?: string;
  }): Promise<RepositorySourceRecord> {
    const cleaned = cleanTrackedSourceUrl(input.url);
    const safeUrl = await assertSafePublicHttpUrl(cleaned);
    const urlStr = safeUrl.toString();

    const extraUrls: string[] = [urlStr];
    if (Array.isArray(input.urls)) {
      for (const rawMirror of input.urls) {
        const trimmed = cleanTrackedSourceUrl(String(rawMirror || ''));
        if (!trimmed || trimmed === urlStr) continue;
        const safeMirror = await assertSafePublicHttpUrl(trimmed);
        extraUrls.push(safeMirror.toString());
      }
    }

    const existing = this.repositories.find((r) => r.url === urlStr || r.urls?.includes(urlStr));
    if (existing) {
      await this.syncRepository(existing.id);
      return existing;
    }

    const isGh = safeUrl.hostname === 'github.com' || safeUrl.hostname === 'www.github.com';
    const pathParts = safeUrl.pathname.split('/').filter(Boolean);
    const inferredName =
      input.name?.trim() ||
      (isGh && pathParts.length >= 2 ? `${pathParts[0]}/${pathParts[1]}` : safeUrl.hostname);

    const id = `repo-${slugId(urlStr)}`;
    this.removedRepositoryIds.delete(id);
    const repo: RepositorySourceRecord = {
      id,
      name: inferredName,
      url: urlStr,
      urls: Array.from(new Set(extraUrls)),
      type: isGh ? 'github-repo' : 'm3u-url',
      enabled: true,
      status: 'syncing',
      lastSynced: null,
      channelCount: 0,
      sourceCount: 0,
      addedUrlsCount: 0,
      removedUrlsCount: 0,
      discoveredFiles: [],
      epgUrls: [],
      defaultCountry: input.defaultCountry?.trim().toUpperCase().slice(0, 2) || undefined,
      note: input.note?.trim() || undefined,
    };
    this.repositories.unshift(repo);
    await this.syncRepository(repo.id);
    this.schedulePersist();
    return repo;
  }

  public async updateRepository(
    repoId: string,
    patch: {
      name?: string;
      url?: string;
      urls?: string[];
      defaultCountry?: string;
      enabled?: boolean;
      note?: string;
    }
  ): Promise<RepositorySourceRecord> {
    const repo = this.repositories.find((r) => r.id === repoId);
    if (!repo) throw new Error('Repository not found');

    let urlChanged = false;
    const wasEnabled = repo.enabled;

    if (typeof patch.name === 'string' && patch.name.trim()) {
      repo.name = patch.name.trim().slice(0, 120);
      for (const src of this.sourcesById.values()) {
        if (src.repositoryId === repo.id) src.repositoryName = repo.name;
      }
    }

    if (repo.type !== 'builtin' && typeof patch.url === 'string' && patch.url.trim()) {
      const safePrimary = await assertSafePublicHttpUrl(cleanTrackedSourceUrl(patch.url));
      const nextUrl = safePrimary.toString();
      if (nextUrl !== repo.url) urlChanged = true;
      repo.url = nextUrl;
      const isGh = safePrimary.hostname === 'github.com' || safePrimary.hostname === 'www.github.com';
      repo.type = isGh ? 'github-repo' : 'm3u-url';
      for (const src of this.sourcesById.values()) {
        if (src.repositoryId === repo.id) src.repositoryUrl = nextUrl;
      }
    }

    if (repo.type !== 'builtin' && Array.isArray(patch.urls)) {
      const cleanedUrls: string[] = [repo.url];
      for (const candidate of patch.urls) {
        const trimmed = cleanTrackedSourceUrl(String(candidate || ''));
        if (!trimmed || trimmed === repo.url) continue;
        const safeMirror = await assertSafePublicHttpUrl(trimmed);
        cleanedUrls.push(safeMirror.toString());
      }
      const nextUrls = Array.from(new Set(cleanedUrls));
      if (JSON.stringify(nextUrls) !== JSON.stringify(repo.urls || [repo.url])) {
        urlChanged = true;
      }
      repo.urls = nextUrls;
    }

    if (typeof patch.defaultCountry === 'string') {
      repo.defaultCountry = patch.defaultCountry.trim().toUpperCase().slice(0, 2) || undefined;
    }

    if (typeof patch.note === 'string') {
      repo.note = patch.note.trim().slice(0, 300) || undefined;
    }

    if (typeof patch.enabled === 'boolean') {
      repo.enabled = patch.enabled;
      this.applyRepositoryEnabledState(repo.id, repo.enabled);
    }

    if (repo.type === 'builtin' || DEFAULT_REMOTE_REPOS.some((d) => d.id === repo.id)) {
      this.repositoryOverrides[repo.id] = {
        name: repo.name,
        url: repo.url,
        urls: repo.urls,
        defaultCountry: repo.defaultCountry || '',
        enabled: repo.enabled,
        note: repo.note,
      };
    }

    if (repo.type !== 'builtin' && repo.enabled && (urlChanged || (!wasEnabled && repo.enabled))) {
      await this.syncRepository(repo.id);
    }

    this.schedulePersist();
    return { ...repo };
  }

  public removeRepository(repoId: string): boolean {
    const idx = this.repositories.findIndex((r) => r.id === repoId);
    if (idx < 0 || this.repositories[idx].type === 'builtin') return false;

    this.repositories.splice(idx, 1);
    this.removedRepositoryIds.add(repoId);
    delete this.repositoryOverrides[repoId];

    for (const src of this.sourcesById.values()) {
      if (src.repositoryId === repoId) {
        src.removedFromSource = true;
        const ch = this.channelsById.get(src.channelId);
        if (ch) this.recomputeActiveSourceForChannel(ch);
      }
    }
    this.schedulePersist();
    return true;
  }

  // ===== Reference Sources & Portals Directory CRUD =====

  public getReferenceSources(): ReferenceSourceRecord[] {
    return this.referenceSources.map((r) => ({ ...r }));
  }

  public async addReferenceSource(input: {
    name: string;
    url: string;
    category?: ReferenceSourceCategory;
    country?: string;
    description?: string;
    notes?: string;
    enabled?: boolean;
  }): Promise<ReferenceSourceRecord> {
    const name = input.name.trim().slice(0, 120);
    if (!name) throw new Error('Source name is required');
    const safeUrl = await assertSafePublicHttpUrl(cleanTrackedSourceUrl(input.url));
    const urlStr = safeUrl.toString();

    const allowedCats: ReferenceSourceCategory[] = [
      'web-portal',
      'github-topic',
      'github-app',
      'android-app',
      'playlist-shortlink',
    ];
    const category: ReferenceSourceCategory = allowedCats.includes(input.category as ReferenceSourceCategory)
      ? (input.category as ReferenceSourceCategory)
      : 'web-portal';

    const record: ReferenceSourceRecord = {
      id: `ref-${slugId(`${urlStr}::${Date.now()}`)}`,
      name,
      url: urlStr,
      category,
      country: input.country?.trim().toUpperCase().slice(0, 2) || undefined,
      description: input.description?.trim().slice(0, 240) || 'External IPTV / Live TV reference source',
      notes: input.notes?.trim().slice(0, 300) || undefined,
      enabled: input.enabled ?? true,
      addedAt: new Date().toISOString(),
    };
    this.referenceSources.unshift(record);
    this.schedulePersist();
    return { ...record };
  }

  public async updateReferenceSource(
    id: string,
    patch: {
      name?: string;
      url?: string;
      category?: ReferenceSourceCategory;
      country?: string;
      description?: string;
      notes?: string;
      enabled?: boolean;
    }
  ): Promise<ReferenceSourceRecord> {
    const rec = this.referenceSources.find((r) => r.id === id);
    if (!rec) throw new Error('Reference source not found');

    if (typeof patch.name === 'string' && patch.name.trim()) {
      rec.name = patch.name.trim().slice(0, 120);
    }
    if (typeof patch.url === 'string' && patch.url.trim()) {
      const safe = await assertSafePublicHttpUrl(cleanTrackedSourceUrl(patch.url));
      rec.url = safe.toString();
    }
    const allowedCats: ReferenceSourceCategory[] = [
      'web-portal',
      'github-topic',
      'github-app',
      'android-app',
      'playlist-shortlink',
    ];
    if (patch.category && allowedCats.includes(patch.category)) {
      rec.category = patch.category;
    }
    if (typeof patch.country === 'string') {
      rec.country = patch.country.trim().toUpperCase().slice(0, 2) || undefined;
    }
    if (typeof patch.description === 'string') {
      rec.description = patch.description.trim().slice(0, 240);
    }
    if (typeof patch.notes === 'string') {
      rec.notes = patch.notes.trim().slice(0, 300) || undefined;
    }
    if (typeof patch.enabled === 'boolean') {
      rec.enabled = patch.enabled;
    }

    this.schedulePersist();
    return { ...rec };
  }

  public removeReferenceSource(id: string): boolean {
    const idx = this.referenceSources.findIndex((r) => r.id === id);
    if (idx < 0) return false;
    this.referenceSources.splice(idx, 1);
    this.schedulePersist();
    return true;
  }

  public getStreamHeadersForUrl(url: string): StreamHeaders | undefined {
    const src = this.sourcesByUrl.get(url);
    return src?.streamHeaders;
  }

  private applyChannelOverride(ch: UnifiedChannelRecord): void {
    const ov = this.channelOverrides[ch.id];
    if (ov) {
      if (ov.canonicalName) ch.canonicalName = ov.canonicalName;
      if (ov.category && VALID_CHANNEL_CATEGORIES.includes(ov.category)) ch.category = ov.category;
      if (typeof ov.country === 'string') ch.country = ov.country;
      if (typeof ov.group === 'string' && ov.group) ch.group = ov.group;
      if (typeof ov.logo === 'string') ch.logo = ov.logo;
      if (typeof ov.isUhd === 'boolean') ch.isUhd = ov.isUhd;
    }
    if (typeof this.channelOrder[ch.id] === 'number') {
      ch.manualOrder = this.channelOrder[ch.id];
    }
  }

  public purgeAdultChannels(persist = true): { removedChannels: number; removedSources: number } {
    let removedChannels = 0;
    let removedSources = 0;

    this.customChannels = this.customChannels.filter(
      (entry) => !isAdultChannelEntry(entry.originalName, entry.group, entry.streamUrl)
    );

    for (const ch of this.channels) {
      if (!ch.active) continue;
      const sampleUrls = ch.sourceIds
        .map((sid) => this.sourcesById.get(sid)?.streamUrl || '')
        .filter(Boolean);
      const hit =
        isAdultChannelEntry(ch.canonicalName, ch.group, sampleUrls[0] || '') ||
        ch.alternativeNames.some((alt) => isAdultChannelEntry(alt, ch.group, '')) ||
        sampleUrls.some((u) => isAdultChannelEntry('', '', u));

      if (hit) {
        ch.active = false;
        removedChannels += 1;
        this.adultBlockedCount += 1;
        for (const sid of ch.sourceIds) {
          const src = this.sourcesById.get(sid);
          if (src && !src.removedFromSource) {
            src.removedFromSource = true;
            removedSources += 1;
          }
        }
      }
    }

    if (persist && (removedChannels > 0 || removedSources > 0)) {
      this.schedulePersist();
    }
    return { removedChannels, removedSources };
  }

  public async addSingleChannel(input: {
    name: string;
    stream_url: string;
    backup_urls?: string[];
    logo?: string;
    country?: string;
    group?: string;
    category?: ChannelCategory;
    is_uhd?: boolean;
  }): Promise<PublicTvChannel> {
    const safeUrl = await assertSafePublicHttpUrl(input.stream_url);
    const name = input.name.trim().slice(0, 120);
    if (!name) throw new Error('Channel name is required');
    const urlStr = safeUrl.toString();
    const groupStr = input.group?.trim() || input.category || 'Sports';

    if (isAdultChannelEntry(name, groupStr, urlStr)) {
      throw new Error('Adult / 18+ channels are strictly blocked on GoalLive.');
    }

    let safeLogo = '';
    if (input.logo && input.logo.trim()) {
      const parsedLogo = await assertSafePublicHttpUrl(input.logo.trim());
      safeLogo = parsedLogo.toString();
    }

    const safeBackups: string[] = [];
    if (Array.isArray(input.backup_urls)) {
      for (const rawBackup of input.backup_urls) {
        const trimmed = String(rawBackup || '').trim();
        if (!trimmed || trimmed === urlStr) continue;
        const parsedBackup = await assertSafePublicHttpUrl(trimmed);
        const bStr = parsedBackup.toString();
        if (isAdultChannelEntry(name, groupStr, bStr)) {
          throw new Error('Adult / 18+ stream URLs are strictly blocked on GoalLive.');
        }
        if (!safeBackups.includes(bStr)) safeBackups.push(bStr);
      }
    }

    const explicitCategory: ChannelCategory | undefined =
      input.category && VALID_CHANNEL_CATEGORIES.includes(input.category) ? input.category : undefined;
    const countryCode = input.country?.trim().toUpperCase().slice(0, 2) || '';

    const primaryEntry: RawDiscoveredEntry = {
      originalName: name,
      streamUrl: urlStr,
      logo: safeLogo,
      country: countryCode,
      language: '',
      group: groupStr,
      epgId: '',
      repositoryId: 'custom-manual',
      repositoryName: 'Manual Admin Channel',
      repositoryUrl: 'manual://admin',
      playlistRef: 'manual',
      explicitCategory,
    };

    // If an identically keyed channel was previously deleted, allow admin to re-add it cleanly
    const sig = buildIdentitySignature({
      originalName: primaryEntry.originalName,
      country: primaryEntry.country,
      language: '',
      epgId: '',
      logo: primaryEntry.logo,
      group: primaryEntry.group,
    });
    const deterministicId = slugId(`${sig.baseKey || slugId(name)}::${sig.editionKey}::${sig.country || 'global'}`);
    this.deletedChannelIds.delete(deterministicId);

    this.customChannels.unshift(primaryEntry);
    this.ingestEntries([primaryEntry]);

    const primarySrc = this.sourcesByUrl.get(urlStr);
    if (!primarySrc) throw new Error('Unable to register channel stream URL');
    const ch = this.channelsById.get(primarySrc.channelId)!;

    // Bind any backup servers directly into this same unified channel so failover uses them automatically
    for (const backupUrl of safeBackups) {
      const backupSourceId = slugId(`custom-manual::${backupUrl}`);
      this.manualMerges[backupSourceId] = ch.id;
      const backupEntry: RawDiscoveredEntry = {
        ...primaryEntry,
        streamUrl: backupUrl,
      };
      this.customChannels.unshift(backupEntry);
      this.ingestEntries([backupEntry]);
    }

    // Apply explicit admin category / 4K / logo / name overrides
    const ov: ChannelOverride = { ...(this.channelOverrides[ch.id] || {}), canonicalName: name };
    if (explicitCategory) ov.category = explicitCategory;
    if (groupStr) ov.group = groupStr;
    if (countryCode) ov.country = countryCode;
    if (safeLogo) ov.logo = safeLogo;
    if (typeof input.is_uhd === 'boolean') ov.isUhd = input.is_uhd;
    this.channelOverrides[ch.id] = ov;
    this.applyChannelOverride(ch);

    // Put newly added admin channels near the top if they don't already have an order
    if (typeof this.channelOrder[ch.id] !== 'number') {
      const currentMin = Object.values(this.channelOrder).reduce((min, v) => Math.min(min, v), 100);
      const nextRank = currentMin - 1;
      this.channelOrder[ch.id] = nextRank;
      ch.manualOrder = nextRank;
    }

    this.recomputeActiveSourceForChannel(ch);
    this.schedulePersist();
    // Kick off non-blocking probe so multi-server channel immediately picks the working server
    void this.checkChannelHealth(ch.id);

    return this.toPublicChannel(ch);
  }

  public async updateChannel(
    channelId: string,
    patch: {
      name?: string;
      category?: ChannelCategory;
      country?: string;
      group?: string;
      logo?: string;
      is_uhd?: boolean;
      stream_url?: string;
    }
  ) {
    const ch = this.channelsById.get(channelId);
    if (!ch || !ch.active) throw new Error('Channel not found');

    const nextName = typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 120) : ch.canonicalName;
    const nextGroup = typeof patch.group === 'string' && patch.group.trim() ? patch.group.trim().slice(0, 80) : ch.group;
    if (isAdultChannelEntry(nextName, nextGroup, typeof patch.stream_url === 'string' ? patch.stream_url : '')) {
      throw new Error('Adult / 18+ channel names, groups, or URLs are strictly blocked.');
    }

    const ov: ChannelOverride = { ...(this.channelOverrides[ch.id] || {}) };
    if (typeof patch.name === 'string' && patch.name.trim()) {
      ov.canonicalName = nextName;
      ch.manualMergeLocked = true;
    }
    if (patch.category && VALID_CHANNEL_CATEGORIES.includes(patch.category)) {
      ov.category = patch.category;
      if (!patch.group) {
        ov.group = patch.category;
      }
    }
    if (typeof patch.group === 'string' && patch.group.trim()) {
      ov.group = nextGroup;
    }
    if (typeof patch.country === 'string') {
      const cleanCountry = patch.country.trim().toUpperCase().slice(0, 2);
      ov.country = cleanCountry === 'UK' ? 'GB' : cleanCountry;
    }
    if (typeof patch.logo === 'string') {
      const trimmedLogo = patch.logo.trim();
      if (!trimmedLogo) {
        ov.logo = '';
      } else {
        const parsedLogo = await assertSafePublicHttpUrl(trimmedLogo);
        ov.logo = parsedLogo.toString();
      }
    }
    if (typeof patch.is_uhd === 'boolean') {
      ov.isUhd = patch.is_uhd;
    }

    this.channelOverrides[ch.id] = ov;
    this.applyChannelOverride(ch);

    if (typeof patch.stream_url === 'string' && patch.stream_url.trim()) {
      const parsedStream = await assertSafePublicHttpUrl(patch.stream_url.trim());
      const nextUrl = parsedStream.toString();
      const existingSrc = ch.sourceIds
        .map((sid) => this.sourcesById.get(sid))
        .find((s) => s && !s.removedFromSource && s.streamUrl.trim() === nextUrl);

      if (existingSrc) {
        existingSrc.disabled = false;
        existingSrc.priority = Math.max(existingSrc.priority, 90);
        this.sourceOverrides[existingSrc.id] = { priority: existingSrc.priority, disabled: false };
        this.preferredSourcesByChannel[ch.id] = existingSrc.id;
        ch.preferredSourceId = existingSrc.id;
        ch.activeSourceId = existingSrc.id;
      } else {
        const manualSourceId = slugId(`custom-manual::${nextUrl}`);
        this.manualMerges[manualSourceId] = ch.id;
        const entry: RawDiscoveredEntry = {
          originalName: ch.canonicalName,
          streamUrl: nextUrl,
          logo: ch.logo,
          country: ch.country,
          language: ch.language || '',
          group: ch.group || ch.category,
          epgId: ch.epgId || '',
          repositoryId: 'custom-manual',
          repositoryName: 'Manual Admin Channel',
          repositoryUrl: 'manual://admin',
          playlistRef: 'manual',
          protocolHint: detectStreamProtocol(nextUrl),
          explicitCategory: ch.category,
        };
        this.customChannels = [entry, ...this.customChannels.filter((e) => e.streamUrl.trim() !== nextUrl)];
        this.ingestEntries([entry]);
        const newSrc = this.sourcesByUrl.get(nextUrl);
        if (newSrc) {
          newSrc.disabled = false;
          newSrc.priority = 95;
          newSrc.healthScore = computeStreamHealthScore(newSrc);
          this.sourceOverrides[newSrc.id] = { priority: 95, disabled: false };
          this.preferredSourcesByChannel[ch.id] = newSrc.id;
          ch.preferredSourceId = newSrc.id;
          ch.activeSourceId = newSrc.id;
        }
      }
      this.recomputeActiveSourceForChannel(ch);
    }

    this.schedulePersist();
    return {
      ...ch,
      publicChannel: this.toPublicChannel(ch),
      sources: this.getRankedSourcesForChannel(ch.id),
    };
  }

  public moveChannel(
    channelId: string,
    opts: {
      direction?: 'up' | 'down' | 'top';
      targetCategory?: ChannelCategory;
      position?: number;
      orderedVisibleIds?: string[];
    }
  ) {
    const ch = this.channelsById.get(channelId);
    if (!ch || !ch.active) throw new Error('Channel not found');

    // 1. Move to another category/group if requested
    if (opts.targetCategory && VALID_CHANNEL_CATEGORIES.includes(opts.targetCategory)) {
      const ov: ChannelOverride = { ...(this.channelOverrides[ch.id] || {}) };
      ov.category = opts.targetCategory;
      ov.group = opts.targetCategory;
      this.channelOverrides[ch.id] = ov;
      this.applyChannelOverride(ch);
    }

    // 2. Reorder position (top / up / down / explicit position)
    if (opts.direction === 'top') {
      const currentMin = Object.values(this.channelOrder).reduce((min, v) => Math.min(min, v), 1);
      const nextRank = currentMin - 1;
      this.channelOrder[ch.id] = nextRank;
      ch.manualOrder = nextRank;
    } else if (opts.direction === 'up' || opts.direction === 'down') {
      // Build current sorted list of top channels (or visible slice) to swap adjacent ranks cleanly
      const visibleIds =
        Array.isArray(opts.orderedVisibleIds) && opts.orderedVisibleIds.length > 0
          ? opts.orderedVisibleIds.filter((id) => this.channelsById.get(id)?.active)
          : this.getAdminChannels({ limit: 150 }).map((c) => c.id);

      const idx = visibleIds.indexOf(channelId);
      if (idx >= 0) {
        const swapIdx = opts.direction === 'up' ? Math.max(0, idx - 1) : Math.min(visibleIds.length - 1, idx + 1);
        if (swapIdx !== idx) {
          const reordered = [...visibleIds];
          const [moved] = reordered.splice(idx, 1);
          reordered.splice(swapIdx, 0, moved);
          reordered.forEach((id, rankIdx) => {
            const rank = rankIdx + 1;
            this.channelOrder[id] = rank;
            const item = this.channelsById.get(id);
            if (item) item.manualOrder = rank;
          });
        }
      } else {
        const cur = typeof this.channelOrder[ch.id] === 'number' ? this.channelOrder[ch.id] : 100;
        const nextRank = opts.direction === 'up' ? cur - 1 : cur + 1;
        this.channelOrder[ch.id] = nextRank;
        ch.manualOrder = nextRank;
      }
    } else if (typeof opts.position === 'number' && Number.isFinite(opts.position)) {
      const nextRank = Math.max(1, Math.round(opts.position));
      this.channelOrder[ch.id] = nextRank;
      ch.manualOrder = nextRank;
    }

    this.schedulePersist();
    return {
      ...ch,
      sources: this.getRankedSourcesForChannel(ch.id),
    };
  }

  public removeChannel(channelId: string): boolean {
    const ch = this.channelsById.get(channelId);
    if (!ch) return false;
    ch.active = false;
    this.deletedChannelIds.add(channelId);
    delete this.channelOverrides[channelId];
    delete this.channelOrder[channelId];
    delete this.preferredSourcesByChannel[channelId];

    const removedUrls = new Set<string>();
    for (const sid of ch.sourceIds) {
      const src = this.sourcesById.get(sid);
      if (src) {
        src.removedFromSource = true;
        removedUrls.add(src.streamUrl);
      }
    }
    if (removedUrls.size > 0) {
      this.customChannels = this.customChannels.filter((e) => !removedUrls.has(e.streamUrl.trim()));
    }
    this.schedulePersist();
    return true;
  }

  private deriveConnectionQuality(src: StreamSourceRecord | null, healthyCount: number): ConnectionQualityLabel {
    if (!src) return 'All Sources Unavailable';
    if (src.healthStatus === 'offline' && healthyCount === 0) return 'All Sources Unavailable';
    if (src.healthStatus === 'degraded') return 'Reconnecting';
    const lat = src.startupMs ?? src.latencyMs;
    if (src.healthStatus === 'healthy' && (lat === null || lat <= 1800) && src.bufferingCount === 0) {
      return 'Excellent Connection';
    }
    return 'Good Connection';
  }

  public toPublicChannel(ch: UnifiedChannelRecord): PublicTvChannel {
    const ranked = this.getRankedSourcesForChannel(ch.id);
    const enabledRanked = ranked.filter((s) => !s.disabled);
    const activeSrc =
      (ch.activeSourceId ? enabledRanked.find((s) => s.id === ch.activeSourceId) : null) ||
      enabledRanked[0] ||
      ranked[0] ||
      null;

    const isPlayableHealthy = (s: StreamSourceRecord) =>
      s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt));
    const healthyCount = enabledRanked.filter(isPlayableHealthy).length;
    const activeIdx = activeSrc ? Math.max(0, enabledRanked.findIndex((s) => s.id === activeSrc.id)) + 1 : 0;

    const mappedStatus: PublicTvChannel['status'] = !activeSrc
      ? 'offline'
      : isPlayableHealthy(activeSrc)
      ? 'live'
      : activeSrc.healthStatus === 'offline' && healthyCount === 0
      ? 'offline'
      : 'unchecked';

    const streamType: PublicTvChannel['stream_type'] =
      activeSrc?.protocol === 'youtube' || activeSrc?.protocol === 'twitch' || activeSrc?.protocol === 'direct'
        ? activeSrc.protocol
        : 'hls';

    return {
      id: ch.id,
      name: ch.canonicalName,
      alternativeNames: ch.alternativeNames.slice(0, 6),
      stream_url: activeSrc?.streamUrl || '',
      proxy_url: activeSrc?.proxyUrl || '',
      stream_type: streamType,
      logo: ch.logo,
      country: ch.country,
      language: ch.language || undefined,
      group: ch.group,
      category: ch.category,
      source_pack: activeSrc?.repositoryId || 'unified',
      is_uhd: ch.isUhd,
      leagues: ch.leagues,
      epg_id: ch.epgId || undefined,
      status: mappedStatus,
      source_count: enabledRanked.length,
      healthy_source_count: healthyCount,
      active_source_number: activeIdx,
      active_quality: activeSrc?.resolution || (ch.isUhd ? '1080p' : null),
      active_latency_ms: activeSrc?.latencyMs ?? null,
      last_checked_at: activeSrc?.lastCheckedAt ?? ch.lastHealthCheckAt,
    };
  }

  private getAlphaBucket(name: string): string {
    const first = (name || '').trim().charAt(0).toUpperCase();
    if (first >= 'A' && first <= 'Z') return first;
    return '0-9';
  }

  public queryChannels(params: {
    q?: string;
    category?: string;
    country?: string;
    pack?: string;
    hlsOnly?: boolean;
    letter?: string;
    sort?: 'health' | 'az' | 'za';
    limit?: number;
    offset?: number;
  }) {
    const q = (params.q || '').trim().toLowerCase();
    const cat = (params.category || '').trim().toLowerCase();
    const country = (params.country || '').trim().toUpperCase();
    const pack = (params.pack || '').trim();
    const letter = (params.letter || '').trim().toUpperCase();
    const sortMode: 'health' | 'az' | 'za' =
      params.sort === 'az' || params.sort === 'za' ? params.sort : 'health';

    let filtered = this.channels.filter(
      (c) => c.active && !isBlockedTvChannel({ name: c.canonicalName, country_code: c.country, group: c.group })
    );

    if (pack && pack !== 'all') {
      filtered = filtered.filter((c) =>
        c.sourceIds.some((sid) => {
          const s = this.sourcesById.get(sid);
          return s && !s.removedFromSource && s.repositoryId === pack;
        })
      );
    }

    if (cat && cat !== 'all') {
      if (cat === 'sports-all' || cat === 'sports') {
        filtered = filtered.filter((c) => c.category === 'Sports' || c.category === 'Sports 4K');
      } else if (cat === 'sports-4k' || cat === 'sports 4k') {
        filtered = filtered.filter((c) => c.category === 'Sports 4K');
      } else if (cat === 'middle-east' || cat === 'middle east') {
        filtered = filtered.filter((c) => c.category === 'Middle East');
      } else if (cat === 'india' || cat === 'jiotv' || cat === 'india / jiotv') {
        filtered = filtered.filter((c) => c.category === 'India / JioTV' || c.country === 'IN');
      } else if (cat === 'bdix' || cat === 'bangladesh') {
        filtered = filtered.filter(
          (c) =>
            c.category === 'Bangladesh' ||
            c.country === 'BD' ||
            c.sourceIds.some((sid) => {
              const rid = this.sourcesById.get(sid)?.repositoryId || '';
              return (
                rid.includes('bdix') ||
                rid.includes('mrgify') ||
                rid.includes('toffee') ||
                rid.includes('playztv') ||
                rid.includes('oopstv')
              );
            })
        );
      } else if (cat === 'uk') {
        filtered = filtered.filter(
          (c) =>
            c.country === 'GB' ||
            c.sourceIds.some((sid) => this.sourcesById.get(sid)?.repositoryId === 'iptv-org-uk')
        );
      } else {
        filtered = filtered.filter((c) => c.category.toLowerCase() === cat || c.group.toLowerCase() === cat);
      }
    }

    if (country && country !== 'ALL') {
      if (country === 'MENA') {
        const menaSet = new Set(['AE', 'QA', 'SA', 'EG', 'KW', 'BH', 'OM', 'JO', 'LB', 'MA', 'DZ', 'TN', 'IQ']);
        filtered = filtered.filter((c) => menaSet.has(c.country.toUpperCase()) || c.category === 'Middle East');
      } else if (country === 'UK' || country === 'GB') {
        filtered = filtered.filter((c) => c.country.toUpperCase() === 'GB' || c.country.toUpperCase() === 'UK');
      } else {
        filtered = filtered.filter((c) => c.country.toUpperCase() === country);
      }
    }

    if (params.hlsOnly) {
      filtered = filtered.filter((c) => {
        const activeSrc = c.activeSourceId ? this.sourcesById.get(c.activeSourceId) : null;
        return activeSrc?.protocol === 'hls';
      });
    }

    if (q) {
      const qSpaced = q.replace(/[-_\s]+/g, ' ').trim();
      const qCompact = q.replace(/[-_\s]+/g, '');
      const matchesQ = (txt: string) => {
        const low = txt.toLowerCase();
        if (low.includes(q)) return true;
        if (low.replace(/[-_\s]+/g, ' ').includes(qSpaced)) return true;
        if (qCompact.length >= 3 && low.replace(/[-_\s]+/g, '').includes(qCompact)) return true;
        return false;
      };
      filtered = filtered.filter(
        (c) =>
          matchesQ(c.canonicalName) ||
          c.alternativeNames.some((n) => matchesQ(n)) ||
          matchesQ(c.group) ||
          matchesQ(c.country) ||
          matchesQ(c.category)
      );
    }

    // When browsing in health mode (not A-Z directory mode and not searching), hide confirmed all-offline channels if workable ones exist
    if (!q && sortMode === 'health' && !letter) {
      const workable = filtered.filter((c) => {
        const enabled = c.sourceIds
          .map((sid) => this.sourcesById.get(sid))
          .filter((s): s is StreamSourceRecord => Boolean(s && !s.disabled && !s.removedFromSource));
        if (!enabled.length) return false;
        const allCheckedAndOffline = enabled.every((s) => Boolean(s.lastCheckedAt) && s.healthStatus === 'offline');
        return !allCheckedAndOffline;
      });
      if (workable.length > 0) {
        filtered = workable;
      }
    }

    // Compute A-Z letter bucket counts BEFORE applying letter filter
    const letterCounts: Record<string, number> = {};
    for (const c of filtered) {
      const bucket = this.getAlphaBucket(c.canonicalName);
      letterCounts[bucket] = (letterCounts[bucket] || 0) + 1;
    }

    if (letter && letter !== 'ALL') {
      filtered = filtered.filter((c) => this.getAlphaBucket(c.canonicalName) === letter);
    }

    const nowMs = Date.now();
    const statusWeight = (s?: StreamSourceRecord | null) => {
      if (!s) return -100;
      if (s.healthStatus === 'healthy') {
        const lastOk = s.lastSuccessAt ? Date.parse(s.lastSuccessAt) : 0;
        return lastOk > 0 && nowMs - lastOk <= 20 * 60_000 ? 90 : 55;
      }
      if (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt)) return 25;
      if (s.healthStatus === 'unchecked') return 0;
      if (s.healthStatus === 'degraded') return -30;
      return -100;
    };
    const qNorm = q.replace(/[-_\s]+/g, ' ').trim();
    const isAllOffline = (c: UnifiedChannelRecord) => {
      const enabled = c.sourceIds
        .map((sid) => this.sourcesById.get(sid))
        .filter((s): s is StreamSourceRecord => Boolean(s && !s.disabled && !s.removedFromSource));
      return enabled.length === 0 || enabled.every((s) => Boolean(s.lastCheckedAt) && s.healthStatus === 'offline');
    };

    const sorted = [...filtered].sort((a, b) => {
      if (sortMode === 'az') {
        return a.canonicalName.localeCompare(b.canonicalName, undefined, { sensitivity: 'base', numeric: true });
      }
      if (sortMode === 'za') {
        return b.canonicalName.localeCompare(a.canonicalName, undefined, { sensitivity: 'base', numeric: true });
      }
      if (qNorm) {
        const relScore = (c: UnifiedChannelRecord) => {
          const n = c.canonicalName.toLowerCase().replace(/[-_\s]+/g, ' ').trim();
          let score = 0;
          if (n === qNorm) score = 220;
          else if (n.startsWith(`${qNorm} `) || n.startsWith(`${qNorm}-`)) score = 180;
          else if (new RegExp(`(^|\\s)${qNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'i').test(n)) score = 120;
          const aSrc = c.activeSourceId ? this.sourcesById.get(c.activeSourceId) : null;
          if (aSrc?.healthStatus === 'healthy') score += 65;
          else if (aSrc?.healthStatus === 'degraded' && Boolean(aSrc.lastSuccessAt)) score += 30;
          else if (isAllOffline(c)) score -= 140;
          return score;
        };
        const diff = relScore(b) - relScore(a);
        if (diff !== 0) return diff;
      }
      const aOrd = typeof a.manualOrder === 'number' ? a.manualOrder : Number.POSITIVE_INFINITY;
      const bOrd = typeof b.manualOrder === 'number' ? b.manualOrder : Number.POSITIVE_INFINITY;
      if (aOrd !== bOrd) return aOrd - bOrd;

      const aSrc = a.activeSourceId ? this.sourcesById.get(a.activeSourceId) : null;
      const bSrc = b.activeSourceId ? this.sourcesById.get(b.activeSourceId) : null;
      const aScore = statusWeight(aSrc) + (aSrc?.healthScore ?? 35) + Math.min(20, (a.sourceIds.length - 1) * 5);
      const bScore = statusWeight(bSrc) + (bSrc?.healthScore ?? 35) + Math.min(20, (b.sourceIds.length - 1) * 5);
      return bScore - aScore;
    });

    const catMap = new Map<string, number>();
    const countryMap = new Map<string, number>();
    for (const c of this.channels) {
      if (!c.active) continue;
      catMap.set(c.category, (catMap.get(c.category) || 0) + 1);
      if (c.country) {
        const normalizedCode = c.country.toUpperCase() === 'UK' ? 'GB' : c.country.toUpperCase();
        countryMap.set(normalizedCode, (countryMap.get(normalizedCode) || 0) + 1);
      }
    }

    const limit = Math.min(Math.max(params.limit || 60, 1), 500);
    const offset = Math.max(params.offset || 0, 0);

    return {
      channels: sorted.slice(offset, offset + limit).map((c) => this.toPublicChannel(c)),
      total: sorted.length,
      letterCounts,
      categories: Array.from(catMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      countries: Array.from(countryMap.entries())
        .map(([code, count]) => {
          const meta = WORLD_COUNTRY_NAME_BY_CODE.get(code);
          return {
            code,
            name: meta?.name || code,
            flag: meta?.flag || isoCodeToFlag(code),
            count,
          };
        })
        .sort((a, b) => b.count - a.count),
      packs: this.getRepositories().map((r) => ({
        id: r.id,
        name: r.name,
        source: r.url,
        type: r.type === 'builtin' ? ('builtin' as const) : ('remote' as const),
        channelCount: r.channelCount,
        lastSynced: r.lastSynced,
        status: r.status,
        note: r.note,
      })),
    };
  }

  public getPublicChannelById(id: string): PublicTvChannel | undefined {
    const ch = this.channelsById.get(id);
    if (!ch || !ch.active) return undefined;
    return this.toPublicChannel(ch);
  }

  public getChannelsForMatch(leagueSlug: string, leagueName: string): PublicTvChannel[] {
    const slug = (leagueSlug || '').toLowerCase();
    const lname = (leagueName || '').toLowerCase();
    const scored: { ch: UnifiedChannelRecord; score: number }[] = [];

    for (const ch of this.channels) {
      if (!ch.active) continue;
      if (ch.category !== 'Sports' && ch.category !== 'Sports 4K') continue;
      let score = ch.isUhd ? 5 : 1;
      if (ch.leagues.includes(slug)) score += 12;
      if (lname.includes('premier') && /sky sport|tnt|hubpremier|astro/.test(ch.canonicalName.toLowerCase())) score += 10;
      if (lname.includes('liga') && /laliga|movistar|eleven|dazn/.test(ch.canonicalName.toLowerCase())) score += 10;
      if (lname.includes('bundesliga') && /bundesliga|sky sport/.test(ch.canonicalName.toLowerCase())) score += 10;
      if (lname.includes('champions') && /campeones|tnt|canal|bein|bt sport/.test(ch.canonicalName.toLowerCase())) score += 10;
      if (lname.includes('serie a') && /sportitalia|rai|eleven/.test(ch.canonicalName.toLowerCase())) score += 8;
      score += Math.min(6, ch.sourceIds.length * 2);
      if (score >= 5) scored.push({ ch, score });
    }

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((s) => this.toPublicChannel(s.ch));
  }

  public async checkChannelHealth(channelId: string): Promise<PublicTvChannel | null> {
    const ch = this.channelsById.get(channelId);
    if (!ch) return null;
    const sources = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);
    // Probe up to 5 servers for multi-source channels and automatically select the best working server
    for (const src of sources.slice(0, 5)) {
      const probe = await checkStreamHealthWithDedupe(src, this.monitorConfig, true);
      applyProbeResultToSource(src, probe, this.monitorConfig);
      if (src.healthStatus === 'healthy') {
        break;
      }
    }
    this.recomputeActiveSourceForChannel(ch);
    this.schedulePersist();
    return this.toPublicChannel(ch);
  }

  private buildPlaybackServerList(ranked: StreamSourceRecord[], ch: UnifiedChannelRecord) {
    return ranked.map((s, idx) => ({
      sourceNumber: idx + 1,
      sourceId: s.id,
      status: s.healthStatus,
      working: s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt)),
      quality: s.resolution || (ch.isUhd ? '1080p' : 'Auto'),
      latencyMs: s.startupMs ?? s.latencyMs,
      protocol: s.protocol,
      healthScore: s.healthScore,
    }));
  }

  private buildSessionSourcePayload(candidate: StreamSourceRecord, ch: UnifiedChannelRecord) {
    return {
      sourceId: candidate.id,
      streamUrl: candidate.streamUrl,
      proxyUrl: candidate.proxyUrl,
      streamType: candidate.protocol === 'dash' ? 'hls' : candidate.protocol,
      protocol: candidate.protocol,
      status: candidate.healthStatus,
      quality: candidate.resolution || (ch.isUhd ? '1080p' : 'Auto'),
      bandwidthBps: candidate.bandwidthBps,
      latencyMs: candidate.latencyMs,
      lastCheckedAt: candidate.lastCheckedAt,
      healthScore: candidate.healthScore,
    };
  }

  private normalizeBaseBrandKey(name: string): string {
    let s = (name || '')
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/[-_|:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const regionQualitySuffix =
      /\s+(latin\s+america|south\s+america|north\s+america|central\s+america|argentina|colombia|mexico|chile|peru|ecuador|venezuela|uruguay|paraguay|bolivia|brazil|brasil|united\s+states|usa|us|uk|united\s+kingdom|canada|australia|spain|italy|france|germany|portugal|netherlands|poland|romania|greece|turkey|india|pakistan|bangladesh|mena|arabia|hd|fhd|uhd|4k|sd|1080p|720p|540p|480p|360p|240p|hevc|h265)$/i;
    for (let i = 0; i < 4; i++) {
      const next = s.replace(regionQualitySuffix, '').trim();
      if (next === s || next.length < 2) break;
      s = next;
    }
    return s;
  }

  private resolveChannel(channelId: string, channelName?: string): UnifiedChannelRecord | null {
    const direct = this.channelsById.get(channelId);
    if (direct && direct.active) return direct;
    if (!channelName) return direct || null;

    const targetExact = channelName.toLowerCase().replace(/\s+/g, ' ').trim();
    const targetBrand = this.normalizeBaseBrandKey(channelName);
    if (!targetExact && !targetBrand) return null;

    const candidates = this.channels.filter((c) => {
      if (!c.active) return false;
      const cn = c.canonicalName.toLowerCase().replace(/\s+/g, ' ').trim();
      if (cn === targetExact) return true;
      if (targetBrand.length >= 3 && this.normalizeBaseBrandKey(c.canonicalName) === targetBrand) return true;
      return false;
    });

    if (!candidates.length) return null;
    candidates.sort((a, b) => {
      const aSrc = a.activeSourceId ? this.sourcesById.get(a.activeSourceId) : null;
      const bSrc = b.activeSourceId ? this.sourcesById.get(b.activeSourceId) : null;
      const aOk = aSrc?.healthStatus === 'healthy' ? 2 : aSrc?.healthStatus === 'degraded' && aSrc.lastSuccessAt ? 1 : 0;
      const bOk = bSrc?.healthStatus === 'healthy' ? 2 : bSrc?.healthStatus === 'degraded' && bSrc.lastSuccessAt ? 1 : 0;
      if (bOk !== aOk) return bOk - aOk;
      return b.sourceIds.length - a.sourceIds.length;
    });
    return candidates[0];
  }

  private async discoverSiblingWorkingSources(
    ch: UnifiedChannelRecord,
    excludeIds: Set<string>,
    forceRecheck = false
  ): Promise<StreamSourceRecord[]> {
    const baseKey = this.normalizeBaseBrandKey(ch.canonicalName);
    if (baseKey.length < 3) return [];

    const ownUrls = new Set(
      ch.sourceIds
        .map((sid) => this.sourcesById.get(sid)?.streamUrl)
        .filter((u): u is string => Boolean(u))
    );

    const siblingSources: StreamSourceRecord[] = [];
    for (const other of this.channels) {
      if (!other.active || other.id === ch.id) continue;
      if (this.normalizeBaseBrandKey(other.canonicalName) !== baseKey) continue;
      const otherRanked = this.getRankedSourcesForChannel(other.id).filter(
        (s) => !s.disabled && !excludeIds.has(s.id) && !ownUrls.has(s.streamUrl)
      );
      for (const s of otherRanked) {
        siblingSources.push(s);
      }
    }

    if (!siblingSources.length) return [];

    // Prefer already freshly healthy sibling sources; otherwise live-probe up to 4 candidates
    const now = Date.now();
    const alreadyWorking = siblingSources.filter(
      (s) =>
        s.healthStatus === 'healthy' &&
        s.lastSuccessAt &&
        now - Date.parse(s.lastSuccessAt) <= 180_000
    );
    if (alreadyWorking.length && !forceRecheck) {
      return alreadyWorking.slice(0, 3);
    }

    const toProbe = siblingSources
      .filter((s) => s.healthStatus !== 'offline' || forceRecheck || s.cooldownUntil <= now)
      .slice(0, 4);

    if (toProbe.length) {
      const fastCfg = {
        ...this.monitorConfig,
        timeoutMs: Math.min(this.monitorConfig.timeoutMs, 4200),
      };
      await Promise.allSettled(
        toProbe.map(async (src) => {
          const probe = await checkStreamHealthWithDedupe(src, fastCfg, false);
          applyProbeResultToSource(src, probe, fastCfg);
        })
      );
    }

    return siblingSources
      .filter((s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt)))
      .sort((a, b) => b.healthScore - a.healthScore)
      .slice(0, 3);
  }

  public async startPlaybackSession(
    channelId: string,
    opts?: { forceRecheck?: boolean; channelName?: string }
  ) {
    const ch = this.resolveChannel(channelId, opts?.channelName);
    if (!ch || !ch.active) return null;

    const now = Date.now();
    const forceRecheck = Boolean(opts?.forceRecheck);
    if (!forceRecheck) {
      const prewarmed = this.prewarmedSessionCache.get(ch.id);
      if (prewarmed && prewarmed.expiresAt > now && prewarmed.payload?.source?.streamUrl) {
        return {
          ...prewarmed.payload,
          channel: this.toPublicChannel(ch),
        };
      }
    }

    let ranked = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);
    if (!ranked.length) {
      return {
        channel: this.toPublicChannel(ch),
        allUnavailable: true,
        source: null,
        sourceNumber: 0,
        totalSources: 0,
        sources: [],
        connectionQuality: 'All Sources Unavailable' as ConnectionQualityLabel,
      };
    }

    const top = ranked[0];
    const topLastOkMs = top?.lastSuccessAt ? Date.parse(top.lastSuccessAt) : 0;
    const topIsFreshlyHealthy =
      !forceRecheck &&
      top?.healthStatus === 'healthy' &&
      topLastOkMs > 0 &&
      now - topLastOkMs <= 180_000;

    if (!topIsFreshlyHealthy) {
      if (forceRecheck) {
        for (const s of ranked) {
          s.cooldownUntil = 0;
        }
      }
      const nonOfflineOrStale = ranked.filter((s) => {
        if (forceRecheck) return true;
        if (s.healthStatus !== 'offline') return true;
        return s.cooldownUntil <= now;
      });
      const pool = nonOfflineOrStale.length ? nonOfflineOrStale : ranked;
      const fastCfg = {
        ...this.monitorConfig,
        timeoutMs: Math.min(this.monitorConfig.timeoutMs, 4200),
      };

      // Wave 1: probe top 6 candidates in parallel
      const wave1 = pool.slice(0, 6);
      await Promise.allSettled(
        wave1.map(async (src) => {
          const probe = await checkStreamHealthWithDedupe(src, fastCfg, forceRecheck);
          applyProbeResultToSource(src, probe, fastCfg);
        })
      );

      // Wave 2: if no working server found in wave 1 and channel has more servers (e.g. T Sports 15+ servers), probe next 8
      const wave1Working = wave1.some(
        (s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))
      );
      if (!wave1Working && pool.length > 6) {
        const wave2 = pool.slice(6, 14);
        await Promise.allSettled(
          wave2.map(async (src) => {
            const probe = await checkStreamHealthWithDedupe(src, fastCfg, forceRecheck);
            applyProbeResultToSource(src, probe, fastCfg);
          })
        );
      }

      this.recomputeActiveSourceForChannel(ch);
      ranked = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);
    }

    // If every source on this channel is offline/dead, automatically discover working sibling servers (e.g. ESPN 5 -> ESPN 5 Latin America)
    const hasWorkingOwn = ranked.some(
      (s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))
    );
    if (!hasWorkingOwn) {
      const siblingWorking = await this.discoverSiblingWorkingSources(
        ch,
        new Set(ranked.map((s) => s.id)),
        forceRecheck
      );
      if (siblingWorking.length) {
        ranked = [...siblingWorking, ...ranked];
      }
    }

    // Working servers are now strictly ranked #1 (S1), #2 (S2), etc.
    const candidate =
      ranked.find((s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))) ||
      ranked.find((s) => s.healthStatus !== 'offline') ||
      ranked[0];

    const sourceIdx = ranked.findIndex((s) => s.id === candidate.id) + 1;
    const healthyCount = ranked.filter(
      (s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))
    ).length;

    if (ch.sourceIds.includes(candidate.id)) {
      ch.activeSourceId = candidate.id;
    }
    this.schedulePersist();

    const sessionPayload = {
      channel: this.toPublicChannel(ch),
      allUnavailable: false,
      source: this.buildSessionSourcePayload(candidate, ch),
      sourceNumber: sourceIdx,
      totalSources: ranked.length,
      sources: this.buildPlaybackServerList(ranked, ch),
      connectionQuality: this.deriveConnectionQuality(candidate, healthyCount),
    };
    this.prewarmedSessionCache.set(ch.id, {
      expiresAt: Date.now() + 90_000,
      payload: sessionPayload,
    });
    return sessionPayload;
  }

  public async selectPlaybackSource(channelId: string, sourceId: string, channelName?: string) {
    const ch = this.resolveChannel(channelId, channelName);
    if (!ch || !ch.active) return null;

    let ranked = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);
    let target = ranked.find((s) => s.id === sourceId);
    if (!target) {
      const external = this.sourcesById.get(sourceId);
      if (external && !external.disabled && !external.removedFromSource) {
        target = external;
        ranked = [external, ...ranked];
      }
    }
    if (!target) return null;

    const sourceIdx = ranked.findIndex((s) => s.id === target.id) + 1;
    const healthyCount = ranked.filter(
      (s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))
    ).length;

    if (ch.sourceIds.includes(target.id)) {
      ch.activeSourceId = target.id;
    }
    this.schedulePersist();

    return {
      channel: this.toPublicChannel(ch),
      allUnavailable: false,
      source: this.buildSessionSourcePayload(target, ch),
      sourceNumber: sourceIdx,
      totalSources: ranked.length,
      sources: this.buildPlaybackServerList(ranked, ch),
      connectionQuality: this.deriveConnectionQuality(target, healthyCount),
    };
  }

  public async failoverPlayback(params: {
    channelId: string;
    channelName?: string;
    failedSourceId?: string;
    reason: 'fatal_error' | 'segment_error' | 'timeout' | 'buffering' | 'manual_next';
    excludeSourceIds?: string[];
  }) {
    const ch = this.resolveChannel(params.channelId, params.channelName);
    if (!ch) return null;

    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    if (params.failedSourceId && params.reason !== 'manual_next') {
      const failed = this.sourcesById.get(params.failedSourceId);
      if (failed) {
        if (params.reason === 'buffering') {
          failed.bufferingCount += 1;
          failed.segmentSuccessRate = Math.max(0, Number((failed.segmentSuccessRate - 0.12).toFixed(2)));
          failed.healthStatus = failed.bufferingCount >= 3 ? 'degraded' : failed.healthStatus;
          failed.lastError = 'Prolonged playback buffering detected';
        } else {
          failed.failureCount += 1;
          failed.consecutiveFailures += 1;
          failed.lastFailedAt = nowIso;
          failed.lastError = `Playback failover (${params.reason})`;
          failed.segmentSuccessRate = Math.max(0, Number((failed.segmentSuccessRate * 0.65).toFixed(2)));
          if (failed.consecutiveFailures >= this.monitorConfig.failureThreshold) {
            failed.healthStatus = 'offline';
            const backoff = Math.pow(2, Math.min(failed.consecutiveFailures - this.monitorConfig.failureThreshold, 4));
            failed.cooldownUntil = now + this.monitorConfig.recoveryIntervalMs * backoff;
          } else {
            failed.healthStatus = 'degraded';
            failed.cooldownUntil = now + Math.round(this.monitorConfig.recoveryIntervalMs * 0.5);
          }
        }
        failed.history = [
          { ts: nowIso, status: failed.healthStatus, latencyMs: failed.latencyMs, startupMs: failed.startupMs, note: failed.lastError || params.reason },
          ...failed.history,
        ].slice(0, 20);
        failed.healthScore = computeStreamHealthScore(failed, now);
      }
    }

    let ranked = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);

    // For manual Backup Server / next-server clicks, cycle cleanly through all servers with wrap-around
    if (params.reason === 'manual_next' && ranked.length > 0) {
      const siblingWorking = ranked.some(
        (s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))
      )
        ? []
        : await this.discoverSiblingWorkingSources(ch, new Set(ranked.map((s) => s.id)), false);
      if (siblingWorking.length) {
        ranked = [...siblingWorking, ...ranked];
      }
      const curIdx = params.failedSourceId ? ranked.findIndex((s) => s.id === params.failedSourceId) : -1;
      const nextIdx = curIdx >= 0 ? (curIdx + 1) % ranked.length : 0;
      const next = ranked[nextIdx];
      if (ch.sourceIds.includes(next.id)) ch.activeSourceId = next.id;
      this.schedulePersist();
      return {
        allUnavailable: false,
        source: this.buildSessionSourcePayload(next, ch),
        sourceNumber: nextIdx + 1,
        totalSources: ranked.length,
        sources: this.buildPlaybackServerList(ranked, ch),
        connectionQuality: nextIdx > 0 ? ('Backup Source Active' as ConnectionQualityLabel) : this.deriveConnectionQuality(next, 1),
        channel: this.toPublicChannel(ch),
      };
    }

    const excludeSet = new Set(params.excludeSourceIds || []);
    if (params.failedSourceId) excludeSet.add(params.failedSourceId);

    const untried = ranked.filter((s) => !excludeSet.has(s.id));

    // Live-probe up to 4 untried backup servers when auto-failing over so dead backups are skipped immediately
    if (untried.length > 0) {
      const topUntried = untried[0];
      const topOkMs = topUntried.lastSuccessAt ? Date.parse(topUntried.lastSuccessAt) : 0;
      const topFresh = topUntried.healthStatus === 'healthy' && topOkMs > 0 && now - topOkMs <= 120_000;
      if (!topFresh) {
        const fastCfg = {
          ...this.monitorConfig,
          timeoutMs: Math.min(this.monitorConfig.timeoutMs, 4000),
        };
        await Promise.allSettled(
          untried.slice(0, 4).map(async (src) => {
            const probe = await checkStreamHealthWithDedupe(src, fastCfg, false);
            applyProbeResultToSource(src, probe, fastCfg);
          })
        );
        this.recomputeActiveSourceForChannel(ch);
        ranked = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);
      }
    }

    let next =
      ranked.find(
        (s) =>
          !excludeSet.has(s.id) &&
          (s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt)))
      ) ||
      ranked.find((s) => !excludeSet.has(s.id) && (s.healthStatus !== 'offline' || s.cooldownUntil <= now)) ||
      ranked.find((s) => !excludeSet.has(s.id)) ||
      null;

    // If all own sources failed or are offline, try discovering a working sibling server (same brand + channel number)
    if (!next || next.healthStatus === 'offline') {
      const siblingWorking = await this.discoverSiblingWorkingSources(ch, excludeSet, false);
      if (siblingWorking.length) {
        ranked = [...siblingWorking, ...ranked];
        next = siblingWorking[0];
      }
    }

    if (!next) {
      this.recomputeActiveSourceForChannel(ch);
      this.schedulePersist();
      return {
        allUnavailable: true,
        source: null,
        sourceNumber: 0,
        totalSources: ranked.length,
        sources: this.buildPlaybackServerList(ranked, ch),
        connectionQuality: 'All Sources Unavailable' as ConnectionQualityLabel,
        channel: this.toPublicChannel(ch),
      };
    }

    if (ch.sourceIds.includes(next.id)) {
      ch.activeSourceId = next.id;
    }
    const sourceNumber = ranked.findIndex((s) => s.id === next.id) + 1;
    this.schedulePersist();

    return {
      allUnavailable: false,
      source: this.buildSessionSourcePayload(next, ch),
      sourceNumber,
      totalSources: ranked.length,
      sources: this.buildPlaybackServerList(ranked, ch),
      connectionQuality:
        sourceNumber > 1 || Boolean(params.failedSourceId)
          ? ('Backup Source Active' as ConnectionQualityLabel)
          : this.deriveConnectionQuality(next, 1),
      channel: this.toPublicChannel(ch),
    };
  }

  public reportTelemetry(params: {
    channelId: string;
    sourceId: string;
    event: 'playback_started' | 'buffering_event';
    startupMs?: number;
    resolution?: string;
    bandwidthBps?: number;
  }): void {
    const src = this.sourcesById.get(params.sourceId);
    if (!src || src.channelId !== params.channelId) return;
    const nowIso = new Date().toISOString();

    if (params.event === 'playback_started') {
      src.healthStatus = 'healthy';
      src.consecutiveFailures = 0;
      src.cooldownUntil = 0;
      src.lastSuccessAt = nowIso;
      src.lastCheckedAt = nowIso;
      src.lastError = null;
      if (typeof params.startupMs === 'number' && Number.isFinite(params.startupMs) && params.startupMs > 0) {
        src.startupMs = Math.round(params.startupMs);
      }
      if (params.resolution) src.resolution = params.resolution;
      if (typeof params.bandwidthBps === 'number' && params.bandwidthBps > 0) {
        src.bandwidthBps = Math.round(params.bandwidthBps);
      }
      src.segmentSuccessRate = Math.min(1, Number((src.segmentSuccessRate * 0.7 + 0.3).toFixed(2)));
    } else if (params.event === 'buffering_event') {
      src.bufferingCount += 1;
      src.segmentSuccessRate = Math.max(0, Number((src.segmentSuccessRate - 0.05).toFixed(2)));
    }

    src.healthScore = computeStreamHealthScore(src);
    const ch = this.channelsById.get(params.channelId);
    if (ch) this.recomputeActiveSourceForChannel(ch);
    this.schedulePersist();
  }

  private async warmChannelSources(channelId: string): Promise<void> {
    const ranked = this.getRankedSourcesForChannel(channelId).filter((s) => !s.disabled);
    const toCheck = ranked.filter((s) => !s.lastCheckedAt).slice(0, 3);
    if (!toCheck.length) return;
    await Promise.allSettled(
      toCheck.map(async (src) => {
        const res = await checkStreamHealthWithDedupe(src, this.monitorConfig, false);
        applyProbeResultToSource(src, res, this.monitorConfig);
      })
    );
    const ch = this.channelsById.get(channelId);
    if (ch) this.recomputeActiveSourceForChannel(ch);
    this.schedulePersist();
  }

  private startBackgroundWorker(): void {
    if (this.workerTimer) return;
    // Promptly verify primary sports & multi-server sources after startup, then configurable interval
    setTimeout(() => void this.runHealthSweep(80), 1500);
    this.workerTimer = setInterval(() => {
      void this.runHealthSweep(36);
    }, this.monitorConfig.intervalMs);
  }

  public async runHealthSweep(maxChannels = 24): Promise<{ checkedSources: number; healthy: number; offline: number }> {
    if (this.workerRunning) return { checkedSources: 0, healthy: 0, offline: 0 };
    this.workerRunning = true;
    let checkedSources = 0;
    let healthy = 0;
    let offline = 0;

    try {
      const now = Date.now();
      const priRegex =
        /(espn|fox\s*sport|star\s*sport|sony|eurosport|dazn|dd\s*sport|super\s*sport|fifa|cbs\s*sport|nbc\s*sport|tnt\s*sport|bt\s*sport|sky\s*sport|t[\s-]?sport|willow|a[\s-]?sport|gazi|gtv|ptv\s*sport|bein|somoy|jamuna|ekattor|maasranga)/i;
      const priorityChannels = this.channels
        .filter((c) => c.active && (c.sourceIds.length > 1 || c.category === 'Sports' || c.category === 'Sports 4K' || c.category === 'Bangladesh'))
        .sort((a, b) => {
          const aPri = priRegex.test(a.canonicalName) ? 10 : 0;
          const bPri = priRegex.test(b.canonicalName) ? 10 : 0;
          if (aPri !== bPri) return bPri - aPri;
          const aHasChecked = a.sourceIds.some((sid) => Boolean(this.sourcesById.get(sid)?.lastCheckedAt)) ? 1 : 0;
          const bHasChecked = b.sourceIds.some((sid) => Boolean(this.sourcesById.get(sid)?.lastCheckedAt)) ? 1 : 0;
          if (aHasChecked !== bHasChecked) return aHasChecked - bHasChecked;
          return b.sourceIds.length - a.sourceIds.length;
        });

      const pool = priorityChannels.length ? priorityChannels : this.channels.filter((c) => c.active);
      if (!pool.length) return { checkedSources: 0, healthy: 0, offline: 0 };

      const batch: StreamSourceRecord[] = [];
      let scanned = 0;
      while (batch.length < maxChannels && scanned < pool.length) {
        const ch = pool[this.workerCursor % pool.length];
        this.workerCursor = (this.workerCursor + 1) % pool.length;
        scanned++;

        let perChannelPicked = 0;
        for (const sid of ch.sourceIds) {
          const src = this.sourcesById.get(sid);
          if (!src || src.disabled || src.removedFromSource) continue;
          const stale = !src.lastCheckedAt || now - Date.parse(src.lastCheckedAt) > this.monitorConfig.cacheTtlMs;
          const recoverable = src.healthStatus === 'offline' && src.cooldownUntil <= now;
          if (stale || recoverable) {
            batch.push(src);
            perChannelPicked++;
            if (batch.length >= maxChannels || perChannelPicked >= 2) break;
          }
        }
      }

      // Bounded concurrency pool
      const concurrency = Math.max(1, Math.min(this.monitorConfig.maxConcurrentChecks, 6));
      let idx = 0;
      const runWorker = async () => {
        while (idx < batch.length) {
          const src = batch[idx++];
          const probe = await checkStreamHealthWithDedupe(src, this.monitorConfig, false);
          applyProbeResultToSource(src, probe, this.monitorConfig);
          checkedSources++;
          if (src.healthStatus === 'healthy') healthy++;
          if (src.healthStatus === 'offline') offline++;
          const ch = this.channelsById.get(src.channelId);
          if (ch) this.recomputeActiveSourceForChannel(ch);
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
      this.schedulePersist();
    } finally {
      this.workerRunning = false;
    }

    return { checkedSources, healthy, offline };
  }

  // ===== Admin Inspection & Control Methods =====

  public getRepositories(): RepositorySourceRecord[] {
    return this.repositories.map((r) => ({ ...r }));
  }

  public getAdminOverview() {
    const activeChannels = this.channels.filter((c) => c.active);
    const activeSources = Array.from(this.sourcesById.values()).filter((s) => !s.removedFromSource);
    const multiSourceCount = activeChannels.filter((c) => c.sourceIds.length > 1).length;
    const mergedRawCount = activeChannels.reduce((sum, c) => sum + c.sourceIds.length, 0);

    let workableChannelsCount = 0;
    let verifiedWorkingChannelsCount = 0;
    let offlineOnlyChannelsCount = 0;
    for (const ch of activeChannels) {
      const enabled = ch.sourceIds
        .map((sid) => this.sourcesById.get(sid))
        .filter((s): s is StreamSourceRecord => Boolean(s && !s.removedFromSource && !s.disabled));
      if (enabled.length === 0) {
        offlineOnlyChannelsCount++;
        continue;
      }
      const hasVerifiedWorking = enabled.some(
        (s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))
      );
      const hasPlayableOrUnchecked = enabled.some((s) => s.healthStatus !== 'offline');
      if (hasVerifiedWorking) verifiedWorkingChannelsCount++;
      if (hasPlayableOrUnchecked) workableChannelsCount++;
      else offlineOnlyChannelsCount++;
    }

    return {
      totalUnifiedChannels: activeChannels.length,
      workableChannelsCount,
      verifiedWorkingChannelsCount,
      offlineOnlyChannelsCount,
      adultBlockedCount: this.adultBlockedCount,
      deletedChannelsCount: this.deletedChannelIds.size,
      totalRawSources: activeSources.length,
      deduplicatedSavedCount: Math.max(0, mergedRawCount - activeChannels.length),
      multiSourceChannelsCount: multiSourceCount,
      healthBreakdown: {
        healthy: activeSources.filter((s) => s.healthStatus === 'healthy').length,
        degraded: activeSources.filter((s) => s.healthStatus === 'degraded').length,
        offline: activeSources.filter((s) => s.healthStatus === 'offline').length,
        unchecked: activeSources.filter((s) => s.healthStatus === 'unchecked').length,
        disabled: activeSources.filter((s) => s.disabled).length,
      },
      repositories: this.getRepositories(),
      referenceSources: this.getReferenceSources(),
      monitorConfig: { ...this.monitorConfig },
    };
  }

  public queryAdminChannels(params: {
    q?: string;
    category?: string;
    country?: string;
    letter?: string;
    sort?: 'health' | 'az' | 'za';
    multiSourceOnly?: boolean;
    workableOnly?: boolean;
    offset?: number;
    limit?: number;
  }) {
    const q = (params.q || '').trim().toLowerCase();
    const cat = (params.category || '').trim().toLowerCase();
    const country = (params.country || '').trim().toUpperCase();
    const letter = (params.letter || '').trim().toUpperCase();
    const sortMode: 'health' | 'az' | 'za' =
      params.sort === 'az' || params.sort === 'za' ? params.sort : 'health';

    let list = this.channels.filter((c) => c.active);
    if (params.multiSourceOnly) {
      list = list.filter((c) => c.sourceIds.length > 1);
    }
    if (country && country !== 'ALL') {
      if (country === 'GB' || country === 'UK') {
        list = list.filter((c) => c.country.toUpperCase() === 'GB' || c.country.toUpperCase() === 'UK');
      } else {
        list = list.filter((c) => c.country.toUpperCase() === country);
      }
    }
    if (params.workableOnly) {
      list = list.filter((c) =>
        c.sourceIds.some((sid) => {
          const s = this.sourcesById.get(sid);
          return s && !s.removedFromSource && !s.disabled && s.healthStatus !== 'offline';
        })
      );
    }

    const categoryCounts: Record<string, number> = {};
    for (const c of list) {
      categoryCounts[c.category] = (categoryCounts[c.category] || 0) + 1;
    }

    if (cat && cat !== 'all') {
      if (cat === 'sports-all') {
        list = list.filter((c) => c.category === 'Sports' || c.category === 'Sports 4K');
      } else {
        list = list.filter((c) => c.category.toLowerCase() === cat || c.group.toLowerCase() === cat);
      }
    }

    if (q) {
      list = list.filter(
        (c) =>
          c.canonicalName.toLowerCase().includes(q) ||
          c.alternativeNames.some((n) => n.toLowerCase().includes(q)) ||
          c.country.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.group.toLowerCase().includes(q)
      );
    }

    const letterCounts: Record<string, number> = {};
    for (const c of list) {
      const bucket = this.getAlphaBucket(c.canonicalName);
      letterCounts[bucket] = (letterCounts[bucket] || 0) + 1;
    }

    if (letter && letter !== 'ALL') {
      list = list.filter((c) => this.getAlphaBucket(c.canonicalName) === letter);
    }

    list.sort((a, b) => {
      if (sortMode === 'az') {
        return a.canonicalName.localeCompare(b.canonicalName, undefined, { sensitivity: 'base', numeric: true });
      }
      if (sortMode === 'za') {
        return b.canonicalName.localeCompare(a.canonicalName, undefined, { sensitivity: 'base', numeric: true });
      }
      const aOrd = typeof a.manualOrder === 'number' ? a.manualOrder : Number.POSITIVE_INFINITY;
      const bOrd = typeof b.manualOrder === 'number' ? b.manualOrder : Number.POSITIVE_INFINITY;
      if (aOrd !== bOrd) return aOrd - bOrd;

      const aSrc = a.activeSourceId ? this.sourcesById.get(a.activeSourceId) : null;
      const bSrc = b.activeSourceId ? this.sourcesById.get(b.activeSourceId) : null;
      const aHealthy = aSrc?.healthStatus === 'healthy' ? 1 : 0;
      const bHealthy = bSrc?.healthStatus === 'healthy' ? 1 : 0;
      if (aHealthy !== bHealthy) return bHealthy - aHealthy;
      return b.sourceIds.length - a.sourceIds.length;
    });

    const total = list.length;
    const offset = Math.max(params.offset || 0, 0);
    const limit = Math.min(Math.max(params.limit || 80, 1), 500);

    return {
      channels: list.slice(offset, offset + limit).map((ch) => ({
        ...ch,
        sources: this.getRankedSourcesForChannel(ch.id),
      })),
      total,
      letterCounts,
      categoryCounts,
    };
  }

  public getAdminChannels(params: {
    q?: string;
    category?: string;
    country?: string;
    letter?: string;
    sort?: 'health' | 'az' | 'za';
    multiSourceOnly?: boolean;
    workableOnly?: boolean;
    offset?: number;
    limit?: number;
  }) {
    return this.queryAdminChannels(params).channels;
  }

  public async getWorldCountriesCatalog() {
    const liveCountries = await ensureIptvOrgCountriesLoaded().catch(() => getIptvOrgMetadata().countries);
    const countryMap = new Map<
      string,
      {
        code: string;
        name: string;
        flag: string;
        totalChannels: number;
        categories: Record<string, number>;
      }
    >();

    for (const seed of WORLD_COUNTRIES_FALLBACK) {
      countryMap.set(seed.code, {
        code: seed.code,
        name: seed.name,
        flag: seed.flag,
        totalChannels: 0,
        categories: {},
      });
    }

    for (const c of liveCountries) {
      const code = c.code.toUpperCase() === 'UK' ? 'GB' : c.code.toUpperCase();
      if (!/^[A-Z]{2}$/.test(code) || isBlockedCountry(c.name, code)) continue;
      if (!countryMap.has(code)) {
        countryMap.set(code, {
          code,
          name: c.name,
          flag: c.flag || isoCodeToFlag(code),
          totalChannels: 0,
          categories: {},
        });
      }
    }

    for (const ch of this.channels) {
      if (!ch.active) continue;
      if (isBlockedTvChannel({ name: ch.canonicalName, country_code: ch.country, group: ch.group })) continue;
      const rawCode = (ch.country || '').trim().toUpperCase();
      if (!rawCode) continue;
      const code = rawCode === 'UK' ? 'GB' : rawCode.slice(0, 2);
      if (!/^[A-Z]{2}$/.test(code) || isBlockedCountry(null, code)) continue;
      let entry = countryMap.get(code);
      if (!entry) {
        entry = {
          code,
          name: WORLD_COUNTRY_NAME_BY_CODE.get(code)?.name || code,
          flag: isoCodeToFlag(code),
          totalChannels: 0,
          categories: {},
        };
        countryMap.set(code, entry);
      }
      entry.totalChannels += 1;
      entry.categories[ch.category] = (entry.categories[ch.category] || 0) + 1;
    }

    const countries = Array.from(countryMap.values())
      .filter((c) => !isBlockedCountry(c.name, c.code))
      .sort((a, b) => a.name.localeCompare(b.name));
    const totalActiveChannels = this.channels.filter((c) => c.active).length;
    const populatedCountriesCount = countries.filter((c) => c.totalChannels > 0).length;

    return {
      countries,
      totalCountries: countries.length,
      populatedCountriesCount,
      totalActiveChannels,
      categories: VALID_CHANNEL_CATEGORIES,
    };
  }

  public async importCountryChannels(countryCodeRaw: string) {
    const normalizedInput = String(countryCodeRaw || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(normalizedInput)) {
      throw new Error('Country code must be a valid 2-letter ISO code (e.g., BD, US, GB, IN, SA)');
    }
    const isoCode = normalizedInput === 'UK' ? 'GB' : normalizedInput;
    const iptvOrgCode = isoCode === 'GB' ? 'uk' : isoCode.toLowerCase();
    const playlistUrl = `https://iptv-org.github.io/iptv/countries/${iptvOrgCode}.m3u`;
    const countryMeta = WORLD_COUNTRY_NAME_BY_CODE.get(isoCode);
    const countryName = countryMeta?.name || isoCode;
    const repoId = `iptv-org-country-${iptvOrgCode}`;

    const res = await fetch(playlistUrl, {
      headers: { 'User-Agent': 'GoalLive-Aggregator/2.0', Accept: '*/*' },
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) {
      throw new Error(`No public IPTV-Org country playlist available for ${countryName} (${isoCode}) [HTTP ${res.status}]`);
    }

    const rawM3u = await res.text();
    const parsedEntries = parseM3uEntries(rawM3u, {
      repositoryId: repoId,
      repositoryName: `IPTV-Org ${countryName}`,
      repositoryUrl: playlistUrl,
      playlistRef: `countries/${iptvOrgCode}.m3u`,
      defaultCountry: isoCode,
    }).map((entry) => ({
      ...entry,
      country: isoCode,
    }));

    const beforeCount = this.channels.filter((c) => c.active && c.country.toUpperCase() === isoCode).length;
    if (parsedEntries.length > 0) {
      this.ingestEntries(parsedEntries);
      this.schedulePersist();
    }

    const countryChannels = this.channels.filter((c) => c.active && c.country.toUpperCase() === isoCode);
    const categoryCounts: Record<string, number> = {};
    for (const ch of countryChannels) {
      categoryCounts[ch.category] = (categoryCounts[ch.category] || 0) + 1;
    }

    return {
      code: isoCode,
      name: countryName,
      flag: countryMeta?.flag || isoCodeToFlag(isoCode),
      playlistUrl,
      totalParsed: parsedEntries.length,
      addedChannels: Math.max(0, countryChannels.length - beforeCount),
      totalCountryChannels: countryChannels.length,
      categoryCounts,
    };
  }

  public async importCountriesBatch(countryCodes: string[]) {
    const uniqueCodes = Array.from(
      new Set(
        countryCodes
          .map((c) => String(c || '').trim().toUpperCase())
          .filter((c) => /^[A-Z]{2}$/.test(c))
      )
    ).slice(0, 25);

    if (uniqueCodes.length === 0) {
      throw new Error('Provide at least one valid 2-letter country code');
    }

    const results: Array<{
      code: string;
      name: string;
      ok: boolean;
      addedChannels: number;
      totalCountryChannels: number;
      error?: string;
    }> = [];

    let idx = 0;
    const workerCount = Math.min(4, uniqueCodes.length);
    const runWorker = async () => {
      while (idx < uniqueCodes.length) {
        const code = uniqueCodes[idx++];
        try {
          const imported = await this.importCountryChannels(code);
          results.push({
            code: imported.code,
            name: imported.name,
            ok: true,
            addedChannels: imported.addedChannels,
            totalCountryChannels: imported.totalCountryChannels,
          });
        } catch (err) {
          results.push({
            code,
            name: WORLD_COUNTRY_NAME_BY_CODE.get(code)?.name || code,
            ok: false,
            addedChannels: 0,
            totalCountryChannels: 0,
            error: err instanceof Error ? err.message : 'Import failed',
          });
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    return {
      requested: uniqueCodes.length,
      succeeded: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
      totalAddedChannels: results.reduce((sum, r) => sum + r.addedChannels, 0),
      results,
    };
  }

  public getDuplicateGroupsAndCandidates(): {
    mergedGroups: Array<{ channelId: string; canonicalName: string; category: string; country: string; alternativeNames: string[]; sourceCount: number }>;
    candidates: DuplicateCandidate[];
  } {
    const mergedGroups = this.channels
      .filter((c) => c.active && c.sourceIds.length > 1)
      .sort((a, b) => b.sourceIds.length - a.sourceIds.length)
      .slice(0, 60)
      .map((c) => ({
        channelId: c.id,
        canonicalName: c.canonicalName,
        category: c.category,
        country: c.country,
        alternativeNames: c.alternativeNames,
        sourceCount: c.sourceIds.filter((sid) => !this.sourcesById.get(sid)?.removedFromSource).length,
      }));

    const activeWithSig = this.channels
      .filter((c) => c.active && this.signaturesByChannelId.has(c.id))
      .slice(0, 1500)
      .map((c) => ({
        id: c.id,
        canonicalName: c.canonicalName,
        signature: this.signaturesByChannelId.get(c.id)!,
      }));

    const candidates = findCandidateDuplicates(activeWithSig, 30);
    return { mergedGroups, candidates };
  }

  public mergeChannels(sourceChannelId: string, targetChannelId: string) {
    if (sourceChannelId === targetChannelId) throw new Error('Cannot merge a channel into itself');
    const sourceCh = this.channelsById.get(sourceChannelId);
    const targetCh = this.channelsById.get(targetChannelId);
    if (!sourceCh || !targetCh) throw new Error('One or both channels were not found');

    for (const sid of sourceCh.sourceIds) {
      const src = this.sourcesById.get(sid);
      if (!src) continue;
      src.channelId = targetCh.id;
      this.manualMerges[sid] = targetCh.id;
      this.manualUnmergedSourceIds.delete(sid);
      if (!targetCh.sourceIds.includes(sid)) {
        targetCh.sourceIds.push(sid);
      }
    }
    for (const alt of sourceCh.alternativeNames) {
      if (!targetCh.alternativeNames.includes(alt)) targetCh.alternativeNames.push(alt);
    }
    if (!targetCh.logo && sourceCh.logo) targetCh.logo = sourceCh.logo;
    targetCh.manualMergeLocked = true;

    sourceCh.sourceIds = [];
    sourceCh.active = false;
    this.recomputeActiveSourceForChannel(targetCh);
    this.schedulePersist();
    return {
      ...targetCh,
      sources: this.getRankedSourcesForChannel(targetCh.id),
    };
  }

  public unmergeSource(channelId: string, sourceId: string) {
    const ch = this.channelsById.get(channelId);
    const src = this.sourcesById.get(sourceId);
    if (!ch || !src || src.channelId !== channelId) {
      throw new Error('Source does not belong to specified channel');
    }
    if (ch.sourceIds.length <= 1) {
      throw new Error('Channel only has one stream source');
    }

    ch.sourceIds = ch.sourceIds.filter((id) => id !== sourceId);
    delete this.manualMerges[sourceId];
    this.manualUnmergedSourceIds.add(sourceId);

    const newChannelId = slugId(`unmerged::${sourceId}`);
    const newCh: UnifiedChannelRecord = {
      id: newChannelId,
      canonicalName: src.originalName || ch.canonicalName,
      alternativeNames: [src.originalName || ch.canonicalName],
      logo: ch.logo,
      country: ch.country,
      language: ch.language,
      category: ch.category,
      group: ch.group,
      epgId: ch.epgId,
      active: true,
      preferredSourceId: null,
      activeSourceId: src.id,
      sourceIds: [src.id],
      lastHealthCheckAt: src.lastCheckedAt,
      leagues: [...ch.leagues],
      isUhd: ch.isUhd,
      manualMergeLocked: true,
    };

    src.channelId = newChannelId;
    this.channels.unshift(newCh);
    this.channelsById.set(newChannelId, newCh);
    this.recomputeActiveSourceForChannel(ch);
    this.recomputeActiveSourceForChannel(newCh);
    this.schedulePersist();

    return { originalChannel: ch, unmergedChannel: newCh };
  }

  public setPreferredSource(channelId: string, sourceId: string | null) {
    const ch = this.channelsById.get(channelId);
    if (!ch) throw new Error('Channel not found');
    if (sourceId !== null) {
      const src = this.sourcesById.get(sourceId);
      if (!src || src.channelId !== channelId) throw new Error('Source not found on channel');
      ch.preferredSourceId = sourceId;
      this.preferredSourcesByChannel[channelId] = sourceId;
    } else {
      ch.preferredSourceId = null;
      delete this.preferredSourcesByChannel[channelId];
    }
    this.recomputeActiveSourceForChannel(ch);
    this.schedulePersist();
    return {
      ...ch,
      sources: this.getRankedSourcesForChannel(ch.id),
    };
  }

  public async testStreamSource(sourceId: string) {
    const src = this.sourcesById.get(sourceId);
    if (!src) throw new Error('Stream source not found');
    const probe = await checkStreamHealthWithDedupe(src, this.monitorConfig, true);
    applyProbeResultToSource(src, probe, this.monitorConfig);
    const ch = this.channelsById.get(src.channelId);
    if (ch) this.recomputeActiveSourceForChannel(ch);
    this.schedulePersist();
    return { source: src, channel: ch ? this.toPublicChannel(ch) : null };
  }

  public updateStreamSource(sourceId: string, patch: { priority?: number; disabled?: boolean }) {
    const src = this.sourcesById.get(sourceId);
    if (!src) throw new Error('Stream source not found');
    if (typeof patch.priority === 'number' && Number.isFinite(patch.priority)) {
      src.priority = Math.max(1, Math.min(100, Math.round(patch.priority)));
    }
    if (typeof patch.disabled === 'boolean') {
      src.disabled = patch.disabled;
    }
    this.sourceOverrides[sourceId] = {
      priority: src.priority,
      disabled: src.disabled,
    };
    src.healthScore = computeStreamHealthScore(src);
    const ch = this.channelsById.get(src.channelId);
    if (ch) this.recomputeActiveSourceForChannel(ch);
    this.schedulePersist();
    return src;
  }

  public updateMonitorConfig(patch: Partial<HealthMonitorConfig>): HealthMonitorConfig {
    const next: HealthMonitorConfig = {
      intervalMs: clampNum(patch.intervalMs, this.monitorConfig.intervalMs, 15_000, 900_000),
      timeoutMs: clampNum(patch.timeoutMs, this.monitorConfig.timeoutMs, 2000, 20_000),
      retryLimit: clampNum(patch.retryLimit, this.monitorConfig.retryLimit, 1, 5),
      failureThreshold: clampNum(patch.failureThreshold, this.monitorConfig.failureThreshold, 1, 6),
      recoveryIntervalMs: clampNum(patch.recoveryIntervalMs, this.monitorConfig.recoveryIntervalMs, 15_000, 600_000),
      maxConcurrentChecks: clampNum(patch.maxConcurrentChecks, this.monitorConfig.maxConcurrentChecks, 1, 8),
      cacheTtlMs: clampNum(patch.cacheTtlMs, this.monitorConfig.cacheTtlMs, 15_000, 600_000),
    };
    const intervalChanged = next.intervalMs !== this.monitorConfig.intervalMs;
    this.monitorConfig = next;
    if (intervalChanged && this.workerTimer) {
      clearInterval(this.workerTimer);
      this.workerTimer = setInterval(() => void this.runHealthSweep(16), this.monitorConfig.intervalMs);
    }
    this.schedulePersist();
    return { ...this.monitorConfig };
  }

  /** Pre-warm top sports, BD & popular channels into instant-playback RAM cache so user clicks play immediately */
  public async prewarmTopChannels(limit = 6): Promise<{ checked: number; warmed: number; healthyFound: number }> {
    const now = Date.now();
    const priRegex =
      /(espn|fox\s*sport|star\s*sport|sony|eurosport|dazn|tnt\s*sport|bt\s*sport|sky\s*sport|t[\s-]?sport|willow|a[\s-]?sport|gazi|gtv|ptv\s*sport|bein|super\s*sport|fifa)/i;
    const pool = this.channels
      .filter((c) => c.active && (c.category === 'Sports 4K' || c.category === 'Sports' || c.category === 'Bangladesh' || c.sourceIds.length > 1))
      .sort((a, b) => {
        const aHit = priRegex.test(a.canonicalName) ? 1 : 0;
        const bHit = priRegex.test(b.canonicalName) ? 1 : 0;
        if (aHit !== bHit) return bHit - aHit;
        const aWarm = this.prewarmedSessionCache.get(a.id)?.expiresAt || 0;
        const bWarm = this.prewarmedSessionCache.get(b.id)?.expiresAt || 0;
        if (aWarm !== bWarm) return aWarm - bWarm;
        return b.sourceIds.length - a.sourceIds.length;
      });

    if (!pool.length) return { checked: 0, warmed: 0, healthyFound: 0 };

    const chosen: UnifiedChannelRecord[] = [];
    let scanned = 0;
    while (chosen.length < limit && scanned < pool.length) {
      const ch = pool[this.prewarmCursor % pool.length];
      this.prewarmCursor = (this.prewarmCursor + 1) % pool.length;
      scanned++;
      const existing = this.prewarmedSessionCache.get(ch.id);
      if (existing && existing.expiresAt > now + 20_000) continue;
      chosen.push(ch);
    }

    let checked = 0;
    let warmed = 0;
    let healthyFound = 0;

    const fastCfg = {
      ...this.monitorConfig,
      timeoutMs: Math.min(this.monitorConfig.timeoutMs, 3500),
    };

    const runOne = async (ch: UnifiedChannelRecord) => {
      const ranked = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);
      if (!ranked.length) return;
      const probesNeeded = ranked
        .filter((s) => {
          const okMs = s.lastSuccessAt ? Date.parse(s.lastSuccessAt) : 0;
          const fresh = s.healthStatus === 'healthy' && okMs > 0 && now - okMs <= 120_000;
          return !fresh && (s.healthStatus !== 'offline' || s.cooldownUntil <= now);
        })
        .slice(0, 3);

      for (const src of probesNeeded) {
        checked++;
        const res = await checkStreamHealthWithDedupe(src, fastCfg, false);
        applyProbeResultToSource(src, res, fastCfg);
        if (src.healthStatus === 'healthy') break;
      }

      const nextRanked = this.recomputeActiveSourceForChannel(ch) ? this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled) : ranked;
      const best =
        nextRanked.find((s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))) ||
        nextRanked.find((s) => s.healthStatus !== 'offline') ||
        nextRanked[0];
      if (!best) return;

      const sourceIdx = nextRanked.findIndex((s) => s.id === best.id) + 1;
      const healthyCount = nextRanked.filter(
        (s) => s.healthStatus === 'healthy' || (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt))
      ).length;
      if (healthyCount > 0) healthyFound++;

      this.prewarmedSessionCache.set(ch.id, {
        expiresAt: Date.now() + 90_000,
        payload: {
          channel: this.toPublicChannel(ch),
          allUnavailable: false,
          source: this.buildSessionSourcePayload(best, ch),
          sourceNumber: sourceIdx,
          totalSources: nextRanked.length,
          sources: this.buildPlaybackServerList(nextRanked, ch),
          connectionQuality: this.deriveConnectionQuality(best, healthyCount),
        },
      });
      warmed++;
    };

    let idx = 0;
    const workers = Array.from({ length: Math.min(3, chosen.length) }, async () => {
      while (idx < chosen.length) {
        const ch = chosen[idx++];
        if (ch) {
          try {
            await runOne(ch);
          } catch {
            // ignore
          }
        }
      }
    });
    await Promise.all(workers);
    return { checked, warmed, healthyFound };
  }

  /** Sync 1 stale remote/GitHub IPTV playlist repository quietly in background */
  public async syncStaleRemoteRepoRoundRobin(staleAfterMs = 8 * 60_000): Promise<{ repoId: string; repoName: string; channels: number } | null> {
    const remotes = this.repositories.filter((r) => r.type !== 'builtin' && r.enabled && r.status !== 'syncing');
    if (!remotes.length) return null;
    const now = Date.now();
    for (let i = 0; i < remotes.length; i++) {
      const repo = remotes[(this.repoSyncCursor + i) % remotes.length];
      const last = repo.lastSynced ? Date.parse(repo.lastSynced) : 0;
      if (!last || now - last > staleAfterMs) {
        this.repoSyncCursor = (this.repoSyncCursor + i + 1) % remotes.length;
        const updated = await this.syncRepository(repo.id);
        return {
          repoId: repo.id,
          repoName: repo.name,
          channels: updated?.channelCount || 0,
        };
      }
    }
    return null;
  }

  /** Ultra-fast O(N) sweep run by 1s Cache Cleaner Agent to evict expired prewarmed sessions & release expired source cooldowns */
  public pruneExpiredPlaybackCaches(): { evictedSessions: number; releasedCooldowns: number } {
    const now = Date.now();
    let evictedSessions = 0;
    for (const [k, v] of this.prewarmedSessionCache.entries()) {
      if (v.expiresAt <= now) {
        this.prewarmedSessionCache.delete(k);
        evictedSessions++;
      }
    }
    let releasedCooldowns = 0;
    for (const src of this.sourcesById.values()) {
      if (src.cooldownUntil > 0 && src.cooldownUntil <= now) {
        src.cooldownUntil = 0;
        if (src.healthStatus === 'offline') {
          src.healthStatus = 'unchecked';
        }
        releasedCooldowns++;
      }
    }
    return { evictedSessions, releasedCooldowns };
  }

  public flushTransientPlaybackCaches(): { clearedSessions: number; clearedCooldowns: number } {
    const clearedSessions = this.prewarmedSessionCache.size;
    this.prewarmedSessionCache.clear();
    let clearedCooldowns = 0;
    for (const src of this.sourcesById.values()) {
      if (src.cooldownUntil > 0) {
        src.cooldownUntil = 0;
        clearedCooldowns++;
      }
    }
    return { clearedSessions, clearedCooldowns };
  }

  public getInstantPlaybackStats(): {
    prewarmedChannelsCount: number;
    totalUnifiedChannels: number;
    healthySources: number;
    offlineSources: number;
    repositoriesReady: number;
    repositoriesTotal: number;
  } {
    const now = Date.now();
    let prewarmedChannelsCount = 0;
    for (const v of this.prewarmedSessionCache.values()) {
      if (v.expiresAt > now) prewarmedChannelsCount++;
    }
    const activeSources = Array.from(this.sourcesById.values()).filter((s) => !s.removedFromSource);
    const remotes = this.repositories.filter((r) => r.enabled);
    return {
      prewarmedChannelsCount,
      totalUnifiedChannels: this.channels.filter((c) => c.active).length,
      healthySources: activeSources.filter((s) => s.healthStatus === 'healthy').length,
      offlineSources: activeSources.filter((s) => s.healthStatus === 'offline').length,
      repositoriesReady: remotes.filter((r) => r.status === 'ready').length,
      repositoriesTotal: remotes.length,
    };
  }
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export const channelAggregator = new MultiSourceChannelEngine();
