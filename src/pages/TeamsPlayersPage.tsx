import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Award, Shield, Users } from 'lucide-react';
import { MatchCard } from '../components/MatchCard';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import type { MatchItem } from '../types';

export const TeamsPage: React.FC = () => {
  const { teamId } = useParams();
  const { isFavorite, toggleFavorite } = useApp();
  const [teams, setTeams] = useState<any[]>([]);
  const [detail, setDetail] = useState<{ team: any; fixtures: MatchItem[]; players: any[] } | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (teamId) {
      fetch(`/api/teams/${encodeURIComponent(teamId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then(setDetail)
        .catch(() => {});
    } else {
      fetch(`/api/teams?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((d) => setTeams(d.teams || []))
        .catch(() => {});
    }
  }, [teamId, q]);

  if (teamId && detail?.team) {
    const { team, fixtures, players } = detail;
    const fav = isFavorite('teams', team.name);
    return (
      <div className="space-y-6">
        <div className="bento-tile flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-4">
            <TeamCrest name={team.name} short={team.short} logo={team.logo} color={team.color} size="lg" />
            <div>
              <Link to="/teams" className="text-xs font-semibold text-primary hover:underline">
                ← All Clubs
              </Link>
              <h1 className="font-heading text-2xl font-extrabold">{team.name}</h1>
              <p className="text-xs text-muted-foreground">
                League: {team.league_slug} {team.position ? `· Pos #${team.position}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => toggleFavorite('teams', team.name)}
            className="min-h-[40px] rounded-xl bg-primary px-4 font-heading text-xs font-bold text-primary-foreground"
          >
            {fav ? 'Following Club' : 'Follow Club'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <h2 className="font-heading text-lg font-extrabold">Club Fixtures &amp; Results</h2>
            {fixtures.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
          </div>
          <div className="space-y-3 lg:col-span-5">
            <h2 className="font-heading text-lg font-extrabold">Featured Players</h2>
            {players.length ? (
              players.map((p) => (
                <Link
                  key={p.id}
                  to={`/players/${p.id}`}
                  className="bento-tile flex items-center justify-between p-3.5 hover:border-primary/50"
                >
                  <span className="font-heading text-sm font-bold">{p.name}</span>
                  <span className="text-xs font-bold text-primary tabular-nums">{p.goals} goals</span>
                </Link>
              ))
            ) : (
              <div className="bento-tile p-4 text-xs text-muted-foreground">
                Top scorer profiles appear when available in this competition&apos;s feed.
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
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-2xl font-extrabold">Clubs</h1>
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search clubs..."
          className="min-h-[40px] w-full rounded-xl border border-border bg-surface px-3.5 text-xs focus:border-primary focus:outline-none sm:w-64"
        />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {teams.map((t) => (
          <Link
            key={t.id}
            to={`/teams/${t.id}`}
            className="bento-tile flex items-center gap-3 p-3.5 transition hover:border-primary/50"
          >
            <TeamCrest name={t.name} short={t.short} logo={t.logo} color={t.color} size="sm" />
            <div className="min-w-0">
              <div className="truncate font-heading text-sm font-bold">{t.name}</div>
              <div className="truncate text-[11px] text-muted-foreground">{t.short}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
};

export const PlayersPage: React.FC = () => {
  const { playerId } = useParams();
  const [players, setPlayers] = useState<any[]>([]);
  const [player, setPlayer] = useState<any | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (playerId) {
      fetch(`/api/players/${encodeURIComponent(playerId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setPlayer(d?.player || null))
        .catch(() => {});
    } else {
      fetch(`/api/players?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((d) => setPlayers(d.players || []))
        .catch(() => {});
    }
  }, [playerId, q]);

  if (playerId && player) {
    return (
      <div className="bento-tile mx-auto max-w-xl space-y-4 p-6">
        <Link to="/players" className="text-xs font-semibold text-primary hover:underline">
          ← All Players
        </Link>
        <div className="flex items-center gap-4">
          {player.photo ? (
            <img src={player.photo} alt={player.name} className="h-20 w-20 rounded-2xl object-cover bg-surface-2" />
          ) : (
            <div className="grid h-20 w-20 place-items-center rounded-2xl bg-surface-2 font-heading text-xl font-extrabold text-primary">
              {player.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="font-heading text-2xl font-extrabold">{player.name}</h1>
            <p className="text-sm text-muted-foreground">
              {player.team_name} · {player.league_name}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-surface-2 p-4 text-center">
            <div className="font-heading text-3xl font-extrabold text-primary tabular-nums">{player.goals}</div>
            <div className="text-xs text-muted-foreground">Goals</div>
          </div>
          <div className="rounded-xl bg-surface-2 p-4 text-center">
            <div className="font-heading text-3xl font-extrabold tabular-nums">{player.assists}</div>
            <div className="text-xs text-muted-foreground">Assists</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-2xl font-extrabold">Top Scorers &amp; Players</h1>
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search players or clubs..."
          className="min-h-[40px] w-full rounded-xl border border-border bg-surface px-3.5 text-xs focus:border-primary focus:outline-none sm:w-64"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {players.map((p) => (
          <Link
            key={p.id}
            to={`/players/${p.id}`}
            className="bento-tile flex items-center justify-between gap-3 p-3.5 transition hover:border-primary/50"
          >
            <div className="flex min-w-0 items-center gap-3">
              {p.photo ? (
                <img src={p.photo} alt={p.name} loading="lazy" className="h-11 w-11 shrink-0 rounded-full object-cover bg-surface-2" />
              ) : (
                <Award className="h-9 w-9 shrink-0 text-primary" />
              )}
              <div className="min-w-0">
                <div className="truncate font-heading text-sm font-bold">{p.name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {p.team_name} · {p.league_name}
                </div>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-heading text-lg font-extrabold text-primary tabular-nums">{p.goals}</div>
              <div className="text-[10px] uppercase text-muted-foreground">Goals</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
};
