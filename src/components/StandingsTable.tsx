import React from 'react';
import { Link } from 'react-router-dom';
import type { StandingRow } from '../types';
import { HorizontalScroller } from './HorizontalScroller';
import { TeamCrest } from './TeamCrest';

interface StandingsTableProps {
  rows: StandingRow[];
  compact?: boolean;
}

export const StandingsTable: React.FC<StandingsTableProps> = ({ rows, compact = false }) => {
  if (!rows.length) {
    return (
      <div className="bento-tile p-6 text-center text-sm text-muted-foreground">
        Standings will appear once matchday results are available for this competition.
      </div>
    );
  }

  return (
    <div className="bento-tile">
      <HorizontalScroller ariaLabel="League standings table" showArrows>
        <table className={`w-full text-left text-xs sm:text-sm ${compact ? 'min-w-[300px]' : 'min-w-[540px]'}`}>
          <thead className="border-b border-border/70 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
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
              const zoneColor =
                r.position <= 4
                  ? 'border-l-2 border-l-primary'
                  : r.position === 5
                  ? 'border-l-2 border-l-sky-400'
                  : r.position >= rows.length - 2 && rows.length >= 14
                  ? 'border-l-2 border-l-live'
                  : 'border-l-2 border-l-transparent';

              const teamSlug = encodeURIComponent(r.team_name.toLowerCase().replace(/\s+/g, '-'));

              return (
                <tr key={`${r.position}-${r.team_name}`} className={`hover:bg-surface-2/60 ${zoneColor}`}>
                  <td className="py-2.5 pl-3 pr-2 font-heading font-bold tabular-nums text-muted-foreground">
                    {r.position}
                  </td>
                  <td className="max-w-[160px] py-2.5 pr-3 sm:max-w-[220px]">
                    <Link to={`/teams/${teamSlug}`} className="flex items-center gap-2 hover:text-primary">
                      <TeamCrest name={r.team_name} short={r.team_short} logo={r.team_logo} color={r.team_color} size="xs" />
                      <span className="truncate font-heading font-semibold">{r.team_name}</span>
                    </Link>
                  </td>
                  <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">{r.played}</td>
                  {!compact && (
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">{r.won}</td>
                  )}
                  {!compact && (
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">{r.drawn}</td>
                  )}
                  {!compact && (
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">{r.lost}</td>
                  )}
                  <td className="px-2 py-2.5 text-center tabular-nums text-muted-foreground">
                    {gd > 0 ? `+${gd}` : gd}
                  </td>
                  <td className="py-2.5 pl-2 pr-3 text-right font-heading font-extrabold tabular-nums text-foreground">
                    {r.points}
                  </td>
                  {!compact && (
                    <td className="py-2.5 pr-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {(r.form || '').split('').map((f, idx) => (
                          <span
                            key={idx}
                            className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${
                              f === 'W'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : f === 'D'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-live/20 text-live'
                            }`}
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </HorizontalScroller>
    </div>
  );
};
