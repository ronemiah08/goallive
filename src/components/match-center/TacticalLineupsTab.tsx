import React, { useState } from 'react';
import { Cloud, MapPin, ShieldAlert, User, Users, X } from 'lucide-react';
import { CountryFlag } from '../MediaBadges';
import { TeamCrest } from '../TeamCrest';
import { getRatingBadgeClasses } from '../../utils';
import type { TacticalPackData, TacticalPlayer } from './TacticalOverviewTab';

type OverlayMode = 'rating' | 'age' | 'nationality' | 'ga';

interface Props {
  tactical: TacticalPackData;
}

const PlayerAvatarCircle: React.FC<{
  player: TacticalPlayer;
  sizeClass?: string;
  textClass?: string;
  className?: string;
}> = ({ player, sizeClass = 'h-10 w-10', textClass = 'text-xs', className = '' }) => {
  const candidates = React.useMemo(() => {
    const out: string[] = [];
    if (player.photo) out.push(player.photo);
    if (Array.isArray(player.photos)) {
      for (const u of player.photos) {
        if (u && !out.includes(u)) out.push(u);
      }
    }
    return out;
  }, [player.photo, player.photos]);
  const [idx, setIdx] = useState(0);
  const src = candidates[idx];

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/85 bg-[#0B1220] font-heading font-extrabold text-white shadow-[0_8px_16px_-4px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.28)] ${sizeClass} ${textClass} ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt={player.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setIdx((i) => i + 1)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <span>{player.number}</span>
      )}
    </div>
  );
};

