import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, BellRing, CheckCircle2, Eye, Flame, Loader2, Pin, Play, ShieldAlert, Star, Tv } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import {
  getBroadcastersForMatch,
  resolveWatchChannelForMatch,
  useBroadcasterCountry,
} from '../lib/broadcasters';
import type { MatchItem } from '../types';
import { formatKickoffTime, formatMatchDate, isLiveMatch } from '../utils';
import { ChannelLogoBadge } from './ChannelLogoBadge';
import { LiveMatchClock, UpcomingCountdown } from './MatchLiveVisuals';
import { TeamCrest } from './TeamCrest';

interface MatchCardProps {
  match: MatchItem;
  compact?: boolean;
  showOdds?: boolean;
}

export const MatchCard: React.FC<MatchCardProps> = ({ match: rawMatch, compact = false }) => {
  const navigate = useNavigate();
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
  const { playChannel } = useTvPlayer();
  const [countryCode] = useBroadcasterCountry();
  const [revealed, setRevealed] = useState(false);
  const [tuningWatch, setTuningWatch] = useState(false);

  const match = liveMatchesById[rawMatch.id] ? { ...rawMatch, ...liveMatchesById[rawMatch.id] } : rawMatch;

  const statusShortUpper = (match.status_short || '').toUpperCase();
  const finished =
    ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes(statusShortUpper) || match.status === 'finished';
  const live = !finished && isLiveMatch(match.status_short, match.status);
  const upcoming = !live && !finished;
  const fav = isFavorite('matches', match.id);
  const alertOn = isMatchAlertActive(match.id);
  const pinned = isMatchPinned(match.id);

  const topChannel = match.recommended_channels?.[0] || null;
  const broadcasters = getBroadcastersForMatch(match.league_slug, match.broadcasts, countryCode);
  const matchLabel = `${match.home_name} vs ${match.away_name}`;
  const maskScore = spoilerFree && !revealed && (live || finished);
  const recentGoal = live && match.last_event?.type === 'goal';
  const hasVarNote = Boolean(
    live &&
      match.events?.some((e) => `${e.detail}`.toLowerCase().includes('var') || `${e.detail}`.toLowerCase().includes('pen'))
  );

  const startDateShort = formatMatchDate(match.kickoff, timezone);
  const startTime = formatKickoffTime(match.kickoff, timezone);

  const handleWatchLive = async () => {
    if (tuningWatch) return;
    setTuningWatch(true);
    try {
      const ch = await resolveWatchChannelForMatch(match, countryCode);
      if (ch) {
        playChannel(ch);
        navigate(`/tv/channel/${ch.id}`);
      } else {
        navigate('/tv/category/sports');
      }
    } finally {
      setTuningWatch(false);
    }
  };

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
          {/* Watch Live Action (Desktop) */}
          {!compact && !finished && (
            <button
              type="button"
              onClick={() => void handleWatchLive()}
              disabled={tuningWatch}
              title={`Watch Live (${broadcasters.slice(0, 2).join(', ')})`}
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors md:inline-flex ${
                live
                  ? 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#EF4444] hover:bg-[#EF4444] hover:text-white'
                  : 'border-primary/35 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground'
              }`}
            >
              {tuningWatch ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : topChannel?.logo ? (
                <ChannelLogoBadge name={topChannel.name} logo={topChannel.logo} size="xs" />
              ) : (
                <Play className="h-3 w-3 fill-current" />
              )}
              <span>{live ? 'Watch Live' : 'Watch'}</span>
            </button>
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

      {/* Clean Broadcaster Metadata Strip + Mobile Watch Live CTA */}
      {!compact && (broadcasters.length > 0 || topChannel) && (
        <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-1.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            {topChannel ? (
              <>
                <ChannelLogoBadge name={topChannel.name} logo={topChannel.logo} size="xs" />
                <span className="truncate font-semibold text-foreground">
                  {topChannel.name.replace(' p13', '')}
                </span>
                {broadcasters.length > 0 && (
                  <span className="hidden truncate text-[10px] text-muted-foreground sm:inline">
                    · {broadcasters.slice(0, 2).join(' · ')}
                  </span>
                )}
              </>
            ) : (
              <>
                <Tv className="h-3 w-3 shrink-0 text-primary/80" />
                <span className="shrink-0 font-mono text-[10px] font-bold uppercase text-primary/90">
                  {countryCode === 'GB' ? 'UK' : countryCode}
                </span>
                <span className="truncate text-[10.5px] font-medium text-muted-foreground">
                  {broadcasters.slice(0, 3).join(' · ')}
                </span>
              </>
            )}
          </div>

          {!finished && (
            <button
              type="button"
              onClick={() => void handleWatchLive()}
              disabled={tuningWatch}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-bold md:hidden ${
                live
                  ? 'bg-[#EF4444]/15 text-[#EF4444]'
                  : 'bg-primary/15 text-primary'
              }`}
            >
              {tuningWatch ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Play className="h-2.5 w-2.5 fill-current" />
              )}
              <span>Watch Live</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
