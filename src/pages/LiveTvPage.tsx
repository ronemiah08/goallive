import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDownAZ,
  ArrowUpZA,
  Calendar,
  Check,
  Edit3,
  Globe,
  KeyRound,
  LayoutGrid,
  Link2,
  ListPlus,
  Loader2,
  Maximize2,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Sparkles,
  Star,
  Trash2,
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
  'All',
  'Sports',
  'Sports 4K',
  'Movies',
  'News',
  'Entertainment',
  'Kids',
  'Documentary',
  'Music',
  'Bangladesh',
  'India / JioTV',
  'Middle East',
  'Public TV',
] as const;

const EDITABLE_CATEGORIES: TvChannel['category'][] = [
  'Sports',
  'Sports 4K',
  'Movies',
  'News',
  'Entertainment',
  'Kids',
  'Documentary',
  'Music',
  'Bangladesh',
  'Middle East',
  'India / JioTV',
  'Public TV',
];

const QUICK_REGIONS = [
  { code: '', label: 'All World' },
  { code: 'BD', label: 'Bangladesh' },
  { code: 'IN', label: 'India' },
  { code: 'PK', label: 'Pakistan' },
  { code: 'GB', label: 'UK' },
  { code: 'US', label: 'USA' },
  { code: 'MENA', label: 'MENA' },
  { code: 'SA', label: 'Saudi' },
  { code: 'AE', label: 'UAE' },
  { code: 'QA', label: 'Qatar' },
  { code: 'EG', label: 'Egypt' },
  { code: 'ES', label: 'Spain' },
  { code: 'DE', label: 'Germany' },
  { code: 'IT', label: 'Italy' },
  { code: 'FR', label: 'France' },
  { code: 'BR', label: 'Brazil' },
  { code: 'TR', label: 'Turkey' },
];

