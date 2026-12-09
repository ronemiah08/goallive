import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Tv,
  Upload,
  Wifi,
} from 'lucide-react';
import type {
  AdminAuditLog,
  ConsensusReport,
  Match,
  PlatformTelemetrySnapshot,
  StreamChannel,
} from '../../types/platform';

interface AdminCommandCenterProps {
  adminToken: string;
}

interface CommandCenterPayload {
  matches: Match[];
  reports: ConsensusReport[];
  channels: StreamChannel[];
  auditLogs: AdminAuditLog[];
  telemetry: PlatformTelemetrySnapshot;
  serverTime: string;
}

export const AdminCommandCenter: React.FC<AdminCommandCenterProps> = ({ adminToken }) => {
  const [data, setData] = useState<CommandCenterPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [auditFilter, setAuditFilter] = useState<string>('ALL');
  const [overrideTarget, setOverrideTarget] = useState<{
    matchId: string;
    homeScore: number;
    awayScore: number;
    minute: number;
  } | null>(null);

  const flash = (msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast(null), 4000);
  };

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/command-center', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) return;
      const payload = (await res.json()) as CommandCenterPayload;
      setData(payload);
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void fetchSnapshot();
    const poll = window.setInterval(() => {
      void fetchSnapshot();
    }, 6000);

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${proto}//${window.location.host}/ws/realtime`);
      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: 'subscribe', topics: ['scores', 'streams', 'admin'], adminToken }));
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'admin:audit' && msg.log) {
            setData((prev) =>
              prev ? { ...prev, auditLogs: [msg.log, ...prev.auditLogs].slice(0, 80) } : prev
            );
          } else if (msg.type === 'admin:telemetry' && msg.telemetry) {
            setData((prev) => (prev ? { ...prev, telemetry: msg.telemetry } : prev));
          } else if (msg.type === 'scores:update' && Array.isArray(msg.matches)) {
            setData((prev) =>
              prev ? { ...prev, matches: msg.matches, reports: msg.reports || prev.reports } : prev
            );
          } else if (msg.type === 'streams:failover' && msg.channel) {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    channels: prev.channels.map((c) => (c.id === msg.channelId ? msg.channel : c)),
                  }
                : prev
            );
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }

    return () => {
      window.clearInterval(poll);
      ws?.close();
    };
  }, [fetchSnapshot]);

  const forceResync = async (matchId?: string) => {
    setBusyAction(matchId || 'resync-all');
    try {
      const res = await fetch('/api/admin/consensus/resync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(matchId ? { matchId } : {}),
      });
      if (res.ok) {
        flash(matchId ? 'Force re-sync completed across all active score APIs.' : 'All live matches re-verified.');
        await fetchSnapshot();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const submitManualOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    setBusyAction(`override-${overrideTarget.matchId}`);
    try {
      const res = await fetch('/api/admin/consensus/override', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(overrideTarget),
      });
      if (res.ok) {
        flash('Manual score override applied and broadcast to live viewers.');
        setOverrideTarget(null);
        await fetchSnapshot();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const switchChannelSource = async (channelId: string, sourceId: string) => {
    setBusyAction(`switch-${sourceId}`);
    try {
      const res = await fetch('/api/admin/streams/switch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ channelId, sourceId }),
      });
      if (res.ok) {
        flash('Active CDN source hot-swapped for all connected players.');
        await fetchSnapshot();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const runDeadLinkCleaner = async () => {
    setBusyAction('dead-cleaner');
    try {
      const res = await fetch('/api/admin/streams/scan-dead', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const result = await res.json();
        flash(
          `Cleaner Bot scanned ${result.scanned} sources: ${result.healthySources} online, pruned ${result.removedDeadSources} dead backups.`
        );
        await fetchSnapshot();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const submitBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importText.trim()) return;
    setBusyAction('import');
    try {
      const res = await fetch('/api/admin/streams/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ rawText: importText }),
      });
      if (res.ok) {
        const result = await res.json();
        flash(
          `Imported ${result.addedSources} verified source(s) across ${result.addedChannels} new channel(s). Rejected ${result.rejected}.`
        );
        setImportText('');
        await fetchSnapshot();
      }
    } finally {
      setBusyAction(null);
    }
  };

  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#111B2E] p-8 text-center text-sm text-slate-300">
        Loading Autonomous Source Transparency Command Center...
      </div>
    );
  }

  const telemetry = data.telemetry;
  const filteredLogs = data.auditLogs.filter((l) => auditFilter === 'ALL' || l.category === auditFilter);

  return (
    <div className="space-y-6 text-slate-100">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white">Source Transparency & Verification Command Center</h2>
          <p className="mt-1 text-xs text-slate-400">
            Real-time multi-source football consensus audit, active CDN failover telemetry, and autonomous dead-link cleaner
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void forceResync()}
            className="min-h-[40px] flex items-center gap-2 rounded-xl bg-[#3B82F6] px-4 text-xs font-semibold text-white whitespace-nowrap hover:bg-blue-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'resync-all' ? 'animate-spin' : ''}`} />
            <span>Force Re-Sync All Scores</span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runDeadLinkCleaner()}
            className="min-h-[40px] flex items-center gap-2 rounded-xl bg-[#172338] border border-white/10 px-4 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#1E2E4A] disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5 text-[#22C55E]" />
            <span>{busyAction === 'dead-cleaner' ? 'Scanning...' : 'Run Dead-Link Cleaner Bot'}</span>
          </button>
        </div>
      </div>

      {statusToast && (
        <div className="flex items-center gap-2 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-2.5 text-xs font-medium text-[#22C55E]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusToast}</span>
        </div>
      )}

      {/* Top 4 Telemetry KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#111B2E] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Consensus Cycles</span>
            <ShieldCheck className="h-4 w-4 text-[#22C55E]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
            {telemetry.consensusCycles}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">4s autonomous truth verification</div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111B2E] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Stream Probe Cycles</span>
            <Tv className="h-4 w-4 text-[#3B82F6]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
            {telemetry.streamProbeCycles}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">10s HLS/DASH freshness validation</div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111B2E] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Cache Hit Ratio</span>
            <Database className="h-4 w-4 text-[#22C55E]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
            {telemetry.cacheHitRatioPct}%
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Backend: {telemetry.cacheBackend.toUpperCase()} · {telemetry.cacheEntries} keys
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#111B2E] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Live WS & Bandwidth</span>
            <Wifi className="h-4 w-4 text-[#3B82F6]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">
            {telemetry.estimatedBandwidthMbps} Mbps
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {telemetry.activeWsClients} WS sockets · {telemetry.activeWatchPartyUsers} in Watch Party
          </div>
        </div>
      </div>

      {/* SECTION 1: Live Score Verification Audit Matrix */}
      <section className="rounded-2xl border border-white/10 bg-[#111B2E] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">1. Live Score Verification Audit Matrix</h3>
            <p className="text-xs text-slate-400">
              Cross-verified proof across upstream score feeds before publishing to viewers
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-400">
            {data.reports.length} monitored fixtures
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-slate-400">
              <tr>
                <th className="py-2.5 pr-4">Match & Score</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Multi-Source Verification Proof</th>
                <th className="py-2.5 pr-4 text-right">Speed</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {data.reports.map((rep) => (
                <tr key={rep.matchId} className="hover:bg-[#172338]/50">
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-white">{rep.matchLabel}</div>
                    <div className="font-mono tabular-nums text-[#22C55E]">
                      {rep.winningScore.home} - {rep.winningScore.away} ({rep.winningMinute}')
                    </div>
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <span
                      className={`font-semibold ${
                        rep.status === 'VERIFIED_CONSENSUS'
                          ? 'text-[#22C55E]'
                          : rep.status === 'VAR_DISPUTED'
                          ? 'text-[#EF4444]'
                          : 'text-[#3B82F6]'
                      }`}
                    >
                      {rep.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-slate-300 max-w-md">
                    <div>{rep.proofSummary}</div>
                    {rep.votes.length > 0 && (
                      <div className="mt-1 text-[11px] text-slate-400">
                        {rep.votes
                          .map((v) => `${v.sourceName}: ${v.homeScore}-${v.awayScore} (${v.latencyMs}ms)`)
                          .join(' · ')}
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-300">
                    {rep.verificationTimeMs}ms
                  </td>
                  <td className="py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOverrideTarget({
                          matchId: rep.matchId,
                          homeScore: rep.winningScore.home,
                          awayScore: rep.winningScore.away,
                          minute: rep.winningMinute,
                        })
                      }
                      className="rounded-lg border border-white/10 bg-[#172338] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#3B82F6]"
                    >
                      Override
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === rep.matchId}
                      onClick={() => void forceResync(rep.matchId)}
                      className="rounded-lg bg-[#3B82F6] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      Re-Sync
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Inline Manual Score Override Editor */}
        {overrideTarget && (
          <form
            onSubmit={submitManualOverride}
            className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-[#3B82F6]/40 bg-[#0B1220] p-4"
          >
            <div>
              <label className="block text-[11px] text-slate-400">Home Score</label>
              <input
                type="number"
                min={0}
                max={30}
                value={overrideTarget.homeScore}
                onChange={(e) =>
                  setOverrideTarget({ ...overrideTarget, homeScore: Number(e.target.value) })
                }
                className="mt-1 w-20 rounded-lg border border-white/15 bg-[#111B2E] px-2.5 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400">Away Score</label>
              <input
                type="number"
                min={0}
                max={30}
                value={overrideTarget.awayScore}
                onChange={(e) =>
                  setOverrideTarget({ ...overrideTarget, awayScore: Number(e.target.value) })
                }
                className="mt-1 w-20 rounded-lg border border-white/15 bg-[#111B2E] px-2.5 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400">Minute</label>
              <input
                type="number"
                min={0}
                max={130}
                value={overrideTarget.minute}
                onChange={(e) =>
                  setOverrideTarget({ ...overrideTarget, minute: Number(e.target.value) })
                }
                className="mt-1 w-20 rounded-lg border border-white/15 bg-[#111B2E] px-2.5 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="min-h-[36px] rounded-lg bg-[#22C55E] px-4 text-xs font-semibold text-[#0B1220]"
            >
              Apply Override
            </button>
            <button
              type="button"
              onClick={() => setOverrideTarget(null)}
              className="min-h-[36px] rounded-lg bg-[#172338] px-3 text-xs text-slate-300"
            >
              Cancel
            </button>
          </form>
        )}
      </section>

      {/* SECTION 2: Live TV Stream Source & Failover Monitor + Bulk Importer */}
      <section className="rounded-2xl border border-white/10 bg-[#111B2E] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">2. Live TV Stream Source & Failover Monitor</h3>
            <p className="text-xs text-slate-400">
              Exact active upstream CDN powering every channel, live TTFB latency, and 1-click failover switching
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#22C55E]">
            {data.channels.length} channels tracked
          </span>
        </div>

        <div className="divide-y divide-white/10">
          {data.channels.map((ch) => {
            const active = ch.sources[ch.activeSourceIndex] || ch.sources[0];
            return (
              <div key={ch.id} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-bold tabular-nums text-[#3B82F6]">
                      CH {ch.number}
                    </span>
                    <span className="text-sm font-bold text-white">{ch.name}</span>
                    <span className="text-xs text-slate-400">
                      {ch.category} · {ch.viewers.toLocaleString()} viewers
                    </span>
                  </div>
                  {active && (
                    <div className="font-mono text-xs tabular-nums text-slate-300">
                      Active: <span className="text-[#22C55E] font-semibold">{active.label}</span> ·{' '}
                      {active.health.detectedResolution} · {active.health.ttfbMs}ms TTFB · Checked{' '}
                      {Math.max(1, Math.round((Date.now() - Date.parse(active.health.checkedAt)) / 1000))}s ago
                    </div>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
                  {ch.sources.map((src, idx) => {
                    const isActive = idx === ch.activeSourceIndex;
                    const healthy = src.health.state === 'ONLINE' || src.health.state === 'DEGRADED';
                    return (
                      <div
                        key={src.id}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                          isActive
                            ? 'border-[#22C55E]/60 bg-[#172338]'
                            : 'border-white/10 bg-[#0B1220]/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Server className={`h-3.5 w-3.5 shrink-0 ${healthy ? 'text-[#22C55E]' : 'text-[#EF4444]'}`} />
                            <span className="truncate font-semibold text-white">{src.label}</span>
                            <span className="font-mono text-[11px] uppercase text-slate-400">
                              {src.protocol}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
                            {src.cdnName} · {src.health.state} · {src.health.detectedResolution} ·{' '}
                            {src.health.ttfbMs}ms
                          </div>
                        </div>
                        {isActive ? (
                          <span className="shrink-0 font-mono text-[11px] font-bold text-[#22C55E]">
                            ACTIVE
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyAction === `switch-${src.id}`}
                            onClick={() => void switchChannelSource(ch.id, src.id)}
                            className="shrink-0 rounded-lg bg-[#3B82F6] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500"
                          >
                            Switch Here
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bulk .m3u / JSON Importer */}
        <form onSubmit={submitBulkImport} className="border-t border-white/10 pt-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
            <Upload className="h-4 w-4 text-[#3B82F6]" />
            <span>Bulk .m3u / JSON Stream Source Importer (Auto-Probed & SSRF Validated)</span>
          </div>
          <textarea
            rows={3}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={'#EXTINF:-1,Example Sports HD\nhttps://example-cdn.com/live/stream.m3u8'}
            className="w-full rounded-xl border border-white/10 bg-[#0B1220] p-3 font-mono text-xs text-slate-200 placeholder-slate-500 focus:border-[#3B82F6] focus:outline-none"
          />
          <div className="mt-2 flex justify-end">
            <button
              type="submit"
              disabled={busyAction === 'import' || !importText.trim()}
              className="min-h-[38px] rounded-xl bg-[#3B82F6] px-4 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {busyAction === 'import' ? 'Validating & Importing...' : 'Probe & Import Sources'}
            </button>
          </div>
        </form>
      </section>

      {/* SECTION 3 & 4: API Quota Analytics + Real-Time System Audit Timeline */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* API Quota & Latency Analytics */}
        <section className="rounded-2xl border border-white/10 bg-[#111B2E] p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white">3. API Quota & Latency Health</h3>
            <Activity className="h-4 w-4 text-[#22C55E]" />
          </div>

          <div className="space-y-3">
            {telemetry.apiQuotas.map((q) => {
              const pct = Math.min(100, Math.round((q.requestsUsed / Math.max(1, q.requestsLimit)) * 100));
              return (
                <div key={q.sourceId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{q.sourceName}</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      <span
                        className={
                          q.status === 'HEALTHY'
                            ? 'text-[#22C55E]'
                            : q.status === 'QUARANTINED'
                            ? 'text-[#EF4444]'
                            : 'text-amber-400'
                        }
                      >
                        {q.status}
                      </span>{' '}
                      · {q.avgLatencyMs}ms · {q.requestsUsed}/{q.requestsLimit}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B1220]">
                    <div
                      style={{ width: `${Math.max(4, pct)}%` }}
                      className={
                        q.status === 'QUARANTINED' ? 'h-full bg-[#EF4444]' : 'h-full bg-[#3B82F6]'
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Latency Time-Series Chart */}
          {telemetry.latencySeries.length > 1 && (
            <div className="pt-2">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                <span>Consensus Latency (Green) vs Stream TTFB (Blue)</span>
                <span className="font-mono tabular-nums">Last {telemetry.latencySeries.length} cycles</span>
              </div>
              <svg viewBox="0 0 420 110" className="w-full rounded-xl bg-[#0B1220] p-2">
                {(() => {
                  const maxVal = Math.max(
                    300,
                    ...telemetry.latencySeries.flatMap((p) => [p.consensusMs, p.streamTtfbMs])
                  );
                  const toPts = (selector: (p: { consensusMs: number; streamTtfbMs: number }) => number) =>
                    telemetry.latencySeries
                      .map((p, idx) => {
                        const x = (idx / Math.max(1, telemetry.latencySeries.length - 1)) * 400 + 10;
                        const y = 96 - (selector(p) / maxVal) * 82;
                        return `${x},${y}`;
                      })
                      .join(' ');
                  return (
                    <>
                      <polyline fill="none" stroke="#22C55E" strokeWidth="2.2" points={toPts((p) => p.consensusMs)} />
                      <polyline fill="none" stroke="#3B82F6" strokeWidth="2.2" points={toPts((p) => p.streamTtfbMs)} />
                    </>
                  );
                })()}
              </svg>
            </div>
          )}
        </section>

        {/* System Audit Timeline */}
        <section className="rounded-2xl border border-white/10 bg-[#111B2E] p-5 lg:col-span-6 flex flex-col">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-white">4. System Audit Timeline</h3>
            <div className="flex items-center gap-1">
              {['ALL', 'CONSENSUS', 'FAILOVER', 'DISCOVERY', 'ADMIN'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAuditFilter(cat)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                    auditFilter === cat ? 'bg-[#3B82F6] text-white' : 'bg-[#172338] text-slate-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-80 flex-1 divide-y divide-white/5 overflow-y-auto pr-1 text-xs">
            {filteredLogs.map((log) => (
              <div key={log.id} className="py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                    {log.severity === 'WARNING' || log.severity === 'CRITICAL' ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-[#EF4444]" />
                    ) : (
                      <Radio className="h-3.5 w-3.5 text-[#22C55E]" />
                    )}
                    {log.title}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-400">{log.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
