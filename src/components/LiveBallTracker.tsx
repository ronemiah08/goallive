import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ClockPlus,
  Flag,
  Maximize2,
  Minimize2,
  Radio,
  Sparkles,
  Timer,
  Trophy,
} from 'lucide-react';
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
    | 'attack'
    | 'ball_safe'
    | 'shot'
    | 'free_kick'
    | 'offside'
    | 'var'
    | 'half_time'
    | 'full_time'
    | 'injury_time'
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

export interface TrackerCenterOverlay {
  kind: 'injury_time' | 'half_time' | 'full_time' | 'pre_match' | 'goal' | 'card';
  title: string;
  subtitle: string;
  side?: 'home' | 'away' | 'neutral';
}

export interface TrackingFrame {
  matchId: string;
  timestamp: string;
  source: 'real-multi-api' | 'external-telemetry' | 'admin-override';
  hasEnoughData?: boolean;
  verifiedPlayer?: {
    name: string;
    shortName: string;
    number?: number;
    side: 'home' | 'away';
    actionLabel: string;
  } | null;
  activeFeeds: string[];
  lastRealUpdateAt: string;
  enabled: boolean;
  status: 'live' | 'upcoming' | 'finished';
  statusShort: string;
  addedTime: number | null;
  home: {
    name: string;
    short: string;
    color: string;
    textColor: string;
    score: number | null;
  };
  away: {
    name: string;
    short: string;
    color: string;
    textColor: string;
    score: number | null;
  };
  tacticalState: {
    side: 'home' | 'away';
    teamName: string;
    teamShort: string;
    color: string;
    actionLabel: string;
    detailText: string;
    zone: 'safe' | 'midfield' | 'attack' | 'danger' | 'goal';
    wedgeHalf: 'home' | 'away';
  };
  ball: {
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    trail: Array<{ x: number; y: number }>;
    visible: boolean;
  };
  centerOverlay: TrackerCenterOverlay | null;
  activeEvent: TrackerActiveEvent | null;
  recentRealEvents: Array<{
    id: string;
    minute: string;
    side: 'home' | 'away' | 'neutral';
    action: string;
    text: string;
  }>;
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
    attacksHome: number;
    attacksAway: number;
  };
  players: TrackedPlayerDot[];
  viewers: number;
  showBallTrail: boolean;
}

interface LiveBallTrackerProps {
  match: MatchItem;
  initialFrame?: TrackingFrame | null;
}

