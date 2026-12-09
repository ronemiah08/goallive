import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Calendar,
  Globe,
  LayoutGrid,
  Link2,
  ListPlus,
  Loader2,
  Maximize2,
  Play,
  RefreshCw,
  Search,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { ChannelLogoBadge } from '../components/ChannelLogoBadge';
import { SectionLoader } from '../components/GlobalLoader';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { AdvancedLivePlayer } from '../components/ott/AdvancedLivePlayer';
import { EPGGuide } from '../components/ott/EPGGuide';
import { MultiViewGrid } from '../components/ott/MultiViewGrid';
import { PlaylistImporter } from '../components/ott/PlaylistImporter';
import { SportsMatchDrawer } from '../components/ott/SportsMatchDrawer';
import { TVSpatialNavigator } from '../components/ott/TVSpatialNavigator';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import { getCachedJson, setCachedJson, SIX_HOURS_MS } from '../lib/clientCache';
import {
  looksLikeDirectHlsStream,
  parseM3uPlaylistClient,
  type ParsedM3uEntry,
} from '../lib/m3uClientParser';
import type { TvChannel } from '../types';

const CATEGORIES = [
  'Sports',
  'Sports 4K',
  'All',
  'Bangladesh',
  'India / JioTV',
  'Middle East',
  'News',
  'Entertainment',
  'Documentary',
  'Public TV',
];

const COUNTRY_FILTERS = [
  { code: '', label: 'All Regions' },
  { code: 'BD', label: 'Bangladesh' },
  { code: 'IN', label: 'India' },
  { code: 'GB', label: 'UK' },
  { code: 'US', label: 'USA' },
  { code: 'MENA', label: 'MENA' },
  { code: 'ES', label: 'Spain' },
  { code: 'DE', label: 'Germany' },
  { code: 'IT', label: 'Italy' },
  { code: 'FR', label: 'France' },
];

type OttWorkspaceTab = 'watch' | 'multiview' | 'epg' | 'playlists';

function mapCategorySlug(raw?: string): string {
  if (!raw) return 'Sports';
  const norm = raw.trim().toLowerCase();
  if (norm === 'all') return 'All';
  if (norm === 'sports') return 'Sports';
  if (norm === 'sports-4k' || norm === '4k') return 'Sports 4K';
  if (norm === 'middle-east' || norm === 'mena') return 'Middle East';
  if (norm === 'bangladesh' || norm === 'bd') return 'Bangladesh';
  if (norm === 'india' || norm === 'jiotv') return 'India / JioTV';
  const match = CATEGORIES.find((c) => c.toLowerCase() === norm);
  return match || 'Sports';
}

interface CachedChannelsPayload {
  channels: TvChannel[];
  total: number;
}

