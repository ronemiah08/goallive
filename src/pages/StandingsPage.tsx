import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calendar, ChevronDown, GitBranch, Table2, Trophy } from 'lucide-react';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { KnockoutBracket } from '../components/KnockoutBracket';
import { StandingsTable } from '../components/StandingsTable';
import type { LeagueItem, StandingRow } from '../types';

type TableSplit = 'overall' | 'home' | 'away' | 'form';

interface SeasonOption {
  value: string;
  label: string;
}

const DEFAULT_SEASONS: SeasonOption[] = [
  { value: 'current', label: 'Current (2026/27)' },
  { value: '2025', label: '2025/26' },
  { value: '2024', label: '2024/25' },
  { value: '2023', label: '2023/24' },
  { value: '2022', label: '2022/23' },
];

const BRACKET_COMPETITIONS = new Set([
  'champions-league',
  'europa-league',
  'conference-league',
  'nations-league',
  'uefa-euro',
  'fa-cup',
  'efl-cup',
  'copa-del-rey',
  'dfb-pokal',
  'coppa-italia',
  'coupe-de-france',
  'knvb-beker',
  'taca-de-portugal',
  'world-cup',
  'club-world-cup',
  'copa-america',
  'afcon',
  'asian-cup',
  'copa-libertadores',
  'copa-sudamericana',
  'concacaf-champions',
  'afc-champions-league',
  'caf-champions-league',
]);

function deriveGroupSplit(rows: StandingRow[], split: TableSplit): StandingRow[] {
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

function deriveSplitRows(rows: StandingRow[], split: TableSplit): StandingRow[] {
  if (split === 'overall') return rows;
  const groups = new Map<string, StandingRow[]>();
  for (const r of rows) {
    const gKey = (r.group_name || '').trim();
    if (!groups.has(gKey)) groups.set(gKey, []);
    groups.get(gKey)!.push(r);
  }
  const out: StandingRow[] = [];
  for (const list of groups.values()) {
    out.push(...deriveGroupSplit(list, split));
  }
  return out;
}

export const StandingsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeLeague = searchParams.get('league') || 'premier-league';
  const activeSeason = searchParams.get('season') || 'current';
  const viewMode: 'table' | 'bracket' = searchParams.get('view') === 'bracket' ? 'bracket' : 'table';
  const [tableSplit, setTableSplit] = useState<TableSplit>('overall');
  const [leagues, setLeagues] = useState<LeagueItem[]>([]);
  const [rows, setRows] = useState<StandingRow[]>([]);
  const [availableSeasons, setAvailableSeasons] = useState<SeasonOption[]>(DEFAULT_SEASONS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/leagues')
      .then((r) => r.json())
      .then((d) => setLeagues(d.leagues || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (viewMode !== 'table') return;
    let mounted = true;
    setLoading(true);
    fetch(
      `/api/standings?league=${encodeURIComponent(activeLeague)}&season=${encodeURIComponent(activeSeason)}`
    )
      .then((r) => r.json())
      .then((d) => {
        if (!mounted) return;
        setRows(d.rows || []);
        if (Array.isArray(d.availableSeasons) && d.availableSeasons.length > 0) {
          setAvailableSeasons(d.availableSeasons);
        }
      })
      .catch(() => {
        if (mounted) setRows([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeLeague, activeSeason, viewMode]);

  const updateParams = (leagueSlug: string, seasonVal: string, nextView: 'table' | 'bracket' = viewMode) => {
    const next: Record<string, string> = { league: leagueSlug };
    if (seasonVal && seasonVal !== 'current') next.season = seasonVal;
    if (nextView === 'bracket') next.view = 'bracket';
    setSearchParams(next);
  };

  const displayedRows = useMemo(() => deriveSplitRows(rows, tableSplit), [rows, tableSplit]);

  const topTabs = [
    { slug: 'premier-league', label: 'Premier League' },
    { slug: 'laliga', label: 'LaLiga' },
    { slug: 'bundesliga', label: 'Bundesliga' },
    { slug: 'serie-a', label: 'Serie A' },
    { slug: 'ligue-1', label: 'Ligue 1' },
    { slug: 'champions-league', label: 'Champions League' },
    { slug: 'europa-league', label: 'Europa League' },
    { slug: 'conference-league', label: 'Conference League' },
    { slug: 'saudi-pro-league', label: 'Saudi Pro' },
    { slug: 'championship', label: 'Championship' },
    { slug: 'eredivisie', label: 'Eredivisie' },
    { slug: 'primeira-liga', label: 'Liga Portugal' },
    { slug: 'super-lig', label: 'Süper Lig' },
    { slug: 'mls', label: 'MLS' },
    { slug: 'brasileirao', label: 'Brasileirão' },
    { slug: 'liga-mx', label: 'Liga MX' },
    { slug: 'afc-champions-league', label: 'AFC CL' },
    { slug: 'j1-league', label: 'J1 League' },
    { slug: 'indian-super-league', label: 'ISL India' },
    { slug: 'scottish-premiership', label: 'Scotland' },
  ];

  const bracketSlug = BRACKET_COMPETITIONS.has(activeLeague) ? activeLeague : 'champions-league';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-extrabold sm:text-2xl">Tables &amp; Knockout Brackets</h1>
            <p className="text-xs text-muted-foreground">
              Dynamic league-specific standings, qualification rules &amp; interactive global tournament roadmaps.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-surface p-1">
            <button
              type="button"
              onClick={() => updateParams(activeLeague, activeSeason, 'table')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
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
              onClick={() => updateParams(activeLeague, activeSeason, 'bracket')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
                viewMode === 'bracket'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Knockout Bracket
            </button>
          </div>

          {viewMode === 'table' && (
            <>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-primary" />
                <select
                  value={activeSeason}
                  onChange={(e) => updateParams(activeLeague, e.target.value, 'table')}
                  aria-label="Select standings season"
                  className="min-h-[40px] appearance-none rounded-xl border border-border bg-surface pl-8 pr-8 text-xs font-bold text-foreground focus:border-primary focus:outline-none"
                >
                  {availableSeasons.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              </div>

              <select
                value={activeLeague}
                onChange={(e) => updateParams(e.target.value, activeSeason, 'table')}
                aria-label="Select league table"
                className="min-h-[40px] max-w-[230px] rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground focus:border-primary focus:outline-none"
              >
                {leagues.map((l) => (
                  <option key={l.slug} value={l.slug}>
                    {l.name} ({l.country})
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      {viewMode === 'table' ? (
        <>
          <HorizontalScroller ariaLabel="Quick league tabs" innerClassName="flex gap-2 pb-1">
            {topTabs.map((t) => (
              <button
                key={t.slug}
                type="button"
                onClick={() => updateParams(t.slug, activeSeason, 'table')}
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
            <HorizontalScroller
              ariaLabel="Table splits"
              innerClassName="inline-flex rounded-xl border border-border bg-surface p-1"
            >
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

            {activeSeason !== 'current' && (
              <span className="font-heading text-xs font-semibold text-muted-foreground">
                Archive Season · {availableSeasons.find((s) => s.value === activeSeason)?.label || activeSeason}
              </span>
            )}
          </div>

          {loading ? (
            <div className="bento-tile h-80 animate-pulse" />
          ) : (
            <StandingsTable rows={displayedRows} leagueSlug={activeLeague} />
          )}
        </>
      ) : (
        <KnockoutBracket slug={bracketSlug} />
      )}
    </div>
  );
};
