import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Award, History } from 'lucide-react';
import { getRatingBadgeClasses } from '../utils';

interface ComparisonPlayer {
  id: string;
  name: string;
  club: string;
  league: string;
  position: string;
  age: number;
  nationality: string;
  marketValue: string;
  foot: string;
  rating: number;
  radar: {
    attacking: number;
    creativity: number;
    technical: number;
    tactical: number;
    defending: number;
  };
  per90: {
    goals: number;
    assists: number;
    xg: number;
    shots: number;
    keyPasses: number;
    dribbles: number;
    passAcc: number;
    duelsWon: number;
  };
  career: Array<{ season: string; club: string; apps: number; goals: number; assists: number }>;
}

const AXES: Array<{ key: keyof ComparisonPlayer['radar']; label: string }> = [
  { key: 'attacking', label: 'Attacking' },
  { key: 'creativity', label: 'Creativity' },
  { key: 'technical', label: 'Technical' },
  { key: 'tactical', label: 'Tactical' },
  { key: 'defending', label: 'Defending' },
];

function polarPoint(index: number, total: number, radius: number, cx = 130, cy = 120) {
  const angle = (Math.PI * 2 * index) / total - Math.PI / 2;
  return {
    x: cx + Math.cos(angle) * radius,
    y: cy + Math.sin(angle) * radius,
  };
}

