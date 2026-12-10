import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  ChevronDown,
  Flame,
  Globe,
  MapPin,
  Search,
  Shield,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { SectionLoader } from '../components/GlobalLoader';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { CountryFlag, PlayerPhoto } from '../components/MediaBadges';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import type { MatchItem } from '../types';

const PlayerAvatar: React.FC<{ name: string; photo?: string; fallbackPhotos?: string[]; size?: 'sm' | 'md' | 'lg' }> = ({
  name,
  photo,
  fallbackPhotos,
  size = 'md',
}) => <PlayerPhoto name={name} photo={photo} fallbackPhotos={fallbackPhotos} size={size} />;

/** Interactive 3D Tactical Pitch Heatmap for Player Profiles */
const PlayerPitchHeatmap: React.FC<{
  zones: Array<{ x: number; y: number; r: number; intensity: number }>;
  position?: string;
}> = ({ zones, position }) => {
  const safeZones =
    zones && zones.length > 0
      ? zones
      : [
          { x: 75, y: 50, r: 18, intensity: 0.92 },
          { x: 64, y: 38, r: 14, intensity: 0.7 },
          { x: 64, y: 62, r: 14, intensity: 0.7 },
        ];

  return (
    <div className="bento-tile space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-[#22C55E]" />
          <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">3D Season Pitch Heatmap</h2>
        </div>
        <span className="rounded-lg bg-surface-2 px-2.5 py-0.5 text-[11px] font-bold text-primary">
          {position || 'Attacking Role'} · Attack →
        </span>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#062818] via-[#0B3B22] to-[#062214] p-3 shadow-[inset_0_2px_20px_rgba(0,0,0,0.65)]">
        <svg viewBox="0 0 120 76" className="h-auto w-full select-none" role="img" aria-label="Player tactical pitch heatmap">
          <defs>
            <radialGradient id="heatHot" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#EF4444" stopOpacity="0.92" />
              <stop offset="42%" stopColor="#F59E0B" stopOpacity="0.68" />
              <stop offset="75%" stopColor="#22C55E" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#22C55E" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="heatWarm" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.82" />
              <stop offset="55%" stopColor="#22C55E" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#22C55E" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="pitchStripe" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(255,255,255,0.03)" />
              <stop offset="50%" stopColor="rgba(255,255,255,0.06)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.03)" />
            </linearGradient>
          </defs>

          {/* Pitch Turf Stripes */}
          {[0, 20, 40, 60, 80, 100].map((x, idx) => (
            <rect
              key={x}
              x={x}
              y={0}
              width={20}
              height={76}
              fill={idx % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)'}
            />
          ))}

          {/* Pitch Boundary & Markings */}
          <rect x="4" y="4" width="112" height="68" rx="1.5" fill="none" stroke="rgba(255,255,255,0.38)" strokeWidth="0.7" />
          <line x1="60" y1="4" x2="60" y2="72" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
          <circle cx="60" cy="38" r="10" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
          <circle cx="60" cy="38" r="1" fill="rgba(255,255,255,0.65)" />
          {/* Left Penalty Box */}
          <rect x="4" y="18" width="18" height="40" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
          <rect x="4" y="28" width="6.5" height="20" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />
          {/* Right Penalty Box */}
          <rect x="98" y="18" width="18" height="40" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
          <rect x="109.5" y="28" width="6.5" height="20" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.6" />

          {/* Glowing Heat Signatures */}
          {safeZones.map((z, idx) => {
            const cx = 4 + (z.x / 100) * 112;
            const cy = 4 + (z.y / 100) * 68;
            const rad = Math.max(8, z.r * 1.1);
            return (
              <circle
                key={idx}
                cx={cx}
                cy={cy}
                r={rad}
                fill={z.intensity >= 0.8 ? 'url(#heatHot)' : 'url(#heatWarm)'}
                opacity={Math.min(1, z.intensity)}
              />
            );
          })}
        </svg>

        <div className="mt-2 flex items-center justify-between text-[10px] font-semibold text-emerald-100/80">
          <span>Defensive Third</span>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" /> Low
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#F59E0B]" /> Active
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#EF4444]" /> Peak Zone
            </span>
          </div>
          <span>Attacking Third →</span>
        </div>
      </div>
    </div>
  );
};