export const LiveBallTracker: React.FC<LiveBallTrackerProps> = ({ match, initialFrame = null }) => {
  const [frame, setFrame] = useState<TrackingFrame | null>(() => initialFrame);
  const [connected, setConnected] = useState(false);
  const [showStatsBar, setShowStatsBar] = useState(true);
  const [showTimeline, setShowTimeline] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (initialFrame && initialFrame.matchId === match?.id) {
      setFrame((prev) => prev || initialFrame);
    }
  }, [initialFrame, match?.id]);

  useEffect(() => {
    if (!match?.id) return;
    let active = true;

    if (!initialFrame || initialFrame.matchId !== match.id) {
      fetch(`/api/matches/${encodeURIComponent(match.id)}/tracker`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { frame?: TrackingFrame } | null) => {
          if (active && data?.frame) {
            setFrame(data.frame);
          }
        })
        .catch(() => {});
    }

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
        <div className="flex aspect-[16/9] w-full items-center justify-center rounded-2xl border border-border/60 bg-[#4e7a18]/25">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Radio className="h-4 w-4 animate-pulse text-primary" />
            Syncing Real-Time Tactical Pitch…
          </div>
        </div>
      </div>
    );
  }

  if (!frame.enabled) {
    return null;
  }

  const isLive = frame.status === 'live';
  const showTrail = frame.showBallTrail && frame.ball.visible;

  // Pitch SVG viewBox: 0..1000 x 0..600, inner touchline rectangle: x=[34..966] (w=932), y=[24..576] (h=552)
  const PITCH_X = 34;
  const PITCH_Y = 24;
  const PITCH_W = 932;
  const PITCH_H = 552;
  const HALF_X = PITCH_X + PITCH_W / 2; // 500
  const MID_Y = PITCH_Y + PITCH_H / 2; // 300

  const toSvgX = (px: number) => PITCH_X + (Math.max(0, Math.min(100, px)) / 100) * PITCH_W;
  const toSvgY = (py: number) => PITCH_Y + (Math.max(0, Math.min(100, py)) / 100) * PITCH_H;

  const trailPoints =
    showTrail && frame.ball.trail.length >= 2
      ? frame.ball.trail.map((pt) => `${toSvgX(pt.x).toFixed(1)},${toSvgY(pt.y).toFixed(1)}`).join(' ')
      : '';

  const ballSvgX = toSvgX(frame.ball.x);
  const ballSvgY = toSvgY(frame.ball.y);

  // Authentic angled tactical wedge polygon (matches SofaScore/365Scores dark translucent wedge)
  const buildTacticalWedgePoints = () => {
    const { side, zone } = frame.tacticalState;
    if (side === 'home') {
      // Home attacks Left -> Right
      if (zone === 'danger' || zone === 'goal') {
        return `500,24 966,24 966,576 500,576 542,300`;
      }
      if (zone === 'attack') {
        return `420,24 850,24 892,300 850,576 420,576 460,300`;
      }
      // Ball Safe / Midfield on Home half (mirrors Anderlecht screenshot)
      return `34,24 472,24 544,300 472,576 34,576`;
    }
    // Away attacks Right -> Left
    if (zone === 'danger' || zone === 'goal') {
      return `34,24 500,24 458,300 500,576 34,576`;
    }
    if (zone === 'attack') {
      return `150,24 580,24 540,300 580,576 150,576 108,300`;
    }
    // Ball Safe / Midfield on Away half (mirrors Hoffenheim screenshot)
    return `528,24 966,24 966,576 528,576 456,300`;
  };

  const renderCenterOverlayIcon = (kind: NonNullable<TrackingFrame['centerOverlay']>['kind']) => {
    if (kind === 'injury_time') return <ClockPlus className="h-8 w-8 text-white/95 sm:h-9 sm:w-9" strokeWidth={1.8} />;
    if (kind === 'half_time' || kind === 'pre_match') return <Timer className="h-8 w-8 text-white/95" strokeWidth={1.8} />;
    if (kind === 'full_time') return <Trophy className="h-8 w-8 text-amber-300" strokeWidth={1.8} />;
    if (kind === 'goal') return <Sparkles className="h-8 w-8 text-emerald-300 animate-pulse" strokeWidth={2} />;
    return <Flag className="h-7 w-7 text-amber-300" strokeWidth={2} />;
  };

  const hasRealPitchData = frame.hasEnoughData ?? (frame.recentRealEvents.length > 0 || frame.ball.visible);
  const showTacticalWedge = isLive && !frame.centerOverlay && hasRealPitchData;
  const isHomeSide = frame.tacticalState.side === 'home';

  return (
    <div
      className={`bento-tile overflow-hidden ${
        expanded ? 'fixed inset-3 z-50 flex flex-col justify-center bg-background/95 p-4 backdrop-blur-xl sm:inset-8' : 'p-2.5 sm:p-4'
      }`}
    >
      {/* Compact Header Outside Pitch (NO clock pill inside pitch) */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-foreground">
            <span className={`h-2 w-2 rounded-full ${isLive && connected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'}`} />
            <span>Tactical Pitch</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowTimeline((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-surface-2 px-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <span>Feed ({frame.recentRealEvents.length})</span>
            {showTimeline ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setShowStatsBar((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-surface-2 px-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            title="Toggle match stats strip"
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

      {/* Clean SofaScore / 365Scores Mowed Green Pitch Canvas */}
      <div
        className="relative w-full overflow-hidden rounded-2xl border border-emerald-950/60 shadow-lg select-none"
        style={{ aspectRatio: '16 / 9.4' }}
      >
        <svg viewBox="0 0 1000 600" className="block h-full w-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="pitchDepth" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#142603" stopOpacity="0.22" />
              <stop offset="16%" stopColor="#000000" stopOpacity="0" />
              <stop offset="84%" stopColor="#000000" stopOpacity="0" />
              <stop offset="100%" stopColor="#142603" stopOpacity="0.26" />
            </linearGradient>
          </defs>

          {/* Outer Mowed Apron */}
          <rect x="0" y="0" width="1000" height="600" fill="#517d1b" />

          {/* 10 Vertical Mowed Turf Stripes */}
          {Array.from({ length: 10 }).map((_, idx) => {
            const stripeW = PITCH_W / 10;
            return (
              <rect
                key={idx}
                x={PITCH_X + idx * stripeW}
                y={PITCH_Y}
                width={stripeW + 0.6}
                height={PITCH_H}
                fill={idx % 2 === 0 ? '#5c8d1f' : '#6ba024'}
              />
            );
          })}

          {/* Subtle Top/Bottom Depth Vignette */}
          <rect x="0" y="0" width="1000" height="600" fill="url(#pitchDepth)" />

          {/* Active Team Tactical Half / Attacking Wedge */}
          {showTacticalWedge && (
            <polygon
              points={buildTacticalWedgePoints()}
              fill="rgba(16, 26, 6, 0.36)"
              style={{ transition: 'all 500ms ease-out' }}
            />
          )}

          {/* Crisp White Pitch Lines */}
          <g stroke="rgba(255,255,255,0.68)" strokeWidth="2.1" fill="none">
            {/* Touchlines */}
            <rect x={PITCH_X} y={PITCH_Y} width={PITCH_W} height={PITCH_H} />
            {/* Halfway Line & Center Circle */}
            <line x1={HALF_X} y1={PITCH_Y} x2={HALF_X} y2={PITCH_Y + PITCH_H} />
            <circle cx={HALF_X} cy={MID_Y} r="78" />
            <circle cx={HALF_X} cy={MID_Y} r="3.2" fill="rgba(255,255,255,0.85)" />

            {/* Left Penalty & 6-Yard Box */}
            <rect x={PITCH_X} y="128" width="142" height="344" />
            <rect x={PITCH_X} y="212" width="52" height="176" />
            <circle cx="132" cy={MID_Y} r="2.6" fill="rgba(255,255,255,0.85)" />
            <path d="M 176 238 A 74 74 0 0 1 176 362" />

            {/* Right Penalty & 6-Yard Box */}
            <rect x={PITCH_X + PITCH_W - 142} y="128" width="142" height="344" />
            <rect x={PITCH_X + PITCH_W - 52} y="212" width="52" height="176" />
            <circle cx="868" cy={MID_Y} r="2.6" fill="rgba(255,255,255,0.85)" />
            <path d="M 824 238 A 74 74 0 0 0 824 362" />

            {/* Corner Arcs */}
            <path d="M 34 38 A 14 14 0 0 0 48 24" />
            <path d="M 952 24 A 14 14 0 0 0 966 38" />
            <path d="M 34 562 A 14 14 0 0 1 48 576" />
            <path d="M 952 576 A 14 14 0 0 1 966 562" />
          </g>

          {/* Left & Right Goal Nets */}
          <g>
            <rect
              x="16"
              y="256"
              width="18"
              height="88"
              fill="rgba(255,255,255,0.18)"
              stroke="rgba(255,255,255,0.82)"
              strokeWidth="2.2"
            />
            <rect
              x="966"
              y="256"
              width="18"
              height="88"
              fill="rgba(255,255,255,0.18)"
              stroke="rgba(255,255,255,0.82)"
              strokeWidth="2.2"
            />
          </g>

          {/* 4 Red Triangular Corner Flags */}
          <g fill="#dc2626">
            <polygon points="34,24 44,20 38,29" />
            <polygon points="966,24 956,20 962,29" />
            <polygon points="34,576 44,580 38,571" />
            <polygon points="966,576 956,580 962,571" />
          </g>

          {/* Subtle Concentric Radar Rings during Injury Time / Goal */}
          {frame.centerOverlay && (frame.centerOverlay.kind === 'injury_time' || frame.centerOverlay.kind === 'goal') && (
            <g stroke="rgba(255,255,255,0.08)" strokeWidth="1.2" fill="none">
              <circle cx="430" cy={MID_Y} r="48" />
              <circle cx="430" cy={MID_Y} r="76" />
              <circle cx="430" cy={MID_Y} r="106" />
              <circle cx="430" cy={MID_Y} r="138" />
            </g>
          )}

          {/* Real-Event Ball Trajectory Line (ZERO random wiggle) */}
          {trailPoints && (
            <polyline
              points={trailPoints}
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Real-Position Soccer Ball SVG */}
          {frame.ball.visible && (
            <g
              style={{
                transform: `translate(${ballSvgX}px, ${ballSvgY}px)`,
                transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <ellipse cx="0" cy="9" rx="9" ry="4" fill="rgba(0,0,0,0.32)" />
              <circle cx="0" cy="0" r="10" fill="#FFFFFF" stroke="#111827" strokeWidth="1.7" />
              <polygon points="0,-4.6 4.4,-1.4 2.7,3.9 -2.7,3.9 -4.4,-1.4" fill="#111827" />
              <line x1="0" y1="-4.6" x2="0" y2="-9.6" stroke="#111827" strokeWidth="1.1" />
              <line x1="4.4" y1="-1.4" x2="9.1" y2="-2.9" stroke="#111827" strokeWidth="1.1" />
              <line x1="-4.4" y1="-1.4" x2="-9.1" y2="-2.9" stroke="#111827" strokeWidth="1.1" />
              <line x1="2.7" y1="3.9" x2="6.2" y2="7.8" stroke="#111827" strokeWidth="1.1" />
              <line x1="-2.7" y1="3.9" x2="-6.2" y2="7.8" stroke="#111827" strokeWidth="1.1" />
            </g>
          )}
        </svg>

        {/* Optical Players Overlay (ONLY renders if real external coordinates were ingested) */}
        {frame.players.length > 0 && (
          <div className="pointer-events-none absolute inset-0">
            {frame.players.map((p) => {
              const leftPct = 3.4 + (Math.max(0, Math.min(100, p.x)) / 100) * 93.2;
              const topPct = 4.0 + (Math.max(0, Math.min(100, p.y)) / 100) * 92.0;
              const teamMeta = p.side === 'home' ? frame.home : frame.away;
              return (
                <div
                  key={p.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-500 ease-out"
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                >
                  <div
                    className="flex h-5 w-5 items-center justify-center rounded-full border border-white/90 text-[9px] font-extrabold shadow-md"
                    style={{ backgroundColor: teamMeta.color, color: teamMeta.textColor }}
                    title={`${p.name} (#${p.number})`}
                  >
                    {p.number}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Single Verified Active Player Marker (rendered ONLY when real event identifies player) */}
        {isLive && !frame.centerOverlay && frame.verifiedPlayer && frame.players.length === 0 && (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-all duration-500 ease-out"
            style={{
              left: `${Math.min(88, Math.max(12, 3.4 + (frame.ball.x / 100) * 93.2))}%`,
              top: `${Math.min(86, Math.max(16, 4.0 + (frame.ball.y / 100) * 92.0 + 7.5))}%`,
            }}
          >
            <div className="flex flex-col items-center gap-0.5">
              <div
                className="flex h-6 min-w-[24px] items-center justify-center rounded-full border-2 border-white px-1 text-[10px] font-extrabold shadow-lg"
                style={{
                  backgroundColor: frame.verifiedPlayer.side === 'home' ? frame.home.color : frame.away.color,
                  color: frame.verifiedPlayer.side === 'home' ? frame.home.textColor : frame.away.textColor,
                }}
              >
                {frame.verifiedPlayer.number ? frame.verifiedPlayer.number : frame.verifiedPlayer.shortName.slice(0, 2).toUpperCase()}
              </div>
              <span
                className="whitespace-nowrap rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow"
                style={{ textShadow: '0 1px 2px rgba(0,0,0,0.85)' }}
              >
                {frame.verifiedPlayer.shortName}
              </span>
            </div>
          </div>
        )}

        {/* Team + Tactical State Callout inside active half */}
        {showTacticalWedge ? (
          <div
            className="pointer-events-none absolute top-1/2 z-20 -translate-y-1/2 transition-all duration-500"
            style={
              isHomeSide
                ? { right: '52%', textAlign: 'right' }
                : { left: '53%', textAlign: 'left' }
            }
          >
            <div className={`inline-flex items-center gap-2.5 ${isHomeSide ? 'flex-row-reverse' : 'flex-row'}`}>
              <span
                className="h-9 w-1 rounded-full shadow-sm sm:h-11 sm:w-1.5"
                style={{ backgroundColor: frame.tacticalState.color }}
              />
              <div>
                <div
                  className="font-heading text-sm font-extrabold leading-tight text-white sm:text-xl"
                  style={{ textShadow: '0 1px 4px rgba(0,0,0,0.65)' }}
                >
                  {frame.tacticalState.teamName}
                </div>
                <div
                  className="text-xs font-semibold text-white/90 sm:text-base"
                  style={{ textShadow: '0 1px 3px rgba(0,0,0,0.65)' }}
                >
                  {frame.tacticalState.actionLabel}
                </div>
              </div>
            </div>
          </div>
        ) : (
          isLive &&
          !frame.centerOverlay && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <div className="rounded-xl bg-black/45 px-4 py-2 text-center text-xs font-semibold text-white/90 backdrop-blur-[2px]">
                Waiting for next verified live event
              </div>
            </div>
          )
        )}

        {/* Center Translucent Card Overlay (Injury Time / HT / FT / Pre-Match / Goal / Card) */}
        <AnimatePresence>
          {frame.centerOverlay && (
            <motion.div
              key={`${frame.centerOverlay.kind}-${frame.centerOverlay.title}-${frame.centerOverlay.subtitle}`}
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
            >
              <div className="flex min-w-[148px] max-w-[260px] flex-col items-center justify-center rounded-2xl bg-black/52 px-6 py-4 text-center text-white shadow-2xl backdrop-blur-[3px] sm:min-w-[175px] sm:py-5">
                {renderCenterOverlayIcon(frame.centerOverlay.kind)}
                <div className="mt-2 font-heading text-sm font-extrabold tracking-tight sm:text-base">
                  {frame.centerOverlay.title}
                </div>
                {frame.centerOverlay.subtitle && (
                  <div className="mt-0.5 text-xs font-semibold text-white/80 sm:text-sm">
                    {frame.centerOverlay.subtitle}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Latest Real Incident Strip */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface-2/60 px-3 py-1.5 text-[11px]">
        <div className="min-w-0 flex-1 truncate font-medium text-foreground">
          <span className="mr-1.5 font-bold text-primary">
            {frame.tacticalState.teamShort} · {frame.tacticalState.actionLabel}:
          </span>
          <span className="text-muted-foreground">{frame.tacticalState.detailText}</span>
        </div>
        {frame.viewers > 0 && (
          <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
            {frame.viewers} watching
          </span>
        )}
      </div>

      {/* Collapsible Real Play-by-Play Incidents Feed */}
      {showTimeline && (
        <div className="mt-2 max-h-44 space-y-1 overflow-y-auto rounded-xl border border-border/70 bg-surface-2/70 p-2.5 text-[11px]">
          {frame.recentRealEvents.length === 0 ? (
            <div className="py-2 text-center text-muted-foreground">
              Waiting for verified live match incidents…
            </div>
          ) : (
            frame.recentRealEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-border/50 bg-surface/70 px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <span className="mr-1.5 font-mono font-bold text-primary">{ev.minute}</span>
                  <span className="font-semibold text-foreground">{ev.action}:</span>{' '}
                  <span className="text-muted-foreground">{ev.text}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Real Live Match Stats Strip */}
      {showStatsBar && (
        <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-border/70 bg-surface-2/80 px-3 py-2 text-center text-[11px]">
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
