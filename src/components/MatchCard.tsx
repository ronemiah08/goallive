import React from 'react';
import { Link } from 'react-router-dom';
import { Star, Tv } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { MatchItem } from '../types';
import { formatKickoffTime, isLiveMatch } from '../utils';
import { TeamCrest } from './TeamCrest';

interface MatchCardProps {
  match: MatchItem;
  compact?: boolean;
}

export const MatchCard: React.FC<MatchCardProps> = ({ match, compact = false }) => {
  const { timezone, isFavorite, toggleFavorite } = useApp();
  const live = isLiveMatch(match.status_short, match.status);
  const finished = ['FT', 'AET', 'PEN'].includes(match.status_short) || match.status === 'finished';
  const fav = isFavorite('matches', match.id);
  const topChannel = match.recommended_channels?.[0];

  return (
    <div className="bento-tile group flex items-center justify-between gap-2 px-3 py-2.5 transition-colors hover:border-primary/40 sm:px-4">
      <Link to={`/matches/${match.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        {/* Status / Kickoff Column */}
        <div className="w-14 shrink-0 text-center">
          {live ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-live/15 px-2 py-0.5 font-heading text-[10px] font-bold uppercase tracking-wider text-live tabular-nums">
              <span className="relative flex h-1.5 w-1.5">
                {match.status_short !== 'HT' && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-live opacity-75" />
                )}
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-live" />
              </span>
              {match.status_short === 'HT' ? 'HT' : match.minute ? `${match.minute}'` : match.status_short}
            </span>
          ) : finished ? (
            <span className="font-heading text-xs font-bold text-muted-foreground">{match.status_short}</span>
          ) : (
            <span className="font-heading text-xs font-semibold text-muted-foreground tabular-nums">
              {formatKickoffTime(match.kickoff, timezone)}
            </span>
          )}
        </div>

        {/* Teams */}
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
              <span className="truncate font-heading text-sm font-semibold text-foreground">{match.home_name}</span>
            </div>
            <span className="font-heading text-sm font-extrabold tabular-nums">
              {match.home_score !== null ? match.home_score : '-'}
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
              <span className="truncate font-heading text-sm font-semibold text-foreground">{match.away_name}</span>
            </div>
            <span className="font-heading text-sm font-extrabold tabular-nums">
              {match.away_score !== null ? match.away_score : '-'}
            </span>
          </div>
        </div>
      </Link>

      {/* Actions */}
      <div className="flex shrink-0 items-center gap-1">
        {!compact && topChannel && (
          <Link
            to={`/tv/channel/${topChannel.id}`}
            title={`Watch on ${topChannel.name}`}
            className="hidden items-center gap-1 rounded-lg border border-border/70 bg-surface-2 px-2 py-1.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground sm:inline-flex"
          >
            <Tv className="h-3.5 w-3.5" />
            <span className="max-w-[76px] truncate">{topChannel.name.replace(' p13', '')}</span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => toggleFavorite('matches', match.id)}
          aria-label={fav ? 'Remove match from favorites' : 'Save match to favorites'}
          aria-pressed={fav}
          className="tap-44 inline-flex items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-primary"
        >
          <Star className={`h-4 w-4 ${fav ? 'fill-primary text-primary' : ''}`} />
        </button>
      </div>
    </div>
  );
};
