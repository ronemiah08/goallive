import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Globe,
  Play,
  Radio,
  Search,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Tv,
  User,
  Users,
  X,
} from 'lucide-react';
import { FootballBallIcon, FootballLoader } from '../components/GlobalLoader';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, TvChannel } from '../types';
import { getChannelMonogram } from '../utils';

interface FullSearchState {
  trending?: boolean;
  matches: MatchItem[];
  leagues: LeagueItem[];
  teams: Array<{
    id: string;
    name: string;
    short: string;
    logo?: string;
    color?: string;
    country?: string;
    country_flag?: string;
    league_name?: string;
    liveCount?: number;
  }>;
  players: Array<{
    id: string;
    name: string;
    photo?: string;
    team?: string;
    team_name?: string;
    team_logo?: string;
    position?: string;
    nationality?: string;
    nationality_flag?: string;
    goals?: number;
  }>;
  channels: TvChannel[];
}

type FullSearchTab = 'all' | 'teams' | 'players' | 'matches' | 'leagues' | 'channels';

export const SearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [q, setQ] = useState(() => searchParams.get('q') || '');
  const [tab, setTab] = useState<FullSearchTab>('all');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { playChannel } = useTvPlayer();
  const [results, setResults] = useState<FullSearchState>({
    matches: [],
    leagues: [],
    teams: [],
    players: [],
    channels: [],
  });

  useEffect(() => {
    const paramQ = searchParams.get('q') || '';
    if (paramQ !== q) setQ(paramQ);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();
    const run = async (showLoad: boolean) => {
      if (showLoad) setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal });
        if (res.ok && active) {
          setResults(await res.json());
        }
      } catch {
        // Ignore abort
      } finally {
        if (active && showLoad) setLoading(false);
      }
    };

    const timer = window.setTimeout(() => void run(true), q.trim() ? 110 : 10);
    const refresh = window.setInterval(() => void run(false), 15_000);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearInterval(refresh);
      ctrl.abort();
    };
  }, [q]);

  const handleInput = (val: string) => {
    setQ(val);
    if (val.trim()) setSearchParams({ q: val }, { replace: true });
    else setSearchParams({}, { replace: true });
  };

  const totalCount =
    results.teams.length +
    results.players.length +
    results.matches.length +
    results.leagues.length +
    results.channels.length;

  const tabs: Array<{ id: FullSearchTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'all', label: 'All', count: totalCount, icon: Sparkles },
    { id: 'teams', label: 'Clubs', count: results.teams.length, icon: Shield },
    { id: 'players', label: 'Players', count: results.players.length, icon: Users },
    { id: 'matches', label: 'Matches', count: results.matches.length, icon: Calendar },
    { id: 'leagues', label: 'Leagues', count: results.leagues.length, icon: Trophy },
    { id: 'channels', label: 'Live TV', count: results.channels.length, icon: Tv },
  ];

  return (
    <div className="space-y-5">
      <div className="bento-tile space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-primary" />
            <h1 className="font-heading text-lg font-extrabold sm:text-2xl">Advanced Real-Time Search</h1>
          </div>
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">
            {totalCount} live results
          </span>
        </div>

        <div className="relative">
          {loading ? (
            <div className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2">
              <FootballBallIcon className="h-4 w-4" />
            </div>
          ) : (
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
          )}
          <input
            type="search"
            autoFocus
            value={q}
            onChange={(e) => handleInput(e.target.value)}
            placeholder="Type 1 letter or full name (A, Arsenal, Messi, Barcelona, Champions League, Sky)..."
            className="min-h-[48px] w-full rounded-xl border border-border bg-background pl-10 pr-10 text-sm focus:border-primary focus:outline-none"
          />
          {q && (
            <button
              type="button"
              onClick={() => handleInput('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <HorizontalScroller ariaLabel="Search result categories" innerClassName="flex items-center gap-1.5 pb-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-extrabold transition ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">({t.count})</span>
              </button>
            );
          })}
        </HorizontalScroller>
      </div>

      {loading && totalCount === 0 ? (
        <div className="bento-tile p-10">
          <FootballLoader size="md" label="Searching live football & TV data..." />
        </div>
      ) : totalCount === 0 ? (
        <div className="bento-tile p-8 text-center text-sm text-muted-foreground">
          No live matches, clubs, players, or channels matched &ldquo;{q}&rdquo;. Try another search term.
        </div>
      ) : (
        <div className="space-y-6">
          {(tab === 'all' || tab === 'teams') && results.teams.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-heading text-base font-extrabold">Clubs ({results.teams.length})</h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {results.teams.map((t) => (
                  <Link
                    key={t.id}
                    to={`/teams/${encodeURIComponent(t.id)}`}
                    className="bento-tile flex items-center justify-between gap-3 p-3 hover:border-primary/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <TeamCrest name={t.name} short={t.short} logo={t.logo} color={t.color} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate font-heading text-sm font-extrabold">{t.name}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          {t.country_flag && (
                            <img
                              src={t.country_flag}
                              alt={t.country || ''}
                              referrerPolicy="no-referrer"
                              className="h-3 w-4 rounded-[2px] object-cover"
                            />
                          )}
                          <span className="truncate">{t.league_name || t.country}</span>
                        </div>
                      </div>
                    </div>
                    {(t.liveCount || 0) > 0 && (
                      <span className="rounded bg-live/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-live">
                        LIVE
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(tab === 'all' || tab === 'players') && results.players.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-heading text-base font-extrabold">Players ({results.players.length})</h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {results.players.map((p) => (
                  <Link
                    key={p.id}
                    to={`/players/${encodeURIComponent(p.id)}`}
                    className="bento-tile flex items-center justify-between gap-3 p-3 hover:border-primary/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-border bg-surface-2">
                        {p.photo ? (
                          <img
                            src={p.photo}
                            alt={p.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover object-top"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center text-muted-foreground">
                            <User className="h-5 w-5" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-heading text-sm font-extrabold">{p.name}</span>
                          {p.nationality_flag && (
                            <img
                              src={p.nationality_flag}
                              alt={p.nationality || ''}
                              referrerPolicy="no-referrer"
                              className="h-3 w-4 shrink-0 rounded-[2px] object-cover"
                            />
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          {p.team_logo && (
                            <img
                              src={p.team_logo}
                              alt={p.team_name || p.team || ''}
                              referrerPolicy="no-referrer"
                              className="h-3.5 w-3.5 shrink-0 object-contain"
                            />
                          )}
                          <span className="truncate">
                            {p.team_name || p.team} {p.position ? `· ${p.position}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                    {(p.goals || 0) > 0 && (
                      <span className="rounded bg-primary/15 px-2 py-0.5 font-mono text-xs font-extrabold text-primary tabular-nums">
                        {p.goals}G
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(tab === 'all' || tab === 'matches') && results.matches.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-heading text-base font-extrabold">Matches ({results.matches.length})</h2>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {results.matches.map((m) => (
                  <MatchCard key={m.id} match={m} />
                ))}
              </div>
            </section>
          )}

          {(tab === 'all' || tab === 'leagues') && results.leagues.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-heading text-base font-extrabold">Competitions ({results.leagues.length})</h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {results.leagues.map((l) => (
                  <Link
                    key={l.slug}
                    to={`/leagues/${l.slug}`}
                    className="bento-tile flex items-center gap-3 p-3 hover:border-primary/50"
                  >
                    <div className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2 p-1">
                      {l.logo ? (
                        <img src={l.logo} alt={l.name} referrerPolicy="no-referrer" className="h-full w-full object-contain" />
                      ) : (
                        <Globe className="h-4 w-4 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-heading text-sm font-bold">{l.name}</div>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {l.flag && (
                          <img src={l.flag} alt={l.country} referrerPolicy="no-referrer" className="h-3 w-4 rounded-[2px] object-cover" />
                        )}
                        <span className="truncate">{l.country}</span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(tab === 'all' || tab === 'channels') && results.channels.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-heading text-base font-extrabold">Live TV Channels ({results.channels.length})</h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {results.channels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      playChannel(ch);
                      navigate(`/tv/channel/${ch.id}`);
                    }}
                    className="bento-tile flex items-center justify-between gap-3 p-3 text-left hover:border-primary/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2 p-1">
                        {ch.logo ? (
                          <img src={ch.logo} alt={ch.name} referrerPolicy="no-referrer" className="h-full w-full object-contain" />
                        ) : (
                          <span className="font-heading text-[10px] font-extrabold text-primary">
                            {getChannelMonogram(ch.name)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-heading text-sm font-bold">{ch.name.replace(' p13', '')}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {ch.category} · {ch.group}
                        </div>
                      </div>
                    </div>
                    <Play className="h-4 w-4 shrink-0 text-primary" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};

export const FavoritesPage: React.FC = () => {
  const { favorites, toggleFavorite } = useApp();
  const navigate = useNavigate();
  const { playChannel } = useTvPlayer();
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [channels, setChannels] = useState<TvChannel[]>([]);

  useEffect(() => {
    if (favorites.matches.length) {
      fetch('/api/matches?limit=500')
        .then((r) => r.json())
        .then((d) => setMatches((d.matches || []).filter((m: MatchItem) => favorites.matches.includes(m.id))))
        .catch(() => {});
    } else {
      setMatches([]);
    }
  }, [favorites.matches]);

  useEffect(() => {
    if (favorites.channels.length) {
      Promise.all(
        favorites.channels.map((id) =>
          fetch(`/api/tv/channels/${encodeURIComponent(id)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => d?.channel || null)
        )
      ).then((items) => setChannels(items.filter(Boolean)));
    } else {
      setChannels([]);
    }
  }, [favorites.channels]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Star className="h-5 w-5 text-primary" />
        <h1 className="font-heading text-2xl font-extrabold">Saved Favorites</h1>
      </div>

      <section className="space-y-3">
        <h2 className="font-heading text-base font-extrabold">Favorite Live TV Channels ({channels.length})</h2>
        {channels.length ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {channels.map((ch) => (
              <div key={ch.id} className="bento-tile flex items-center justify-between p-3.5">
                <button
                  type="button"
                  onClick={() => {
                    playChannel(ch);
                    navigate(`/tv/channel/${ch.id}`);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <Tv className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate font-heading text-sm font-bold">{ch.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleFavorite('channels', ch.id)}
                  className="text-xs font-semibold text-muted-foreground hover:text-live"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="bento-tile p-4 text-xs text-muted-foreground">
            Tap the star icon on any Live TV channel to pin it here.
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-base font-extrabold">Followed Matches ({matches.length})</h2>
        {matches.length ? (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {matches.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
        ) : (
          <div className="bento-tile p-4 text-xs text-muted-foreground">
            Star any fixture to track live updates in one place.
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-base font-extrabold">Followed Leagues ({favorites.leagues.length})</h2>
        <div className="flex flex-wrap gap-2">
          {favorites.leagues.map((slug) => (
            <Link
              key={slug}
              to={`/leagues/${slug}`}
              className="bento-tile px-3.5 py-2 font-heading text-xs font-bold hover:border-primary/50"
            >
              {slug}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
};
