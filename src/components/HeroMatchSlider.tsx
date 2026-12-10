import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  CheckCircle2,
  Play,
  Radio,
  Tv,
} from 'lucide-react';
import { LiveMatchClock, UpcomingCountdown } from './MatchLiveVisuals';
import { StadiumScene } from './StadiumScene';
import { TeamCrest } from './TeamCrest';
import type { LeagueItem, MatchItem, TvChannel } from '../types';
import { formatKickoffTime, formatMatchDate, isLiveMatch } from '../utils';

interface HeroMatchSliderProps {
  slides: MatchItem[];
  leagues: LeagueItem[];
  heroModeUsed?: 'live' | 'upcoming' | 'manual';
  intervalSec?: number;
  show3dHero?: boolean;
  activeSourcesCount?: number;
  timezone: string;
  isMatchAlertActive: (id: string) => boolean;
  onToggleAlert: (id: string) => void;
  onTogglePin?: (id: string) => void;
  onPlayChannel: (ch: TvChannel) => void;
}

function isFinishedMatch(m: MatchItem): boolean {
  const st = (m.status_short || '').toUpperCase();
  return ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes(st) || m.status === 'finished';
}

export const HeroMatchSlider: React.FC<HeroMatchSliderProps> = ({
  slides,
  leagues,
  heroModeUsed = 'upcoming',
  intervalSec = 5,
  show3dHero = true,
  timezone,
  isMatchAlertActive,
  onToggleAlert,
  onPlayChannel,
}) => {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const swipeStartX = useRef<number | null>(null);
  const didDrag = useRef(false);

  const safeCount = slides.length;
  const activeIdx = safeCount > 0 ? index % safeCount : 0;
  const featured = safeCount > 0 ? slides[activeIdx] : null;

  useEffect(() => {
    if (safeCount <= 1 || paused) return;
    const ms = Math.min(Math.max(intervalSec, 3), 20) * 1000;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % safeCount);
    }, ms);
    return () => window.clearInterval(timer);
  }, [safeCount, paused, intervalSec]);

  useEffect(() => {
    if (index >= safeCount && safeCount > 0) {
      setIndex(0);
    }
  }, [safeCount, index]);

  if (!featured) return null;

  const leagueMeta = leagues.find((l) => l.slug === featured.league_slug);
  const featuredFinished = isFinishedMatch(featured);
  const featuredLive = !featuredFinished && isLiveMatch(featured.status_short, featured.status);
  const featuredUpcoming = !featuredLive && !featuredFinished;
  // Strictly Admin-assigned channel only (hidden by default unless explicitly assigned in Admin Dashboard)
  const adminChannel = featured.recommended_channels?.[0] || null;

  const goPrev = () => setIndex((prev) => (prev - 1 + safeCount) % safeCount);
  const goNext = () => setIndex((prev) => (prev + 1) % safeCount);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        swipeStartX.current = null;
        setDragging(false);
      }}
      onMouseDown={(e) => {
        if (safeCount <= 1 || e.button !== 0) return;
        swipeStartX.current = e.clientX;
        didDrag.current = false;
        setDragging(true);
      }}
      onMouseUp={(e) => {
        if (swipeStartX.current === null || safeCount <= 1) return;
        const dx = e.clientX - swipeStartX.current;
        swipeStartX.current = null;
        setDragging(false);
        if (Math.abs(dx) > 48) {
          didDrag.current = true;
          if (dx < 0) goNext();
          else goPrev();
          window.setTimeout(() => {
            didDrag.current = false;
          }, 80);
        }
      }}
      onClickCapture={(e) => {
        if (didDrag.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onTouchStart={(e) => {
        swipeStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (swipeStartX.current === null || safeCount <= 1) return;
        const dx = (e.changedTouches[0]?.clientX ?? swipeStartX.current) - swipeStartX.current;
        swipeStartX.current = null;
        if (Math.abs(dx) > 42) {
          if (dx < 0) goNext();
          else goPrev();
        }
      }}
      className={`bento-tile group relative min-h-[215px] overflow-hidden bg-[#060910] text-white sm:min-h-[305px] ${
        safeCount > 1 ? (dragging ? 'cursor-grabbing select-none' : 'cursor-grab') : ''
      }`}
    >
      {/* Stadium 3D Atmospheric Backdrop */}
      {show3dHero && (
        <div className="absolute inset-0">
          <StadiumScene />
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1220] via-[#0B1220]/72 to-[#0B1220]/45"
      />

      <div
        key={featured.id}
        className="relative z-10 flex h-full min-h-[215px] flex-col justify-between gap-2.5 p-3.5 transition-opacity duration-300 sm:min-h-[305px] sm:gap-3 sm:p-6"
      >
        {/* Top Row: League Logo + Name + Live/Finished Badge | Slide Counter */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <Link
              to={`/leagues/${featured.league_slug}`}
              className="gl-logo-slide inline-flex min-w-0 items-center gap-1.5 rounded-xl border border-white/15 bg-black/55 px-2.5 py-1 text-[11px] font-bold shadow-lg backdrop-blur-md transition hover:border-primary/60 sm:gap-2 sm:px-3 sm:py-1.5 sm:text-xs"
            >
              {leagueMeta?.logo && (
                <img
                  src={leagueMeta.logo}
                  alt={featured.league_name}
                  referrerPolicy="no-referrer"
                  className="logo-3d h-4 w-4 shrink-0 object-contain sm:h-5 sm:w-5"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
              <span className="truncate">{featured.league_name}</span>
            </Link>

            {featuredLive ? (
              <LiveMatchClock match={featured} variant="hero" />
            ) : featuredFinished ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-2 py-1 text-[11px] font-extrabold text-emerald-300 sm:px-2.5 sm:text-xs">
                <CheckCircle2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                {featured.status_short || 'FT'}
              </span>
            ) : heroModeUsed === 'live' ? null : (
              <span className="hidden items-center gap-1 rounded-xl border border-primary/35 bg-primary/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-primary sm:inline-flex">
                <Radio className="h-3 w-3" />
                Featured
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {safeCount > 1 && (
              <span className="rounded-lg border border-white/15 bg-black/50 px-2 py-0.5 font-mono text-[10px] font-bold text-white/85 tabular-nums backdrop-blur">
                {activeIdx + 1}/{safeCount}
              </span>
            )}
            <span className="hidden items-center gap-1.5 rounded-xl border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] font-semibold text-white/85 backdrop-blur md:inline-flex">
              {leagueMeta?.flag && (
                <img
                  src={leagueMeta.flag}
                  alt={leagueMeta.country || ''}
                  referrerPolicy="no-referrer"
                  className="h-3.5 w-5 rounded-[2px] object-cover shadow-sm"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
              <span>{featured.venue || leagueMeta?.country || 'International'}</span>
            </span>
          </div>
        </div>

        {/* Center Matchup Row with High-Contrast 3D Crests */}
        <div className="my-auto grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 py-1 sm:gap-6 sm:px-6 sm:py-3">
          <Link
            to={`/teams/${encodeURIComponent(featured.home_name.toLowerCase().replace(/\s+/g, '-'))}`}
            className="flex min-w-0 flex-col items-center gap-1.5 text-center transition hover:opacity-95 sm:gap-2"
          >
            <TeamCrest
              name={featured.home_name}
              short={featured.home_short}
              logo={featured.home_logo}
              fallbackLogos={featured.home_logos}
              color={featured.home_color}
              size="lg"
              animate
              onDarkSurface
            />
            <span className="line-clamp-2 w-full break-words font-heading text-[11px] font-extrabold leading-tight sm:text-base">
              {featured.home_name}
            </span>
          </Link>

          <div className="min-w-0 space-y-1 text-center sm:space-y-2">
            <div className="rounded-2xl border border-white/15 bg-black/65 px-3 py-2 shadow-[0_14px_34px_-10px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md sm:px-8 sm:py-3.5">
              <div className="font-heading text-xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
                {featured.home_score !== null && featured.away_score !== null
                  ? `${featured.home_score} : ${featured.away_score}`
                  : formatKickoffTime(featured.kickoff, timezone)}
              </div>
              <div className="mt-0.5 text-[9.5px] font-bold uppercase tracking-wider text-white/75 sm:mt-1 sm:text-[10px]">
                {featuredLive
                  ? featured.status_short === 'HT'
                    ? 'Half Time'
                    : featured.added_time && featured.added_time > 0
                    ? `Stoppage +${featured.added_time}'`
                    : 'Live In Play'
                  : featuredFinished
                  ? `Finished (${featured.status_short || 'FT'})`
                  : formatMatchDate(featured.kickoff, timezone)}
              </div>
            </div>

            {featuredUpcoming && (
              <div className="hidden sm:block">
                <UpcomingCountdown
                  kickoff={featured.kickoff}
                  variant="hero"
                  startLabel={`${formatMatchDate(featured.kickoff, timezone)} · ${formatKickoffTime(featured.kickoff, timezone)}`}
                />
              </div>
            )}
          </div>

          <Link
            to={`/teams/${encodeURIComponent(featured.away_name.toLowerCase().replace(/\s+/g, '-'))}`}
            className="flex min-w-0 flex-col items-center gap-1.5 text-center transition hover:opacity-95 sm:gap-2"
          >
            <TeamCrest
              name={featured.away_name}
              short={featured.away_short}
              logo={featured.away_logo}
              fallbackLogos={featured.away_logos}
              color={featured.away_color}
              size="lg"
              animate
              onDarkSurface
            />
            <span className="line-clamp-2 w-full break-words font-heading text-[11px] font-extrabold leading-tight sm:text-base">
              {featured.away_name}
            </span>
          </Link>
        </div>

        {/* Bottom Actions + Clean Swipe Indicator Dots */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-1 items-center justify-center gap-2 sm:justify-start">
              <Link
                to={`/matches/${featured.id}`}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-extrabold text-primary-foreground shadow-lg shadow-primary/25 transition hover:opacity-90 sm:min-h-[38px]"
              >
                Match Center
                <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Link>

              {/* Strictly Admin-Assigned Live Broadcast Channel Only */}
              {adminChannel && !featuredFinished && (
                <button
                  type="button"
                  onClick={() => {
                    if (adminChannel.stream_url) {
                      onPlayChannel(adminChannel);
                      navigate(`/tv/channel/${adminChannel.id}`);
                    } else {
                      navigate(`/matches/${featured.id}`);
                    }
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-primary/60 bg-primary/20 px-3 text-xs font-extrabold text-white shadow-md backdrop-blur hover:bg-primary hover:text-primary-foreground sm:min-h-[38px]"
                >
                  {adminChannel.logo ? (
                    <img
                      src={adminChannel.logo}
                      alt={adminChannel.name}
                      referrerPolicy="no-referrer"
                      className="h-4 w-4 rounded-sm object-contain"
                    />
                  ) : (
                    <Tv className="h-3.5 w-3.5 text-primary" />
                  )}
                  <Play className="h-3 w-3 fill-current" />
                  <span className="max-w-[105px] truncate sm:max-w-[125px]">{adminChannel.name.replace(' p13', '')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleAlert(featured.id)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold backdrop-blur transition-colors sm:min-h-[38px] ${
                  isMatchAlertActive(featured.id)
                    ? 'border-primary bg-primary/25 text-white'
                    : 'border-white/20 bg-black/55 text-white hover:border-primary/60'
                }`}
              >
                {isMatchAlertActive(featured.id) ? (
                  <BellRing className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <Bell className="h-3.5 w-3.5 text-primary" />
                )}
                <span>{isMatchAlertActive(featured.id) ? 'Alerts On' : 'Notify'}</span>
              </button>
            </div>

            <span className="hidden text-[11px] font-medium text-white/65 sm:inline">{timezone}</span>
          </div>

          {safeCount > 1 && (
            <div className="flex items-center justify-center gap-1.5">
              {slides.map((sl, i) => {
                const active = i === activeIdx;
                const slLive = !isFinishedMatch(sl) && isLiveMatch(sl.status_short, sl.status);
                return (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-label={`Slide ${i + 1}: ${sl.home_short} vs ${sl.away_short}`}
                    title={`${sl.home_name} vs ${sl.away_name} (${sl.league_name})`}
                    className={`h-1.5 rounded-full transition-all duration-300 sm:h-2 ${
                      active
                        ? slLive
                          ? 'w-6 bg-[#EF4444] sm:w-7'
                          : 'w-6 bg-primary sm:w-7'
                        : 'w-1.5 bg-white/30 hover:bg-white/60 sm:w-2'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
