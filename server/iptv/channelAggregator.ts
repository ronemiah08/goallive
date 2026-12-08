import fs from 'node:fs';
import path from 'node:path';
import { CUSTOM_PLAYZTV_ISCREEN_M3U } from '../data/customPlayzTvM3u.ts';
import { CUSTOM_UK_SPORTS_M3U } from '../data/customSportsM3u.ts';
import { assertSafePublicHttpUrl } from '../security.ts';
import {
  buildIdentitySignature,
  chooseBetterCanonicalName,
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
import { cleanTrackedSourceUrl, parseM3uEntries, scanAndImportRepository, type XmlTvChannelMeta } from './sourceParsers.ts';
import type {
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

const STATE_PATH = path.resolve(process.cwd(), 'server/data/iptv-engine-state.json');
const JIOTV_PLAYLIST_URL = 'https://m3u8playlistterminal-jiotv.lovable.app/api/playlist';

const DEFAULT_REMOTE_REPOS: Array<
  Omit<
    RepositorySourceRecord,
    'status' | 'lastSynced' | 'channelCount' | 'sourceCount' | 'addedUrlsCount' | 'removedUrlsCount' | 'discoveredFiles' | 'epgUrls'
  >
> = [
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

interface PersistedEngineState {
  customRepositories: RepositorySourceRecord[];
  repositoryOverrides: Record<string, RepositoryOverride>;
  removedRepositoryIds: string[];
  referenceSourcesInitialized?: boolean;
  referenceSources: ReferenceSourceRecord[];
  customChannels: RawDiscoveredEntry[];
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
  private manualMerges: Record<string, string> = {};
  private manualUnmergedSourceIds = new Set<string>();
  private preferredSourcesByChannel: Record<string, string> = {};
  private sourceOverrides: Record<string, { priority?: number; disabled?: boolean }> = {};
  private monitorConfig: HealthMonitorConfig = { ...DEFAULT_HEALTH_CONFIG };

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private workerTimer: ReturnType<typeof setInterval> | null = null;
  private workerRunning = false;
  private workerCursor = 0;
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
      fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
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
        manualMerges: this.manualMerges,
        manualUnmergedSourceIds: Array.from(this.manualUnmergedSourceIds),
        preferredSourcesByChannel: this.preferredSourcesByChannel,
        sourceOverrides: this.sourceOverrides,
        sourceHealthSnapshot,
        monitorConfig: this.monitorConfig,
      };
      const tmp = `${STATE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, STATE_PATH);
    } catch {
      // Non-fatal persistence error
    }
  }

  private bootstrap(): void {
    if (this.initialized) return;
    this.initialized = true;

    const saved = this.loadPersistedState();
    this.customChannels = Array.isArray(saved.customChannels) ? saved.customChannels : [];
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

    // Async initial sync of remote repositories & start background health monitor worker
    void this.syncAllRemoteRepositories().then(() => {
      void this.runHealthSweep(90);
    });
    this.startBackgroundWorker();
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
        if (parent) {
          parent.active = true;
          if (entry.originalName && !parent.alternativeNames.includes(entry.originalName)) {
            parent.alternativeNames.push(entry.originalName);
          }
          if (!parent.logo && entry.logo) parent.logo = entry.logo;
          if (!parent.country && sig.country) parent.country = sig.country;
          if (!parent.language && sig.language) parent.language = sig.language;
          if (!parent.epgId && entry.epgId) parent.epgId = entry.epgId;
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

      if (!channel) {
        const channelKey = this.manualUnmergedSourceIds.has(sourceId)
          ? `unmerged::${sourceId}`
          : `${sig.baseKey || slugId(entry.originalName)}::${sig.editionKey}::${sig.country || 'global'}`;
        let channelId = slugId(channelKey);
        if (this.channelsById.has(channelId)) {
          channelId = slugId(`${channelKey}::${sourceId}`);
        }
        const category = inferEntryCategory(entry);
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
        };
        this.channels.push(channel);
        this.channelsById.set(channel.id, channel);
        if (!this.manualUnmergedSourceIds.has(sourceId)) {
          this.indexChannelSignature(channel.id, sig);
        }
      } else {
        channel.active = true;
        if (!channel.manualMergeLocked) {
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
        priority: override.priority ?? 50,
        disabled: override.disabled ?? false,
        removedFromSource: false,
        healthStatus: snap?.healthStatus || 'unchecked',
        healthScore: 0,
        latencyMs: snap?.latencyMs ?? null,
        startupMs: snap?.startupMs ?? null,
        segmentSuccessRate: snap?.segmentSuccessRate ?? 0.85,
        bufferingCount: snap?.bufferingCount ?? 0,
        resolution: snap?.resolution ?? entry.resolutionHint ?? null,
        bandwidthBps: snap?.bandwidthBps ?? null,
        lastCheckedAt: snap?.lastCheckedAt ?? null,
        lastSuccessAt: snap?.lastSuccessAt ?? null,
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
      if (s.healthStatus === 'healthy') return 4;
      if (s.healthStatus === 'degraded' && Boolean(s.lastSuccessAt)) return 3;
      if (s.healthStatus === 'unchecked') return 2;
      if (s.healthStatus === 'degraded') return 1;
      return 0;
    };

    list.sort((a, b) => {
      // Honor explicit admin manual preferred source override if healthy/degraded/unchecked & enabled
      const aPref = ch.preferredSourceId === a.id && !a.disabled && a.healthStatus !== 'offline';
      const bPref = ch.preferredSourceId === b.id && !b.disabled && b.healthStatus !== 'offline';
      if (aPref !== bPref) return aPref ? -1 : 1;

      if (a.disabled !== b.disabled) return a.disabled ? 1 : -1;
      const tierDiff = healthTier(b) - healthTier(a);
      if (tierDiff !== 0) return tierDiff;
      if (b.healthScore !== a.healthScore) return b.healthScore - a.healthScore;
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

    for (const rawTarget of targetUrls) {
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
      } catch {
        // Try fallback mirror URL if present
      }
    }

    repo.lastSynced = new Date().toISOString();
    repo.discoveredFiles = Array.from(discoveredFiles);
    repo.epgUrls = Array.from(epgUrls);

    if (!anySuccess) {
      repo.status = 'upstream_unavailable';
      repo.note = `${repo.name} temporarily unreachable — existing cached sources remain active`;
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
    for (let i = 0; i < remotes.length; i += 4) {
      await Promise.allSettled(remotes.slice(i, i + 4).map((r) => this.syncRepository(r.id)));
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

  public async addSingleChannel(input: {
    name: string;
    stream_url: string;
    logo?: string;
    country?: string;
    group?: string;
  }): Promise<PublicTvChannel> {
    const safeUrl = await assertSafePublicHttpUrl(input.stream_url);
    const name = input.name.trim().slice(0, 120);
    if (!name) throw new Error('Channel name is required');
    const urlStr = safeUrl.toString();

    const entry: RawDiscoveredEntry = {
      originalName: name,
      streamUrl: urlStr,
      logo: input.logo?.trim() || '',
      country: input.country?.trim().toUpperCase().slice(0, 2) || '',
      language: '',
      group: input.group?.trim() || 'Sports',
      epgId: '',
      repositoryId: 'custom-manual',
      repositoryName: 'Manual Admin Channel',
      repositoryUrl: 'manual://admin',
      playlistRef: 'manual',
    };

    this.customChannels.unshift(entry);
    this.ingestEntries([entry]);
    this.schedulePersist();

    const src = this.sourcesByUrl.get(urlStr)!;
    const ch = this.channelsById.get(src.channelId)!;
    return this.toPublicChannel(ch);
  }

  public removeChannel(channelId: string): boolean {
    const ch = this.channelsById.get(channelId);
    if (!ch) return false;
    ch.active = false;
    for (const sid of ch.sourceIds) {
      const src = this.sourcesById.get(sid);
      if (src) src.removedFromSource = true;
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

  public queryChannels(params: {
    q?: string;
    category?: string;
    country?: string;
    pack?: string;
    hlsOnly?: boolean;
    limit?: number;
    offset?: number;
  }) {
    const q = (params.q || '').trim().toLowerCase();
    const cat = (params.category || '').trim().toLowerCase();
    const country = (params.country || '').trim().toUpperCase();
    const pack = (params.pack || '').trim();

    let filtered = this.channels.filter((c) => c.active);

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
      filtered = filtered.filter((c) => c.country.toUpperCase() === country);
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

    // Prioritize verified healthy channels strictly above unchecked and offline channels
    const statusWeight = (s?: StreamSourceRecord | null) => {
      if (!s) return -80;
      if (s.healthStatus === 'healthy') return 60;
      if (s.healthStatus === 'degraded') return 25;
      if (s.healthStatus === 'unchecked') return 0;
      return -80;
    };
    const qNorm = q.replace(/[-_\s]+/g, ' ').trim();
    const sorted = [...filtered].sort((a, b) => {
      if (qNorm) {
        const relScore = (name: string) => {
          const n = name.toLowerCase().replace(/[-_\s]+/g, ' ').trim();
          if (n === qNorm) return 220;
          if (n.startsWith(`${qNorm} `) || n.startsWith(`${qNorm}-`)) return 160;
          if (new RegExp(`(^|\\s)${qNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'i').test(n)) return 120;
          return 0;
        };
        const diff = relScore(b.canonicalName) - relScore(a.canonicalName);
        if (diff !== 0) return diff;
      }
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
      if (c.country) countryMap.set(c.country, (countryMap.get(c.country) || 0) + 1);
    }

    const limit = Math.min(Math.max(params.limit || 60, 1), 200);
    const offset = Math.max(params.offset || 0, 0);

    return {
      channels: sorted.slice(offset, offset + limit).map((c) => this.toPublicChannel(c)),
      total: sorted.length,
      categories: Array.from(catMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      countries: Array.from(countryMap.entries())
        .map(([code, count]) => ({ code, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 40),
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
    // Test up to 3 top sources for this channel independently
    for (const src of sources.slice(0, 3)) {
      const probe = await checkStreamHealthWithDedupe(src, this.monitorConfig, true);
      applyProbeResultToSource(src, probe, this.monitorConfig);
    }
    this.recomputeActiveSourceForChannel(ch);
    this.schedulePersist();
    return this.toPublicChannel(ch);
  }

  public startPlaybackSession(channelId: string) {
    const ch = this.channelsById.get(channelId);
    if (!ch || !ch.active) return null;

    const ranked = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);
    if (!ranked.length) {
      return {
        channel: this.toPublicChannel(ch),
        allUnavailable: true,
        source: null,
        sourceNumber: 0,
        totalSources: 0,
        connectionQuality: 'All Sources Unavailable' as ConnectionQualityLabel,
      };
    }

    // Prefer non-offline source (or one whose recovery cooldown expired)
    const now = Date.now();
    const candidate =
      ranked.find((s) => s.healthStatus !== 'offline' || s.cooldownUntil <= now) || ranked[0];
    const sourceIdx = ranked.findIndex((s) => s.id === candidate.id) + 1;
    const healthyCount = ranked.filter((s) => s.healthStatus === 'healthy' || s.healthStatus === 'degraded').length;

    ch.activeSourceId = candidate.id;

    // Trigger non-blocking background verification of remaining sources if unchecked
    void this.warmChannelSources(ch.id);

    return {
      channel: this.toPublicChannel(ch),
      allUnavailable: false,
      source: {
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
      },
      sourceNumber: sourceIdx,
      totalSources: ranked.length,
      connectionQuality: this.deriveConnectionQuality(candidate, healthyCount),
    };
  }

  public failoverPlayback(params: {
    channelId: string;
    failedSourceId?: string;
    reason: 'fatal_error' | 'segment_error' | 'timeout' | 'buffering' | 'manual_next';
    excludeSourceIds?: string[];
  }) {
    const ch = this.channelsById.get(params.channelId);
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

    const excludeSet = new Set(params.excludeSourceIds || []);
    if (params.failedSourceId) excludeSet.add(params.failedSourceId);

    const ranked = this.getRankedSourcesForChannel(ch.id).filter((s) => !s.disabled);
    // Avoid infinite retry loops by strictly skipping already-tried source IDs in this playback session
    const next =
      ranked.find((s) => !excludeSet.has(s.id) && (s.healthStatus !== 'offline' || s.cooldownUntil <= now)) ||
      ranked.find((s) => !excludeSet.has(s.id)) ||
      null;

    if (!next) {
      this.recomputeActiveSourceForChannel(ch);
      this.schedulePersist();
      return {
        allUnavailable: true,
        source: null,
        sourceNumber: 0,
        totalSources: ranked.length,
        connectionQuality: 'All Sources Unavailable' as ConnectionQualityLabel,
        channel: this.toPublicChannel(ch),
      };
    }

    ch.activeSourceId = next.id;
    const sourceNumber = ranked.findIndex((s) => s.id === next.id) + 1;
    this.schedulePersist();

    return {
      allUnavailable: false,
      source: {
        sourceId: next.id,
        streamUrl: next.streamUrl,
        proxyUrl: next.proxyUrl,
        streamType: next.protocol === 'dash' ? 'hls' : next.protocol,
        protocol: next.protocol,
        status: next.healthStatus,
        quality: next.resolution || (ch.isUhd ? '1080p' : 'Auto'),
        bandwidthBps: next.bandwidthBps,
        latencyMs: next.latencyMs,
        lastCheckedAt: next.lastCheckedAt,
        healthScore: next.healthScore,
      },
      sourceNumber,
      totalSources: ranked.length,
      connectionQuality:
        sourceNumber > 1 || (Boolean(params.failedSourceId) && params.reason !== 'manual_next')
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
    // Promptly verify all TNT / BT / Sky & primary sports sources after startup, then configurable interval
    setTimeout(() => void this.runHealthSweep(70), 1500);
    this.workerTimer = setInterval(() => {
      void this.runHealthSweep(24);
    }, this.monitorConfig.intervalMs);
  }

  public async runHealthSweep(maxChannels = 16): Promise<{ checkedSources: number; healthy: number; offline: number }> {
    if (this.workerRunning) return { checkedSources: 0, healthy: 0, offline: 0 };
    this.workerRunning = true;
    let checkedSources = 0;
    let healthy = 0;
    let offline = 0;

    try {
      const now = Date.now();
      const priRegex =
        /(tnt\s*sport|bt\s*sport|sky\s*sport|t[\s-]?sport|willow|a[\s-]?sport|gazi|gtv|ptv\s*sport|bein|somoy|jamuna|ekattor|maasranga)/i;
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

    return {
      totalUnifiedChannels: activeChannels.length,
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

  public getAdminChannels(params: { q?: string; multiSourceOnly?: boolean; limit?: number }) {
    const q = (params.q || '').trim().toLowerCase();
    let list = this.channels.filter((c) => c.active);
    if (params.multiSourceOnly) {
      list = list.filter((c) => c.sourceIds.length > 1);
    }
    if (q) {
      list = list.filter(
        (c) =>
          c.canonicalName.toLowerCase().includes(q) ||
          c.alternativeNames.some((n) => n.toLowerCase().includes(q)) ||
          c.country.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => b.sourceIds.length - a.sourceIds.length);
    const limit = Math.min(Math.max(params.limit || 50, 1), 150);

    return list.slice(0, limit).map((ch) => ({
      ...ch,
      sources: this.getRankedSourcesForChannel(ch.id),
    }));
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
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export const channelAggregator = new MultiSourceChannelEngine();
