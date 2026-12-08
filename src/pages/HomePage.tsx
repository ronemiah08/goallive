import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Globe,
  LayoutGrid,
  Newspaper,
  Pin,
  ShieldCheck,
  Smartphone,
  Star,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { LiveEventAnimationBanner, LiveMatchClock, UpcomingCountdown } from '../components/MatchLiveVisuals';
import { StadiumScene } from '../components/StadiumScene';
import { StandingsTable } from '../components/StandingsTable';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, StandingRow } from '../types';
import { formatKickoffTime, formatMatchDate, isLiveMatch } from '../utils';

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

interface EditorialHubPreview {
  articles: Array<{
    id: string;
    title: string;
    category: string;
    league: string;
    readTimeMin: number;
    publishedAt: string;
  }>;
  transfers: Array<{
    id: string;
    playerName: string;
    fromClub: string;
    toClub: string;
    fee: string;
    status: string;
  }>;
}

type SmartFilter = 'all' | 'live' | 'on_tv' | 'free_stream' | 'favorites' | 'upcoming' | 'finished';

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
    recentLiveEvents,
    favorites,
    toggleFavorite,
    pinnedMatchIds,
    togglePinMatch,
    spoilerFree,
  } = useApp();
  const { playChannel } = useTvPlayer();
  const navigate = useNavigate();

  const [data, setData] = useState<HomeData | null>(null);
  const [editorial, setEditorial] = useState<EditorialHubPreview | null>(null);
  const [forYouMatches, setForYouMatches] = useState<Array<MatchItem & { matchReasons?: string[] }>>([]);
  const [loading, setLoading] = useState(true);
  const [smartFilter, setSmartFilter] = useState<SmartFilter>('all');
  const [selectedDayOffset, setSelectedDayOffset] = useState<number | null>(null); // null = All Matchday Window
  const [customDate, setCustomDate] = useState<string>('');
  const [expandedCountries, setExpandedCountries] = useState<Record<string, boolean>>({
    England: true,
    Spain: true,
    Europe: true,
  });

  // Interactive Country/Region detail explorer (works identically on mobile, tablet & desktop!)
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
    fetch('/api/editorial/hub')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setEditorial(d);
      })
      .catch(() => {});
    const timer = window.setInterval(() => void loadHome(), 15_000);
    return () => window.clearInterval(timer);
  }, []);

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

  const featured = data?.featured ? mergeLive(data.featured) : null;
  const liveList = useMemo(
    () => (data?.live || []).map(mergeLive).filter((m) => !isFinishedMatch(m) && isLiveMatch(m.status_short, m.status)),
    [data?.live, liveMatchesById]
  );
  const todayList = useMemo(() => (data?.today || []).map(mergeLive), [data?.today, liveMatchesById]);
  const upcomingList = useMemo(() => (data?.upcoming || []).map(mergeLive), [data?.upcoming, liveMatchesById]);
  const finishedList = useMemo(() => (data?.finished || []).map(mergeLive), [data?.finished, liveMatchesById]);
  const leagues = data?.leagues || [];

  // Multi-Day Carousel Dates (-5 past days through Today through +7 upcoming days = 13 full days!)
  const carouselDays = useMemo(() => {
    const base = new Date();
    return [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map((offset) => {
      const d = new Date(base.getTime() + offset * 86_400_000);
      return {
        offset,
        key: isoDayKey(d),
        dayName:
          offset === 0
            ? 'TODAY'
            : offset === -1
            ? 'YEST'
            : offset === 1
            ? 'TOM'
            : d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
        dateNum: d.toLocaleDateString('en-US', { day: '2-digit', month: 'short' }),
      };
    });
  }, []);

  // Combined deduplicated full feed (Live + Multi-day Window + Upcoming + Finished)
  const combinedMatches = useMemo(() => {
    const byId = new Map<string, MatchItem>();
    for (const m of [...liveList, ...todayList, ...upcomingList, ...finishedList]) {
      byId.set(m.id, m);
    }
    return Array.from(byId.values());
  }, [liveList, todayList, upcomingList, finishedList]);

  // Precompute per-day fixture counts so users immediately see which dates have matches
  const matchCountByDay = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of combinedMatches) {
      const k = (m.kickoff || '').slice(0, 10);
      if (k) counts[k] = (counts[k] || 0) + 1;
    }
    return counts;
  }, [combinedMatches]);

  // Filter counts across the full dataset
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
    let list = combinedMatches;

    // Date filter applies on 'all', 'upcoming', 'finished'; Live / On TV / Free Stream / Favorites show across window unless user explicitly picked a custom date
    const applyDate =
      Boolean(customDate) ||
      (selectedDayOffset !== null && ['all', 'upcoming', 'finished'].includes(smartFilter));

    if (applyDate) {
      if (customDate) {
        list = list.filter((m) => (m.kickoff || '').slice(0, 10) === customDate);
      } else if (selectedDayOffset !== null) {
        const targetKey = carouselDays.find((d) => d.offset === selectedDayOffset)?.key;
        if (targetKey) {
          list = list.filter((m) => (m.kickoff || '').slice(0, 10) === targetKey);
        }
      }
    }

    if (smartFilter === 'live') {
      list = list.filter((m) => !isFinishedMatch(m) && isLiveMatch(m.status_short, m.status));
    } else if (smartFilter === 'on_tv') {
      list = list.filter((m) => (m.recommended_channels?.length || 0) > 0);
    } else if (smartFilter === 'free_stream') {
      list = list.filter((m) =>
        (m.recommended_channels || []).some((ch) => Boolean(ch.is_free_stream || ch.stream_url))
      );
    } else if (smartFilter === 'favorites') {
      list = list.filter(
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

    return list;
  }, [combinedMatches, customDate, selectedDayOffset, carouselDays, smartFilter, favorites]);

  const groupedFixtures = useMemo(() => {
    const groupedOrder: string[] = [];
    const groupedMap: Record<
      string,
      { name: string; slug: string; logo?: string; rank: number; matches: MatchItem[] }
    > = {};
    const leagueLogoBySlug = new Map(leagues.map((l) => [l.slug, l.logo]));

    for (const m of filteredMatches.slice(0, 120)) {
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

  // Country/Region Directory (from server with flags & logos, or derived cleanly)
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
    return (
      <div className="space-y-5">
        <div className="bento-tile h-11 animate-pulse" />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[255px_minmax(0,1fr)_325px]">
          <div className="bento-tile hidden h-[480px] animate-pulse xl:block" />
          <div className="bento-tile h-[480px] animate-pulse" />
          <div className="bento-tile hidden h-[480px] animate-pulse lg:block" />
        </div>
      </div>
    );
  }

  const featuredFinished = featured ? isFinishedMatch(featured) : false;
  const featuredLive = featured ? !featuredFinished && isLiveMatch(featured.status_short, featured.status) : false;
  const featuredUpcoming = Boolean(featured && !featuredLive && !featuredFinished);
  const latestBannerEvent = recentLiveEvents[0] || (featuredLive ? featured?.last_event || null : null);
  const featuredChannel = featured?.recommended_channels?.[0] || null;

  const showTicker = siteSettings?.enableMatchTicker ?? true;
  const show3dHero = siteSettings?.enable3dHero ?? true;
  const showStandings = siteSettings?.enableStandingsWidget ?? true;

  const tickerMatches = (liveList.length ? liveList : combinedMatches).slice(0, 18);

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      {/* 1. Drag-Scrollable Top Live Score Ticker */}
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
                  <span className="font-heading font-bold">{m.home_short}</span>
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 font-heading font-extrabold tabular-nums text-foreground">
                    {spoilerFree && (live || fin)
                      ? '••'
                      : m.home_score !== null
                      ? `${m.home_score}-${m.away_score}`
                      : 'vs'}
                  </span>
                  <span className="font-heading font-bold">{m.away_short}</span>
                </Link>
              );
            })}
          </div>
        </HorizontalScroller>
      )}

      {/* Real-time Live Event Motion Banner */}
      {latestBannerEvent && (
        <Link to={`/matches/${latestBannerEvent.matchId}`} className="block">
          <LiveEventAnimationBanner event={latestBannerEvent} compact />
        </Link>
      )}

      {/* Mobile & Tablet Quick-Access Strips for Popular Leagues & Countries/Regions (Hidden on XL where Left Sidebar shows) */}
      <div className="space-y-2.5 xl:hidden">
        {/* Popular Leagues Horizontal Rail */}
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
              {leagues.slice(0, 14).map((lg) => (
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

        {/* Countries & Regions Horizontal Rail */}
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
              {countryDirectory.slice(0, 18).map((grp) => {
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

      {/* Inline Country / Region Detail Explorer Drawer (when any Country is clicked on Mobile, Tablet or Desktop!) */}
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
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
              <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
            </div>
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
                  No scheduled fixtures in the current 16-day window for {activeCountry}. Click any league above to inspect its full season standings and club directory.
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* 2. 3-Column Responsive Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[255px_minmax(0,1fr)_325px]">
        {/* LEFT SIDEBAR (255px on XL): Multi-Match Pinboard, Popular Leagues & Countries/Regions */}
        <aside className="hidden space-y-4 xl:block">
          {/* Multi-Match Pinboard Widget */}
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
                    className="flex items-center justify-between rounded-lg bg-surface-2 px-2.5 py-2 text-xs hover:border hover:border-primary/40"
                  >
                    <span className="truncate font-semibold">
                      {pm.home_short} vs {pm.away_short}
                    </span>
                    <span className="font-mono font-extrabold text-primary tabular-nums">
                      {spoilerFree ? '••' : pm.home_score !== null ? `${pm.home_score}-${pm.away_score}` : pm.status_short}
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

          {/* Popular Leagues (with Real Logos + Live Counts) */}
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

          {/* Interactive Countries & Regions Directory (Flags + Expandable Leagues + Country Explorer) */}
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
              {countryDirectory.slice(0, 16).map((grp) => {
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

        {/* CENTER MAIN FEED (Fluid): Featured Hero, Personalized Rail, Multi-Day Carousel, Clean Filters & Fixtures */}
        <section className="min-w-0 space-y-4 sm:space-y-5">
          {/* Featured Stadium Hero */}
          {featured && (
            <div className="bento-tile relative min-h-[270px] bg-[#060910] text-white sm:min-h-[300px]">
              {show3dHero && (
                <div className="absolute inset-0">
                  <StadiumScene />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1220] via-[#0B1220]/70 to-[#0B1220]/45"
              />
              <div className="relative z-10 flex h-full min-h-[270px] flex-col justify-between p-4 sm:min-h-[300px] sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/leagues/${featured.league_slug}`}
                      className="rounded-lg border border-white/15 bg-black/55 px-2.5 py-1 text-xs font-bold backdrop-blur hover:border-primary/60"
                    >
                      {featured.league_name}
                    </Link>
                    {featuredLive && <LiveMatchClock match={featured} variant="hero" />}
                    {featuredFinished && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-extrabold text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        MATCH ENDED · {featured.status_short || 'FT'}
                      </span>
                    )}
                  </div>
                  <span className="hidden rounded-lg border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] text-white/80 backdrop-blur sm:inline-block">
                    {featured.venue || 'Live Football Data'}
                  </span>
                </div>

                <div className="my-auto grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 py-4 sm:gap-5">
                  <div className="flex min-w-0 flex-col items-center gap-2 text-center">
                    <TeamCrest
                      name={featured.home_name}
                      short={featured.home_short}
                      logo={featured.home_logo}
                      color={featured.home_color}
                      size="lg"
                    />
                    <span className="line-clamp-2 font-heading text-xs font-bold leading-tight sm:text-base">
                      {featured.home_name}
                    </span>
                  </div>

                  <div className="space-y-2 text-center">
                    <div className="rounded-2xl border border-white/15 bg-black/60 px-3 py-2 shadow-2xl backdrop-blur-md sm:px-6 sm:py-3.5">
                      <div className="font-heading text-2xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
                        {spoilerFree && (featuredLive || featuredFinished)
                          ? '•• : ••'
                          : featured.home_score !== null
                          ? `${featured.home_score} : ${featured.away_score}`
                          : formatKickoffTime(featured.kickoff, timezone)}
                      </div>
                      <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-white/75">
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

                  <div className="flex min-w-0 flex-col items-center gap-2 text-center">
                    <TeamCrest
                      name={featured.away_name}
                      short={featured.away_short}
                      logo={featured.away_logo}
                      color={featured.away_color}
                      size="lg"
                    />
                    <span className="line-clamp-2 font-heading text-xs font-bold leading-tight sm:text-base">
                      {featured.away_name}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/matches/${featured.id}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-extrabold text-primary-foreground shadow-lg transition hover:opacity-90"
                    >
                      Match Center
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                    {/* Strictly Admin-assigned primary broadcast channel (logo + name) */}
                    {featuredChannel && (
                      <button
                        type="button"
                        onClick={() => {
                          if (featuredChannel.stream_url) {
                            playChannel(featuredChannel);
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
                      onClick={() => void toggleMatchAlert(featured.id)}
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
                      onClick={() => togglePinMatch(featured.id)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/20 bg-black/55 px-3 text-xs font-bold text-white backdrop-blur hover:border-[#3B82F6]"
                    >
                      <Pin className="h-3.5 w-3.5 text-[#3B82F6]" />
                      Pin
                    </button>
                  </div>
                  <span className="text-[11px] text-white/70">
                    {data?.activeSourcesCount ? `${data.activeSourcesCount} live sources · ` : ''}
                    {timezone}
                  </span>
                </div>
              </div>
            </div>
          )}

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

          {/* Multi-Day Interactive Date Carousel (Past 5 Days + Today + Next 7 Days) + Calendar Picker + Smart Filters */}
          <div className="bento-tile space-y-3 p-3 sm:p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <HorizontalScroller ariaLabel="Matchday dates" className="flex-1" scrollStep={240}>
                <div className="flex w-max items-center gap-1.5 pb-1.5 pr-4">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDayOffset(null);
                      setCustomDate('');
                    }}
                    className={`min-h-[46px] shrink-0 rounded-lg px-3 py-1.5 text-center text-[11px] font-bold transition ${
                      selectedDayOffset === null && !customDate
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <div>ALL DAYS</div>
                    <div className="font-mono text-[10px] tabular-nums opacity-85">{combinedMatches.length}</div>
                  </button>
                  {carouselDays.map((d) => {
                    const active = selectedDayOffset === d.offset && !customDate;
                    const dayCnt = matchCountByDay[d.key] || 0;
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => {
                          setSelectedDayOffset(d.offset);
                          setCustomDate('');
                        }}
                        className={`min-h-[46px] min-w-[66px] shrink-0 rounded-lg px-2.5 py-1.5 text-center text-[11px] font-bold transition ${
                          active
                            ? 'bg-primary text-primary-foreground'
                            : d.offset === 0
                            ? 'border border-primary/40 bg-surface-2 text-foreground hover:border-primary'
                            : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <div>{d.dayName}</div>
                        <div className="text-[10px] tabular-nums opacity-80">{d.dateNum}</div>
                        {dayCnt > 0 && (
                          <div className={`font-mono text-[9px] tabular-nums ${active ? 'opacity-90' : 'text-primary'}`}>
                            {dayCnt} matches
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </HorizontalScroller>

              <label className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:border-primary/50 hover:text-foreground">
                <Calendar className="h-3.5 w-3.5 text-primary" />
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => {
                    setCustomDate(e.target.value);
                    setSelectedDayOffset(null);
                  }}
                  aria-label="Pick fixture date"
                  className="w-[115px] bg-transparent text-[11px] text-foreground focus:outline-none"
                />
              </label>
            </div>

            {/* Smart Filter Bar (No Odds — All, Live, On TV, Free Stream, Favorites, Upcoming, Finished) */}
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

          {/* League-Grouped Smart Match Rows */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h2 className="font-heading text-base font-extrabold sm:text-lg">
                Matchday Scoreboard
                <span className="ml-2 font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                  ({filteredMatches.length} fixtures)
                </span>
              </h2>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <Clock className="h-3.5 w-3.5 text-primary" />
                {timezone}
              </span>
            </div>

            {groupedFixtures.length === 0 ? (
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
                    <p className="font-heading text-sm font-bold">No matches found for this date or filter.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSmartFilter('all');
                        setSelectedDayOffset(null);
                        setCustomDate('');
                      }}
                      className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
                    >
                      Show All Matchdays
                    </button>
                  </>
                )}
              </div>
            ) : (
              groupedFixtures.slice(0, 18).map((grp) => (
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
                    {grp.matches.slice(0, 10).map((m) => (
                      <MatchCard key={m.id} match={m} />
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* RIGHT SIDEBAR (325px): Mini-Standings, Breaking News & Transfers, and GoalLive Apps */}
        <aside className="min-w-0 space-y-5">
          {/* Interactive Mini-Standings */}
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

          {/* Breaking Editorial News & Transfer Rumours Feed (KEPT!) */}
          {editorial && (
            <div className="bento-tile space-y-3 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Newspaper className="h-4 w-4 text-primary" />
                  <h3 className="font-heading text-sm font-extrabold">Breaking News &amp; Transfers</h3>
                </div>
                <Link to="/news" className="text-xs font-semibold text-primary hover:underline">
                  All News →
                </Link>
              </div>
              <div className="space-y-2">
                {editorial.articles.slice(0, 3).map((art) => (
                  <Link
                    key={art.id}
                    to="/news"
                    className="block rounded-xl bg-surface-2 p-2.5 transition hover:border hover:border-primary/40"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase text-primary">
                      <span>{art.category}</span>
                      <span className="text-muted-foreground">{art.readTimeMin} min read</span>
                    </div>
                    <p className="mt-1 line-clamp-2 font-heading text-xs font-bold leading-snug">{art.title}</p>
                  </Link>
                ))}
              </div>
              <div className="border-t border-border/60 pt-2.5">
                <div className="mb-2 flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                  <span>Transfer Tracker</span>
                  <Link to="/transfers" className="text-[#3B82F6] hover:underline">
                    View All →
                  </Link>
                </div>
                <div className="space-y-1.5">
                  {editorial.transfers.slice(0, 3).map((tr) => (
                    <Link
                      key={tr.id}
                      to="/transfers"
                      className="flex items-center justify-between rounded-lg bg-surface-2 px-2.5 py-2 text-xs hover:bg-surface-2/80"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold">{tr.playerName}</div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {tr.fromClub} → {tr.toClub}
                        </div>
                      </div>
                      <span className="ml-2 shrink-0 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                        {tr.fee}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* GoalLive Apps · TV, Android & iOS (KEPT!) */}
          <div className="bento-tile space-y-2.5 p-4">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-primary" />
              <h3 className="font-heading text-sm font-extrabold">GoalLive Apps · TV, Android &amp; iOS</h3>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Native experience for Smart TV 10-foot remotes, PC, Tablet, iPhone, iPad &amp; Android APK.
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
