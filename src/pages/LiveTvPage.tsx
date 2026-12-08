import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Globe, Play, Radio, RefreshCw, Search, Star, Tv } from 'lucide-react';
import { TvStage } from '../components/TvStage';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { MatchItem, PlaylistPack, TvChannel } from '../types';
import { formatKickoffTime, getChannelMonogram, isLiveMatch } from '../utils';

interface TvDirectoryResponse {
  channels: TvChannel[];
  total: number;
  categories: { name: string; count: number }[];
  countries: { code: string; count: number }[];
  packs: PlaylistPack[];
}

export const LiveTvPage: React.FC<{ initialCategory?: string }> = ({ initialCategory }) => {
  const { channelId, category: routeCat } = useParams();
  const navigate = useNavigate();
  const { timezone, isFavorite, toggleFavorite } = useApp();
  const { activeChannel, playChannel } = useTvPlayer();

  const resolvedCat = routeCat || initialCategory || 'all';
  const [category, setCategory] = useState(resolvedCat);
  const [pack, setPack] = useState('all');
  const [country, setCountry] = useState('ALL');
  const [q, setQ] = useState('');
  const [hlsOnly, setHlsOnly] = useState(false);
  const [limit, setLimit] = useState(60);

  const [directory, setDirectory] = useState<TvDirectoryResponse | null>(null);
  const [liveMatches, setLiveMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingFeeds, setSyncingFeeds] = useState(false);

  const activeChannelIdRef = useRef<string | undefined>(activeChannel?.id);
  activeChannelIdRef.current = activeChannel?.id;

  useEffect(() => {
    setCategory(resolvedCat);
  }, [resolvedCat]);

  useEffect(() => {
    if (!channelId) return;
    if (activeChannelIdRef.current === channelId) return;
    fetch(`/api/tv/channels/${encodeURIComponent(channelId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.channel && activeChannelIdRef.current !== d.channel.id) {
          playChannel(d.channel);
        }
      })
      .catch(() => {});
  }, [channelId, playChannel]);

  const loadChannels = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        category,
        pack,
        country,
        limit: String(limit),
      });
      if (q.trim()) params.set('q', q.trim());
      if (hlsOnly) params.set('hlsOnly', 'true');
      const res = await fetch(`/api/tv/channels?${params.toString()}`);
      if (res.ok) setDirectory(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChannels();
  }, [category, pack, country, q, hlsOnly, limit]);

  useEffect(() => {
    if (!directory?.packs?.some((p) => p.status === 'syncing')) return;
    const id = window.setTimeout(() => {
      void loadChannels();
    }, 2500);
    return () => window.clearTimeout(id);
  }, [directory?.packs]);

  useEffect(() => {
    const fetchScores = () => {
      fetch('/api/matches?status=all&limit=14')
        .then((r) => r.json())
        .then((d) => setLiveMatches(d.matches || []))
        .catch(() => {});
    };
    fetchScores();
    const id = window.setInterval(fetchScores, 20_000);
    return () => window.clearInterval(id);
  }, []);

  const syncAllFeeds = async () => {
    setSyncingFeeds(true);
    try {
      await fetch('/api/tv/sync-all', { method: 'POST' });
      await loadChannels();
    } finally {
      setSyncingFeeds(false);
    }
  };

  const channels = directory?.channels || [];
  const packs = directory?.packs || [];

  const categoryChips = [
    { key: 'all', label: 'All Channels' },
    { key: 'sports-4k', label: 'UK & 4K Sports' },
    { key: 'sports', label: 'Popular Sports' },
    { key: 'bangladesh', label: 'Bangladesh & BDIX' },
    { key: 'uk', label: 'UK TV' },
    { key: 'middle-east', label: 'Middle East' },
    { key: 'jiotv', label: 'India / JioTV' },
    { key: 'entertainment', label: 'Entertainment' },
    { key: 'news', label: 'News' },
    { key: 'documentary', label: 'Documentary' },
    { key: 'public tv', label: 'Public TV' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold">Live TV &amp; Sports IPTV</h1>
          <p className="text-xs text-muted-foreground">
            {directory?.total || 0} matching channels · UK 4K Sports, IPTV-Org UK &amp; Sports, BDIX IPTV, Free-TV &amp; JioTV
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void syncAllFeeds()}
            disabled={syncingFeeds}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold hover:border-primary/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingFeeds ? 'animate-spin text-primary' : ''}`} />
            {syncingFeeds ? 'Syncing Feeds...' : 'Sync Live Feeds'}
          </button>
          <Link
            to="/iptv"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-extrabold text-primary-foreground"
          >
            <Tv className="h-3.5 w-3.5" />
            Manage Playlists
          </Link>
        </div>
      </div>

      {/* Player Stage + Live Matchday Scoreboard Drawer */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <TvStage fallbackChannels={channels} />
        </div>

        <aside className="bento-tile flex max-h-[470px] flex-col p-4 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-live" />
              <h2 className="font-heading text-sm font-extrabold uppercase tracking-wider">Live Score Ticker</h2>
            </div>
            <Link to="/live" className="text-xs font-semibold text-primary hover:underline">
              Full Scores →
            </Link>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            {liveMatches.map((m) => {
              const live = isLiveMatch(m.status_short, m.status);
              return (
                <Link
                  key={m.id}
                  to={`/matches/${m.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface-2 px-3 py-2 text-xs transition hover:border-primary/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[10px] text-muted-foreground">{m.league_name}</div>
                    <div className="mt-0.5 truncate font-heading font-bold">
                      {m.home_short} vs {m.away_short}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-heading text-sm font-extrabold tabular-nums">
                      {m.home_score !== null ? `${m.home_score}-${m.away_score}` : formatKickoffTime(m.kickoff, timezone)}
                    </div>
                    <div className={`text-[10px] font-bold ${live ? 'text-live' : 'text-muted-foreground'}`}>
                      {live ? (m.minute ? `${m.minute}'` : 'LIVE') : m.status_short}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Category & Source Filter Toolbar */}
      <div className="bento-tile space-y-3 p-4">
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {categoryChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => {
                setCategory(chip.key);
                setLimit(60);
              }}
              className={`min-h-[38px] shrink-0 rounded-full px-4 font-heading text-xs font-bold transition ${
                category.toLowerCase() === chip.key
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-surface-2 text-muted-foreground hover:text-foreground'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search Sky, TNT, BT, ESPN, India..."
              className="min-h-[40px] w-full rounded-xl border border-border bg-background pl-9 pr-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>

          <select
            value={pack}
            onChange={(e) => setPack(e.target.value)}
            aria-label="Filter by playlist source"
            className="min-h-[40px] rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:border-primary focus:outline-none"
          >
            <option value="all">All Playlist Sources</option>
            {packs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.channelCount})
              </option>
            ))}
          </select>

          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            aria-label="Filter by country"
            className="min-h-[40px] rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:border-primary focus:outline-none"
          >
            <option value="ALL">All Countries</option>
            {(directory?.countries || []).map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.count})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setHlsOnly((v) => !v)}
            className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition ${
              hlsOnly
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            {hlsOnly ? 'Showing M3U8 HLS Only' : 'All Stream Types'}
          </button>
        </div>
      </div>

      {/* Channels Grid */}
      {loading && !channels.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="bento-tile h-28 animate-pulse" />
          ))}
        </div>
      ) : channels.length === 0 ? (
        <div className="bento-tile p-8 text-center text-sm text-muted-foreground">
          No channels found for this filter. Try switching categories or syncing playlists in IPTV Manager.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {channels.map((ch) => {
              const isCurrent = activeChannel?.id === ch.id;
              const fav = isFavorite('channels', ch.id);
              return (
                <div
                  key={ch.id}
                  className={`bento-tile flex items-center justify-between gap-2.5 p-3 transition ${
                    isCurrent
                      ? 'border-primary bg-primary/10'
                      : ch.status === 'offline'
                      ? 'opacity-60 hover:border-border'
                      : 'hover:border-primary/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      playChannel(ch);
                      navigate(`/tv/channel/${ch.id}`);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-surface-2">
                      {ch.logo ? (
                        <img
                          src={ch.logo}
                          alt={ch.name}
                          loading="lazy"
                          className="h-full w-full object-contain p-2"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <span className="font-heading text-xs font-extrabold text-primary">
                          {getChannelMonogram(ch.name)}
                        </span>
                      )}
                      <span className="absolute inset-0 grid place-items-center bg-black/35 opacity-0 transition hover:opacity-100">
                        <Play className="h-4 w-4 fill-primary text-primary" />
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-heading text-xs font-extrabold sm:text-sm">
                          {ch.name.replace(' p13', '')}
                        </span>
                        {ch.is_uhd && (
                          <span className="shrink-0 rounded bg-primary/20 px-1 py-0.5 text-[9px] font-bold text-primary">
                            UHD
                          </span>
                        )}
                        {ch.status === 'live' && (
                          <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400">
                            LIVE
                          </span>
                        )}
                        {ch.status === 'offline' && (
                          <span className="shrink-0 rounded bg-destructive/15 px-1.5 py-0.5 text-[9px] font-bold text-live">
                            OFFLINE
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {[ch.group, ch.country, ch.stream_type.toUpperCase()].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleFavorite('channels', ch.id)}
                    aria-label={fav ? 'Remove channel from favorites' : 'Save channel to favorites'}
                    className="tap-44 inline-flex shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-primary"
                  >
                    <Star className={`h-4 w-4 ${fav ? 'fill-primary text-primary' : ''}`} />
                  </button>
                </div>
              );
            })}
          </div>

          {(directory?.total || 0) > channels.length && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setLimit((prev) => prev + 60)}
                className="min-h-[44px] rounded-xl border border-border bg-surface px-6 font-heading text-xs font-bold hover:border-primary/60"
              >
                Load More Channels ({channels.length} of {directory?.total})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
