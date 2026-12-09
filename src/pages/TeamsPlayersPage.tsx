import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Globe, MapPin, Search, Shield, Trophy, Users } from 'lucide-react';
import { SectionLoader } from '../components/GlobalLoader';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import type { MatchItem } from '../types';

const PlayerAvatar: React.FC<{ name: string; photo?: string; size?: 'sm' | 'md' | 'lg' }> = ({
  name,
  photo,
  size = 'md',
}) => {
  const [failed, setFailed] = useState(false);
  const dims =
    size === 'lg'
      ? 'h-24 w-24 rounded-2xl text-2xl'
      : size === 'sm'
      ? 'h-10 w-10 rounded-full text-xs'
      : 'h-12 w-12 rounded-full text-sm';

  if (photo && !failed) {
    return (
      <img
        src={photo}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dims} shrink-0 border border-border/70 bg-surface-2 object-cover object-top`}
      />
    );
  }
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase();
  return (
    <div
      className={`${dims} grid shrink-0 place-items-center border border-border/70 bg-surface-2 font-heading font-extrabold text-primary`}
    >
      {initials || 'PL'}
    </div>
  );
};

export const TeamsPage: React.FC = () => {
  const { teamId } = useParams();
  const { isFavorite, toggleFavorite } = useApp();
  const [teams, setTeams] = useState<any[]>([]);
  const [detail, setDetail] = useState<{ team: any; fixtures: MatchItem[]; players: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [countryFilter, setCountryFilter] = useState('All');

  useEffect(() => {
    setLoading(true);
    if (teamId) {
      fetch(`/api/teams/${encodeURIComponent(teamId)}`)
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
  }, [teamId, q]);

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
    if (loading) return <SectionLoader label="Loading club profile, stadium & real squad roster..." />;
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

    const { team, fixtures, players } = detail;
    const fav = isFavorite('teams', team.name);

    return (
      <div className="space-y-6">
        {/* Club Hero Header with Real Crest, Country Flag, League Logo, Stadium & Table Stats */}
        <div className="bento-tile space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <TeamCrest name={team.name} short={team.short} logo={team.logo} color={team.color} size="lg" />
              <div className="min-w-0">
                <Link to="/teams" className="text-xs font-semibold text-primary hover:underline">
                  ← All Clubs
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <h1 className="font-heading text-2xl font-extrabold">{team.name}</h1>
                  {team.country_flag && (
                    <img
                      src={team.country_flag}
                      alt={team.country}
                      referrerPolicy="no-referrer"
                      className="h-4 w-6 rounded-[2px] border border-border/60 object-cover"
                    />
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <Link
                    to={`/leagues/${team.league_slug}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary"
                  >
                    {team.league_logo && (
                      <img src={team.league_logo} alt={team.league_name} className="h-4 w-4 object-contain" />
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

            <button
              type="button"
              onClick={() => toggleFavorite('teams', team.name)}
              className="min-h-[40px] rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
            >
              {fav ? 'Following Club' : 'Follow Club'}
            </button>
          </div>

          {typeof team.position === 'number' && (
            <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-4 sm:grid-cols-6">
              {[
                { label: 'League Pos', val: `#${team.position}` },
                { label: 'Points', val: team.points ?? 0 },
                { label: 'Played', val: team.played ?? 0 },
                { label: 'Won', val: team.won ?? 0 },
                { label: 'Drawn', val: team.drawn ?? 0 },
                { label: 'Lost', val: team.lost ?? 0 },
              ].map((s) => (
                <div key={s.label} className="rounded-xl bg-surface-2 px-3 py-2 text-center">
                  <div className="font-heading text-base font-extrabold text-foreground tabular-nums">{s.val}</div>
                  <div className="text-[10px] font-semibold uppercase text-muted-foreground">{s.label}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <h2 className="font-heading text-lg font-extrabold">Club Fixtures &amp; Results ({fixtures.length})</h2>
            {fixtures.length ? (
              fixtures.map((m) => <MatchCard key={m.id} match={m} />)
            ) : (
              <div className="bento-tile p-5 text-xs text-muted-foreground">
                No matches scheduled in the current 30-day window.
              </div>
            )}
          </div>

          <div className="space-y-3 lg:col-span-6">
            <h2 className="font-heading text-lg font-extrabold">Full Squad &amp; Real Players ({players.length})</h2>
            {players.length ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {players.map((p) => (
                  <Link
                    key={p.id}
                    to={`/players/${encodeURIComponent(p.id)}`}
                    className="bento-tile flex items-center justify-between gap-2.5 p-3 transition hover:border-primary/50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PlayerAvatar name={p.name} photo={p.photo} size="sm" />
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
              Official club logos, leagues, country flags, venues &amp; full live player squads ({visibleTeams.length} clubs)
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
        <HorizontalScroller ariaLabel="Filter clubs by country" scrollStep={240}>
          <div className="flex w-max items-center gap-1.5 pb-1.5 pr-4">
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
                    className="h-3 w-4 rounded-[2px] object-cover"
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
        <SectionLoader label="Loading real club logos & world leagues..." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleTeams.map((t) => (
            <Link
              key={t.id}
              to={`/teams/${encodeURIComponent(t.id)}`}
              className="bento-tile flex items-center gap-3 p-3.5 transition hover:border-primary/60"
            >
              <TeamCrest name={t.name} short={t.short} logo={t.logo} color={t.color} size="md" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-heading text-sm font-extrabold">{t.name}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  {t.country_flag && (
                    <img
                      src={t.country_flag}
                      alt={t.country || ''}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-3 w-4 shrink-0 rounded-[2px] object-cover"
                    />
                  )}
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
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [leagueFilter, setLeagueFilter] = useState('All');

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

  if (playerId) {
    if (loading) return <SectionLoader label="Loading real player photo & full season statistics..." />;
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

    return (
      <div className="bento-tile mx-auto max-w-2xl space-y-5 p-6">
        <Link to="/players" className="text-xs font-semibold text-primary hover:underline">
          ← All Players
        </Link>

        <div className="flex flex-wrap items-center gap-5">
          <PlayerAvatar name={player.name} photo={player.photo} size="lg" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {player.jersey && (
                <span className="rounded-lg bg-primary/15 px-2 py-0.5 font-mono text-xs font-extrabold text-primary tabular-nums">
                  #{player.jersey}
                </span>
              )}
              <h1 className="font-heading text-2xl font-extrabold">{player.name}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <Link
                to={`/teams/${encodeURIComponent(player.team_id || player.team_name.toLowerCase().replace(/\s+/g, '-'))}`}
                className="inline-flex items-center gap-1.5 font-bold text-foreground hover:text-primary"
              >
                <TeamCrest name={player.team_name} logo={player.team_logo} size="xs" />
                <span>{player.team_name}</span>
              </Link>
              <span className="inline-flex items-center gap-1.5">
                {player.league_logo && (
                  <img src={player.league_logo} alt={player.league_name} className="h-3.5 w-3.5 object-contain" />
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
                      className="h-3 w-4 rounded-[2px] object-cover"
                    />
                  )}
                  <span>{player.nationality}</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
              {player.position && (
                <span className="rounded-md bg-surface-2 px-2 py-0.5 font-semibold">{player.position}</span>
              )}
              {player.age && <span className="rounded-md bg-surface-2 px-2 py-0.5">Age {player.age}</span>}
              {player.height && <span className="rounded-md bg-surface-2 px-2 py-0.5">{player.height}</span>}
              {player.weight && <span className="rounded-md bg-surface-2 px-2 py-0.5">{player.weight}</span>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-surface-2 p-4 text-center">
            <div className="font-heading text-3xl font-extrabold text-primary tabular-nums">{player.goals ?? 0}</div>
            <div className="text-[11px] font-semibold text-muted-foreground">Goals</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-4 text-center">
            <div className="font-heading text-3xl font-extrabold text-[#3B82F6] tabular-nums">{player.assists ?? 0}</div>
            <div className="text-[11px] font-semibold text-muted-foreground">Assists</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-4 text-center">
            <div className="font-heading text-3xl font-extrabold tabular-nums">{player.appearances ?? 0}</div>
            <div className="text-[11px] font-semibold text-muted-foreground">Appearances</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-4 text-center">
            <div className="font-heading text-3xl font-extrabold text-amber-400 tabular-nums">
              {player.yellow_cards ?? 0}
            </div>
            <div className="text-[11px] font-semibold text-muted-foreground">Yellow Cards</div>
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
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-extrabold sm:text-2xl">World Football Players</h1>
            <p className="text-xs text-muted-foreground">
              Real player photos, club crests, nationality flags &amp; live season stats ({visiblePlayers.length} players)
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

      {leagues.length > 1 && (
        <HorizontalScroller ariaLabel="Filter players by league" scrollStep={240}>
          <div className="flex w-max items-center gap-1.5 pb-1.5 pr-4">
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
                  <img src={lg.logo} alt={lg.name} className="h-4 w-4 object-contain" />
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
        <SectionLoader label="Loading real player photos & full statistics..." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visiblePlayers.map((p) => (
            <Link
              key={p.id}
              to={`/players/${encodeURIComponent(p.id)}`}
              className="bento-tile flex items-center justify-between gap-3 p-3.5 transition hover:border-primary/60"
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
