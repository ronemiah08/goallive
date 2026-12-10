import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { StandingRow } from '../types';
import { resolveLeagueZones } from '../utils/leagueMeta';
import { HorizontalScroller } from './HorizontalScroller';
import { TeamCrest } from './TeamCrest';

interface StandingsTableProps {
  rows: StandingRow[];
  leagueSlug?: string;
  compact?: boolean;
}

const SingleStandingGroupTable: React.FC<{
  rows: StandingRow[];
  leagueSlug?: string;
  compact: boolean;
  groupHeading?: string;
}> = ({ rows, leagueSlug, compact, groupHeading }) => {
  const { getRowZone, legend } = useMemo(() => resolveLeagueZones(rows, leagueSlug), [rows, leagueSlug]);

  return (
    <div className="bento-tile overflow-hidden">
      {groupHeading && (
        <div className="flex items-center justify-between border-b border-border/60 bg-surface-2/50 px-4 py-2.5">
          <h3 className="font-heading text-xs font-extrabold tracking-wide text-foreground sm:text-sm">
            {groupHeading}
          </h3>
          <span className="font-mono text-[11px] font-semibold text-muted-foreground tabular-nums">
            {rows.length} teams
          </span>
        </div>
      )}

      <HorizontalScroller ariaLabel={groupHeading ? `${groupHeading} standings table` : 'League standings table'}>
        <table className={`w-full text-left text-xs sm:text-sm ${compact ? 'min-w-[300px]' : 'min-w-[540px]'}`}>
          <thead className="border-b border-border/70 bg-surface-2/60 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="py-2.5 pl-3 pr-2">#</th>
              <th className="py-2.5 pr-3">Club</th>
              <th className="px-2 py-2.5 text-center tabular-nums">P</th>
              {!compact && <th className="px-2 py-2.5 text-center tabular-nums">W</th>}
              {!compact && <th className="px-2 py-2.5 text-center tabular-nums">D</th>}
              {!compact && <th className="px-2 py-2.5 text-center tabular-nums">L</th>}
              <th className="px-2 py-2.5 text-center tabular-nums">GD</th>
              <th className="py-2.5 pl-2 pr-3 text-right tabular-nums">Pts</th>
              {!compact && <th className="py-2.5 pr-4 text-right">Form</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {rows.map((r) => {
              const gd = r.goals_for - r.goals_against;
              const zone = getRowZone(r);
              const teamSlug = encodeURIComponent(
                r.team_name
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/(^-|-$)/g, '')
              );
              const formChars = (r.form || '').toUpperCase().replace(/[^WDL]/g, '').split('').slice(-5);

              return (
                <tr
                  key={`${r.group_name || 'all'}-${r.position}-${r.team_name}`}
                  className="group/row transition-colors hover:bg-surface-2/70"
                >
                  <td className="py-2.5 pl-3 pr-2">
                    <div className="group/pos relative inline-flex items-center">
                      <span
                        title={zone ? zone.label : `Rank #${r.position}`}
                        className={`inline-flex h-6 w-6 cursor-default items-center justify-center rounded-lg font-heading text-xs font-extrabold tabular-nums transition ${
                          zone ? zone.badgeClass : 'text-muted-foreground'
                        }`}
                      >
                        {r.position}
                      </span>
                      {zone && (
                        <span
                          role="tooltip"
                          className="pointer-events-none absolute left-8 top-1/2 z-30 hidden -translate-y-1/2 whitespace-nowrap rounded-lg border border-border/90 bg-popover/95 px-2.5 py-1 text-[11px] font-bold text-popover-foreground shadow-xl backdrop-blur-md group-hover/pos:inline-flex"
                        >
                          <span className={`mr-1.5 inline-block h-2 w-2 self-center rounded-full ${zone.dotClass}`} />
                          {zone.label}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="max-w-[165px] py-2.5 pr-3 sm:max-w-[230px]">
                    <Link to={`/teams/${teamSlug}`} className="flex items-center gap-2.5 hover:text-primary">
                      <TeamCrest
                        name={r.team_name}
                        short={r.team_short}
                        logo={r.team_logo}
                        fallbackLogos={r.team_logos}
                        color={r.team_color}
                        size="xs"
                      />
                      <span className="truncate font-heading font-semibold text-foreground">{r.team_name}</span>
                    </Link>
                  </td>
                  <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">{r.played}</td>
                  {!compact && <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">{r.won}</td>}
                  {!compact && <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">{r.drawn}</td>}
                  {!compact && <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">{r.lost}</td>}
                  <td
                    className={`px-2 py-2.5 text-center font-semibold tabular-nums ${
                      gd > 0 ? 'text-emerald-700 dark:text-emerald-400' : gd < 0 ? 'text-live' : 'text-muted-foreground'
                    }`}
                  >
                    {gd > 0 ? `+${gd}` : gd}
                  </td>
                  <td className="py-2.5 pl-2 pr-3 text-right font-heading font-extrabold tabular-nums text-foreground">
                    {r.points}
                  </td>
                  {!compact && (
                    <td className="py-2.5 pr-4 text-right">
                      {formChars.length > 0 ? (
                        <div className="inline-flex items-center gap-1">
                          {formChars.map((f, idx) => (
                            <span
                              key={idx}
                              className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-extrabold ${
                                f === 'W'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#22C55E]'
                                  : f === 'D'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                  : 'bg-red-500/15 text-red-700 dark:text-[#EF4444]'
                              }`}
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/60">—</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </HorizontalScroller>

      {/* Dynamic League-Specific Qualification & Relegation Legend */}
      {!compact && legend.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-surface-2/35 px-4 py-3 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {legend.map((item) => (
              <span key={`${item.range}-${item.label}`} className="inline-flex items-center gap-1.5 font-semibold">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${item.swatchClass}`} />
                <span className="tabular-nums">{item.range}</span>
                <span aria-hidden="true">·</span>
                <span>{item.label}</span>
              </span>
            ))}
          </div>
          <span className="text-[10px] font-medium opacity-75">Tap or hover rank badges for zone rules</span>
        </div>
      )}
    </div>
  );
};

export const StandingsTable: React.FC<StandingsTableProps> = ({ rows, leagueSlug, compact = false }) => {
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');

  const grouped = useMemo(() => {
    const map = new Map<string, StandingRow[]>();
    for (const r of rows) {
      const key = (r.group_name || '').trim();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    const entries = Array.from(map.entries()).map(([name, list]) => ({
      name,
      rows: [...list].sort((a, b) => a.position - b.position),
    }));
    const hasNamedGroups = entries.length > 1 && entries.some((e) => e.name.length > 0);
    return { entries, hasNamedGroups };
  }, [rows]);

  if (!rows.length) {
    return (
      <div className="bento-tile p-6 text-center text-sm text-muted-foreground">
        Standings will appear once matchday results are available for this competition.
      </div>
    );
  }

  const effectiveSlug = leagueSlug || rows[0]?.league_slug;

  if (!grouped.hasNamedGroups || compact) {
    return (
      <SingleStandingGroupTable
        rows={grouped.entries[0]?.rows || rows}
        leagueSlug={effectiveSlug}
        compact={compact}
      />
    );
  }

  const visibleGroups =
    selectedGroup === 'ALL'
      ? grouped.entries
      : grouped.entries.filter((g) => g.name === selectedGroup);

  return (
    <div className="space-y-4">
      <HorizontalScroller ariaLabel="Conference and group switcher" innerClassName="flex items-center gap-1.5 pb-1">
        <button
          type="button"
          onClick={() => setSelectedGroup('ALL')}
          className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition ${
            selectedGroup === 'ALL'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'bg-surface-2 text-muted-foreground hover:text-foreground'
          }`}
        >
          All Groups ({grouped.entries.length})
        </button>
        {grouped.entries.map((g) => (
          <button
            key={g.name || 'default'}
            type="button"
            onClick={() => setSelectedGroup(g.name)}
            className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition ${
              selectedGroup === g.name
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'bg-surface-2 text-muted-foreground hover:text-foreground'
            }`}
          >
            {g.name || 'Standings'}
          </button>
        ))}
      </HorizontalScroller>

      <div className="space-y-4">
        {visibleGroups.map((g) => (
          <SingleStandingGroupTable
            key={g.name || 'default'}
            rows={g.rows}
            leagueSlug={effectiveSlug}
            compact={false}
            groupHeading={g.name || undefined}
          />
        ))}
      </div>
    </div>
  );
};
