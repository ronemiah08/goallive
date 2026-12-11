import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Clock,
  Flag,
  Flame,
  Radio,
  ShieldAlert,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react';
import type { LiveAnimationEventType, LiveMatchEventAlert, MatchItem } from '../types';
import { isLiveMatch } from '../utils';

// Single shared 1-second clock pulse for the whole application (zero per-card interval bloat)
const tickListeners = new Set<() => void>();
let globalTickInterval: number | null = null;
let globalNowMs = Date.now();

function subscribeSecondTick(cb: () => void): () => void {
  tickListeners.add(cb);
  if (globalTickInterval === null && typeof window !== 'undefined') {
    globalTickInterval = window.setInterval(() => {
      globalNowMs = Date.now();
      tickListeners.forEach((fn) => fn());
    }, 1000);
  }
  return () => {
    tickListeners.delete(cb);
    if (tickListeners.size === 0 && globalTickInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(globalTickInterval);
      globalTickInterval = null;
    }
  };
}

export function useNowSecond(): number {
  const [now, setNow] = useState<number>(() => globalNowMs || Date.now());
  useEffect(() => {
    return subscribeSecondTick(() => setNow(globalNowMs));
  }, []);
  return now;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function computeLiveClockParts(match: MatchItem, nowMs: number): {
  isLive: boolean;
  isHalftime: boolean;
  isExtraTime: boolean;
  isStoppage: boolean;
  mainMinute: number;
  addedMinute: number | null;
  seconds: number;
  displayFull: string;
  displayCompact: string;
} {
  const statusShort = (match.status_short || '').toUpperCase();
  const isFinished =
    ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED', 'CANC', 'PST', 'ABD', 'AWD'].includes(statusShort) ||
    match.status === 'finished';
  const isLive = !isFinished && isLiveMatch(match.status_short, match.status);
  const isHalftime = isLive && statusShort === 'HT';
  const isExtraTime = isLive && statusShort === 'ET';

  if (isFinished || !isLive || isHalftime) {
    return {
      isLive: isHalftime,
      isHalftime,
      isExtraTime: false,
      isStoppage: false,
      mainMinute: isHalftime ? 45 : 0,
      addedMinute: null,
      seconds: 0,
      displayFull: isFinished ? `Finished · ${statusShort || 'FT'}` : isHalftime ? 'HALF TIME' : match.clock_display || statusShort || 'NS',
      displayCompact: isFinished ? 'Finished' : isHalftime ? 'HT' : match.clock_display || statusShort || 'NS',
    };
  }

  const syncedAtMs = match.clock_synced_at ? Date.parse(match.clock_synced_at) : NaN;
  const kickoffMs = match.kickoff ? Date.parse(match.kickoff) : NaN;

  // Guard against stale feed: if kickoff was > 165 minutes ago and status isn't ET, freeze clock instead of fake counting
  const staleFeed = Number.isFinite(kickoffMs) && nowMs - kickoffMs > 165 * 60_000 && !isExtraTime;
  const elapsedSec = staleFeed
    ? 0
    : Number.isFinite(syncedAtMs)
    ? Math.max(0, Math.min(59, Math.floor((nowMs - syncedAtMs) / 1000)))
    : 0;

  const baseMinute =
    match.minute ??
    (typeof match.clock_seconds === 'number' ? Math.floor(match.clock_seconds / 60) : 1);
  const subMinuteSec =
    typeof match.clock_seconds === 'number' && match.clock_seconds >= 0
      ? match.clock_seconds % 60
      : 0;

  let totalSec = baseMinute * 60 + subMinuteSec + elapsedSec;

  const addedMinute = typeof match.added_time === 'number' && match.added_time > 0 ? match.added_time : null;
  const is1HStoppage = statusShort === '1H' && (baseMinute >= 45 || (addedMinute !== null && baseMinute >= 44));
  const is2HStoppage =
    (statusShort === '2H' || (!statusShort && baseMinute >= 46)) &&
    (baseMinute >= 90 || (addedMinute !== null && baseMinute >= 89));
  const isEtStoppage = isExtraTime && (baseMinute >= 120 || (addedMinute !== null && baseMinute >= 105));
  const isStoppage = addedMinute !== null || is1HStoppage || is2HStoppage || isEtStoppage;

  // Regulation boundary cap (allow real stoppage extension up to announced added time + 2m ref allowance, or max +10m)
  const regCapMin = isExtraTime ? 120 : statusShort === '1H' ? 45 : 90;
  const maxMinuteAllowed = isStoppage
    ? regCapMin + Math.min(15, (addedMinute ?? 6) + 2)
    : regCapMin;
  const maxSecAllowed = maxMinuteAllowed * 60 + 59;

  if (totalSec > maxSecAllowed) {
    totalSec = isStoppage ? maxSecAllowed : regCapMin * 60;
  }

  const mainMinute = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  const prefix = isExtraTime ? 'ET ' : '';

  return {
    isLive: true,
    isHalftime: false,
    isExtraTime,
    isStoppage: Boolean(isStoppage && addedMinute !== null && addedMinute > 0),
    mainMinute,
    addedMinute,
    seconds,
    displayFull: `${prefix}${pad2(mainMinute)}:${pad2(seconds)}`,
    displayCompact: `${prefix}${mainMinute}:${pad2(seconds)}`,
  };
}

export const LiveMatchClock: React.FC<{
  match: MatchItem;
  variant?: 'compact' | 'hero' | 'ticker';
}> = ({ match, variant = 'compact' }) => {
  const nowMs = useNowSecond();
  const clk = computeLiveClockParts(match, nowMs);

  if (!clk.isLive) return null;

  if (clk.isHalftime) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 font-heading font-extrabold uppercase tracking-wider text-amber-400 tabular-nums ${
          variant === 'hero' ? 'px-3 py-1 text-xs' : 'px-1.5 py-0.5 text-[10px]'
        }`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        HT
      </span>
    );
  }

  if (variant === 'hero') {
    return (
      <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
        <span className="inline-flex items-center gap-2 rounded-lg bg-live px-3 py-1 font-heading text-xs font-extrabold tracking-wider text-white tabular-nums shadow-sm">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
          </span>
          <span>LIVE</span>
          <span className="border-l border-white/30 pl-2 font-mono text-sm">{clk.displayFull}</span>
        </span>
        {clk.isStoppage && clk.addedMinute !== null && (
          <span className="inline-flex items-center rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1 font-mono text-xs font-extrabold text-amber-300 tabular-nums">
            +{clk.addedMinute}&apos;
          </span>
        )}
        {clk.isExtraTime && (
          <span className="inline-flex items-center rounded-lg border border-sky-400/50 bg-sky-500/20 px-2 py-1 font-heading text-xs font-extrabold text-sky-300">
            ET
          </span>
        )}
      </div>
    );
  }

  if (variant === 'ticker') {
    return (
      <span className="inline-flex items-center gap-1 font-heading font-bold text-live tabular-nums">
        <span className="h-1.5 w-1.5 rounded-full bg-live live-dot" />
        <span>{clk.displayCompact}</span>
      </span>
    );
  }

  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="inline-flex items-center gap-1 rounded-md bg-live/15 px-1.5 py-0.5 font-heading text-[10px] font-extrabold text-live tabular-nums">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-live opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-live" />
        </span>
        <span>{clk.displayCompact}</span>
      </span>
      {clk.isStoppage && clk.addedMinute !== null && (
        <span className="font-heading text-[9px] font-bold text-amber-400 tabular-nums">+{clk.addedMinute}m added</span>
      )}
    </div>
  );
};

export function formatCountdownParts(kickoffIso: string, nowMs: number): {
  valid: boolean;
  isPast: boolean;
  isImminent: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  compactLabel: string;
  fullLabel: string;
} {
  const target = Date.parse(kickoffIso || '');
  if (!Number.isFinite(target)) {
    return {
      valid: false,
      isPast: false,
      isImminent: false,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactLabel: '',
      fullLabel: '',
    };
  }
  const diffSec = Math.floor((target - nowMs) / 1000);
  if (diffSec <= 0) {
    return {
      valid: true,
      isPast: true,
      isImminent: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactLabel: 'Starting',
      fullLabel: 'Kick-off imminent',
    };
  }

  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  const isImminent = diffSec <= 3600;

  let compactLabel = '';
  let fullLabel = '';

  if (days > 0) {
    compactLabel = `in ${days}d ${hours}h`;
    fullLabel = `${days}d ${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  } else if (hours > 0) {
    compactLabel = `in ${hours}h ${pad2(minutes)}m`;
    fullLabel = `${hours}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  } else {
    compactLabel = `in ${minutes}m ${pad2(seconds)}s`;
    fullLabel = `${pad2(minutes)}m ${pad2(seconds)}s`;
  }

  return { valid: true, isPast: false, isImminent, days, hours, minutes, seconds, compactLabel, fullLabel };
}

export const UpcomingCountdown: React.FC<{
  kickoff: string;
  variant?: 'compact' | 'hero';
  startLabel?: string;
}> = ({ kickoff, variant = 'compact', startLabel }) => {
  const nowMs = useNowSecond();
  const cd = formatCountdownParts(kickoff, nowMs);
  if (!cd.valid) return null;

  if (variant === 'hero') {
    return (
      <div className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-xl border border-primary/35 bg-primary/10 px-3.5 py-1.5 text-xs font-bold text-primary tabular-nums">
        {startLabel && (
          <span className="text-[11px] font-semibold text-white/90">
            Starts {startLabel}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <Timer className="h-3.5 w-3.5 shrink-0" />
          <span className="font-mono text-xs font-extrabold sm:text-sm">{cd.fullLabel} left</span>
        </span>
      </div>
    );
  }

  return (
    <span
      className={`block font-heading text-[10px] font-semibold tabular-nums ${
        cd.isImminent ? 'text-primary' : 'text-muted-foreground'
      }`}
    >
      {cd.compactLabel}
    </span>
  );
};

interface EventTheme {
  accentClass: string;
  bgClass: string;
  borderClass: string;
  badge: string;
  icon: React.ReactNode;
}

function getEventTheme(type: LiveAnimationEventType): EventTheme {
  switch (type) {
    case 'goal':
      return {
        accentClass: 'text-emerald-400',
        bgClass: 'from-emerald-500/20 via-primary/15 to-transparent',
        borderClass: 'border-emerald-400/50',
        badge: 'GOAL!',
        icon: <Flame className="h-5 w-5 text-emerald-400" />,
      };
    case 'half_time':
      return {
        accentClass: 'text-amber-400',
        bgClass: 'from-amber-500/20 via-amber-500/5 to-transparent',
        borderClass: 'border-amber-400/50',
        badge: 'HALF TIME',
        icon: <Clock className="h-5 w-5 text-amber-400" />,
      };
    case 'red_card':
      return {
        accentClass: 'text-rose-400',
        bgClass: 'from-rose-600/25 via-rose-500/10 to-transparent',
        borderClass: 'border-rose-500/60',
        badge: 'RED CARD',
        icon: <span className="inline-block h-5 w-3.5 rounded-[2px] bg-rose-500 shadow-sm" />,
      };
    case 'yellow_card':
      return {
        accentClass: 'text-amber-300',
        bgClass: 'from-amber-400/20 via-amber-400/5 to-transparent',
        borderClass: 'border-amber-400/50',
        badge: 'YELLOW CARD',
        icon: <span className="inline-block h-5 w-3.5 rounded-[2px] bg-amber-400 shadow-sm" />,
      };
    case 'foul':
      return {
        accentClass: 'text-orange-400',
        bgClass: 'from-orange-500/20 via-orange-500/5 to-transparent',
        borderClass: 'border-orange-400/50',
        badge: 'FOUL CALLED',
        icon: <ShieldAlert className="h-5 w-5 text-orange-400" />,
      };
    case 'extra_time':
      return {
        accentClass: 'text-sky-400',
        bgClass: 'from-sky-500/20 via-sky-500/5 to-transparent',
        borderClass: 'border-sky-400/50',
        badge: 'ADDED / EXTRA TIME',
        icon: <Timer className="h-5 w-5 text-sky-400" />,
      };
    case 'full_time':
      return {
        accentClass: 'text-primary',
        bgClass: 'from-primary/20 via-primary/5 to-transparent',
        borderClass: 'border-primary/50',
        badge: 'FULL TIME',
        icon: <Trophy className="h-5 w-5 text-primary" />,
      };
    case 'kickoff':
    default:
      return {
        accentClass: 'text-live',
        bgClass: 'from-live/20 via-live/5 to-transparent',
        borderClass: 'border-live/50',
        badge: 'KICK-OFF LIVE',
        icon: <Radio className="h-5 w-5 text-live" />,
      };
  }
}

export const LiveEventAnimationBanner: React.FC<{
  event: LiveMatchEventAlert | null;
  compact?: boolean;
}> = ({ event, compact = false }) => {
  if (!event) return null;
  const theme = getEventTheme(event.type);

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={event.id}
        initial={{ opacity: 0, y: -12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className={`relative overflow-hidden rounded-2xl border bg-gradient-to-r ${theme.bgClass} ${theme.borderClass} bg-surface ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5 sm:px-5'
        }`}
      >
        {/* Subtle kinetic sweep on goal / red card / HT / ET */}
        <motion.div
          aria-hidden="true"
          initial={{ x: '-100%', opacity: 0.6 }}
          animate={{ x: '180%', opacity: 0 }}
          transition={{ duration: 1.15, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <motion.div
              initial={{ scale: 0.6, rotate: event.type === 'yellow_card' || event.type === 'red_card' ? -18 : 0 }}
              animate={{ scale: [0.6, 1.15, 1], rotate: 0 }}
              transition={{ duration: 0.45 }}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border/80 bg-surface-2"
            >
              {theme.icon}
            </motion.div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`font-heading text-[11px] font-extrabold uppercase tracking-wider ${theme.accentClass}`}>
                  {theme.badge}
                </span>
                {event.minute !== null && event.minute > 0 && (
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-bold text-foreground tabular-nums">
                    {event.minute}
                    {event.added_time ? `+${event.added_time}` : ''}&apos;
                  </span>
                )}
                {event.scoreLine && (
                  <span className="font-heading text-xs font-extrabold text-foreground tabular-nums">
                    {event.scoreLine}
                  </span>
                )}
              </div>
              <p className="truncate font-heading text-sm font-extrabold text-foreground">{event.title}</p>
              <p className="truncate text-xs text-muted-foreground">{event.detail}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            {event.type === 'goal' && <Zap className="h-3.5 w-3.5 text-emerald-400" />}
            {event.type === 'foul' && <AlertTriangle className="h-3.5 w-3.5 text-orange-400" />}
            {event.type === 'half_time' && <Flag className="h-3.5 w-3.5 text-amber-400" />}
            <span className="hidden sm:inline">Live Match Event</span>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};

/**
 * Global floating 3D "GOAL!" Celebration Popup Overlay.
 * Triggered automatically whenever a live match emits a fresh goal event.
 */
export const GoalCelebrationOverlay: React.FC<{
  event: LiveMatchEventAlert | null;
  onDismiss: () => void;
  onOpenMatch: (matchId: string) => void;
}> = ({ event, onDismiss, onOpenMatch }) => {
  useEffect(() => {
    if (!event) return;
    const t = window.setTimeout(onDismiss, 6500);
    return () => window.clearTimeout(t);
  }, [event, onDismiss]);

  return (
    <AnimatePresence>
      {event && (
        <motion.div
          key={event.id}
          initial={{ opacity: 0, y: -36, scale: 0.88 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -24, scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          className="fixed left-1/2 top-16 z-[70] w-[min(92vw,420px)] -translate-x-1/2 sm:top-20"
        >
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              onOpenMatch(event.matchId);
              onDismiss();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenMatch(event.matchId);
                onDismiss();
              }
            }}
            className="gl-goal-pop relative cursor-pointer overflow-hidden rounded-2xl border-2 border-[#22C55E]/70 bg-gradient-to-br from-[#0B1220]/95 via-[#0F241A]/95 to-[#0B1220]/95 p-4 text-white shadow-[0_24px_60px_-14px_rgba(34,197,94,0.65),inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-xl"
          >
            <div
              aria-hidden="true"
              className="gl-goal-shimmer pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-[#22C55E]/20 to-transparent"
            />
            <div className="relative z-10 flex items-center gap-3.5">
              <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#22C55E] to-emerald-600 text-[#07130C] shadow-[0_0_24px_rgba(34,197,94,0.75)]">
                <span className="absolute inset-0 animate-ping rounded-2xl bg-[#22C55E]/40" />
                <Flame className="relative h-6 w-6 fill-current" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-heading text-base font-black uppercase tracking-widest text-[#22C55E] drop-shadow-[0_0_10px_rgba(34,197,94,0.7)]">
                    GOAL!
                  </span>
                  {event.minute !== null && event.minute > 0 && (
                    <span className="rounded-md bg-[#22C55E]/20 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-[#22C55E] tabular-nums">
                      {event.minute}
                      {event.added_time ? `+${event.added_time}` : ''}&apos;
                    </span>
                  )}
                  {event.scoreLine && (
                    <span className="ml-auto rounded-lg border border-white/15 bg-black/50 px-2 py-0.5 font-heading text-sm font-black text-white tabular-nums">
                      {event.scoreLine}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-heading text-sm font-extrabold text-white">
                  {event.teamName || event.title}
                </p>
                <p className="truncate text-xs text-white/75">{event.detail}</p>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

