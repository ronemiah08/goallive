import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';

interface BracketTie {
  id: string;
  home: string;
  homeShort: string;
  away: string;
  awayShort: string;
  leg1: string;
  leg2: string;
  aggHome: number | null;
  aggAway: number | null;
  winner: 'home' | 'away' | null;
}

interface BracketData {
  slug: string;
  title: string;
  season: string;
  rounds: Array<{
    name: string;
    ties: BracketTie[];
  }>;
}

export const KnockoutBracket: React.FC<{ slug?: string }> = ({ slug = 'champions-league' }) => {
  const [data, setData] = useState<BracketData | null>(null);
  const [activeSlug, setActiveSlug] = useState(slug);

  useEffect(() => {
    setActiveSlug(slug);
  }, [slug]);

  useEffect(() => {
    fetch(`/api/competitions/${encodeURIComponent(activeSlug)}/bracket`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setData(d);
      })
      .catch(() => {});
  }, [activeSlug]);

  if (!data) return <div className="bento-tile h-56 animate-pulse" />;

  return (
    <div className="bento-tile space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#F59E0B]" />
          <div>
            <h2 className="font-heading text-base font-extrabold">{data.title}</h2>
            <p className="text-[11px] text-muted-foreground">Season {data.season} · Two-Leg Aggregate Path</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {[
            { slug: 'champions-league', label: 'UCL' },
            { slug: 'europa-league', label: 'UEL' },
            { slug: 'fa-cup', label: 'FA Cup' },
          ].map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => setActiveSlug(c.slug)}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                activeSlug === c.slug ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[740px] grid-cols-3 gap-5">
          {data.rounds.map((round) => (
            <div key={round.name} className="flex flex-col justify-around space-y-3">
              <div className="text-center font-heading text-xs font-extrabold uppercase tracking-wider text-primary">
                {round.name}
              </div>
              <div className="flex flex-1 flex-col justify-around gap-3">
                {round.ties.map((tie) => (
                  <div
                    key={tie.id}
                    className="rounded-xl border border-border/80 bg-surface-2 p-3 text-xs shadow-sm"
                  >
                    <div className="mb-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>Leg 1: {tie.leg1}</span>
                      <span>Leg 2: {tie.leg2}</span>
                    </div>
                    <div
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                        tie.winner === 'home' ? 'bg-[#22C55E]/15 font-extrabold text-[#22C55E]' : 'font-semibold'
                      }`}
                    >
                      <span className="truncate">{tie.home}</span>
                      <span className="font-mono tabular-nums">{tie.aggHome ?? '-'}</span>
                    </div>
                    <div
                      className={`mt-1 flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                        tie.winner === 'away' ? 'bg-[#22C55E]/15 font-extrabold text-[#22C55E]' : 'font-semibold'
                      }`}
                    >
                      <span className="truncate">{tie.away}</span>
                      <span className="font-mono tabular-nums">{tie.aggAway ?? '-'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
