import fs from 'node:fs';
import path from 'node:path';
import { ballTrackingService } from './ballTrackingService.ts';
import { footballSourcesService } from './footballSourcesService.ts';
import { goalLiveService, type MatchItem } from './goalliveService.ts';
import { channelAggregator } from './iptv/channelAggregator.ts';
import { sourceIntelligenceService } from './sourceIntelligenceService.ts';

export type AgentSquad = 'football' | 'tv-proxy' | 'cache-geo';
export type AgentStatus = 'active' | 'standby' | 'paused';
export type AgentPriority = 'low' | 'normal' | 'high';
export type AgentCapability =
  | 'live_score'
  | 'added_time'
  | 'tactical_hydrate'
  | 'pitch_tracker'
  | 'logo_resolver'
  | 'tv_prewarm'
  | 'github_sync'
  | 'proxy_geo'
  | 'cache_clean';

export interface AgentActivityLogEntry {
  id: string;
  ts: string;
  agentId: string;
  codename: string;
  action: string;
  durationMs: number;
}

export interface SwarmAgentOverride {
  role?: string;
  assignedTarget?: string; // 'auto' | 'tv-all' | 'cache-all' | matchId
  capabilities?: AgentCapability[];
  priority?: AgentPriority;
}

export interface SwarmAgentRecord {
  id: string;
  slot: number; // 1..50
  codename: string;
  squad: AgentSquad;
  role: string;
  status: AgentStatus;
  paused: boolean;
  capabilities: AgentCapability[];
  assignedTarget: string;
  priority: AgentPriority;
  multiTasksCount: number;
  runs: number;
  successes: number;
  errors: number;
  lastRunAt: string | null;
  lastDurationMs: number;
  currentWorkload: string;
  lastAction: string;
}

export interface AgentSwarmConfig {
  enabled: boolean;
  adaptiveScaling: boolean;
  pollIntervalMs: number; // 1000..10000ms
  maxConcurrency: number; // 2..24
  auto1sCacheCleaner: boolean;
  autoTvPrewarm: boolean;
  autoGithubSync: boolean;
  pausedAgentIds: string[];
  agentOverrides: Record<string, SwarmAgentOverride>;
  updatedAt: string;
}

interface ProxyHooks {
  pruneExpired: () => { expiredProfiles: number; expiredCookies: number };
  flushAll: () => { clearedProfiles: number; clearedCookies: number };
  getStats: () => { hostProfilesCount: number; cookieHostsCount: number };
}

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'agent-swarm-config.json');

const DEFAULT_CAPABILITIES_BY_SQUAD: Record<AgentSquad, AgentCapability[]> = {
  football: ['live_score', 'added_time', 'tactical_hydrate', 'pitch_tracker', 'logo_resolver'],
  'tv-proxy': ['tv_prewarm', 'github_sync', 'proxy_geo'],
  'cache-geo': ['cache_clean', 'logo_resolver'],
};

const ALL_CAPABILITIES: AgentCapability[] = [
  'live_score',
  'added_time',
  'tactical_hydrate',
  'pitch_tracker',
  'logo_resolver',
  'tv_prewarm',
  'github_sync',
  'proxy_geo',
  'cache_clean',
];