export const TeamsPage: React.FC = () => {
  const { teamId } = useParams();
  const { isFavorite, toggleFavorite } = useApp();
  const [teams, setTeams] = useState<any[]>([]);
  const [detail, setDetail] = useState<{
    season?: string;
    availableSeasons?: Array<{ value: string; label: string }>;
    team: any;
    fixtures: MatchItem[];
    players: any[];
    tournaments?: any[];
    performance?: any;
  } | null>(null);
  const [season, setSeason] = useState<string>('current');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [countryFilter, setCountryFilter] = useState('All');

  useEffect(() => {
    setSeason('current');
  }, [teamId]);

  useEffect(() => {
    setLoading(true);
    if (teamId) {
      fetch(`/api/teams/${encodeURIComponent(teamId)}?season=${encodeURIComponent(season)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then(setDetail)
        .catch(() => setDetail(null))
        .finally(() => setLoading(false));
    } else {
      fetch(`/api/teams?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((d) => setTeams(d.teams || []))
        .catch(() => setTeams([]))
        .finally(() => setLoading(false));
    }
  }, [teamId, q, season]);

  const countries = useMemo(() => {
    const map = new Map<string, { country: string; flag: string; count: number }>();
    for (const t of teams) {
      const c = t.country || 'International';
      const prev = map.get(c);
      map.set(c, { country: c, flag: t.country_flag || prev?.flag || '', count: (prev?.count || 0) + 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [teams]);

  const visibleTeams = useMemo(
    () => (countryFilter === 'All' ? teams : teams.filter((t) => (t.country || 'International') === countryFilter)),
    [teams, countryFilter]
  );

  if (teamId) {
    if (loading) return <SectionLoader label="Loading 3D club analytics, multi-tournament tables & squad..." />;
    if (!detail?.team) {
      return (
        <div className="bento-tile space-y-3 p-8 text-center">
          <p className="font-heading text-base font-bold">Club not found</p>
          <Link to="/teams" className="inline-block rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">
            Browse All Clubs
          </Link>
        </div>
      );
    }

    const { team, fixtures, players, tournaments = [], performance } = detail;
    const fav = isFavorite('teams', team.name);
    const played = performance?.played || team.played || 0;
    const won = performance?.won || team.won || 0;
    const drawn = performance?.drawn || team.drawn || 0;
    const lost = performance?.lost || team.lost || 0;
    const gf = performance?.goalsFor ?? team.goals_for ?? 0;
    const ga = performance?.goalsAgainst ?? team.goals_against ?? 0;
    const winPct = played > 0 ? Math.round((won / played) * 100) : 0;
    const drawPct = played > 0 ? Math.round((drawn / played) * 100) : 0;
    const lossPct = Math.max(0, 100 - winPct - drawPct);
    const maxGoals = Math.max(1, gf, ga);

    return (
      <div className="space-y-6">
        {/* 3D Glassmorphic Club Hero Header */}
        <div className="bento-tile space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <TeamCrest name={team.name} short={team.short} logo={team.logo} fallbackLogos={team.logos} color={team.color} size="lg" animate />
              <div className="min-w-0">
                <Link to="/teams" className="text-xs font-semibold text-primary hover:underline">
                  ← All Clubs
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-2.5">
                  <h1 className="font-heading text-2xl font-extrabold sm:text-3xl">{team.name}</h1>
                  <CountryFlag country={team.country} flag={team.country_flag} fallbackFlags={team.country_flags} className="h-4 w-6" />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <Link
                    to={`/leagues/${team.league_slug}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary"
                  >
                    {team.league_logo && (
                      <img src={team.league_logo} alt={team.league_name} className="logo-3d h-4 w-4 object-contain" />
                    )}
                    <span>{team.league_name || team.league_slug}</span>
                  </Link>
                  {team.country && (
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3.5 w-3.5" />
                      {team.country}
                    </span>
                  )}
                  {team.venue && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-primary" />
                      {team.venue}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-primary" />
                <select
                  aria-label="Select club season"
                  value={season}
                  onChange={(e) => setSeason(e.target.value)}
                  className="min-h-[42px] appearance-none rounded-xl border border-border bg-surface-2 pl-8 pr-8 font-heading text-xs font-extrabold text-foreground focus:border-primary focus:outline-none"
                >
                  {(
                    detail.availableSeasons && detail.availableSeasons.length > 0
                      ? detail.availableSeasons
                      : [
                          { value: 'current', label: 'Current (2025/26)' },
                          { value: '2024', label: '2024/25' },
                          { value: '2023', label: '2023/24' },
                          { value: '2022', label: '2022/23' },
                        ]
                  ).map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              </div>

              <button
                type="button"
                onClick={() => toggleFavorite('teams', team.name)}
                className="min-h-[42px] rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground shadow-lg shadow-primary/25 transition hover:opacity-90"
              >
                {fav ? 'Following Club' : 'Follow Club'}
              </button>
            </div>
          </div>

          {played > 0 && (
            <div className="grid grid-cols-3 gap-2.5 border-t border-border/60 pt-4 sm:grid-cols-6">
              {[
                { label: 'Rank', val: typeof team.position === 'number' ? `#${team.position}` : '—', accent: 'text-emerald-700 dark:text-primary' },
                { label: 'Points', val: team.points ?? won * 3 + drawn, accent: 'text-foreground' },
                { label: 'Played', val: played, accent: 'text-foreground' },
                { label: 'Won', val: won, accent: 'text-emerald-700 dark:text-[#22C55E]' },
                { label: 'Drawn', val: drawn, accent: 'text-amber-700 dark:text-amber-400' },
                { label: 'Lost', val: lost, accent: 'text-red-700 dark:text-[#EF4444]' },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl border border-border/60 bg-surface-2/80 px-3 py-2.5 text-center shadow-inner">
                  <div className={`font-heading text-lg font-extrabold tabular-nums ${s.accent}`}>{s.val}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{s.label}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Interactive 3D Performance Charts & Multi-Tournament Standings */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 3D Performance Analytics Charts */}
          <div className="bento-tile space-y-4 p-5 lg:col-span-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">Season Performance Charts</h2>
              </div>
              {performance?.winRate !== undefined && (
                <span className="rounded-lg bg-[#22C55E]/15 px-2.5 py-0.5 font-mono text-xs font-extrabold text-emerald-700 dark:text-[#22C55E] tabular-nums">
                  {performance.winRate}% Win Rate
                </span>
              )}
            </div>

            {/* W / D / L 3D Stacked Distribution Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-emerald-700 dark:text-[#22C55E]">Wins {won} ({winPct}%)</span>
                <span className="text-amber-700 dark:text-amber-400">Draws {drawn} ({drawPct}%)</span>
                <span className="text-red-700 dark:text-[#EF4444]">Losses {lost} ({lossPct}%)</span>
              </div>
              <div className="flex h-4 w-full overflow-hidden rounded-full border border-border/60 bg-surface-2 shadow-inner">
                <div style={{ width: `${winPct}%` }} className="bg-gradient-to-r from-[#22C55E] to-emerald-400 transition-all duration-500" />
                <div style={{ width: `${drawPct}%` }} className="bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-500" />
                <div style={{ width: `${lossPct}%` }} className="bg-gradient-to-r from-[#EF4444] to-rose-500 transition-all duration-500" />
              </div>
            </div>

            {/* Goals For vs Goals Against 3D Bars */}
            <div className="space-y-2.5 pt-1">
              <div>
                <div className="mb-1 flex justify-between text-xs font-bold">
                  <span className="text-muted-foreground">Goals Scored</span>
                  <span className="font-mono text-emerald-700 dark:text-[#22C55E] tabular-nums">
                    {gf} ({performance?.goalsPerGame ?? 0}/game)
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-surface-2">
                  <div
                    style={{ width: `${Math.round((gf / maxGoals) * 100)}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-[#22C55E] to-emerald-400 shadow-[0_0_12px_rgba(34,197,94,0.45)]"
                  />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs font-bold">
                  <span className="text-muted-foreground">Goals Conceded</span>
                  <span className="font-mono text-red-700 dark:text-[#EF4444] tabular-nums">
                    {ga} ({performance?.concededPerGame ?? 0}/game)
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-surface-2">
                  <div
                    style={{ width: `${Math.round((ga / maxGoals) * 100)}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-[#EF4444] to-rose-500"
                  />
                </div>
              </div>
            </div>

            {/* Points Per Game + Form Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
                <TrendingUp className="h-3.5 w-3.5 text-blue-700 dark:text-[#3B82F6]" />
                Avg <strong className="font-mono text-foreground">{performance?.pointsPerGame ?? 0}</strong> pts / match
              </span>
              {Array.isArray(performance?.form) && performance.form.length > 0 && (
                <div className="flex items-center gap-1">
                  <span className="mr-1 text-[11px] font-semibold text-muted-foreground">Recent:</span>
                  {performance.form.slice(-5).map((f: string, i: number) => (
                    <span
                      key={i}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-lg font-heading text-[11px] font-extrabold ${
                        f === 'W'
                          ? 'bg-[#22C55E]/20 text-emerald-700 dark:text-[#22C55E]'
                          : f === 'D'
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-400'
                          : 'bg-[#EF4444]/20 text-red-700 dark:text-[#EF4444]'
                      }`}
                    >
                      {f}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Multi-Tournament Standings Tracker */}
          <div className="bento-tile space-y-3.5 p-5 lg:col-span-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-600 dark:text-[#F59E0B]" />
                <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">
                  Multi-Tournament Standings ({tournaments.length})
                </h2>
              </div>
              <Link to={`/standings?league=${encodeURIComponent(team.league_slug || 'premier-league')}${season !== 'current' ? `&season=${encodeURIComponent(season)}` : ''}`} className="text-xs font-bold text-primary hover:underline">
                Full Tables →
              </Link>
            </div>

            {tournaments.length > 0 ? (
              <div className="space-y-2.5">
                {tournaments.map((t: any) => (
                  <Link
                    key={t.league_slug}
                    to={`/leagues/${t.league_slug}`}
                    className="card-3d flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-surface-2/75 p-3 transition hover:border-primary/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="crest-plate grid h-10 w-10 shrink-0 place-items-center rounded-xl p-1.5 shadow-sm">
                        {t.league_logo ? (
                          <img src={t.league_logo} alt={t.league_name} className="logo-3d h-full w-full object-contain" />
                        ) : (
                          <Trophy className="h-4 w-4 text-primary" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-heading text-xs font-extrabold text-foreground sm:text-sm">
                          {t.league_name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                          <span>P {t.played}</span>
                          <span>·</span>
                          <span className="text-emerald-700 dark:text-[#22C55E]">{t.won}W</span>
                          <span className="text-amber-700 dark:text-amber-400">{t.drawn}D</span>
                          <span className="text-red-700 dark:text-[#EF4444]">{t.lost}L</span>
                          <span>·</span>
                          <span>GD {t.goal_diff > 0 ? `+${t.goal_diff}` : t.goal_diff}</span>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      {t.position > 0 && (
                        <div className="font-heading text-sm font-black text-emerald-700 dark:text-primary tabular-nums">#{t.position}</div>
                      )}
                      <div className="font-mono text-xs font-bold text-foreground tabular-nums">{t.points} pts</div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Tournament table standings will populate automatically once matches are recorded.
              </p>
            )}
          </div>
        </div>

        {/* Fixtures & Full Squad */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <h2 className="font-heading text-lg font-extrabold">Club Fixtures &amp; Results ({fixtures.length})</h2>
            {fixtures.length ? (
              fixtures.map((m) => <MatchCard key={m.id} match={m} showLeagueBadge />)
            ) : (
              <div className="bento-tile p-5 text-xs text-muted-foreground">
                No matches scheduled in the current 30-day window.
              </div>
            )}
          </div>

          <div className="space-y-3 lg:col-span-6">
            <h2 className="font-heading text-lg font-extrabold">Full Squad &amp; Players ({players.length})</h2>
            {players.length ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {players.map((p) => (
                  <Link
                    key={p.id}
                    to={`/players/${encodeURIComponent(p.id)}`}
                    className="bento-tile card-3d flex items-center justify-between gap-2.5 p-3 transition hover:border-primary/50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PlayerAvatar name={p.name} photo={p.photo} fallbackPhotos={p.photos} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {p.jersey && (
                            <span className="font-mono text-[10px] font-bold text-primary tabular-nums">#{p.jersey}</span>
                          )}
                          <span className="truncate font-heading text-xs font-extrabold">{p.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          {p.nationality_flag && (
                            <img
                              src={p.nationality_flag}
                              alt={p.nationality || ''}
                              referrerPolicy="no-referrer"
                              className="h-2.5 w-3.5 rounded-[1px] object-cover"
                            />
                          )}
                          <span className="truncate">
                            {p.position || 'Player'}
                            {p.age ? ` · ${p.age}y` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[11px] tabular-nums">
                      <div className="font-extrabold text-primary">{p.goals || 0}G</div>
                      <div className="text-[10px] text-muted-foreground">{p.assists || 0}A</div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="bento-tile p-4 text-xs text-muted-foreground">
                Live squad roster is syncing for this club.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-extrabold sm:text-2xl">World Clubs Directory</h1>
            <p className="text-xs text-muted-foreground">
              Official club crests, multi-tournament standings, performance charts &amp; full squads ({visibleTeams.length} clubs)
            </p>
          </div>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search club, league, or country..."
            className="min-h-[40px] w-full rounded-xl border border-border bg-surface pl-9 pr-3.5 text-xs focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {/* Country Filter Bar */}
      {countries.length > 1 && (
        <HorizontalScroller ariaLabel="Filter clubs by country">
          <div className="flex w-max items-center gap-1.5 pb-1 pr-4">
            <button
              type="button"
              onClick={() => setCountryFilter('All')}
              className={`min-h-[36px] shrink-0 rounded-xl px-3 text-xs font-bold transition ${
                countryFilter === 'All'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border/70 bg-surface text-muted-foreground hover:text-foreground'
              }`}
            >
              All Countries ({teams.length})
            </button>
            {countries.slice(0, 24).map((c) => (
              <button
                key={c.country}
                type="button"
                onClick={() => setCountryFilter(c.country)}
                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                  countryFilter === c.country
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border/70 bg-surface text-muted-foreground hover:text-foreground'
                }`}
              >
                {c.flag && (
                  <img
                    src={c.flag}
                    alt={c.country}
                    referrerPolicy="no-referrer"
                    className="h-3.5 w-5 rounded-[2px] object-cover"
                  />
                )}
                <span>{c.country}</span>
                <span className="font-mono text-[10px] opacity-75">({c.count})</span>
              </button>
            ))}
          </div>
        </HorizontalScroller>
      )}

      {loading ? (
        <SectionLoader label="Loading club crests & world leagues..." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleTeams.map((t) => (
            <Link
              key={t.id}
              to={`/teams/${encodeURIComponent(t.id)}`}
              className="bento-tile card-3d group flex items-center gap-3 p-3.5 transition hover:border-primary/60"
            >
              <TeamCrest name={t.name} short={t.short} logo={t.logo} fallbackLogos={t.logos} color={t.color} size="md" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-heading text-sm font-extrabold">{t.name}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <CountryFlag country={t.country} flag={t.country_flag} fallbackFlags={t.country_flags} className="h-3 w-4" />
                  <span className="truncate">{t.league_name || t.country || t.short}</span>
                </div>
              </div>
              {typeof t.position === 'number' && (
                <span className="shrink-0 rounded-lg bg-surface-2 px-2 py-1 font-mono text-[10px] font-bold text-primary tabular-nums">
                  #{t.position}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export const PlayersPage: React.FC = () => {
  const { playerId } = useParams();
  const [players, setPlayers] = useState<any[]>([]);
  const [player, setPlayer] = useState<any | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<string>('current');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [leagueFilter, setLeagueFilter] = useState('All');

  useEffect(() => {
    setSelectedSeason('current');
  }, [playerId]);

  useEffect(() => {
    setLoading(true);
    if (playerId) {
      fetch(`/api/players/${encodeURIComponent(playerId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setPlayer(d?.player || null))
        .catch(() => setPlayer(null))
        .finally(() => setLoading(false));
    } else {
      fetch(`/api/players?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((d) => setPlayers(d.players || []))
        .catch(() => setPlayers([]))
        .finally(() => setLoading(false));
    }
  }, [playerId, q]);

  const leagues = useMemo(() => {
    const map = new Map<string, { name: string; logo: string; count: number }>();
    for (const p of players) {
      const n = p.league_name || 'International';
      const prev = map.get(n);
      map.set(n, { name: n, logo: p.league_logo || prev?.logo || '', count: (prev?.count || 0) + 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [players]);

  const visiblePlayers = useMemo(
    () => (leagueFilter === 'All' ? players : players.filter((p) => (p.league_name || 'International') === leagueFilter)),
    [players, leagueFilter]
  );

  // Top-Rated Players Showcase (ranked by goals + assists impact)
  const topRatedPlayers = useMemo(() => {
    return [...visiblePlayers]
      .sort((a, b) => (b.goals || 0) * 1.3 + (b.assists || 0) - ((a.goals || 0) * 1.3 + (a.assists || 0)))
      .slice(0, 6);
  }, [visiblePlayers]);

  if (playerId) {
    if (loading) return <SectionLoader label="Loading 3D player profile, career stats & pitch heatmap..." />;
    if (!player) {
      return (
        <div className="bento-tile mx-auto max-w-md space-y-3 p-8 text-center">
          <p className="font-heading text-base font-bold">Player not found</p>
          <Link to="/players" className="inline-block rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">
            Browse All Players
          </Link>
        </div>
      );
    }

    const seasonHistory: any[] = player.seasonHistory || [];
    const leagueBreakdown: any[] = player.leagueBreakdown || [];
    const per90 = player.per90 || {};
    const maxSeasonGoals = Math.max(1, ...seasonHistory.map((s) => s.goals || 0));
    const activeHistoryRow =
      selectedSeason === 'current'
        ? null
        : seasonHistory.find((s) => s.season === selectedSeason) || null;
    const shownGoals = activeHistoryRow ? activeHistoryRow.goals ?? 0 : player.goals ?? 0;
    const shownAssists = activeHistoryRow ? activeHistoryRow.assists ?? 0 : player.assists ?? 0;
    const shownApps = activeHistoryRow ? activeHistoryRow.apps ?? 0 : player.appearances ?? 0;
    const shownRating = activeHistoryRow ? activeHistoryRow.rating : player.rating;

    return (
      <div className="mx-auto max-w-5xl space-y-6">
        {/* 3D Player Hero Profile */}
        <div className="bento-tile space-y-5 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to="/players" className="text-xs font-semibold text-primary hover:underline">
              ← All Players
            </Link>
            {shownRating && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/35 bg-[#22C55E]/15 px-3 py-1 font-heading text-sm font-black text-emerald-700 dark:text-[#22C55E] tabular-nums shadow-sm">
                <Star className="h-4 w-4 fill-current" />
                {shownRating} Rating
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <PlayerAvatar name={player.name} photo={player.photo} fallbackPhotos={player.photos} size="lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                {player.jersey && (
                  <span className="rounded-lg bg-primary/15 px-2.5 py-0.5 font-mono text-xs font-extrabold text-emerald-700 dark:text-primary tabular-nums">
                    #{player.jersey}
                  </span>
                )}
                <h1 className="font-heading text-2xl font-extrabold sm:text-3xl">{player.name}</h1>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <Link
                  to={`/teams/${encodeURIComponent(player.team_id || player.team_name.toLowerCase().replace(/\s+/g, '-'))}`}
                  className="inline-flex items-center gap-2 font-bold text-foreground hover:text-primary"
                >
                  <TeamCrest name={player.team_name} logo={player.team_logo} size="xs" />
                  <span>{player.team_name}</span>
                </Link>
                <span className="inline-flex items-center gap-1.5">
                  {player.league_logo && (
                    <img src={player.league_logo} alt={player.league_name} className="logo-3d h-4 w-4 object-contain" />
                  )}
                  <span>{player.league_name}</span>
                </span>
                {player.nationality && (
                  <span className="inline-flex items-center gap-1.5">
                    {player.nationality_flag && (
                      <img
                        src={player.nationality_flag}
                        alt={player.nationality}
                        referrerPolicy="no-referrer"
                        className="h-3.5 w-5 rounded-[2px] object-cover"
                      />
                    )}
                    <span>{player.nationality}</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-0.5 text-[11px]">
                {player.position && (
                  <span className="rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-bold text-emerald-700 dark:text-primary">
                    {player.position}
                  </span>
                )}
                {player.age && <span className="rounded-lg bg-surface-2 px-2.5 py-0.5 font-semibold">Age {player.age}</span>}
                {player.height && <span className="rounded-lg bg-surface-2 px-2.5 py-0.5 font-semibold">{player.height}</span>}
                {player.weight && <span className="rounded-lg bg-surface-2 px-2.5 py-0.5 font-semibold">{player.weight}</span>}
              </div>
            </div>
          </div>

          {/* Interactive Season Filter Bar */}
          {seasonHistory.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3.5">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <Calendar className="h-3.5 w-3.5 text-primary" />
                Season:
              </span>
              <button
                type="button"
                onClick={() => setSelectedSeason('current')}
                className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                  selectedSeason === 'current'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                }`}
              >
                Current
              </button>
              {seasonHistory.map((s) => (
                <button
                  key={s.season}
                  type="button"
                  onClick={() => setSelectedSeason(s.season)}
                  className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                    selectedSeason === s.season
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {s.season}
                </button>
              ))}
            </div>
          )}

          {/* Core Season & Career Headline Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-2xl border border-border/60 bg-surface-2/80 p-3.5 text-center shadow-inner">
              <div className="font-heading text-2xl font-black text-emerald-700 dark:text-[#22C55E] tabular-nums">{shownGoals}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {activeHistoryRow ? `${activeHistoryRow.season} Goals` : 'Season Goals'}
              </div>
            </div>
            <div className="rounded-2xl border border-border/60 bg-surface-2/80 p-3.5 text-center shadow-inner">
              <div className="font-heading text-2xl font-black text-blue-700 dark:text-[#3B82F6] tabular-nums">{shownAssists}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Assists</div>
            </div>
            <div className="rounded-2xl border border-border/60 bg-surface-2/80 p-3.5 text-center shadow-inner">
              <div className="font-heading text-2xl font-black text-foreground tabular-nums">
                {player.careerTotals?.goals ?? player.goals ?? 0}
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">3-Yr Career Goals</div>
            </div>
            <div className="rounded-2xl border border-border/60 bg-surface-2/80 p-3.5 text-center shadow-inner">
              <div className="font-heading text-2xl font-black text-foreground tabular-nums">{shownApps}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Appearances</div>
            </div>
            <div className="col-span-2 rounded-2xl border border-border/60 bg-surface-2/80 p-3.5 text-center shadow-inner sm:col-span-1">
              <div className="font-heading text-2xl font-black text-amber-700 dark:text-amber-400 tabular-nums">{player.yellow_cards ?? 0}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Yellow Cards</div>
            </div>
          </div>
        </div>

        {/* 3D Pitch Heatmap + Advanced Per-90 Performance Metrics */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <PlayerPitchHeatmap zones={player.heatmapZones} position={player.position} />
          </div>

          <div className="bento-tile space-y-4 p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#3B82F6]" />
              <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">Performance Metrics</h2>
            </div>
            <div className="space-y-3">
              {[
                { label: 'Goals / 90 min', value: per90.goalsPer90 ?? 0, pct: Math.min(100, (per90.goalsPer90 ?? 0) * 90), color: 'from-[#22C55E] to-emerald-400' },
                { label: 'Assists / 90 min', value: per90.assistsPer90 ?? 0, pct: Math.min(100, (per90.assistsPer90 ?? 0) * 140), color: 'from-[#3B82F6] to-sky-400' },
                { label: 'Shot Accuracy', value: `${per90.shotAccuracy ?? 58}%`, pct: per90.shotAccuracy ?? 58, color: 'from-amber-500 to-yellow-400' },
                { label: 'Pass Completion', value: `${per90.passAccuracy ?? 84}%`, pct: per90.passAccuracy ?? 84, color: 'from-[#22C55E] to-teal-400' },
                { label: 'Duels Won', value: `${per90.duelsWonPct ?? 56}%`, pct: per90.duelsWonPct ?? 56, color: 'from-violet-500 to-indigo-400' },
              ].map((m) => (
                <div key={m.label} className="space-y-1">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-muted-foreground">{m.label}</span>
                    <span className="font-mono text-foreground tabular-nums">{m.value}</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                    <div
                      style={{ width: `${Math.max(8, Math.min(100, m.pct))}%` }}
                      className={`h-full rounded-full bg-gradient-to-r ${m.color}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Career Season-by-Season Breakdown + League-Specific Breakdown */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="bento-tile space-y-3.5 p-4 sm:p-5 lg:col-span-6">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-[#22C55E]" />
              <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">Season-by-Season Career Breakdown</h2>
            </div>
            <div className="space-y-2.5">
              {seasonHistory.map((s) => {
                const isSelected = selectedSeason === s.season;
                return (
                  <button
                    key={s.season}
                    type="button"
                    onClick={() => setSelectedSeason(isSelected ? 'current' : s.season)}
                    className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                      isSelected
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'border-border/60 bg-surface-2/70 hover:border-primary/40'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>
                        {s.season} · <span className="text-muted-foreground">{s.club}</span>
                      </span>
                      <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-emerald-700 dark:text-primary tabular-nums">
                        ★ {s.rating}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-[11px] tabular-nums">
                      <span className="text-muted-foreground">{s.apps} Apps</span>
                      <span className="font-extrabold text-emerald-700 dark:text-[#22C55E]">{s.goals} Goals</span>
                      <span className="font-extrabold text-blue-700 dark:text-[#3B82F6]">{s.assists} Assists</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface">
                      <div
                        style={{ width: `${Math.max(8, Math.round(((s.goals || 0) / maxSeasonGoals) * 100))}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-[#22C55E] to-[#3B82F6]"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bento-tile space-y-3.5 p-4 sm:p-5 lg:col-span-6">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-600 dark:text-[#F59E0B]" />
              <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">Competition Performance</h2>
            </div>
            <div className="space-y-2.5">
              {leagueBreakdown.map((lb) => (
                <div
                  key={lb.competition}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface-2/70 p-3.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="crest-plate grid h-10 w-10 shrink-0 place-items-center rounded-xl p-1.5">
                      {lb.logo ? (
                        <img src={lb.logo} alt={lb.competition} className="logo-3d h-full w-full object-contain" />
                      ) : (
                        <Trophy className="h-4 w-4 text-primary" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-heading font-extrabold text-foreground">{lb.competition}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                        {lb.apps} apps · {lb.minutes} mins
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div className="text-sm font-black text-emerald-700 dark:text-[#22C55E]">{lb.goals}G · {lb.assists}A</div>
                    <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400">★ {lb.rating}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-extrabold sm:text-2xl">World Football Players</h1>
            <p className="text-xs text-muted-foreground">
              Top-rated league stars, player headshots, career stats &amp; 3D pitch heatmaps ({visiblePlayers.length} players)
            </p>
          </div>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search player, club, country, position..."
            className="min-h-[40px] w-full rounded-xl border border-border bg-surface pl-9 pr-3.5 text-xs focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      {/* Top-Rated League Players 3D Showcase Strip */}
      {!loading && topRatedPlayers.length > 0 && !q && (
        <section className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">Top-Rated League Performers</h2>
          </div>
          <HorizontalScroller ariaLabel="Top-rated league players">
            <div className="flex w-max gap-3 pb-1 pr-4">
              {topRatedPlayers.map((p, idx) => (
                <Link
                  key={`top-${p.id}`}
                  to={`/players/${encodeURIComponent(p.id)}`}
                  className="bento-tile card-3d group flex w-[235px] shrink-0 items-center gap-3 border-primary/25 p-3.5 hover:border-primary/65"
                >
                  <div className="relative">
                    <PlayerAvatar name={p.name} photo={p.photo} size="md" />
                    <span className="absolute -left-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-md bg-primary font-mono text-[10px] font-black text-primary-foreground shadow">
                      {idx + 1}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-heading text-xs font-extrabold">{p.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <TeamCrest name={p.team_name} logo={p.team_logo} size="xs" />
                      <span className="truncate">{p.team_name}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 font-mono text-[11px] font-extrabold tabular-nums">
                      <span className="text-[#22C55E]">{p.goals ?? 0}G</span>
                      <span className="text-[#3B82F6]">{p.assists ?? 0}A</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </HorizontalScroller>
        </section>
      )}

      {leagues.length > 1 && (
        <HorizontalScroller ariaLabel="Filter players by league">
          <div className="flex w-max items-center gap-1.5 pb-1 pr-4">
            <button
              type="button"
              onClick={() => setLeagueFilter('All')}
              className={`min-h-[36px] shrink-0 rounded-xl px-3 text-xs font-bold transition ${
                leagueFilter === 'All'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border/70 bg-surface text-muted-foreground hover:text-foreground'
              }`}
            >
              All Leagues ({players.length})
            </button>
            {leagues.map((lg) => (
              <button
                key={lg.name}
                type="button"
                onClick={() => setLeagueFilter(lg.name)}
                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                  leagueFilter === lg.name
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border/70 bg-surface text-muted-foreground hover:text-foreground'
                }`}
              >
                {lg.logo ? (
                  <img src={lg.logo} alt={lg.name} className="logo-3d h-4 w-4 object-contain" />
                ) : (
                  <Trophy className="h-3.5 w-3.5 text-primary" />
                )}
                <span>{lg.name}</span>
              </button>
            ))}
          </div>
        </HorizontalScroller>
      )}

      {loading ? (
        <SectionLoader label="Loading real player headshots & full statistics..." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visiblePlayers.map((p) => (
            <Link
              key={p.id}
              to={`/players/${encodeURIComponent(p.id)}`}
              className="bento-tile card-3d group flex items-center justify-between gap-3 p-3.5 transition hover:border-primary/60"
            >
              <div className="flex min-w-0 items-center gap-3">
                <PlayerAvatar name={p.name} photo={p.photo} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-heading text-sm font-extrabold">{p.name}</span>
                    {p.nationality_flag && (
                      <img
                        src={p.nationality_flag}
                        alt={p.nationality || ''}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-3 w-4 shrink-0 rounded-[2px] object-cover"
                      />
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <TeamCrest name={p.team_name} logo={p.team_logo} size="xs" />
                    <span className="truncate">{p.team_name}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                    {p.position || 'Player'} · {p.league_name}
                    {p.age ? ` · ${p.age}y` : ''}
                  </div>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-heading text-lg font-extrabold text-primary tabular-nums">{p.goals ?? 0}</div>
                <div className="text-[10px] uppercase text-muted-foreground">Goals</div>
                {(p.assists ?? 0) > 0 && (
                  <div className="font-mono text-[10px] font-bold text-[#3B82F6] tabular-nums">{p.assists}A</div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
