import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, Eye, EyeOff, Maximize2, Minimize2, Radio, Shirt, Sparkles } from 'lucide-react';
import type { MatchItem } from '../types';

export interface TrackedPlayerDot {
  id: string;
  number: number;
  name: string;
  shortName: string;
  side: 'home' | 'away';
  x: number;
  y: number;
  role: 'GK' | 'DEF' | 'MID' | 'FWD';
  isGoalkeeper: boolean;
  hasBall: boolean;
}

export interface TrackerActiveEvent {
  id: string;
  type:
    | 'goal'
    | 'yellow_card'
    | 'red_card'
    | 'corner'
    | 'dangerous_attack'
    | 'shot'
    | 'var'
    | 'free_kick'
    | 'half_time'
    | 'full_time'
    | 'kickoff';
  title: string;
  subtitle: string;
  side: 'home' | 'away' | 'neutral';
  player?: string;
  minute?: number | null;
  scoreLine?: string;
  timestamp: string;
  expiresAt: number;
}

export interface TrackingFrame {
  matchId: string;
  timestamp: string;
  source: 'live-engine' | 'external-telemetry' | 'admin-override';
  enabled: boolean;
  status: 'live' | 'upcoming' | 'finished';
  statusShort: string;
  periodLabel: string;
  clockDisplay: string;
  minute: number | null;
  home: {
    name: string;
    short: string;
    color: string;
    textColor: string;
    gkColor: string;
    formation: string;
    score: number | null;
  };
  away: {
    name: string;
    short: string;
    color: string;
    textColor: string;
    gkColor: string;
    formation: string;
    score: number | null;
  };
  possession: {
    side: 'home' | 'away';
    teamName: string;
    teamShort: string;
    color: string;
    pctHome: number;
    pctAway: number;
    zone: 'defensive' | 'midfield' | 'attacking' | 'box';
    actionLabel: string;
  };
  ball: {
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    trail: Array<{ x: number; y: number }>;
    inFlight: boolean;
  };
  activePlayer: TrackedPlayerDot | null;
  players: TrackedPlayerDot[];
  activeEvent: TrackerActiveEvent | null;
  stats: {
    possessionHome: number;
    possessionAway: number;
    shotsHome: number;
    shotsAway: number;
    onTargetHome: number;
    onTargetAway: number;
    cornersHome: number;
    cornersAway: number;
    dangerousAttacksHome: number;
    dangerousAttacksAway: number;
  };
  viewers: number;
  showPlayerNames: boolean;
  showBallTrail: boolean;
}

interface LiveBallTrackerProps {
  match: MatchItem;
}

