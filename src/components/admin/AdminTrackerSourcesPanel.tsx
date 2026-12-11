import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Code2,
  Copy,
  Gauge,
  Play,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Sliders,
  Zap,
} from 'lucide-react';

interface RankedSource {
  sourceId: string;
  name: string;
  rank: number;
  totalPolls: number;
  successPolls: number;
  errorPolls: number;
  avgLatencyMs: number;
  lastLatencyMs: number;
  lastMatchCount: number;
  lastLiveCount: number;
  goalWins: number;
  minuteWins: number;
  statusWins: number;
  freshnessWins: number;
  uptimePct: number;
  reliabilityScore: number;
  tier: 'ultra-fast' | 'primary' | 'secondary' | 'degraded';
  boost: number;
  disabled: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
}

interface SourceIntelligenceSummary {
  config: {
    fastPollIntervalSec: number;
    autoPrioritizeFastest: boolean;
    sourceBoosts: Record<string, number>;
    disabledSources: string[];
    allowIsraelInUefaCompetitions: boolean;
    updatedAt: string;
  };
  fastestSource: RankedSource | null;
  avgLatencyMs: number;
  totalGoalWins: number;
  totalMinuteWins: number;
  sources: RankedSource[];
}

interface TrackerOverview {
  config: {
    enabled: boolean;
    tickIntervalMs: number;
    showBallTrail: boolean;
    disabledMatchIds: string[];
    updatedAt: string;
  };
  stats: {
    liveMatchesCount: number;
    activeSessionsCount: number;
    totalViewers: number;
    activeSwarmAgents?: number;
    standbySwarmAgents?: number;
    totalSwarmAgents?: number;
  };
  activeMatches: Array<{
    id: string;
    league_name: string;
    home_name: string;
    away_name: string;
    home_score: number | null;
    away_score: number | null;
    clock_display: string;
    status_short: string;
    added_time?: number | null;
    viewers: number;
    disabled: boolean;
    source: string;
    activeFeeds?: string[];
    latestAction?: string | null;
  }>;
  ingestEndpointTemplate: string;
}

interface AdminTrackerSourcesPanelProps {
  adminToken: string;
}

