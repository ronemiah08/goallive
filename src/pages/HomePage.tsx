import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Clock, Play, Radio, ShieldCheck, Smartphone, Trophy, Tv } from 'lucide-react';
import { MatchCard } from '../components/MatchCard';
import { StadiumScene } from '../components/StadiumScene';
import { StandingsTable } from '../components/StandingsTable';
import { TeamCrest } from '../components/TeamCrest';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, StandingRow, TvChannel } from '../types';
import { formatKickoffTime, formatMatchDate, getChannelMonogram, isLiveMatch } from '../utils';

interface HomeData {
  featured: MatchItem | null;
  live: MatchItem[];
  today: MatchItem[];
  upcoming: MatchItem[];
  leagues: LeagueItem[];
  table: StandingRow[];
  tvSpotlight: TvChannel[];
  totalMatches: number;
  totalLeagues: number;
  syncedAt: string;
}

export const HomePage: React.FC = () => {
  const { timezone, siteSettings } = useApp();
  const { playChannel } = useTvPlayer();
  const navigate = useNavigate();
  const [data, setData] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHome = async () => {
    try {
      const res = await fetch('/api/home');
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHome();
    const timer = window.setInterval(() => void loadHome(), 20_000);
    return () => window.clearInterval(timer);
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="bento-tile h-12 animate-pulse" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="bento-tile h-[360px] animate-pulse lg:col-span-8" />
          <div className="bento-tile h-[360px] animate-pulse lg:col-span-4" />
        </div>
      </div>
    );
  }

  const featured = data?.featured;
  const liveList = data?.live || [];
  const todayList = data?.today || [];
  const tvSpotlight = data?.tvSpotlight || [];
  const leagues = data?.leagues || [];

  // Group today's fixtures by competition
  const groupedFixtures = todayList.slice(0, 48).reduce<Record<string, { name: string; slug: string; matches: MatchItem[] }>>(
    (acc, m) => {
      if (!acc[m.league_slug]) {
        acc[m.league_slug] = { name: m.league_name, slug: m.league_slug, matches: [] };
      }
      acc[m.league_slug].matches.push(m);
      return acc;
    },
    {}
  );

  const featuredLive = featured ? isLiveMatch(featured.status_short, featured.status) : false;
  const showTicker = siteSettings?.enableMatchTicker ?? true;
  const show3dHero = siteSettings?.enable3dHero ?? true;
  const showLiveTv = siteSettings?.enableLiveTv ?? true;
  const showStandings = siteSettings?.enableStandingsWidget ?? true;

  return (
    <div className="space-y-6">
      {/* 1. Live Matchday Ticker Rail */}
      {showTicker && (
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
          {(liveList.length ? liveList : todayList.slice(0, 10)).map((m) => {
            const live = isLiveMatch(m.status_short, m.status);
            return (
              <Link
                key={m.id}
                to={`/matches/${m.id}`}
                className="bento-tile flex shrink-0 items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:border-primary/50"
              >
                {live ? (
                  <span className="inline-flex items-center gap-1 font-heading font-bold text-live tabular-nums">
                    <span className="h-1.5 w-1.5 rounded-full bg-live live-dot" />
                    {m.minute ? `${m.minute}'` : m.status_short}
                  </span>
                ) : (
                  <span className="font-heading font-semibold text-muted-foreground tabular-nums">
                    {formatKickoffTime(m.kickoff, timezone)}
                  </span>
                )}
                <span className="font-heading font-bold">{m.home_short}</span>
                <span className="rounded bg-surface-2 px-1.5 py-0.5 font-heading font-extrabold tabular-nums text-foreground">
                  {m.home_score !== null ? `${m.home_score}-${m.away_score}` : 'vs'}
                </span>
                <span className="font-heading font-bold">{m.away_short}</span>
              </Link>
            );
          })}
        </div>
      )}

      {/* 2. Featured Stadium Hero + Live Right Now Rail */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="bento-tile relative min-h-[340px] bg-[#060910] text-white lg:col-span-8">
          {show3dHero && (
            <div className="absolute inset-0">
              <StadiumScene />
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060910] via-[#060910]/60 to-[#060910]/45"
          />

          {featured ? (
            <div className="relative z-10 flex h-full min-h-[340px] flex-col justify-between p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Link
                    to={`/leagues/${featured.league_slug}`}
                    className="rounded-full border border-white/15 bg-black/50 px-3 py-1 text-xs font-semibold backdrop-blur hover:border-primary/60"
                  >
                    {featured.league_name}
                  </Link>
                  {featuredLive && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-live px-2.5 py-1 font-heading text-xs font-bold text-white">
                      <span className="h-1.5 w-1.5 rounded-full bg-white live-dot" />
                      LIVE {featured.minute ? `${featured.minute}'` : ''}
                    </span>
                  )}
                </div>
                <span className="hidden rounded-full border border-white/15 bg-black/45 px-3 py-1 text-xs text-white/80 backdrop-blur sm:inline-block">
                  {featured.stream_note || featured.venue || 'HD Broadcast'}
                </span>
              </div>

              <div className="my-auto grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-4 sm:gap-6">
                <div className="flex flex-col items-center gap-2 text-center">
                  <TeamCrest
                    name={featured.home_name}
                    short={featured.home_short}
                    logo={featured.home_logo}
                    color={featured.home_color}
                    size="lg"
                  />
                  <span className="font-heading text-sm font-bold leading-tight sm:text-lg">{featured.home_name}</span>
                </div>

                <div className="rounded-2xl border border-white/15 bg-black/55 px-4 py-3 text-center shadow-2xl backdrop-blur-md sm:px-7 sm:py-4">
                  <div className="font-heading text-3xl font-extrabold tracking-tight tabular-nums sm:text-5xl">
                    {featured.home_score !== null ? `${featured.home_score} : ${featured.away_score}` : formatKickoffTime(featured.kickoff, timezone)}
                  </div>
                  <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-white/70">
                    {featuredLive
                      ? 'In Play'
                      : featured.status_short === 'FT'
                      ? 'Full Time'
                      : formatMatchDate(featured.kickoff, timezone)}
                  </div>
                </div>

                <div className="flex flex-col items-center gap-2 text-center">
                  <TeamCrest
                    name={featured.away_name}
                    short={featured.away_short}
                    logo={featured.away_logo}
                    color={featured.away_color}
                    size="lg"
                  />
                  <span className="font-heading text-sm font-bold leading-tight sm:text-lg">{featured.away_name}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/matches/${featured.id}`}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground shadow-lg transition hover:opacity-90"
                  >
                    Open Match Centre
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                  {featured.recommended_channels?.[0] && (
                    <button
                      type="button"
                      onClick={() => {
                        const ch = featured.recommended_channels?.[0];
                        if (ch) {
                          playChannel(ch);
                          navigate(`/tv/channel/${ch.id}`);
                        }
                      }}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/20 bg-black/55 px-4 text-xs font-bold text-white backdrop-blur hover:border-primary/60"
                    >
                      <Tv className="h-4 w-4 text-primary" />
                      Watch on {featured.recommended_channels[0].name.replace(' p13', '')}
                    </button>
                  )}
                </div>
                <span className="text-[11px] text-white/70">
                  Times shown in {timezone}
                </span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Right Rail: Live Right Now */}
        <div className="bento-tile flex flex-col justify-between p-4 lg:col-span-4">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-live" />
                <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">Live right now</h2>
              </div>
              <Link to="/live" className="text-xs font-semibold text-primary hover:underline">
                View all
              </Link>
            </div>

            <div className="space-y-2.5">
              {(liveList.length ? liveList : todayList).slice(0, 4).map((m) => (
                <MatchCard key={m.id} match={m} compact />
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
            <span>{data?.totalMatches || 0} tracked fixtures</span>
            <Link to="/matches" className="font-semibold text-foreground hover:text-primary">
              Full Schedule →
            </Link>
          </div>
        </div>
      </section>

      {/* 3. Live TV & 4K Sports Broadcaster Spotlight */}
      {showLiveTv && tvSpotlight.length > 0 && (
      <section className="bento-tile p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tv className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-base font-extrabold">Live Sports TV &amp; 4K Channels</h2>
            <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
              Multi-Source Auto-Failover
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link to="/iptv" className="text-muted-foreground hover:text-foreground">
              Manage Playlists
            </Link>
            <Link to="/tv" className="text-primary hover:underline">
              Open TV Hub →
            </Link>
          </div>
        </div>

        <div className="no-scrollbar flex snap-x gap-3 overflow-x-auto pb-1">
          {tvSpotlight.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => {
                playChannel(ch);
                navigate(`/tv/channel/${ch.id}`);
              }}
              className="group w-[92px] shrink-0 snap-start text-center"
            >
              <span className="relative mx-auto grid aspect-square w-full place-items-center overflow-hidden rounded-full border border-border/80 bg-surface-2 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/60">
                {ch.logo ? (
                  <img
                    src={ch.logo}
                    alt={ch.name}
                    loading="lazy"
                    className="h-full w-full object-contain p-3.5"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <span className="font-heading text-sm font-extrabold text-primary">
                    {getChannelMonogram(ch.name)}
                  </span>
                )}
                <span className="absolute inset-0 grid place-items-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </span>
                </span>
              </span>
              <span className="mt-2 block truncate font-heading text-xs font-bold">{ch.name.replace(' p13', '')}</span>
              <span className="block truncate text-[10px] text-muted-foreground">{ch.group}</span>
            </button>
          ))}
        </div>
      </section>
      )}

      {/* 4. Fixtures by Competition + Standings & Competitions Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-xl font-extrabold">Today&apos;s Matchday Fixtures</h2>
            <span
              title={`Kick-offs shown in ${timezone}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-primary"
            >
              <Clock className="h-3 w-3 shrink-0" />
              <span>Your time · {timezone}</span>
            </span>
          </div>

          {Object.values(groupedFixtures)
            .slice(0, 8)
            .map((grp) => (
              <div key={grp.slug} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <Link
                    to={`/leagues/${grp.slug}`}
                    className="font-heading text-sm font-bold text-foreground hover:text-primary"
                  >
                    {grp.name}
                  </Link>
                  <span className="text-xs text-muted-foreground">{grp.matches.length} fixtures</span>
                </div>
                <div className="space-y-2">
                  {grp.matches.slice(0, 5).map((m) => (
                    <MatchCard key={m.id} match={m} />
                  ))}
                </div>
              </div>
            ))}
        </div>

        {/* Right Sidebar: Standings Preview, Mobile APK Kit & Competitions */}
        <aside className="space-y-5 lg:col-span-4">
          {showStandings && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-primary" />
                  <h2 className="font-heading text-base font-extrabold">Premier League</h2>
                </div>
                <Link to="/standings?league=premier-league" className="text-xs font-semibold text-primary hover:underline">
                  Full Table →
                </Link>
              </div>
              <StandingsTable rows={data?.table || []} compact />
            </div>
          )}

          {/* Multi-Platform App & Store Kit Card */}
          <div className="bento-tile space-y-3 p-4">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-primary" />
              <h3 className="font-heading text-sm font-extrabold">GoalLive Apps · TV, Android &amp; Apple</h3>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Ready for Smart TV, PC, Tablet, iPhone, iPad, Android APK, Google Play &amp; Apple App Store.
            </p>
            <div className="flex items-center gap-2">
              <Link
                to="/app-download"
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-extrabold text-primary-foreground"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Open APK &amp; Store Hub
              </Link>
            </div>
          </div>

          {/* Competitions Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-extrabold">Competitions ({leagues.length})</h3>
              <Link to="/leagues" className="text-xs font-semibold text-primary hover:underline">
                All Leagues →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {leagues.slice(0, 14).map((lg) => (
                <Link
                  key={lg.slug}
                  to={`/leagues/${lg.slug}`}
                  className="bento-tile flex items-center justify-between gap-2 px-3 py-2.5 text-xs transition hover:border-primary/50"
                >
                  <div className="min-w-0">
                    <div className="truncate font-heading font-bold">{lg.name}</div>
                    <div className="truncate text-[10px] text-muted-foreground">{lg.country}</div>
                  </div>
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: lg.color || '#DFFF00' }}
                  />
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
