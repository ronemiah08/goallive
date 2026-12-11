import React, { useState } from 'react';
import { BarChart3, CheckCircle2, Flame, MessageSquare, TrendingDown, TrendingUp, Trophy, Vote } from 'lucide-react';
import { HorizontalScroller } from '../HorizontalScroller';
import { TeamCrest } from '../TeamCrest';
import { useApp } from '../../context/AppContext';
import type { MatchItem } from '../../types';
import { formatOdds } from '../../utils';
import type { TacticalPackData } from './TacticalOverviewTab';

export const FilteredCommentaryTab: React.FC<{ match: MatchItem }> = ({ match }) => {
  const [filter, setFilter] = useState<'all' | 'key' | 'shots' | 'cards'>('all');
  const items = match.commentary || [];

  const filtered = items.filter((c) => {
    const t = c.text.toLowerCase();
    if (filter === 'key') return t.includes('goal') || t.includes('penal') || t.includes('var') || t.includes('half') || t.includes('full');
    if (filter === 'shots') return t.includes('shot') || t.includes('save') || t.includes('post') || t.includes('bar') || t.includes('header');
    if (filter === 'cards') return t.includes('card') || t.includes('yellow') || t.includes('red') || t.includes('sub') || t.includes('foul');
    return true;
  });

  return (
    <div className="bento-tile space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-primary" />
          <h3 className="font-heading text-base font-extrabold">Live Play-by-Play Commentary</h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'key', label: 'Key Moments' },
              { id: 'shots', label: 'Shots & Saves' },
              { id: 'cards', label: 'Cards & Subs' },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                filter === pill.id ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length ? (
        <div className="space-y-2">
          {filtered.map((c, idx) => (
            <div key={idx} className="flex gap-3 rounded-xl bg-surface-2 px-4 py-3 text-xs">
              <span className="w-12 shrink-0 font-mono font-extrabold text-primary tabular-nums">
                {c.minute > 0 ? `${c.minute}${c.added_time ? `+${c.added_time}` : ''}'` : 'PRE'}
              </span>
              <p className="leading-relaxed text-foreground">{c.text}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No commentary entries match this filter yet.</p>
      )}
    </div>
  );
};

export const H2HAndTimingTab: React.FC<{ match: MatchItem; tactical: TacticalPackData }> = ({ match, tactical }) => {
  const { h2h } = tactical;
  const maxGoals = Math.max(1, ...h2h.goalTiming.flatMap((g) => [g.home, g.away]));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4">
        {/* H2H Record & Meetings */}
        <div className="bento-tile space-y-4 p-5">
          <h3 className="font-heading text-base font-extrabold">Head-to-Head History</h3>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="flex flex-col items-center gap-1 rounded-xl bg-[#22C55E]/15 p-3">
              <TeamCrest name={match.home_name} short={match.home_short} logo={match.home_logo} fallbackLogos={match.home_logos} size="xs" />
              <div className="font-mono text-2xl font-extrabold text-[#22C55E] tabular-nums">{h2h.summary.homeWins}</div>
              <div className="text-[11px] font-bold text-muted-foreground">{match.home_short} Wins</div>
            </div>
            <div className="flex flex-col items-center justify-center gap-1 rounded-xl bg-surface-2 p-3">
              <div className="font-mono text-2xl font-extrabold tabular-nums">{h2h.summary.draws}</div>
              <div className="text-[11px] font-bold text-muted-foreground">Draws</div>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-xl bg-[#3B82F6]/15 p-3">
              <TeamCrest name={match.away_name} short={match.away_short} logo={match.away_logo} fallbackLogos={match.away_logos} size="xs" />
              <div className="font-mono text-2xl font-extrabold text-[#3B82F6] tabular-nums">{h2h.summary.awayWins}</div>
              <div className="text-[11px] font-bold text-muted-foreground">{match.away_short} Wins</div>
            </div>
          </div>

          <div className="space-y-1.5">
            {h2h.recentMeetings.map((m, idx) => (
              <div key={idx} className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-2 text-xs">
                <span className="text-muted-foreground">{m.date}</span>
                <span className="font-heading font-bold">
                  {m.home} <span className="mx-1 rounded bg-background px-2 py-0.5 font-mono text-primary tabular-nums">{m.score}</span> {m.away}
                </span>
                <span className="hidden text-[10px] text-muted-foreground sm:inline">{m.competition}</span>
              </div>
            ))}
          </div>
        </div>

        {/* 15-Minute Goal Distribution Chart + Streaks */}
        <div className="space-y-4">
          <div className="bento-tile p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                <h3 className="font-heading text-sm font-extrabold">Goal Timing Distribution (15-Min Bands)</h3>
              </div>
            </div>
            <div className="grid grid-cols-6 items-end gap-2 pt-4">
              {h2h.goalTiming.map((band) => (
                <div key={band.band} className="flex flex-col items-center gap-1.5">
                  <div className="flex h-28 items-end gap-1">
                    <div
                      className="w-3 rounded-t bg-[#22C55E]"
                      style={{ height: `${(band.home / maxGoals) * 100}%` }}
                      title={`${match.home_short}: ${band.home} goals in ${band.band}`}
                    />
                    <div
                      className="w-3 rounded-t bg-[#3B82F6]"
                      style={{ height: `${(band.away / maxGoals) * 100}%` }}
                      title={`${match.away_short}: ${band.away} goals in ${band.band}`}
                    />
                  </div>
                  <span className="font-mono text-[10px] font-bold text-muted-foreground tabular-nums">{band.band}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bento-tile space-y-2 p-5">
            <h4 className="font-heading text-sm font-extrabold">Team Form &amp; Match Streaks</h4>
            {h2h.streaks.map((st, idx) => (
              <div key={idx} className="flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs">
                <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                <span>{st}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const LiveInPlayStandingsTab: React.FC<{ tactical: TacticalPackData }> = ({ tactical }) => {
  return (
    <div className="bento-tile p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-primary" />
          <h3 className="font-heading text-base font-extrabold">Live In-Play Standings</h3>
        </div>
        <span className="text-[11px] text-muted-foreground">Dynamic rank deltas reflect current match score</span>
      </div>
      <HorizontalScroller ariaLabel="Live in-play standings table" showArrows>
        <table className="w-full min-w-[440px] text-left text-xs">
          <thead className="border-b border-border/70 text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="py-2 pr-2">#</th>
              <th className="py-2">Club</th>
              <th className="py-2 text-center">P</th>
              <th className="py-2 text-center">W</th>
              <th className="py-2 text-center">D</th>
              <th className="py-2 text-center">L</th>
              <th className="py-2 text-center">GD</th>
              <th className="py-2 text-right">Live Pts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {tactical.liveStandings.map((row) => (
              <tr key={row.team_name} className={row.isPlaying ? 'bg-primary/10 font-bold' : ''}>
                <td className="py-2.5 pr-2 font-mono tabular-nums">
                  <div className="flex items-center gap-1">
                    <span>{row.position}</span>
                    {row.rankDelta > 0 && <span className="text-[10px] text-[#22C55E]">▲{row.rankDelta}</span>}
                    {row.rankDelta < 0 && <span className="text-[10px] text-[#EF4444]">▼{Math.abs(row.rankDelta)}</span>}
                  </div>
                </td>
                <td className="py-2.5 pr-2">
                  <div className="flex items-center gap-2">
                    <TeamCrest name={row.team_name} short={row.team_short} logo={row.team_logo} size="xs" />
                    <span className="truncate font-heading font-bold">{row.team_name}</span>
                    {row.isPlaying && (
                      <span className="shrink-0 rounded bg-[#EF4444]/15 px-1.5 py-0.5 text-[9px] font-extrabold text-[#EF4444]">
                        LIVE
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-2.5 text-center font-mono tabular-nums">{row.played}</td>
                <td className="py-2.5 text-center font-mono tabular-nums">{row.won}</td>
                <td className="py-2.5 text-center font-mono tabular-nums">{row.drawn}</td>
                <td className="py-2.5 text-center font-mono tabular-nums">{row.lost}</td>
                <td className="py-2.5 text-center font-mono tabular-nums">{row.goals_for - row.goals_against}</td>
                <td className="py-2.5 text-right font-mono text-sm font-extrabold text-primary tabular-nums">
                  {row.livePoints}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </HorizontalScroller>
    </div>
  );
};

export const OddsMarketTab: React.FC<{ match: MatchItem; tactical: TacticalPackData }> = ({ match, tactical }) => {
  const { oddsFormat, setOddsFormat } = useApp();
  const { odds } = tactical;

  const renderTrend = (dir: 'up' | 'down') =>
    dir === 'up' ? (
      <TrendingUp className="inline h-3.5 w-3.5 text-[#22C55E]" />
    ) : (
      <TrendingDown className="inline h-3.5 w-3.5 text-[#EF4444]" />
    );

  return (
    <div className="space-y-4">
      <div className="bento-tile flex flex-wrap items-center justify-between gap-2 p-4">
        <div>
          <h3 className="font-heading text-base font-extrabold">Pre-Match &amp; Live Odds Market Comparison</h3>
          <p className="text-xs text-muted-foreground">Informational market averages with rising/dropping movement arrows</p>
        </div>
        <div className="flex items-center gap-1 rounded-xl bg-surface-2 p-1">
          {(['decimal', 'fractional', 'american'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setOddsFormat(fmt)}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold capitalize ${
                oddsFormat === fmt ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              {fmt}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="bento-tile space-y-3 p-4">
          <h4 className="font-heading text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            Full-Time Result (1X2)
          </h4>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: `1 · ${match.home_short}`, o: odds.oneXTwo.home },
              { label: 'X · Draw', o: odds.oneXTwo.draw },
              { label: `2 · ${match.away_short}`, o: odds.oneXTwo.away },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-surface-2 p-3 text-center">
                <div className="text-[11px] font-semibold text-muted-foreground">{item.label}</div>
                <div className="mt-1 font-mono text-lg font-extrabold tabular-nums">
                  {formatOdds(item.o.decimal, oddsFormat)} {renderTrend(item.o.trend)}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bento-tile grid grid-cols-2 gap-3 p-4">
          <div>
            <h4 className="mb-2 font-heading text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              Over / Under 2.5
            </h4>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between rounded-lg bg-surface-2 px-3 py-2 font-mono font-bold tabular-nums">
                <span>Over 2.5</span>
                <span>{formatOdds(odds.overUnder25.over.decimal, oddsFormat)} {renderTrend(odds.overUnder25.over.trend)}</span>
              </div>
              <div className="flex justify-between rounded-lg bg-surface-2 px-3 py-2 font-mono font-bold tabular-nums">
                <span>Under 2.5</span>
                <span>{formatOdds(odds.overUnder25.under.decimal, oddsFormat)} {renderTrend(odds.overUnder25.under.trend)}</span>
              </div>
            </div>
          </div>

          <div>
            <h4 className="mb-2 font-heading text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              Both Teams Score (BTTS)
            </h4>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between rounded-lg bg-surface-2 px-3 py-2 font-mono font-bold tabular-nums">
                <span>Yes</span>
                <span>{formatOdds(odds.btts.yes.decimal, oddsFormat)} {renderTrend(odds.btts.yes.trend)}</span>
              </div>
              <div className="flex justify-between rounded-lg bg-surface-2 px-3 py-2 font-mono font-bold tabular-nums">
                <span>No</span>
                <span>{formatOdds(odds.btts.no.decimal, oddsFormat)} {renderTrend(odds.btts.no.trend)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="bento-tile overflow-x-auto p-4">
        <h4 className="mb-3 font-heading text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          Asian Handicap ({odds.asianHandicap.line}) &amp; Market Benchmarks
        </h4>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border/60 text-[10px] uppercase text-muted-foreground">
            <tr>
              <th className="py-2">Market Source</th>
              <th className="py-2 text-center">1 ({match.home_short})</th>
              <th className="py-2 text-center">X (Draw)</th>
              <th className="py-2 text-center">2 ({match.away_short})</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50 font-mono tabular-nums">
            {odds.bookmakers.map((bk) => (
              <tr key={bk.name}>
                <td className="py-2.5 font-sans font-bold">{bk.name}</td>
                <td className="py-2.5 text-center">{formatOdds(bk.home, oddsFormat)}</td>
                <td className="py-2.5 text-center">{formatOdds(bk.draw, oddsFormat)}</td>
                <td className="py-2.5 text-center">{formatOdds(bk.away, oddsFormat)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const FanZoneTab: React.FC<{ match: MatchItem; tactical: TacticalPackData }> = ({ match, tactical }) => {
  const [poll, setPoll] = useState(tactical.fanPoll);
  const [picked, setPicked] = useState<'home' | 'draw' | 'away' | null>(null);
  const [homePred, setHomePred] = useState('2');
  const [awayPred, setAwayPred] = useState('1');
  const [submittedScore, setSubmittedScore] = useState<string | null>(null);

  const totalVotes = Math.max(1, poll.homeVotes + poll.drawVotes + poll.awayVotes);

  const vote = async (pick: 'home' | 'draw' | 'away') => {
    setPicked(pick);
    const res = await fetch(`/api/matches/${encodeURIComponent(match.id)}/poll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pick }),
    });
    if (res.ok) {
      const d = await res.json();
      if (d.poll) setPoll(d.poll);
    }
  };

  const submitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    const score = `${Math.max(0, Math.min(15, Number(homePred) || 0))}-${Math.max(0, Math.min(15, Number(awayPred) || 0))}`;
    setSubmittedScore(score);
    const res = await fetch(`/api/matches/${encodeURIComponent(match.id)}/poll`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exactScore: score }),
    });
    if (res.ok) {
      const d = await res.json();
      if (d.poll) setPoll(d.poll);
    }
  };

  const topScores = Object.entries(poll.scorePredictions || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="bento-tile space-y-4 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Vote className="h-4 w-4 text-primary" />
            <h3 className="font-heading text-base font-extrabold">Who Will Win?</h3>
          </div>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {totalVotes.toLocaleString()} fans voted
          </span>
        </div>

        <div className="space-y-2.5">
          {(
            [
              {
                key: 'home',
                label: match.home_name,
                count: poll.homeVotes,
                color: '#22C55E',
                logo: match.home_logo,
                logos: match.home_logos,
                short: match.home_short,
              },
              { key: 'draw', label: 'Draw', count: poll.drawVotes, color: '#94A3B8', logo: '', logos: undefined, short: 'DRW' },
              {
                key: 'away',
                label: match.away_name,
                count: poll.awayVotes,
                color: '#3B82F6',
                logo: match.away_logo,
                logos: match.away_logos,
                short: match.away_short,
              },
            ] as const
          ).map((opt) => {
            const pct = Math.round((opt.count / totalVotes) * 100);
            const active = picked === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => void vote(opt.key)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  active ? 'border-primary bg-primary/10' : 'border-border/70 bg-surface-2 hover:border-primary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-bold">
                  <span className="flex min-w-0 items-center gap-2">
                    {opt.key !== 'draw' && (
                      <TeamCrest name={opt.label} short={opt.short} logo={opt.logo} fallbackLogos={opt.logos} size="xs" />
                    )}
                    {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">{pct}%</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-background">
                  <div className="h-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: opt.color }} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bento-tile space-y-4 p-5">
        <h3 className="font-heading text-base font-extrabold">Predict Exact Score</h3>
        <form onSubmit={submitScore} className="space-y-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
            <div className="flex items-center justify-end gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <TeamCrest name={match.home_name} short={match.home_short} logo={match.home_logo} fallbackLogos={match.home_logos} size="xs" />
                <label className="truncate whitespace-nowrap text-xs font-extrabold">{match.home_short}</label>
              </div>
              <input
                type="number"
                min={0}
                max={15}
                value={homePred}
                onChange={(e) => setHomePred(e.target.value)}
                className="w-14 shrink-0 rounded-xl border border-border bg-surface-2 px-2 py-2 text-center font-mono text-lg font-extrabold tabular-nums"
              />
            </div>

            <span className="font-heading text-lg font-extrabold text-muted-foreground">:</span>

            <div className="flex items-center justify-start gap-2">
              <input
                type="number"
                min={0}
                max={15}
                value={awayPred}
                onChange={(e) => setAwayPred(e.target.value)}
                className="w-14 shrink-0 rounded-xl border border-border bg-surface-2 px-2 py-2 text-center font-mono text-lg font-extrabold tabular-nums"
              />
              <div className="flex min-w-0 items-center gap-1.5">
                <label className="truncate whitespace-nowrap text-xs font-extrabold">{match.away_short}</label>
                <TeamCrest name={match.away_name} short={match.away_short} logo={match.away_logo} fallbackLogos={match.away_logos} size="xs" />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="min-h-[40px] w-full rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground transition hover:opacity-90"
          >
            Lock Prediction
          </button>
        </form>
        {submittedScore && (
          <div className="rounded-lg bg-[#22C55E]/15 px-3 py-2 text-xs font-bold text-[#22C55E]">
            Prediction locked: {match.home_short} {submittedScore} {match.away_short}
          </div>
        )}

        <div className="space-y-1.5 border-t border-border/60 pt-3">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
            Top Community Scorelines
          </div>
          {topScores.map(([scoreline, votes]) => (
            <div key={scoreline} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs">
              <span className="font-mono font-extrabold text-primary tabular-nums">{scoreline}</span>
              <span className="font-mono text-muted-foreground tabular-nums">{votes} fans</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
