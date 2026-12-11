import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  Crosshair,
  Gauge,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Shield,
  Terminal,
  Trash2,
  Tv,
  X,
} from 'lucide-react';

type AgentSquad = 'football' | 'tv-proxy' | 'cache-geo';
type AgentStatus = 'active' | 'standby' | 'paused';
type AgentPriority = 'low' | 'normal' | 'high';
type AgentCapability =
  | 'live_score'
  | 'added_time'
  | 'tactical_hydrate'
  | 'pitch_tracker'
  | 'logo_resolver'
  | 'tv_prewarm'
  | 'github_sync'
  | 'proxy_geo'
  | 'cache_clean';

const CAPABILITY_LABELS: Record<AgentCapability, string> = {
  live_score: 'Live Score',
  added_time: 'Added Time',
  tactical_hydrate: 'Tactical Pre-Warm',
  pitch_tracker: '2D Pitch',
  logo_resolver: 'Club Logos',
  tv_prewarm: 'TV Pre-Warm',
  github_sync: 'GitHub M3U',
  proxy_geo: 'Geo Proxy',
  cache_clean: '1s Cache Clean',
};

interface AgentActivityLogEntry {
  id: string;
  ts: string;
  agentId: string;
  codename: string;
  action: string;
  durationMs: number;
}

interface LiveMatchOption {
  id: string;
  label: string;
  status: string;
  clock: string;
}

interface SwarmAgentRecord {
  id: string;
  slot: number;
  codename: string;
  squad: AgentSquad;
  role: string;
  status: AgentStatus;
  paused: boolean;
  capabilities?: AgentCapability[];
  assignedTarget?: string;
  priority?: AgentPriority;
  multiTasksCount?: number;
  runs: number;
  successes: number;
  errors: number;
  lastRunAt: string | null;
  lastDurationMs: number;
  currentWorkload: string;
  lastAction: string;
}

interface AgentSwarmOverview {
  config: {
    enabled: boolean;
    adaptiveScaling: boolean;
    pollIntervalMs: number;
    maxConcurrency: number;
    auto1sCacheCleaner: boolean;
    autoTvPrewarm: boolean;
    autoGithubSync: boolean;
    pausedAgentIds: string[];
    updatedAt: string;
  };
  summary: {
    totalAgents: number;
    activeCount: number;
    standbyCount: number;
    pausedCount: number;
    liveMatchesCount: number;
    footballPollSec: number;
    trackerSessionsCount: number;
    trackerViewersCount: number;
    modeLabel: string;
    targets: {
      footballTarget: number;
      tvTarget: number;
      cacheTarget: number;
      modeLabel: string;
    };
    tv: {
      prewarmedChannelsCount: number;
      totalUnifiedChannels: number;
      healthySources: number;
      offlineSources: number;
      repositoriesReady: number;
      repositoriesTotal: number;
    };
    proxy: {
      hostProfilesCount: number;
      cookieHostsCount: number;
    };
    cacheSweeper: {
      evictedTvSessions: number;
      releasedCooldowns: number;
      expiredProxyProfiles: number;
      expiredCookies: number;
      purgedTrackerSessions: number;
      totalSweeps: number;
      lastSweepAt: string;
    };
  };
  agents: SwarmAgentRecord[];
  activityLogs?: AgentActivityLogEntry[];
  liveMatchOptions?: LiveMatchOption[];
}

interface AdminAgentSwarmPanelProps {
  adminToken: string;
}

type AgentFilter = 'all' | 'active' | 'standby' | 'paused' | 'football' | 'tv-proxy' | 'cache-geo';

