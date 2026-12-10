import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Calendar, ChevronDown, Globe, Play, Star, Trophy, Tv } from 'lucide-react';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { StandingsTable } from '../components/StandingsTable';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, StandingRow, TvChannel } from '../types';
import { isLiveMatch } from '../utils';

interface CountryDetail {
  country: string;
  flag: string;
  leagues: LeagueItem[];
  matches: MatchItem[];
  liveCount: number;
  upcomingCount: number;
  finishedCount: number;
}

export const LeaguesPage: React.FC = () => {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const countryParam = searchParams.get('country') || '';
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useApp();
  const { playChannel } = useTvPlayer();

  const [leagues, setLeagues] = useState<LeagueItem[]>([]);
  const [detail, setDetail] = useState<{
    league: LeagueItem | null;
    season?: string;
    availableSeasons?: Array<{ value: string; label: string }>;
    matches: MatchItem[];
    table: StandingRow[];
    channels: TvChannel[];
  } | null>(null);
  const [season, setSeason] = useState<string>('current');
  const [tableLoading, setTableLoading] = useState(false);
  const [countryDetail, setCountryDetail] = useState<CountryDetail | null>(null);
  const [matchTab, setMatchTab] = useState<'all' | 'live' | 'upcoming' | 'finished'>('all');
  const [filter, setFilter] = useState('');

  useEffect(() => {
    fetch('/api/leagues')
      .then((r) => r.json())
      .then((d) => setLeagues(d.leagues || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setSeason('current');
    setMatchTab('all');
  }, [slug]);

  useEffect(() => {
    if (!slug) {
      setDetail(null);
      return;
    }
    let mounted = true;
    setTableLoading(true);
    fetch(`/api/leagues/${encodeURIComponent(slug)}?season=${encodeURIComponent(season)}`)
      .then((r) => r.json())
      .then((d) => {
        if (mounted) setDetail(d);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setTableLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [slug, season]);

  useEffect(() => {
    if (slug || !countryParam) {
      setCountryDetail(null);
      return;
    }
    fetch(`/api/countries/${encodeURIComponent(countryParam)}`)
      .then((r) => r.json())
      .then(setCountryDetail)
      .catch(() => {});
  }, [slug, countryParam]);

  const countries = useMemo(() => {
    const map = new Map<string, { country: string; flag: string; count: number; fixtures: number }>();
    for (const lg of leagues) {
      const c = lg.country || 'International';
      const cur = map.get(c) || { country: c, flag: lg.flag || '', count: 0, fixtures: 0 };
      cur.count += 1;
      cur.fixtures += lg.matchCount || 0;
      map.set(c, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.fixtures - a.fixtures || b.count - a.count);
  }, [leagues]);

  if (slug && detail) {
    const lg = detail.league;
    const fav = isFavorite('leagues', slug);
    const nowMs = Date.now();
    const seasonOptions =
      detail.availableSeasons && detail.availableSeasons.length > 0
        ? detail.availableSeasons
        : [
            { value: 'current', label: 'Current (2025/26)' },
            { value: '2024', label: '2024/25' },
            { value: '2023', label: '2023/24' },
            { value: '2022', label: '2022/23' },
          ];
    const activeSeasonLabel =
      seasonOptions.find((s) => s.value === season)?.label || lg?.season || '2025/26';
    const filteredMatches = detail.matches.filter((m) => {
      const fin = ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes((m.status_short || '').toUpperCase()) || m.status === 'finished';
      const live = !fin && isLiveMatch(m.status_short, m.status);
      if (matchTab === 'live') return live;
      if (matchTab === 'finished') return fin;
      if (matchTab === 'upcoming') {
        const kickoffMs = new Date(m.kickoff).getTime();
        return !live && !fin && (!Number.isNaN(kickoffMs) ? kickoffMs >= nowMs - 10 * 60_000 : true);
      }
      return true;
    });

    return (
      <div className="min-w-0 space-y-5">
        <div className="bento-tile flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
          <div className="flex min-w-0 items-center gap-3.5">
            {lg?.logo ? (
              <div className="crest-plate grid h-14 w-14 shrink-0 place-items-center rounded-2xl p-2">
                <img
                  src={lg.logo}
                  alt={lg.name}
                  referrerPolicy="no-referrer"
                  className="logo-3d h-full w-full object-contain"
                />
              </div>
            ) : (
              <div
                className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-border/80 bg-surface-2 font-heading text-sm font-extrabold"
                style={{ color: lg?.color || '#22C55E' }}
              >
                {lg?.code || 'INT'}
              </div>
            )}
            <div className="min-w-0">
              <Link to="/leagues" className="text-xs font-semibold text-primary hover:underline">
                ← All Competitions
              </Link>
              <h1 className="mt-0.5 truncate font-heading text-xl font-extrabold sm:text-2xl">{lg?.name || slug}</h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {lg?.flag && (
                  <img
                    src={lg.flag}
                    alt={lg.country}
                    referrerPolicy="no-referrer"
                    className="h-3.5 w-5 rounded-[2px] object-cover"
                  />
                )}
                <span>{lg?.country || 'International'}</span>
                <span>·</span>
                <span>Season {activeSeasonLabel}</span>
                <span>·</span>
                <span className="tabular-nums">{detail.matches.length} fixtures</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => toggleFavorite('leagues', slug, lg?.name || slug)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-4 text-xs font-bold hover:border-primary/60"
          >
            <Star className={`h-4 w-4 ${fav ? 'fill-primary text-primary' : ''}`} />
            {fav ? 'Following League' : 'Follow League'}
          </button>
        </div>

        {/* Show Admin-assigned broadcasters for this league ONLY if any exist */}
        {detail.channels.length > 0 && (
          <div className="bento-tile p-4">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              <Tv className="h-4 w-4 text-primary" />
              Assigned Match Broadcast Channels
            </div>
            <HorizontalScroller ariaLabel="Assigned league broadcast channels">
              <div className="flex w-max gap-2 pb-1 pr-3">
                {detail.channels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      playChannel(ch);
                      navigate(`/tv/channel/${ch.id}`);
                    }}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/60"
                  >
                    {ch.logo ? (
                      <img src={ch.logo} alt={ch.name} referrerPolicy="no-referrer" className="h-4 w-4 object-contain" />
                    ) : (
                      <Play className="h-3.5 w-3.5 text-primary" />
                    )}
                    {ch.name.replace(' p13', '')}
                  </button>
                ))}
              </div>
            </HorizontalScroller>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-3 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-extrabold">Fixtures &amp; Results ({filteredMatches.length})</h2>
              <HorizontalScroller ariaLabel="Fixture status tabs" showArrows={false}>
                <div className="flex w-max items-center gap-1">
                  {(['all', 'live', 'upcoming', 'finished'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setMatchTab(tab)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold capitalize transition ${
                        matchTab === tab
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </HorizontalScroller>
            </div>
            <div className="space-y-2">
              {filteredMatches.length > 0 ? (
                filteredMatches.map((m) => <MatchCard key={m.id} match={m} />)
              ) : (
                <div className="bento-tile p-6 text-center text-xs text-muted-foreground">
                  No fixtures in this filter for {lg?.name || slug}.
                </div>
              )}
            </div>
          </div>
          <div className="min-w-0 space-y-3 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-extrabold">Standings</h2>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-primary" />
                <select
                  aria-label="Select league standings season"
                  value={season}
                  onChange={(e) => setSeason(e.target.value)}
                  className="min-h-[34px] appearance-none rounded-xl border border-border bg-surface-2 pl-8 pr-7 text-xs font-bold text-foreground focus:border-primary focus:outline-none"
                >
                  {seasonOptions.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              </div>
            </div>
            {tableLoading ? (
              <div className="bento-tile h-64 animate-pulse" />
            ) : (
              <StandingsTable rows={detail.table} leagueSlug={detail.league?.slug || slug} />
            )}
          </div>
        </div>
      </div>
    );
  }

  const filtered = leagues.filter((l) => {
    const matchesCountry = !countryParam || (l.country || '').toLowerCase() === countryParam.toLowerCase();
    const matchesText =
      !filter.trim() ||
      l.name.toLowerCase().includes(filter.toLowerCase()) ||
      l.country.toLowerCase().includes(filter.toLowerCase());
    return matchesCountry && matchesText;
  });

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-xl font-extrabold sm:text-2xl">
            {countryParam ? `${countryParam} Competitions` : `Competitions & Cups (${leagues.length})`}
          </h1>
        </div>
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search league or country..."
          className="min-h-[40px] w-full rounded-xl border border-border bg-surface px-3.5 text-xs focus:border-primary focus:outline-none sm:w-64"
        />
      </div>

      {/* Horizontal Drag-Scrollable Countries & Regions Bar */}
      <HorizontalScroller ariaLabel="Filter competitions by country" scrollStep={260}>
        <div className="flex w-max items-center gap-2 pb-1.5 pr-4">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
              !countryParam
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border/70 bg-surface-2 text-muted-foreground hover:text-foreground'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            All Countries
          </button>
          {countries.map((c) => {
            const active = countryParam.toLowerCase() === c.country.toLowerCase();
            return (
              <button
                key={c.country}
                type="button"
                onClick={() => setSearchParams({ country: c.country })}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
                  active
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border/70 bg-surface-2 text-foreground hover:border-primary/50'
                }`}
              >
                {c.flag ? (
                  <img
                    src={c.flag}
                    alt={c.country}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-3.5 w-5 rounded-[2px] object-cover"
                  />
                ) : (
                  <Globe className="h-3.5 w-3.5 text-[#3B82F6]" />
                )}
                <span>{c.country}</span>
                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">{c.fixtures}</span>
              </button>
            );
          })}
        </div>
      </HorizontalScroller>

      {/* League Cards with Real Logos & Flags */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((lg) => (
          <Link
            key={lg.slug}
            to={`/leagues/${lg.slug}`}
            className="bento-tile flex items-center justify-between gap-3 p-4 transition hover:border-primary/50"
          >
            <div className="flex min-w-0 items-center gap-3">
              {lg.logo ? (
                <div className="crest-plate grid h-10 w-10 shrink-0 place-items-center rounded-xl p-1.5">
                  <img
                    src={lg.logo}
                    alt={lg.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="logo-3d h-full w-full object-contain"
                  />
                </div>
              ) : (
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-surface-2 font-heading text-[11px] font-bold"
                  style={{ borderColor: `${lg.color}55`, color: lg.color || '#22C55E' }}
                >
                  {lg.code || 'INT'}
                </span>
              )}
              <div className="min-w-0">
                <h2 className="truncate font-heading text-sm font-extrabold">{lg.name}</h2>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  {lg.flag && (
                    <img
                      src={lg.flag}
                      alt={lg.country}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-3 w-4 rounded-[2px] object-cover"
                    />
                  )}
                  <span className="truncate">{lg.country}</span>
                  <span>·</span>
                  <span className="shrink-0 tabular-nums">{lg.matchCount || 0} fixtures</span>
                </div>
              </div>
            </div>
            {(lg.liveCount || 0) > 0 && (
              <span className="shrink-0 rounded bg-[#EF4444]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-red-700 dark:text-[#EF4444] tabular-nums">
                {lg.liveCount} LIVE
              </span>
            )}
          </Link>
        ))}
      </div>

      {/* Country Fixtures Section when a Country is selected */}
      {countryDetail && countryDetail.matches.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            {countryDetail.flag && (
              <img src={countryDetail.flag} alt={countryDetail.country} className="h-4 w-6 rounded-[2px] object-cover" />
            )}
            <h2 className="font-heading text-lg font-extrabold">
              {countryDetail.country} Matches ({countryDetail.matches.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {countryDetail.matches.slice(0, 24).map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
