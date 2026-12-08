import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Play, Star, Trophy, Tv } from 'lucide-react';
import { MatchCard } from '../components/MatchCard';
import { StandingsTable } from '../components/StandingsTable';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, StandingRow, TvChannel } from '../types';

export const LeaguesPage: React.FC = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useApp();
  const { playChannel } = useTvPlayer();

  const [leagues, setLeagues] = useState<LeagueItem[]>([]);
  const [detail, setDetail] = useState<{
    league: LeagueItem | null;
    matches: MatchItem[];
    table: StandingRow[];
    channels: TvChannel[];
  } | null>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    fetch('/api/leagues')
      .then((r) => r.json())
      .then((d) => setLeagues(d.leagues || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!slug) {
      setDetail(null);
      return;
    }
    fetch(`/api/leagues/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then(setDetail)
      .catch(() => {});
  }, [slug]);

  if (slug && detail) {
    const lg = detail.league;
    const fav = isFavorite('leagues', slug);
    return (
      <div className="space-y-6">
        <div className="bento-tile flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <Link to="/leagues" className="text-xs font-semibold text-primary hover:underline">
              ← All Competitions
            </Link>
            <h1 className="mt-1 font-heading text-2xl font-extrabold">{lg?.name || slug}</h1>
            <p className="text-xs text-muted-foreground">
              {lg?.country || 'International'} · Season {lg?.season || '2026'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => toggleFavorite('leagues', slug)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-4 text-xs font-bold hover:border-primary/60"
          >
            <Star className={`h-4 w-4 ${fav ? 'fill-primary text-primary' : ''}`} />
            {fav ? 'Following League' : 'Follow League'}
          </button>
        </div>

        {detail.channels.length > 0 && (
          <div className="bento-tile p-4">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              <Tv className="h-4 w-4 text-primary" />
              Broadcasters Showing This Competition
            </div>
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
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
                  <Play className="h-3.5 w-3.5 text-primary" />
                  {ch.name.replace(' p13', '')}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <h2 className="font-heading text-lg font-extrabold">Fixtures &amp; Results ({detail.matches.length})</h2>
            <div className="space-y-2.5">
              {detail.matches.map((m) => (
                <MatchCard key={m.id} match={m} />
              ))}
            </div>
          </div>
          <div className="space-y-3 lg:col-span-6">
            <h2 className="font-heading text-lg font-extrabold">Standings</h2>
            <StandingsTable rows={detail.table} />
          </div>
        </div>
      </div>
    );
  }

  const filtered = leagues.filter(
    (l) => !filter.trim() || l.name.toLowerCase().includes(filter.toLowerCase()) || l.country.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-2xl font-extrabold">Competitions &amp; Cups ({leagues.length})</h1>
        </div>
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search league or country..."
          className="min-h-[40px] w-full rounded-xl border border-border bg-surface px-3.5 text-xs focus:border-primary focus:outline-none sm:w-64"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((lg) => (
          <Link
            key={lg.slug}
            to={`/leagues/${lg.slug}`}
            className="bento-tile flex items-center justify-between gap-3 p-4 transition hover:border-primary/50"
          >
            <div className="min-w-0">
              <h2 className="truncate font-heading text-sm font-extrabold">{lg.name}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {lg.country} · {lg.matchCount || 0} fixtures
              </p>
            </div>
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border bg-surface-2 font-heading text-[11px] font-bold"
              style={{ borderColor: `${lg.color}55`, color: lg.color || '#DFFF00' }}
            >
              {lg.code || 'INT'}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
};
