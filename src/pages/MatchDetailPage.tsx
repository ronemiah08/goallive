import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  MapPin,
  Play,
  Radio,
  Search,
  Star,
  Tv,
} from 'lucide-react';
import { ChannelLogoBadge } from '../components/ChannelLogoBadge';
import { DesktopAdSlot } from '../components/DesktopAdSlot';
import { SectionLoader } from '../components/GlobalLoader';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { CountryFlag, LeagueLogo } from '../components/MediaBadges';
import { LiveMatchClock, UpcomingCountdown } from '../components/MatchLiveVisuals';
import { LiveBallTracker, type TrackingFrame } from '../components/LiveBallTracker';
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
import { resolveWatchChannelForMatch, useBroadcasterCountry } from '../lib/broadcasters';
import type {
  LeagueItem,
  LiveAnimationEventType,
  LiveMatchEventAlert,
  MatchEvent,
  MatchItem,
  StandingRow,
} from '../types';
import { formatKickoffTime, formatMatchDate, isLiveMatch } from '../utils';
import { getLeagueOrderRank, inferLeagueCountry } from '../utils/leagueMeta';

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

function formatGoalMinute(ev: MatchEvent): string {
  const m = Number.isFinite(Number(ev.minute)) ? Number(ev.minute) : 0;
  const add = typeof ev.added_time === 'number' && ev.added_time > 0 ? `+${ev.added_time}` : '';
  const det = `${ev.detail || ''} ${ev.type || ''}`.toLowerCase();
  const tag = det.includes('own') ? ' (OG)' : det.includes('pen') ? ' (P)' : '';
  return `${m}${add}'${tag}`;
}