const ALPHABET_KEYS = ['ALL', '0-9', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

type OttWorkspaceTab = 'watch' | 'multiview' | 'epg' | 'playlists';
type SortMode = 'az' | 'za' | 'health';

interface WorldCountryEntry {
  code: string;
  name: string;
  flag: string;
  totalChannels: number;
  categories: Record<string, number>;
}

function mapCategorySlug(raw?: string): string {
  if (!raw) return 'All';
  const norm = raw.trim().toLowerCase();
  if (norm === 'all') return 'All';
  if (norm === 'sports') return 'Sports';
  if (norm === 'sports-4k' || norm === '4k') return 'Sports 4K';
  if (norm === 'movies' || norm === 'movie' || norm === 'cinema') return 'Movies';
  if (norm === 'news') return 'News';
  if (norm === 'kids' || norm === 'cartoon') return 'Kids';
  if (norm === 'music') return 'Music';
  if (norm === 'middle-east' || norm === 'mena') return 'Middle East';
  if (norm === 'bangladesh' || norm === 'bd') return 'Bangladesh';
  if (norm === 'india' || norm === 'jiotv') return 'India / JioTV';
  const match = CATEGORIES.find((c) => c.toLowerCase() === norm);
  return match || 'All';
}

interface CachedChannelsPayload {
  channels: TvChannel[];
  total: number;
  letterCounts: Record<string, number>;
}

const PAGE_SIZE = 120;

export const LiveTvPage: React.FC<{ initialCategory?: string }> = ({ initialCategory }) => {
  const { channelId, category: routeCategory } = useParams();
  const navigate = useNavigate();
  const { isFavorite, toggleFavorite, adminToken, setAdminSession } = useApp();
  const { activeChannel, playChannel, playCustomStreamUrl } = useTvPlayer();

  const [workspaceTab, setWorkspaceTab] = useState<OttWorkspaceTab>('watch');
  const [sportsDrawerOpen, setSportsDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : false
  );
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [total, setTotal] = useState(0);
  const [letterCounts, setLetterCounts] = useState<Record<string, number>>({});
  const [worldCountries, setWorldCountries] = useState<WorldCountryEntry[]>([]);

  const [category, setCategory] = useState(() => mapCategorySlug(initialCategory || routeCategory));
  const [countryFilter, setCountryFilter] = useState<string>('');
  const [letterFilter, setLetterFilter] = useState<string>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('az');
  const [q, setQ] = useState('');
  const [hlsOnly, setHlsOnly] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Quick Custom M3U / M3U8 URL loader
  const [customUrl, setCustomUrl] = useState('');
  const [customLoading, setCustomLoading] = useState(false);
  const [customError, setCustomError] = useState('');
  const [customParsedList, setCustomParsedList] = useState<ParsedM3uEntry[]>([]);

  // Inline Channel Management (Edit / Remove / Add) on TV Page
  const [manageMode, setManageMode] = useState(false);
  const [manageNotice, setManageNotice] = useState<string | null>(null);
  const [manageError, setManageError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  // Inline Admin Unlock Modal (shown if user clicks Manage Channels while not authenticated)
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockEmail, setUnlockEmail] = useState('');
  const [unlockPasscode, setUnlockPasscode] = useState('');
  const [unlockRequiresSetup, setUnlockRequiresSetup] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  // Edit Channel Modal state
  const [editingChannel, setEditingChannel] = useState<TvChannel | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState<TvChannel['category']>('Sports');
  const [editCountry, setEditCountry] = useState('');
  const [editStreamUrl, setEditStreamUrl] = useState('');
  const [editLogo, setEditLogo] = useState('');
  const [editUhd, setEditUhd] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  // Add Channel Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addCategory, setAddCategory] = useState<TvChannel['category']>('Sports');
  const [addCountry, setAddCountry] = useState('');
  const [addStreamUrl, setAddStreamUrl] = useState('');
  const [addLogo, setAddLogo] = useState('');
  const [addUhd, setAddUhd] = useState(false);
  const [addSaving, setAddSaving] = useState(false);

  useEffect(() => {
    if (initialCategory || routeCategory) {
      setCategory(mapCategorySlug(initialCategory || routeCategory));
    }
  }, [initialCategory, routeCategory]);

  useEffect(() => {
    fetch('/api/tv/countries')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.countries)) {
          setWorldCountries(d.countries);
        }
      })
      .catch(() => {});
  }, []);

  const buildQueryParams = useCallback(
    (offsetVal: number) => {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offsetVal),
        sort: sortMode,
      });
      if (category !== 'All') params.set('category', category);
      if (countryFilter) params.set('country', countryFilter);
      if (letterFilter && letterFilter !== 'ALL') params.set('letter', letterFilter);
      if (q.trim()) params.set('q', q.trim());
      if (hlsOnly) params.set('hlsOnly', 'true');
      return params;
    },
    [category, countryFilter, letterFilter, sortMode, q, hlsOnly]
  );

  const loadChannels = useCallback(
    async (bypassCache = false) => {
      const cacheKey =
        !bypassCache && !q.trim() && letterFilter === 'ALL'
          ? `goallive_tv_channels_v3:${category}:${countryFilter}:${sortMode}:${hlsOnly ? '1' : '0'}`
          : null;

      if (cacheKey) {
        const cached = getCachedJson<CachedChannelsPayload>(cacheKey, SIX_HOURS_MS);
        if (cached && cached.channels.length > 0) {
          setChannels(cached.channels);
          setTotal(cached.total);
          setLetterCounts(cached.letterCounts || {});
          setLoading(false);
        } else {
          setLoading(true);
        }
      } else {
        setLoading(true);
      }

      try {
        const params = buildQueryParams(0);
        const res = await fetch(`/api/tv/channels?${params.toString()}`);
        if (res.ok) {
          const d = await res.json();
          const nextChannels: TvChannel[] = d.channels || [];
          const nextTotal: number = d.total || 0;
          const nextLetters: Record<string, number> = d.letterCounts || {};
          setChannels(nextChannels);
          setTotal(nextTotal);
          setLetterCounts(nextLetters);
          if (cacheKey && nextChannels.length > 0) {
            setCachedJson<CachedChannelsPayload>(cacheKey, {
              channels: nextChannels.slice(0, PAGE_SIZE),
              total: nextTotal,
              letterCounts: nextLetters,
            });
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [buildQueryParams, category, countryFilter, letterFilter, sortMode, q, hlsOnly]
  );

  const handleLoadMore = async () => {
    if (loadingMore || channels.length >= total) return;
    setLoadingMore(true);
    try {
      const params = buildQueryParams(channels.length);
      const res = await fetch(`/api/tv/channels?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        const extra: TvChannel[] = d.channels || [];
        setChannels((prev) => {
          const seen = new Set(prev.map((c) => c.id));
          return [...prev, ...extra.filter((c) => !seen.has(c.id))];
        });
        setTotal(d.total ?? total);
      }
    } finally {
      setLoadingMore(false);
    }
  };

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
      await loadChannels(true);
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleManageMode = async () => {
    setManageError(null);
    setManageNotice(null);
    if (manageMode) {
      setManageMode(false);
      setConfirmRemoveId(null);
      return;
    }
    if (adminToken) {
      const res = await fetch('/api/admin/status', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => null);
      if (res?.ok) {
        const st = await res.json();
        if (st?.authenticated) {
          setManageMode(true);
          return;
        }
      }
    }
    // Check whether admin bootstrap or login is required
    const statusRes = await fetch('/api/admin/status').catch(() => null);
    if (statusRes?.ok) {
      const st = await statusRes.json();
      setUnlockRequiresSetup(Boolean(st?.requiresSetup));
      if (st?.adminEmail) setUnlockEmail(st.adminEmail);
    }
    setUnlockError('');
    setUnlockPasscode('');
    setUnlockModalOpen(true);
  };

  const handleAdminUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockBusy(true);
    setUnlockError('');
    try {
      const endpoint = unlockRequiresSetup ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: unlockEmail.trim(), passcode: unlockPasscode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUnlockError(data?.error || 'Admin sign-in failed');
        return;
      }
      setAdminSession(data.token, data.email || unlockEmail.trim());
      setUnlockModalOpen(false);
      setManageMode(true);
      setManageNotice('Channel Manager unlocked. You can now add, edit, or remove any TV channel.');
    } catch {
      setUnlockError('Unable to reach admin authentication service.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const openEditModal = (ch: TvChannel) => {
    setManageError(null);
    setManageNotice(null);
    setEditingChannel(ch);
    setEditName(ch.name);
    setEditCategory(ch.category);
    setEditCountry(ch.country && ch.country !== 'INT' ? ch.country : '');
    setEditStreamUrl(ch.stream_url || '');
    setEditLogo(ch.logo || '');
    setEditUhd(Boolean(ch.is_uhd));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChannel || !adminToken) return;
    setEditSaving(true);
    setManageError(null);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(editingChannel.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: editName.trim(),
          category: editCategory,
          country: editCountry.trim().toUpperCase(),
          stream_url: editStreamUrl.trim() || undefined,
          logo: editLogo.trim(),
          is_uhd: editUhd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not save channel updates');
      }
      const updatedPub: TvChannel | undefined = data?.channel?.publicChannel;
      if (updatedPub) {
        setChannels((prev) => prev.map((c) => (c.id === updatedPub.id ? updatedPub : c)));
      } else {
        await loadChannels(true);
      }
      setEditingChannel(null);
      setManageNotice(`Updated "${editName.trim()}" successfully.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Unable to update channel');
    } finally {
      setEditSaving(false);
    }
  };

  const handleRemoveChannel = async (ch: TvChannel) => {
    if (!adminToken) return;
    setRemovingId(ch.id);
    setManageError(null);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(ch.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not remove channel');
      }
      setChannels((prev) => prev.filter((item) => item.id !== ch.id));
      setTotal((prev) => Math.max(0, prev - 1));
      setConfirmRemoveId(null);
      setManageNotice(`Removed "${ch.name}" from the TV directory.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Unable to remove channel');
    } finally {
      setRemovingId(null);
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setAddSaving(true);
    setManageError(null);
    try {
      const res = await fetch('/api/admin/iptv/channels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: addName.trim(),
          stream_url: addStreamUrl.trim(),
          category: addCategory,
          country: addCountry.trim().toUpperCase(),
          logo: addLogo.trim() || undefined,
          is_uhd: addUhd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not add channel');
      }
      setAddModalOpen(false);
      setAddName('');
      setAddStreamUrl('');
      setAddLogo('');
      setAddUhd(false);
      setManageNotice(`Added "${data?.channel?.name || addName.trim()}" to the TV directory.`);
      await loadChannels(true);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Unable to add channel');
    } finally {
      setAddSaving(false);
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

  const populatedWorldCountries = useMemo(
    () => worldCountries.filter((c) => c.totalChannels > 0).sort((a, b) => a.name.localeCompare(b.name)),
    [worldCountries]
  );

  const totalAllLetters = useMemo(
    () => Object.values(letterCounts).reduce((sum, n) => sum + n, 0),
    [letterCounts]
  );

  return (
    <div className="space-y-5">
      {/* Studio OTT Header + Workspace Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Tv className="h-5 w-5 text-primary" />
            <h1 className="font-heading text-2xl font-extrabold">GoalLive OTT &amp; Live TV (A–Z)</h1>
            <span className="rounded-md bg-primary/15 px-2 py-0.5 font-mono text-xs font-extrabold text-primary tabular-nums">
              {total.toLocaleString()} Channels
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Global A–Z TV Directory · Sports, Movies, News, Entertainment, Kids &amp; Music · Auto-Failover HLS · Shaka Player
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleManageMode()}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-extrabold transition ${
              manageMode
                ? 'border-[#3B82F6] bg-[#3B82F6] text-white'
                : 'border-border bg-surface text-foreground hover:border-[#3B82F6]/60'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            {manageMode ? 'Done Editing' : 'Edit / Remove Channels'}
          </button>

          {manageMode && (
            <button
              type="button"
              onClick={() => {
                setAddCountry(countryFilter && countryFilter !== 'MENA' ? countryFilter : '');
                setAddCategory(
                  EDITABLE_CATEGORIES.includes(category as TvChannel['category'])
                    ? (category as TvChannel['category'])
                    : 'Sports'
                );
                setAddModalOpen(true);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-3.5 text-xs font-extrabold text-[#052E16] transition hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Channel
            </button>
          )}

          <Link
            to={`/tv/studio${activeChannel ? `?channel=${encodeURIComponent(activeChannel.id)}` : ''}`}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/15 px-3.5 text-xs font-extrabold text-[#22C55E] transition hover:bg-[#22C55E]/25"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Theater Studio
          </Link>
          <TVSpatialNavigator channels={channels} onTuneChannel={handleSelectChannel} />
          <button
            type="button"
            onClick={() => void handleSyncAll()}
            disabled={syncing}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold hover:border-primary/50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-primary ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync A–Z Feeds'}
          </button>
        </div>
      </div>

      {/* Inline Manage Feedback Banners */}
      {manageNotice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-2.5 text-xs font-semibold text-[#22C55E]">
          <span>{manageNotice}</span>
          <button type="button" onClick={() => setManageNotice(null)} aria-label="Dismiss notice">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {manageError && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2.5 text-xs font-semibold text-[#EF4444]">
          <span>{manageError}</span>
          <button type="button" onClick={() => setManageError(null)} aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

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
          Match Center &amp; Watch Party
        </Link>
      </HorizontalScroller>

      {/* TAB 1: WATCH LIVE STUDIO + A-Z DIRECTORY */}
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

          {/* Channel Search, Sort, Country Filter, Category Rail & A-Z Index */}
          <div className="bento-tile space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search all channels A–Z by name, category, country (or type 101 to quick-dial)..."
                  className="min-h-[40px] w-full rounded-xl border border-border bg-surface-2 pl-9 pr-3 text-xs focus:border-primary focus:outline-none"
                />
              </div>

              {/* A-Z / Z-A / Top Live Sort Controls */}
              <div className="inline-flex items-center rounded-xl border border-border bg-surface-2 p-0.5">
                <button
                  type="button"
                  onClick={() => setSortMode('az')}
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition ${
                    sortMode === 'az' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <ArrowDownAZ className="h-3.5 w-3.5" />
                  A–Z
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('za')}
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition ${
                    sortMode === 'za' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <ArrowUpZA className="h-3.5 w-3.5" />
                  Z–A
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('health')}
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition ${
                    sortMode === 'health' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Top Live
                </button>
              </div>

              {/* All World Countries Selector */}
              <select
                aria-label="Filter by country"
                value={countryFilter}
                onChange={(e) => {
                  setCountryFilter(e.target.value);
                  setLetterFilter('ALL');
                }}
                className="min-h-[40px] max-w-[200px] rounded-xl border border-border bg-surface-2 px-3 text-xs font-bold text-foreground focus:border-primary focus:outline-none"
              >
                <option value="">All Countries ({populatedWorldCountries.length || 'World'})</option>
                <option value="MENA">MENA Region</option>
                {populatedWorldCountries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name} ({c.totalChannels})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setHlsOnly((v) => !v)}
                className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold ${
                  hlsOnly ? 'border-primary bg-primary/15 text-primary' : 'border-border bg-surface-2 text-muted-foreground'
                }`}
              >
                HLS Only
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

            {/* Category Rail (including Movies, News, Sports, Kids, Music) */}
            <HorizontalScroller ariaLabel="Channel categories" innerClassName="flex items-center gap-1.5 pb-1">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCategory(c);
                    setLetterFilter('ALL');
                  }}
                  className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    category === c ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {c}
                </button>
              ))}
            </HorizontalScroller>

            {/* Quick Country Region Rail */}
            <div className="flex items-center gap-2 border-t border-border/50 pt-2.5">
              <Globe className="h-3.5 w-3.5 shrink-0 text-primary" />
              <HorizontalScroller ariaLabel="Quick country filters" className="min-w-0 flex-1" innerClassName="flex items-center gap-1.5 pb-0.5">
                {QUICK_REGIONS.map((cf) => (
                  <button
                    key={cf.code || 'all-countries'}
                    type="button"
                    onClick={() => {
                      setCountryFilter(cf.code);
                      setLetterFilter('ALL');
                    }}
                    className={`min-h-[30px] shrink-0 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold transition ${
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

            {/* A to Z Alphabet Index Bar */}
            <div className="border-t border-border/50 pt-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="font-bold uppercase tracking-wider">Browse Channels A – Z</span>
                <span className="font-mono tabular-nums">
                  Showing {visibleChannels.length.toLocaleString()} of {total.toLocaleString()}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {ALPHABET_KEYS.map((key) => {
                  const count = key === 'ALL' ? totalAllLetters : letterCounts[key] || 0;
                  const active = letterFilter === key;
                  const empty = key !== 'ALL' && count === 0;
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={empty}
                      onClick={() => {
                        setLetterFilter(key);
                        if (key !== 'ALL' && sortMode === 'health') {
                          setSortMode('az');
                        }
                      }}
                      title={key === 'ALL' ? `All (${count})` : `${key} (${count} channels)`}
                      className={`min-h-[28px] min-w-[28px] rounded-md px-1.5 font-mono text-[11px] font-extrabold transition tabular-nums ${
                        active
                          ? 'bg-[#3B82F6] text-white shadow-sm'
                          : empty
                          ? 'cursor-not-allowed bg-surface-2/40 text-muted-foreground/35'
                          : 'bg-surface-2 text-foreground hover:bg-primary/20 hover:text-primary'
                      }`}
                    >
                      {key === 'ALL' ? 'ALL' : key}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Channel Directory Grid */}
          {loading ? (
            <SectionLoader label="Loading global A–Z TV channels..." />
          ) : visibleChannels.length === 0 ? (
            <div className="bento-tile space-y-2 p-8 text-center">
              <Tv className="mx-auto h-7 w-7 text-muted-foreground" />
              <p className="font-heading text-sm font-bold">No channels matched this filter.</p>
              <button
                type="button"
                onClick={() => {
                  setCategory('All');
                  setCountryFilter('');
                  setLetterFilter('ALL');
                  setQ('');
                  setHlsOnly(false);
                  setFavOnly(false);
                }}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibleChannels.map((ch, idx) => {
                  const isActive = activeChannel?.id === ch.id;
                  const fav = isFavorite('channels', ch.id);
                  const confirming = confirmRemoveId === ch.id;
                  const isRemoving = removingId === ch.id;

                  return (
                    <div
                      key={ch.id}
                      className={`bento-tile flex flex-col justify-between gap-2 p-3 transition hover:border-primary/50 ${
                        isActive ? 'border-primary bg-primary/10' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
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

                      {/* Inline Edit / Remove Bar when Manage Mode is active */}
                      {manageMode && (
                        <div className="flex items-center justify-end gap-1.5 border-t border-border/60 pt-2">
                          {confirming ? (
                            <>
                              <span className="mr-auto text-[11px] font-bold text-[#EF4444]">Remove channel?</span>
                              <button
                                type="button"
                                disabled={isRemoving}
                                onClick={() => void handleRemoveChannel(ch)}
                                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-[#EF4444] px-2.5 text-[11px] font-extrabold text-white hover:opacity-90 disabled:opacity-50"
                              >
                                {isRemoving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(null)}
                                className="inline-flex min-h-[30px] items-center rounded-lg border border-border bg-surface-2 px-2.5 text-[11px] font-bold text-muted-foreground"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(ch)}
                                className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-2.5 text-[11px] font-bold text-[#3B82F6] hover:bg-[#3B82F6]/25"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(ch.id)}
                                className="inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-2.5 text-[11px] font-bold text-[#EF4444] hover:bg-[#EF4444]/20"
                              >
                                <Trash2 className="h-3 w-3" />
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Load More Pagination */}
              {!favOnly && channels.length < total && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-primary/40 bg-primary/15 px-6 text-xs font-extrabold text-primary transition hover:bg-primary/25 disabled:opacity-50"
                  >
                    {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : <Tv className="h-4 w-4" />}
                    {loadingMore
                      ? 'Loading more channels...'
                      : `Load More Channels (${channels.length.toLocaleString()} of ${total.toLocaleString()})`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MULTI-VIEW 2x2 */}
      {workspaceTab === 'multiview' && (
        <MultiViewGrid channels={channels} onPromoteMain={handleSelectChannel} />
      )}

      {/* TAB 3: EPG */}
      {workspaceTab === 'epg' && (
        <EPGGuide channels={channels} onZapChannel={handleZapById} />
      )}

      {/* TAB 4: PLAYLIST IMPORTER */}
      {workspaceTab === 'playlists' && (
        <PlaylistImporter onImported={() => void loadChannels(true)} onPlayChannel={handleSelectChannel} />
      )}

      {/* MODAL 1: ADMIN UNLOCK MODAL FOR DIRECT TV PAGE EDITING */}
      {unlockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111B2E] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#3B82F6]" />
                <h2 className="font-heading text-base font-extrabold text-white">
                  {unlockRequiresSetup ? 'Set Up Admin Passcode' : 'Unlock Channel Editor'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUnlockModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Sign in with your Admin credentials to add, edit, or remove TV channels directly on this page.
            </p>
            <form onSubmit={(e) => void handleAdminUnlockSubmit(e)} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">Admin Email</label>
                <input
                  type="email"
                  required
                  value={unlockEmail}
                  onChange={(e) => setUnlockEmail(e.target.value)}
                  placeholder="admin@goallive.app"
                  className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">Admin Passcode</label>
                <input
                  type="password"
                  required
                  value={unlockPasscode}
                  onChange={(e) => setUnlockPasscode(e.target.value)}
                  placeholder="Enter admin passcode"
                  className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
              {unlockError && <p className="text-xs font-semibold text-[#EF4444]">{unlockError}</p>}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUnlockModalOpen(false)}
                  className="min-h-[38px] rounded-xl border border-white/10 px-4 text-xs font-bold text-slate-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={unlockBusy}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#3B82F6] px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {unlockBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Unlock Editor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT CHANNEL MODAL */}
      {editingChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#111B2E] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-extrabold text-white">Edit TV Channel</h2>
              <button
                type="button"
                onClick={() => setEditingChannel(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveEdit(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Channel Name</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Category</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as TvChannel['category'])}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  >
                    {EDITABLE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Country (ISO-2)</label>
                  <select
                    value={editCountry}
                    onChange={(e) => setEditCountry(e.target.value)}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  >
                    <option value="">International / Unspecified</option>
                    {worldCountries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Logo URL (optional)</label>
                  <input
                    type="url"
                    value={editLogo}
                    onChange={(e) => setEditLogo(e.target.value)}
                    placeholder="https://.../logo.png"
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">Primary Stream URL (.m3u8 / HLS)</label>
                <input
                  type="url"
                  value={editStreamUrl}
                  onChange={(e) => setEditStreamUrl(e.target.value)}
                  placeholder="https://.../index.m3u8"
                  className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 font-mono text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <input
                  type="checkbox"
                  checked={editUhd}
                  onChange={(e) => setEditUhd(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#0B1220]"
                />
                Mark as 4K / UHD Channel
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingChannel(null)}
                  className="min-h-[38px] rounded-xl border border-white/10 px-4 text-xs font-bold text-slate-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 text-xs font-extrabold text-[#052E16] hover:brightness-110 disabled:opacity-50"
                >
                  {editSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD CHANNEL MODAL */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#111B2E] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-extrabold text-white">Add New TV Channel</h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleAddChannel(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Channel Name</label>
                  <input
                    type="text"
                    required
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    placeholder="e.g., Star Movies HD"
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Category</label>
                  <select
                    value={addCategory}
                    onChange={(e) => setAddCategory(e.target.value as TvChannel['category'])}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  >
                    {EDITABLE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Country</label>
                  <select
                    value={addCountry}
                    onChange={(e) => setAddCountry(e.target.value)}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  >
                    <option value="">International</option>
                    {worldCountries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Logo URL (optional)</label>
                  <input
                    type="url"
                    value={addLogo}
                    onChange={(e) => setAddLogo(e.target.value)}
                    placeholder="https://.../logo.png"
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-300">Stream URL (.m3u8 / HLS)</label>
                <input
                  type="url"
                  required
                  value={addStreamUrl}
                  onChange={(e) => setAddStreamUrl(e.target.value)}
                  placeholder="https://.../stream.m3u8"
                  className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 font-mono text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <input
                  type="checkbox"
                  checked={addUhd}
                  onChange={(e) => setAddUhd(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#0B1220]"
                />
                4K / UHD Stream
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="min-h-[38px] rounded-xl border border-white/10 px-4 text-xs font-bold text-slate-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addSaving}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 text-xs font-extrabold text-[#052E16] hover:brightness-110 disabled:opacity-50"
                >
                  {addSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Add Channel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
