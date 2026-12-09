import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock,
  Globe,
  LayoutGrid,
  Pin,
  ShieldCheck,
  Smartphone,
  Star,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import { SectionLoader } from '../components/GlobalLoader';
import { HeroMatchSlider } from '../components/HeroMatchSlider';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { LiveMatchClock } from '../components/MatchLiveVisuals';
import { StandingsTable } from '../components/StandingsTable';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import {
  BROADCASTER_COUNTRIES,
  useBroadcasterCountry,
  type BroadcasterCountryCode,
} from '../lib/broadcasters';
import type { LeagueItem, MatchItem, StandingRow } from '../types';
import { formatKickoffTime, isLiveMatch } from '../utils';

const QUICK_LEAGUE_FILTERS = [
  { slug: '', label: 'All Leagues' },
  { slug: 'premier-league', label: 'EPL' },
  { slug: 'la-liga', label: 'La Liga' },
  { slug: 'champions-league', label: 'UCL' },
  { slug: 'serie-a', label: 'Serie A' },
  { slug: 'bundesliga', label: 'Bundesliga' },
  { slug: 'ligue-1', label: 'Ligue 1' },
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
type ScheduleRangeMode = 'matchdays' | 'week_fri_sat' | 'full_month';

function isoDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function isFinishedMatch(m: MatchItem): boolean {
  const st = (m.status_short || '').toUpperCase();
  return ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes(st) || m.status === 'finished';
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
    pinnedMatchIds,
    togglePinMatch,
  } = useApp();
  const { playChannel } = useTvPlayer();
  const [broadcasterCountry, setBroadcasterCountry] = useBroadcasterCountry();

  const [data, setData] = useState<HomeData | null>(null);
  const [forYouMatches, setForYouMatches] = useState<Array<MatchItem & { matchReasons?: string[] }>>([]);
  const [loading, setLoading] = useState(true);
  const [smartFilter, setSmartFilter] = useState<SmartFilter>('all');
  const [selectedLeagueSlug, setSelectedLeagueSlug] = useState<string>('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleRangeMode>('matchdays');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(''); // '' = All Matchdays / Current Range
  const [dateFetchedMatches, setDateFetchedMatches] = useState<MatchItem[] | null>(null);
  const [dateLoading, setDateLoading] = useState(false);

  const quickDateKeys = useMemo(() => {
    const base = new Date();
    base.setUTCHours(12, 0, 0, 0);
    return {
      yesterday: isoDayKey(new Date(base.getTime() - 86_400_000)),
      today: isoDayKey(base),
      tomorrow: isoDayKey(new Date(base.getTime() + 86_400_000)),
    };
  }, []);

  const [expandedCountries, setExpandedCountries] = useState<Record<string, boolean>>({
    England: true,
    Spain: true,
    Europe: true,
  });

  // Interactive Country/Region detail explorer (Mobile, Tablet & Desktop)
  const [activeCountry, setActiveCountry] = useState<string | null>(null);
  const [countryDetail, setCountryDetail] = useState<CountryDetailResponse | null>(null);
  const [countryLoading, setCountryLoading] = useState(false);

  const loadHome = async () => {
    try {
      const res = await fetch('/api/home');
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHome();
    const timer = window.setInterval(() => void loadHome(), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  // Real-time fetch whenever user selects a specific date (guarantees zero blank upcoming days across the full month!)
  useEffect(() => {
    if (!selectedDateKey) {
      setDateFetchedMatches(null);
      return;
    }
    let active = true;
    const loadDate = async () => {
      setDateLoading(true);
      try {
        const res = await fetch(`/api/matches?date=${encodeURIComponent(selectedDateKey)}&limit=250`);
        if (res.ok && active) {
          const d = await res.json();
          setDateFetchedMatches(Array.isArray(d.matches) ? d.matches : []);
        }
      } catch {
        // Non-fatal
      } finally {
        if (active) setDateLoading(false);
      }
    };
    void loadDate();
    const t = window.setInterval(() => void loadDate(), 30_000);
    return () => {
      active = false;
      window.clearInterval(t);
    };
  }, [selectedDateKey]);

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

  // Build Date Carousel according to active Schedule Range Mode:
  // 1) 'matchdays'    => -5 past days through Today through +10 days
  // 2) 'week_fri_sat' => Upcoming Week (Friday -> next Saturday = 9 days)
  // 3) 'full_month'   => Today through +30 upcoming days (full month schedule!)
  const scheduleDays = useMemo(() => {
    const base = new Date();
    base.setUTCHours(12, 0, 0, 0);
    const todayKey = isoDayKey(base);
    const yestKey = isoDayKey(new Date(base.getTime() - 86_400_000));
    const tomKey = isoDayKey(new Date(base.getTime() + 86_400_000));

    const makeDay = (d: Date) => {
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
            : d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
        dateNum: d.toLocaleDateString('en-US', { day: '2-digit', month: 'short' }),
      };
    };

    if (scheduleMode === 'week_fri_sat') {
      // Find upcoming (or current) Friday (day 5) through next Saturday (9 days Fri..Sat)
      const dow = base.getUTCDay(); // 0=Sun..5=Fri..6=Sat
      const diffToFri = dow === 5 ? 0 : dow === 6 ? -1 : (5 - dow + 7) % 7;
      const friStart = new Date(base.getTime() + diffToFri * 86_400_000);
      return Array.from({ length: 9 }, (_, i) => makeDay(new Date(friStart.getTime() + i * 86_400_000)));
    }

    if (scheduleMode === 'full_month') {
      return Array.from({ length: 31 }, (_, i) => makeDay(new Date(base.getTime() + i * 86_400_000)));
    }

    // Default 'matchdays': Past 5 days + Today + Next 10 days
    return Array.from({ length: 16 }, (_, i) => makeDay(new Date(base.getTime() + (i - 5) * 86_400_000)));
  }, [scheduleMode]);

  // Combined deduplicated feed (includes on-demand selected date fetch so no date is ever missing!)
  const combinedMatches = useMemo(() => {
    const byId = new Map<string, MatchItem>();
    for (const m of [...liveList, ...todayList, ...upcomingList, ...finishedList, ...(dateFetchedMatches || []).map(mergeLive)]) {
      byId.set(m.id, m);
    }
    return Array.from(byId.values());
  }, [liveList, todayList, upcomingList, finishedList, dateFetchedMatches, liveMatchesById]);

  // Per-day fixture counts across full month (server-wide calendarCounts merged with client combined)
  const matchCountByDay = useMemo(() => {
    const counts: Record<string, number> = { ...(data?.calendarCounts || {}) };
    for (const m of combinedMatches) {
      const k = (m.kickoff || '').slice(0, 10);
      if (k && !counts[k]) counts[k] = 1;
    }
    return counts;
  }, [data?.calendarCounts, combinedMatches]);

  // Filter counts across dataset
  const filterCounts = useMemo(() => {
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
    const upcoming = combinedMatches.filter((m) => !isFinishedMatch(m) && !isLiveMatch(m.status_short, m.status)).length;
    const finished = combinedMatches.filter((m) => isFinishedMatch(m)).length;
    return { all: combinedMatches.length, live, onTv, freeStream, fav, upcoming, finished };
  }, [combinedMatches, favorites]);

  const filteredMatches = useMemo(() => {
    let list = selectedDateKey && dateFetchedMatches ? dateFetchedMatches.map(mergeLive) : combinedMatches;

    if (selectedDateKey) {
      list = list.filter((m) => (m.kickoff || '').slice(0, 10) === selectedDateKey);
    } else if (scheduleMode === 'week_fri_sat' && scheduleDays.length > 0) {
      const startK = scheduleDays[0].key;
      const endK = scheduleDays[scheduleDays.length - 1].key;
      if (['all', 'upcoming'].includes(smartFilter)) {
        list = list.filter((m) => {
          const dk = (m.kickoff || '').slice(0, 10);
          return dk >= startK && dk <= endK;
        });
      }
    }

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
      list = list
        .filter((m) => !isFinishedMatch(m) && !isLiveMatch(m.status_short, m.status))
        .sort((a, b) => Date.parse(a.kickoff || '') - Date.parse(b.kickoff || ''));
    } else if (smartFilter === 'finished') {
      list = list
        .filter((m) => isFinishedMatch(m))
        .sort((a, b) => Date.parse(b.kickoff || '') - Date.parse(a.kickoff || ''));
    }

    if (selectedLeagueSlug) {
      list = list.filter((m) => m.league_slug === selectedLeagueSlug);
    }

    return list;
  }, [
    combinedMatches,
    dateFetchedMatches,
    selectedDateKey,
    scheduleMode,
    scheduleDays,
    smartFilter,
    selectedLeagueSlug,
    favorites,
    liveMatchesById,
  ]);

  const groupedFixtures = useMemo(() => {
    const groupedOrder: string[] = [];
    const groupedMap: Record<
      string,
      { name: string; slug: string; logo?: string; rank: number; matches: MatchItem[] }
    > = {};
    const leagueLogoBySlug = new Map(leagues.map((l) => [l.slug, l.logo]));

    for (const m of filteredMatches.slice(0, 150)) {
      if (!groupedMap[m.league_slug]) {
        groupedOrder.push(m.league_slug);
        groupedMap[m.league_slug] = {
          name: m.league_name,
          slug: m.league_slug,
          logo: leagueLogoBySlug.get(m.league_slug),
          rank: m.league_rank ?? 99,
          matches: [],
        };
      }
      groupedMap[m.league_slug].matches.push(m);
    }
    return groupedOrder.map((slug) => groupedMap[slug]).sort((a, b) => a.rank - b.rank);
  }, [filteredMatches, leagues]);

  // Country/Region Directory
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

  const pinnedPreviewMatches = useMemo(
    () =>
      pinnedMatchIds
        .map((id) => combinedMatches.find((m) => m.id === id) || liveMatchesById[id])
        .filter(Boolean) as MatchItem[],
    [pinnedMatchIds, combinedMatches, liveMatchesById]
  );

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
                    <TeamCrest name={m.home_name} short={m.home_short} logo={m.home_logo} color={m.home_color} size="xs" />
                    <span>{m.home_short}</span>
                  </span>
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 font-heading font-extrabold tabular-nums text-foreground">
                    {m.home_score !== null && m.away_score !== null ? `${m.home_score}-${m.away_score}` : 'vs'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-heading font-bold">
                    <TeamCrest name={m.away_name} short={m.away_short} logo={m.away_logo} color={m.away_color} size="xs" />
                    <span>{m.away_short}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </HorizontalScroller>
      )}

      {/* Mobile & Tablet Quick-Access Strips for Popular Leagues & Countries/Regions */}
      <div className="space-y-2.5 xl:hidden">
        <div className="bento-tile p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Star className="h-3.5 w-3.5 text-primary" />
              <h2 className="font-heading text-xs font-extrabold uppercase tracking-wider">Popular Leagues</h2>
            </div>
            <Link to="/leagues" className="text-[11px] font-semibold text-primary hover:underline">
              All Leagues →
            </Link>
          </div>
          <HorizontalScroller ariaLabel="Popular leagues" scrollStep={240}>
            <div className="flex w-max items-center gap-2 pb-1.5 pr-4">
              {leagues.slice(0, 16).map((lg) => (
                <Link
                  key={lg.slug}
                  to={`/leagues/${lg.slug}`}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-xl border border-border/70 bg-surface-2 px-3 py-1.5 text-xs font-semibold transition hover:border-primary/60"
                >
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
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: lg.color || '#22C55E' }}
                    />
                  )}
                  <span className="whitespace-nowrap">{lg.name}</span>
                  {(lg.liveCount || 0) > 0 ? (
                    <span className="rounded bg-[#EF4444]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#EF4444] tabular-nums">
                      {lg.liveCount} LIVE
                    </span>
                  ) : (lg.matchCount || 0) > 0 ? (
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">{lg.matchCount}</span>
                  ) : null}
                </Link>
              ))}
            </div>
          </HorizontalScroller>
        </div>

        <div className="bento-tile p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-[#3B82F6]" />
              <h2 className="font-heading text-xs font-extrabold uppercase tracking-wider">Countries &amp; Regions</h2>
            </div>
            <Link to="/leagues" className="text-[11px] font-semibold text-[#3B82F6] hover:underline">
              Explore All →
            </Link>
          </div>
          <HorizontalScroller ariaLabel="Countries and regions" scrollStep={240}>
            <div className="flex w-max items-center gap-2 pb-1.5 pr-4">
              {countryDirectory.slice(0, 20).map((grp) => {
                const selected = activeCountry === grp.country;
                return (
                  <button
                    key={grp.country}
                    type="button"
                    onClick={() => void openCountryExplorer(grp.country)}
                    className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border/70 bg-surface-2 text-foreground hover:border-primary/50'
                    }`}
                  >
                    {grp.flag ? (
                      <img
                        src={grp.flag}
                        alt={grp.country}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : (
                      <Globe className="h-3.5 w-3.5 shrink-0 text-[#3B82F6]" />
                    )}
                    <span className="whitespace-nowrap">{grp.country}</span>
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">{grp.matchCount}</span>
                  </button>
                );
              })}
            </div>
          </HorizontalScroller>
        </div>
      </div>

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

      {/* 2. 3-Column Responsive Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[255px_minmax(0,1fr)_325px]">
        {/* LEFT SIDEBAR (255px on XL) */}
        <aside className="hidden space-y-4 xl:block">
          {/* Multi-Match Pinboard */}
          <div className="bento-tile p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <LayoutGrid className="h-3.5 w-3.5 text-[#3B82F6]" />
                <h2 className="font-heading text-xs font-extrabold uppercase tracking-wider">Multi-Match Pinboard</h2>
              </div>
              <Link to="/multi-match" className="text-[11px] font-bold text-[#3B82F6] hover:underline">
                Open ({pinnedMatchIds.length}/4)
              </Link>
            </div>
            {pinnedPreviewMatches.length > 0 ? (
              <div className="space-y-1.5">
                {pinnedPreviewMatches.map((pm) => (
                  <Link
                    key={pm.id}
                    to={`/matches/${pm.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-2.5 py-2 text-xs hover:border hover:border-primary/40"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate font-semibold">
                      <TeamCrest name={pm.home_name} short={pm.home_short} logo={pm.home_logo} size="xs" />
                      <span className="truncate">{pm.home_short} - {pm.away_short}</span>
                      <TeamCrest name={pm.away_name} short={pm.away_short} logo={pm.away_logo} size="xs" />
                    </span>
                    <span className="shrink-0 font-mono font-extrabold text-primary tabular-nums">
                      {pm.home_score !== null ? `${pm.home_score}-${pm.away_score}` : pm.status_short}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Click the <Pin className="inline h-3 w-3 text-[#3B82F6]" /> icon on up to 4 matches to watch them side-by-side.
              </p>
            )}
          </div>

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
                              {lg.logo && (
                                <img
                                  src={lg.logo}
                                  alt={lg.name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="h-3.5 w-3.5 shrink-0 object-contain"
                                />
                              )}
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

          {/* Weekly (Fri–Sat) & Full-Month (30-Day) Interactive Matchday Scheduler + Smart Filters */}
          <div className="bento-tile space-y-3 p-3 sm:p-4">
            {/* League Quick Filters + Country Broadcaster Selector + Live TV Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
              <HorizontalScroller ariaLabel="Quick league filters" scrollStep={200} className="min-w-0 flex-1">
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
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {lg.label}
                      </button>
                    );
                  })}
                </div>
              </HorizontalScroller>

              <div className="flex flex-wrap items-center gap-1.5">
                {liveList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSmartFilter('live')}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-2.5 text-[11px] font-extrabold text-[#EF4444]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444] live-dot" />
                    {liveList.length} Live
                  </button>
                )}

                <label className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 text-[11px] font-bold text-foreground">
                  <Globe className="h-3.5 w-3.5 text-primary" />
                  <span className="hidden sm:inline text-muted-foreground">TV:</span>
                  <select
                    aria-label="Select country for TV broadcasters"
                    value={broadcasterCountry}
                    onChange={(e) => setBroadcasterCountry(e.target.value as BroadcasterCountryCode)}
                    className="bg-transparent text-[11px] font-bold text-foreground focus:outline-none"
                  >
                    {BROADCASTER_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code} className="bg-surface text-foreground">
                        {c.shortLabel} · {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <Link
                  to="/tv/category/sports"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-2.5 text-[11px] font-extrabold text-primary transition hover:bg-primary hover:text-primary-foreground"
                >
                  <Tv className="h-3.5 w-3.5" />
                  Live TV
                </Link>
              </div>
            </div>

            {/* Schedule View Switcher + Quick Yesterday / Today / Tomorrow */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <HorizontalScroller ariaLabel="Schedule range modes" scrollStep={200}>
                <div className="flex w-max items-center gap-1.5 pb-0.5">
                  {(
                    [
                      { key: quickDateKeys.yesterday, label: 'Yesterday' },
                      { key: quickDateKeys.today, label: 'Today' },
                      { key: quickDateKeys.tomorrow, label: 'Tomorrow' },
                    ] as const
                  ).map((qd) => (
                    <button
                      key={qd.label}
                      type="button"
                      onClick={() => setSelectedDateKey(qd.key)}
                      className={`inline-flex min-h-[34px] shrink-0 items-center whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold transition ${
                        selectedDateKey === qd.key
                          ? 'bg-primary text-primary-foreground'
                          : 'border border-border/70 bg-surface-2 text-foreground hover:border-primary/50'
                      }`}
                    >
                      {qd.label}
                    </button>
                  ))}
                  <span className="mx-0.5 h-4 w-px bg-border/70" aria-hidden="true" />
                  {(
                    [
                      { id: 'matchdays', label: 'Recent & Upcoming' },
                      { id: 'week_fri_sat', label: 'Upcoming Week (Fri–Sat)' },
                      { id: 'full_month', label: 'Full Month (30 Days)' },
                    ] as Array<{ id: ScheduleRangeMode; label: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setScheduleMode(mode.id);
                        setSelectedDateKey('');
                      }}
                      className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[11px] font-bold transition ${
                        scheduleMode === mode.id && !selectedDateKey
                          ? 'bg-primary/15 text-primary ring-1 ring-primary/40'
                          : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <CalendarDays className="h-3.5 w-3.5" />
                      {mode.label}
                    </button>
                  ))}
                </div>
              </HorizontalScroller>

              <label className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:border-primary/50 hover:text-foreground">
                <Calendar className="h-3.5 w-3.5 text-primary" />
                <input
                  type="date"
                  value={selectedDateKey}
                  onChange={(e) => setSelectedDateKey(e.target.value)}
                  aria-label="Pick exact fixture date"
                  className="w-[115px] bg-transparent text-[11px] text-foreground focus:outline-none"
                />
              </label>
            </div>

            {/* Interactive Horizontal Date Strip (Works with Mouse Drag + Touch Swipe + Arrows) */}
            <HorizontalScroller ariaLabel="Matchday dates" scrollStep={260}>
              <div className="flex w-max items-center gap-1.5 pb-1.5 pr-4">
                <button
                  type="button"
                  onClick={() => setSelectedDateKey('')}
                  className={`min-h-[48px] shrink-0 rounded-lg px-3 py-1.5 text-center text-[11px] font-bold transition ${
                    !selectedDateKey
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <div>{scheduleMode === 'week_fri_sat' ? 'FULL WEEK' : scheduleMode === 'full_month' ? 'FULL MONTH' : 'ALL DAYS'}</div>
                  <div className="font-mono text-[10px] tabular-nums opacity-85">{combinedMatches.length}</div>
                </button>
                {scheduleDays.map((d) => {
                  const active = selectedDateKey === d.key;
                  const dayCnt = matchCountByDay[d.key] || 0;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => setSelectedDateKey(d.key)}
                      className={`min-h-[48px] min-w-[68px] shrink-0 rounded-lg px-2.5 py-1.5 text-center text-[11px] font-bold transition ${
                        active
                          ? 'bg-primary text-primary-foreground'
                          : d.isToday
                          ? 'border border-primary/45 bg-surface-2 text-foreground hover:border-primary'
                          : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <div>{d.dayName}</div>
                      <div className="text-[10px] tabular-nums opacity-80">{d.dateNum}</div>
                      <div
                        className={`font-mono text-[9px] tabular-nums ${
                          active ? 'opacity-90' : dayCnt > 0 ? 'text-primary' : 'opacity-45'
                        }`}
                      >
                        {dayCnt > 0 ? `${dayCnt} games` : '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </HorizontalScroller>

            {/* Smart Filter Bar */}
            <div className="border-t border-border/60 pt-2.5">
              <HorizontalScroller ariaLabel="Match filters" scrollStep={220}>
                <div className="flex w-max items-center gap-1.5 pb-1.5 pr-4">
                  {(
                    [
                      { id: 'all', label: `All (${filterCounts.all})` },
                      { id: 'live', label: `Live (${filterCounts.live})`, live: true },
                      { id: 'on_tv', label: `On TV (${filterCounts.onTv})` },
                      { id: 'free_stream', label: `Free Stream (${filterCounts.freeStream})` },
                      { id: 'favorites', label: `Favorites (${filterCounts.fav})` },
                      { id: 'upcoming', label: `Upcoming (${filterCounts.upcoming})` },
                      { id: 'finished', label: `Finished (${filterCounts.finished})` },
                    ] as Array<{ id: SmartFilter; label: string; live?: boolean }>
                  ).map((pill) => {
                    const active = smartFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setSmartFilter(pill.id)}
                        className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-xs font-bold transition ${
                          active
                            ? pill.live
                              ? 'bg-[#EF4444] text-white'
                              : 'bg-primary text-primary-foreground'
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
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h2 className="font-heading text-base font-extrabold sm:text-lg">
                {selectedDateKey ? `Fixtures · ${selectedDateKey}` : 'Matchday Scoreboard'}
                <span className="ml-2 font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                  ({filteredMatches.length} fixtures)
                </span>
              </h2>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <Clock className="h-3.5 w-3.5 text-primary" />
                {timezone}
              </span>
            </div>

            {dateLoading ? (
              <SectionLoader label={`Loading fixtures for ${selectedDateKey}...`} />
            ) : groupedFixtures.length === 0 ? (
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
                    <p className="font-heading text-sm font-bold">No scheduled fixtures on this exact date.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSmartFilter('all');
                        setSelectedDateKey('');
                        setScheduleMode('matchdays');
                      }}
                      className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
                    >
                      Show All Matchdays
                    </button>
                  </>
                )}
              </div>
            ) : (
              groupedFixtures.slice(0, 22).map((grp) => (
                <div key={grp.slug} className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <Link
                      to={`/leagues/${grp.slug}`}
                      className="inline-flex min-w-0 items-center gap-2 font-heading text-xs font-extrabold uppercase tracking-wider text-foreground hover:text-primary"
                    >
                      {grp.logo ? (
                        <img
                          src={grp.logo}
                          alt={grp.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-4 w-4 shrink-0 object-contain"
                        />
                      ) : grp.rank <= 10 ? (
                        <Trophy className="h-3.5 w-3.5 shrink-0 text-primary" />
                      ) : null}
                      <span className="truncate">{grp.name}</span>
                    </Link>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {grp.matches.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {grp.matches.slice(0, 12).map((m) => (
                      <MatchCard key={m.id} match={m} />
                    ))}
                  </div>
                </div>
              ))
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
              <StandingsTable rows={data?.table || []} compact />
            </div>
          )}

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
        </aside>
      </div>
    </div>
  );
};
