import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  Film,
  MapPin,
  Pin,
  Play,
  Radio,
  Star,
  Tv,
} from 'lucide-react';
import { ChannelLogoBadge } from '../components/ChannelLogoBadge';
import { SectionLoader } from '../components/GlobalLoader';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { LiveEventAnimationBanner, LiveMatchClock, UpcomingCountdown } from '../components/MatchLiveVisuals';
import { StandingsTable } from '../components/StandingsTable';
import { TeamCrest } from '../components/TeamCrest';
import { TacticalAnalyticsTab } from '../components/match-center/TacticalAnalyticsTab';
import {
  FanZoneTab,
  FilteredCommentaryTab,
  H2HAndTimingTab,
  LiveInPlayStandingsTab,
} from '../components/match-center/TacticalExtraTabs';
import { MatchCommunityTab } from '../components/match-center/MatchCommunityTab';
import { TacticalLineupsTab } from '../components/match-center/TacticalLineupsTab';
import { TacticalOverviewTab, type TacticalPackData } from '../components/match-center/TacticalOverviewTab';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import { apiFetch } from '../lib/apiClient';
import {
  getAllCountryBroadcasters,
  resolveWatchChannelForMatch,
  useBroadcasterCountry,
} from '../lib/broadcasters';
import type {
  LeagueItem,
  LiveAnimationEventType,
  LiveMatchEventAlert,
  MatchEvent,
  MatchItem,
  StandingRow,
} from '../types';
import { buildGoogleCalendarUrl, downloadMatchIcs, formatKickoffTime, formatMatchDate, isLiveMatch } from '../utils';

function matchEventToAlert(ev: MatchEvent, match: MatchItem, index: number): LiveMatchEventAlert {
  const rawDetail = `${ev.detail || ''} ${ev.type || ''}`.toLowerCase();
  const type: LiveAnimationEventType =
    ev.type === 'Goal' || rawDetail.includes('goal') || rawDetail.includes('penalty')
      ? 'goal'
      : rawDetail.includes('red')
      ? 'red_card'
      : rawDetail.includes('yellow')
      ? 'yellow_card'
      : 'foul';
  const teamName = ev.team === 'home' ? match.home_name : match.away_name;
  const minStr = `${ev.minute}${ev.added_time ? `+${ev.added_time}` : ''}'`;
  return {
    id: `timeline-${match.id}-${index}-${ev.minute}`,
    matchId: match.id,
    type,
    minute: ev.minute,
    added_time: ev.added_time ?? null,
    team: ev.team,
    teamName,
    player: ev.player,
    scoreLine: match.home_score !== null ? `${match.home_score} - ${match.away_score}` : undefined,
    title:
      type === 'goal'
        ? `GOAL! ${teamName}`
        : type === 'red_card'
        ? `RED CARD — ${teamName}`
        : type === 'yellow_card'
        ? `YELLOW CARD — ${teamName}`
        : `FOUL — ${teamName}`,
    detail: `${ev.player} (${minStr}) · ${ev.detail || ev.type}`,
    timestamp: new Date().toISOString(),
  };
}

