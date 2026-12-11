import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Globe,
  ShieldCheck,
  Smartphone,
  Star,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import { DesktopAdSlot } from '../components/DesktopAdSlot';
import { SectionLoader } from '../components/GlobalLoader';
import { HeroMatchSlider } from '../components/HeroMatchSlider';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { LiveMatchClock } from '../components/MatchLiveVisuals';
import { CountryFlag, LeagueLogo } from '../components/MediaBadges';
import { StandingsTable } from '../components/StandingsTable';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, StandingRow } from '../types';
import { formatKickoffTime, getDateKeyInTimezone, getOffsetDateKeyInTimezone, getTodayDateKeyInTimezone, isLiveMatch } from '../utils';
import { getLeagueOrderRank, inferLeagueCountry } from '../utils/leagueMeta';

const QUICK_LEAGUE_FILTERS = [
  { slug: '', label: 'All Leagues' },
  { slug: 'premier-league', label: 'EPL' },
  { slug: 'champions-league', label: 'UCL' },
  { slug: 'laliga', label: 'LaLiga' },
  { slug: 'serie-a', label: 'Serie A' },
  { slug: 'bundesliga', label: 'Bundesliga' },
  { slug: 'ligue-1', label: 'Ligue 1' },
  { slug: 'europa-league', label: 'UEL' },
  { slug: 'saudi-pro-league', label: 'Saudi Pro' },
  { slug: 'afc-champions-league', label: 'AFC CL' },
  { slug: 'bangladesh-premier-league', label: 'BD Premier' },
];

interface CountryGroup {
  country: string;
  flag: string;
  liveCount: number;
  matchCount: number;
  leagues: LeagueItem[];
}

interface CountryDetailResponse {
  country: string;
  flag: string;
  leagues: LeagueItem[];
  matches: MatchItem[];
  liveCount: number;
  upcomingCount: number;
  finishedCount: number;
}

interface HomeData {
  featured: MatchItem | null;
  featuredSlides?: MatchItem[];
  heroModeUsed?: 'live' | 'upcoming' | 'manual';
  heroConfig?: {
    heroMode: 'auto' | 'selected_leagues' | 'manual_matches';
    heroPrioritizeLive: boolean;
    heroLeagueSlugs: string[];
    heroMatchIds: string[];
    heroIntervalSec: number;
    heroMaxSlides: number;
  };
  calendarCounts?: Record<string, number>;
  live: MatchItem[];
  today: MatchItem[];
  upcoming: MatchItem[];
  finished?: MatchItem[];
  leagues: LeagueItem[];
  countries?: CountryGroup[];
  table: StandingRow[];
  activeSourcesCount?: number;
  totalSourcesCount?: number;
  totalMatches: number;
  totalLeagues: number;
  syncedAt: string;
}

type SmartFilter = 'all' | 'live' | 'on_tv' | 'free_stream' | 'favorites' | 'upcoming' | 'finished';

function isoDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function isFinishedMatch(m: MatchItem): boolean {
  const st = (m.status_short || '').toUpperCase();
  return ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED', 'CANC', 'PST'].includes(st) || m.status === 'finished';
}

function isStrictlyUpcoming(m: MatchItem, nowMs: number): boolean {
  if (isFinishedMatch(m) || isLiveMatch(m.status_short, m.status)) return false;
  const ko = Date.parse(m.kickoff || '');
  return Number.isFinite(ko) ? ko >= nowMs - 10 * 60_000 : true;
}

