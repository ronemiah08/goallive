import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, LayoutGrid, Pin, Plus, Radio, Trash2, Tv } from 'lucide-react';
import { LiveMatchClock, UpcomingCountdown } from '../components/MatchLiveVisuals';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import type { MatchItem } from '../types';
import { computeQuickMatchOdds, formatKickoffTime, formatOdds, isLiveMatch } from '../utils';

export const MultiMatchPage: React.FC = () => {
  const {
    pinnedMatchIds,
    togglePinMatch,
    clearPinnedMatches,
    liveMatchesById,
    timezone,
    oddsFormat,
    spoilerFree,
  } = useApp();
  const [allMatches, setAllMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/matches?status=all&limit=120')
      .then((r) => (r.ok ? r.json() : { matches: [] }))
      .then((d) => setAllMatches(d.matches || []))
      .finally(() => setLoading(false));
  }, []);

  const merged = allMatches.map((m) => (liveMatchesById[m.id] ? { ...m, ...liveMatchesById[m.id] } : m));
  const pinnedMatches = pinnedMatchIds
    .map((id) => merged.find((m) => m.id === id) || liveMatchesById[id])
    .filter(Boolean) as MatchItem[];

  const suggestedMatches = merged.filter((m) => !pinnedMatchIds.includes(m.id)).slice(0, 12);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <LayoutGrid className="h-5 w-5 text-[#3B82F6]" />
            <h1 className="font-heading text-2xl font-extrabold">Multi-Match Live Tracker</h1>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Pin up to 4 live fixtures side-by-side for simultaneous real-time clock, score, odds, and momentum tracking.
          </p>
        </div>
        {pinnedMatches.length > 0 && (
          <button
            type="button"
            onClick={clearPinnedMatches}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-muted-foreground hover:border-destructive hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Pinboard
          </button>
        )}
      </div>

      {/* Pinned 2x2 Split Grid */}
      {pinnedMatches.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {pinnedMatches.map((m) => {
            const live = isLiveMatch(m.status_short, m.status);
            const odds = computeQuickMatchOdds(m.id, m.home_score, m.away_score);
            const hScore = m.home_score ?? 0;
            const aScore = m.away_score ?? 0;
            const homeMomentum = Math.min(82, Math.max(18, 50 + (hScore - aScore) * 14));
            return (
              <div key={m.id} className="bento-tile flex flex-col justify-between p-5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <Link to={`/leagues/${m.league_slug}`} className="font-bold text-primary hover:underline">
                    {m.league_name}
                  </Link>
                  <div className="flex items-center gap-2">
                    {live ? (
                      <LiveMatchClock match={m} variant="ticker" />
                    ) : (
                      <span className="font-mono font-bold text-muted-foreground tabular-nums">
                        {m.status_short === 'FT' ? 'FT' : formatKickoffTime(m.kickoff, timezone)}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => togglePinMatch(m.id)}
                      className="rounded-lg bg-surface-2 px-2 py-1 text-[10px] font-bold text-muted-foreground hover:text-destructive"
                    >
                      Unpin
                    </button>
                  </div>
                </div>

                <div className="my-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="flex flex-col items-center gap-2 text-center">
                    <TeamCrest name={m.home_name} short={m.home_short} logo={m.home_logo} color={m.home_color} size="md" />
                    <span className="font-heading text-sm font-bold">{m.home_name}</span>
                  </div>
                  <div className="rounded-2xl border border-border bg-surface-2 px-5 py-3 text-center">
                    <div className="font-heading text-3xl font-extrabold tabular-nums">
                      {spoilerFree ? '•• : ••' : m.home_score !== null ? `${m.home_score} : ${m.away_score}` : 'VS'}
                    </div>
                    {!live && m.home_score === null && <UpcomingCountdown kickoff={m.kickoff} variant="compact" />}
                  </div>
                  <div className="flex flex-col items-center gap-2 text-center">
                    <TeamCrest name={m.away_name} short={m.away_short} logo={m.away_logo} color={m.away_color} size="md" />
                    <span className="font-heading text-sm font-bold">{m.away_name}</span>
                  </div>
                </div>

                {/* Live Momentum Strip */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <span>{m.home_short} Pressure {homeMomentum}%</span>
                    <span>{m.away_short} {100 - homeMomentum}%</span>
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
                    <div className="bg-[#22C55E]" style={{ width: `${homeMomentum}%` }} />
                    <div className="bg-[#3B82F6]" style={{ width: `${100 - homeMomentum}%` }} />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                    <span className="rounded bg-surface-2 px-2 py-0.5">1: {formatOdds(odds.home.val, oddsFormat)}</span>
                    <span className="rounded bg-surface-2 px-2 py-0.5">X: {formatOdds(odds.draw.val, oddsFormat)}</span>
                    <span className="rounded bg-surface-2 px-2 py-0.5">2: {formatOdds(odds.away.val, oddsFormat)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {m.recommended_channels?.[0] && (
                      <Link
                        to={`/tv/channel/${m.recommended_channels[0].id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[11px] font-bold text-[#3B82F6] hover:bg-[#3B82F6] hover:text-white"
                      >
                        <Tv className="h-3.5 w-3.5" />
                        Watch
                      </Link>
                    )}
                    <Link
                      to={`/matches/${m.id}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-extrabold text-primary-foreground"
                    >
                      Tactical Center
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bento-tile p-8 text-center">
          <Pin className="mx-auto h-8 w-8 text-[#3B82F6]" />
          <h2 className="mt-3 font-heading text-lg font-extrabold">Your Multi-Match Pinboard is Empty</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Click &ldquo;Pin&rdquo; on any match below (or from any Match Row) to track up to 4 fixtures side-by-side.
          </p>
        </div>
      )}

      {/* Quick Picker to Pin More Matches */}
      <div className="bento-tile p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-live" />
            <h2 className="font-heading text-base font-extrabold">Add Live &amp; Today&apos;s Fixtures ({pinnedMatchIds.length}/4)</h2>
          </div>
        </div>
        {loading ? (
          <div className="h-32 animate-pulse rounded-xl bg-surface-2" />
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {suggestedMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={pinnedMatchIds.length >= 4}
                onClick={() => togglePinMatch(m.id)}
                className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-2 px-3 py-2.5 text-left text-xs transition hover:border-[#3B82F6]/60 disabled:opacity-50"
              >
                <div className="min-w-0">
                  <div className="truncate font-heading font-bold">
                    {m.home_short} vs {m.away_short}
                  </div>
                  <div className="truncate text-[10px] text-muted-foreground">{m.league_name}</div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#3B82F6]/15 px-2 py-1 font-bold text-[#3B82F6]">
                  <Plus className="h-3 w-3" />
                  Pin
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
