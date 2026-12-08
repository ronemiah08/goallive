import React, { useEffect, useState } from 'react';
import { Radio, Search } from 'lucide-react';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import type { LeagueItem, MatchItem } from '../types';

interface MatchesPageProps {
  defaultStatus?: 'all' | 'live' | 'upcoming' | 'finished';
  title?: string;
}

export const MatchesPage: React.FC<MatchesPageProps> = ({
  defaultStatus = 'all',
  title = 'Fixtures & Live Scores',
}) => {
  const [status, setStatus] = useState<'all' | 'live' | 'upcoming' | 'finished'>(defaultStatus);
  const [league, setLeague] = useState('all');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [leagues, setLeagues] = useState<LeagueItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setStatus(defaultStatus);
  }, [defaultStatus]);

  useEffect(() => {
    void fetch('/api/leagues')
      .then((r) => r.json())
      .then((d) => setLeagues(d.leagues || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ status, league, limit: '160' });
        if (query.trim()) params.set('q', query.trim());
        const res = await fetch(`/api/matches?${params.toString()}`);
        const d = await res.json();
        if (active) setMatches(d.matches || []);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(() => void load(), status === 'live' ? 15_000 : 45_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [status, league, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {status === 'live' && <Radio className="h-5 w-5 text-live" />}
          <h1 className="font-heading text-xl font-extrabold sm:text-2xl">{title}</h1>
        </div>
        <span className="text-xs font-semibold text-muted-foreground tabular-nums">{matches.length} fixtures</span>
      </div>

      {/* Filters */}
      <div className="bento-tile flex flex-col gap-3 p-3 sm:p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <HorizontalScroller ariaLabel="Match status filters" innerClassName="flex items-center gap-1.5 pb-1">
          {(['all', 'live', 'upcoming', 'finished'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatus(tab)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 font-heading text-xs font-bold capitalize transition ${
                status === tab
                  ? 'bg-primary text-primary-foreground'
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
        <div className="space-y-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="bento-tile h-16 animate-pulse" />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <div className="bento-tile p-8 text-center text-sm text-muted-foreground">
          No matches matched your current filter. Try switching to All or clearing the search box.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {matches.map((m) => (
            <MatchCard key={m.id} match={m} />
          ))}
        </div>
      )}
    </div>
  );
};