export const PlayerComparePage: React.FC = () => {
  const [players, setPlayers] = useState<ComparisonPlayer[]>([]);
  const [p1Id, setP1Id] = useState('');
  const [p2Id, setP2Id] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/compare/players')
      .then((r) => (r.ok ? r.json() : { players: [] }))
      .then((d) => {
        const list: ComparisonPlayer[] = d.players || [];
        setPlayers(list);
        if (list[0]) setP1Id(list[0].id);
        if (list[1]) setP2Id(list[1].id);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="bento-tile h-80 animate-pulse" />;

  const p1 = players.find((p) => p.id === p1Id) || players[0];
  const p2 = players.find((p) => p.id === p2Id) || players[1] || players[0];
  if (!p1 || !p2) return null;

  const polygonPoints = (radar: ComparisonPlayer['radar']) =>
    AXES.map((ax, i) => {
      const pt = polarPoint(i, AXES.length, (radar[ax.key] / 100) * 86);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    }).join(' ');

  const per90Metrics: Array<{ label: string; v1: number; v2: number; suffix?: string }> = [
    { label: 'Goals / 90', v1: p1.per90.goals, v2: p2.per90.goals },
    { label: 'Assists / 90', v1: p1.per90.assists, v2: p2.per90.assists },
    { label: 'Expected Goals (xG / 90)', v1: p1.per90.xg, v2: p2.per90.xg },
    { label: 'Shots / 90', v1: p1.per90.shots, v2: p2.per90.shots },
    { label: 'Key Passes / 90', v1: p1.per90.keyPasses, v2: p2.per90.keyPasses },
    { label: 'Successful Dribbles / 90', v1: p1.per90.dribbles, v2: p2.per90.dribbles },
    { label: 'Pass Accuracy', v1: p1.per90.passAcc, v2: p2.per90.passAcc, suffix: '%' },
    { label: 'Duels Won', v1: p1.per90.duelsWon, v2: p2.per90.duelsWon, suffix: '%' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-2xl font-extrabold">Player Intelligence &amp; 5-Axis Radar Comparison</h1>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Compare world-class footballers side-by-side across tactical attributes, per-90 efficiency, and season history.
        </p>
      </div>

      {/* Player Selectors */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          { label: 'Player A', val: p1.id, setVal: setP1Id, player: p1, accent: '#22C55E' },
          { label: 'Player B', val: p2.id, setVal: setP2Id, player: p2, accent: '#3B82F6' },
        ].map((slot) => (
          <div key={slot.label} className="bento-tile space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider" style={{ color: slot.accent }}>
                {slot.label}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums ${getRatingBadgeClasses(
                  slot.player.rating
                )}`}
              >
                Avg {slot.player.rating.toFixed(1)}
              </span>
            </div>
            <select
              value={slot.val}
              onChange={(e) => slot.setVal(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface-2 px-3 py-2.5 font-heading text-sm font-bold"
            >
              {players.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name} — {pl.club} ({pl.position})
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-bold text-foreground">{slot.player.club}</span>
              <span>· {slot.player.position}</span>
              <span>· {slot.player.age}y</span>
              <span>· {slot.player.nationality}</span>
              <span>· {slot.player.foot} Foot</span>
              <span className="rounded bg-surface-2 px-2 py-0.5 font-mono font-bold text-primary">
                {slot.player.marketValue}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* 5-Axis SVG Attribute Radar + Per-90 Comparison Bars */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="bento-tile flex flex-col items-center justify-center p-5 lg:col-span-5">
          <div className="mb-2 flex items-center gap-2">
            <Award className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-sm font-extrabold">5-Axis Attribute Radar</h2>
          </div>

          <svg viewBox="0 0 260 245" className="h-64 w-full max-w-[300px]" role="img" aria-label="5-Axis Player Attribute Radar">
            {[25, 50, 75, 100].map((lvl) => (
              <polygon
                key={lvl}
                points={AXES.map((_, i) => {
                  const pt = polarPoint(i, AXES.length, (lvl / 100) * 86);
                  return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                }).join(' ')}
                fill="none"
                stroke="rgba(148,163,184,0.22)"
                strokeWidth="1"
              />
            ))}
            {AXES.map((ax, i) => {
              const end = polarPoint(i, AXES.length, 86);
              const lbl = polarPoint(i, AXES.length, 104);
              return (
                <g key={ax.key}>
                  <line x1="130" y1="120" x2={end.x} y2={end.y} stroke="rgba(148,163,184,0.2)" strokeWidth="1" />
                  <text
                    x={lbl.x}
                    y={lbl.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="currentColor"
                    className="fill-muted-foreground text-[9px] font-bold"
                  >
                    {ax.label}
                  </text>
                </g>
              );
            })}

            <polygon
              points={polygonPoints(p1.radar)}
              fill="#22C55E"
              fillOpacity="0.28"
              stroke="#22C55E"
              strokeWidth="2"
            />
            <polygon
              points={polygonPoints(p2.radar)}
              fill="#3B82F6"
              fillOpacity="0.26"
              stroke="#3B82F6"
              strokeWidth="2"
            />
          </svg>

          <div className="mt-2 flex items-center gap-4 text-xs font-bold">
            <span className="flex items-center gap-1.5 text-[#22C55E]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" /> {p1.name}
            </span>
            <span className="flex items-center gap-1.5 text-[#3B82F6]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6]" /> {p2.name}
            </span>
          </div>
        </div>

        {/* Per-90 Metric Bars */}
        <div className="bento-tile space-y-3.5 p-5 lg:col-span-7">
          <h2 className="font-heading text-base font-extrabold">Per-90 Minutes Tactical Comparison</h2>
          {per90Metrics.map((m) => {
            const total = m.v1 + m.v2 || 1;
            const p1Better = m.v1 >= m.v2;
            return (
              <div key={m.label} className="space-y-1 text-xs">
                <div className="flex justify-between font-bold">
                  <span className={`font-mono tabular-nums ${p1Better ? 'text-[#22C55E]' : 'text-foreground'}`}>
                    {m.v1}
                    {m.suffix || ''}
                  </span>
                  <span className="text-muted-foreground">{m.label}</span>
                  <span className={`font-mono tabular-nums ${!p1Better ? 'text-[#3B82F6]' : 'text-foreground'}`}>
                    {m.v2}
                    {m.suffix || ''}
                  </span>
                </div>
                <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className="bg-[#22C55E]" style={{ width: `${(m.v1 / total) * 100}%` }} />
                  <div className="bg-[#3B82F6]" style={{ width: `${(m.v2 / total) * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Career History Comparison */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[p1, p2].map((pl, idx) => (
          <div key={`slot-${idx}-${pl.id}`} className="bento-tile p-4">
            <div className="mb-3 flex items-center gap-2">
              <History className={`h-4 w-4 ${idx === 0 ? 'text-[#22C55E]' : 'text-[#3B82F6]'}`} />
              <h3 className="font-heading text-sm font-extrabold">{pl.name} · Season History</h3>
            </div>
            <div className="space-y-1.5 text-xs">
              {pl.career.map((row, rowIdx) => (
                <div
                  key={`slot-${idx}-${pl.id}-${row.season}-${rowIdx}`}
                  className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2"
                >
                  <span className="font-mono font-bold text-muted-foreground tabular-nums">{row.season}</span>
                  <span className="font-semibold">{row.club}</span>
                  <span className="font-mono font-bold tabular-nums">
                    {row.apps} apps · <strong className="text-[#22C55E]">{row.goals}G</strong> ·{' '}
                    <strong className="text-[#3B82F6]">{row.assists}A</strong>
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
