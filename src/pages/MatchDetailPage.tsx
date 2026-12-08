import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Play, Star, Tv } from 'lucide-react';
import { StandingsTable } from '../components/StandingsTable';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, StandingRow } from '../types';
import { formatKickoffTime, formatMatchDate, isLiveMatch } from '../utils';

export const MatchDetailPage: React.FC = () => {
  const { matchId, tab = 'overview' } = useParams();
  const navigate = useNavigate();
  const { timezone, isFavorite, toggleFavorite } = useApp();
  const { playChannel } = useTvPlayer();
  const [match, setMatch] = useState<MatchItem | null>(null);
  const [league, setLeague] = useState<LeagueItem | null>(null);
  const [table, setTable] = useState<StandingRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!matchId) return;
    setLoading(true);
    fetch(`/api/matches/${encodeURIComponent(matchId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setMatch(d.match);
          setLeague(d.league);
          setTable(d.table || []);
        }
      })
      .finally(() => setLoading(false));
  }, [matchId]);

  if (loading) {
    return <div className="bento-tile h-80 animate-pulse" />;
  }

  if (!match) {
    return (
      <div className="bento-tile p-8 text-center">
        <p className="font-heading text-lg font-bold">Match not found</p>
        <Link to="/matches" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">
          Back to Matches
        </Link>
      </div>
    );
  }

  const live = isLiveMatch(match.status_short, match.status);
  const fav = isFavorite('matches', match.id);
  const channels = match.recommended_channels || [];

  const tabs = [
    { key: 'overview', label: 'Overview', path: `/matches/${match.id}` },
    { key: 'lineups', label: 'Lineups', path: `/matches/${match.id}/lineups` },
    { key: 'statistics', label: 'Statistics', path: `/matches/${match.id}/statistics` },
    { key: 'standings', label: 'Standings', path: `/matches/${match.id}/standings` },
    { key: 'commentary', label: 'Commentary', path: `/matches/${match.id}/commentary` },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link to="/matches" className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          All Matches
        </Link>
        <button
          type="button"
          onClick={() => toggleFavorite('matches', match.id)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold hover:border-primary/50"
        >
          <Star className={`h-3.5 w-3.5 ${fav ? 'fill-primary text-primary' : ''}`} />
          {fav ? 'Following' : 'Follow Match'}
        </button>
      </div>

      {/* Match Header Scoreboard */}
      <div className="bento-tile p-5 sm:p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <Link to={`/leagues/${match.league_slug}`} className="font-semibold text-primary hover:underline">
            {league?.name || match.league_name}
          </Link>
          <div className="flex items-center gap-3">
            {match.venue && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {match.venue}
              </span>
            )}
            <span>{formatMatchDate(match.kickoff, timezone)}</span>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
          <Link
            to={`/teams/${encodeURIComponent(match.home_name.toLowerCase().replace(/\s+/g, '-'))}`}
            className="flex flex-col items-center gap-2 text-center hover:text-primary"
          >
            <TeamCrest name={match.home_name} short={match.home_short} logo={match.home_logo} color={match.home_color} size="lg" />
            <span className="font-heading text-sm font-extrabold sm:text-lg">{match.home_name}</span>
          </Link>

          <div className="rounded-2xl border border-border bg-surface-2 px-5 py-3 text-center">
            {live && (
              <div className="mb-1 inline-flex items-center gap-1 text-[11px] font-bold text-live">
                <span className="h-1.5 w-1.5 rounded-full bg-live live-dot" />
                LIVE {match.minute ? `${match.minute}'` : ''}
              </div>
            )}
            <div className="font-heading text-3xl font-extrabold tabular-nums sm:text-5xl">
              {match.home_score !== null ? `${match.home_score} : ${match.away_score}` : formatKickoffTime(match.kickoff, timezone)}
            </div>
            <div className="mt-1 text-[11px] font-semibold uppercase text-muted-foreground">{match.status_short}</div>
          </div>

          <Link
            to={`/teams/${encodeURIComponent(match.away_name.toLowerCase().replace(/\s+/g, '-'))}`}
            className="flex flex-col items-center gap-2 text-center hover:text-primary"
          >
            <TeamCrest name={match.away_name} short={match.away_short} logo={match.away_logo} color={match.away_color} size="lg" />
            <span className="font-heading text-sm font-extrabold sm:text-lg">{match.away_name}</span>
          </Link>
        </div>
      </div>

      {/* Matching Live Broadcaster Strip */}
      {channels.length > 0 && (
        <div className="bento-tile p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Tv className="h-4 w-4 text-primary" />
              <h2 className="font-heading text-sm font-extrabold">Watch Live Broadcasters for {match.league_name}</h2>
            </div>
            <Link to="/tv" className="text-xs font-semibold text-primary hover:underline">
              All Channels →
            </Link>
          </div>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {channels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  playChannel(ch);
                  navigate(`/tv/channel/${ch.id}`);
                }}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/60"
              >
                <Play className="h-3.5 w-3.5 text-primary" />
                <span>{ch.name.replace(' p13', '')}</span>
                {ch.is_uhd && <span className="rounded bg-primary/20 px-1 text-[10px] font-bold text-primary">4K</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Match Centre Tabs */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-border/70 pb-2">
        {tabs.map((t) => {
          const active = tab === t.key || (tab === 'overview' && t.key === 'overview');
          return (
            <Link
              key={t.key}
              to={t.path}
              className={`min-h-[38px] rounded-xl px-4 py-2 font-heading text-xs font-bold transition ${
                active
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-surface text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="bento-tile p-4 sm:p-5">
            <h3 className="mb-3 font-heading text-base font-extrabold">Match Events Timeline</h3>
            {match.events?.length ? (
              <div className="space-y-2.5">
                {match.events.map((ev, i) => (
                  <div key={i} className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="font-heading font-extrabold text-primary tabular-nums">{ev.minute}&apos;</span>
                      <span className="font-semibold">{ev.player}</span>
                      <span className="text-muted-foreground">({ev.detail})</span>
                    </div>
                    <span className="font-heading text-[11px] font-bold uppercase text-muted-foreground">
                      {ev.team === 'home' ? match.home_short : match.away_short}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Events timeline updates dynamically after kick-off.</p>
            )}
          </div>

          <div className="bento-tile p-4 sm:p-5">
            <h3 className="mb-3 font-heading text-base font-extrabold">Key Match Stats</h3>
            {match.statistics?.length ? (
              <div className="space-y-3">
                {match.statistics.slice(0, 6).map((s) => (
                  <div key={s.label} className="space-y-1 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span className="tabular-nums">{s.home}</span>
                      <span className="text-muted-foreground">{s.label}</span>
                      <span className="tabular-nums">{s.away}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Statistics unlock once the match begins.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'lineups' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(match.lineups || []).map((ln) => (
            <div key={ln.team} className="bento-tile p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-heading text-base font-extrabold">{ln.team}</h3>
                <span className="rounded-lg bg-primary/15 px-2.5 py-1 font-heading text-xs font-bold text-primary">
                  {ln.formation}
                </span>
              </div>
              <div className="space-y-1.5">
                {ln.startXI.map((p) => (
                  <div key={`${ln.team}-${p.number}-${p.name}`} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="w-5 font-heading font-extrabold text-primary tabular-nums">{p.number}</span>
                      <span className="font-semibold">{p.name}</span>
                    </div>
                    <span className="text-[11px] font-bold text-muted-foreground">{p.pos}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'statistics' && (
        <div className="bento-tile space-y-4 p-5">
          <h3 className="font-heading text-base font-extrabold">Team Statistics Comparison</h3>
          {match.statistics?.length ? (
            match.statistics.map((s) => {
              const nH = parseFloat(String(s.home)) || 50;
              const nA = parseFloat(String(s.away)) || 50;
              const total = nH + nA || 1;
              return (
                <div key={s.label} className="space-y-1.5 text-xs">
                  <div className="flex justify-between font-bold">
                    <span className="tabular-nums">{s.home}</span>
                    <span className="text-muted-foreground">{s.label}</span>
                    <span className="tabular-nums">{s.away}</span>
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
                    <div className="bg-primary" style={{ width: `${(nH / total) * 100}%` }} />
                    <div className="bg-sky-400" style={{ width: `${(nA / total) * 100}%` }} />
                  </div>
                </div>
              );
            })
          ) : (
            <p className="text-xs text-muted-foreground">Match statistics are not available before kick-off.</p>
          )}
        </div>
      )}

      {tab === 'standings' && <StandingsTable rows={table} />}

      {tab === 'commentary' && (
        <div className="bento-tile space-y-2.5 p-5">
          <h3 className="font-heading text-base font-extrabold">Minute-by-Minute Commentary</h3>
          {(match.commentary || []).map((c, idx) => (
            <div key={idx} className="flex gap-3 rounded-xl bg-surface-2 px-4 py-3 text-xs">
              <span className="w-9 shrink-0 font-heading font-extrabold text-primary tabular-nums">
                {c.minute > 0 ? `${c.minute}'` : 'PRE'}
              </span>
              <p className="leading-relaxed text-foreground">{c.text}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
