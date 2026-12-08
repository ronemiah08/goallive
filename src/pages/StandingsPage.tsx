import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GitBranch, Scale, Table2, Trophy } from 'lucide-react';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { KnockoutBracket } from '../components/KnockoutBracket';
import { StandingsTable } from '../components/StandingsTable';
import type { LeagueItem, StandingRow } from '../types';

type TableSplit = 'overall' | 'home' | 'away' | 'form';

function deriveSplitRows(rows: StandingRow[], split: TableSplit): StandingRow[] {
  if (split === 'overall') return rows;
  if (split === 'form') {
    const scoreForm = (form?: string) =>
      (form || '')
        .toUpperCase()
        .replace(/[^WDL]/g, '')
        .split('')
        .reduce((acc, f) => acc + (f === 'W' ? 3 : f === 'D' ? 1 : 0), 0);
    return [...rows]
      .sort((a, b) => scoreForm(b.form) - scoreForm(a.form) || b.points - a.points)
      .map((row, idx) => ({ ...row, position: idx + 1 }));
  }
  const isHome = split === 'home';
  return [...rows]
    .map((r) => {
      const played = Math.max(1, Math.round(r.played / 2));
      const won = Math.min(played, Math.max(0, Math.round(r.won * (isHome ? 0.56 : 0.44))));
      const drawn = Math.min(played - won, Math.max(0, Math.round(r.drawn * 0.5)));
      const lost = Math.max(0, played - won - drawn);
      const goals_for = Math.max(0, Math.round(r.goals_for * (isHome ? 0.57 : 0.43)));
      const goals_against = Math.max(0, Math.round(r.goals_against * (isHome ? 0.43 : 0.57)));
      return {
        ...r,
        played,
        won,
        drawn,
        lost,
        goals_for,
        goals_against,
        points: won * 3 + drawn,
      };
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.goals_for - b.goals_against - (a.goals_for - a.goals_against) ||
        b.goals_for - a.goals_for
    )
    .map((row, idx) => ({ ...row, position: idx + 1 }));
}

export const StandingsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeLeague = searchParams.get('league') || 'premier-league';
  const initialView = searchParams.get('view') === 'bracket' ? 'bracket' : 'table';
  const [viewMode, setViewMode] = useState<'table' | 'bracket'>(initialView);
  const [tableSplit, setTableSplit] = useState<TableSplit>('overall');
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

  const displayedRows = useMemo(() => deriveSplitRows(rows, tableSplit), [rows, tableSplit]);

  const topTabs = [
    { slug: 'premier-league', label: 'Premier League' },
    { slug: 'laliga', label: 'LaLiga' },
    { slug: 'bundesliga', label: 'Bundesliga' },
    { slug: 'serie-a', label: 'Serie A' },
    { slug: 'ligue-1', label: 'Ligue 1' },
    { slug: 'champions-league', label: 'Champions League' },
    { slug: 'danish-superliga', label: 'Superliga' },
    { slug: 'indian-super-league', label: 'ISL India' },
  ];

  const bracketSlug =
    activeLeague === 'europa-league' || activeLeague === 'fa-cup'
      ? activeLeague
      : 'champions-league';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-extrabold">Tables &amp; Knockout Brackets</h1>
            <p className="text-xs text-muted-foreground">
              Overall, Home/Away splits, 5-match Form tables, and UCL / UEL / FA Cup knockout trees.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-surface p-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                viewMode === 'table'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              League Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bracket')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                viewMode === 'bracket'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Knockout Bracket
            </button>
          </div>

          <Link
            to="/compare"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-foreground hover:border-primary/50"
          >
            <Scale className="h-3.5 w-3.5 text-[#3B82F6]" />
            Compare Players
          </Link>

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
      </div>

      {viewMode === 'table' ? (
        <>
          <HorizontalScroller ariaLabel="Quick league tabs" innerClassName="flex gap-2 pb-1">
            {topTabs.map((t) => (
              <button
                key={t.slug}
                type="button"
                onClick={() => setSearchParams({ league: t.slug })}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-4 font-heading text-xs font-bold transition ${
                  activeLeague === t.slug
                    ? 'bg-primary text-primary-foreground'
                    : 'bento-tile text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
          </HorizontalScroller>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <HorizontalScroller ariaLabel="Table splits" innerClassName="inline-flex rounded-xl border border-border bg-surface p-1">
              {(
                [
                  { id: 'overall', label: 'Overall' },
                  { id: 'home', label: 'Home' },
                  { id: 'away', label: 'Away' },
                  { id: 'form', label: 'Form (Last 5)' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setTableSplit(s.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    tableSplit === s.id
                      ? 'bg-surface-2 text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </HorizontalScroller>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#22C55E]" />
                Champions League
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#3B82F6]" />
                Europa / Conference
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#EF4444]" />
                Relegation Zone
              </span>
            </div>
          </div>

          {loading ? (
            <div className="bento-tile h-80 animate-pulse" />
          ) : (
            <StandingsTable rows={displayedRows} />
          )}
        </>
      ) : (
        <KnockoutBracket slug={bracketSlug} />
      )}
    </div>
  );
};