const AGENT_DEFINITIONS: Array<{
  slot: number;
  codename: string;
  squad: AgentSquad;
  role: string;
}> = [
  // 1..18: Football Live Match Scouts & Clock Sync
  { slot: 1, codename: 'Atlas-01', squad: 'football', role: 'Primary Live Score & Clock Sync' },
  { slot: 2, codename: 'Bolt-02', squad: 'football', role: 'Live Match Fast Snapshot Warmer' },
  { slot: 3, codename: 'Apex-03', squad: 'football', role: 'Added Time & Injury Clock Guard' },
  { slot: 4, codename: 'Tempo-04', squad: 'football', role: 'High-Priority League Live Sync' },
  { slot: 5, codename: 'Vortex-05', squad: 'football', role: 'Scoreline & Goal Alert Scout' },
  { slot: 6, codename: 'Pulse-06', squad: 'football', role: 'Live Fixture Slice Hydrator' },
  { slot: 7, codename: 'Relay-07', squad: 'football', role: 'Multi-Source Match Detail Warmer' },
  { slot: 8, codename: 'Swift-08', squad: 'football', role: 'Real-Time Lineup & Rating Cache' },
  { slot: 9, codename: 'Vector-09', squad: 'football', role: 'Standings & Live Table Sync' },
  { slot: 10, codename: 'Beacon-10', squad: 'football', role: 'Match Status Transition Monitor' },
  { slot: 11, codename: 'Orion-11', squad: 'football', role: 'Cross-Feed Match Verifier' },
  { slot: 12, codename: 'Nova-12', squad: 'football', role: 'European & Global Cup Scout' },
  { slot: 13, codename: 'Spark-13', squad: 'football', role: 'Domestic League Live Hydrator' },
  { slot: 14, codename: 'Stride-14', squad: 'football', role: 'Live Detail Burst Pre-Loader' },
  { slot: 15, codename: 'Radar-15', squad: 'football', role: 'Kickoff Imminent Match Scout' },
  { slot: 16, codename: 'Echo-16', squad: 'football', role: 'Substitution & Card Timeline Sync' },
  { slot: 17, codename: 'Dash-17', squad: 'football', role: 'Concurrent Match Pool Runner' },
  { slot: 18, codename: 'Zenith-18', squad: 'football', role: 'Match Consistency Sentinel' },

  // 19..36: 2D Live Ball & Pitch Telemetry Agents
  { slot: 19, codename: 'Pitch-19', squad: 'football', role: '2D Pitch Live Telemetry Sync' },
  { slot: 20, codename: 'Tracker-20', squad: 'football', role: 'Viewer-Priority Ball Coordinate Sync' },
  { slot: 21, codename: 'Strike-21', squad: 'football', role: 'Shot & Dangerous Attack Tracker' },
  { slot: 22, codename: 'Zone-22', squad: 'football', role: 'Ball Possession & Corner Hydrator' },
  { slot: 23, codename: 'Pivot-23', squad: 'football', role: 'Verified Player Action Mapper' },
  { slot: 24, codename: 'Hawk-24', squad: 'football', role: 'Live Pitch Boxscore Collector' },
  { slot: 25, codename: 'Delta-25', squad: 'football', role: 'Real Stat-Delta Attack Detector' },
  { slot: 26, codename: 'Orbit-26', squad: 'football', role: '2D Pitch Multi-Match Warmer' },
  { slot: 27, codename: 'Flux-27', squad: 'football', role: 'Stoppage & Half-Time Overlay Guard' },
  { slot: 28, codename: 'Prism-28', squad: 'football', role: 'Kit Contrast & Team Telemetry Sync' },
  { slot: 29, codename: 'Crest-29', squad: 'football', role: 'Live Incident & Crest Auto-Resolver' },
  { slot: 30, codename: 'Signal-30', squad: 'football', role: 'High-Volume Matchday Telemetry' },
  { slot: 31, codename: 'Comet-31', squad: 'football', role: 'Real Commentary Pitch Linker' },
  { slot: 32, codename: 'Vertex-32', squad: 'football', role: 'Penalty & Free Kick Zone Sync' },
  { slot: 33, codename: 'Kinetic-33', squad: 'football', role: 'Secondary Pitch Batch Worker' },
  { slot: 34, codename: 'Aegis-34', squad: 'football', role: 'Telemetry Stream Continuity Guard' },
  { slot: 35, codename: 'Sonic-35', squad: 'football', role: 'Fast 1s Pitch Burst Worker' },
  { slot: 36, codename: 'Titan-36', squad: 'football', role: 'Peak Matchday Overflow Scout' },

  // 37..46: Live TV Pre-Warm, GitHub Sync & Geo-Proxy Guardians
  { slot: 37, codename: 'StreamWarm-37', squad: 'tv-proxy', role: 'Sports 4K & Top TV Pre-Warmer' },
  { slot: 38, codename: 'StreamWarm-38', squad: 'tv-proxy', role: 'BD & Regional TV Instant Cache' },
  { slot: 39, codename: 'StreamWarm-39', squad: 'tv-proxy', role: 'Live Match Broadcaster Pre-Prober' },
  { slot: 40, codename: 'Failover-40', squad: 'tv-proxy', role: 'Multi-Server Backup Scout' },
  { slot: 41, codename: 'GitHubSync-41', squad: 'tv-proxy', role: 'GitHub M3U Playlist Guardian' },
  { slot: 42, codename: 'GitHubSync-42', squad: 'tv-proxy', role: 'Sports & BDIX Repo Mirror Sync' },
  { slot: 43, codename: 'RepoWatch-43', squad: 'tv-proxy', role: 'IPTV Upstream Delta Monitor' },
  { slot: 44, codename: 'GeoProxy-44', squad: 'tv-proxy', role: 'MENA & EU Geo-Unblock Guard' },
  { slot: 45, codename: 'GeoProxy-45', squad: 'tv-proxy', role: 'Stream Health Sweep Worker' },
  { slot: 46, codename: 'RelayGuard-46', squad: 'tv-proxy', role: 'Edge Proxy & Token Guard' },

  // 47..50: 1s Micro Cache Cleaner & System Hygiene
  { slot: 47, codename: 'CacheSweep-47', squad: 'cache-geo', role: '1s Expired TV & Proxy Cache Cleaner' },
  { slot: 48, codename: 'CooldownFix-48', squad: 'cache-geo', role: '1s Dead-Cooldown Recovery Releaser' },
  { slot: 49, codename: 'SessionTrim-49', squad: 'cache-geo', role: 'Idle Tracker Memory Optimizer' },
  { slot: 50, codename: 'Sentinel-50', squad: 'cache-geo', role: 'Full Swarm Health & Speed Auditor' },
];