export const MatchDetailPage: React.FC = () => {
  const { matchId, tab: rawTab = 'overview' } = useParams();
  const tab = rawTab === 'odds' ? 'overview' : rawTab;
  const navigate = useNavigate();
  const {
    account,
    userToken,
    timezone,
    liveMatchesById,
    isFavorite,
    toggleFavorite,
    isMatchAlertActive,
    toggleMatchAlert,
    spoilerFree,
  } = useApp();
  const { playChannel } = useTvPlayer();
  const [countryCode] = useBroadcasterCountry();
  const [tuningWatch, setTuningWatch] = useState(false);

  const [match, setMatch] = useState<MatchItem | null>(null);
  const [league, setLeague] = useState<LeagueItem | null>(null);
  const [table, setTable] = useState<StandingRow[]>([]);
  const [tactical, setTactical] = useState<TacticalPackData | null>(null);
  const [initialTrackerFrame, setInitialTrackerFrame] = useState<TrackingFrame | null>(null);
  const [, setActiveEventBanner] = useState<LiveMatchEventAlert | null>(null);
  const [relatedMatches, setRelatedMatches] = useState<MatchItem[]>([]);
  const [leagueMetaBySlug, setLeagueMetaBySlug] = useState<Record<string, LeagueItem>>({});
  const [leftSidebarTab, setLeftSidebarTab] = useState<'all' | 'live' | 'upcoming' | 'finished'>('live');
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [collapsedSidebarLeagues, setCollapsedSidebarLeagues] = useState<Record<string, boolean>>({});
  const didAutoPickTabRef = useRef(false);
  const activeTabRef = useRef<HTMLAnchorElement | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    const optimisticMatch = liveMatchesById[matchId] || null;
    if (optimisticMatch) {
      setMatch(optimisticMatch);
      setLoading(false);
    } else {
      setMatch(null);
      setLoading(true);
    }
    setTactical(null);
    setInitialTrackerFrame(null);

    let gotBundledTactical = false;

    fetch(`/api/matches/${encodeURIComponent(matchId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        if (d?.match) {
          setMatch(d.match);
          setLeague(d.league || null);
          setTable(d.table || []);
          if (d.tactical) {
            gotBundledTactical = true;
            setTactical(d.tactical);
          } else {
            fetch(`/api/matches/${encodeURIComponent(matchId)}/tactical`, { cache: 'no-store' })
              .then((r) => (r.ok ? r.json() : null))
              .then((tac) => {
                if (active && tac) setTactical(tac);
              })
              .catch(() => {});
          }
          if (d.trackerFrame) {
            setInitialTrackerFrame(d.trackerFrame);
          }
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
      })
      .finally(() => {
        if (active) setLoading(false);
        if (active && !gotBundledTactical) {
          fetch(`/api/matches/${encodeURIComponent(matchId)}/tactical`, { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : null))
            .then((tac) => {
              if (active && tac) setTactical((prev) => prev || tac);
            })
            .catch(() => {});
        }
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

  useEffect(() => {
    let active = true;
    const loadRelated = async () => {
      try {
        const tz = encodeURIComponent(timezone);
        const [homeRes, finRes, allRes] = await Promise.all([
          fetch(`/api/home?tz=${tz}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch(`/api/matches?status=finished&limit=180&tz=${tz}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch(`/api/matches?status=all&limit=260&tz=${tz}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!active) return;

        const map = new Map<string, MatchItem>();
        const ingest = (arr: unknown) => {
          if (!Array.isArray(arr)) return;
          for (const item of arr) {
            if (item && typeof item === 'object' && 'id' in item) {
              const m = item as MatchItem;
              map.set(m.id, m);
            }
          }
        };
        ingest(homeRes?.live);
        ingest(homeRes?.today);
        ingest(homeRes?.upcoming);
        ingest(homeRes?.finished);
        ingest(finRes?.matches);
        ingest(allRes?.matches);

        setRelatedMatches(Array.from(map.values()));

        if (Array.isArray(homeRes?.leagues)) {
          const lgMap: Record<string, LeagueItem> = {};
          for (const lg of homeRes.leagues as LeagueItem[]) {
            if (lg?.slug) lgMap[lg.slug] = lg;
          }
          setLeagueMetaBySlug(lgMap);
        }
      } catch {
        // Non-fatal
      }
    };
    void loadRelated();
    const timer = window.setInterval(() => void loadRelated(), 25_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [timezone]);

  const sidebarBuckets = useMemo(() => {
    const merged = relatedMatches
      .filter((m) => m.id !== matchId)
      .map((m) => (liveMatchesById[m.id] ? { ...m, ...liveMatchesById[m.id] } : m));

    const currentLeagueSlug = match?.league_slug || '';
    const isFin = (m: MatchItem) =>
      ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED', 'CANC', 'PST'].includes((m.status_short || '').toUpperCase()) ||
      m.status === 'finished';

    const byPriority = (a: MatchItem, b: MatchItem, descendingTime = false) => {
      const aSame = currentLeagueSlug && a.league_slug === currentLeagueSlug ? 0 : 1;
      const bSame = currentLeagueSlug && b.league_slug === currentLeagueSlug ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      const aRank = a.league_rank ?? 99;
      const bRank = b.league_rank ?? 99;
      if (aRank !== bRank) return aRank - bRank;
      const at = Date.parse(a.kickoff || '') || 0;
      const bt = Date.parse(b.kickoff || '') || 0;
      return descendingTime ? bt - at : at - bt;
    };

    const live = merged.filter((m) => !isFin(m) && isLiveMatch(m.status_short, m.status)).sort((a, b) => byPriority(a, b));
    const upcoming = merged
      .filter((m) => !isFin(m) && !isLiveMatch(m.status_short, m.status))
      .sort((a, b) => byPriority(a, b));
    const finished = merged.filter((m) => isFin(m)).sort((a, b) => byPriority(a, b, true));
    const all = [...live, ...upcoming, ...finished];
    return { all, live, upcoming, finished };
  }, [relatedMatches, liveMatchesById, matchId, match?.league_slug]);

  const groupedSidebarLeagues = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    const list = sidebarBuckets[leftSidebarTab].filter((m) => {
      if (!q) return true;
      const slug = m.league_slug || '';
      const country = leagueMetaBySlug[slug]?.country || inferLeagueCountry(slug, m.league_name);
      return (
        m.home_name.toLowerCase().includes(q) ||
        m.away_name.toLowerCase().includes(q) ||
        m.league_name.toLowerCase().includes(q) ||
        country.toLowerCase().includes(q)
      );
    });

    const groups = new Map<
      string,
      {
        slug: string;
        name: string;
        country: string;
        flag: string;
        logo: string;
        rank: number;
        liveCount: number;
        matches: MatchItem[];
      }
    >();

    for (const m of list.slice(0, 90)) {
      const slug = m.league_slug || m.league_name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const meta = leagueMetaBySlug[slug];
      const existing = groups.get(slug);
      const mFin =
        ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED', 'CANC', 'PST'].includes((m.status_short || '').toUpperCase()) ||
        m.status === 'finished';
      const mLive = !mFin && isLiveMatch(m.status_short, m.status);

      if (existing) {
        existing.matches.push(m);
        if (mLive) existing.liveCount += 1;
      } else {
        groups.set(slug, {
          slug,
          name: m.league_name || meta?.name || 'Competition',
          country: meta?.country || inferLeagueCountry(slug, m.league_name) || 'International',
          flag: meta?.flag || '',
          logo: meta?.logo || '',
          rank: getLeagueOrderRank(slug, m.league_rank),
          liveCount: mLive ? 1 : 0,
          matches: [m],
        });
      }
    }

    const currentLeagueSlug = match?.league_slug || '';
    return Array.from(groups.values()).sort((a, b) => {
      const aSame = currentLeagueSlug && a.slug === currentLeagueSlug ? 0 : 1;
      const bSame = currentLeagueSlug && b.slug === currentLeagueSlug ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      if (b.liveCount !== a.liveCount) return b.liveCount - a.liveCount;
      return a.rank - b.rank;
    });
  }, [sidebarBuckets, leftSidebarTab, sidebarSearch, leagueMetaBySlug, match?.league_slug]);

  useEffect(() => {
    if (didAutoPickTabRef.current) return;
    const total = sidebarBuckets.all.length;
    if (total === 0) return;
    didAutoPickTabRef.current = true;
    if (sidebarBuckets.live.length > 0) setLeftSidebarTab('live');
    else if (sidebarBuckets.upcoming.length > 0) setLeftSidebarTab('upcoming');
    else if (sidebarBuckets.finished.length > 0) setLeftSidebarTab('finished');
    else setLeftSidebarTab('all');
  }, [sidebarBuckets.all.length, sidebarBuckets.live.length, sidebarBuckets.upcoming.length, sidebarBuckets.finished.length]);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [tab, matchId]);

  const goalScorers = useMemo(() => {
    const events = match?.events || [];
    const goals = events.filter((ev) => {
      const raw = `${ev.type || ''} ${ev.detail || ''}`.toLowerCase();
      return (
        (ev.type === 'Goal' || raw.includes('goal') || raw.includes('penalty')) &&
        !raw.includes('disallowed') &&
        !raw.includes('missed') &&
        !raw.includes('saved')
      );
    });
    const sortDesc = (list: MatchEvent[]) => [...list].sort((a, b) => (b.minute || 0) - (a.minute || 0));
    return {
      home: sortDesc(goals.filter((g) => g.team === 'home')),
      away: sortDesc(goals.filter((g) => g.team === 'away')),
    };
  }, [match?.events]);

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
  const channels = match.recommended_channels || [];
  const highlights = match.highlights || [];
  const matchLabel = `${match.home_name} vs ${match.away_name}`;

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

  const hasScorerStrip = !spoilerFree && (goalScorers.home.length > 0 || goalScorers.away.length > 0);

  return (
    <div className="space-y-5">
      {/* Top Navigation Bar (Clean Back link; Notify Me & Follow live inside Match Scoreboard Footer) */}
      <div className="flex items-center justify-between gap-2">
        <Link to="/" className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          Back to Matchday
        </Link>
      </div>

      {/* 3-Column Desktop Grid (30% Left Switcher | 40% Center Match Center | 30% Right Desktop Ads; Mobile 1-Col Unchanged) */}
      <div className="grid grid-cols-1 items-start gap-4 xl:gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,4fr)_minmax(0,3fr)]">
        {/* LEFT COLUMN (30% Desktop): League-Grouped All / Live / Upcoming / Finished Switcher */}
        <aside className="hidden lg:block min-w-0 space-y-4 lg:sticky lg:top-20">
          <div className="bento-tile space-y-3 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {leftSidebarTab === 'live' && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#EF4444] animate-pulse" />
                  )}
                  <h2 className="truncate font-heading text-xs font-extrabold uppercase tracking-wider text-foreground">
                    Match Switcher
                  </h2>
                </div>
                <p className="truncate text-[10px] text-muted-foreground">Same competition pinned first</p>
              </div>
              <Link to="/matches" className="shrink-0 text-[11px] font-bold text-primary hover:underline">
                Full Schedule
              </Link>
            </div>

            <div className="grid grid-cols-4 gap-1 rounded-xl border border-border/70 bg-surface-2 p-1">
              {(
                [
                  { id: 'all', label: `All (${sidebarBuckets.all.length})` },
                  { id: 'live', label: `Live (${sidebarBuckets.live.length})` },
                  { id: 'upcoming', label: `Up (${sidebarBuckets.upcoming.length})` },
                  { id: 'finished', label: `FT (${sidebarBuckets.finished.length})` },
                ] as const
              ).map((t) => {
                const active = leftSidebarTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      didAutoPickTabRef.current = true;
                      setLeftSidebarTab(t.id);
                    }}
                    className={`min-h-[30px] truncate rounded-lg px-1 text-[10px] font-bold transition ${
                      active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Filter club, league, or country..."
                className="h-8 w-full rounded-lg border border-border/70 bg-surface-2 pl-8 pr-2.5 text-[11px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
            </div>

            <div className="no-scrollbar max-h-[calc(100vh-15.5rem)] space-y-2.5 overflow-y-auto">
              {groupedSidebarLeagues.map((grp) => {
                const isSameCurrentLeague = grp.slug === match.league_slug;
                const collapseKey = `${leftSidebarTab}:${grp.slug}`;
                const isCollapsed = Boolean(collapsedSidebarLeagues[collapseKey]);
                return (
                  <div key={collapseKey} className="space-y-1.5">
                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                        isSameCurrentLeague ? 'border-primary/45 bg-primary/8' : 'border-border/60 bg-surface-2/85'
                      }`}
                    >
                      <Link to={`/leagues/${grp.slug}`} className="group/lg flex min-w-0 flex-1 items-center gap-2">
                        <LeagueLogo name={grp.name} logo={grp.logo} size="xs" className="h-6 w-6 p-0.5 rounded-lg" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate font-heading text-[11px] font-extrabold uppercase tracking-wider text-foreground group-hover/lg:text-primary">
                              {grp.name}
                            </span>
                            {grp.liveCount > 0 && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#EF4444]/15 px-1 py-0.5 font-mono text-[9px] font-extrabold text-[#EF4444]">
                                {grp.liveCount} LIVE
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                            <CountryFlag country={grp.country} flag={grp.flag} className="h-2.5 w-3.5" />
                            <span className="truncate">{grp.country}</span>
                          </div>
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedSidebarLeagues((prev) => ({ ...prev, [collapseKey]: !prev[collapseKey] }))
                        }
                        aria-expanded={!isCollapsed}
                        aria-label={isCollapsed ? `Show ${grp.name} matches` : `Hide ${grp.name} matches`}
                        className="inline-flex min-h-[26px] shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-background/60 px-2 py-0.5 text-[10px] font-bold text-muted-foreground hover:border-primary/50 hover:text-foreground"
                      >
                        <span className="font-mono tabular-nums text-foreground">{grp.matches.length}</span>
                        <span>{isCollapsed ? 'Show' : 'Hide'}</span>
                        {isCollapsed ? (
                          <ChevronDown className="h-3 w-3 text-primary" />
                        ) : (
                          <ChevronUp className="h-3 w-3 text-primary" />
                        )}
                      </button>
                    </div>

                    {!isCollapsed && (
                      <div className="space-y-1.5 pl-0.5">
                        {grp.matches.map((m) => {
                          const mFin =
                            ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED', 'CANC', 'PST'].includes((m.status_short || '').toUpperCase()) ||
                            m.status === 'finished';
                          const mLive = !mFin && isLiveMatch(m.status_short, m.status);

                          return (
                            <Link
                              key={m.id}
                              to={`/matches/${m.id}`}
                              className="block rounded-xl border border-border/60 bg-surface-2/60 p-2.5 transition hover:border-primary/60"
                            >
                              <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px]">
                                <span className="truncate font-semibold text-muted-foreground">
                                  {m.round || formatMatchDate(m.kickoff, timezone)}
                                </span>
                                {mLive ? (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#EF4444]/15 px-1.5 py-0.5 font-mono font-bold text-[#EF4444]">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444] animate-pulse" />
                                    {m.clock_display || `${m.minute ?? 0}'`}
                                  </span>
                                ) : mFin ? (
                                  <span className="shrink-0 font-mono font-bold text-emerald-400">
                                    {m.status_short === 'ENDED' ? 'FT' : m.status_short || 'FT'}
                                  </span>
                                ) : (
                                  <span className="shrink-0 font-mono font-semibold text-muted-foreground">
                                    {formatKickoffTime(m.kickoff, timezone)}
                                  </span>
                                )}
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <TeamCrest name={m.home_name} short={m.home_short} logo={m.home_logo} fallbackLogos={m.home_logos} color={m.home_color} size="sm" />
                                    <span className="truncate font-semibold">{m.home_name}</span>
                                  </span>
                                  <span className="shrink-0 font-heading font-extrabold tabular-nums">
                                    {m.home_score !== null ? m.home_score : '—'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <TeamCrest name={m.away_name} short={m.away_short} logo={m.away_logo} fallbackLogos={m.away_logos} color={m.away_color} size="sm" />
                                    <span className="truncate font-semibold">{m.away_name}</span>
                                  </span>
                                  <span className="shrink-0 font-heading font-extrabold tabular-nums">
                                    {m.away_score !== null ? m.away_score : '—'}
                                  </span>
                                </div>
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {groupedSidebarLeagues.length === 0 && (
                <div className="rounded-xl border border-dashed border-border/60 py-6 text-center text-xs text-muted-foreground">
                  No {leftSidebarTab} matches match this view.
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* CENTER COLUMN (1/3 Desktop, Full Width Mobile): Scoreboard, Scorers, 2D Pitch & 8 Tabs */}
        <div className="min-w-0 space-y-5">
          {/* Match Header Scoreboard */}
          <div className="bento-tile p-4 sm:p-5">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Link to={`/leagues/${match.league_slug}`} className="inline-flex items-center gap-1.5 font-bold text-primary hover:underline">
                  {league?.logo && (
                    <img
                      src={league.logo}
                      alt={league.name}
                      referrerPolicy="no-referrer"
                      className="h-4 w-4 object-contain"
                    />
                  )}
                  <span className="truncate">{league?.name || match.league_name}</span>
                </Link>
                {league?.flag && (
                  <img
                    src={league.flag}
                    alt={league.country || ''}
                    referrerPolicy="no-referrer"
                    className="h-3 w-4 rounded-[2px] object-cover"
                  />
                )}
                {match.round && <span className="truncate text-muted-foreground">· {match.round}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {match.venue && (
                  <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{match.venue}</span>
                  </span>
                )}
                <span>{formatMatchDate(match.kickoff, timezone)}</span>
              </div>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
              <Link
                to={`/teams/${encodeURIComponent(
                  match.home_name
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '')
                )}`}
                className="flex min-w-0 flex-col items-center gap-1.5 text-center hover:text-primary"
              >
                <TeamCrest name={match.home_name} short={match.home_short} logo={match.home_logo} fallbackLogos={match.home_logos} color={match.home_color} size="lg" />
                <span className="line-clamp-2 font-heading text-xs font-extrabold sm:text-sm">{match.home_name}</span>
              </Link>

              <div className="space-y-2 text-center">
                <div className="rounded-2xl border border-border bg-surface-2 px-3.5 py-2.5 sm:px-5 sm:py-3">
                  {live && (
                    <div className="mb-1.5 flex justify-center">
                      <LiveMatchClock match={match} variant="hero" />
                    </div>
                  )}
                  {finished && (
                    <div className="mb-1.5 flex justify-center">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-heading text-[10px] font-extrabold text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" />
                        FINISHED · {match.status_short === 'ENDED' ? 'FT' : match.status_short || 'FT'}
                      </span>
                    </div>
                  )}
                  <div className="font-heading text-2xl font-extrabold tabular-nums sm:text-4xl">
                    {spoilerFree && (live || finished)
                      ? '•• : ••'
                      : match.home_score !== null
                      ? `${match.home_score} : ${match.away_score}`
                      : formatKickoffTime(match.kickoff, timezone)}
                  </div>
                  <div className="mt-1 flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <span>
                      {finished
                        ? match.status_short === 'AET'
                          ? 'Finished (AET)'
                          : match.status_short === 'PEN'
                          ? 'Finished (Pens)'
                          : 'Finished'
                        : match.status_short === 'HT'
                        ? 'Half Time'
                        : match.status_short === 'ET'
                        ? 'Extra Time'
                        : live
                        ? 'Live Match Center'
                        : formatMatchDate(match.kickoff, timezone)}
                    </span>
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
                to={`/teams/${encodeURIComponent(
                  match.away_name
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '')
                )}`}
                className="flex min-w-0 flex-col items-center gap-1.5 text-center hover:text-primary"
              >
                <TeamCrest name={match.away_name} short={match.away_short} logo={match.away_logo} fallbackLogos={match.away_logos} color={match.away_color} size="lg" />
                <span className="line-clamp-2 font-heading text-xs font-extrabold sm:text-sm">{match.away_name}</span>
              </Link>
            </div>

            {/* Clean Symmetric Goalscorers Strip (Adapted natively to GoalLive theme) */}
            {hasScorerStrip && (
              <div className="mt-3.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2.5 border-t border-border/50 pt-3 text-[11px]">
                <div className="space-y-0.5 text-right">
                  {goalScorers.home.map((g, idx) => (
                    <div key={`hg-${idx}-${g.minute}`} className="truncate font-medium text-muted-foreground">
                      <span className="font-semibold text-foreground">{g.player || match.home_short}</span>{' '}
                      <span className="font-mono text-[10px] text-primary">{formatGoalMinute(g)}</span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-center pt-0.5 text-primary/80" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-none stroke-current" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <polygon points="12 7 16 10 14.5 15 9.5 15 8 10" fill="currentColor" stroke="none" />
                  </svg>
                </div>

                <div className="space-y-0.5 text-left">
                  {goalScorers.away.map((g, idx) => (
                    <div key={`ag-${idx}-${g.minute}`} className="truncate font-medium text-muted-foreground">
                      <span className="font-semibold text-foreground">{g.player || match.away_short}</span>{' '}
                      <span className="font-mono text-[10px] text-primary">{formatGoalMinute(g)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(finished || match.status_short === 'HT' || (match.minute && match.minute >= 45) || (match.added_time && match.added_time > 0) || match.status_short === 'ET') && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs">
                {finished ? (
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Radio className="h-3.5 w-3.5 text-primary" />
                    <span>Tap any match event below to replay animation</span>
                  </div>
                ) : (
                  <span />
                )}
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

            {/* Relocated Match Action Strip (Bottom of Scoreboard Card) */}
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 border-t border-border/60 pt-3.5 sm:justify-between">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!finished && channels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleWatchLiveMatch()}
                    disabled={tuningWatch}
                    className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-extrabold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Watch Live
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleMatchAlert(match.id)}
                  className={`inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                    alertOn
                      ? 'border-primary/60 bg-primary/15 text-primary'
                      : 'border-border bg-surface-2 text-foreground hover:border-primary/50'
                  }`}
                >
                  {alertOn ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                  {alertOn ? 'Alerts On' : 'Notify Me'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleFavorite('matches', match.id, matchLabel)}
                  className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-semibold hover:border-primary/50"
                >
                  <Star className={`h-3.5 w-3.5 ${fav ? 'fill-primary text-primary' : ''}`} />
                  {fav ? 'Following' : 'Follow'}
                </button>
              </div>
            </div>
          </div>

          {/* Pre-Hydrated Real-Time Interactive 2D Live Pitch & Ball Tracker (Zero Wait) */}
          <LiveBallTracker match={match} initialFrame={initialTrackerFrame} />

          {/* Admin-Assigned Live Broadcast Channels ONLY */}
          {channels.length > 0 && (
            <div className="bento-tile space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tv className="h-4 w-4 text-primary" />
                  <h2 className="font-heading text-sm font-extrabold">Live Broadcast Channels</h2>
                </div>
                {!finished && channels[0]?.stream_url && (
                  <button
                    type="button"
                    onClick={() => {
                      playChannel(channels[0]);
                      navigate(`/tv/channel/${channels[0].id}`);
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-extrabold text-primary-foreground transition hover:opacity-90"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Watch Live
                  </button>
                )}
              </div>
              <HorizontalScroller ariaLabel="Match broadcast channels">
                <div className="flex w-max gap-2 pb-1 pr-4">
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
                      {ch.is_uhd && <span className="rounded bg-primary/20 px-1 text-[10px] font-bold text-primary">4K</span>}
                    </button>
                  ))}
                </div>
              </HorizontalScroller>
            </div>
          )}

          {/* 8-Tab Deep Tactical Navigation Bar (Smooth Scroll + Clean Hidden Scrollbars) */}
          <div className="border-b border-border/70 pb-2">
            <HorizontalScroller ariaLabel="Match analysis sections" scrollStep={240}>
              <div className="flex w-max gap-1.5 pb-1 pr-4">
                {tabs.map((t) => {
                  const active = tab === t.key || (tab === 'overview' && t.key === 'overview');
                  return (
                    <Link
                      key={t.key}
                      ref={active ? activeTabRef : undefined}
                      to={t.path}
                      className={`inline-flex min-h-[38px] shrink-0 items-center whitespace-nowrap rounded-xl px-3.5 py-2 font-heading text-xs font-bold transition ${
                        active
                          ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25'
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
              <StandingsTable rows={table} leagueSlug={match.league_slug} />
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
                <span className="text-xs text-muted-foreground">GoalLive Highlights</span>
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

        {/* RIGHT COLUMN (30% Desktop): Desktop Ad Placements ONLY (Mobile Stays Clean with Zero Ads) */}
        <aside className="hidden lg:block min-w-0 space-y-4 lg:sticky lg:top-20">
          <DesktopAdSlot slot="match_detail_banner" />
          <DesktopAdSlot slot="match_detail_long" />
        </aside>
      </div>
    </div>
  );
};

