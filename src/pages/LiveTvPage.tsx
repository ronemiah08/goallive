import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Calendar,
  LayoutGrid,
  ListPlus,
  Play,
  RefreshCw,
  Search,
  Star,
  Tv,
} from 'lucide-react';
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
import type { TvChannel } from '../types';
import { getChannelMonogram } from '../utils';

const CATEGORIES = [
  'All',
  'Sports 4K',
  'Sports',
  'Bangladesh',
  'India / JioTV',
  'Middle East',
  'News',
  'Entertainment',
  'Documentary',
  'Public TV',
];

type OttWorkspaceTab = 'watch' | 'multiview' | 'epg' | 'playlists';

function mapCategorySlug(raw?: string): string {
  if (!raw) return 'All';
  const norm = raw.trim().toLowerCase();
  if (norm === 'sports') return 'Sports';
  if (norm === 'sports-4k' || norm === '4k') return 'Sports 4K';
  if (norm === 'middle-east' || norm === 'mena') return 'Middle East';
  if (norm === 'bangladesh' || norm === 'bd') return 'Bangladesh';
  if (norm === 'india' || norm === 'jiotv') return 'India / JioTV';
  const match = CATEGORIES.find((c) => c.toLowerCase() === norm);
  return match || 'All';
}

export const LiveTvPage: React.FC<{ initialCategory?: string }> = ({ initialCategory }) => {
  const { channelId, category: routeCategory } = useParams();
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite } = useApp();
  const { activeChannel, playChannel } = useTvPlayer();

  const [workspaceTab, setWorkspaceTab] = useState<OttWorkspaceTab>('watch');
  const [sportsDrawerOpen, setSportsDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : false
  );
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [total, setTotal] = useState(0);
  const [category, setCategory] = useState(() => mapCategorySlug(initialCategory || routeCategory));
  const [q, setQ] = useState('');
  const [hlsOnly, setHlsOnly] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const resolved = mapCategorySlug(initialCategory || routeCategory);
    if (initialCategory || routeCategory) {
      setCategory(resolved);
    }
  }, [initialCategory, routeCategory]);

  const loadChannels = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (category !== 'All') params.set('category', category);
      if (q.trim()) params.set('q', q.trim());
      if (hlsOnly) params.set('hlsOnly', 'true');
      const res = await fetch(`/api/tv/channels?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setChannels(d.channels || []);
        setTotal(d.total || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [category, q, hlsOnly]);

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

  const visibleChannels = favOnly ? channels.filter((c) => isFavorite('channels', c.id)) : channels;

  return (
    <div className="space-y-5">
      {/* Studio OTT Header + Workspace Switcher + 10-Foot TV Mode */}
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
            Ultra-low-latency HLS · DVR Time-Shift · Multi-View 2×2 · Native PiP · Interactive EPG · Watch Party · Quick-Dial (Type 101)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
      <HorizontalScroller ariaLabel="OTT workspace tabs" className="border-b border-border/70 pb-2" innerClassName="flex items-center gap-1.5">
        {(
          [
            { id: 'watch', label: 'Watch Live Studio', icon: Play },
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

          {/* Channel Search & Category Rail */}
          <div className="bento-tile space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Filter channels by name, league, country (or type 101 on keyboard to quick-dial)..."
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
                  className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    category === c ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {c}
                </button>
              ))}
            </HorizontalScroller>
          </div>

          {/* Channel Directory Grid with Quick-Dial Channel Numbers (101+) */}
          {loading ? (
            <SectionLoader label="Loading live sports & TV channels..." />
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
                      <div className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-border/70 bg-surface-2">
                        {ch.logo ? (
                          <img
                            src={ch.logo}
                            alt={ch.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-contain p-1.5"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          <span className="font-heading text-xs font-extrabold text-primary">
                            {getChannelMonogram(ch.name)}
                          </span>
                        )}
                      </div>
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
