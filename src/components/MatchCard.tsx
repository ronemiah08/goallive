import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellRing, CheckCircle2, Eye, Flame, Pin, ShieldAlert, Star, Tv } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { MatchItem } from '../types';
import { formatKickoffTime, formatMatchDate, isLiveMatch } from '../utils';
import { LiveMatchClock, UpcomingCountdown } from './MatchLiveVisuals';
import { TeamCrest } from './TeamCrest';

interface MatchCardProps {
  match: MatchItem;
  compact?: boolean;
  showOdds?: boolean;
}

export const MatchCard: React.FC<MatchCardProps> = ({ match: rawMatch, compact = false }) => {
  const {
    timezone,
    isFavorite,
    toggleFavorite,
    isMatchAlertActive,
    toggleMatchAlert,
    liveMatchesById,
    spoilerFree,
    isMatchPinned,
    togglePinMatch,
  } = useApp();
  const [revealed, setRevealed] = useState(false);

  const match = liveMatchesById[rawMatch.id] ? { ...rawMatch, ...liveMatchesById[rawMatch.id] } : rawMatch;

  const statusShortUpper = (match.status_short || '').toUpperCase();
  const finished =
    ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes(statusShortUpper) || match.status === 'finished';
  const live = !finished && isLiveMatch(match.status_short, match.status);
  const upcoming = !live && !finished;
  const fav = isFavorite('matches', match.id);
  const alertOn = isMatchAlertActive(match.id);
  const pinned = isMatchPinned(match.id);

  // Strictly show ONLY the 1st Admin-assigned TV channel (never auto-suggested!)
  const topChannel = match.recommended_channels?.[0] || null;
  const matchLabel = `${match.home_name} vs ${match.away_name}`;
  const maskScore = spoilerFree && !revealed && (live || finished);
  const recentGoal = live && match.last_event?.type === 'goal';
  const hasVarNote = Boolean(
    live &&
      match.events?.some((e) => `${e.detail}`.toLowerCase().includes('var') || `${e.detail}`.toLowerCase().includes('pen'))
  );

  const startDateShort = formatMatchDate(match.kickoff, timezone);
  const startTime = formatKickoffTime(match.kickoff, timezone);

  return (
    <div
      className={`bento-tile group flex flex-col gap-2 px-3 py-2.5 transition-colors hover:border-primary/40 hover:bg-surface-2/60 sm:px-3.5 ${
        recentGoal
          ? 'border-[#22C55E]/70 bg-[#22C55E]/10'
          : live
          ? 'border-[#EF4444]/40'
          : ''
      }`}
    >
      {(recentGoal || hasVarNote) && !compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-wider">
          {recentGoal ? (
            <span className="inline-flex items-center gap-1 text-[#22C55E]">
              <Flame className="h-3 w-3 shrink-0" />
              <span className="truncate">GOAL! {match.last_event?.player || match.last_event?.teamName || 'Live Strike'}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#F59E0B]">
              <ShieldAlert className="h-3 w-3 shrink-0" />
              VAR / Key Incident
            </span>
          )}
          <span className="truncate text-muted-foreground">{match.league_name}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5 sm:gap-2">
        <Link to={`/matches/${match.id}`} className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          {/* Status / Live Clock / Clear ENDED / Upcoming Date+Time+Countdown Column */}
          <div className="w-[66px] shrink-0 text-center sm:w-[92px]">
            {live ? (
              <LiveMatchClock match={match} variant="compact" />
            ) : finished ? (
              <div className="flex flex-col items-center justify-center gap-0.5">
                <span className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface-2 px-1.5 py-0.5 font-heading text-[10px] font-extrabold tracking-wide text-muted-foreground">
                  <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />
                  ENDED
                </span>
                <span className="font-mono text-[10px] font-bold text-muted-foreground tabular-nums">
                  {statusShortUpper || 'FT'}
                </span>
              </div>
            ) : (
              <div className="space-y-0.5 leading-tight">
                <span className="block truncate text-[10px] font-semibold text-muted-foreground">
                  {startDateShort}
                </span>
                <span className="block font-heading text-xs font-extrabold text-foreground tabular-nums">
                  {startTime}
                </span>
                {upcoming && <UpcomingCountdown kickoff={match.kickoff} variant="compact" />}
              </div>
            )}
          </div>

          {/* Teams & Scores */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <TeamCrest
                  name={match.home_name}
                  short={match.home_short}
                  logo={match.home_logo}
                  color={match.home_color}
                  size="xs"
                />
                <span className="truncate font-heading text-[13px] font-semibold text-foreground sm:text-sm">
                  {match.home_name}
                </span>
              </div>
              <span
                className={`shrink-0 font-heading text-sm font-extrabold tabular-nums ${
                  live ? 'text-foreground' : finished ? 'text-foreground' : 'text-muted-foreground'
                }`}
              >
                {maskScore ? '••' : match.home_score !== null ? match.home_score : '-'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <TeamCrest
                  name={match.away_name}
                  short={match.away_short}
                  logo={match.away_logo}
                  color={match.away_color}
                  size="xs"
                />
                <span className="truncate font-heading text-[13px] font-semibold text-foreground sm:text-sm">
                  {match.away_name}
                </span>
              </div>
              <span
                className={`shrink-0 font-heading text-sm font-extrabold tabular-nums ${
                  live ? 'text-foreground' : finished ? 'text-foreground' : 'text-muted-foreground'
                }`}
              >
                {maskScore ? '••' : match.away_score !== null ? match.away_score : '-'}
              </span>
            </div>
          </div>
        </Link>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-0.5">
          {maskScore && (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              title="Reveal score"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 text-[10px] font-bold text-amber-400 hover:bg-amber-500/20"
            >
              <Eye className="h-3 w-3" />
              <span className="hidden sm:inline">Show</span>
            </button>
          )}
          {/* Desktop Admin-Assigned Primary TV Channel (Logo + Name ONLY when Admin assigned!) */}
          {!compact && topChannel && (
            <Link
              to={topChannel.stream_url ? `/tv/channel/${topChannel.id}` : `/matches/${match.id}`}
              title={`Broadcast on ${topChannel.name}`}
              className="hidden items-center gap-1.5 rounded-lg border border-primary/35 bg-primary/10 px-2.5 py-1.5 text-[11px] font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground md:inline-flex"
            >
              {topChannel.logo ? (
                <img
                  src={topChannel.logo}
                  alt={topChannel.name}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-4 w-4 shrink-0 rounded-sm object-contain bg-black/20"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <Tv className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="max-w-[110px] truncate">{topChannel.name.replace(' p13', '')}</span>
            </Link>
          )}
          {!compact && (
            <button
              type="button"
              onClick={() => togglePinMatch(match.id)}
              aria-label={pinned ? 'Unpin from Multi-Match Tracker' : 'Pin to Multi-Match Tracker'}
              aria-pressed={pinned}
              title={pinned ? 'Pinned to Multi-Match Tracker' : 'Pin to Multi-Match Split Tracker'}
              className={`hidden h-9 w-9 items-center justify-center rounded-lg transition-colors sm:inline-flex ${
                pinned ? 'bg-[#3B82F6]/15 text-[#3B82F6]' : 'text-muted-foreground hover:text-[#3B82F6]'
              }`}
            >
              <Pin className={`h-3.5 w-3.5 ${pinned ? 'fill-current' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => void toggleMatchAlert(match.id)}
            aria-label={alertOn ? 'Disable match notifications' : 'Enable match notifications'}
            aria-pressed={alertOn}
            title={alertOn ? 'Match alerts active' : 'Notify me for kick-off, goals & full time'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors sm:h-10 sm:w-10 ${
              alertOn ? 'text-primary' : 'text-muted-foreground hover:text-primary'
            }`}
          >
            {alertOn ? <BellRing className="h-4 w-4 fill-primary/20 text-primary" /> : <Bell className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => toggleFavorite('matches', match.id, matchLabel)}
            aria-label={fav ? 'Remove match from favorites' : 'Save match to favorites'}
            aria-pressed={fav}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-primary sm:h-10 sm:w-10"
          >
            <Star className={`h-4 w-4 ${fav ? 'fill-primary text-primary' : ''}`} />
          </button>
        </div>
      </div>

      {/* Mobile/Tablet Footer Row: Show Admin-Assigned Primary Channel (Logo + Name) cleanly when assigned */}
      {!compact && topChannel && (
        <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-1.5 md:hidden">
          <Link
            to={topChannel.stream_url ? `/tv/channel/${topChannel.id}` : `/matches/${match.id}`}
            className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-primary hover:underline"
          >
            {topChannel.logo ? (
              <img
                src={topChannel.logo}
                alt={topChannel.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-4 w-4 shrink-0 rounded-sm object-contain bg-black/20"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <Tv className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">{topChannel.name.replace(' p13', '')}</span>
          </Link>
          <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">Official Broadcast</span>
        </div>
      )}
    </div>
  );
};
