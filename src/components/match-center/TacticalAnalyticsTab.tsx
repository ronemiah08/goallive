import React, { useState } from 'react';
import { Award, Crosshair } from 'lucide-react';
import type { MatchItem } from '../../types';
import { getRatingBadgeClasses } from '../../utils';
import type { TacticalPackData } from './TacticalOverviewTab';

interface Props {
  match: MatchItem;
  tactical: TacticalPackData;
}

export const TacticalAnalyticsTab: React.FC<Props> = ({ match, tactical }) => {
  const [period, setPeriod] = useState<'all' | 'firstHalf' | 'secondHalf'>('all');
  const [shotSide, setShotSide] = useState<'all' | 'home' | 'away'>('all');
  const [hoveredShotId, setHoveredShotId] = useState<string | null>(null);

  const visibleShots = tactical.shotmap.filter((s) => shotSide === 'all' || s.side === shotSide);
  const activeShot = visibleShots.find((s) => s.id === hoveredShotId) || visibleShots[0];
  const statsList = tactical.segmentedStats[period];

  const shotColor = (outcome: string) => {
    if (outcome === 'Goal') return '#22C55E';
    if (outcome === 'Saved') return '#3B82F6';
    if (outcome === 'Woodwork') return '#F59E0B';
    if (outcome === 'Blocked') return '#94A3B8';
    return '#EF4444';
  };

  return (
    <div className="space-y-5">
      {/* Interactive 2D Pitch Shotmap */}
      <div className="bento-tile p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-[#22C55E]" />
            <h3 className="font-heading text-base font-extrabold">Interactive 2D Shotmap (Scaled by xG)</h3>
          </div>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: 'Both Teams' },
                { id: 'home', label: match.home_short },
                { id: 'away', label: match.away_short },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setShotSide(f.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  shotSide === f.id ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="relative overflow-hidden rounded-xl border border-[#22C55E]/30 bg-[#0d351e] p-2 lg:col-span-8">
            <svg viewBox="0 0 100 64" className="h-56 w-full sm:h-64" role="img" aria-label="2D Pitch Shotmap">
              <rect x="2" y="2" width="96" height="60" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
              <line x1="50" y1="2" x2="50" y2="62" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
              <circle cx="50" cy="32" r="9" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
              <rect x="2" y="14" width="15" height="36" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
              <rect x="83" y="14" width="15" height="36" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
              {visibleShots.map((sh) => {
                const r = 1.8 + sh.xg * 4.5;
                const cy = (sh.y / 100) * 58 + 3;
                const isSelected = activeShot?.id === sh.id;
                return (
                  <circle
                    key={sh.id}
                    cx={sh.x}
                    cy={cy}
                    r={r}
                    fill={shotColor(sh.outcome)}
                    fillOpacity={sh.outcome === 'Goal' ? 0.95 : 0.72}
                    stroke={isSelected ? '#ffffff' : 'rgba(255,255,255,0.5)'}
                    strokeWidth={isSelected ? '1.2' : '0.5'}
                    className="cursor-pointer transition-all"
                    onMouseEnter={() => setHoveredShotId(sh.id)}
                    onClick={() => setHoveredShotId(sh.id)}
                  />
                );
              })}
            </svg>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[10px] font-bold text-white/80">
              {(['Goal', 'Saved', 'Woodwork', 'Blocked', 'Off Target'] as const).map((o) => (
                <span key={o} className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: shotColor(o) }} />
                  {o}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/70 bg-surface-2 p-4 lg:col-span-4">
            {activeShot ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-primary/15 px-2 py-0.5 font-mono text-[11px] font-extrabold text-primary tabular-nums">
                    {activeShot.minute}&apos;
                  </span>
                  <span className="font-bold" style={{ color: shotColor(activeShot.outcome) }}>
                    {activeShot.outcome}
                  </span>
                </div>
                <div>
                  <div className="font-heading text-base font-extrabold">{activeShot.player}</div>
                  <div className="text-muted-foreground">{activeShot.team}</div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-background/70 p-2.5">
                    <div className="text-[10px] text-muted-foreground">Shot xG</div>
                    <div className="font-mono text-lg font-extrabold text-[#22C55E] tabular-nums">
                      {activeShot.xg.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-background/70 p-2.5">
                    <div className="text-[10px] text-muted-foreground">Body Part</div>
                    <div className="mt-1 font-bold">{activeShot.bodyPart}</div>
                  </div>
                </div>
              </div>
            ) : null}
            <p className="mt-3 text-[11px] text-muted-foreground">
              Circle diameter scales proportionally with Expected Goals (xG) quality. Hover or tap any marker to inspect.
            </p>
          </div>
        </div>
      </div>

      {/* Segmented Statistics Comparison (All / 1st Half / 2nd Half) */}
      <div className="bento-tile p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-heading text-base font-extrabold">Segmented Match Statistics</h3>
          <div className="flex items-center gap-1 rounded-xl bg-surface-2 p-1">
            {(
              [
                { id: 'all', label: 'Full Match' },
                { id: 'firstHalf', label: '1st Half' },
                { id: 'secondHalf', label: '2nd Half' },
              ] as const
            ).map((seg) => (
              <button
                key={seg.id}
                type="button"
                onClick={() => setPeriod(seg.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  period === seg.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {seg.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {statsList.map((s) => {
            const nH = parseFloat(String(s.home)) || 0;
            const nA = parseFloat(String(s.away)) || 0;
            const total = nH + nA || 1;
            return (
              <div key={s.label} className="space-y-1 text-xs">
                <div className="flex justify-between font-bold">
                  <span className="text-[#22C55E] tabular-nums">{s.home}</span>
                  <span className="text-muted-foreground">{s.label}</span>
                  <span className="text-[#3B82F6] tabular-nums">{s.away}</span>
                </div>
                <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className="bg-[#22C55E] transition-all duration-300" style={{ width: `${(nH / total) * 100}%` }} />
                  <div className="bg-[#3B82F6] transition-all duration-300" style={{ width: `${(nA / total) * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Match Category Leaders */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          { title: 'Highest Match Rating', list: tactical.topPerformers.highestRated, metric: (p: any) => p.rating.toFixed(1) },
          { title: 'Most Shots', list: tactical.topPerformers.mostShots, metric: (p: any) => `${p.stats.shots} sh` },
          { title: 'Most Key Passes', list: tactical.topPerformers.mostKeyPasses, metric: (p: any) => `${p.stats.keyPasses} kp` },
        ].map((box) => (
          <div key={box.title} className="bento-tile p-4">
            <div className="mb-2.5 flex items-center gap-1.5">
              <Award className="h-4 w-4 text-primary" />
              <h4 className="font-heading text-xs font-extrabold uppercase tracking-wider">{box.title}</h4>
            </div>
            <div className="space-y-2">
              {box.list.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-bold">{p.name}</div>
                    <div className="text-[10px] text-muted-foreground">{p.pos}</div>
                  </div>
                  <span className={`rounded border px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${getRatingBadgeClasses(p.rating)}`}>
                    {box.metric(p)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
