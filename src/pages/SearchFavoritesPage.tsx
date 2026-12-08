import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Search, Star, Tv } from 'lucide-react';
import { MatchCard } from '../components/MatchCard';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, TvChannel } from '../types';

export const SearchPage: React.FC = () => {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const { playChannel } = useTvPlayer();
  const [results, setResults] = useState<{
    matches: MatchItem[];
    leagues: LeagueItem[];
    teams: any[];
    players: any[];
    channels: TvChannel[];
  }>({ matches: [], leagues: [], teams: [], players: [], channels: [] });

  useEffect(() => {
    if (!q.trim()) {
      setResults({ matches: [], leagues: [], teams: [], players: [], channels: [] });
      return;
    }
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => r.json())
        .then(setResults)
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [q]);

  return (
    <div className="space-y-6">
      <div className="bento-tile p-4 sm:p-5">
        <h1 className="font-heading text-xl font-extrabold">Search GoalLive</h1>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search matches, clubs, competitions, top scorers, or Live TV channels (Sky, TNT, Jio, beIN)..."
            className="min-h-[46px] w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {!q.trim() ? (
        <div className="bento-tile p-8 text-center text-sm text-muted-foreground">
          Type any club, competition, player, or TV channel name to search across live scores and 2,500+ broadcasts.
        </div>
      ) : (
        <div className="space-y-6">
          {results.channels.length > 0 && (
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
                    <div className="min-w-0">
                      <div className="truncate font-heading text-sm font-bold">{ch.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {ch.category} · {ch.group}
                      </div>
                    </div>
                    <Play className="h-4 w-4 shrink-0 text-primary" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.matches.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-heading text-base font-extrabold">Matches ({results.matches.length})</h2>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {results.matches.map((m) => (
                  <MatchCard key={m.id} match={m} />
                ))}
              </div>
            </section>
          )}

          {results.teams.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-heading text-base font-extrabold">Clubs ({results.teams.length})</h2>
              <div className="flex flex-wrap gap-2">
                {results.teams.map((t) => (
                  <Link
                    key={t.id}
                    to={`/teams/${t.id}`}
                    className="bento-tile px-3.5 py-2 font-heading text-xs font-bold hover:border-primary/50"
                  >
                    {t.name}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {results.leagues.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-heading text-base font-extrabold">Competitions ({results.leagues.length})</h2>
              <div className="flex flex-wrap gap-2">
                {results.leagues.map((l) => (
                  <Link
                    key={l.slug}
                    to={`/leagues/${l.slug}`}
                    className="bento-tile px-3.5 py-2 font-heading text-xs font-bold hover:border-primary/50"
                  >
                    {l.name}
                  </Link>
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