export const MatchDetailPage: React.FC = () => {
  const { matchId, tab: rawTab = 'overview' } = useParams();
  const tab = rawTab === 'odds' ? 'overview' : rawTab;
  const navigate = useNavigate();
  const {
    account,
    userToken,
    timezone,
    isFavorite,
    toggleFavorite,
    isMatchAlertActive,
    toggleMatchAlert,
    isMatchPinned,
    togglePinMatch,
    spoilerFree,
  } = useApp();
  const { playChannel } = useTvPlayer();
  const [countryCode, setCountryCode] = useBroadcasterCountry();
  const [tuningWatch, setTuningWatch] = useState(false);

  const [match, setMatch] = useState<MatchItem | null>(null);
  const [league, setLeague] = useState<LeagueItem | null>(null);
  const [table, setTable] = useState<StandingRow[]>([]);
  const [tactical, setTactical] = useState<TacticalPackData | null>(null);
  const [activeEventBanner, setActiveEventBanner] = useState<LiveMatchEventAlert | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    setLoading(true);
    Promise.all([
      fetch(`/api/matches/${encodeURIComponent(matchId)}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/matches/${encodeURIComponent(matchId)}/tactical`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([d, tac]) => {
        if (!active) return;
        if (d) {
          setMatch(d.match);
          setLeague(d.league);
          setTable(d.table || []);
          if (d.match?.last_event) {
            setActiveEventBanner(d.match.last_event);
          }
          if (account.signedIn && !account.isAdmin && d.match?.id) {
            void apiFetch('/api/activity/view', {
              method: 'POST',
              token: userToken,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                entityType: 'match',
                entityId: d.match.id,
                title: `${d.match.home_name} vs ${d.match.away_name}`,
              }),
            }).catch(() => {});
          }
        }
        if (tac) setTactical(tac);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    if (typeof EventSource !== 'undefined') {
      const es = new EventSource(`/api/matches/stream?matchId=${encodeURIComponent(matchId)}`);
      const handleStream = (raw: string) => {
        try {
          const payload = JSON.parse(raw);
          if (payload.targetMatch) {
            setMatch((prev) =>
              prev
                ? {
                    ...prev,
                    ...payload.targetMatch,
                    statistics: payload.targetMatch.statistics?.length ? payload.targetMatch.statistics : prev.statistics,
                    lineups: payload.targetMatch.lineups?.length ? payload.targetMatch.lineups : prev.lineups,
                    commentary: payload.targetMatch.commentary?.length ? payload.targetMatch.commentary : prev.commentary,
                    events: payload.targetMatch.events?.length ? payload.targetMatch.events : prev.events,
                    recommended_channels: prev.recommended_channels,
                    highlights: payload.targetMatch.highlights?.length ? payload.targetMatch.highlights : prev.highlights,
                  }
                : payload.targetMatch
            );
          }
          if (Array.isArray(payload.events) && payload.events.length > 0) {
            setActiveEventBanner(payload.events[payload.events.length - 1]);
          }
        } catch {
          // Ignore
        }
      };
      es.addEventListener('snapshot', (e) => handleStream((e as MessageEvent).data));
      es.addEventListener('update', (e) => handleStream((e as MessageEvent).data));

      return () => {
        active = false;
        es.close();
      };
    }

    return () => {
      active = false;
    };
  }, [matchId]);

  if (loading) {
    return <SectionLoader label="Loading live match center, lineups & stats..." />;
  }

  if (!match) {
    return (
      <div className="bento-tile p-8 text-center">
        <p className="font-heading text-lg font-bold">Match not found</p>
        <Link to="/matches" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">
          Back to Matches
        </Link>
      </div>
    );
  }

  const finished =
    ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes((match.status_short || '').toUpperCase()) ||
    match.status === 'finished';
  const live = !finished && isLiveMatch(match.status_short, match.status);
  const upcoming = !live && !finished;
  const fav = isFavorite('matches', match.id);
  const alertOn = isMatchAlertActive(match.id);
  const pinned = isMatchPinned(match.id);
  const channels = match.recommended_channels || [];
  const highlights = match.highlights || [];
  const matchLabel = `${match.home_name} vs ${match.away_name}`;
  const countryBroadcasters = getAllCountryBroadcasters(match.league_slug, match.broadcasts);

  const handleWatchLiveMatch = async () => {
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

  const tabs = [
    { key: 'overview', label: '1. Summary & Momentum', path: `/matches/${match.id}` },
    { key: 'lineups', label: '2. Lineups & Ratings', path: `/matches/${match.id}/lineups` },
    { key: 'statistics', label: '3. Shotmap & Analytics', path: `/matches/${match.id}/statistics` },
    { key: 'commentary', label: '4. Commentary', path: `/matches/${match.id}/commentary` },
    { key: 'h2h', label: '5. H2H & Timing', path: `/matches/${match.id}/h2h` },
    { key: 'standings', label: '6. Live Standings', path: `/matches/${match.id}/standings` },
    { key: 'fanzone', label: '7. Fan Zone', path: `/matches/${match.id}/fanzone` },
    ...(highlights.length > 0 ? [{ key: 'highlights', label: `Highlights (${highlights.length})`, path: `/matches/${match.id}/highlights` }] : []),
  ];

  const triggerStatusAnimation = (type: LiveAnimationEventType) => {
    const scoreLine = match.home_score !== null ? `${match.home_score} - ${match.away_score}` : '0 - 0';
    if (type === 'half_time') {
      setActiveEventBanner({
        id: `view-ht-${Date.now()}`,
        matchId: match.id,
        type: 'half_time',
        minute: 45,
        scoreLine,
        title: `HALF TIME · ${match.home_short} ${scoreLine} ${match.away_short}`,
        detail: `${match.league_name} — Interval break`,
        timestamp: new Date().toISOString(),
      });
    } else if (type === 'extra_time') {
      const added = match.added_time && match.added_time > 0 ? match.added_time : 4;
      setActiveEventBanner({
        id: `view-et-${Date.now()}`,
        matchId: match.id,
        type: 'extra_time',
        minute: match.minute ?? 90,
        added_time: added,
        scoreLine,
        title: match.status_short === 'ET' ? 'EXTRA TIME IN PLAY' : `STOPPAGE TIME +${added} MIN`,
        detail: `${match.home_short} ${scoreLine} ${match.away_short}`,
        timestamp: new Date().toISOString(),
      });
    } else if (type === 'full_time') {
      setActiveEventBanner({
        id: `view-ft-${Date.now()}`,
        matchId: match.id,
        type: 'full_time',
        minute: match.minute ?? 90,
        added_time: match.added_time ?? null,
        scoreLine,
        title: `FULL TIME · ${match.home_short} ${scoreLine} ${match.away_short}`,
        detail: `${match.home_name} vs ${match.away_name} final whistle`,
        timestamp: new Date().toISOString(),
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action Bar (Single-row swipeable on mobile, clean flex on desktop) */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Link to="/" className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          Back to Matchday
        </Link>
        <HorizontalScroller ariaLabel="Match quick actions" innerClassName="flex items-center gap-1.5 pb-1 sm:gap-2 sm:pb-0">
          <button
            type="button"
            onClick={() => togglePinMatch(match.id)}
            className={`inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
              pinned
                ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#3B82F6]'
                : 'border-border bg-surface text-foreground hover:border-[#3B82F6]/60'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
            {pinned ? 'Pinned' : 'Pin Match'}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadMatchIcs({
                title: `${match.home_name} vs ${match.away_name} (${match.league_name})`,
                startIso: match.kickoff,
                location: match.venue || 'GoalLive Live Broadcast',
              })
            }
            className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold hover:border-primary/50"
          >
            <CalendarPlus className="h-3.5 w-3.5 text-primary" />
            .ics
          </button>
          <a
            href={buildGoogleCalendarUrl({
              title: `${match.home_name} vs ${match.away_name} (${match.league_name})`,
              startIso: match.kickoff,
              location: match.venue || 'GoalLive Live TV',
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold hover:border-primary/50"
          >
            Google Cal
          </a>
          <button
            type="button"
            onClick={() => void toggleMatchAlert(match.id)}
            className={`inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
              alertOn
                ? 'border-primary/60 bg-primary/15 text-primary'
                : 'border-border bg-surface text-foreground hover:border-primary/50'
            }`}
          >
            {alertOn ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            {alertOn ? 'Alerts On' : 'Notify Me'}
          </button>
          <button
            type="button"
            onClick={() => toggleFavorite('matches', match.id, matchLabel)}
            className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold hover:border-primary/50"
          >
            <Star className={`h-3.5 w-3.5 ${fav ? 'fill-primary text-primary' : ''}`} />
            {fav ? 'Following' : 'Follow'}
          </button>
        </HorizontalScroller>
      </div>

      {/* Match Header Scoreboard */}
      <div className="bento-tile p-4 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/leagues/${match.league_slug}`} className="inline-flex items-center gap-1.5 font-bold text-primary hover:underline">
              {league?.logo && (
                <img
                  src={league.logo}
                  alt={league.name}
                  referrerPolicy="no-referrer"
                  className="h-4 w-4 object-contain"
                />
              )}
              <span>{league?.name || match.league_name}</span>
            </Link>
            {league?.flag && (
              <img
                src={league.flag}
                alt={league.country || ''}
                referrerPolicy="no-referrer"
                className="h-3 w-4 rounded-[2px] object-cover"
              />
            )}
            {match.round && <span className="text-muted-foreground">· {match.round}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {match.consensus_sources && match.consensus_sources.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#22C55E]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {match.consensus_sources.length > 1
                  ? `${match.consensus_sources.length} sources verified`
                  : `Source: ${match.consensus_sources[0]}`}
                {match.truth_score ? ` (${match.truth_score}%)` : ''}
              </span>
            )}
            {match.venue && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {match.venue}
              </span>
            )}
            <span>{formatMatchDate(match.kickoff, timezone)}</span>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-6">
          <Link
            to={`/teams/${encodeURIComponent(match.home_name.toLowerCase().replace(/\s+/g, '-'))}`}
            className="flex min-w-0 flex-col items-center gap-2 text-center hover:text-primary"
          >
            <TeamCrest name={match.home_name} short={match.home_short} logo={match.home_logo} color={match.home_color} size="lg" />
            <span className="line-clamp-2 font-heading text-xs font-extrabold sm:text-lg">{match.home_name}</span>
          </Link>

          <div className="space-y-2.5 text-center">
            <div className="rounded-2xl border border-border bg-surface-2 px-4 py-3 sm:px-7 sm:py-3.5">
              {live && (
                <div className="mb-2 flex justify-center">
                  <LiveMatchClock match={match} variant="hero" />
                </div>
              )}
              {finished && (
                <div className="mb-1.5 flex justify-center">
                  <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-heading text-[11px] font-extrabold text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    MATCH ENDED · {match.status_short || 'FT'}
                  </span>
                </div>
              )}
              <div className="font-heading text-2xl font-extrabold tabular-nums sm:text-5xl">
                {spoilerFree && (live || finished)
                  ? '•• : ••'
                  : match.home_score !== null
                  ? `${match.home_score} : ${match.away_score}`
                  : formatKickoffTime(match.kickoff, timezone)}
              </div>
              <div className="mt-1.5 flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <span>
                  {finished
                    ? match.status_short === 'AET'
                      ? 'Full Time (AET)'
                      : match.status_short === 'PEN'
                      ? 'Full Time (Pens)'
                      : 'Full Time · Ended'
                    : match.status_short === 'HT'
                    ? 'Half Time'
                    : match.status_short === 'ET'
                    ? 'Extra Time'
                    : live
                    ? 'Live Clock Active'
                    : formatMatchDate(match.kickoff, timezone)}
                </span>
                {live && match.added_time && match.added_time > 0 && (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-400 tabular-nums">
                    +{match.added_time}&apos; Added
                  </span>
                )}
              </div>
            </div>
            {upcoming && (
              <UpcomingCountdown
                kickoff={match.kickoff}
                variant="hero"
                startLabel={`${formatMatchDate(match.kickoff, timezone)} · ${formatKickoffTime(match.kickoff, timezone)}`}
              />
            )}
          </div>

          <Link
            to={`/teams/${encodeURIComponent(match.away_name.toLowerCase().replace(/\s+/g, '-'))}`}
            className="flex min-w-0 flex-col items-center gap-2 text-center hover:text-primary"
          >
            <TeamCrest name={match.away_name} short={match.away_short} logo={match.away_logo} color={match.away_color} size="lg" />
            <span className="line-clamp-2 font-heading text-xs font-extrabold sm:text-lg">{match.away_name}</span>
          </Link>
        </div>

        {(live || finished) && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3.5 text-xs">
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Radio className={`h-3.5 w-3.5 ${live ? 'text-live' : 'text-primary'}`} />
              <span>{live ? 'Second-by-second live tactical stream active' : 'Tap any match event below to replay animation'}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(match.status_short === 'HT' || (match.minute && match.minute >= 45) || finished) && (
                <button
                  type="button"
                  onClick={() => triggerStatusAnimation('half_time')}
                  className="rounded-lg border border-border/70 bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-amber-400 hover:border-amber-400/50"
                >
                  HT Summary
                </button>
              )}
              {((match.added_time && match.added_time > 0) || match.status_short === 'ET' || match.status_short === 'AET') && (
                <button
                  type="button"
                  onClick={() => triggerStatusAnimation('extra_time')}
                  className="rounded-lg border border-border/70 bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-sky-400 hover:border-sky-400/50"
                >
                  Added / Extra Time
                </button>
              )}
              {finished && (
                <button
                  type="button"
                  onClick={() => triggerStatusAnimation('full_time')}
                  className="rounded-lg border border-border/70 bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-primary hover:border-primary/50"
                >
                  FT Whistle
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Where to Watch — Country-by-Country TV Broadcasters + Admin Official Channels */}
      <div className="bento-tile space-y-3.5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tv className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-sm font-extrabold">Where to Watch · Country-by-Country TV</h2>
          </div>
          <div className="flex items-center gap-2">
            {!finished && (
              <button
                type="button"
                onClick={() => void handleWatchLiveMatch()}
                disabled={tuningWatch}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-extrabold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {tuningWatch ? 'Tuning...' : 'Watch Live Now'}
              </button>
            )}
            <Link to="/tv" className="text-xs font-semibold text-primary hover:underline">
              Live TV Hub →
            </Link>
          </div>
        </div>

        {/* Official Admin-Assigned Playable Streams */}
        {channels.length > 0 && (
          <HorizontalScroller ariaLabel="Match broadcast channels">
            <div className="flex w-max gap-2 pb-1.5 pr-4">
              {channels.map((ch, idx) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    if (ch.stream_url) {
                      playChannel(ch);
                      navigate(`/tv/channel/${ch.id}`);
                    }
                  }}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
                    idx === 0
                      ? 'border-primary/60 bg-primary/15 text-foreground hover:bg-primary hover:text-primary-foreground'
                      : 'border-border bg-surface-2 text-foreground hover:border-primary/60'
                  }`}
                >
                  <ChannelLogoBadge name={ch.name} logo={ch.logo} size="sm" />
                  <span>{ch.name.replace(' p13', '')}</span>
                  {idx === 0 && (
                    <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-extrabold text-primary">
                      PRIMARY
                    </span>
                  )}
                  {ch.is_uhd && <span className="rounded bg-primary/20 px-1 text-[10px] font-bold text-primary">4K</span>}
                </button>
              ))}
            </div>
          </HorizontalScroller>
        )}

        {/* ESPN Live Broadcast Metadata (if reported) */}
        {match.broadcasts && match.broadcasts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-heading text-[11px] font-bold uppercase tracking-wider text-foreground">
              Reported Networks:
            </span>
            <span>{match.broadcasts.join(' · ')}</span>
          </div>
        )}

        {/* Country-by-Country Broadcaster Directory */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {countryBroadcasters.map((entry) => {
            const isSelected = entry.code === countryCode;
            return (
              <button
                key={entry.code}
                type="button"
                onClick={() => setCountryCode(entry.code)}
                className={`flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition ${
                  isSelected
                    ? 'border-primary/60 bg-primary/10'
                    : 'border-border/70 bg-surface-2/60 hover:border-primary/40'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-heading text-xs font-extrabold text-foreground">
                    {entry.label}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      isSelected ? 'text-primary' : 'text-muted-foreground'
                    }`}
                  >
                    {entry.shortLabel}
                  </span>
                </div>
                <span className="text-[11px] leading-snug text-muted-foreground">
                  {entry.broadcasters.join(' · ')}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 8-Tab Deep Tactical Navigation Bar (Drag & Touch Scrollable) */}
      <div className="border-b border-border/70 pb-2">
        <HorizontalScroller ariaLabel="Match analysis sections" scrollStep={240}>
          <div className="flex w-max gap-1.5 pb-1 pr-4">
            {tabs.map((t) => {
              const active = tab === t.key || (tab === 'overview' && t.key === 'overview');
              return (
                <Link
                  key={t.key}
                  to={t.path}
                  className={`inline-flex min-h-[38px] shrink-0 items-center whitespace-nowrap rounded-xl px-3.5 py-2 font-heading text-xs font-bold transition ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-surface text-muted-foreground hover:bg-surface-2 hover:text-foreground'
                  }`}
                >
                  {t.label}
                </Link>
              );
            })}
          </div>
        </HorizontalScroller>
      </div>

      {/* Tab Content */}
      {tab === 'overview' && tactical && (
        <TacticalOverviewTab
          match={match}
          tactical={tactical}
          onSelectEvent={(ev, i) => setActiveEventBanner(matchEventToAlert(ev, match, i))}
        />
      )}

      {tab === 'lineups' && tactical && <TacticalLineupsTab tactical={tactical} />}

      {tab === 'statistics' && tactical && <TacticalAnalyticsTab match={match} tactical={tactical} />}

      {tab === 'commentary' && <FilteredCommentaryTab match={match} />}

      {tab === 'h2h' && tactical && <H2HAndTimingTab match={match} tactical={tactical} />}

      {tab === 'standings' &&
        (tactical?.liveStandings?.length ? (
          <LiveInPlayStandingsTab tactical={tactical} />
        ) : (
          <StandingsTable rows={table} />
        ))}

      {tab === 'fanzone' && (
        <div className="space-y-5">
          {tactical && <FanZoneTab match={match} tactical={tactical} />}
          <MatchCommunityTab matchId={match.id} />
        </div>
      )}

      {tab === 'highlights' && (
        <div className="bento-tile space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-primary" />
              <h3 className="font-heading text-base font-extrabold">Official Video Highlights</h3>
            </div>
            <span className="text-xs text-muted-foreground">ScoreBat Video API</span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {highlights.map((hl, idx) => (
              <a
                key={idx}
                href={hl.matchviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group overflow-hidden rounded-xl border border-border bg-surface-2 transition hover:border-primary/50"
              >
                <div className="relative aspect-video bg-black/50">
                  {hl.thumbnail && (
                    <img src={hl.thumbnail} alt={hl.title} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  )}
                  <span className="absolute inset-0 grid place-items-center bg-black/35">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg">
                      <Play className="h-5 w-5 fill-current" />
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between p-3">
                  <div className="min-w-0">
                    <div className="truncate font-heading text-sm font-bold">{hl.title}</div>
                    <div className="text-xs text-muted-foreground">{hl.competition}</div>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-primary" />
                </div>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