export const LiveTvPage: React.FC<{ initialCategory?: string }> = ({ initialCategory }) => {
  const { channelId, category: routeCategory } = useParams();
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useApp();
  const { activeChannel, playChannel, playCustomStreamUrl } = useTvPlayer();

  const [workspaceTab, setWorkspaceTab] = useState<OttWorkspaceTab>('watch');
  const [sportsDrawerOpen, setSportsDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : false
  );
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [total, setTotal] = useState(0);
  const [category, setCategory] = useState(() => mapCategorySlug(initialCategory || routeCategory));
  const [countryFilter, setCountryFilter] = useState<string>('');
  const [q, setQ] = useState('');
  const [hlsOnly, setHlsOnly] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Quick Custom M3U / M3U8 URL loader (Client-side M3U parser + instant HLS stream playback)
  const [customUrl, setCustomUrl] = useState('');
  const [customLoading, setCustomLoading] = useState(false);
  const [customError, setCustomError] = useState('');
  const [customParsedList, setCustomParsedList] = useState<ParsedM3uEntry[]>([]);

  useEffect(() => {
    if (initialCategory || routeCategory) {
      setCategory(mapCategorySlug(initialCategory || routeCategory));
    }
  }, [initialCategory, routeCategory]);

  const loadChannels = useCallback(async () => {
    const cacheKey =
      !q.trim()
        ? `goallive_tv_channels_v2:${category}:${countryFilter}:${hlsOnly ? '1' : '0'}`
        : null;

    if (cacheKey) {
      const cached = getCachedJson<CachedChannelsPayload>(cacheKey, SIX_HOURS_MS);
      if (cached && cached.channels.length > 0) {
        setChannels(cached.channels);
        setTotal(cached.total);
        setLoading(false);
      } else {
        setLoading(true);
      }
    } else {
      setLoading(true);
    }

    try {
      const params = new URLSearchParams({ limit: '120' });
      if (category !== 'All') params.set('category', category);
      if (countryFilter) params.set('country', countryFilter);
      if (q.trim()) params.set('q', q.trim());
      if (hlsOnly) params.set('hlsOnly', 'true');
      const res = await fetch(`/api/tv/channels?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        const nextChannels: TvChannel[] = d.channels || [];
        const nextTotal: number = d.total || 0;
        setChannels(nextChannels);
        setTotal(nextTotal);
        if (cacheKey && nextChannels.length > 0) {
          setCachedJson<CachedChannelsPayload>(cacheKey, {
            channels: nextChannels.slice(0, 120),
            total: nextTotal,
          });
        }
      }
    } finally {
      setLoading(false);
    }
  }, [category, countryFilter, q, hlsOnly]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (!channelId) return;
    if (activeChannel?.id === channelId) return;
    fetch(`/api/tv/channels/${encodeURIComponent(channelId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.channel) playChannel(d.channel);
      })
      .catch(() => {});
  }, [channelId, activeChannel?.id, playChannel]);

  const handleSelectChannel = useCallback(
    (ch: TvChannel) => {
      playChannel(ch);
      setWorkspaceTab('watch');
      navigate(`/tv/channel/${ch.id}`, { replace: true });
    },
    [playChannel, navigate]
  );

  const handleZapById = useCallback(
    (id: string) => {
      const found = channels.find((c) => c.id === id);
      if (found) {
        handleSelectChannel(found);
        return;
      }
      fetch(`/api/tv/channels/${encodeURIComponent(id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.channel) handleSelectChannel(d.channel);
        })
        .catch(() => {});
    },
    [channels, handleSelectChannel]
  );

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      await fetch('/api/tv/sync-all', { method: 'POST' });
      await loadChannels();
    } finally {
      setSyncing(false);
    }
  };

  const handleCustomUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customUrl.trim();
    setCustomError('');
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setCustomError('Enter a valid http:// or https:// stream or M3U playlist URL.');
      return;
    }

    if (looksLikeDirectHlsStream(trimmed)) {
      setCustomParsedList([]);
      playCustomStreamUrl(trimmed, 'Custom Live Stream');
      return;
    }

    setCustomLoading(true);
    try {
      const res = await fetch(`/api/proxy?url=${encodeURIComponent(trimmed)}`);
      if (!res.ok) {
        throw new Error(`Could not load playlist (HTTP ${res.status})`);
      }
      const text = await res.text();
      if (text.includes('#EXT-X-STREAM-INF') || text.includes('#EXT-X-TARGETDURATION')) {
        // It's actually an HLS manifest! Play directly.
        setCustomParsedList([]);
        playCustomStreamUrl(trimmed, 'Custom HLS Stream');
        return;
      }
      const parsed = parseM3uPlaylistClient(text, 200);
      if (parsed.length === 0) {
        setCustomError('No playable stream URLs were found in that M3U playlist.');
        return;
      }
      setCustomParsedList(parsed);
      playCustomStreamUrl(parsed[0].streamUrl, parsed[0].name);
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Unable to fetch custom M3U playlist.');
    } finally {
      setCustomLoading(false);
    }
  };

  const visibleChannels = favOnly ? channels.filter((c) => isFavorite('channels', c.id)) : channels;

  return (
    <div className="space-y-5">
      {/* Studio OTT Header + Workspace Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Tv className="h-5 w-5 text-primary" />
            <h1 className="font-heading text-2xl font-extrabold">GoalLive OTT &amp; Live Sports TV</h1>
            <span className="rounded-md bg-primary/15 px-2 py-0.5 font-mono text-xs font-extrabold text-primary tabular-nums">
              {total} Channels
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            IPTV-org · World IPTV · Free-TV · Shovo Sports · Auto-Failover HLS · Float PiP · Multi-View 2×2 · Quick-Dial (Type 101)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/tv/studio${activeChannel ? `?channel=${encodeURIComponent(activeChannel.id)}` : ''}`}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-3.5 text-xs font-extrabold text-[#052E16] transition hover:brightness-110"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            10-Foot Theater Studio
          </Link>
          <TVSpatialNavigator channels={channels} onTuneChannel={handleSelectChannel} />
          <button
            type="button"
            onClick={() => void handleSyncAll()}
            disabled={syncing}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold hover:border-primary/50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-primary ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Feeds'}
          </button>
          <Link
            to="/iptv"
            className="inline-flex min-h-[36px] items-center rounded-xl border border-border bg-surface px-3 text-xs font-bold hover:border-primary/50"
          >
            All Packs
          </Link>
        </div>
      </div>

      {/* OTT Workspace Navigation Tabs */}
      <HorizontalScroller
        ariaLabel="OTT workspace tabs"
        className="border-b border-border/70 pb-2"
        innerClassName="flex items-center gap-1.5"
      >
        {(
          [
            { id: 'watch', label: 'Watch Live Studio (Shaka)', icon: Play },
            { id: 'multiview', label: 'Multi-View 2×2', icon: LayoutGrid },
            { id: 'epg', label: 'TV Guide & EPG', icon: Calendar },
            { id: 'playlists', label: 'M3U Importer & Parental', icon: ListPlus },
          ] as Array<{ id: OttWorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setWorkspaceTab(t.id)}
            className={`inline-flex min-h-[40px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition ${
              workspaceTab === t.id
                ? 'bg-primary text-primary-foreground'
                : 'bg-surface text-muted-foreground hover:bg-surface-2 hover:text-foreground'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
        <Link
          to="/tv/universal"
          className="inline-flex min-h-[40px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-border bg-surface px-4 text-xs font-extrabold text-foreground transition hover:border-primary/60 hover:bg-surface-2"
        >
          <Tv className="h-3.5 w-3.5 text-[#3B82F6]" />
          10-Foot TV Player
        </Link>
        <Link
          to="/match-center"
          className="inline-flex min-h-[40px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-border bg-surface px-4 text-xs font-extrabold text-foreground transition hover:border-primary/60 hover:bg-surface-2"
        >
          <Maximize2 className="h-3.5 w-3.5 text-[#22C55E]" />
          Match Center & Watch Party
        </Link>
      </HorizontalScroller>

      {/* TAB 1: WATCH LIVE STUDIO (AdvancedLivePlayer + Collapsible SportsMatchDrawer + Channel Grid) */}
      {workspaceTab === 'watch' && (
        <div className="space-y-5">
          <div className={`grid grid-cols-1 gap-4 ${sportsDrawerOpen ? 'xl:grid-cols-[minmax(0,1fr)_350px]' : ''}`}>
            <AdvancedLivePlayer
              sportsDrawerOpen={sportsDrawerOpen}
              onToggleSportsDrawer={() => setSportsDrawerOpen((s) => !s)}
            />
            {sportsDrawerOpen && (
              <SportsMatchDrawer
                channelId={activeChannel?.id || channels[0]?.id || 'global-sports'}
                channelName={activeChannel?.name || channels[0]?.name || 'Live Sports Studio'}
              />
            )}
          </div>

          {/* Custom M3U / M3U8 URL Quick-Play Input Box */}
          <div className="bento-tile space-y-2.5 p-3.5">
            <form onSubmit={(e) => void handleCustomUrlSubmit(e)} className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
                <input
                  type="url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="Paste any custom .m3u8 live stream or .m3u playlist URL to play instantly..."
                  className="min-h-[40px] w-full rounded-xl border border-border bg-surface-2 pl-9 pr-3 text-xs focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={customLoading || !customUrl.trim()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                {customLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                {customLoading ? 'Parsing M3U...' : 'Play M3U / Stream'}
              </button>
              {customParsedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCustomParsedList([])}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-border bg-surface-2 px-3 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear ({customParsedList.length})
                </button>
              )}
            </form>
            {customError && <p className="text-xs font-semibold text-[#EF4444]">{customError}</p>}
            {customParsedList.length > 0 && (
              <HorizontalScroller ariaLabel="Custom parsed M3U channels" innerClassName="flex items-center gap-1.5 pb-1">
                {customParsedList.slice(0, 40).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => playCustomStreamUrl(entry.streamUrl, entry.name)}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-2 rounded-lg border border-border/80 bg-surface-2 px-2.5 text-xs font-semibold hover:border-primary/60"
                  >
                    <ChannelLogoBadge name={entry.name} logo={entry.logo} size="xs" />
                    <span className="max-w-[160px] truncate">{entry.name}</span>
                  </button>
                ))}
              </HorizontalScroller>
            )}
          </div>

          {/* Channel Search, Country Filter & Category Rail */}
          <div className="bento-tile space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search channels by name, league, country (or type 101 to quick-dial)..."
                  className="min-h-[40px] w-full rounded-xl border border-border bg-surface-2 pl-9 pr-3 text-xs focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setHlsOnly((v) => !v)}
                className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold ${
                  hlsOnly ? 'border-primary bg-primary/15 text-primary' : 'border-border bg-surface-2 text-muted-foreground'
                }`}
              >
                HLS Direct Only
              </button>
              <button
                type="button"
                onClick={() => setFavOnly((v) => !v)}
                className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-3 text-xs font-bold ${
                  favOnly ? 'border-primary bg-primary/15 text-primary' : 'border-border bg-surface-2 text-muted-foreground'
                }`}
              >
                <Star className="h-3.5 w-3.5" />
                Favorites
              </button>
            </div>

            <HorizontalScroller ariaLabel="Channel categories" innerClassName="flex items-center gap-1.5 pb-1">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    category === c ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {c}
                </button>
              ))}
            </HorizontalScroller>

            {/* Country Filter Rail */}
            <div className="flex items-center gap-2 border-t border-border/50 pt-2.5">
              <Globe className="h-3.5 w-3.5 shrink-0 text-primary" />
              <HorizontalScroller ariaLabel="Country channel filters" className="min-w-0 flex-1" innerClassName="flex items-center gap-1.5 pb-0.5">
                {COUNTRY_FILTERS.map((cf) => (
                  <button
                    key={cf.code || 'all-countries'}
                    type="button"
                    onClick={() => setCountryFilter(cf.code)}
                    className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold transition ${
                      countryFilter === cf.code
                        ? 'bg-primary/15 text-primary ring-1 ring-primary/40'
                        : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {cf.label}
                  </button>
                ))}
              </HorizontalScroller>
            </div>
          </div>

          {/* Channel Directory Grid with Quick-Dial Channel Numbers (101+) */}
          {loading ? (
            <SectionLoader label="Loading live sports & TV channels..." />
          ) : visibleChannels.length === 0 ? (
            <div className="bento-tile space-y-2 p-8 text-center">
              <Tv className="mx-auto h-7 w-7 text-muted-foreground" />
              <p className="font-heading text-sm font-bold">No channels matched this filter.</p>
              <button
                type="button"
                onClick={() => {
                  setCategory('All');
                  setCountryFilter('');
                  setQ('');
                  setHlsOnly(false);
                  setFavOnly(false);
                }}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
              >
                Reset Channel Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleChannels.map((ch, idx) => {
                const isActive = activeChannel?.id === ch.id;
                const fav = isFavorite('channels', ch.id);
                return (
                  <div
                    key={ch.id}
                    className={`bento-tile flex items-center justify-between gap-2.5 p-3 transition hover:border-primary/50 ${
                      isActive ? 'border-primary bg-primary/10' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectChannel(ch)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <ChannelLogoBadge name={ch.name} logo={ch.logo} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-extrabold text-[#3B82F6] tabular-nums">
                            {101 + idx}
                          </span>
                          <span className="truncate font-heading text-xs font-extrabold text-foreground">
                            {ch.name.replace(' p13', '')}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span>{ch.category}</span>
                          {ch.country && ch.country !== 'INT' && (
                            <span className="font-mono uppercase">{ch.country}</span>
                          )}
                          {ch.is_uhd && (
                            <span className="rounded bg-primary/20 px-1 font-bold text-primary">4K</span>
                          )}
                          {(ch.source_count || 1) > 1 && (
                            <span className="rounded bg-[#3B82F6]/15 px-1 font-bold text-[#3B82F6] tabular-nums">
                              {ch.source_count} srcs
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleFavorite('channels', ch.id, ch.name)}
                      aria-label={fav ? 'Remove channel from favorites' : 'Save channel to favorites'}
                      className="tap-44 inline-flex shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-primary"
                    >
                      <Star className={`h-4 w-4 ${fav ? 'fill-primary text-primary' : ''}`} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MULTI-VIEW 2x2 / PICTURE-BY-PICTURE */}
      {workspaceTab === 'multiview' && (
        <MultiViewGrid channels={channels} onPromoteMain={handleSelectChannel} />
      )}

      {/* TAB 3: INTERACTIVE EPG & GLOBAL TV GUIDE */}
      {workspaceTab === 'epg' && (
        <EPGGuide channels={channels} onZapChannel={handleZapById} />
      )}

      {/* TAB 4: PLAYLIST IMPORTER, WATCH HISTORY & PARENTAL CONTROL PIN */}
      {workspaceTab === 'playlists' && (
        <PlaylistImporter onImported={() => void loadChannels()} onPlayChannel={handleSelectChannel} />
      )}
    </div>
  );
};