function clampNum(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeCapabilities(list: unknown, fallback: AgentCapability[]): AgentCapability[] {
  if (!Array.isArray(list)) return [...fallback];
  const valid = list.filter((c): c is AgentCapability => typeof c === 'string' && ALL_CAPABILITIES.includes(c as AgentCapability));
  return valid.length > 0 ? Array.from(new Set(valid)) : [...fallback];
}

class AgentSwarmService {
  private agents: SwarmAgentRecord[] = [];
  private config: AgentSwarmConfig = {
    enabled: true,
    adaptiveScaling: true,
    pollIntervalMs: 1000,
    maxConcurrency: 8,
    auto1sCacheCleaner: true,
    autoTvPrewarm: true,
    autoGithubSync: true,
    pausedAgentIds: [],
    agentOverrides: {},
    updatedAt: new Date().toISOString(),
  };

  private proxyHooks: ProxyHooks | null = null;
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private cycleBusy = false;
  private tickCount = 0;
  private matchCursor = 0;
  private lastStoppageProbeAt = new Map<string, number>();
  private lastLogoProbeAt = new Map<string, number>();
  private activityLogs: AgentActivityLogEntry[] = [];
  private lastCacheSweepStats = {
    evictedTvSessions: 0,
    releasedCooldowns: 0,
    expiredProxyProfiles: 0,
    expiredCookies: 0,
    purgedTrackerSessions: 0,
    totalSweeps: 0,
    lastSweepAt: new Date().toISOString(),
  };

  constructor() {
    this.loadConfig();
    this.initAgents();
  }

  private pushLog(agent: SwarmAgentRecord, action: string, durationMs: number): void {
    this.activityLogs.unshift({
      id: `${Date.now()}-${agent.slot}-${Math.random().toString(36).slice(2, 6)}`,
      ts: new Date().toISOString(),
      agentId: agent.id,
      codename: agent.codename,
      action,
      durationMs: Math.max(1, Math.round(durationMs)),
    });
    if (this.activityLogs.length > 60) {
      this.activityLogs.length = 60;
    }
  }

  private initAgents(): void {
    const pausedSet = new Set(this.config.pausedAgentIds);
    this.agents = AGENT_DEFINITIONS.map((def) => {
      const id = `agent-${String(def.slot).padStart(2, '0')}`;
      const paused = pausedSet.has(id);
      const ov = this.config.agentOverrides[id];
      const defaultCaps = DEFAULT_CAPABILITIES_BY_SQUAD[def.squad];
      return {
        id,
        slot: def.slot,
        codename: def.codename,
        squad: def.squad,
        role: ov?.role?.trim() || def.role,
        status: paused ? 'paused' : 'standby',
        paused,
        capabilities: sanitizeCapabilities(ov?.capabilities, defaultCaps),
        assignedTarget: ov?.assignedTarget?.trim() || 'auto',
        priority: ov?.priority || 'normal',
        multiTasksCount: 0,
        runs: 0,
        successes: 0,
        errors: 0,
        lastRunAt: null,
        lastDurationMs: 0,
        currentWorkload: paused ? 'Paused by admin' : 'Standby (adaptive)',
        lastAction: 'Initialized',
      };
    });
  }

  private loadConfig(): void {
    try {
      if (!fs.existsSync(CONFIG_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Partial<AgentSwarmConfig>;
      const overrides: Record<string, SwarmAgentOverride> = {};
      if (raw.agentOverrides && typeof raw.agentOverrides === 'object') {
        for (const [aid, ov] of Object.entries(raw.agentOverrides)) {
          if (!ov || typeof ov !== 'object') continue;
          overrides[aid] = {
            role: typeof ov.role === 'string' ? ov.role.slice(0, 80) : undefined,
            assignedTarget: typeof ov.assignedTarget === 'string' ? ov.assignedTarget.slice(0, 80) : undefined,
            priority: ov.priority === 'high' || ov.priority === 'low' || ov.priority === 'normal' ? ov.priority : undefined,
            capabilities: Array.isArray(ov.capabilities)
              ? sanitizeCapabilities(ov.capabilities, ALL_CAPABILITIES.slice(0, 3))
              : undefined,
          };
        }
      }
      this.config = {
        enabled: raw.enabled !== false,
        adaptiveScaling: raw.adaptiveScaling !== false,
        pollIntervalMs: clampNum(Number(raw.pollIntervalMs ?? 1000) || 1000, 1000, 10000),
        maxConcurrency: clampNum(Number(raw.maxConcurrency ?? 8) || 8, 2, 24),
        auto1sCacheCleaner: raw.auto1sCacheCleaner !== false,
        autoTvPrewarm: raw.autoTvPrewarm !== false,
        autoGithubSync: raw.autoGithubSync !== false,
        pausedAgentIds: Array.isArray(raw.pausedAgentIds) ? raw.pausedAgentIds.map(String) : [],
        agentOverrides: overrides,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      };
    } catch {
      // keep defaults
    }
  }

  private saveConfig(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${CONFIG_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), 'utf8');
      fs.renameSync(tmp, CONFIG_PATH);
    } catch {
      // non-fatal
    }
  }

  public registerProxyHooks(hooks: ProxyHooks): void {
    this.proxyHooks = hooks;
  }

  public start(): void {
    if (this.loopTimer) return;
    setTimeout(() => void this.runControlTick(), 1200);
    this.loopTimer = setInterval(() => {
      void this.runControlTick();
    }, this.config.pollIntervalMs);
  }

  private restartLoopTimer(): void {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    this.loopTimer = setInterval(() => {
      void this.runControlTick();
    }, this.config.pollIntervalMs);
  }

  private computeAdaptiveTargets(liveCount: number, prewarmedCount: number): {
    footballTarget: number;
    tvTarget: number;
    cacheTarget: number;
    modeLabel: string;
  } {
    if (!this.config.enabled) {
      return { footballTarget: 0, tvTarget: 0, cacheTarget: 0, modeLabel: 'Swarm Paused' };
    }
    if (!this.config.adaptiveScaling) {
      return {
        footballTarget: 36,
        tvTarget: 10,
        cacheTarget: 4,
        modeLabel: 'Full Capacity (Manual Override)',
      };
    }

    let footballTarget = 2;
    let modeLabel = 'Idle Guard (Minimal Footprint)';
    if (liveCount === 1) {
      footballTarget = 8;
      modeLabel = 'Focus Swarm (1 Live Match · Multi-Tasking)';
    } else if (liveCount >= 2 && liveCount <= 10) {
      footballTarget = Math.min(24, liveCount * 3 + 4);
      modeLabel = `Scaled Multi-Task (${liveCount} live matches)`;
    } else if (liveCount >= 11 && liveCount <= 25) {
      footballTarget = Math.min(32, liveCount + 10);
      modeLabel = `High Matchday Load (${liveCount} live)`;
    } else if (liveCount > 25) {
      footballTarget = 36;
      modeLabel = `Peak Swarm Surge (${liveCount} live)`;
    }

    const tvTarget = !this.config.autoTvPrewarm && !this.config.autoGithubSync
      ? 0
      : prewarmedCount < 18
      ? 8
      : 4;

    const cacheTarget = this.config.auto1sCacheCleaner ? 4 : 1;

    return { footballTarget, tvTarget, cacheTarget, modeLabel };
  }

  private assignAgentStatuses(footballTarget: number, tvTarget: number, cacheTarget: number): void {
    let fbAssigned = 0;
    let tvAssigned = 0;
    let cacheAssigned = 0;

    for (const agent of this.agents) {
      if (agent.paused || !this.config.enabled) {
        agent.status = 'paused';
        if (agent.paused) agent.currentWorkload = 'Paused by admin';
        continue;
      }

      // Admin-pinned agents stay active regardless of adaptive cap
      if (agent.assignedTarget !== 'auto' || agent.priority === 'high') {
        agent.status = 'active';
        if (agent.squad === 'football') fbAssigned++;
        else if (agent.squad === 'tv-proxy') tvAssigned++;
        else cacheAssigned++;
        continue;
      }

      if (agent.squad === 'football') {
        if (fbAssigned < footballTarget) {
          agent.status = 'active';
          fbAssigned++;
        } else {
          agent.status = 'standby';
          agent.currentWorkload = 'Standby (zero idle CPU)';
        }
      } else if (agent.squad === 'tv-proxy') {
        if (tvAssigned < tvTarget) {
          agent.status = 'active';
          tvAssigned++;
        } else {
          agent.status = 'standby';
          agent.currentWorkload = 'Standby (on-demand failover)';
        }
      } else {
        if (cacheAssigned < cacheTarget) {
          agent.status = 'active';
          cacheAssigned++;
        } else {
          agent.status = 'standby';
          agent.currentWorkload = 'Standby';
        }
      }
    }
  }

  private runCacheSweeperCycle(activeCacheAgents: SwarmAgentRecord[]): void {
    const start = Date.now();
    const tvSweep = channelAggregator.pruneExpiredPlaybackCaches();
    const trackerPurged = ballTrackingService.purgeStaleSessions(8 * 60_000);
    const expiredMatchCaches = goalLiveService.flushFastDetailCaches(true);
    const proxySweep = this.proxyHooks?.pruneExpired() || { expiredProfiles: 0, expiredCookies: 0 };

    this.lastCacheSweepStats = {
      evictedTvSessions: this.lastCacheSweepStats.evictedTvSessions + tvSweep.evictedSessions + expiredMatchCaches,
      releasedCooldowns: this.lastCacheSweepStats.releasedCooldowns + tvSweep.releasedCooldowns,
      expiredProxyProfiles: this.lastCacheSweepStats.expiredProxyProfiles + proxySweep.expiredProfiles,
      expiredCookies: this.lastCacheSweepStats.expiredCookies + proxySweep.expiredCookies,
      purgedTrackerSessions: this.lastCacheSweepStats.purgedTrackerSessions + trackerPurged,
      totalSweeps: this.lastCacheSweepStats.totalSweeps + 1,
      lastSweepAt: new Date().toISOString(),
    };

    const dur = Math.max(1, Date.now() - start);
    const nowIso = new Date().toISOString();

    for (const agent of activeCacheAgents) {
      agent.runs++;
      agent.successes++;
      agent.multiTasksCount += 3;
      agent.lastRunAt = nowIso;
      agent.lastDurationMs = dur;
      if (agent.slot === 47) {
        agent.currentWorkload = '1s Cache + Match Trim Active';
        agent.lastAction = `Evicted ${tvSweep.evictedSessions} TV + ${expiredMatchCaches} match + ${proxySweep.expiredProfiles} proxy`;
      } else if (agent.slot === 48) {
        agent.currentWorkload = 'Cooldown Recovery Guard';
        agent.lastAction = `Released ${tvSweep.releasedCooldowns} recovered stream cooldowns`;
      } else if (agent.slot === 49) {
        agent.currentWorkload = 'Tracker RAM Guard';
        agent.lastAction = `Trimmed ${trackerPurged} idle match sessions`;
      } else {
        agent.currentWorkload = 'Swarm & Latency Auditor';
        agent.lastAction = `Sweep #${this.lastCacheSweepStats.totalSweeps} (${dur}ms)`;
      }
    }
  }

  /** Multi-tasking execution per match: concurrent telemetry + pre-warm + stoppage sniper + crest check */
  private async runMultiTaskOnMatch(
    match: MatchItem,
    assignedAgents: SwarmAgentRecord[],
    isStoppageWatch: boolean
  ): Promise<void> {
    const t0 = Date.now();
    const now = Date.now();
    const subTasksCompleted: string[] = [];

    const wantsPitch = assignedAgents.some((a) => a.capabilities.includes('pitch_tracker'));
    const wantsTactical = assignedAgents.some((a) => a.capabilities.includes('tactical_hydrate'));
    const wantsAdded = assignedAgents.some((a) => a.capabilities.includes('added_time'));
    const wantsLogos = assignedAgents.some((a) => a.capabilities.includes('logo_resolver'));

    const promises: Promise<void>[] = [];

    if (wantsPitch) {
      promises.push(
        ballTrackingService.syncMatchTelemetryNow(match).then(() => {
          subTasksCompleted.push('pitch');
        })
      );
    }

    if (wantsAdded && isStoppageWatch && now - (this.lastStoppageProbeAt.get(match.id) || 0) >= 1000) {
      this.lastStoppageProbeAt.set(match.id, now);
      promises.push(
        footballSourcesService
          .probeLiveMatchAddedTime({
            s365GameId: match.s365_game_id,
            espnLeagueCode: match.espn_league_code,
            espnEventId: match.espn_event_id,
            livescoreEid: match.livescore_eid,
          })
          .then((probe) => {
            if (probe.addedTime || probe.minute || probe.statusShort) {
              const patched = goalLiveService.applyLiveAddedTimePatch(
                match.id,
                probe.addedTime,
                probe.minute,
                probe.statusShort
              );
              subTasksCompleted.push(patched ? `stoppage(+${probe.addedTime || 0}')` : 'clock-ok');
            }
          })
          .catch(() => {})
      );
    }

    if (
      wantsLogos &&
      ((!match.home_logos || match.home_logos.length === 0) || (!match.away_logos || match.away_logos.length === 0)) &&
      now - (this.lastLogoProbeAt.get(match.id) || 0) >= 45_000
    ) {
      this.lastLogoProbeAt.set(match.id, now);
      promises.push(
        goalLiveService
          .ensureMatchLogosDiscovered(match)
          .then((updated) => {
            if (updated) subTasksCompleted.push('crests');
          })
          .catch(() => {})
      );
    }

    await Promise.allSettled(promises);

    if (wantsTactical) {
      goalLiveService.warmMatchDetailSnapshot(match.id);
      subTasksCompleted.push('tactical+lineups');
    }

    const dur = Math.max(1, Date.now() - t0);
    const nowIso = new Date().toISOString();
    const label = `${match.home_short} ${match.home_score ?? 0}-${match.away_score ?? 0} ${match.away_short} (${match.clock_display || `${match.minute ?? 0}'`})`;
    const summaryAction = `Multi-task [${subTasksCompleted.join(' + ') || 'sync'}] (${dur}ms)`;

    for (const ag of assignedAgents) {
      ag.runs++;
      ag.successes++;
      ag.multiTasksCount += Math.max(1, subTasksCompleted.length);
      ag.lastRunAt = nowIso;
      ag.lastDurationMs = dur;
      ag.currentWorkload = label;
      ag.lastAction = summaryAction;
    }

    if (assignedAgents[0] && (subTasksCompleted.some((s) => s.startsWith('stoppage(') || s === 'crests') || this.tickCount % 3 === 0)) {
      this.pushLog(assignedAgents[0], `${match.home_short} vs ${match.away_short}: ${subTasksCompleted.join(' + ') || 'synced'}`, dur);
    }
  }

  private async runControlTick(): Promise<void> {
    this.tickCount++;
    const liveMatches = goalLiveService.getAllLiveMatchesSnapshot();
    const tvStats = channelAggregator.getInstantPlaybackStats();
    const targets = this.computeAdaptiveTargets(liveMatches.length, tvStats.prewarmedChannelsCount);

    this.assignAgentStatuses(targets.footballTarget, targets.tvTarget, targets.cacheTarget);

    if (!this.config.enabled) return;

    // 1. Always run ultra-fast O(N) 1s Cache Sweeper (non-blocking, <1ms)
    if (this.config.auto1sCacheCleaner) {
      const activeCacheAgents = this.agents.filter(
        (a) => (a.squad === 'cache-geo' || a.assignedTarget === 'cache-all') && a.status === 'active'
      );
      if (activeCacheAgents.length > 0) {
        this.runCacheSweeperCycle(activeCacheAgents);
      }
    }

    if (this.cycleBusy) return;
    this.cycleBusy = true;

    try {
      const trackerWarm = ballTrackingService.getWarmStats();
      const watchedSet = new Set(trackerWarm.watchedMatchIds);
      const activeFootball = this.agents.filter(
        (a) => a.status === 'active' && (a.squad === 'football' || (a.assignedTarget !== 'auto' && a.assignedTarget !== 'tv-all' && a.assignedTarget !== 'cache-all'))
      );
      const activeTv = this.agents.filter(
        (a) => a.status === 'active' && (a.squad === 'tv-proxy' || a.assignedTarget === 'tv-all')
      );

      // 2. Multi-Tasking Football Live Match Scouts, Stoppage Snipers & Crest Auto-Resolvers
      if (activeFootball.length > 0 && liveMatches.length > 0) {
        const liveMap = new Map(liveMatches.map((m) => [m.id, m]));
        const pinnedMatchGroups = new Map<string, SwarmAgentRecord[]>();
        const unpinnedAgents: SwarmAgentRecord[] = [];

        for (const ag of activeFootball) {
          if (ag.assignedTarget !== 'auto' && liveMap.has(ag.assignedTarget)) {
            const list = pinnedMatchGroups.get(ag.assignedTarget) || [];
            list.push(ag);
            pinnedMatchGroups.set(ag.assignedTarget, list);
          } else {
            unpinnedAgents.push(ag);
          }
        }

        const isStoppageCritical = (m: MatchItem) => {
          const min = m.minute ?? 0;
          const st = (m.status_short || '').toUpperCase();
          return (min >= 43 && min <= 49) || min >= 88 || st === 'ET' || st === 'P';
        };

        const prioritized = [...liveMatches].sort((a, b) => {
          const as = isStoppageCritical(a) ? 0 : 1;
          const bs = isStoppageCritical(b) ? 0 : 1;
          if (as !== bs) return as - bs;
          const aw = watchedSet.has(a.id) ? 0 : 1;
          const bw = watchedSet.has(b.id) ? 0 : 1;
          if (aw !== bw) return aw - bw;
          return (a.league_rank ?? 99) - (b.league_rank ?? 99);
        });

        const batchCap = Math.min(this.config.maxConcurrency, prioritized.length, Math.max(3, unpinnedAgents.length));
        const batch: MatchItem[] = [];
        for (const m of prioritized) {
          if ((watchedSet.has(m.id) || isStoppageCritical(m)) && batch.length < Math.min(4, batchCap)) {
            batch.push(m);
          }
        }
        let guard = 0;
        while (batch.length < batchCap && guard < prioritized.length) {
          const m = prioritized[this.matchCursor % prioritized.length];
          this.matchCursor = (this.matchCursor + 1) % prioritized.length;
          guard++;
          if (!batch.some((x) => x.id === m.id)) {
            batch.push(m);
          }
        }

        const workMap = new Map<string, { match: MatchItem; agents: SwarmAgentRecord[] }>();
        for (const [mId, list] of pinnedMatchGroups.entries()) {
          const match = liveMap.get(mId);
          if (match) workMap.set(mId, { match, agents: list });
        }

        if (batch.length > 0 && unpinnedAgents.length > 0) {
          // Focus Swarm Convergence: distribute ALL unpinned active scouts across the active live matches in parallel
          unpinnedAgents.forEach((ag, idx) => {
            const match = batch[idx % batch.length];
            const entry = workMap.get(match.id) || { match, agents: [] };
            entry.agents.push(ag);
            workMap.set(match.id, entry);
          });
        }

        await Promise.allSettled(
          Array.from(workMap.values()).map(({ match, agents }) =>
            this.runMultiTaskOnMatch(match, agents, isStoppageCritical(match))
          )
        );
      } else if (activeFootball.length > 0 && this.tickCount % 4 === 0) {
        // Warm upcoming fixtures + resolve any missing club logos gently in standby
        const nextUpcoming = goalLiveService.getMatches({ status: 'upcoming', limit: 4 });
        const scout = activeFootball[0];
        if (nextUpcoming.length > 0) {
          const t0 = Date.now();
          await Promise.allSettled(
            nextUpcoming.map(async (m) => {
              goalLiveService.warmMatchDetailSnapshot(m.id);
              if (!m.home_logos?.length || !m.away_logos?.length) {
                await goalLiveService.ensureMatchLogosDiscovered(m);
              }
            })
          );
          const dur = Math.max(1, Date.now() - t0);
          scout.runs++;
          scout.successes++;
          scout.multiTasksCount += 2;
          scout.lastRunAt = new Date().toISOString();
          scout.lastDurationMs = dur;
          scout.currentWorkload = `Pre-warmed ${nextUpcoming.length} upcoming + crests`;
          scout.lastAction = 'Standby pre-kickoff & logo cache check';
        }
      }

      // 3. Staggered Live TV Pre-Warming, GitHub Playlist Sync & Geo-Proxy Guardians
      if (activeTv.length > 0) {
        const tvTickMod = this.tickCount % 8;
        if (this.config.autoTvPrewarm && (tvTickMod === 1 || tvStats.prewarmedChannelsCount < 16)) {
          const tvAgent = activeTv.find((a) => a.slot >= 37 && a.slot <= 40) || activeTv[0];
          const t0 = Date.now();
          const res = await channelAggregator.prewarmTopChannels(4);
          const dur = Math.max(1, Date.now() - t0);
          tvAgent.runs++;
          tvAgent.successes++;
          tvAgent.multiTasksCount += 2;
          tvAgent.lastRunAt = new Date().toISOString();
          tvAgent.lastDurationMs = dur;
          tvAgent.currentWorkload = `${res.warmed} channels instant-ready`;
          tvAgent.lastAction = `Pre-probed ${res.checked} streams (${res.healthyFound} healthy)`;
          this.pushLog(tvAgent, `Pre-warmed ${res.warmed} TV channels`, dur);
        }

        if (this.config.autoGithubSync && tvTickMod === 5) {
          const ghAgent = activeTv.find((a) => a.slot >= 41 && a.slot <= 43) || activeTv[0];
          const t0 = Date.now();
          const synced = await channelAggregator.syncStaleRemoteRepoRoundRobin(8 * 60_000);
          if (synced) {
            const dur = Math.max(1, Date.now() - t0);
            ghAgent.runs++;
            ghAgent.successes++;
            ghAgent.multiTasksCount++;
            ghAgent.lastRunAt = new Date().toISOString();
            ghAgent.lastDurationMs = dur;
            ghAgent.currentWorkload = synced.repoName;
            ghAgent.lastAction = `Auto-synced ${synced.channels} channels`;
            this.pushLog(ghAgent, `Synced ${synced.repoName} (${synced.channels} ch)`, dur);
          }
        }

        if (tvTickMod === 3) {
          const geoAgent = activeTv.find((a) => a.slot >= 44 && a.slot <= 46) || activeTv[activeTv.length - 1];
          const t0 = Date.now();
          const sweep = await channelAggregator.runHealthSweep(12);
          const dur = Math.max(1, Date.now() - t0);
          geoAgent.runs++;
          geoAgent.successes++;
          geoAgent.multiTasksCount++;
          geoAgent.lastRunAt = new Date().toISOString();
          geoAgent.lastDurationMs = dur;
          geoAgent.currentWorkload = 'Failover & Geo Health Check';
          geoAgent.lastAction = `Checked ${sweep.checkedSources} streams (${sweep.healthy} healthy)`;
        }
      }
    } finally {
      this.cycleBusy = false;
    }
  }

  public async triggerImmediateSweep(): Promise<{
    liveMatchesWarmed: number;
    tvWarmed: number;
    cachesEvicted: number;
  }> {
    const liveMatches = goalLiveService.getAllLiveMatchesSnapshot().slice(0, 8);
    await Promise.allSettled(
      liveMatches.map(async (m) => {
        await ballTrackingService.syncMatchTelemetryNow(m);
        await goalLiveService.ensureMatchLogosDiscovered(m);
        goalLiveService.warmMatchDetailSnapshot(m.id);
      })
    );
    const tvRes = await channelAggregator.prewarmTopChannels(6);
    const activeCache = this.agents.filter((a) => a.squad === 'cache-geo' && !a.paused);
    this.runCacheSweeperCycle(activeCache);

    return {
      liveMatchesWarmed: liveMatches.length,
      tvWarmed: tvRes.warmed,
      cachesEvicted: this.lastCacheSweepStats.evictedTvSessions,
    };
  }

  public async flushAllCaches(): Promise<{
    tvSessionsCleared: number;
    proxyProfilesCleared: number;
    trackerSessionsCleared: number;
  }> {
    const tv = channelAggregator.flushTransientPlaybackCaches();
    const trackerSessionsCleared = ballTrackingService.flushAllSessions();
    goalLiveService.flushFastDetailCaches();
    const proxy = this.proxyHooks?.flushAll() || { clearedProfiles: 0, clearedCookies: 0 };

    const sentinel = this.agents.find((a) => a.slot === 50);
    if (sentinel) {
      sentinel.runs++;
      sentinel.successes++;
      sentinel.lastRunAt = new Date().toISOString();
      sentinel.lastAction = `Manual flush: ${tv.clearedSessions} TV + ${proxy.clearedProfiles} proxy + ${trackerSessionsCleared} tracker`;
      this.pushLog(sentinel, sentinel.lastAction, 2);
    }

    return {
      tvSessionsCleared: tv.clearedSessions,
      proxyProfilesCleared: proxy.clearedProfiles,
      trackerSessionsCleared,
    };
  }

  public updateAgentSettings(
    agentId: string,
    patch: {
      role?: string;
      assignedTarget?: string;
      capabilities?: AgentCapability[];
      priority?: AgentPriority;
      paused?: boolean;
    }
  ): SwarmAgentRecord | null {
    const agent = this.agents.find((a) => a.id === agentId);
    if (!agent) return null;

    const existingOv = this.config.agentOverrides[agent.id] || {};
    if (typeof patch.role === 'string' && patch.role.trim()) {
      agent.role = patch.role.trim().slice(0, 80);
      existingOv.role = agent.role;
    }
    if (typeof patch.assignedTarget === 'string') {
      agent.assignedTarget = patch.assignedTarget.trim() || 'auto';
      existingOv.assignedTarget = agent.assignedTarget;
    }
    if (Array.isArray(patch.capabilities)) {
      agent.capabilities = sanitizeCapabilities(patch.capabilities, DEFAULT_CAPABILITIES_BY_SQUAD[agent.squad]);
      existingOv.capabilities = agent.capabilities;
    }
    if (patch.priority === 'low' || patch.priority === 'normal' || patch.priority === 'high') {
      agent.priority = patch.priority;
      existingOv.priority = patch.priority;
    }
    if (typeof patch.paused === 'boolean') {
      agent.paused = patch.paused;
      const set = new Set(this.config.pausedAgentIds);
      if (patch.paused) {
        set.add(agent.id);
        agent.status = 'paused';
        agent.currentWorkload = 'Paused by admin';
      } else {
        set.delete(agent.id);
        agent.status = 'active';
      }
      this.config.pausedAgentIds = Array.from(set);
    }

    this.config.agentOverrides[agent.id] = existingOv;
    this.config.updatedAt = new Date().toISOString();
    this.saveConfig();
    this.pushLog(agent, `Admin updated assignment (${agent.assignedTarget})`, 1);
    return { ...agent };
  }

  public assignMatchToAgents(agentIds: string[], target: string): number {
    const cleanTarget = target.trim() || 'auto';
    let count = 0;
    const set = new Set(agentIds);
    for (const agent of this.agents) {
      if (set.size === 0 ? agent.squad === 'football' : set.has(agent.id)) {
        agent.assignedTarget = cleanTarget;
        this.config.agentOverrides[agent.id] = {
          ...(this.config.agentOverrides[agent.id] || {}),
          assignedTarget: cleanTarget,
        };
        count++;
      }
    }
    this.config.updatedAt = new Date().toISOString();
    this.saveConfig();
    if (this.agents[0]) {
      this.pushLog(this.agents[0], `Assigned ${count} scouts -> ${cleanTarget}`, 1);
    }
    return count;
  }

  public updateConfig(patch: Partial<AgentSwarmConfig>): AgentSwarmConfig {
    const prevPoll = this.config.pollIntervalMs;
    if (typeof patch.enabled === 'boolean') this.config.enabled = patch.enabled;
    if (typeof patch.adaptiveScaling === 'boolean') this.config.adaptiveScaling = patch.adaptiveScaling;
    if (patch.pollIntervalMs !== undefined) {
      this.config.pollIntervalMs = clampNum(Number(patch.pollIntervalMs) || 1000, 1000, 10000);
    }
    if (patch.maxConcurrency !== undefined) {
      this.config.maxConcurrency = clampNum(Number(patch.maxConcurrency) || 8, 2, 24);
    }
    if (typeof patch.auto1sCacheCleaner === 'boolean') this.config.auto1sCacheCleaner = patch.auto1sCacheCleaner;
    if (typeof patch.autoTvPrewarm === 'boolean') this.config.autoTvPrewarm = patch.autoTvPrewarm;
    if (typeof patch.autoGithubSync === 'boolean') this.config.autoGithubSync = patch.autoGithubSync;
    if (Array.isArray(patch.pausedAgentIds)) {
      this.config.pausedAgentIds = Array.from(new Set(patch.pausedAgentIds.map(String)));
      const pausedSet = new Set(this.config.pausedAgentIds);
      for (const ag of this.agents) {
        ag.paused = pausedSet.has(ag.id);
        if (ag.paused) {
          ag.status = 'paused';
          ag.currentWorkload = 'Paused by admin';
        }
      }
    }

    this.config.updatedAt = new Date().toISOString();
    this.saveConfig();

    if (this.config.pollIntervalMs !== prevPoll) {
      this.restartLoopTimer();
    }

    return this.getConfig();
  }

  public toggleAgentPaused(agentId: string): SwarmAgentRecord | null {
    const agent = this.agents.find((a) => a.id === agentId);
    if (!agent) return null;

    agent.paused = !agent.paused;
    const set = new Set(this.config.pausedAgentIds);
    if (agent.paused) {
      set.add(agent.id);
      agent.status = 'paused';
      agent.currentWorkload = 'Paused by admin';
    } else {
      set.delete(agent.id);
      agent.status = 'standby';
      agent.currentWorkload = 'Resumed (waiting next tick)';
    }
    this.config.pausedAgentIds = Array.from(set);
    this.config.updatedAt = new Date().toISOString();
    this.saveConfig();
    return { ...agent };
  }

  public getConfig(): AgentSwarmConfig {
    return {
      ...this.config,
      pausedAgentIds: [...this.config.pausedAgentIds],
      agentOverrides: { ...this.config.agentOverrides },
    };
  }

  public getOverview() {
    const liveMatches = goalLiveService.getAllLiveMatchesSnapshot();
    const upcomingSoon = goalLiveService.getMatches({ status: 'upcoming', limit: 10 });
    const trackerStats = ballTrackingService.getWarmStats();
    const tvStats = channelAggregator.getInstantPlaybackStats();
    const proxyStats = this.proxyHooks?.getStats() || { hostProfilesCount: 0, cookieHostsCount: 0 };
    const intel = sourceIntelligenceService.getConfig();
    const targets = this.computeAdaptiveTargets(liveMatches.length, tvStats.prewarmedChannelsCount);

    const activeCount = this.agents.filter((a) => a.status === 'active').length;
    const standbyCount = this.agents.filter((a) => a.status === 'standby').length;
    const pausedCount = this.agents.filter((a) => a.status === 'paused').length;

    const liveMatchOptions = [...liveMatches.slice(0, 30), ...upcomingSoon.slice(0, 8)].map((m) => ({
      id: m.id,
      label: `${m.home_short} vs ${m.away_short} (${m.league_name})`,
      status: m.status,
      clock: m.clock_display || (m.status === 'live' ? `${m.minute ?? 0}'` : 'UPCOMING'),
    }));

    return {
      config: this.getConfig(),
      summary: {
        totalAgents: this.agents.length,
        activeCount,
        standbyCount,
        pausedCount,
        liveMatchesCount: liveMatches.length,
        footballPollSec: intel.fastPollIntervalSec,
        trackerSessionsCount: trackerStats.activeSessionsCount,
        trackerViewersCount: trackerStats.totalViewers,
        modeLabel: targets.modeLabel,
        targets,
        tv: tvStats,
        proxy: proxyStats,
        cacheSweeper: this.lastCacheSweepStats,
      },
      agents: this.agents.map((a) => ({ ...a })),
      activityLogs: [...this.activityLogs],
      liveMatchOptions,
    };
  }
}

export const agentSwarmService = new AgentSwarmService();