export const AdminAgentSwarmPanel: React.FC<AdminAgentSwarmPanelProps> = ({ adminToken }) => {
  const [data, setData] = useState<AgentSwarmOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<AgentFilter>('all');
  const [search, setSearch] = useState('');
  const [focusMatchId, setFocusMatchId] = useState('auto');
  const [showLogs, setShowLogs] = useState(false);

  const [editingAgent, setEditingAgent] = useState<SwarmAgentRecord | null>(null);
  const [editRole, setEditRole] = useState('');
  const [editTarget, setEditTarget] = useState('auto');
  const [editPriority, setEditPriority] = useState<AgentPriority>('normal');
  const [editCaps, setEditCaps] = useState<AgentCapability[]>([]);

  const authHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  const fetchOverview = async () => {
    try {
      const res = await fetch('/api/admin/agents/overview', {
        headers: { Authorization: `Bearer ${adminToken}` },
        cache: 'no-store',
      });
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchOverview();
    const timer = window.setInterval(() => void fetchOverview(), 2500);
    return () => window.clearInterval(timer);
  }, [adminToken]);

  const updateConfig = async (patch: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/agents/config', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.overview) setData(json.overview);
        setNotice(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleAgent = async (agentId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/agents/${encodeURIComponent(agentId)}/toggle`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (res.ok) {
        const json = await res.json();
        if (json.overview) setData(json.overview);
        setNotice(`${json.agent?.codename || agentId} ${json.agent?.paused ? 'paused' : 'resumed'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (agent: SwarmAgentRecord) => {
    setEditingAgent(agent);
    setEditRole(agent.role);
    setEditTarget(agent.assignedTarget || 'auto');
    setEditPriority(agent.priority || 'normal');
    setEditCaps(agent.capabilities || []);
  };

  const saveAgentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgent) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/agents/${encodeURIComponent(editingAgent.id)}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          role: editRole.trim() || editingAgent.role,
          assignedTarget: editTarget,
          priority: editPriority,
          capabilities: editCaps,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.overview) setData(json.overview);
        setNotice(`Updated ${editingAgent.codename} (${editTarget === 'auto' ? 'Auto Pool' : 'Custom Target'})`);
        setEditingAgent(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const assignFootballScoutsToMatch = async (target: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/agents/assign', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ agentIds: [], target }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.overview) setData(json.overview);
        setNotice(
          target === 'auto'
            ? `Reset ${json.updatedCount ?? 36} Football Scouts back to Auto Adaptive Pool`
            : `Focused ${json.updatedCount ?? 36} Football Scouts on selected match`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const runImmediateSweep = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/agents/sweep-now', {
        method: 'POST',
        headers: authHeaders,
      });
      if (res.ok) {
        const json = await res.json();
        if (json.overview) setData(json.overview);
        setNotice(
          `Full sweep complete: warmed ${json.result?.liveMatchesWarmed ?? 0} live matches & ${json.result?.tvWarmed ?? 0} TV channels`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const flushCaches = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/agents/cache-flush', {
        method: 'POST',
        headers: authHeaders,
      });
      if (res.ok) {
        const json = await res.json();
        if (json.overview) setData(json.overview);
        setNotice(
          `Flushed ${json.result?.tvSessionsCleared ?? 0} TV sessions, ${json.result?.proxyProfilesCleared ?? 0} proxy profiles & ${json.result?.trackerSessionsCleared ?? 0} pitch sessions`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const matchLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of data?.liveMatchOptions || []) {
      map.set(m.id, m.label);
    }
    return map;
  }, [data?.liveMatchOptions]);

  const filteredAgents = useMemo(() => {
    if (!data?.agents) return [];
    const q = search.trim().toLowerCase();
    return data.agents.filter((a) => {
      if (filter === 'active' && a.status !== 'active') return false;
      if (filter === 'standby' && a.status !== 'standby') return false;
      if (filter === 'paused' && a.status !== 'paused') return false;
      if ((filter === 'football' || filter === 'tv-proxy' || filter === 'cache-geo') && a.squad !== filter) return false;
      if (q) {
        return (
          a.codename.toLowerCase().includes(q) ||
          a.role.toLowerCase().includes(q) ||
          a.currentWorkload.toLowerCase().includes(q) ||
          a.lastAction.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data?.agents, filter, search]);

  if (loading && !data) {
    return (
      <div className="rounded-xl border border-border bg-surface p-8 text-center text-xs text-muted-foreground">
        Initializing 50-Agent Autonomous Swarm…
      </div>
    );
  }

  if (!data) return null;

  const { config, summary } = data;
  const matchOptions = data.liveMatchOptions || [];
  const activityLogs = data.activityLogs || [];

  return (
    <div className="space-y-6">
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-xs font-semibold text-primary">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Top 4 KPI Tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border/80 bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>50-Agent Swarm</span>
            <Bot className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 font-heading text-2xl font-extrabold tabular-nums">
            {summary.activeCount} <span className="text-sm font-bold text-muted-foreground">/ {summary.totalAgents} Active</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {summary.standbyCount} standby · {summary.pausedCount} paused
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Real-Time Sync Rate</span>
            <Gauge className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-heading text-2xl font-extrabold tabular-nums">
            {config.pollIntervalMs / 1000}s Cadence
          </div>
          <div className="mt-1 truncate text-[11px] text-emerald-400">
            {summary.modeLabel}
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Instant TV &amp; Geo-Proxy</span>
            <Tv className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-heading text-2xl font-extrabold tabular-nums">
            {summary.tv.prewarmedChannelsCount} <span className="text-sm font-bold text-muted-foreground">Pre-Warmed</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {summary.tv.healthySources} healthy · {summary.proxy.hostProfilesCount} geo profiles
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>1s Auto Cache Sweeper</span>
            <Trash2 className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-heading text-2xl font-extrabold tabular-nums">
            {summary.cacheSweeper.totalSweeps.toLocaleString()} <span className="text-sm font-bold text-muted-foreground">Sweeps</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {summary.cacheSweeper.evictedTvSessions} evicted · {summary.cacheSweeper.releasedCooldowns} recovered
          </div>
        </div>
      </div>

      {/* Swarm Controls, Multi-Task Match Focus & Automation Policies */}
      <div className="rounded-xl border border-border/80 bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-base font-extrabold">Adaptive Multi-Tasking 50-Agent Orchestration</h2>
            <p className="text-xs text-muted-foreground">
              Each active scout executes concurrent pitch telemetry, stoppage sniper, tactical hydration &amp; logo discovery with zero-CPU standby.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLogs((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 text-xs font-bold text-foreground hover:border-primary/50"
            >
              <Terminal className="h-3.5 w-3.5 text-primary" />
              {showLogs ? 'Hide Live Log' : `Live Log (${activityLogs.length})`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runImmediateSweep()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              Sweep &amp; Pre-Warm Now
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void flushCaches()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 text-xs font-bold text-rose-400 hover:bg-rose-500/20 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Flush Runtime Caches
            </button>
          </div>
        </div>

        {/* Quick Focus All Scouts on Specific Match */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-surface-2 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            <Crosshair className="h-4 w-4 text-primary shrink-0" />
            <span>Quick Match Assignment (Football Scouts):</span>
          </div>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <select
              value={focusMatchId}
              onChange={(e) => setFocusMatchId(e.target.value)}
              className="h-8 max-w-xs flex-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium focus:border-primary focus:outline-none"
            >
              <option value="auto">Auto Adaptive Pool (All Live Matches)</option>
              {matchOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.clock}] {m.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void assignFootballScoutsToMatch(focusMatchId)}
              className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              Assign Scouts
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setFocusMatchId('auto');
                void assignFootballScoutsToMatch('auto');
              }}
              className="h-8 rounded-lg border border-border bg-surface px-2.5 text-xs font-bold text-muted-foreground hover:text-foreground disabled:opacity-60"
            >
              Reset Auto
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border/70 bg-surface-2 p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Agent Loop Interval
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[1000, 2000, 3000, 5000].map((ms) => (
                <button
                  key={ms}
                  type="button"
                  disabled={busy}
                  onClick={() => void updateConfig({ pollIntervalMs: ms }, `Agent loop interval set to ${ms / 1000}s`)}
                  className={`rounded-md px-2.5 py-1 text-xs font-bold ${
                    config.pollIntervalMs === ms
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-surface text-foreground hover:border-primary/50'
                  }`}
                >
                  {ms / 1000}s
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-surface-2 p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Parallel Worker Cap
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[4, 8, 12, 16].map((cap) => (
                <button
                  key={cap}
                  type="button"
                  disabled={busy}
                  onClick={() => void updateConfig({ maxConcurrency: cap }, `Parallel batch concurrency set to ${cap}`)}
                  className={`rounded-md px-2.5 py-1 text-xs font-bold tabular-nums ${
                    config.maxConcurrency === cap
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-surface text-foreground hover:border-primary/50'
                  }`}
                >
                  {cap}x
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-surface-2 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">Master Swarm</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void updateConfig({ enabled: !config.enabled }, `50-Agent Swarm ${!config.enabled ? 'enabled' : 'paused'}`)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  config.enabled ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                }`}
              >
                {config.enabled ? 'RUNNING' : 'PAUSED'}
              </button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">Adaptive Scaling</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void updateConfig({ adaptiveScaling: !config.adaptiveScaling }, `Adaptive scaling ${!config.adaptiveScaling ? 'enabled' : 'disabled'}`)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  config.adaptiveScaling ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40' : 'bg-surface text-muted-foreground border border-border'
                }`}
              >
                {config.adaptiveScaling ? 'AUTO' : 'FIXED 50'}
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-surface-2 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">1s Cache Cleaner</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void updateConfig({ auto1sCacheCleaner: !config.auto1sCacheCleaner }, `1s Cache Cleaner ${!config.auto1sCacheCleaner ? 'ON' : 'OFF'}`)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  config.auto1sCacheCleaner ? 'bg-emerald-500/20 text-emerald-400' : 'bg-surface text-muted-foreground'
                }`}
              >
                {config.auto1sCacheCleaner ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">TV Pre-Warm + GitHub</span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void updateConfig(
                    { autoTvPrewarm: !config.autoTvPrewarm, autoGithubSync: !config.autoTvPrewarm },
                    `TV Pre-Warm & GitHub Sync ${!config.autoTvPrewarm ? 'enabled' : 'disabled'}`
                  )
                }
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  config.autoTvPrewarm ? 'bg-emerald-500/20 text-emerald-400' : 'bg-surface text-muted-foreground'
                }`}
              >
                {config.autoTvPrewarm ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Live Multi-Task Swarm Log */}
        {showLogs && (
          <div className="rounded-xl border border-border/70 bg-background/70 p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <span>Live Multi-Task Swarm Activity</span>
              <span>{activityLogs.length} recent events</span>
            </div>
            <div className="max-h-48 space-y-1 overflow-y-auto no-scrollbar font-mono text-[11px]">
              {activityLogs.length === 0 ? (
                <div className="py-3 text-center text-muted-foreground">Waiting for next agent cycle…</div>
              ) : (
                activityLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between gap-2 rounded bg-surface/60 px-2.5 py-1">
                    <div className="min-w-0 truncate">
                      <span className="text-primary font-bold">{log.codename}</span>{' '}
                      <span className="text-foreground">{log.action}</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                      {log.durationMs}ms · {new Date(log.ts).toLocaleTimeString([], { hour12: false })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* All 50 Named Agents Grid */}
      <div className="rounded-xl border border-border/80 bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${data.agents.length})` },
                { id: 'active', label: `Active (${summary.activeCount})` },
                { id: 'standby', label: `Standby (${summary.standbyCount})` },
                { id: 'paused', label: `Paused (${summary.pausedCount})` },
                { id: 'football', label: 'Football Scouts (36)' },
                { id: 'tv-proxy', label: 'TV & Geo Guardians (10)' },
                { id: 'cache-geo', label: '1s Cache & Hygiene (4)' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  filter === f.id
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border bg-surface-2 text-muted-foreground hover:text-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search agent or task…"
              className="h-9 w-full rounded-lg border border-border bg-surface-2 pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredAgents.map((agent) => {
            const SquadIcon =
              agent.squad === 'football' ? Activity : agent.squad === 'tv-proxy' ? Shield : Cpu;
            const targetLabel =
              !agent.assignedTarget || agent.assignedTarget === 'auto'
                ? null
                : agent.assignedTarget === 'tv-all'
                ? 'TV Swarm'
                : agent.assignedTarget === 'cache-all'
                ? 'Cache Swarm'
                : matchLabelById.get(agent.assignedTarget) || `Match ${agent.assignedTarget.slice(0, 12)}`;

            return (
              <div
                key={agent.id}
                className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
                  agent.status === 'active'
                    ? 'border-emerald-500/35 bg-emerald-500/5'
                    : agent.status === 'paused'
                    ? 'border-rose-500/30 bg-rose-500/5 opacity-75'
                    : 'border-border/70 bg-surface-2/60'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-muted-foreground">
                        #{String(agent.slot).padStart(2, '0')}
                      </span>
                      <SquadIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <span className="truncate font-heading font-extrabold text-foreground">
                        {agent.codename}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                        agent.status === 'active'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : agent.status === 'paused'
                          ? 'bg-rose-500/20 text-rose-400'
                          : 'bg-surface text-muted-foreground border border-border'
                      }`}
                    >
                      {agent.status}
                    </span>
                  </div>

                  <div className="truncate text-[11px] font-semibold text-muted-foreground">{agent.role}</div>

                  {(targetLabel || agent.priority === 'high') && (
                    <div className="flex flex-wrap items-center gap-1">
                      {targetLabel && (
                        <span className="inline-flex items-center gap-1 truncate rounded bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold text-primary">
                          <Crosshair className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate max-w-[160px]">{targetLabel}</span>
                        </span>
                      )}
                      {agent.priority === 'high' && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-400">
                          HIGH
                        </span>
                      )}
                    </div>
                  )}

                  {agent.capabilities && agent.capabilities.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {agent.capabilities.slice(0, 3).map((cap) => (
                        <span
                          key={cap}
                          className="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 text-[9px] font-semibold text-muted-foreground"
                        >
                          {CAPABILITY_LABELS[cap] || cap}
                        </span>
                      ))}
                      {agent.capabilities.length > 3 && (
                        <span className="rounded border border-border/60 bg-background/60 px-1.5 py-0.5 text-[9px] font-bold text-muted-foreground">
                          +{agent.capabilities.length - 3}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="rounded-lg border border-border/50 bg-background/60 px-2 py-1.5 text-[10px]">
                    <div className="truncate font-semibold text-foreground">{agent.currentWorkload}</div>
                    <div className="truncate text-muted-foreground">{agent.lastAction}</div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2 text-[10px]">
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {agent.runs}r · {agent.multiTasksCount ?? 0}t · {agent.lastDurationMs}ms
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditModal(agent)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[10px] font-bold text-foreground hover:border-primary/60"
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void toggleAgent(agent.id)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold ${
                        agent.paused
                          ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                          : 'border border-border bg-surface text-muted-foreground hover:border-rose-400 hover:text-rose-400'
                      }`}
                    >
                      {agent.paused ? (
                        <>
                          <Play className="h-3 w-3" /> Resume
                        </>
                      ) : (
                        <>
                          <Pause className="h-3 w-3" /> Pause
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Edit & Assign Agent Modal */}
      {editingAgent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div>
                <h3 className="font-heading text-base font-extrabold">
                  Configure {editingAgent.codename} (#{String(editingAgent.slot).padStart(2, '0')})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Assign a specific live match or customize multi-task capabilities.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAgent(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void saveAgentEdit(e)} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="mb-1 block font-bold text-muted-foreground">Agent Role Title</label>
                <input
                  type="text"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-surface-2 px-3 text-xs focus:border-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-muted-foreground">Assigned Target</label>
                  <select
                    value={editTarget}
                    onChange={(e) => setEditTarget(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border bg-surface-2 px-2.5 text-xs focus:border-primary focus:outline-none"
                  >
                    <option value="auto">Auto Adaptive Pool</option>
                    <option value="tv-all">TV Pre-Warm &amp; Proxy Swarm</option>
                    <option value="cache-all">1s Cache Sweeper Swarm</option>
                    {matchOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        [{m.clock}] {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-muted-foreground">Execution Priority</label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as AgentPriority)}
                    className="h-9 w-full rounded-lg border border-border bg-surface-2 px-2.5 text-xs focus:border-primary focus:outline-none"
                  >
                    <option value="normal">Normal (Adaptive)</option>
                    <option value="high">High (Always Active)</option>
                    <option value="low">Low (Standby Overflow)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-bold text-muted-foreground">
                  Multi-Tasking Capabilities ({editCaps.length} selected)
                </label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {(Object.keys(CAPABILITY_LABELS) as AgentCapability[]).map((cap) => {
                    const checked = editCaps.includes(cap);
                    return (
                      <label
                        key={cap}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
                          checked
                            ? 'border-primary/50 bg-primary/10 text-primary'
                            : 'border-border bg-surface-2 text-muted-foreground'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setEditCaps((prev) =>
                              prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap]
                            );
                          }}
                          className="accent-primary"
                        />
                        <span className="truncate">{CAPABILITY_LABELS[cap]}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border/60 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingAgent(null)}
                  className="h-9 rounded-lg border border-border px-4 font-bold text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 rounded-lg bg-primary px-4 font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60"
                >
                  Save Agent Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

