import React, { useEffect, useState } from 'react';
import { Activity, Flame, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import { TeamCrest } from '../TeamCrest';
import type { MatchEvent, MatchItem } from '../../types';

export interface TacticalPackData {
  matchId: string;
  varAlert?: { active: boolean; decision: string; minute: number } | null;
  momentum: Array<{ minute: number; value: number; icon?: 'goal_home' | 'goal_away' | 'card' | 'sub' }>;
  goalReplays: Array<{
    id: string;
    minute: number;
    team: 'home' | 'away';
    teamName: string;
    scorer: string;
    detail: string;
    xg: number;
    nodes: Array<{ x: number; y: number; label: string; actor: string }>;
  }>;
  winProbability: { home: number; draw: number; away: number };
  tacticalLineups: {
    home: TacticalTeamLineup;
    away: TacticalTeamLineup;
    context: {
      homeManager: string;
      awayManager: string;
      referee: { name: string; country: string; avgYellow: number; avgRed: number };
      stadium: string;
      attendance: string;
      weather: string;
      injuries: Array<{ team: string; player: string; reason: string }>;
    };
  };
  shotmap: Array<{
    id: string;
    side: 'home' | 'away';
    team: string;
    player: string;
    minute: number;
    xg: number;
    outcome: 'Goal' | 'Saved' | 'Off Target' | 'Blocked' | 'Woodwork';
    bodyPart: string;
    x: number;
    y: number;
  }>;
  segmentedStats: {
    all: Array<{ label: string; home: string | number; away: string | number }>;
    firstHalf: Array<{ label: string; home: string | number; away: string | number }>;
    secondHalf: Array<{ label: string; home: string | number; away: string | number }>;
  };
  topPerformers: {
    highestRated: TacticalPlayer[];
    mostShots: TacticalPlayer[];
    mostKeyPasses: TacticalPlayer[];
  };
  h2h: {
    summary: { homeWins: number; draws: number; awayWins: number };
    recentMeetings: Array<{ date: string; competition: string; home: string; away: string; score: string }>;
    streaks: string[];
    goalTiming: Array<{ band: string; home: number; away: number }>;
  };
  odds: {
    oneXTwo: {
      home: { decimal: number; trend: 'up' | 'down' };
      draw: { decimal: number; trend: 'up' | 'down' };
      away: { decimal: number; trend: 'up' | 'down' };
    };
    overUnder25: {
      over: { decimal: number; trend: 'up' | 'down' };
      under: { decimal: number; trend: 'up' | 'down' };
    };
    btts: {
      yes: { decimal: number; trend: 'up' | 'down' };
      no: { decimal: number; trend: 'up' | 'down' };
    };
    asianHandicap: {
      line: string;
      home: { decimal: number; trend: 'up' | 'down' };
      away: { decimal: number; trend: 'up' | 'down' };
    };
    bookmakers: Array<{ name: string; home: number; draw: number; away: number }>;
  };
  liveStandings: Array<{
    league_slug: string;
    position: number;
    team_name: string;
    team_short: string;
    team_logo: string;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goals_for: number;
    goals_against: number;
    points: number;
    form?: string;
    livePoints: number;
    rankDelta: number;
    isPlaying: boolean;
  }>;
  fanPoll: {
    matchId: string;
    homeVotes: number;
    drawVotes: number;
    awayVotes: number;
    scorePredictions: Record<string, number>;
    updatedAt: string;
  };
  broadcasts: Array<{
    id: string;
    region: string;
    broadcaster: string;
    isFree: boolean;
    is4K: boolean;
    kickoffWindow: string;
  }>;
}

export interface TacticalPlayer {
  id: string;
  number: number;
  name: string;
  pos: string;
  photo?: string;
  photos?: string[];
  x: number;
  y: number;
  rating: number;
  age: number;
  nationality: string;
  seasonGA: string;
  stats: {
    minutes: number;
    touches: number;
    passAccuracy: number;
    keyPasses: number;
    shots: number;
    xg: number;
    duelsWon: string;
    progressiveCarries: number;
    tacklesInterceptions: number;
    saves: number;
  };
  heatZones: Array<{ x: number; y: number; intensity: number }>;
}

export interface TacticalTeamLineup {
  team: string;
  teamLogo?: string;
  teamLogos?: string[];
  formation: string;
  players: TacticalPlayer[];
  subs: Array<{ name: string; pos: string; minuteIn: number; rating: number }>;
}

interface Props {
  match: MatchItem;
  tactical: TacticalPackData;
  onSelectEvent: (ev: MatchEvent, idx: number) => void;
}

export const TacticalOverviewTab: React.FC<Props> = ({ match, tactical, onSelectEvent }) => {
  const [selectedReplayIdx, setSelectedReplayIdx] = useState(0);
  const [replayStep, setReplayStep] = useState(4);
  const [isReplaying, setIsReplaying] = useState(false);

  const activeReplay = tactical.goalReplays[selectedReplayIdx] || tactical.goalReplays[0];

  useEffect(() => {
    if (!isReplaying || !activeReplay) return;
    if (replayStep >= activeReplay.nodes.length - 1) {
      setIsReplaying(false);
      return;
    }
    const t = window.setTimeout(() => setReplayStep((s) => s + 1), 650);
    return () => window.clearTimeout(t);
  }, [isReplaying, replayStep, activeReplay]);

  const startReplay = () => {
    setReplayStep(0);
    setIsReplaying(true);
  };

  return (
    <div className="space-y-5">
      {/* Live Win Probability Bar */}
      <div className="bento-tile p-4 sm:p-5">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold">
          <span className="flex min-w-0 items-center gap-1.5 text-[#22C55E] tabular-nums">
            <TeamCrest name={match.home_name} short={match.home_short} logo={match.home_logo} fallbackLogos={match.home_logos} color={match.home_color} size="xs" />
            <span className="truncate">{match.home_short} Win {tactical.winProbability.home}%</span>
          </span>
          <span className="shrink-0 text-muted-foreground tabular-nums">Draw {tactical.winProbability.draw}%</span>
          <span className="flex min-w-0 items-center gap-1.5 text-[#3B82F6] tabular-nums">
            <span className="truncate">{match.away_short} Win {tactical.winProbability.away}%</span>
            <TeamCrest name={match.away_name} short={match.away_short} logo={match.away_logo} fallbackLogos={match.away_logos} color={match.away_color} size="xs" />
          </span>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-surface-2 shadow-inner">
          <div className="bg-[#22C55E] transition-all duration-500" style={{ width: `${tactical.winProbability.home}%` }} />
          <div className="bg-slate-500 transition-all duration-500" style={{ width: `${tactical.winProbability.draw}%` }} />
          <div className="bg-[#3B82F6] transition-all duration-500" style={{ width: `${tactical.winProbability.away}%` }} />
        </div>
      </div>

      {/* Attack Momentum Stacked Above 2D Animated Goal Build-Up Replay (Fits 40% Center Cleanly) */}
      <div className="grid grid-cols-1 gap-5">
        {/* Attack Momentum Graph */}
        <div className="bento-tile p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#22C55E]" />
              <h3 className="font-heading text-sm font-extrabold">Attack Momentum</h3>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-bold">
              <span className="flex items-center gap-1.5 text-[#22C55E]">
                <span className="h-2 w-2 rounded-full bg-[#22C55E]" /> {match.home_short}
              </span>
              <span className="flex items-center gap-1.5 text-[#3B82F6]">
                <span className="h-2 w-2 rounded-full bg-[#3B82F6]" /> {match.away_short}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border/60 bg-[#0B1220] p-3 shadow-[0_14px_28px_-14px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]">
            <svg viewBox="0 0 360 120" className="h-36 w-full" role="img" aria-label="Attack Momentum chart">
              <line x1="0" y1="60" x2="360" y2="60" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
              <line x1="180" y1="6" x2="180" y2="114" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
              {tactical.momentum.map((pt) => {
                const x = (pt.minute / 90) * 354 + 2;
                const h = Math.max(3, (Math.abs(pt.value) / 100) * 50);
                const isHome = pt.value >= 0;
                return (
                  <g key={pt.minute}>
                    <rect
                      x={x}
                      y={isHome ? 60 - h : 60}
                      width="3"
                      height={h}
                      rx="1"
                      fill={isHome ? '#22C55E' : '#3B82F6'}
                      opacity={0.9}
                    >
                      <title>{`${pt.minute}' · ${isHome ? match.home_short : match.away_short} Pressure ${Math.abs(pt.value)}`}</title>
                    </rect>
                    {pt.icon === 'goal_home' && <circle cx={x + 1.5} cy={9} r="3.8" fill="#22C55E" stroke="#fff" strokeWidth="1" />}
                    {pt.icon === 'goal_away' && <circle cx={x + 1.5} cy={111} r="3.8" fill="#3B82F6" stroke="#fff" strokeWidth="1" />}
                    {pt.icon === 'card' && <rect x={x} y={56} width="3.5" height="6" fill="#F59E0B" />}
                  </g>
                );
              })}
              <text x="4" y="116" fill="#94a3b8" fontSize="8">1&apos;</text>
              <text x="174" y="116" fill="#94a3b8" fontSize="8">HT</text>
              <text x="342" y="116" fill="#94a3b8" fontSize="8">90&apos;</text>
            </svg>
          </div>
        </div>

        {/* 2D Animated Goal Build-Up Replay */}
        {activeReplay && (
          <div className="bento-tile p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TeamCrest
                  name={activeReplay.team === 'home' ? match.home_name : match.away_name}
                  short={activeReplay.team === 'home' ? match.home_short : match.away_short}
                  logo={activeReplay.team === 'home' ? match.home_logo : match.away_logo}
                  fallbackLogos={activeReplay.team === 'home' ? match.home_logos : match.away_logos}
                  size="xs"
                />
                <div>
                  <h3 className="font-heading text-sm font-extrabold">2D Goal Build-Up Replay</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {activeReplay.minute}&apos; · {activeReplay.scorer} ({activeReplay.xg} xG)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={startReplay}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-extrabold text-primary-foreground shadow-sm"
              >
                {isReplaying ? <RotateCcw className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3 fill-current" />}
                {isReplaying ? 'Playing' : 'Replay'}
              </button>
            </div>

            {tactical.goalReplays.length > 1 && (
              <div className="mb-2.5 flex flex-wrap gap-1">
                {tactical.goalReplays.map((g, i) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSelectedReplayIdx(i);
                      setReplayStep(g.nodes.length - 1);
                      setIsReplaying(false);
                    }}
                    className={`rounded-md px-2 py-1 text-[10px] font-bold tabular-nums ${
                      i === selectedReplayIdx
                        ? 'bg-[#22C55E]/20 text-[#22C55E]'
                        : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {g.minute}&apos; {g.scorer.split(' ').slice(-1)[0]}
                  </button>
                ))}
              </div>
            )}

            <div className="relative overflow-hidden rounded-xl border border-[#22C55E]/35 bg-gradient-to-r from-[#0d351e] via-[#124a29] to-[#0d351e] p-2 shadow-[0_14px_28px_-14px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)]">
              <svg viewBox="0 0 100 66" className="h-36 w-full" role="img" aria-label="2D goal pass sequence schematic">
                <rect x="2" y="3" width="96" height="60" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.6" />
                <line x1="50" y1="3" x2="50" y2="63" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
                <circle cx="50" cy="33" r="9" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
                <rect x="2" y="16" width="14" height="34" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
                <rect x="84" y="16" width="14" height="34" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />

                {activeReplay.nodes.map((node, idx) => {
                  if (idx === 0 || idx > replayStep) return null;
                  const prev = activeReplay.nodes[idx - 1];
                  const isFinalShot = idx === activeReplay.nodes.length - 1;
                  return (
                    <line
                      key={`line-${idx}`}
                      x1={prev.x}
                      y1={(prev.y / 100) * 60 + 3}
                      x2={node.x}
                      y2={(node.y / 100) * 60 + 3}
                      stroke={isFinalShot ? '#F59E0B' : '#22C55E'}
                      strokeWidth={isFinalShot ? '1.6' : '1.1'}
                      strokeDasharray={isFinalShot ? 'none' : '2 1.5'}
                    />
                  );
                })}

                {activeReplay.nodes.map((node, idx) => {
                  if (idx > replayStep) return null;
                  const cy = (node.y / 100) * 60 + 3;
                  const isCurrent = idx === replayStep;
                  const isGoal = idx === activeReplay.nodes.length - 1;
                  return (
                    <g key={`pt-${idx}`}>
                      <circle
                        cx={node.x}
                        cy={cy}
                        r={isGoal ? 3.2 : isCurrent ? 2.8 : 2.1}
                        fill={isGoal ? '#EF4444' : activeReplay.team === 'home' ? '#22C55E' : '#3B82F6'}
                        stroke="#ffffff"
                        strokeWidth="0.7"
                      />
                      <text x={node.x} y={cy - 4.2} textAnchor="middle" fill="#ffffff" fontSize="3.4" fontWeight="700">
                        {node.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* Chronological Split Event Timeline (Home Left / Away Right) */}
      <div className="bento-tile p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-heading text-base font-extrabold">Match Events Timeline</h3>
          <span className="text-[11px] text-muted-foreground">Tap any event to animate broadcast card</span>
        </div>

        {tactical.varAlert?.active && (
          <div className="mb-3 flex items-center justify-between rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3.5 py-2 text-xs font-bold text-[#F59E0B]">
            <span className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" />
              VAR {tactical.varAlert.minute}&apos; — {tactical.varAlert.decision}
            </span>
            <span className="text-[10px] uppercase tracking-wider">Confirmed</span>
          </div>
        )}

        {match.events?.length ? (
          <div className="space-y-2">
            {match.events.map((ev, i) => {
              const detailLower = `${ev.detail || ''} ${ev.type || ''}`.toLowerCase();
              const isGoal = ev.type === 'Goal' || detailLower.includes('goal') || detailLower.includes('penalty');
              const isRed = detailLower.includes('red');
              const isYellow = detailLower.includes('yellow');
              const isHome = ev.team === 'home';
              const minLabel = `${ev.minute}${ev.added_time ? `+${ev.added_time}` : ''}'`;

              return (
                <button
                  key={`${ev.minute}-${ev.player}-${i}`}
                  type="button"
                  onClick={() => onSelectEvent(ev, i)}
                  className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-transparent bg-surface-2 px-3 py-2 text-xs transition hover:border-primary/40"
                >
                  <div className="flex items-center justify-end gap-2 text-right">
                    {isHome && (
                      <>
                        <div className="min-w-0">
                          <div className="truncate font-bold text-foreground">{ev.player}</div>
                          <div className="truncate text-[10px] text-muted-foreground">{ev.detail}</div>
                        </div>
                        {isGoal ? (
                          <Flame className="h-4 w-4 shrink-0 text-[#22C55E]" />
                        ) : isRed ? (
                          <span className="inline-block h-3.5 w-2.5 shrink-0 rounded-[2px] bg-[#EF4444]" />
                        ) : isYellow ? (
                          <span className="inline-block h-3.5 w-2.5 shrink-0 rounded-[2px] bg-[#F59E0B]" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        )}
                      </>
                    )}
                  </div>

                  <span className="rounded-md bg-background/80 px-2 py-1 font-mono text-[11px] font-extrabold text-primary tabular-nums">
                    {minLabel}
                  </span>

                  <div className="flex items-center justify-start gap-2 text-left">
                    {!isHome && (
                      <>
                        {isGoal ? (
                          <Flame className="h-4 w-4 shrink-0 text-[#3B82F6]" />
                        ) : isRed ? (
                          <span className="inline-block h-3.5 w-2.5 shrink-0 rounded-[2px] bg-[#EF4444]" />
                        ) : isYellow ? (
                          <span className="inline-block h-3.5 w-2.5 shrink-0 rounded-[2px] bg-[#F59E0B]" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-bold text-foreground">{ev.player}</div>
                          <div className="truncate text-[10px] text-muted-foreground">{ev.detail}</div>
                        </div>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Split timeline (goals, VAR decisions, cards, substitutions &amp; added time) populates live after kick-off.
          </p>
        )}
      </div>
    </div>
  );
};
