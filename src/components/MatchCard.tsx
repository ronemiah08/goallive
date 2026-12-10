import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, BellRing, CheckCircle2, Eye, Flame, Play, ShieldAlert, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { MatchItem } from '../types';
import { formatKickoffTime, formatMatchDate, isLiveMatch } from '../utils';
import { ChannelLogoBadge } from './ChannelLogoBadge';
import { LiveMatchClock, UpcomingCountdown } from './MatchLiveVisuals';
import { LeagueLogo } from './MediaBadges';
import { TeamCrest } from './TeamCrest';

interface MatchCardProps {
  match: MatchItem;
  compact?: boolean;
  showOdds?: boolean;
  showLeagueBadge?: boolean;
  leagueLogo?: string;
}

export const MatchCard: React.FC<MatchCardProps> = ({
  match: rawMatch,
  compact = false,
  showLeagueBadge = false,
  leagueLogo,
}) => {
  const navigate = useNavigate();
  const {
    timezone,
    isFavorite,
    toggleFavorite,
    isMatchAlertActive,
    toggleMatchAlert,
    liveMatchesById,
    spoilerFree,
  } = useApp();
  const { playChannel } = useTvPlayer();
  const [revealed, setRevealed] = useState(false);

  const match = liveMatchesById[rawMatch.id] ? { ...rawMatch, ...liveMatchesById[rawMatch.id] } : rawMatch;

  const statusShortUpper = (match.status_short || '').toUpperCase();
  const finished =
    ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED', 'CANC', 'PST'].includes(statusShortUpper) ||
    match.status === 'finished';
  const live = !finished && isLiveMatch(match.status_short, match.status);
  const upcoming = !live && !finished;
  const fav = isFavorite('matches', match.id);
  const alertOn = isMatchAlertActive(match.id);

  // Strictly Admin-assigned channels ONLY (hidden by default on all matches until assigned in Admin Dashboard)
  const adminChannels = Array.isArray(match.recommended_channels) ? match.recommended_channels : [];
  const topChannel = adminChannels[0] || null;
  const hasAdminBroadcast = Boolean(topChannel);

  const matchLabel = `${match.home_name} vs ${match.away_name}`;
  const maskScore = spoilerFree && !revealed && (live || finished);
  const recentGoal = live && match.last_event?.type === 'goal';
  const hasVarNote = Boolean(
    live &&
      match.events?.some((e) => `${e.detail}`.toLowerCase().includes('var') || `${e.detail}`.toLowerCase().includes('pen'))
  );

  const startDateShort = formatMatchDate(match.kickoff, timezone);
  const startTime = formatKickoffTime(match.kickoff, timezone);

  const handleWatchAdminChannel = () => {
    if (!topChannel) return;
    if (topChannel.stream_url) {
      playChannel(topChannel);
      navigate(`/tv/channel/${topChannel.id}`);
    } else {
      navigate(`/matches/${match.id}`);
    }
  };

  return (
    <div
      className={`bento-tile card-3d group flex flex-col gap-2 px-3 py-2.5 transition-all hover:border-primary/45 sm:px-3.5 ${
        recentGoal
          ? 'border-[#22C55E]/75 bg-gradient-to-r from-[#22C55E]/15 via-surface to-surface shadow-[0_0_24px_-8px_rgba(34,197,94,0.55)]'
          : live
          ? 'border-[#EF4444]/40'
          : ''
      }`}
    >
      {/* Optional League Header Strip (for standalone/non-grouped views) */}
      {showLeagueBadge && !compact && (
        <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-1.5 text-[11px]">
          <Link
            to={`/leagues/${match.league_slug}`}
            className="inline-flex min-w-0 items-center gap-1.5 font-heading font-bold text-muted-foreground transition hover:text-primary"
          >
            {leagueLogo && <LeagueLogo name={match.league_name} logo={leagueLogo} size="xs" />}
            <span className="truncate">{match.league_name}</span>
          </Link>
          {match.round && <span className="shrink-0 text-[10px] text-muted-foreground">{match.round}</span>}
        </div>
      )}

      {/* Live 3D Goal / VAR Incident Banner */}
      {(recentGoal || hasVarNote) && !compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-wider">
          {recentGoal ? (
            <span className="gl-goal-pop inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-700 dark:text-[#22C55E] shadow-[0_0_12px_rgba(34,197,94,0.3)]">
              <Flame className="h-3 w-3 shrink-0 fill-current" />
              <span className="truncate">GOAL! {match.last_event?.player || match.last_event?.teamName || 'Live Strike'}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-[#F59E0B]">
              <ShieldAlert className="h-3 w-3 shrink-0" />
              VAR / Key Incident
            </span>
          )}
          <span className="truncate text-muted-foreground">{match.league_name}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5 sm:gap-2.5">
        <Link to={`/matches/${match.id}`} className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
          {/* Status / Live Clock / Clean Finished Badge / Upcoming Date+Time+Countdown */}
          <div className="w-[68px] shrink-0 text-center sm:w-[90px]">
            {live ? (
              <LiveMatchClock match={match} variant="compact" />
            ) : finished ? (
              <div className="flex flex-col items-center justify-center gap-0.5">
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-600/35 bg-emerald-500/15 px-1.5 py-0.5 font-heading text-[10px] font-extrabold tracking-wide text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-2.5 w-2.5 shrink-0" />
                  Finished
                </span>
                <span className="font-mono text-[10px] font-bold text-muted-foreground tabular-nums">
                  {statusShortUpper === 'ENDED' || statusShortUpper === 'FINISHED' ? 'FT' : statusShortUpper || 'FT'}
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

          {/* Teams & Scores with Elevated 3D Crests */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <TeamCrest
                  name={match.home_name}
                  short={match.home_short}
                  logo={match.home_logo}
                  fallbackLogos={match.home_logos}
                  color={match.home_color}
                  size="xs"
                />
                <span className="truncate font-heading text-[13px] font-semibold text-foreground sm:text-sm">
                  {match.home_name}
                </span>
              </div>
              <span
                className={`shrink-0 font-heading text-sm font-extrabold tabular-nums sm:text-[15px] ${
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
                  fallbackLogos={match.away_logos}
                  color={match.away_color}
                  size="xs"
                />
                <span className="truncate font-heading text-[13px] font-semibold text-foreground sm:text-sm">
                  {match.away_name}
                </span>
              </div>
              <span
                className={`shrink-0 font-heading text-sm font-extrabold tabular-nums sm:text-[15px] ${
                  live ? 'text-foreground' : finished ? 'text-foreground' : 'text-muted-foreground'
                }`}
              >
                {maskScore ? '••' : match.away_score !== null ? match.away_score : '-'}
              </span>
            </div>
          </div>
        </Link>

        {/* Clean Action Icons (No Pin; Watch button ONLY when Admin explicitly assigned a channel!) */}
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

          {!compact && !finished && hasAdminBroadcast && topChannel && (
            <button
              type="button"
              onClick={handleWatchAdminChannel}
              title={`Watch on ${topChannel.name.replace(' p13', '')}`}
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors md:inline-flex ${
                live
                  ? 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#EF4444] hover:bg-[#EF4444] hover:text-white'
                  : 'border-primary/35 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground'
              }`}
            >
              {topChannel.logo ? (
                <ChannelLogoBadge name={topChannel.name} logo={topChannel.logo} size="xs" />
              ) : (
                <Play className="h-3 w-3 fill-current" />
              )}
              <span>{live ? 'Watch Live' : 'Watch'}</span>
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

      {/* Strictly Admin-Assigned TV Channel Strip (HIDDEN by default when no channel is assigned!) */}
      {!compact && hasAdminBroadcast && topChannel && (
        <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-1.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <ChannelLogoBadge name={topChannel.name} logo={topChannel.logo} size="xs" />
            <span className="truncate font-semibold text-foreground">
              {topChannel.name.replace(' p13', '')}
            </span>
            {adminChannels.length > 1 && (
              <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                +{adminChannels.length - 1} more
              </span>
            )}
          </div>

          {!finished && (
            <button
              type="button"
              onClick={handleWatchAdminChannel}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-bold md:hidden ${
                live ? 'bg-[#EF4444]/15 text-[#EF4444]' : 'bg-primary/15 text-primary'
              }`}
            >
              <Play className="h-2.5 w-2.5 fill-current" />
              <span>Watch</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
