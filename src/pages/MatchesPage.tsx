import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, Radio, Search } from 'lucide-react';
import { SectionLoader } from '../components/GlobalLoader';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { CountryFlag, LeagueLogo } from '../components/MediaBadges';
import { useApp } from '../context/AppContext';
import type { LeagueItem, MatchItem } from '../types';
import { isLiveMatch } from '../utils';
import { getLeagueOrderRank, inferLeagueCountry } from '../utils/leagueMeta';

interface MatchesPageProps {
  defaultStatus?: 'all' | 'live' | 'upcoming' | 'finished';
  title?: string;
}

function isFinishedMatch(m: MatchItem): boolean {
  const st = (m.status_short || '').toUpperCase();
  return ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED', 'CANC', 'PST'].includes(st) || m.status === 'finished';
}

function formatDayHeading(dayKey: string): string {
  const todayKey = new Date().toISOString().slice(0, 10);
  const tomDate = new Date();
  tomDate.setUTCDate(tomDate.getUTCDate() + 1);
  const tomKey = tomDate.toISOString().slice(0, 10);

  const parsed = new Date(`${dayKey}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dayKey;
  const formatted = parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  if (dayKey === todayKey) return `Today · ${formatted}`;
  if (dayKey === tomKey) return `Tomorrow · ${formatted}`;
  return formatted;
}

export const MatchesPage: React.FC<MatchesPageProps> = ({
  defaultStatus = 'all',
  title = 'Fixtures & Live Scores',
}) => {
  const { liveMatchesById } = useApp();
  const [status, setStatus] = useState<'all' | 'live' | 'upcoming' | 'finished'>(defaultStatus);
  const [league, setLeague] = useState('all');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<MatchItem[]>(() => {
    try {
      const raw = sessionStorage.getItem(`goallive:matches:v2:${defaultStatus}:all`);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as { savedAt?: number; matches?: MatchItem[] };
      if (Array.isArray(parsed?.matches) && typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt < 15 * 60_000) {
        return parsed.matches;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [leagues, setLeagues] = useState<LeagueItem[]>([]);
  const [loading, setLoading] = useState(() => matches.length === 0);
  const [collapsedLeagues, setCollapsedLeagues] = useState<Record<string, boolean>>({});
  const retryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setStatus(defaultStatus);
  }, [defaultStatus]);

  useEffect(() => {
    void fetch('/api/leagues')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.leagues)) setLeagues(d.leagues);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const cacheKey = `goallive:matches:v2:${status}:${league}`;
    const load = async (isBackground = false, allowRetry = true) => {
      if (!isBackground && matches.length === 0) {
        setLoading(true);
      }
      try {
        const params = new URLSearchParams({ status, league, limit: '260' });
        if (query.trim()) params.set('q', query.trim());
        const res = await fetch(`/api/matches?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const d = await res.json();
        if (!active || !Array.isArray(d?.matches)) return;
        const nextList: MatchItem[] = d.matches;

        // Guard against a momentary cold-start empty blip wiping an active Live page
        if (nextList.length === 0 && status === 'live' && !query.trim() && allowRetry) {
          if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = window.setTimeout(() => void load(true, false), 2500);
          setMatches((prev) => (prev.length > 0 ? prev : nextList));
          return;
        }

        setMatches(nextList);
        if (!query.trim() && nextList.length > 0) {
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), matches: nextList }));
          } catch {
            // Ignore quota errors
          }
        }
      } catch {
        // Keep last valid list on transient network error
      } finally {
        if (active && !isBackground) setLoading(false);
      }
    };
    void load(false, true);
    const interval = window.setInterval(() => void load(true, true), status === 'live' ? 15_000 : 45_000);
    return () => {
      active = false;
      window.clearInterval(interval);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, [status, league, query]);

  const leagueMap = useMemo(() => {
    const map = new Map<string, LeagueItem>();
    for (const l of leagues) map.set(l.slug, l);
    return map;
  }, [leagues]);

  // Merge real-time SSE live updates + filter respecting strict status rules
  const filteredMatches = useMemo(() => {
    const nowMs = Date.now();
    const byId = new Map<string, MatchItem>();
    for (const m of matches) {
      byId.set(m.id, liveMatchesById[m.id] ? { ...m, ...liveMatchesById[m.id] } : m);
    }
    // On Live tab (unfiltered by league/query), also fold in any fresh SSE live matches immediately
    if (status === 'live' && league === 'all' && !query.trim()) {
      for (const lm of Object.values(liveMatchesById || {})) {
        if (lm && !isFinishedMatch(lm) && isLiveMatch(lm.status_short, lm.status)) {
          byId.set(lm.id, { ...(byId.get(lm.id) || {}), ...lm });
        }
      }
    }
    return Array.from(byId.values()).filter((m) => {
      const fin = isFinishedMatch(m);
      const isLive = !fin && isLiveMatch(m.status_short, m.status);
      if (status === 'upcoming') {
        if (fin || isLive) return false;
        const ko = Date.parse(m.kickoff || '');
        if (Number.isFinite(ko) && ko < nowMs - 15 * 60_000) return false;
      } else if (status === 'finished' && !fin) {
        return false;
      } else if (status === 'live' && !isLive) {
        return false;
      }
      return true;
    });
  }, [matches, liveMatchesById, status, league, query]);

  // Day-by-Day grouping when viewing Upcoming (11 -> 12 -> 13 -> ..., Top Leagues first inside each day!)
  const upcomingByDate = useMemo(() => {
    if (status !== 'upcoming') return [];
    const dayMap = new Map<
      string,
      Map<
        string,
        {
          slug: string;
          name: string;
          country: string;
          flag?: string;
          logo?: string;
          items: MatchItem[];
          rank: number;
        }
      >
    >();

    for (const m of filteredMatches) {
      const dayKey = (m.kickoff || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) continue;
      if (!dayMap.has(dayKey)) dayMap.set(dayKey, new Map());
      const lgMap = dayMap.get(dayKey)!;
      const slug = m.league_slug || 'international';
      if (!lgMap.has(slug)) {
        const meta = leagueMap.get(slug);
        lgMap.set(slug, {
          slug,
          name: m.league_name || slug,
          country: inferLeagueCountry(m.league_name || slug, slug, meta?.country),
          flag: meta?.flag,
          logo: meta?.logo,
          items: [],
          rank: getLeagueOrderRank(slug, m.league_rank),
        });
      }
      lgMap.get(slug)!.items.push(m);
    }

    return Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dayKey, lgMap]) => {
        const dayLeagues = Array.from(lgMap.values())
          .map((g) => ({
            ...g,
            items: [...g.items].sort((a, b) => (Date.parse(a.kickoff || '') || 0) - (Date.parse(b.kickoff || '') || 0)),
          }))
          .sort((a, b) => {
            const aTop = a.rank <= 25 ? 0 : 1;
            const bTop = b.rank <= 25 ? 0 : 1;
            if (aTop !== bTop) return aTop - bTop;
            if (a.rank !== b.rank) return a.rank - b.rank;
            return b.items.length - a.items.length || a.name.localeCompare(b.name);
          });
        return {
          dayKey,
          label: formatDayHeading(dayKey),
          total: dayLeagues.reduce((s, g) => s + g.items.length, 0),
          leagues: dayLeagues,
        };
      });
  }, [filteredMatches, leagueMap, status]);

  // Hierarchical League Grouping for All / Live / Finished
  const groupedMatches = useMemo(() => {
    if (status === 'upcoming') return [];
    const groups = new Map<
      string,
      { slug: string; name: string; country: string; meta?: LeagueItem; items: MatchItem[]; liveCount: number; rank: number }
    >();
    for (const m of filteredMatches) {
      const fin = isFinishedMatch(m);
      const isLive = !fin && isLiveMatch(m.status_short, m.status);
      const slug = m.league_slug || 'international';
      const existing = groups.get(slug);
      if (existing) {
        existing.items.push(m);
        if (isLive) existing.liveCount += 1;
      } else {
        const meta = leagueMap.get(slug);
        groups.set(slug, {
          slug,
          name: m.league_name || slug,
          country: inferLeagueCountry(m.league_name || slug, slug, meta?.country),
          meta,
          items: [m],
          liveCount: isLive ? 1 : 0,
          rank: getLeagueOrderRank(slug, m.league_rank),
        });
      }
    }

    const statusTier = (m: MatchItem) => {
      const fin = isFinishedMatch(m);
      if (!fin && isLiveMatch(m.status_short, m.status)) return 0;
      if (!fin) return 1;
      return 2;
    };

    const list = Array.from(groups.values());
    for (const g of list) {
      g.items.sort((a, b) => {
        const at = statusTier(a);
        const bt = statusTier(b);
        if (at !== bt) return at - bt;
        if (at === 2) return (Date.parse(b.kickoff || '') || 0) - (Date.parse(a.kickoff || '') || 0);
        return (Date.parse(a.kickoff || '') || 0) - (Date.parse(b.kickoff || '') || 0);
      });
    }

    return list.sort((a, b) => {
      const aTop = a.rank <= 25 ? 0 : 1;
      const bTop = b.rank <= 25 ? 0 : 1;
      if (aTop !== bTop) return aTop - bTop;
      if ((b.liveCount > 0 ? 1 : 0) !== (a.liveCount > 0 ? 1 : 0)) {
        return (b.liveCount > 0 ? 1 : 0) - (a.liveCount > 0 ? 1 : 0);
      }
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.name.localeCompare(b.name);
    });
  }, [filteredMatches, leagueMap, status]);

  const toggleLeague = (key: string) => {
    setCollapsedLeagues((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalVisible =
    status === 'upcoming'
      ? upcomingByDate.reduce((s, d) => s + d.total, 0)
      : groupedMatches.reduce((sum, g) => sum + g.items.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {status === 'live' && <Radio className="h-5 w-5 text-live" />}
          <h1 className="font-heading text-xl font-extrabold sm:text-2xl">{title}</h1>
        </div>
        <span className="text-xs font-semibold text-muted-foreground tabular-nums">
          {status === 'upcoming'
            ? `${totalVisible} fixtures · ${upcomingByDate.length} matchdays`
            : `${totalVisible} fixtures · ${groupedMatches.length} competitions`}
        </span>
      </div>

      {/* Clean Mobile-First Filter Bar */}
      <div className="bento-tile flex flex-col gap-3 p-3 sm:p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <HorizontalScroller ariaLabel="Match status filters" innerClassName="flex items-center gap-1.5">
          {(['all', 'live', 'upcoming', 'finished'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatus(tab)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 font-heading text-xs font-bold capitalize transition ${
                status === tab
                  ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25'
                  : 'bg-surface-2 text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab}
            </button>
          ))}
        </HorizontalScroller>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter team or league..."
              className="min-h-[38px] w-full rounded-xl border border-border bg-background pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>
          <select
            value={league}
            onChange={(e) => setLeague(e.target.value)}
            aria-label="Filter by competition"
            className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:border-primary focus:outline-none sm:w-auto"
          >
            <option value="all">All Competitions</option>
            {leagues.map((l) => (
              <option key={l.slug} value={l.slug}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && !matches.length ? (
        <SectionLoader label="Loading live matches & fixtures..." />
      ) : totalVisible === 0 ? (
        <div className="bento-tile p-8 text-center text-sm text-muted-foreground">
          No matches matched your current filter. Try switching to All or clearing the search box.
        </div>
      ) : status === 'upcoming' ? (
        <div className="space-y-6">
          {upcomingByDate.map((dayBlock) => (
            <div key={dayBlock.dayKey} className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-border/70 px-1 pb-2">
                <h2 className="font-heading text-sm font-extrabold text-foreground sm:text-base">{dayBlock.label}</h2>
                <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                  {dayBlock.total} fixtures · {dayBlock.leagues.length} leagues
                </span>
              </div>

              <div className="space-y-3.5">
                {dayBlock.leagues.map((group) => {
                  const collapseKey = `${dayBlock.dayKey}:${group.slug}`;
                  const isCollapsed = Boolean(collapsedLeagues[collapseKey]);
                  return (
                    <section key={collapseKey} className="space-y-2.5">
                      <div className="bento-tile flex items-center justify-between gap-3 px-3.5 py-2.5 transition hover:border-primary/50">
                        <Link
                          to={`/leagues/${group.slug}`}
                          className="group/lg flex min-w-0 flex-1 items-center gap-3"
                        >
                          <LeagueLogo name={group.name} logo={group.logo} size="md" />
                          <div className="min-w-0">
                            <h3 className="truncate font-heading text-sm font-extrabold text-foreground group-hover/lg:text-primary sm:text-[15px]">
                              {group.name}
                            </h3>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              <CountryFlag country={group.country} flag={group.flag} className="h-3 w-4" />
                              <span>{group.country}</span>
                              <span>·</span>
                              <span className="tabular-nums">{group.items.length} matches</span>
                            </div>
                          </div>
                        </Link>

                        <button
                          type="button"
                          onClick={() => toggleLeague(collapseKey)}
                          aria-expanded={!isCollapsed}
                          aria-label={isCollapsed ? `Show ${group.name} matches` : `Hide ${group.name} matches`}
                          className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-border/70 bg-surface-2 px-3 py-1 text-xs font-bold text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                        >
                          <span className="font-mono tabular-nums text-foreground">{group.items.length}</span>
                          <span className="hidden sm:inline">{isCollapsed ? 'Show' : 'Hide'}</span>
                          {isCollapsed ? (
                            <ChevronDown className="h-4 w-4 text-primary" />
                          ) : (
                            <ChevronUp className="h-4 w-4 text-primary" />
                          )}
                        </button>
                      </div>

                      {!isCollapsed && (
                        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                          {group.items.map((m) => (
                            <MatchCard key={m.id} match={m} />
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedMatches.map((group) => {
            const isCollapsed = Boolean(collapsedLeagues[group.slug]);
            return (
              <section key={group.slug} className="space-y-2.5">
                <div className="bento-tile flex items-center justify-between gap-3 px-3.5 py-2.5 transition hover:border-primary/50">
                  <Link
                    to={`/leagues/${group.slug}`}
                    className="group/lg flex min-w-0 flex-1 items-center gap-3"
                  >
                    <LeagueLogo name={group.name} logo={group.meta?.logo} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate font-heading text-sm font-extrabold text-foreground group-hover/lg:text-primary sm:text-[15px]">
                          {group.name}
                        </h2>
                        {group.liveCount > 0 && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-live/15 px-1.5 py-0.5 text-[10px] font-extrabold text-live">
                            <span className="h-1.5 w-1.5 rounded-full bg-live live-dot" />
                            {group.liveCount} LIVE
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <CountryFlag country={group.country} flag={group.meta?.flag} className="h-3 w-4" />
                        <span>{group.country}</span>
                        <span>·</span>
                        <span className="tabular-nums">{group.items.length} matches</span>
                      </div>
                    </div>
                  </Link>

                  <button
                    type="button"
                    onClick={() => toggleLeague(group.slug)}
                    aria-expanded={!isCollapsed}
                    aria-label={isCollapsed ? `Show ${group.name} matches` : `Hide ${group.name} matches`}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-border/70 bg-surface-2 px-3 py-1 text-xs font-bold text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                  >
                    <span className="font-mono tabular-nums text-foreground">{group.items.length}</span>
                    <span className="hidden sm:inline">{isCollapsed ? 'Show' : 'Hide'}</span>
                    {isCollapsed ? (
                      <ChevronDown className="h-4 w-4 text-primary" />
                    ) : (
                      <ChevronUp className="h-4 w-4 text-primary" />
                    )}
                  </button>
                </div>

                {!isCollapsed && (
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {group.items.map((m) => (
                      <MatchCard key={m.id} match={m} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
