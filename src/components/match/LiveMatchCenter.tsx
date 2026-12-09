import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  BellOff,
  CheckCircle2,
  Eye,
  EyeOff,
  MessageSquare,
  Radio,
  Send,
  ShieldCheck,
  Tv,
  Users,
} from 'lucide-react';
import { SEED_MATCHES } from '../../data/seedSources';
import type {
  Match,
  TacticalPlayer,
  WatchPartyMessage,
  WatchPartyPoll,
  WatchPartyReaction,
} from '../../types/platform';
import { UniversalLivePlayer } from '../player/UniversalLivePlayer';

interface LiveMatchCenterProps {
  matchId?: string;
  initialMatch?: Match;
}

type MatchTab = 'overview' | 'lineups' | 'stats' | 'h2h' | 'standings';

const REACTION_EMOJIS = ['⚽', '🔥', '👏', '😱', '🏆', '🟥', '⚡', '❤️'];

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export const LiveMatchCenter: React.FC<LiveMatchCenterProps> = ({ matchId, initialMatch }) => {
  const [matches, setMatches] = useState<Match[]>(SEED_MATCHES);
  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    matchId || initialMatch?.id || SEED_MATCHES[0].id
  );
  const [activeTab, setActiveTab] = useState<MatchTab>('overview');
  const [spoilerShield, setSpoilerShield] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [showLivePlayer, setShowLivePlayer] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<TacticalPlayer | null>(null);

  // Real-time WebSocket Watch Party state
  const [wsConnected, setWsConnected] = useState(false);
  const [partyOnline, setPartyOnline] = useState(1);
  const [partyMessages, setPartyMessages] = useState<WatchPartyMessage[]>([]);
  const [partyPoll, setPartyPoll] = useState<WatchPartyPoll | null>(null);
  const [votedOptionId, setVotedOptionId] = useState<string | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<Array<WatchPartyReaction & { leftPct: number }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [userName, setUserName] = useState(() => {
    try {
      return localStorage.getItem('goallive_party_name') || 'MatchFan';
    } catch {
      return 'MatchFan';
    }
  });
  const wsRef = useRef<WebSocket | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const match = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) || initialMatch || matches[0],
    [matches, selectedMatchId, initialMatch]
  );

  // Sync matchId prop changes
  useEffect(() => {
    if (matchId) setSelectedMatchId(matchId);
  }, [matchId]);

  // Initial REST snapshot for instant render before WS frame arrives
  useEffect(() => {
    let mounted = true;
    void fetch('/api/platform/matches')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (mounted && Array.isArray(d?.matches) && d.matches.length > 0) {
          setMatches(d.matches);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Live WebSocket connection for Consensus Scores + Watch Party room
  useEffect(() => {
    if (!match?.id) return;
    let active = true;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/realtime`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'subscribe', topics: ['scores', 'streams'] }));
        ws.send(JSON.stringify({ type: 'party:join', roomId: match.id, userName }));
      };

      ws.onmessage = (evt) => {
        if (!active) return;
        try {
          const payload = JSON.parse(evt.data);
          if ((payload.type === 'scores:snapshot' || payload.type === 'scores:update') && Array.isArray(payload.matches) && payload.matches.length > 0) {
            setMatches(payload.matches);
          } else if (payload.type === 'party:snapshot' && payload.snapshot) {
            setPartyOnline(payload.snapshot.onlineCount || 1);
            setPartyMessages(payload.snapshot.messages || []);
            setPartyPoll(payload.snapshot.poll || null);
          } else if (payload.type === 'party:message' && payload.message) {
            setPartyMessages((prev) => {
              if (prev.some((m) => m.id === payload.message.id)) return prev;
              return [...prev.slice(-80), payload.message];
            });
          } else if (payload.type === 'party:presence' && payload.roomId === match.id) {
            setPartyOnline(payload.onlineCount || 1);
          } else if (payload.type === 'party:poll' && payload.poll) {
            setPartyPoll(payload.poll);
          } else if (payload.type === 'party:reaction' && payload.reaction) {
            const item = {
              ...payload.reaction,
              leftPct: 12 + Math.floor(Math.random() * 76),
            };
            setFloatingReactions((prev) => [...prev.slice(-14), item]);
            window.setTimeout(() => {
              setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
            }, 2400);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connect, 2500);
      };
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [match?.id, userName]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [partyMessages.length]);

  // Dynamic SportsEvent JSON-LD Structured Data & OpenGraph Meta Tags (SEO)
  useEffect(() => {
    if (!match) return;
    const title = `${match.homeTeam.name} vs ${match.awayTeam.name} Live Score & Stream — GoalLive`;
    const desc = `Follow verified live score (${match.homeScore}-${match.awayScore}), AI momentum analytics, 2D pitch radar, lineups, and HD broadcast for ${match.homeTeam.name} vs ${match.awayTeam.name}.`;
    document.title = title;
    upsertMeta('name', 'description', desc);
    upsertMeta('property', 'og:type', 'website');
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', desc);
    upsertMeta('property', 'og:url', window.location.origin + window.location.pathname);
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', desc);

    const ldId = 'goallive-sports-event-jsonld';
    let script = document.getElementById(ldId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = ldId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'SportsEvent',
      name: `${match.homeTeam.name} vs ${match.awayTeam.name}`,
      sport: 'Soccer',
      startDate: match.kickoffIso,
      eventStatus:
        match.status === 'POSTPONED'
          ? 'https://schema.org/EventPostponed'
          : 'https://schema.org/EventScheduled',
      location: {
        '@type': 'Place',
        name: match.venue,
      },
      homeTeam: {
        '@type': 'SportsTeam',
        name: match.homeTeam.name,
      },
      awayTeam: {
        '@type': 'SportsTeam',
        name: match.awayTeam.name,
      },
      description: desc,
    };
    script.textContent = JSON.stringify(schema);
  }, [match]);

  const sendChatMessage = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const text = chatInput.trim();
      if (!text || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
      wsRef.current.send(
        JSON.stringify({
          type: 'party:message',
          clientMsgId: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text,
        })
      );
      setChatInput('');
    },
    [chatInput]
  );

  const sendReaction = useCallback((emoji: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'party:reaction', emoji }));
  }, []);

  const votePoll = useCallback((optionId: string) => {
    if (votedOptionId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setVotedOptionId(optionId);
    wsRef.current.send(JSON.stringify({ type: 'party:poll_vote', optionId }));
  }, [votedOptionId]);

  const togglePushAlerts = useCallback(async () => {
    if (pushEnabled) {
      setPushEnabled(false);
      return;
    }
    if ('Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        setPushEnabled(perm === 'granted');
        return;
      } catch {
        // fallback toggle
      }
    }
    setPushEnabled(true);
  }, [pushEnabled]);

  if (!match) return null;

  const latestMomentum = match.momentum[match.momentum.length - 1] || {
    homeWinProb: 45,
    drawProb: 25,
    awayWinProb: 30,
  };

  const statRows: Array<{ label: string; values: [number, number]; suffix?: string }> = [
    { label: 'Possession', values: match.stats.possession, suffix: '%' },
    { label: 'Expected Goals (xG)', values: match.stats.expectedGoals },
    { label: 'Total Shots', values: match.stats.shotsTotal },
    { label: 'Shots on Target', values: match.stats.shotsOnTarget },
    { label: 'Big Chances', values: match.stats.bigChances },
    { label: 'Pass Accuracy', values: match.stats.passAccuracy, suffix: '%' },
    { label: 'Corners', values: match.stats.corners },
    { label: 'Goalkeeper Saves', values: match.stats.saves },
    { label: 'Fouls Committed', values: match.stats.fouls },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 text-slate-100">
      {/* Match Selector Strip when multiple verified live fixtures exist */}
      {matches.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {matches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedMatchId(m.id)}
              className={`min-h-[42px] shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-xs font-medium transition-colors ${
                m.id === match.id
                  ? 'border-[#3B82F6] bg-[#172338] text-white'
                  : 'border-white/10 bg-[#111B2E]/85 text-slate-300 hover:bg-[#172338]'
              }`}
            >
              <span>{m.homeTeam.shortName}</span>
              <span className="mx-2 font-mono font-bold tabular-nums text-[#22C55E]">
                {spoilerShield ? '• - •' : `${m.homeScore} - ${m.awayScore}`}
              </span>
              <span>{m.awayTeam.shortName}</span>
              <span className="ml-2 font-mono text-[11px] text-slate-400">{m.minute}'</span>
            </button>
          ))}
        </div>
      )}

      {/* Flagship Match Scoreboard Header */}
      <section className="rounded-2xl border border-white/10 bg-[#111B2E]/85 p-5 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-white">{match.league}</span>
            <span aria-hidden="true">·</span>
            <span>{match.venue}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 text-[#22C55E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              {match.consensus.status === 'VERIFIED_CONSENSUS'
                ? `${match.consensus.agreedSources}/${match.consensus.totalSources} Sources Verified (${match.consensus.verificationTimeMs}ms)`
                : match.consensus.status}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSpoilerShield((s) => !s)}
              className={`min-h-[40px] flex items-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                spoilerShield
                  ? 'bg-[#3B82F6] text-white'
                  : 'bg-[#172338] text-slate-200 hover:text-white'
              }`}
            >
              {spoilerShield ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              <span>{spoilerShield ? 'Spoiler Shield On' : 'Spoiler Shield'}</span>
            </button>

            <button
              type="button"
              onClick={() => void togglePushAlerts()}
              className={`min-h-[40px] flex items-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                pushEnabled
                  ? 'bg-[#22C55E] text-[#0B1220] font-semibold'
                  : 'bg-[#172338] text-slate-200 hover:text-white'
              }`}
            >
              {pushEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              <span>{pushEnabled ? 'Alerts Active' : 'Goal Alerts'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLivePlayer((v) => !v)}
              className="min-h-[40px] flex items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 text-xs font-semibold text-[#0B1220] whitespace-nowrap hover:bg-emerald-400"
            >
              <Tv className="h-4 w-4" />
              <span>{showLivePlayer ? 'Hide Stream' : 'Watch Live TV'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 items-center gap-4 py-6">
          <div className="text-right">
            <div className="text-lg sm:text-2xl font-bold text-white">{match.homeTeam.name}</div>
            <div className="mt-1 text-xs text-slate-400">
              {match.lineups.home.formation} · xG {match.stats.expectedGoals[0].toFixed(2)}
            </div>
          </div>

          <div className="text-center">
            <div
              className={`font-mono text-3xl sm:text-5xl font-bold tabular-nums tracking-tight text-white transition-all ${
                spoilerShield ? 'blur-md select-none' : ''
              }`}
            >
              {match.homeScore} — {match.awayScore}
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-[#22C55E]">
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              <span>
                {match.status} · {match.minute}'
              </span>
            </div>
          </div>

          <div className="text-left">
            <div className="text-lg sm:text-2xl font-bold text-white">{match.awayTeam.name}</div>
            <div className="mt-1 text-xs text-slate-400">
              {match.lineups.away.formation} · xG {match.stats.expectedGoals[1].toFixed(2)}
            </div>
          </div>
        </div>

        {/* AI Win Probability Bar */}
        <div className="pt-2">
          <div className="mb-1.5 flex items-center justify-between text-xs text-slate-300">
            <span className="font-medium">
              {match.homeTeam.shortName} Win <strong className="font-mono tabular-nums text-[#22C55E]">{latestMomentum.homeWinProb}%</strong>
            </span>
            <span className="text-slate-400">
              Draw <strong className="font-mono tabular-nums text-slate-200">{latestMomentum.drawProb}%</strong>
            </span>
            <span className="font-medium">
              {match.awayTeam.shortName} Win <strong className="font-mono tabular-nums text-[#3B82F6]">{latestMomentum.awayWinProb}%</strong>
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#0B1220]">
            <div style={{ width: `${latestMomentum.homeWinProb}%` }} className="bg-[#22C55E] transition-all duration-500" />
            <div style={{ width: `${latestMomentum.drawProb}%` }} className="bg-slate-500 transition-all duration-500" />
            <div style={{ width: `${latestMomentum.awayWinProb}%` }} className="bg-[#3B82F6] transition-all duration-500" />
          </div>
        </div>
      </section>

      {/* Inline Universal Shaka Live Stream Player when toggled */}
      {showLivePlayer && (
        <UniversalLivePlayer initialChannelId={match.linkedChannelId} compact />
      )}

      {/* Main 2-Column Workspace: Left Analytics (2/3) + Right Live Watch Party (1/3) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="space-y-6 lg:col-span-8">
          {/* Segmented Navigation Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-white/10 bg-[#111B2E]/85 p-1">
            {(
              [
                ['overview', 'Momentum & 2D Radar'],
                ['lineups', 'Tactical Lineups'],
                ['stats', 'Live Stats'],
                ['h2h', 'Head-to-Head'],
                ['standings', 'Live Table'],
              ] as Array<[MatchTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`min-h-[40px] flex-1 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                  activeTab === id
                    ? 'bg-[#3B82F6] text-white'
                    : 'text-slate-300 hover:bg-[#172338] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* TAB 1: Momentum Pressure Graph + 2D Live Pitch Radar + Key Events */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* 2D Live Pitch Radar (Low-Bandwidth Live Visualizer) */}
              <div className="rounded-2xl border border-white/10 bg-[#111B2E]/85 p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">2D Live Pitch Radar</h3>
                    <p className="text-xs text-slate-400">{match.radar.actionLabel}</p>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-300">
                    Zone: <span className="text-[#22C55E]">{match.radar.zone.replace('_', ' ')}</span> · Pressure: {match.radar.dangerLevel}
                  </div>
                </div>

                <svg viewBox="0 0 600 320" className="w-full rounded-xl border border-white/10 bg-[#0D281D]">
                  {/* Pitch Grass Stripes */}
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                    <rect
                      key={i}
                      x={i * 60}
                      y={0}
                      width={60}
                      height={320}
                      fill={i % 2 === 0 ? '#0E2D20' : '#113526'}
                    />
                  ))}
                  {/* Danger Zone Highlight */}
                  {match.radar.dangerLevel === 'HIGH' && (
                    <rect
                      x={match.radar.ballX > 50 ? 480 : 12}
                      y={55}
                      width={108}
                      height={210}
                      fill={match.radar.possessionTeam === 'home' ? 'rgba(34,197,94,0.22)' : 'rgba(59,130,246,0.22)'}
                    />
                  )}
                  {/* Pitch Markings */}
                  <rect x="12" y="12" width="576" height="296" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
                  <line x1="300" y1="12" x2="300" y2="308" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
                  <circle cx="300" cy="160" r="46" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
                  <rect x="12" y="75" width="88" height="170" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
                  <rect x="500" y="75" width="88" height="170" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
                  {/* Attacking Direction Pulse & Live Ball */}
                  <circle
                    cx={(match.radar.ballX / 100) * 576 + 12}
                    cy={(match.radar.ballY / 100) * 296 + 12}
                    r="22"
                    fill={match.radar.possessionTeam === 'home' ? 'rgba(34,197,94,0.28)' : 'rgba(59,130,246,0.28)'}
                  />
                  <circle
                    cx={(match.radar.ballX / 100) * 576 + 12}
                    cy={(match.radar.ballY / 100) * 296 + 12}
                    r="7"
                    fill="#FFFFFF"
                    stroke="#0B1220"
                    strokeWidth="2.5"
                  />
                </svg>
              </div>

              {/* Momentum Pressure Graph */}
              <div className="rounded-2xl border border-white/10 bg-[#111B2E]/85 p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-white">Attacking Momentum Pressure</h3>
                    <p className="text-xs text-slate-400">
                      Above midline: {match.homeTeam.name} · Below midline: {match.awayTeam.name}
                    </p>
                  </div>
                  <Activity className="h-4 w-4 text-[#22C55E]" />
                </div>

                <svg viewBox="0 0 600 160" className="w-full rounded-xl bg-[#0B1220] p-2">
                  <line x1="0" y1="80" x2="600" y2="80" stroke="rgba(255,255,255,0.16)" strokeDasharray="4 4" />
                  {match.momentum.map((pt, idx) => {
                    const x = (idx / Math.max(1, match.momentum.length)) * 580 + 10;
                    const barW = Math.max(4, 560 / Math.max(10, match.momentum.length) - 2);
                    const h = Math.max(4, Math.abs(pt.pressure) * 0.68);
                    const y = pt.pressure >= 0 ? 80 - h : 80;
                    return (
                      <g key={pt.minute}>
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={h}
                          rx={2}
                          fill={pt.pressure >= 0 ? '#22C55E' : '#3B82F6'}
                          opacity={0.88}
                        />
                        {pt.event === 'GOAL' && (
                          <circle cx={x + barW / 2} cy={pt.pressure >= 0 ? 12 : 148} r={4} fill="#FACC15" />
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Verified Match Events Timeline */}
              <div className="rounded-2xl border border-white/10 bg-[#111B2E]/85 p-5">
                <h3 className="mb-3 text-sm font-bold text-white">Key Match Events</h3>
                <div className={`divide-y divide-white/10 ${spoilerShield ? 'blur-sm select-none' : ''}`}>
                  {match.events.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <div className="flex items-center gap-3">
                        <span className="w-9 font-mono font-bold tabular-nums text-[#22C55E]">
                          {ev.minute}'
                        </span>
                        <div>
                          <div className="font-semibold text-white">
                            {ev.player}{' '}
                            <span className="font-normal text-slate-400">
                              ({ev.type.replace('_', ' ')})
                            </span>
                          </div>
                          <div className="text-slate-400">{ev.detail}</div>
                        </div>
                      </div>
                      <span className="text-slate-400">
                        {ev.team === 'home' ? match.homeTeam.shortName : match.awayTeam.shortName}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Interactive Tactical Lineups */}
          {activeTab === 'lineups' && (
            <div className="rounded-2xl border border-white/10 bg-[#111B2E]/85 p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-[#22C55E]">{match.homeTeam.name}</span> ({match.lineups.home.formation}) · Coach: {match.lineups.home.coach}
                </div>
                <div>
                  <span className="font-bold text-[#3B82F6]">{match.awayTeam.name}</span> ({match.lineups.away.formation}) · Coach: {match.lineups.away.coach}
                </div>
              </div>

              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/10 bg-[#0E2D20]">
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/25" />
                {[...match.lineups.home.starters.map((p) => ({ ...p, side: 'home' as const })), ...match.lineups.away.starters.map((p) => ({ ...p, side: 'away' as const }))].map(
                  (p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPlayer(p)}
                      style={{ left: `${p.x}%`, top: `${p.y}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 text-center transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <div
                        className={`mx-auto grid h-8 w-8 place-items-center rounded-full font-mono text-xs font-bold shadow-md ${
                          p.side === 'home' ? 'bg-[#22C55E] text-[#0B1220]' : 'bg-[#3B82F6] text-white'
                        }`}
                      >
                        {p.number}
                      </div>
                      <div className="mt-0.5 rounded bg-[#0B1220]/85 px-1.5 py-0.5 text-[10px] font-medium text-white whitespace-nowrap">
                        {p.name} <span className="font-mono text-[#22C55E]">{p.rating.toFixed(1)}</span>
                      </div>
                    </button>
                  )
                )}
              </div>

              {selectedPlayer && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#172338] px-4 py-3 text-xs">
                  <div>
                    <span className="font-bold text-white">#{selectedPlayer.number} {selectedPlayer.name}</span>
                    <span className="ml-2 text-slate-400">{selectedPlayer.position}</span>
                  </div>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span>Rating: <strong className="text-[#22C55E]">{selectedPlayer.rating.toFixed(1)}</strong></span>
                    {selectedPlayer.goals ? <span>Goals: {selectedPlayer.goals}</span> : null}
                    {selectedPlayer.assists ? <span>Assists: {selectedPlayer.assists}</span> : null}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Live Statistics */}
          {activeTab === 'stats' && (
            <div className="rounded-2xl border border-white/10 bg-[#111B2E]/85 p-5 space-y-4">
              {statRows.map((row) => {
                const total = Math.max(0.01, row.values[0] + row.values[1]);
                const homePct = (row.values[0] / total) * 100;
                return (
                  <div key={row.label}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-mono font-bold tabular-nums text-[#22C55E]">
                        {row.values[0]}{row.suffix || ''}
                      </span>
                      <span className="text-slate-300">{row.label}</span>
                      <span className="font-mono font-bold tabular-nums text-[#3B82F6]">
                        {row.values[1]}{row.suffix || ''}
                      </span>
                    </div>
                    <div className="flex h-2 overflow-hidden rounded-full bg-[#0B1220]">
                      <div style={{ width: `${homePct}%` }} className="bg-[#22C55E]" />
                      <div style={{ width: `${100 - homePct}%` }} className="bg-[#3B82F6]" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 4: Head-to-Head */}
          {activeTab === 'h2h' && (
            <div className="rounded-2xl border border-white/10 bg-[#111B2E]/85 p-5 divide-y divide-white/10">
              {match.h2h.map((item, i) => (
                <div key={i} className="flex items-center justify-between py-3 text-xs">
                  <div className="text-slate-400">
                    <div>{item.date}</div>
                    <div>{item.competition}</div>
                  </div>
                  <div className="font-medium text-white">
                    {item.homeTeam} <span className="mx-2 font-mono font-bold tabular-nums text-[#22C55E]">{item.homeScore} - {item.awayScore}</span> {item.awayTeam}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 5: Live League Standings */}
          {activeTab === 'standings' && (
            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#111B2E]/85 p-5">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="py-2">#</th>
                    <th className="py-2">Team</th>
                    <th className="py-2 text-right">P</th>
                    <th className="py-2 text-right">W</th>
                    <th className="py-2 text-right">D</th>
                    <th className="py-2 text-right">L</th>
                    <th className="py-2 text-right">GD</th>
                    <th className="py-2 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                  {match.standings.map((row) => (
                    <tr key={row.team} className="hover:bg-[#172338]/60">
                      <td className="py-2.5 text-slate-400">{row.rank}</td>
                      <td className="py-2.5 font-sans font-semibold text-white">{row.team}</td>
                      <td className="py-2.5 text-right">{row.played}</td>
                      <td className="py-2.5 text-right">{row.won}</td>
                      <td className="py-2.5 text-right">{row.drawn}</td>
                      <td className="py-2.5 text-right">{row.lost}</td>
                      <td className="py-2.5 text-right">{row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}</td>
                      <td className="py-2.5 text-right font-bold text-[#22C55E]">{row.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Synchronized WebSocket Watch Party Room */}
        <aside className="relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111B2E]/85 lg:col-span-4">
          {/* Floating Live Emoji Reactions Layer */}
          <div className="pointer-events-none absolute inset-x-0 bottom-20 top-16 z-20 overflow-hidden">
            {floatingReactions.map((r) => (
              <div
                key={r.id}
                style={{ left: `${r.leftPct}%` }}
                className="absolute bottom-4 animate-bounce text-2xl drop-shadow-md"
              >
                {r.emoji}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#3B82F6]" />
              <h3 className="text-sm font-bold text-white">Live Watch Party</h3>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-300">
              <Users className="h-3.5 w-3.5 text-[#22C55E]" />
              <span>{partyOnline} live</span>
              <span className={wsConnected ? 'text-[#22C55E]' : 'text-amber-400'}>
                {wsConnected ? 'Synced' : 'Reconnecting'}
              </span>
            </div>
          </div>

          {/* Live Match Poll */}
          {partyPoll && (
            <div className="border-b border-white/10 bg-[#172338]/60 p-4">
              <div className="mb-2 text-xs font-semibold text-white">{partyPoll.question}</div>
              <div className="space-y-1.5">
                {partyPoll.options.map((opt) => {
                  const pct =
                    partyPoll.totalVotes > 0 ? Math.round((opt.votes / partyPoll.totalVotes) * 100) : 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(votedOptionId)}
                      onClick={() => votePoll(opt.id)}
                      className={`relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        votedOptionId === opt.id
                          ? 'border-[#22C55E] bg-[#0B1220]'
                          : 'border-white/10 bg-[#0B1220]/70 hover:border-[#3B82F6]'
                      }`}
                    >
                      <div
                        style={{ width: `${pct}%` }}
                        className="pointer-events-none absolute inset-y-0 left-0 bg-[#3B82F6]/25 transition-all"
                      />
                      <div className="relative flex items-center justify-between">
                        <span className="font-medium text-white">{opt.label}</span>
                        <span className="font-mono tabular-nums text-slate-300">{pct}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                <span>{partyPoll.totalVotes} verified votes</span>
                {votedOptionId && (
                  <span className="inline-flex items-center gap-1 text-[#22C55E]">
                    <CheckCircle2 className="h-3 w-3" /> Vote recorded
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Chat Feed */}
          <div className="h-72 space-y-2.5 overflow-y-auto p-4 text-xs">
            {partyMessages.map((msg) => (
              <div key={msg.id} className="leading-relaxed">
                <span style={{ color: msg.userColor }} className="font-semibold">
                  {msg.userName}
                </span>
                <span className="mx-1.5 text-[10px] font-mono text-slate-500">
                  {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                <p className="text-slate-200 break-words">{msg.text}</p>
              </div>
            ))}
            <div ref={chatBottomRef} />
          </div>

          {/* Emoji Reaction Strip */}
          <div className="flex items-center justify-between border-t border-white/10 px-3 py-2">
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => sendReaction(emoji)}
                className="min-h-[36px] min-w-[36px] rounded-lg text-base transition-transform hover:scale-125 hover:bg-[#172338]"
                aria-label={`React with ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>

          {/* Message Composer */}
          <form onSubmit={sendChatMessage} className="border-t border-white/10 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={userName}
                onChange={(e) => {
                  setUserName(e.target.value);
                  try {
                    localStorage.setItem('goallive_party_name', e.target.value);
                  } catch {
                    // ignore
                  }
                }}
                maxLength={24}
                placeholder="Display name"
                className="w-28 rounded-lg border border-white/10 bg-[#0B1220] px-2.5 py-1.5 text-[11px] text-slate-200 focus:border-[#3B82F6] focus:outline-none"
              />
              <span className="text-[11px] text-slate-400">Moderated live room</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={240}
                placeholder="Send a live reaction or message..."
                className="flex-1 rounded-xl border border-white/10 bg-[#0B1220] px-3 py-2.5 text-xs text-white placeholder-slate-400 focus:border-[#3B82F6] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[40px] min-w-[40px] grid place-items-center rounded-xl bg-[#3B82F6] text-white hover:bg-blue-500"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
};