function formatDayHeading(dayKey: string, todayKey: string, tomorrowKey: string, yesterdayKey?: string): string {
  const parsed = new Date(`${dayKey}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dayKey;
  const formatted = parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  if (dayKey === todayKey) return `Today · ${formatted}`;
  if (dayKey === tomorrowKey) return `Tomorrow · ${formatted}`;
  if (yesterdayKey && dayKey === yesterdayKey) return `Yesterday · ${formatted}`;
  return formatted;
}

export const HomePage: React.FC = () => {
  const {
    account,
    userToken,
    timezone,
    siteSettings,
    isMatchAlertActive,
    toggleMatchAlert,
    liveMatchesById,
    favorites,
    toggleFavorite,
    togglePinMatch,
  } = useApp();
  const { playChannel } = useTvPlayer();

  const [data, setData] = useState<HomeData | null>(() => {
    try {
      const raw = sessionStorage.getItem('goallive:home-cache:v3');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { savedAt?: number; payload?: HomeData };
      if (parsed?.payload && typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt < 30 * 60_000) {
        return parsed.payload;
      }
    } catch {
      // Ignore storage errors
    }
    return null;
  });
  const [forYouMatches, setForYouMatches] = useState<Array<MatchItem & { matchReasons?: string[] }>>([]);
  const [loading, setLoading] = useState(() => !data);
  const [smartFilter, setSmartFilter] = useState<SmartFilter>('all');
  const [selectedLeagueSlug, setSelectedLeagueSlug] = useState<string>('');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(''); // '' = All Matchdays (TODAY highlighted & centered!)
  const [dateFetchedMatches, setDateFetchedMatches] = useState<MatchItem[] | null>(null);
  const [dateLoading, setDateLoading] = useState(false);
  const [collapsedLeagues, setCollapsedLeagues] = useState<Record<string, boolean>>({});
  const dateStripRef = useRef<HTMLDivElement | null>(null);
  const dateItemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const retryTimerRef = useRef<number | null>(null);

  const quickDateKeys = useMemo(() => {
    return {
      yesterday: getOffsetDateKeyInTimezone(timezone, -1),
      today: getTodayDateKeyInTimezone(timezone),
      tomorrow: getOffsetDateKeyInTimezone(timezone, 1),
    };
  }, [timezone]);

  const [expandedCountries, setExpandedCountries] = useState<Record<string, boolean>>({
    England: true,
    Spain: true,
    Europe: true,
  });

  // Interactive Country/Region detail explorer (Mobile, Tablet & Desktop)
  const [activeCountry, setActiveCountry] = useState<string | null>(null);
  const [countryDetail, setCountryDetail] = useState<CountryDetailResponse | null>(null);
  const [countryLoading, setCountryLoading] = useState(false);

  const loadHome = async (allowRetry = true) => {
    try {
      const res = await fetch(`/api/home?tz=${encodeURIComponent(timezone)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const next = (await res.json()) as HomeData;
      if (!next || typeof next !== 'object') return;
      const hasAnyMatches =
        (next.live?.length || 0) +
          (next.today?.length || 0) +
          (next.upcoming?.length || 0) +
          (next.finished?.length || 0) >
        0;
      if (!hasAnyMatches) {
        if (allowRetry) {
          if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = window.setTimeout(() => void loadHome(false), 2500);
        }
        return;
      }

      setData((prev) => {
        // Protect against a brief cold-start blip momentarily dropping Live matches to 0
        if (
          prev &&
          (prev.live?.length || 0) > 0 &&
          (next.live?.length || 0) === 0 &&
          allowRetry
        ) {
          if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = window.setTimeout(() => void loadHome(false), 2500);
          return { ...next, live: prev.live };
        }
        try {
          sessionStorage.setItem(
            'goallive:home-cache:v3',
            JSON.stringify({ savedAt: Date.now(), payload: next })
          );
        } catch {
          // Ignore quota errors
        }
        return next;
      });
    } catch {
      // Keep last known good real-time state cleanly on transient network blip
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHome(true);
    const timer = window.setInterval(() => void loadHome(true), 15_000);
    return () => {
      window.clearInterval(timer);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, [timezone]);

  // Real-time fetch whenever user selects a specific date (no blank loading flash on background polls!)
  useEffect(() => {
    if (!selectedDateKey) {
      setDateFetchedMatches(null);
      return;
    }
    let active = true;
    const loadDate = async (isBackground = false) => {
      if (!isBackground) setDateLoading(true);
      try {
        const res = await fetch(
          `/api/matches?date=${encodeURIComponent(selectedDateKey)}&limit=500&tz=${encodeURIComponent(timezone)}`,
          { cache: 'no-store' }
        );
        if (res.ok && active) {
          const d = await res.json();
          if (Array.isArray(d.matches)) {
            setDateFetchedMatches(d.matches);
          }
        }
      } catch {
        // Keep existing matches on network error
      } finally {
        if (active && !isBackground) setDateLoading(false);
      }
    };
    void loadDate(false);
    const t = window.setInterval(() => void loadDate(true), 30_000);
    return () => {
      active = false;
      window.clearInterval(t);
    };
  }, [selectedDateKey, timezone]);

  useEffect(() => {
    if (!account.signedIn || account.isAdmin) {
      setForYouMatches([]);
      return;
    }
    fetch('/api/feed/personalized', {
      credentials: 'include',
      headers: userToken ? { Authorization: `Bearer ${userToken}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.personalized && Array.isArray(d.matches)) {
          setForYouMatches(d.matches.slice(0, 4));
        }
      })
      .catch(() => {});
  }, [account.signedIn, account.isAdmin, userToken]);

  const openCountryExplorer = async (countryName: string) => {
    setActiveCountry(countryName);
    setCountryLoading(true);
    try {
      const res = await fetch(`/api/countries/${encodeURIComponent(countryName)}`);
      if (res.ok) {
        setCountryDetail(await res.json());
      }
    } catch {
      // Non-fatal
    } finally {
      setCountryLoading(false);
    }
  };

  const mergeLive = (m: MatchItem): MatchItem =>
    liveMatchesById[m.id] ? { ...m, ...liveMatchesById[m.id] } : m;

  const liveList = useMemo(
    () => (data?.live || []).map(mergeLive).filter((m) => !isFinishedMatch(m) && isLiveMatch(m.status_short, m.status)),
    [data?.live, liveMatchesById]
  );
  const todayList = useMemo(() => (data?.today || []).map(mergeLive), [data?.today, liveMatchesById]);
  const upcomingList = useMemo(() => (data?.upcoming || []).map(mergeLive), [data?.upcoming, liveMatchesById]);
  const finishedList = useMemo(() => (data?.finished || []).map(mergeLive), [data?.finished, liveMatchesById]);
  const leagues = data?.leagues || [];

  // Hero Slider Slides (Live-first priority + Admin featured league/match controls)
  const heroSlides = useMemo(() => {
    const raw = data?.featuredSlides?.length
      ? data.featuredSlides
      : data?.featured
      ? [data.featured]
      : [];
    return raw.map(mergeLive);
  }, [data?.featuredSlides, data?.featured, liveMatchesById]);

  // Clean 17-day Date Strip: Past 5 days + TODAY (resolved in visitor timezone, auto-centered!) + Next 11 days
  const scheduleDays = useMemo(() => {
    const todayKey = quickDateKeys.today;
    const yestKey = quickDateKeys.yesterday;
    const tomKey = quickDateKeys.tomorrow;
    const baseMs = Date.parse(`${todayKey}T12:00:00Z`);
    const anchorMs = Number.isFinite(baseMs) ? baseMs : Date.now();

    return Array.from({ length: 17 }, (_, i) => {
      const d = new Date(anchorMs + (i - 5) * 86_400_000);
      const key = isoDayKey(d);
      return {
        key,
        isToday: key === todayKey,
        dayName:
          key === todayKey
            ? 'TODAY'
            : key === yestKey
            ? 'YEST'
            : key === tomKey
            ? 'TOM'
            : d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase(),
        dateNum: d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', timeZone: 'UTC' }),
      };
    });
  }, [quickDateKeys.today, quickDateKeys.yesterday, quickDateKeys.tomorrow]);

  // Auto-center the highlighted/selected matchday date right in the horizontal middle of the screen!
  const highlightedDateKey = selectedDateKey || quickDateKeys.today;
  useEffect(() => {
    const container = dateStripRef.current;
    const btn = dateItemRefs.current[highlightedDateKey];
    if (!container || !btn) return;
    const scrollTarget = btn.offsetLeft - container.clientWidth / 2 + btn.clientWidth / 2;
    container.scrollTo({
      left: Math.max(0, scrollTarget),
      behavior: 'smooth',
    });
  }, [highlightedDateKey, loading]);

  // Combined strictly deduplicated feed (by ID and normalized home+away+day key in visitor timezone)
  const combinedMatches = useMemo(() => {
    const byId = new Map<string, MatchItem>();
    const byPairDay = new Map<string, string>();
    const normKey = (s: string) =>
      s
        .toLowerCase()
        .replace(/\b(fc|cf|sc|ac|as|afc|fk|sv|vfb|rb|cd|ud|ssc|sl|cp)\b/g, '')
        .replace(/[^a-z0-9]/g, '');

    for (const m of [...liveList, ...todayList, ...upcomingList, ...finishedList, ...(dateFetchedMatches || []).map(mergeLive)]) {
      const day = m.kickoff ? getDateKeyInTimezone(m.kickoff, timezone) : '';
      const pairKey = `${normKey(m.home_name)}::${normKey(m.away_name)}::${day}`;
      const existingId = byPairDay.get(pairKey);
      if (existingId && existingId !== m.id) {
        const prev = byId.get(existingId);
        // Keep whichever version has live status or richer scores/logos
        const prevScore =
          (prev && !isFinishedMatch(prev) && isLiveMatch(prev.status_short, prev.status) ? 50 : 0) +
          (prev?.home_score !== null ? 20 : 0) +
          (prev?.home_logo ? 10 : 0);
        const curScore =
          (!isFinishedMatch(m) && isLiveMatch(m.status_short, m.status) ? 50 : 0) +
          (m.home_score !== null ? 20 : 0) +
          (m.home_logo ? 10 : 0);
        if (curScore > prevScore) {
          byId.delete(existingId);
          byId.set(m.id, m);
          byPairDay.set(pairKey, m.id);
        }
        continue;
      }
      byId.set(m.id, m);
      byPairDay.set(pairKey, m.id);
    }
    return Array.from(byId.values());
  }, [liveList, todayList, upcomingList, finishedList, dateFetchedMatches, liveMatchesById, timezone]);

  const activeDayKey = selectedDateKey || quickDateKeys.today;

  // Per-day fixture counts in visitor timezone
  const matchCountByDay = useMemo(() => {
    const counts: Record<string, number> = { ...(data?.calendarCounts || {}) };
    for (const m of combinedMatches) {
      const k = m.kickoff ? getDateKeyInTimezone(m.kickoff, timezone) : '';
      if (k) counts[k] = Math.max(counts[k] || 0, 1);
    }
    return counts;
  }, [data?.calendarCounts, combinedMatches, timezone]);

  // Strict Filter counts (All reflects active day / Today matches!)
  const filterCounts = useMemo(() => {
    const nowMs = Date.now();
    const dayPool =
      selectedDateKey && dateFetchedMatches
        ? dateFetchedMatches.map(mergeLive).filter((m) => (m.kickoff ? getDateKeyInTimezone(m.kickoff, timezone) : '') === activeDayKey)
        : combinedMatches.filter((m) => (m.kickoff ? getDateKeyInTimezone(m.kickoff, timezone) : '') === activeDayKey);
    const live = combinedMatches.filter((m) => !isFinishedMatch(m) && isLiveMatch(m.status_short, m.status)).length;
    const onTv = combinedMatches.filter((m) => (m.recommended_channels?.length || 0) > 0).length;
    const freeStream = combinedMatches.filter((m) =>
      (m.recommended_channels || []).some((ch) => Boolean(ch.is_free_stream || ch.stream_url))
    ).length;
    const fav = combinedMatches.filter(
      (m) =>
        favorites.matches.includes(m.id) ||
        favorites.leagues.includes(m.league_slug) ||
        favorites.teams.some(
          (t) => m.home_name.toLowerCase().includes(t.toLowerCase()) || m.away_name.toLowerCase().includes(t.toLowerCase())
        )
    ).length;
    const upcoming = combinedMatches.filter((m) => isStrictlyUpcoming(m, nowMs)).length;
    const finished = combinedMatches.filter((m) => isFinishedMatch(m)).length;
    return { all: dayPool.length, live, onTv, freeStream, fav, upcoming, finished };
  }, [combinedMatches, dateFetchedMatches, selectedDateKey, activeDayKey, favorites, liveMatchesById, timezone]);

  const filteredMatches = useMemo(() => {
    const nowMs = Date.now();
    const matchStatusTier = (m: MatchItem) => {
      const fin = isFinishedMatch(m);
      if (!fin && isLiveMatch(m.status_short, m.status)) return 0; // LIVE first
      if (!fin) return 1; // UPCOMING second
      return 2; // FINISHED third
    };

    let list = selectedDateKey && dateFetchedMatches ? dateFetchedMatches.map(mergeLive) : combinedMatches;

    if (smartFilter === 'live') {
      list = combinedMatches.filter((m) => !isFinishedMatch(m) && isLiveMatch(m.status_short, m.status));
    } else if (smartFilter === 'on_tv') {
      list = combinedMatches.filter((m) => (m.recommended_channels?.length || 0) > 0);
    } else if (smartFilter === 'free_stream') {
      list = combinedMatches.filter((m) =>
        (m.recommended_channels || []).some((ch) => Boolean(ch.is_free_stream || ch.stream_url))
      );
    } else if (smartFilter === 'favorites') {
      list = combinedMatches.filter(
        (m) =>
          favorites.matches.includes(m.id) ||
          favorites.leagues.includes(m.league_slug) ||
          favorites.teams.some(
            (t) => m.home_name.toLowerCase().includes(t.toLowerCase()) || m.away_name.toLowerCase().includes(t.toLowerCase())
          )
      );
    } else if (smartFilter === 'upcoming') {
      if (selectedDateKey) {
        list = list.filter((m) => (m.kickoff ? getDateKeyInTimezone(m.kickoff, timezone) : '') === selectedDateKey);
      }
      list = list
        .filter((m) => isStrictlyUpcoming(m, nowMs))
        .sort((a, b) => Date.parse(a.kickoff || '') - Date.parse(b.kickoff || ''));
    } else if (smartFilter === 'finished') {
      if (selectedDateKey) {
        list = list.filter((m) => (m.kickoff ? getDateKeyInTimezone(m.kickoff, timezone) : '') === selectedDateKey);
      }
      list = list
        .filter((m) => isFinishedMatch(m))
        .sort((a, b) => Date.parse(b.kickoff || '') - Date.parse(a.kickoff || ''));
    } else {
      // 'all': Show TODAY's matches (or user-selected day's matches) ONLY!
      // Inside every league: LIVE -> UPCOMING (earliest first) -> FINISHED!
      const dayMatches = list.filter((m) => (m.kickoff ? getDateKeyInTimezone(m.kickoff, timezone) : '') === activeDayKey);
      if (selectedLeagueSlug) {
        const leagueDay = dayMatches.filter((m) => m.league_slug === selectedLeagueSlug);
        // If user explicitly picked a top league tab that isn't playing today, show its active/upcoming schedule cleanly
        list =
          leagueDay.length > 0
            ? leagueDay
            : combinedMatches.filter((m) => m.league_slug === selectedLeagueSlug);
      } else {
        list = dayMatches;
      }

      list = [...list].sort((a, b) => {
        const aTier = matchStatusTier(a);
        const bTier = matchStatusTier(b);
        if (aTier !== bTier) return aTier - bTier;
        const aRank = getLeagueOrderRank(a.league_slug, a.league_rank);
        const bRank = getLeagueOrderRank(b.league_slug, b.league_rank);
        if (aRank !== bRank) return aRank - bRank;
        if (aTier === 2) {
          return (Date.parse(b.kickoff || '') || 0) - (Date.parse(a.kickoff || '') || 0);
        }
        return (Date.parse(a.kickoff || '') || 0) - (Date.parse(b.kickoff || '') || 0);
      });
    }

    if (selectedLeagueSlug && smartFilter !== 'all') {
      list = list.filter((m) => m.league_slug === selectedLeagueSlug);
    }

    return list;
  }, [
    combinedMatches,
    dateFetchedMatches,
    selectedDateKey,
    activeDayKey,
    smartFilter,
    selectedLeagueSlug,
    favorites,
    liveMatchesById,
    timezone,
  ]);

  const groupedFixtures = useMemo(() => {
    const groupedMap: Record<
      string,
      { name: string; slug: string; logo?: string; country?: string; flag?: string; rank: number; liveCount: number; matches: MatchItem[] }
    > = {};
    const leagueBySlug = new Map(leagues.map((l) => [l.slug, l]));

    const matchStatusTier = (m: MatchItem) => {
      const fin = isFinishedMatch(m);
      if (!fin && isLiveMatch(m.status_short, m.status)) return 0; // Live first
      if (!fin) return 1; // Upcoming second
      return 2; // Finished third
    };

    for (const m of filteredMatches) {
      const live = !isFinishedMatch(m) && isLiveMatch(m.status_short, m.status);
      if (!groupedMap[m.league_slug]) {
        const meta = leagueBySlug.get(m.league_slug);
        const resolvedCountry = inferLeagueCountry(m.league_name, m.league_slug, meta?.country);
        groupedMap[m.league_slug] = {
          name: m.league_name,
          slug: m.league_slug,
          logo: meta?.logo,
          country: resolvedCountry,
          flag: meta?.flag,
          rank: getLeagueOrderRank(m.league_slug, m.league_rank),
          liveCount: 0,
          matches: [],
        };
      }
      if (live) groupedMap[m.league_slug].liveCount += 1;
      groupedMap[m.league_slug].matches.push(m);
    }

    // Sort matches INSIDE every league: LIVE -> UPCOMING -> FINISHED
    const groups = Object.values(groupedMap);
    for (const g of groups) {
      g.matches.sort((a, b) => {
        const aTier = matchStatusTier(a);
        const bTier = matchStatusTier(b);
        if (aTier !== bTier) return aTier - bTier;
        if (aTier === 2) return (Date.parse(b.kickoff || '') || 0) - (Date.parse(a.kickoff || '') || 0);
        return (Date.parse(a.kickoff || '') || 0) - (Date.parse(b.kickoff || '') || 0);
      });
    }

    // Order leagues: Top Leagues first step-by-step (with live top leagues boosted first!)
    return groups.sort((a, b) => {
      const aTop = a.rank <= 20 ? 0 : 1;
      const bTop = b.rank <= 20 ? 0 : 1;
      if (aTop !== bTop) return aTop - bTop;
      if (aTop === 0) {
        if ((b.liveCount > 0 ? 1 : 0) !== (a.liveCount > 0 ? 1 : 0)) {
          return (b.liveCount > 0 ? 1 : 0) - (a.liveCount > 0 ? 1 : 0);
        }
        return a.rank - b.rank;
      }
      if ((b.liveCount > 0 ? 1 : 0) !== (a.liveCount > 0 ? 1 : 0)) {
        return (b.liveCount > 0 ? 1 : 0) - (a.liveCount > 0 ? 1 : 0);
      }
      if (a.rank !== b.rank) return a.rank - b.rank;
      return b.matches.length - a.matches.length;
    });
  }, [filteredMatches, leagues]);

  // Helper to build Date -> Top Leagues -> Other Leagues blocks cleanly
  const buildDateGroupedSchedule = (sourceMatches: MatchItem[], descendingDays: boolean) => {
    const leagueBySlug = new Map(leagues.map((l) => [l.slug, l]));
    const dayMap = new Map<
      string,
      Map<
        string,
        {
          name: string;
          slug: string;
          logo?: string;
          country: string;
          flag?: string;
          rank: number;
          matches: MatchItem[];
        }
      >
    >();

    for (const m of sourceMatches) {
      const dayKey = m.kickoff ? getDateKeyInTimezone(m.kickoff, timezone) : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) continue;
      if (!dayMap.has(dayKey)) dayMap.set(dayKey, new Map());
      const lgMap = dayMap.get(dayKey)!;
      if (!lgMap.has(m.league_slug)) {
        const meta = leagueBySlug.get(m.league_slug);
        lgMap.set(m.league_slug, {
          name: m.league_name,
          slug: m.league_slug,
          logo: meta?.logo,
          country: inferLeagueCountry(m.league_name, m.league_slug, meta?.country),
          flag: meta?.flag,
          rank: getLeagueOrderRank(m.league_slug, m.league_rank),
          matches: [],
        });
      }
      lgMap.get(m.league_slug)!.matches.push(m);
    }

    return Array.from(dayMap.entries())
      .sort(([dayA], [dayB]) => (descendingDays ? dayB.localeCompare(dayA) : dayA.localeCompare(dayB)))
      .map(([dayKey, lgMap]) => {
        const dayLeagues = Array.from(lgMap.values())
          .map((g) => ({
            ...g,
            matches: [...g.matches].sort((a, b) =>
              descendingDays
                ? (Date.parse(b.kickoff || '') || 0) - (Date.parse(a.kickoff || '') || 0)
                : (Date.parse(a.kickoff || '') || 0) - (Date.parse(b.kickoff || '') || 0)
            ),
          }))
          .sort((a, b) => {
            const aTop = a.rank <= 25 ? 0 : 1;
            const bTop = b.rank <= 25 ? 0 : 1;
            if (aTop !== bTop) return aTop - bTop;
            if (a.rank !== b.rank) return a.rank - b.rank;
            return b.matches.length - a.matches.length || a.name.localeCompare(b.name);
          });
        const totalMatches = dayLeagues.reduce((sum, g) => sum + g.matches.length, 0);
        return {
          dayKey,
          label: formatDayHeading(dayKey, quickDateKeys.today, quickDateKeys.tomorrow, quickDateKeys.yesterday),
          totalMatches,
          leagues: dayLeagues,
        };
      });
  };

  // Day-by-Day Upcoming Schedule: Date (11 -> 12 -> 13 -> ...) -> Top Leagues first -> Remaining leagues step by step!
  const upcomingByDate = useMemo(() => {
    if (smartFilter !== 'upcoming') return [];
    return buildDateGroupedSchedule(filteredMatches, false);
  }, [smartFilter, filteredMatches, leagues, quickDateKeys.today, quickDateKeys.tomorrow, quickDateKeys.yesterday, timezone]);

  // Day-by-Day Finished Results: Date descending (11 -> 10 -> 9 -> 8 -> 7 ...) -> Top Leagues first!
  const finishedByDate = useMemo(() => {
    if (smartFilter !== 'finished') return [];
    return buildDateGroupedSchedule(filteredMatches, true);
  }, [smartFilter, filteredMatches, leagues, quickDateKeys.today, quickDateKeys.tomorrow, quickDateKeys.yesterday, timezone]);

  const toggleLeagueCollapsed = (key: string) => {
    setCollapsedLeagues((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Country/Region Directory (Desktop Sidebar only)
  const countryDirectory: CountryGroup[] = useMemo(() => {
    if (data?.countries && data.countries.length > 0) return data.countries;
    const map: Record<string, CountryGroup> = {};
    for (const lg of leagues) {
      const c = lg.country || 'International';
      if (!map[c]) map[c] = { country: c, flag: lg.flag || '', leagues: [], liveCount: 0, matchCount: 0 };
      map[c].leagues.push(lg);
      map[c].liveCount += lg.liveCount || 0;
      map[c].matchCount += lg.matchCount || 0;
    }
    return Object.values(map).sort((a, b) => b.liveCount - a.liveCount || b.matchCount - a.matchCount);
  }, [data?.countries, leagues]);

  if (loading && !data) {
    return <SectionLoader label="Syncing live matches, club crests & full-month schedule..." />;
  }

  const showTicker = siteSettings?.enableMatchTicker ?? true;
  const show3dHero = siteSettings?.enable3dHero ?? true;
  const showStandings = siteSettings?.enableStandingsWidget ?? true;

  const tickerMatches = (liveList.length ? liveList : combinedMatches).slice(0, 20);

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      {/* 1. Drag-Scrollable Top Live Score Ticker with Real Club Logos Next to Team Names */}
      {showTicker && tickerMatches.length > 0 && (
        <HorizontalScroller ariaLabel="Live score ticker" scrollStep={280}>
          <div className="flex w-max items-center gap-2 pb-1.5 pr-4">
            {tickerMatches.map((m) => {
              const fin = isFinishedMatch(m);
              const live = !fin && isLiveMatch(m.status_short, m.status);
              return (
                <Link
                  key={m.id}
                  to={`/matches/${m.id}`}
                  className="bento-tile flex shrink-0 items-center gap-2 px-3 py-2 text-xs transition-colors hover:border-primary/50"
                >
                  {live ? (
                    <LiveMatchClock match={m} variant="ticker" />
                  ) : fin ? (
                    <span className="font-heading text-[10px] font-extrabold text-muted-foreground">ENDED</span>
                  ) : (
                    <span className="font-heading font-semibold text-muted-foreground tabular-nums">
                      {formatKickoffTime(m.kickoff, timezone)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 font-heading font-bold">
                    <TeamCrest name={m.home_name} short={m.home_short} logo={m.home_logo} fallbackLogos={m.home_logos} color={m.home_color} size="xs" />
                    <span>{m.home_short}</span>
                  </span>
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 font-heading font-extrabold tabular-nums text-foreground">
                    {m.home_score !== null && m.away_score !== null ? `${m.home_score}-${m.away_score}` : 'vs'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-heading font-bold">
                    <TeamCrest name={m.away_name} short={m.away_short} logo={m.away_logo} fallbackLogos={m.away_logos} color={m.away_color} size="xs" />
                    <span>{m.away_short}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </HorizontalScroller>
      )}

      {/* Popular Leagues & Countries/Regions hidden on Mobile (shown in Desktop left sidebar only) */}

      {/* Inline Country / Region Detail Explorer Drawer */}
      {activeCountry && (
        <div className="bento-tile space-y-4 border-primary/40 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {countryDetail?.flag ? (
                <img
                  src={countryDetail.flag}
                  alt={activeCountry}
                  referrerPolicy="no-referrer"
                  className="h-7 w-10 rounded border border-border/70 object-cover shadow-sm"
                />
              ) : (
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#3B82F6]/15 text-[#3B82F6]">
                  <Globe className="h-5 w-5" />
                </div>
              )}
              <div>
                <h2 className="font-heading text-base font-extrabold sm:text-lg">{activeCountry} Football Hub</h2>
                <p className="text-xs text-muted-foreground">
                  {countryLoading
                    ? 'Loading leagues and fixtures...'
                    : `${countryDetail?.leagues.length || 0} competitions · ${countryDetail?.matches.length || 0} fixtures (${countryDetail?.liveCount || 0} live · ${countryDetail?.upcomingCount || 0} upcoming · ${countryDetail?.finishedCount || 0} ended)`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={`/leagues?country=${encodeURIComponent(activeCountry)}`}
                className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground"
              >
                Full Country Page →
              </Link>
              <button
                type="button"
                onClick={() => {
                  setActiveCountry(null);
                  setCountryDetail(null);
                }}
                aria-label="Close country explorer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {countryLoading ? (
            <SectionLoader label={`Loading ${activeCountry} competitions...`} />
          ) : countryDetail ? (
            <div className="space-y-4">
              {countryDetail.leagues.length > 0 && (
                <HorizontalScroller ariaLabel={`${activeCountry} leagues`}>
                  <div className="flex w-max items-center gap-2 pb-1.5 pr-3">
                    {countryDetail.leagues.map((lg) => (
                      <Link
                        key={lg.slug}
                        to={`/leagues/${lg.slug}`}
                        className="inline-flex items-center gap-2 rounded-xl border border-border/70 bg-surface-2 px-3 py-2 text-xs font-bold hover:border-primary/60"
                      >
                        {lg.logo ? (
                          <img
                            src={lg.logo}
                            alt={lg.name}
                            referrerPolicy="no-referrer"
                            className="h-5 w-5 object-contain"
                          />
                        ) : (
                          <Trophy className="h-4 w-4 text-primary" />
                        )}
                        <span>{lg.name}</span>
                        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                          ({lg.matchCount || 0})
                        </span>
                      </Link>
                    ))}
                  </div>
                </HorizontalScroller>
              )}

              {countryDetail.matches.length > 0 ? (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {countryDetail.matches.slice(0, 8).map((m) => (
                    <MatchCard key={`country-${m.id}`} match={mergeLive(m)} />
                  ))}
                </div>
              ) : (
                <p className="rounded-xl bg-surface-2 p-4 text-xs text-muted-foreground">
                  Click any competition above to inspect its full season standings, clubs, and player squads for {activeCountry}.
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* 2. 3-Column Responsive Workspace (Desktop 30% Left | 50% Center | 20% Right; Mobile 1-Col Unchanged) */}
      <div className="grid grid-cols-1 gap-4 lg:gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,5fr)_minmax(0,2fr)]">
        {/* LEFT SIDEBAR (30% on Desktop/Tablet) */}
        <aside className="hidden min-w-0 space-y-4 lg:block">
          {/* Popular Leagues (Real Logos + Live Counts) */}
          <div className="bento-tile p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Star className="h-3.5 w-3.5 text-primary" />
                <h2 className="font-heading text-xs font-extrabold uppercase tracking-wider">Popular Leagues</h2>
              </div>
              <Link to="/leagues" className="text-[11px] font-semibold text-primary hover:underline">
                All
              </Link>
            </div>
            <div className="space-y-1">
              {leagues.slice(0, 12).map((lg) => {
                const liveInLg = lg.liveCount || 0;
                return (
                  <Link
                    key={lg.slug}
                    to={`/leagues/${lg.slug}`}
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs transition hover:bg-surface-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {lg.logo ? (
                        <img
                          src={lg.logo}
                          alt={lg.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-4 w-4 shrink-0 object-contain"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: lg.color || '#22C55E' }}
                        />
                      )}
                      <span className="truncate font-semibold">{lg.name}</span>
                    </div>
                    {liveInLg > 0 ? (
                      <span className="rounded bg-[#EF4444]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#EF4444] tabular-nums">
                        {liveInLg}
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                        {lg.matchCount || 0}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Interactive Countries & Regions Directory */}
          <div className="bento-tile p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-[#3B82F6]" />
                <h2 className="font-heading text-xs font-extrabold uppercase tracking-wider">Countries &amp; Regions</h2>
              </div>
              <Link to="/leagues" className="text-[11px] font-semibold text-[#3B82F6] hover:underline">
                All
              </Link>
            </div>
            <div className="space-y-1">
              {countryDirectory.slice(0, 18).map((grp) => {
                const open = Boolean(expandedCountries[grp.country]);
                return (
                  <div key={grp.country}>
                    <div className="flex items-center justify-between rounded-lg hover:bg-surface-2">
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedCountries((prev) => ({ ...prev, [grp.country]: !prev[grp.country] }));
                          void openCountryExplorer(grp.country);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-xs font-semibold"
                      >
                        {open ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                        {grp.flag ? (
                          <img
                            src={grp.flag}
                            alt={grp.country}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-3 w-4 shrink-0 rounded-[2px] object-cover"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          <Globe className="h-3 w-3 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate">{grp.country}</span>
                      </button>
                      <span className="pr-2 font-mono text-[10px] tabular-nums">
                        {grp.liveCount > 0 ? (
                          <span className="rounded bg-[#EF4444]/15 px-1.5 py-0.5 font-bold text-[#EF4444]">
                            {grp.liveCount}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">{grp.matchCount}</span>
                        )}
                      </span>
                    </div>
                    {open && (
                      <div className="ml-4 mt-0.5 space-y-0.5 border-l border-border/60 pl-2">
                        {grp.leagues.map((lg) => (
                          <Link
                            key={lg.slug}
                            to={`/leagues/${lg.slug}`}
                            className="flex items-center justify-between gap-1.5 rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <LeagueLogo name={lg.name} logo={lg.logo} size="xs" />
                              <span className="truncate">{lg.name}</span>
                            </span>
                            <span className="shrink-0 font-mono text-[10px] tabular-nums">{lg.matchCount || 0}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        {/* CENTER MAIN FEED: Auto-Cycling Hero Slider + Weekly (Fri–Sat) & Full Month Schedule + Smart Filters */}
        <section className="min-w-0 space-y-4 sm:space-y-5">
          {/* Auto-Cycling Featured Match Hero Slider (Preserves exact visual design, Live-first + Admin controls) */}
          <HeroMatchSlider
            slides={heroSlides}
            leagues={leagues}
            heroModeUsed={data?.heroModeUsed}
            intervalSec={data?.heroConfig?.heroIntervalSec || 5}
            show3dHero={show3dHero}
            activeSourcesCount={data?.activeSourcesCount}
            timezone={timezone}
            isMatchAlertActive={isMatchAlertActive}
            onToggleAlert={(id) => void toggleMatchAlert(id)}
            onTogglePin={togglePinMatch}
            onPlayChannel={playChannel}
          />

          {/* Personalized For You Feed (Signed-in Users) */}
          {forYouMatches.length > 0 && (
            <section className="bento-tile space-y-3 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-heading text-sm font-extrabold">For You · Personalized Match Feed</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Prioritized from your followed clubs, players, leagues &amp; competitions
                  </p>
                </div>
                <Link to="/account" className="text-xs font-semibold text-primary hover:underline">
                  Personal Dashboard →
                </Link>
              </div>
              <div className="space-y-2">
                {forYouMatches.map((m) => (
                  <MatchCard key={`foryou-${m.id}`} match={mergeLive(m)} />
                ))}
              </div>
            </section>
          )}

          {/* Clean Streamlined Matchday Scheduler & Smart Filters */}
          <div className="bento-tile space-y-2.5 p-3 sm:space-y-3 sm:p-4">
            {/* League Quick Filters (Clean — top-right Live badge removed) */}
            <div className="border-b border-border/60 pb-2.5">
              <HorizontalScroller ariaLabel="Quick league filters" scrollStep={200} className="min-w-0 w-full">
                <div className="flex w-max items-center gap-1.5 pb-0.5 pr-2">
                  {QUICK_LEAGUE_FILTERS.map((lg) => {
                    const active = selectedLeagueSlug === lg.slug;
                    return (
                      <button
                        key={lg.slug || 'all'}
                        type="button"
                        onClick={() => setSelectedLeagueSlug(lg.slug)}
                        className={`inline-flex min-h-[34px] shrink-0 items-center whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold transition ${
                          active
                            ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25'
                            : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {lg.label}
                      </button>
                    );
                  })}
                </div>
              </HorizontalScroller>
            </div>

            {/* Auto-Centered Interactive Matchday Date Strip (Highlighted Today/Selected Date Centered in Middle!) */}
            <div
              ref={dateStripRef}
              aria-label="Matchday dates"
              className="scroll-touch no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5"
            >
              {scheduleDays.map((d) => {
                const isSelected = activeDayKey === d.key;
                const dayCnt = matchCountByDay[d.key] || 0;
                return (
                  <button
                    key={d.key}
                    ref={(el) => {
                      dateItemRefs.current[d.key] = el;
                    }}
                    type="button"
                    onClick={() => {
                      setSelectedDateKey(d.isToday ? '' : d.key);
                      setSmartFilter('all');
                    }}
                    className={`min-h-[50px] min-w-[72px] shrink-0 rounded-xl px-2.5 py-1.5 text-center text-[11px] font-bold transition ${
                      isSelected
                        ? 'bg-primary text-primary-foreground shadow-md shadow-primary/30 ring-2 ring-primary/40'
                        : 'border border-border/50 bg-surface-2 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                    }`}
                  >
                    <div className="tracking-wide">{d.dayName}</div>
                    <div className="text-[10px] tabular-nums opacity-85">{d.dateNum}</div>
                    <div
                      className={`font-mono text-[9px] tabular-nums ${
                        isSelected ? 'text-primary-foreground/95' : dayCnt > 0 ? 'text-emerald-700 dark:text-primary' : 'opacity-45'
                      }`}
                    >
                      {dayCnt > 0 ? `${dayCnt} games` : '—'}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Smart Filter Bar */}
            <div className="border-t border-border/60 pt-2.5">
              <HorizontalScroller ariaLabel="Match filters" scrollStep={220}>
                <div className="flex w-max items-center gap-1.5 pb-1 pr-4">
                  {(
                    [
                      { id: 'all', label: `All (${filterCounts.all})` },
                      { id: 'live', label: `Live (${filterCounts.live})`, live: true },
                      { id: 'upcoming', label: `Upcoming (${filterCounts.upcoming})` },
                      { id: 'finished', label: `Finished (${filterCounts.finished})` },
                      { id: 'favorites', label: `Favorites (${filterCounts.fav})` },
                      { id: 'on_tv', label: `On TV (${filterCounts.onTv})` },
                    ] as Array<{ id: SmartFilter; label: string; live?: boolean }>
                  ).map((pill) => {
                    const active = smartFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => {
                          setSmartFilter(pill.id);
                          if (pill.id === 'upcoming' || pill.id === 'finished') {
                            setSelectedDateKey('');
                          }
                        }}
                        className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-bold transition ${
                          active
                            ? pill.live
                              ? 'bg-[#EF4444] text-white shadow-sm'
                              : 'bg-primary text-primary-foreground shadow-sm shadow-primary/25'
                            : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {pill.live && (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-white' : 'bg-[#EF4444]'} live-dot`}
                          />
                        )}
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              </HorizontalScroller>
            </div>
          </div>

          {/* League-Grouped Real-Time Match Rows */}
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div>
                <h2 className="font-heading text-base font-extrabold sm:text-lg">
                  {smartFilter === 'live'
                    ? 'Live Matches Now'
                    : smartFilter === 'upcoming'
                    ? 'Upcoming Schedule'
                    : smartFilter === 'finished'
                    ? 'Finished Results'
                    : selectedDateKey
                    ? `Fixtures · ${selectedDateKey}`
                    : "Today's Matches"}
                  <span className="ml-2 font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                    ({filteredMatches.length})
                  </span>
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                  <Clock className="h-3 w-3 text-primary" />
                  {timezone}
                </span>
              </div>
            </div>

            {dateLoading ? (
              <SectionLoader label={`Loading fixtures for ${selectedDateKey}...`} />
            ) : (smartFilter === 'upcoming'
                ? upcomingByDate.length === 0
                : smartFilter === 'finished'
                ? finishedByDate.length === 0
                : groupedFixtures.length === 0) ? (
              <div className="bento-tile space-y-3 p-6 text-center sm:p-8">
                {smartFilter === 'on_tv' || smartFilter === 'free_stream' ? (
                  <>
                    <Tv className="mx-auto h-7 w-7 text-muted-foreground" />
                    <p className="font-heading text-sm font-bold">
                      No matches currently have an Admin-assigned TV broadcast channel.
                    </p>
                    <p className="mx-auto max-w-md text-xs text-muted-foreground">
                      Broadcast channels appear here as soon as the site Admin assigns channels for specific fixtures in the Admin Dashboard.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {account.isAdmin && (
                        <Link
                          to="/admin"
                          className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
                        >
                          Assign Channels in Admin →
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => setSmartFilter('all')}
                        className="rounded-lg border border-border bg-surface-2 px-4 py-2 text-xs font-bold text-foreground"
                      >
                        Show All Matches
                      </button>
                    </div>
                  </>
                ) : smartFilter === 'favorites' ? (
                  <>
                    <Star className="mx-auto h-7 w-7 text-primary" />
                    <p className="font-heading text-sm font-bold">No favorite fixtures matched yet.</p>
                    <p className="mx-auto max-w-md text-xs text-muted-foreground">
                      Tap the star on any match or follow a popular league below to build your personalized Favorites feed:
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      {leagues.slice(0, 6).map((lg) => (
                        <button
                          key={lg.slug}
                          type="button"
                          onClick={() => toggleFavorite('leagues', lg.slug, lg.name)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold hover:border-primary"
                        >
                          <Star className="h-3.5 w-3.5 text-primary" />
                          {lg.name}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="font-heading text-sm font-bold">No fixtures match this filter right now.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSmartFilter('all');
                        setSelectedDateKey('');
                        setSelectedLeagueSlug('');
                      }}
                      className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
                    >
                      Show All Matchdays
                    </button>
                  </>
                )}
              </div>
            ) : smartFilter === 'upcoming' || smartFilter === 'finished' ? (
              <div className="space-y-5">
                {(smartFilter === 'upcoming' ? upcomingByDate : finishedByDate).map((dayBlock) => (
                  <div key={dayBlock.dayKey} className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 border-b border-border/70 px-1 pb-2">
                      <span className="font-heading text-sm font-extrabold text-foreground sm:text-[15px]">
                        {dayBlock.label}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-muted-foreground tabular-nums">
                        {dayBlock.totalMatches} {dayBlock.totalMatches === 1 ? 'match' : 'matches'} · {dayBlock.leagues.length}{' '}
                        {dayBlock.leagues.length === 1 ? 'league' : 'leagues'}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {dayBlock.leagues.map((grp) => {
                        const collapseKey = `${smartFilter}:${dayBlock.dayKey}:${grp.slug}`;
                        const isCollapsed = Boolean(collapsedLeagues[collapseKey]);
                        return (
                          <div key={collapseKey} className="space-y-2">
                            <div className="bento-tile flex items-center justify-between gap-2 px-3 py-2 transition hover:border-primary/45">
                              <Link
                                to={`/leagues/${grp.slug}`}
                                className="group/lg flex min-w-0 flex-1 items-center gap-2.5"
                              >
                                <LeagueLogo name={grp.name} logo={grp.logo} size="md" className="h-8 w-8" />
                                <div className="min-w-0">
                                  <span className="block truncate font-heading text-xs font-extrabold uppercase tracking-wider text-foreground group-hover/lg:text-primary sm:text-[13px]">
                                    {grp.name}
                                  </span>
                                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                    <CountryFlag country={grp.country} flag={grp.flag} className="h-2.5 w-3.5" />
                                    <span className="truncate">{grp.country}</span>
                                  </div>
                                </div>
                              </Link>

                              <button
                                type="button"
                                onClick={() => toggleLeagueCollapsed(collapseKey)}
                                aria-expanded={!isCollapsed}
                                aria-label={isCollapsed ? `Show ${grp.name} matches` : `Hide ${grp.name} matches`}
                                className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-border/70 bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                              >
                                <span className="font-mono tabular-nums text-foreground">{grp.matches.length}</span>
                                <span className="hidden sm:inline">{isCollapsed ? 'Show' : 'Hide'}</span>
                                {isCollapsed ? (
                                  <ChevronDown className="h-3.5 w-3.5 text-primary" />
                                ) : (
                                  <ChevronUp className="h-3.5 w-3.5 text-primary" />
                                )}
                              </button>
                            </div>

                            {!isCollapsed && (
                              <div className="space-y-1.5">
                                {grp.matches.map((m) => (
                                  <MatchCard key={m.id} match={m} />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              groupedFixtures.map((grp) => {
                const isCollapsed = Boolean(collapsedLeagues[grp.slug]);
                return (
                  <div key={grp.slug} className="space-y-2">
                    <div className="bento-tile flex items-center justify-between gap-2 px-3 py-2 transition hover:border-primary/45">
                      <Link
                        to={`/leagues/${grp.slug}`}
                        className="group/lg flex min-w-0 flex-1 items-center gap-2.5"
                      >
                        <LeagueLogo name={grp.name} logo={grp.logo} size="md" className="h-8 w-8" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-heading text-xs font-extrabold uppercase tracking-wider text-foreground group-hover/lg:text-primary sm:text-[13px]">
                              {grp.name}
                            </span>
                            {grp.liveCount > 0 && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-live/15 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold text-live">
                                <span className="h-1.5 w-1.5 rounded-full bg-live live-dot" />
                                {grp.liveCount} LIVE
                              </span>
                            )}
                          </div>
                          {grp.country && (
                            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                              <CountryFlag country={grp.country} flag={grp.flag} className="h-2.5 w-3.5" />
                              <span className="truncate">{grp.country}</span>
                            </div>
                          )}
                        </div>
                      </Link>

                      {/* User-friendly League Hide / Unhide Toggle Button on Top-Right */}
                      <button
                        type="button"
                        onClick={() => toggleLeagueCollapsed(grp.slug)}
                        aria-expanded={!isCollapsed}
                        aria-label={isCollapsed ? `Show ${grp.name} matches` : `Hide ${grp.name} matches`}
                        className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-xl border border-border/70 bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                      >
                        <span className="font-mono tabular-nums text-foreground">{grp.matches.length}</span>
                        <span className="hidden sm:inline">{isCollapsed ? 'Show' : 'Hide'}</span>
                        {isCollapsed ? (
                          <ChevronDown className="h-3.5 w-3.5 text-primary" />
                        ) : (
                          <ChevronUp className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    {!isCollapsed && (
                      <div className="space-y-1.5">
                        {grp.matches.map((m) => (
                          <MatchCard key={m.id} match={m} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT SIDEBAR (325px): Mini-Standings & GoalLive Apps (News Removed!) */}
        <aside className="min-w-0 space-y-5">
          {showStandings && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-primary" />
                  <h2 className="font-heading text-sm font-extrabold">Premier League Live Table</h2>
                </div>
                <Link to="/standings?league=premier-league" className="text-xs font-semibold text-primary hover:underline">
                  Full Table →
                </Link>
              </div>
              <StandingsTable rows={data?.table || []} leagueSlug="premier-league" compact />
            </div>
          )}

          {/* Desktop Ad Slot 1: Compact Sponsor Banner (Hidden on Mobile <1024px) */}
          <DesktopAdSlot slot="home_banner" />

          {/* GoalLive Apps · TV, Android & iOS */}
          <div className="bento-tile space-y-2.5 p-4">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-primary" />
              <h3 className="font-heading text-sm font-extrabold">GoalLive Apps · Android &amp; iOS</h3>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Native experience with real-time live scores, smooth loading animations, and full match schedules on PC, Tablet, iPhone, iPad &amp; Android APK.
            </p>
            <Link
              to="/app-download"
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-extrabold text-primary-foreground"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Open APK &amp; Store Hub
            </Link>
          </div>

          {/* Desktop Ad Slot 2: Tall Vertical Showcase (Hidden on Mobile <1024px) */}
          <DesktopAdSlot slot="home_long" />
        </aside>
      </div>
    </div>
  );
};