export const TacticalLineupsTab: React.FC<Props> = ({ tactical }) => {
  const [overlay, setOverlay] = useState<OverlayMode>('rating');
  const [activeSide, setActiveSide] = useState<'home' | 'away'>('home');
  const [selectedPlayer, setSelectedPlayer] = useState<{ side: 'home' | 'away'; player: TacticalPlayer } | null>(null);

  const activeTeam = activeSide === 'home' ? tactical.tacticalLineups.home : tactical.tacticalLineups.away;
  const ctx = tactical.tacticalLineups.context;

  const badgeText = (p: TacticalPlayer) => {
    if (overlay === 'rating') return p.rating.toFixed(1);
    if (overlay === 'age') return `${p.age}y`;
    if (overlay === 'nationality') return p.nationality;
    return p.seasonGA;
  };

  return (
    <div className="space-y-5">
      {/* Controls: Team Selector + Overlay Filter */}
      <div className="bento-tile flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['home', 'away'] as const).map((side) => {
            const team = side === 'home' ? tactical.tacticalLineups.home : tactical.tacticalLineups.away;
            return (
              <button
                key={side}
                type="button"
                onClick={() => setActiveSide(side)}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                  activeSide === side
                    ? side === 'home'
                      ? 'bg-[#22C55E] text-[#052e16] shadow-sm'
                      : 'bg-[#3B82F6] text-white shadow-sm'
                    : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                }`}
              >
                <TeamCrest name={team.team} logo={team.teamLogo} fallbackLogos={team.teamLogos} size="xs" />
                <span>{team.team} ({team.formation})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'rating', label: 'Match Rating' },
              { id: 'age', label: 'Age' },
              { id: 'nationality', label: 'Nationality' },
              { id: 'ga', label: 'Season G/A' },
            ] as Array<{ id: OverlayMode; label: string }>
          ).map((ov) => (
            <button
              key={ov.id}
              type="button"
              onClick={() => setOverlay(ov.id)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                overlay === ov.id
                  ? 'bg-primary/20 text-primary'
                  : 'bg-surface-2 text-muted-foreground hover:text-foreground'
              }`}
            >
              {ov.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2D Formation Pitch Stacked Above Squad List (Fits 40% Center Column Cleanly) */}
      <div className="grid grid-cols-1 gap-5">
        <div className="bento-tile p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2 font-heading font-extrabold">
              <TeamCrest name={activeTeam.team} logo={activeTeam.teamLogo} fallbackLogos={activeTeam.teamLogos} size="xs" />
              <span>{activeTeam.team} · Formation {activeTeam.formation}</span>
            </span>
            <span className="text-[11px] text-muted-foreground">Tap player for Heatmap &amp; Card</span>
          </div>

          <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-[#22C55E]/40 bg-gradient-to-b from-[#0f3d22] via-[#13522d] to-[#0c311b] shadow-[0_16px_34px_-14px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.16)]">
            <svg viewBox="0 0 100 125" className="absolute inset-0 h-full w-full opacity-35" aria-hidden="true">
              <rect x="4" y="4" width="92" height="117" fill="none" stroke="white" strokeWidth="0.7" />
              <line x1="4" y1="62.5" x2="96" y2="62.5" stroke="white" strokeWidth="0.7" />
              <circle cx="50" cy="62.5" r="11" fill="none" stroke="white" strokeWidth="0.7" />
              <rect x="26" y="4" width="48" height="16" fill="none" stroke="white" strokeWidth="0.7" />
              <rect x="26" y="105" width="48" height="16" fill="none" stroke="white" strokeWidth="0.7" />
            </svg>

            {activeTeam.players.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPlayer({ side: activeSide, player: p })}
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
                className="group absolute -translate-x-1/2 -translate-y-1/2 text-center transition-transform hover:scale-110"
              >
                <div className="relative mx-auto w-fit">
                  <PlayerAvatarCircle player={p} sizeClass="h-10 w-10" />
                  <span
                    className={`absolute -right-2 -top-2 rounded-md border px-1 py-0.5 font-mono text-[9px] font-extrabold tabular-nums shadow-md ${
                      overlay === 'rating'
                        ? getRatingBadgeClasses(p.rating)
                        : 'border-white/25 bg-[#111827] text-white'
                    }`}
                  >
                    {badgeText(p)}
                  </span>
                </div>
                <div className="mt-1 max-w-[78px] truncate rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                  {p.name.split(' ').slice(-1)[0]}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Starting XI List & Substitutes */}
        <div className="space-y-4">
          <div className="bento-tile p-4">
            <h3 className="mb-2.5 font-heading text-sm font-extrabold">Starting XI · Live Ratings</h3>
            <div className="space-y-1.5">
              {activeTeam.players.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlayer({ side: activeSide, player: p })}
                  className="flex w-full items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-left text-xs transition hover:border hover:border-primary/40"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <PlayerAvatarCircle player={p} sizeClass="h-8 w-8" textClass="text-[10px]" className="border border-border/80" />
                    <span className="w-5 shrink-0 font-mono font-extrabold text-primary tabular-nums">{p.number}</span>
                    <div className="min-w-0">
                      <div className="truncate font-bold">{p.name}</div>
                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <CountryFlag country={p.nationality} className="h-2.5 w-3.5" />
                        <span className="truncate">{p.pos} · {p.nationality} · {p.age}y · {p.seasonGA}</span>
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${getRatingBadgeClasses(
                      p.rating
                    )}`}
                  >
                    {p.rating.toFixed(1)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="bento-tile p-4">
            <h3 className="mb-2 font-heading text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              Impact Substitutes
            </h3>
            <div className="space-y-1.5">
              {activeTeam.subs.map((s) => (
                <div key={s.name} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs">
                  <div>
                    <span className="font-bold">{s.name}</span>
                    <span className="ml-2 text-[10px] text-muted-foreground">
                      {s.pos} · On {s.minuteIn}&apos;
                    </span>
                  </div>
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${getRatingBadgeClasses(s.rating)}`}>
                    {s.rating.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Match Context Footer: Managers, Referee, Venue, Weather & Missing Players */}
      <div className="bento-tile grid grid-cols-1 gap-4 p-4 text-xs sm:grid-cols-2">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
            <Users className="h-3.5 w-3.5 text-primary" /> Managers
          </div>
          <div className="font-semibold">{ctx.homeManager}</div>
          <div className="text-muted-foreground">{ctx.awayManager}</div>
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
            <User className="h-3.5 w-3.5 text-[#F59E0B]" /> Match Referee
          </div>
          <div className="flex items-center gap-1.5 font-semibold">
            <CountryFlag country={ctx.referee.country} className="h-3 w-4" />
            <span>{ctx.referee.name} ({ctx.referee.country})</span>
          </div>
          <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
            Avg {ctx.referee.avgYellow} YC · {ctx.referee.avgRed} RC / game
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
            <MapPin className="h-3.5 w-3.5 text-[#3B82F6]" /> Stadium &amp; Weather
          </div>
          <div className="font-semibold">
            {ctx.stadium} ({ctx.attendance})
          </div>
          <div className="flex items-center gap-1 text-muted-foreground">
            <Cloud className="h-3 w-3" /> {ctx.weather}
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
            <ShieldAlert className="h-3.5 w-3.5 text-[#EF4444]" /> Missing / Doubtful
          </div>
          {ctx.injuries.map((inj) => (
            <div key={inj.player} className="truncate">
              <span className="font-bold text-[#EF4444]">{inj.team}</span> {inj.player} ·{' '}
              <span className="text-muted-foreground">{inj.reason}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Player Match Drawer (Slide-Over Modal with Touch Heatmap) */}
      {selectedPlayer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={() => setSelectedPlayer(null)}
        >
          <div
            className="h-full w-full max-w-md overflow-y-auto border-l border-white/10 bg-[#111827] p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <PlayerAvatarCircle player={selectedPlayer.player} sizeClass="h-12 w-12" textClass="text-sm" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs font-extrabold">
                      #{selectedPlayer.player.number}
                    </span>
                    <CountryFlag country={selectedPlayer.player.nationality} className="h-3 w-4" />
                    <span className="text-xs font-bold text-slate-400">
                      {selectedPlayer.player.pos} · {selectedPlayer.player.nationality} · {selectedPlayer.player.age}y
                    </span>
                  </div>
                  <h3 className="mt-1 font-heading text-xl font-extrabold">{selectedPlayer.player.name}</h3>
                  <p className="text-xs text-slate-400">Season: {selectedPlayer.player.seasonGA}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-lg border px-2.5 py-1 font-mono text-sm font-extrabold tabular-nums ${getRatingBadgeClasses(
                    selectedPlayer.player.rating
                  )}`}
                >
                  {selectedPlayer.player.rating.toFixed(1)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPlayer(null)}
                  className="rounded-lg bg-white/10 p-2 text-slate-300 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* SVG Touch Heatmap */}
            <div className="mt-4">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Match Touch Heatmap
              </div>
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#22C55E]/30 bg-[#0d351e]">
                <svg viewBox="0 0 100 64" className="h-full w-full">
                  <defs>
                    <radialGradient id="heatBlob">
                      <stop offset="0%" stopColor="#EF4444" stopOpacity="0.85" />
                      <stop offset="45%" stopColor="#F59E0B" stopOpacity="0.55" />
                      <stop offset="100%" stopColor="#22C55E" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  <rect x="2" y="2" width="96" height="60" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
                  <line x1="50" y1="2" x2="50" y2="62" stroke="rgba(255,255,255,0.25)" strokeWidth="0.6" />
                  <circle cx="50" cy="32" r="9" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="0.6" />
                  {selectedPlayer.player.heatZones.map((hz, i) => (
                    <circle
                      key={i}
                      cx={hz.x}
                      cy={(hz.y / 100) * 60 + 2}
                      r={10 + hz.intensity * 10}
                      fill="url(#heatBlob)"
                    />
                  ))}
                </svg>
              </div>
            </div>

            {/* Detailed Player Telemetry */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              {[
                { label: 'Minutes Played', val: `${selectedPlayer.player.stats.minutes}'` },
                { label: 'Total Touches', val: selectedPlayer.player.stats.touches },
                { label: 'Pass Accuracy', val: `${selectedPlayer.player.stats.passAccuracy}%` },
                { label: 'Key Passes', val: selectedPlayer.player.stats.keyPasses },
                { label: 'Shots / xG', val: `${selectedPlayer.player.stats.shots} (${selectedPlayer.player.stats.xg})` },
                { label: 'Duels Won', val: selectedPlayer.player.stats.duelsWon },
                { label: 'Progressive Carries', val: selectedPlayer.player.stats.progressiveCarries },
                {
                  label: selectedPlayer.player.pos === 'GK' ? 'Saves' : 'Tackles + Int.',
                  val:
                    selectedPlayer.player.pos === 'GK'
                      ? selectedPlayer.player.stats.saves
                      : selectedPlayer.player.stats.tacklesInterceptions,
                },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-white/10 bg-[#0B1220] p-3">
                  <div className="text-[10px] text-slate-400">{stat.label}</div>
                  <div className="mt-1 font-mono text-base font-extrabold tabular-nums text-white">{stat.val}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
