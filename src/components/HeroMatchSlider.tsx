import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pin,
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
  onTogglePin: (id: string) => void;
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
  activeSourcesCount,
  timezone,
  isMatchAlertActive,
  onToggleAlert,
  onTogglePin,
  onPlayChannel,
}) => {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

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
  const featuredChannel = featured.recommended_channels?.[0] || null;

  const goPrev = () => setIndex((prev) => (prev - 1 + safeCount) % safeCount);
  const goNext = () => setIndex((prev) => (prev + 1) % safeCount);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null || safeCount <= 1) return;
        const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(dx) > 45) {
          if (dx < 0) goNext();
          else goPrev();
        }
      }}
      className="bento-tile group relative min-h-[285px] overflow-hidden bg-[#060910] text-white sm:min-h-[320px]"
    >
      {/* Stadium 3D / Atmospheric Backdrop (Preserves exact Hero visual design) */}
      {show3dHero && (
        <div className="absolute inset-0">
          <StadiumScene />
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1220] via-[#0B1220]/70 to-[#0B1220]/45"
      />

      {/* Left / Right Side Slider Controls (Tablet & Desktop — mobile uses swipe + bottom controls so crests never overlap) */}
      {safeCount > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous featured match"
            className="absolute left-3 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white/90 backdrop-blur transition hover:border-primary hover:bg-primary hover:text-black sm:inline-flex"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next featured match"
            className="absolute right-3 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white/90 backdrop-blur transition hover:border-primary hover:bg-primary hover:text-black sm:inline-flex"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
      )}

      <div
        key={featured.id}
        className="relative z-10 flex h-full min-h-[268px] flex-col justify-between p-3.5 transition-opacity duration-300 sm:min-h-[320px] sm:p-6"
      >
        {/* Top Row: League Logo + Name + Live/Ended Badge | Country Flag + Country/Venue */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/leagues/${featured.league_slug}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/60 px-2.5 py-1 text-xs font-bold backdrop-blur transition hover:border-primary/60"
            >
              {leagueMeta?.logo && (
                <img
                  src={leagueMeta.logo}
                  alt={featured.league_name}
                  referrerPolicy="no-referrer"
                  className="h-4 w-4 shrink-0 object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
              <span>{featured.league_name}</span>
            </Link>

            {featuredLive ? (
              <LiveMatchClock match={featured} variant="hero" />
            ) : featuredFinished ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-extrabold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                ENDED · {featured.status_short || 'FT'}
              </span>
            ) : heroModeUsed === 'live' ? null : (
              <span className="inline-flex items-center gap-1 rounded-lg border border-primary/35 bg-primary/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-primary">
                <Radio className="h-3 w-3" />
                Upcoming Featured
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {safeCount > 1 && (
              <span className="rounded-lg border border-white/15 bg-black/50 px-2 py-0.5 font-mono text-[10px] font-bold text-white/80 tabular-nums backdrop-blur">
                {activeIdx + 1} / {safeCount}
              </span>
            )}
            <span className="hidden items-center gap-1.5 rounded-lg border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] font-semibold text-white/85 backdrop-blur sm:inline-flex">
              {leagueMeta?.flag && (
                <img
                  src={leagueMeta.flag}
                  alt={leagueMeta.country || ''}
                  referrerPolicy="no-referrer"
                  className="h-3 w-4 rounded-[2px] object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
              <span>{featured.venue || leagueMeta?.country || 'International'}</span>
            </span>
          </div>
        </div>

        {/* Center Matchup Row: Home Club Crest+Name | Score/Kickoff + Countdown | Away Club Crest+Name */}
        <div className="my-auto grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 px-0.5 py-3 sm:gap-6 sm:px-10 sm:py-4">
          <Link
            to={`/teams/${encodeURIComponent(featured.home_name.toLowerCase().replace(/\s+/g, '-'))}`}
            className="flex min-w-0 flex-col items-center gap-1.5 text-center transition hover:opacity-90 sm:gap-2"
          >
            <TeamCrest
              name={featured.home_name}
              short={featured.home_short}
              logo={featured.home_logo}
              color={featured.home_color}
              size="lg"
            />
            <span className="line-clamp-2 w-full break-words font-heading text-xs font-extrabold leading-tight sm:text-base">
              {featured.home_name}
            </span>
          </Link>

          <div className="min-w-0 space-y-1.5 text-center sm:space-y-2">
            <div className="rounded-2xl border border-white/15 bg-black/65 px-3 py-2 shadow-2xl backdrop-blur-md sm:px-7 sm:py-3.5">
              <div className="font-heading text-xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
                {featured.home_score !== null && featured.away_score !== null
                  ? `${featured.home_score} : ${featured.away_score}`
                  : formatKickoffTime(featured.kickoff, timezone)}
              </div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-white/75">
                {featuredLive
                  ? featured.status_short === 'HT'
                    ? 'Half Time'
                    : featured.added_time && featured.added_time > 0
                    ? `Stoppage +${featured.added_time}'`
                    : 'Live In Play'
                  : featuredFinished
                  ? `Ended (${featured.status_short || 'FT'})`
                  : formatMatchDate(featured.kickoff, timezone)}
              </div>
            </div>

            {featuredUpcoming && (
              <UpcomingCountdown
                kickoff={featured.kickoff}
                variant="hero"
                startLabel={`${formatMatchDate(featured.kickoff, timezone)} · ${formatKickoffTime(featured.kickoff, timezone)}`}
              />
            )}
          </div>

          <Link
            to={`/teams/${encodeURIComponent(featured.away_name.toLowerCase().replace(/\s+/g, '-'))}`}
            className="flex min-w-0 flex-col items-center gap-2 text-center transition hover:opacity-90"
          >
            <TeamCrest
              name={featured.away_name}
              short={featured.away_short}
              logo={featured.away_logo}
              color={featured.away_color}
              size="lg"
            />
            <span className="line-clamp-2 font-heading text-xs font-extrabold leading-tight sm:text-base">
              {featured.away_name}
            </span>
          </Link>
        </div>

        {/* Bottom Actions + Slider Dots */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/matches/${featured.id}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-extrabold text-primary-foreground shadow-lg transition hover:opacity-90"
              >
                Match Center
                <ArrowUpRight className="h-4 w-4" />
              </Link>

              {featuredChannel && (
                <button
                  type="button"
                  onClick={() => {
                    if (featuredChannel.stream_url) {
                      onPlayChannel(featuredChannel);
                      navigate(`/tv/channel/${featuredChannel.id}`);
                    } else {
                      navigate(`/matches/${featured.id}`);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-primary/50 bg-black/65 px-3 text-xs font-bold text-white backdrop-blur hover:border-primary"
                >
                  {featuredChannel.logo ? (
                    <img
                      src={featuredChannel.logo}
                      alt={featuredChannel.name}
                      referrerPolicy="no-referrer"
                      className="h-4 w-4 rounded-sm object-contain"
                    />
                  ) : (
                    <Tv className="h-3.5 w-3.5 text-primary" />
                  )}
                  <span className="max-w-[120px] truncate">{featuredChannel.name.replace(' p13', '')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleAlert(featured.id)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold backdrop-blur transition-colors ${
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
                {isMatchAlertActive(featured.id) ? 'Alerts On' : 'Notify'}
              </button>

              <button
                type="button"
                onClick={() => onTogglePin(featured.id)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/20 bg-black/55 px-3 text-xs font-bold text-white backdrop-blur hover:border-[#3B82F6]"
              >
                <Pin className="h-3.5 w-3.5 text-[#3B82F6]" />
                Pin
              </button>
            </div>

            <span className="text-[11px] text-white/70">
              {activeSourcesCount ? `${activeSourcesCount} live sources · ` : ''}
              {timezone}
            </span>
          </div>

          {/* Clickable Slider Pagination Indicators (+ Mobile Prev/Next Arrows) */}
          {safeCount > 1 && (
            <div className="flex items-center justify-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous featured match"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/90 backdrop-blur transition hover:border-primary hover:text-primary sm:hidden"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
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
                      className={`h-2 rounded-full transition-all duration-300 ${
                        active
                          ? slLive
                            ? 'w-7 bg-[#EF4444]'
                            : 'w-7 bg-primary'
                          : 'w-2 bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  );
                })}
              </div>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next featured match"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/90 backdrop-blur transition hover:border-primary hover:text-primary sm:hidden"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