export const AdminTrackerSourcesPanel: React.FC<AdminTrackerSourcesPanelProps> = ({ adminToken }) => {
  const [intel, setIntel] = useState<SourceIntelligenceSummary | null>(null);
  const [tracker, setTracker] = useState<TrackerOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Live Event Push / Test form
  const [selectedMatchId, setSelectedMatchId] = useState('');
  const [eventType, setEventType] = useState('goal');
  const [eventSide, setEventSide] = useState<'home' | 'away' | 'neutral'>('home');
  const [eventPlayer, setEventPlayer] = useState('');

  // External Telemetry JSON test payload
  const [ingestJson, setIngestJson] = useState(
    JSON.stringify(
      {
        ball: { x: 78, y: 46 },
        possessionSide: 'home',
        event: { type: 'dangerous_attack', side: 'home', player: 'Forward #9' },
      },
      null,
      2
    )
  );
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  const authHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  const fetchAll = async () => {
    try {
      const [iRes, tRes] = await Promise.all([
        fetch('/api/admin/sources/intelligence', { headers: { Authorization: `Bearer ${adminToken}` } }),
        fetch('/api/admin/tracker/overview', { headers: { Authorization: `Bearer ${adminToken}` } }),
      ]);
      if (iRes.ok) setIntel(await iRes.json());
      if (tRes.ok) {
        const tData: TrackerOverview = await tRes.json();
        setTracker(tData);
        if (!selectedMatchId && tData.activeMatches.length > 0) {
          setSelectedMatchId(tData.activeMatches[0].id);
        }
      }
    } catch {
      // Ignore transient network error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAll();
    const timer = window.setInterval(() => void fetchAll(), 6000);
    return () => window.clearInterval(timer);
  }, [adminToken]);

  const updateSourceConfig = async (patch: Record<string, unknown>, noticeText: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/sources/intelligence', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.summary) setIntel(data.summary);
        setMessage(noticeText);
      }
    } finally {
      setBusy(false);
    }
  };

  const boostSource = async (sourceId: string, delta: number) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/sources/boost', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ sourceId, delta }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.summary) setIntel(data.summary);
        setMessage(`Updated priority for ${sourceId}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleSourceDisabled = async (sourceId: string) => {
    if (!intel) return;
    const current = new Set(intel.config.disabledSources);
    if (current.has(sourceId)) current.delete(sourceId);
    else current.add(sourceId);
    await updateSourceConfig({ disabledSources: Array.from(current) }, `Toggled source ${sourceId}`);
  };

  const forceFastSyncNow = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/sources/sync-now', {
        method: 'POST',
        headers: authHeaders,
      });
      if (res.ok) {
        const data = await res.json();
        if (data.summary) setIntel(data.summary);
        setMessage(`Turbo live sync completed (${data.liveCount} live / ${data.totalMatches} total matches)`);
        void fetchAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const updateTrackerConfig = async (patch: Record<string, unknown>, noticeText: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/tracker/config', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.overview) setTracker(data.overview);
        setMessage(noticeText);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleMatchTrackerDisabled = async (matchId: string) => {
    if (!tracker) return;
    const next = new Set(tracker.config.disabledMatchIds);
    if (next.has(matchId)) next.delete(matchId);
    else next.add(matchId);
    await updateTrackerConfig({ disabledMatchIds: Array.from(next) }, `Updated tracker visibility for match`);
  };

  const pushPitchEvent = async () => {
    if (!selectedMatchId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/tracker/event/${encodeURIComponent(selectedMatchId)}`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          type: eventType,
          side: eventSide,
          player: eventPlayer.trim() || undefined,
        }),
      });
      if (res.ok) {
        setMessage(`Live pitch event (${eventType.toUpperCase()}) broadcasted to viewers`);
        void fetchAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const pushExternalTelemetryTest = async () => {
    if (!selectedMatchId) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(ingestJson);
      const res = await fetch(`/api/admin/tracker/ingest/${encodeURIComponent(selectedMatchId)}`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(parsed),
      });
      if (res.ok) {
        setMessage('External telemetry frame ingested & streaming live on pitch for 12s');
        void fetchAll();
      } else {
        setMessage('Failed to ingest telemetry frame (check match ID)');
      }
    } catch {
      setMessage('Invalid JSON payload in External Telemetry box');
    } finally {
      setBusy(false);
    }
  };

  const copyIngestUrl = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const sample = `${origin}/api/admin/tracker/ingest/${selectedMatchId || ':matchId'}`;
    void navigator.clipboard?.writeText(sample);
    setCopiedEndpoint(true);
    setTimeout(() => setCopiedEndpoint(false), 2000);
  };

  if (loading && !intel && !tracker) {
    return (
      <div className="rounded-xl border border-border bg-surface p-8 text-center text-xs text-muted-foreground">
        Loading Live Ball Tracker & Source Intelligence…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-xs font-semibold text-primary">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
          <button type="button" onClick={() => setMessage(null)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border/80 bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Fastest Live Source</span>
            <Zap className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 truncate font-heading text-lg font-extrabold text-foreground">
            {intel?.fastestSource?.name || 'Auto-Ranking…'}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            Score {intel?.fastestSource?.reliabilityScore ?? 0}/100 · {intel?.fastestSource?.avgLatencyMs ?? 0}ms avg
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Turbo Live Poll Rate</span>
            <Gauge className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-heading text-2xl font-extrabold tabular-nums">
            Every {intel?.config.fastPollIntervalSec ?? 1}s
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {intel?.totalGoalWins ?? 0} goal leads · {intel?.totalMinuteWins ?? 0} clock leads
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Live Tracked Matches</span>
            <Radio className="h-4 w-4 text-live" />
          </div>
          <div className="mt-2 font-heading text-2xl font-extrabold tabular-nums">
            {tracker?.stats.liveMatchesCount ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {tracker?.stats.activeSwarmAgents ?? 0} swarm agents · {tracker?.stats.activeSessionsCount ?? 0} warmed pitches · {tracker?.stats.totalViewers ?? 0} viewers
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-surface p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Tracker Engine Status</span>
            <Activity className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-heading text-xl font-extrabold">
            {tracker?.config.enabled ? (
              <span className="text-emerald-400">ACTIVE ({tracker.config.tickIntervalMs}ms)</span>
            ) : (
              <span className="text-rose-400">PAUSED</span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            Real-data + External Telemetry Ready
          </div>
        </div>
      </div>

      {/* SECTION 1: REAL-TIME SOURCE SPEED LEADERBOARD & POLLING ENGINE */}
      <div className="rounded-xl border border-border/80 bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-base font-extrabold">Real-Time Source Speed Ranking & Sync Engine</h2>
            <p className="text-xs text-muted-foreground">
              Automatically benchmarks every football feed by response latency, uptime, and first-to-report goals/minutes — ranking the fastest clean sources at #1.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void forceFastSyncNow()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            Turbo Sync Now
          </button>
        </div>

        {/* Speed & Filter Controls */}
        {intel && (
          <div className="grid gap-3 rounded-xl border border-border/70 bg-surface-2/60 p-3.5 md:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Live Polling Interval ({intel.config.fastPollIntervalSec}s)
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {[1, 2, 3, 5, 10].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void updateSourceConfig({ fastPollIntervalSec: sec }, `Turbo live polling set to every ${sec} second${sec === 1 ? '' : 's'}`)
                    }
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      intel.config.fastPollIntervalSec === sec
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border bg-surface text-foreground hover:border-primary/50'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/60 bg-surface px-3 py-2">
              <div>
                <div className="text-xs font-bold">Auto-Prioritize Fastest</div>
                <div className="text-[11px] text-muted-foreground">Dynamically promote lowest-lag feeds</div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void updateSourceConfig(
                    { autoPrioritizeFastest: !intel.config.autoPrioritizeFastest },
                    `Auto-prioritize ${!intel.config.autoPrioritizeFastest ? 'enabled' : 'disabled'}`
                  )
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  intel.config.autoPrioritizeFastest
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                    : 'bg-surface-2 text-muted-foreground border border-border'
                }`}
              >
                {intel.config.autoPrioritizeFastest ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/60 bg-surface px-3 py-2">
              <div className="pr-2">
                <div className="flex items-center gap-1 text-xs font-bold">
                  <Shield className="h-3.5 w-3.5 text-amber-400" />
                  <span>UEFA Cross-Club Filter</span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Israel domestic leagues stay blocked. Allow UEFA fixtures with major clubs (e.g. Juventus)?
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void updateSourceConfig(
                    { allowIsraelInUefaCompetitions: !intel.config.allowIsraelInUefaCompetitions },
                    !intel.config.allowIsraelInUefaCompetitions
                      ? 'UEFA cross-club fixtures allowed (domestic Israel remains blocked)'
                      : 'Strict Israel club block active across all competitions'
                  )
                }
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  intel.config.allowIsraelInUefaCompetitions
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                    : 'bg-surface-2 text-muted-foreground border border-border'
                }`}
              >
                {intel.config.allowIsraelInUefaCompetitions ? 'UEFA ON' : 'BLOCKED'}
              </button>
            </div>
          </div>
        )}

        {/* Ranked Sources Table */}
        <div className="overflow-x-auto rounded-xl border border-border/70">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="bg-surface-2 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Rank</th>
                <th className="px-3 py-2.5">Source</th>
                <th className="px-3 py-2.5">Tier</th>
                <th className="px-3 py-2.5 text-right">Score</th>
                <th className="px-3 py-2.5 text-right">Avg Latency</th>
                <th className="px-3 py-2.5 text-right">Uptime</th>
                <th className="px-3 py-2.5 text-right">Speed Wins</th>
                <th className="px-3 py-2.5 text-right">Live / Total</th>
                <th className="px-3 py-2.5 text-right">Priority & State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {(intel?.sources || []).map((s) => (
                <tr key={s.sourceId} className={s.disabled ? 'opacity-55' : ''}>
                  <td className="px-3 py-2.5 font-heading font-extrabold tabular-nums">#{s.rank}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-foreground">{s.name}</div>
                    <div className="font-mono text-[10px] text-muted-foreground">{s.sourceId}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        s.tier === 'ultra-fast'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : s.tier === 'primary'
                          ? 'bg-sky-500/15 text-sky-400'
                          : s.tier === 'secondary'
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {s.tier}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-heading font-extrabold tabular-nums">
                    {s.reliabilityScore}
                    {s.boost !== 0 && (
                      <span className={`ml-1 text-[10px] ${s.boost > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        ({s.boost > 0 ? `+${s.boost}` : s.boost})
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{s.avgLatencyMs}ms</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{s.uptimePct}%</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    <span className="font-bold text-primary">{s.goalWins}G</span>
                    <span className="mx-1 text-muted-foreground">/</span>
                    <span>{s.minuteWins}M</span>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    <span className="font-bold text-live">{s.lastLiveCount}</span> / {s.lastMatchCount}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void boostSource(s.sourceId, 5)}
                        title="Boost source priority (+5)"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface-2 hover:border-emerald-400 hover:text-emerald-400"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void boostSource(s.sourceId, -5)}
                        title="Lower source priority (-5)"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface-2 hover:border-rose-400 hover:text-rose-400"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleSourceDisabled(s.sourceId)}
                        className={`rounded-md px-2 py-1 text-[10px] font-bold ${
                          s.disabled
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                            : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {s.disabled ? 'OFF' : 'ON'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 2: LIVE BALL TRACKING ENGINE CONTROLS */}
      {tracker && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Global Engine Settings & Active Tracked Matches */}
          <div className="rounded-xl border border-border/80 bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-primary" />
                <h2 className="font-heading text-base font-extrabold">2D Live Pitch & Ball Tracker Controls</h2>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void updateTrackerConfig(
                    { enabled: !tracker.config.enabled },
                    `Live Ball Tracker ${!tracker.config.enabled ? 'enabled' : 'disabled'} globally`
                  )
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  tracker.config.enabled
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                    : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                }`}
              >
                {tracker.config.enabled ? 'Tracker ON' : 'Tracker OFF'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-border/60 bg-surface-2 p-3">
                <div className="text-[11px] font-semibold text-muted-foreground">Real-API Sync Rate</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[1000, 2000, 3000, 5000].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      disabled={busy}
                      onClick={() => void updateTrackerConfig({ tickIntervalMs: ms }, `Pitch sync rate set to ${ms}ms`)}
                      className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                        tracker.config.tickIntervalMs === ms
                          ? 'bg-primary text-primary-foreground'
                          : 'border border-border bg-surface text-foreground'
                      }`}
                    >
                      {ms / 1000}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-border/60 bg-surface-2 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Event Path Line</span>
                  <button
                    type="button"
                    onClick={() =>
                      void updateTrackerConfig(
                        { showBallTrail: !tracker.config.showBallTrail },
                        `Event path line ${!tracker.config.showBallTrail ? 'enabled' : 'disabled'}`
                      )
                    }
                    className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                      tracker.config.showBallTrail ? 'bg-emerald-500/20 text-emerald-400' : 'bg-surface text-muted-foreground'
                    }`}
                  >
                    {tracker.config.showBallTrail ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="text-[10px] text-muted-foreground">
                  100% real API events (ESPN + 365Scores + LiveScore)
                </div>
              </div>
            </div>

            {/* Active Live Matches Table */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-muted-foreground">Live Matches on Tracker ({tracker.activeMatches.length})</div>
              <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                {tracker.activeMatches.length === 0 ? (
                  <div className="rounded-lg border border-border/60 bg-surface-2 p-4 text-center text-xs text-muted-foreground">
                    No matches currently live. Tracker auto-activates when matches kick off.
                  </div>
                ) : (
                  tracker.activeMatches.map((m) => (
                    <div
                      key={m.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                        selectedMatchId === m.id ? 'border-primary/60 bg-primary/5' : 'border-border/60 bg-surface-2/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedMatchId(m.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate font-bold text-foreground">
                          {m.home_name} {m.home_score ?? 0}-{m.away_score ?? 0} {m.away_name}
                        </div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {m.league_name} · {m.clock_display}
                          {m.added_time ? ` (+${m.added_time}')` : ''} · {m.viewers} viewers · {m.source}
                        </div>
                        {(m.activeFeeds && m.activeFeeds.length > 0) || m.latestAction ? (
                          <div className="mt-0.5 truncate text-[10px] text-emerald-400">
                            {m.activeFeeds && m.activeFeeds.length > 0 ? `[${m.activeFeeds.join(', ')}] ` : ''}
                            {m.latestAction || ''}
                          </div>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleMatchTrackerDisabled(m.id)}
                        className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-bold ${
                          m.disabled
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                            : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {m.disabled ? 'Hidden' : 'Live'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Live Event Broadcaster & Pluggable External Telemetry Ingestion API */}
          <div className="space-y-4">
            {/* Live Event Trigger */}
            <div className="rounded-xl border border-border/80 bg-surface p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Send className="h-4 w-4 text-primary" />
                <h3 className="font-heading text-sm font-extrabold">Broadcast Live Pitch Event</h3>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-muted-foreground">Target Match</label>
                  <select
                    value={selectedMatchId}
                    onChange={(e) => setSelectedMatchId(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-border bg-surface-2 px-2.5 text-xs font-semibold text-foreground"
                  >
                    {tracker.activeMatches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.home_name} vs {m.away_name} ({m.clock_display})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Event Type</label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-border bg-surface-2 px-2.5 text-xs font-semibold text-foreground"
                  >
                    <option value="goal">GOAL!</option>
                    <option value="dangerous_attack">Dangerous Attack</option>
                    <option value="attack">Attack</option>
                    <option value="ball_safe">Ball Safe</option>
                    <option value="shot">Shot on Target</option>
                    <option value="corner">Corner Kick</option>
                    <option value="free_kick">Free Kick</option>
                    <option value="yellow_card">Yellow Card</option>
                    <option value="red_card">Red Card</option>
                    <option value="var">VAR Review</option>
                    <option value="injury_time">Injury Time</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Team Side</label>
                  <select
                    value={eventSide}
                    onChange={(e) => setEventSide(e.target.value as 'home' | 'away' | 'neutral')}
                    className="mt-1 h-9 w-full rounded-lg border border-border bg-surface-2 px-2.5 text-xs font-semibold text-foreground"
                  >
                    <option value="home">Home Team</option>
                    <option value="away">Away Team</option>
                    <option value="neutral">Neutral / Official</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-muted-foreground">Player Name (Optional)</label>
                  <input
                    type="text"
                    value={eventPlayer}
                    onChange={(e) => setEventPlayer(e.target.value)}
                    placeholder="e.g. J. Gorenc-Stankovic"
                    className="mt-1 h-9 w-full rounded-lg border border-border bg-surface-2 px-3 text-xs text-foreground"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={busy || !selectedMatchId}
                onClick={() => void pushPitchEvent()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                Trigger Event on Pitch
              </button>
            </div>

            {/* External Telemetry Ingestion API (Future Provider Integration) */}
            <div className="rounded-xl border border-border/80 bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-sky-400" />
                  <h3 className="font-heading text-sm font-extrabold">External Telemetry Feed API (Ready for Future Integration)</h3>
                </div>
                <button
                  type="button"
                  onClick={copyIngestUrl}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-[11px] font-semibold hover:border-primary/50"
                >
                  <Copy className="h-3 w-3" />
                  {copiedEndpoint ? 'Copied!' : 'Copy POST URL'}
                </button>
              </div>
              <div className="rounded-lg border border-border/60 bg-surface-2 px-3 py-2 font-mono text-[11px] text-primary break-all">
                POST /api/admin/tracker/ingest/{selectedMatchId || ':matchId'}
              </div>
              <textarea
                rows={6}
                value={ingestJson}
                onChange={(e) => setIngestJson(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface-2 p-2.5 font-mono text-[11px] text-foreground"
              />
              <button
                type="button"
                disabled={busy || !selectedMatchId}
                onClick={() => void pushExternalTelemetryTest()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-500/50 bg-sky-500/15 px-3.5 text-xs font-bold text-sky-400 hover:bg-sky-500/25 disabled:opacity-50"
              >
                <Zap className="h-3.5 w-3.5" />
                Test Ingest Coordinate Frame
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
