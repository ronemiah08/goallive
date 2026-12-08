import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { StandingsTable } from '../components/StandingsTable';
import type { LeagueItem, StandingRow } from '../types';

export const StandingsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeLeague = searchParams.get('league') || 'premier-league';
  const [leagues, setLeagues] = useState<LeagueItem[]>([]);
  const [rows, setRows] = useState<StandingRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/leagues')
      .then((r) => r.json())
      .then((d) => setLeagues(d.leagues || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/standings?league=${encodeURIComponent(activeLeague)}`)
      .then((r) => r.json())
      .then((d) => setRows(d.rows || []))
      .finally(() => setLoading(false));
  }, [activeLeague]);

  const topTabs = [
    { slug: 'premier-league', label: 'Premier League' },
    { slug: 'laliga', label: 'LaLiga' },
    { slug: 'bundesliga', label: 'Bundesliga' },
    { slug: 'serie-a', label: 'Serie A' },
    { slug: 'ligue-1', label: 'Ligue 1' },
    { slug: 'danish-superliga', label: 'Superliga' },
    { slug: 'indian-super-league', label: 'ISL India' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-2xl font-extrabold">League Standings</h1>
        </div>
        <select
          value={activeLeague}
          onChange={(e) => setSearchParams({ league: e.target.value })}
          aria-label="Select league table"
          className="min-h-[40px] rounded-xl border border-border bg-surface px-3 text-xs font-semibold focus:border-primary focus:outline-none"
        >
          {leagues.map((l) => (
            <option key={l.slug} value={l.slug}>
              {l.name} ({l.country})
            </option>
          ))}
        </select>
      </div>

      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {topTabs.map((t) => (
          <button
            key={t.slug}
            type="button"
            onClick={() => setSearchParams({ league: t.slug })}
            className={`min-h-[38px] shrink-0 rounded-xl px-4 font-heading text-xs font-bold transition ${
              activeLeague === t.slug
                ? 'bg-primary text-primary-foreground'
                : 'bento-tile text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? <div className="bento-tile h-80 animate-pulse" /> : <StandingsTable rows={rows} />}
    </div>
  );
};