export const LiveBallTracker: React.FC<LiveBallTrackerProps> = ({ match }) => {
  const [frame, setFrame] = useState<TrackingFrame | null>(null);
  const [connected, setConnected] = useState(false);
  const [showOverlayMenu, setShowOverlayMenu] = useState(false);
  const [showNamesLocal, setShowNamesLocal] = useState(true);
  const [showTrailLocal, setShowTrailLocal] = useState(true);
  const [showStatsBar, setShowStatsBar] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!match?.id) return;
    let active = true;

    // Immediate snapshot fetch so pitch paints instantly without waiting for first SSE tick
    fetch(`/api/matches/${encodeURIComponent(match.id)}/tracker`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { frame?: TrackingFrame } | null) => {
        if (active && data?.frame) {
          setFrame(data.frame);
        }
      })
      .catch(() => {});

    // Real-time SSE stream from backend live ball tracking engine
    if (typeof EventSource !== 'undefined') {
      const es = new EventSource(`/api/matches/${encodeURIComponent(match.id)}/tracker/stream`);
      esRef.current = es;
      es.onopen = () => {
        if (active) setConnected(true);
      };
      es.onmessage = (ev) => {
        if (!active) return;
        try {
          const parsed = JSON.parse(ev.data) as { frame?: TrackingFrame };
          if (parsed?.frame) {
            setFrame(parsed.frame);
            setConnected(true);
          }
        } catch {
          // Ignore malformed frame
        }
      };
      es.onerror = () => {
        if (active) setConnected(false);
      };
    }

    return () => {
      active = false;
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, [match?.id]);

  if (!frame) {
    return (
      <div className="bento-tile overflow-hidden p-3 sm:p-4">
        <div className="flex aspect-[16/10] w-full items-center justify-center rounded-2xl bg-[#4f7c1f]/25 border border-border/60">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Radio className="h-4 w-4 animate-pulse text-primary" />
            Connecting to Live Pitch Tracker…
          </div>
        </div>
      </div>
    );
  }

  if (!frame.enabled) {
    return null;
  }

  const showNames = frame.showPlayerNames && showNamesLocal;
  const showTrail = frame.showBallTrail && showTrailLocal;
  const isLive = frame.status === 'live';

  // Convert 0..100 pitch coords to SVG viewBox (0..1000 x 0..640) inside the touchline rectangle (54..946, 32..608)
  const toSvgX = (px: number) => 54 + (Math.max(0, Math.min(100, px)) / 100) * 892;
  const toSvgY = (py: number) => 32 + (Math.max(0, Math.min(100, py)) / 100) * 576;

  const trailPoints =
    showTrail && frame.ball.trail.length >= 2
      ? frame.ball.trail.map((pt) => `${toSvgX(pt.x).toFixed(1)},${toSvgY(pt.y).toFixed(1)}`).join(' ')
      : '';

  const ballSvgX = toSvgX(frame.ball.x);
  const ballSvgY = toSvgY(frame.ball.y);
  const activePlayer = frame.activePlayer;

  const eventBannerStyle = (type: TrackerActiveEvent['type']) => {
    if (type === 'goal') return 'border-emerald-400/80 bg-emerald-950/90 text-emerald-200 shadow-emerald-500/30';
    if (type === 'red_card') return 'border-rose-500/80 bg-rose-950/90 text-rose-100 shadow-rose-500/30';
    if (type === 'yellow_card') return 'border-amber-400/80 bg-amber-950/90 text-amber-100 shadow-amber-500/30';
    if (type === 'var') return 'border-sky-400/80 bg-sky-950/90 text-sky-100 shadow-sky-500/30';
    return 'border-white/25 bg-slate-950/85 text-white';
  };

  return (
    <div className={`bento-tile overflow-hidden ${expanded ? 'fixed inset-3 z-50 flex flex-col justify-center bg-background/95 p-4 backdrop-blur-xl sm:inset-8' : 'p-2.5 sm:p-4'}`}>
      {/* Top Pitch Header Bar */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-foreground border border-border/70">
            <span className={`h-2 w-2 rounded-full ${isLive && connected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'}`} />
            <span>Live Pitch Tracker</span>
          </span>
          <span className="hidden text-[11px] font-medium text-muted-foreground sm:inline">
            {frame.source === 'external-telemetry'
              ? 'External Coordinate Feed'
              : `${frame.home.short} (${frame.home.formation}) vs ${frame.away.short} (${frame.away.formation})`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Team Kit Color Key */}
          <div className="hidden items-center gap-2 rounded-lg border border-border/60 bg-surface-2 px-2.5 py-1 text-[11px] font-semibold md:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-white/60" style={{ backgroundColor: frame.home.color }} />
              <span>{frame.home.short}</span>
            </span>
            <span className="text-muted-foreground">vs</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-white/60" style={{ backgroundColor: frame.away.color }} />
              <span>{frame.away.short}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowStatsBar((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-surface-2 px-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            title="Toggle live stats strip"
          >
            <Activity className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Stats</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 bg-surface-2 text-muted-foreground hover:text-foreground"
            aria-label={expanded ? 'Exit full pitch view' : 'Expand pitch view'}
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* 2D Mowed Green Stadium Pitch Canvas */}
      <div className="relative w-full overflow-hidden rounded-2xl border border-emerald-950/50 shadow-lg select-none" style={{ aspectRatio: '16 / 10' }}>
        {/* Striped Stadium Grass + Crisp Pitch Markings SVG */}
        <svg viewBox="0 0 1000 640" className="h-full w-full block" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="pitchVignette" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1a2e05" stopOpacity="0.28" />
              <stop offset="14%" stopColor="#000000" stopOpacity="0" />
              <stop offset="86%" stopColor="#000000" stopOpacity="0" />
              <stop offset="100%" stopColor="#1a2e05" stopOpacity="0.34" />
            </linearGradient>
            <linearGradient id="ballTrailGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.9" />
            </linearGradient>
            <filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer Grass Border */}
          <rect x="0" y="0" width="1000" height="640" fill="#4f781c" />

          {/* 12 Alternating Mowed Turf Stripes (SofaScore authentic palette) */}
          {Array.from({ length: 12 }).map((_, idx) => {
            const stripeW = 892 / 12;
            return (
              <rect
                key={idx}
                x={54 + idx * stripeW}
                y="32"
                width={stripeW + 0.5}
                height="576"
                fill={idx % 2 === 0 ? '#74a229' : '#85b331'}
              />
            );
          })}

          {/* Subtle Pitch Depth Vignette */}
          <rect x="0" y="0" width="1000" height="640" fill="url(#pitchVignette)" />

          {/* Crisp Pitch Touchlines & Boxes */}
          <g stroke="rgba(255,255,255,0.72)" strokeWidth="2.2" fill="none">
            {/* Outer Touchline */}
            <rect x="54" y="32" width="892" height="576" />
            {/* Halfway Line */}
            <line x1="500" y1="32" x2="500" y2="608" />
            {/* Center Circle & Spot */}
            <circle cx="500" cy="320" r="82" />
            <circle cx="500" cy="320" r="3.5" fill="rgba(255,255,255,0.85)" />

            {/* Left Penalty Area & 6-Yard Box */}
            <rect x="54" y="138" width="144" height="364" />
            <rect x="54" y="226" width="52" height="188" />
            <circle cx="152" cy="320" r="2.5" fill="rgba(255,255,255,0.85)" />
            <path d="M 198 258 A 76 76 0 0 1 198 382" />

            {/* Right Penalty Area & 6-Yard Box */}
            <rect x="802" y="138" width="144" height="364" />
            <rect x="894" y="226" width="52" height="188" />
            <circle cx="848" cy="320" r="2.5" fill="rgba(255,255,255,0.85)" />
            <path d="M 802 258 A 76 76 0 0 0 802 382" />

            {/* Corner Arcs */}
            <path d="M 54 46 A 14 14 0 0 0 68 32" />
            <path d="M 932 32 A 14 14 0 0 0 946 46" />
            <path d="M 54 594 A 14 14 0 0 1 68 608" />
            <path d="M 932 608 A 14 14 0 0 1 946 594" />
          </g>

          {/* Left & Right Goals with Mesh */}
          <g>
            <rect x="36" y="274" width="18" height="92" fill="rgba(255,255,255,0.2)" stroke="rgba(255,255,255,0.85)" strokeWidth="2.5" />
            <rect x="946" y="274" width="18" height="92" fill="rgba(255,255,255,0.2)" stroke="rgba(255,255,255,0.85)" strokeWidth="2.5" />
          </g>

          {/* Passing / Ball Trajectory Trail */}
          {trailPoints && (
            <polyline
              points={trailPoints}
              fill="none"
              stroke="rgba(255,255,255,0.82)"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1 0"
              filter="url(#softGlow)"
            />
          )}

          {/* Subtle Attacking Direction Zone Wash */}
          {isLive && (
            <rect
              x={frame.possession.side === 'home' ? 500 : 54}
              y="32"
              width="446"
              height="576"
              fill={frame.possession.color}
              opacity="0.06"
            />
          )}

          {/* Ball Shadow & Crisp Soccer Ball SVG */}
          <g
            style={{
              transform: `translate(${ballSvgX}px, ${ballSvgY}px)`,
              transition: 'transform 750ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <ellipse cx="0" cy="10" rx="10" ry="4.5" fill="rgba(0,0,0,0.35)" />
            <circle cx="0" cy="0" r="10.5" fill="#FFFFFF" stroke="#111827" strokeWidth="1.8" />
            <polygon points="0,-5 4.8,-1.5 3,4.2 -3,4.2 -4.8,-1.5" fill="#111827" />
            <line x1="0" y1="-5" x2="0" y2="-10" stroke="#111827" strokeWidth="1.2" />
            <line x1="4.8" y1="-1.5" x2="9.5" y2="-3" stroke="#111827" strokeWidth="1.2" />
            <line x1="-4.8" y1="-1.5" x2="-9.5" y2="-3" stroke="#111827" strokeWidth="1.2" />
            <line x1="3" y1="4.2" x2="6.5" y2="8.2" stroke="#111827" strokeWidth="1.2" />
            <line x1="-3" y1="4.2" x2="-6.5" y2="8.2" stroke="#111827" strokeWidth="1.2" />
          </g>
        </svg>

        {/* Smoothly Animated 22 Players Layer (HTML overlay for crisp typography & responsive contrast) */}
        <div className="pointer-events-none absolute inset-0">
          {frame.players.map((p) => {
            const leftPct = 5.4 + (Math.max(0, Math.min(100, p.x)) / 100) * 89.2;
            const topPct = 5.0 + (Math.max(0, Math.min(100, p.y)) / 100) * 90.0;
            const teamMeta = p.side === 'home' ? frame.home : frame.away;
            const fill = p.isGoalkeeper ? teamMeta.gkColor : teamMeta.color;
            const txtColor = p.isGoalkeeper ? '#FFFFFF' : teamMeta.textColor;
            const isActive = p.hasBall;

            return (
              <div
                key={p.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-700 ease-out"
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  zIndex: isActive ? 25 : p.isGoalkeeper ? 12 : 15,
                }}
              >
                {isActive ? (
                  <div className="relative flex flex-col items-center">
                    {/* Pulsing Possession Halo */}
                    <span
                      className="absolute -inset-2 rounded-full animate-ping opacity-35"
                      style={{ backgroundColor: '#FFFFFF' }}
                    />
                    <span className="absolute -inset-1.5 rounded-full border-2 border-white/80 bg-white/15 shadow-lg" />
                    <div
                      className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-white font-heading text-xs font-extrabold shadow-lg sm:h-10 sm:w-10 sm:text-sm"
                      style={{ backgroundColor: fill, color: txtColor }}
                    >
                      {p.number}
                    </div>
                    {showNames && (
                      <div
                        className="mt-1 whitespace-nowrap rounded-md px-1.5 py-0.5 font-heading text-[11px] font-extrabold text-white sm:text-xs"
                        style={{
                          textShadow:
                            '0 1px 3px rgba(0,0,0,0.95), 0 0 6px rgba(0,0,0,0.9), 1px 0 0 #000, -1px 0 0 #000',
                        }}
                      >
                        {p.shortName}
                      </div>
                    )}
                  </div>
                ) : p.isGoalkeeper ? (
                  <div
                    className="h-3.5 w-3.5 rotate-180 border border-white/85 shadow-sm sm:h-4 sm:w-4"
                    style={{
                      backgroundColor: fill,
                      clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)',
                    }}
                    title={`${p.name} (#${p.number})`}
                  />
                ) : (
                  <div
                    className="flex h-3.5 w-3.5 items-center justify-center rounded-full border-[1.5px] border-white/85 shadow-md sm:h-4.5 sm:w-4.5"
                    style={{ backgroundColor: fill, opacity: frame.possession.side === p.side ? 0.96 : 0.85 }}
                    title={`${p.name} (#${p.number})`}
                  >
                    <span className="hidden text-[8px] font-extrabold leading-none sm:inline" style={{ color: txtColor }}>
                      {p.number}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Top-Center Live Period + Clock Pill (SofaScore style: "2nd | 59:16") */}
        <div className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2 sm:top-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-black/55 px-3 py-1 font-heading text-[11px] font-extrabold tracking-wide text-white backdrop-blur-md border border-white/15 shadow-md tabular-nums sm:px-4 sm:py-1.5 sm:text-xs">
            <span>{frame.periodLabel}</span>
            <span className="h-3 w-px bg-white/35" />
            <span className="font-mono">{frame.clockDisplay}</span>
          </div>
        </div>

        {/* Top-Left Pitch Options Toggle */}
        <div className="absolute top-2 left-2 z-30 sm:top-3 sm:left-3">
          <button
            type="button"
            onClick={() => setShowOverlayMenu((v) => !v)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md border border-white/15 hover:bg-black/70 sm:h-9 sm:w-9"
            aria-label="Pitch display options"
          >
            {showNamesLocal ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>
          {showOverlayMenu && (
            <div className="mt-1.5 w-44 rounded-xl border border-white/15 bg-slate-950/90 p-2 text-[11px] text-white shadow-xl backdrop-blur-md space-y-1.5">
              <button
                type="button"
                onClick={() => setShowNamesLocal((v) => !v)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
              >
                <span>Player Names</span>
                <span className={showNamesLocal ? 'font-bold text-emerald-400' : 'text-slate-400'}>
                  {showNamesLocal ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowTrailLocal((v) => !v)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10"
              >
                <span>Ball Trail</span>
                <span className={showTrailLocal ? 'font-bold text-emerald-400' : 'text-slate-400'}>
                  {showTrailLocal ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Animated Pitch Event Overlay (GOAL!, RED CARD, YELLOW CARD, CORNER, VAR, DANGEROUS ATTACK) */}
        <AnimatePresence>
          {frame.activeEvent && (
            <motion.div
              key={frame.activeEvent.id}
              initial={{ opacity: 0, y: -12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.25 }}
              className="pointer-events-none absolute top-11 left-1/2 z-30 w-[90%] max-w-xs -translate-x-1/2 sm:top-14 sm:max-w-sm"
            >
              <div
                className={`flex items-center justify-center gap-2.5 rounded-xl border px-3.5 py-2 text-center shadow-2xl backdrop-blur-md ${eventBannerStyle(
                  frame.activeEvent.type
                )}`}
              >
                {frame.activeEvent.type === 'goal' && <Sparkles className="h-4 w-4 shrink-0 text-emerald-300 animate-pulse" />}
                <div className="min-w-0">
                  <div className="font-heading text-xs font-black uppercase tracking-wider sm:text-sm">
                    {frame.activeEvent.title}
                  </div>
                  <div className="truncate text-[11px] font-semibold opacity-90">{frame.activeEvent.subtitle}</div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom-Left Possession Team Indicator (Jersey Icon + Team Name + Directional Chevrons) */}
        <div className="pointer-events-none absolute bottom-2 left-2.5 z-30 flex items-center gap-2 sm:bottom-3 sm:left-3.5">
          <div className="inline-flex items-center gap-2 rounded-lg bg-black/55 px-2.5 py-1 text-white backdrop-blur-md border border-white/15 shadow-md">
            <span
              className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-white/60 shadow-inner"
              style={{ backgroundColor: frame.possession.color }}
            >
              <Shirt className="h-3.5 w-3.5" style={{ color: frame.possession.side === 'home' ? frame.home.textColor : frame.away.textColor }} />
            </span>
            <span className="font-heading text-xs font-extrabold tracking-tight sm:text-sm">
              {frame.possession.teamName}
            </span>
            {isLive && (
              <span className="font-heading text-xs font-black tracking-tighter text-emerald-300">
                {frame.possession.side === 'home' ? '>>' : '<<'}
              </span>
            )}
          </div>
        </div>

        {/* Bottom-Right Active Player / Zone Status Chip */}
        <div className="pointer-events-none absolute right-2.5 bottom-2 z-30 hidden sm:block sm:right-3.5 sm:bottom-3">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white/95 backdrop-blur-md border border-white/15">
            <span>{frame.possession.actionLabel}</span>
            {activePlayer && (
              <>
                <span className="text-white/40">·</span>
                <span className="font-bold text-emerald-300">#{activePlayer.number}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Live Possession & Momentum Stats Strip */}
      {showStatsBar && (
        <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl border border-border/70 bg-surface-2/80 px-3 py-2 text-center text-[11px]">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Possession</div>
            <div className="mt-0.5 flex items-center justify-center gap-1.5 font-heading font-extrabold tabular-nums">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: frame.home.color }} />
              <span>{frame.stats.possessionHome}%</span>
              <span className="text-muted-foreground">/</span>
              <span>{frame.stats.possessionAway}%</span>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: frame.away.color }} />
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Shots (On Target)</div>
            <div className="mt-0.5 font-heading font-extrabold tabular-nums">
              {frame.stats.shotsHome} ({frame.stats.onTargetHome})
              <span className="mx-1.5 text-muted-foreground">-</span>
              {frame.stats.shotsAway} ({frame.stats.onTargetAway})
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Corners · Danger</div>
            <div className="mt-0.5 font-heading font-extrabold tabular-nums">
              {frame.stats.cornersHome}-{frame.stats.cornersAway}
              <span className="mx-1.5 text-muted-foreground">·</span>
              {frame.stats.dangerousAttacksHome}-{frame.stats.dangerousAttacksAway}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
