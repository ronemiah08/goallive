import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpZA,
  Check,
  Download,
  Edit3,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { ChannelLogoBadge } from '../ChannelLogoBadge';

const CATEGORY_OPTIONS = [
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
] as const;

const ALPHABET_KEYS = ['ALL', '0-9', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

const TOP_WORLD_BATCH_CODES = [
  'BD',
  'IN',
  'PK',
  'US',
  'GB',
  'CA',
  'AU',
  'AE',
  'SA',
  'QA',
  'EG',
  'ES',
  'DE',
  'FR',
  'IT',
  'BR',
  'AR',
  'TR',
  'JP',
  'KR',
];

interface CountryCatalogItem {
  code: string;
  name: string;
  flag: string;
  totalChannels: number;
  categories: Record<string, number>;
}

interface AdminStreamSourceLite {
  id: string;
  streamUrl: string;
  healthStatus: 'healthy' | 'degraded' | 'offline' | 'unchecked';
  disabled: boolean;
  removedFromSource: boolean;
}

interface AdminChannelItem {
  id: string;
  canonicalName: string;
  logo: string;
  country: string;
  category: string;
  group: string;
  isUhd?: boolean;
  sourceIds: string[];
  sources: AdminStreamSourceLite[];
}

interface Props {
  adminToken: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onSyncOverview?: () => void;
}

const PAGE_SIZE = 100;

export const AdminWorldChannelsPanel: React.FC<Props> = ({
  adminToken,
  onNotice,
  onError,
  onSyncOverview,
}) => {
  const [countries, setCountries] = useState<CountryCatalogItem[]>([]);
  const [totalActiveChannels, setTotalActiveChannels] = useState(0);
  const [populatedCount, setPopulatedCount] = useState(0);
  const [countriesLoading, setCountriesLoading] = useState(true);

  const [countrySearch, setCountrySearch] = useState('');
  const [showPopulatedOnly, setShowPopulatedOnly] = useState(false);
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>('ALL');

  const [channels, setChannels] = useState<AdminChannelItem[]>([]);
  const [totalChannels, setTotalChannels] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [letterCounts, setLetterCounts] = useState<Record<string, number>>({});
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedLetter, setSelectedLetter] = useState<string>('ALL');
  const [sortMode, setSortMode] = useState<'az' | 'za' | 'health'>('az');
  const [channelSearch, setChannelSearch] = useState('');

  // Import states
  const [importingCode, setImportingCode] = useState<string | null>(null);
  const [batchImporting, setBatchImporting] = useState(false);
  const [syncingGlobal, setSyncingGlobal] = useState(false);

  // Edit / Add / Remove states
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const [editingChannel, setEditingChannel] = useState<AdminChannelItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('Sports');
  const [editCountry, setEditCountry] = useState('');
  const [editStreamUrl, setEditStreamUrl] = useState('');
  const [editLogo, setEditLogo] = useState('');
  const [editUhd, setEditUhd] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addCategory, setAddCategory] = useState('Movies');
  const [addCountry, setAddCountry] = useState('');
  const [addStreamUrl, setAddStreamUrl] = useState('');
  const [addLogo, setAddLogo] = useState('');
  const [addUhd, setAddUhd] = useState(false);
  const [addSaving, setAddSaving] = useState(false);

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    }),
    [adminToken]
  );

  const loadCountries = useCallback(async () => {
    setCountriesLoading(true);
    try {
      const res = await fetch('/api/admin/iptv/countries', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Failed to load world countries catalog');
      const data = await res.json();
      setCountries(Array.isArray(data.countries) ? data.countries : []);
      setTotalActiveChannels(data.totalActiveChannels || 0);
      setPopulatedCount(data.populatedCountriesCount || 0);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load world countries');
    } finally {
      setCountriesLoading(false);
    }
  }, [adminToken, onError]);

  const buildChannelParams = useCallback(
    (offset: number) => {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offset),
        sort: sortMode,
      });
      if (selectedCountryCode !== 'ALL') params.set('country', selectedCountryCode);
      if (selectedCategory !== 'ALL') params.set('category', selectedCategory);
      if (selectedLetter !== 'ALL') params.set('letter', selectedLetter);
      if (channelSearch.trim()) params.set('q', channelSearch.trim());
      return params;
    },
    [selectedCountryCode, selectedCategory, selectedLetter, sortMode, channelSearch]
  );

  const loadChannels = useCallback(async () => {
    setChannelsLoading(true);
    try {
      const params = buildChannelParams(0);
      const res = await fetch(`/api/admin/iptv/channels?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Failed to load channels');
      const data = await res.json();
      setChannels(Array.isArray(data.channels) ? data.channels : []);
      setTotalChannels(data.total || 0);
      setCategoryCounts(data.categoryCounts || {});
      setLetterCounts(data.letterCounts || {});
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load channels');
    } finally {
      setChannelsLoading(false);
    }
  }, [adminToken, buildChannelParams, onError]);

  useEffect(() => {
    void loadCountries();
  }, [loadCountries]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  const handleLoadMore = async () => {
    if (loadingMore || channels.length >= totalChannels) return;
    setLoadingMore(true);
    try {
      const params = buildChannelParams(channels.length);
      const res = await fetch(`/api/admin/iptv/channels?${params.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        const extra: AdminChannelItem[] = Array.isArray(data.channels) ? data.channels : [];
        setChannels((prev) => {
          const seen = new Set(prev.map((c) => c.id));
          return [...prev, ...extra.filter((c) => !seen.has(c.id))];
        });
        setTotalChannels(data.total ?? totalChannels);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleImportCountry = async (code: string, name: string) => {
    setImportingCode(code);
    try {
      const res = await fetch(`/api/admin/iptv/countries/${encodeURIComponent(code)}/import`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Failed to import ${name}`);
      onNotice(
        `Imported ${name} (${code}): ${data.totalCountryChannels} active channels across Movies, News, Sports & more (+${data.addedChannels} new).`
      );
      setSelectedCountryCode(code);
      setSelectedCategory('ALL');
      setSelectedLetter('ALL');
      await Promise.all([loadCountries(), loadChannels()]);
      onSyncOverview?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : `Unable to import ${name}`);
    } finally {
      setImportingCode(null);
    }
  };

  const handleBatchImportTopCountries = async () => {
    setBatchImporting(true);
    try {
      const res = await fetch('/api/admin/iptv/countries/import-batch', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ codes: TOP_WORLD_BATCH_CODES }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Batch country import failed');
      onNotice(
        `Batch imported ${data.succeeded}/${data.requested} top countries (+${data.totalAddedChannels} new channels classified by category).`
      );
      await Promise.all([loadCountries(), loadChannels()]);
      onSyncOverview?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to batch import countries');
    } finally {
      setBatchImporting(false);
    }
  };

  const handleSyncGlobalIptvOrg = async () => {
    setSyncingGlobal(true);
    try {
      const res = await fetch('/api/admin/iptv/repositories/iptv-org-api/sync', {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Global IPTV-Org sync failed');
      onNotice('Synced full worldwide IPTV-Org A–Z channel catalog across all countries & categories.');
      await Promise.all([loadCountries(), loadChannels()]);
      onSyncOverview?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to sync global IPTV-Org catalog');
    } finally {
      setSyncingGlobal(false);
    }
  };

  const openEditModal = (ch: AdminChannelItem) => {
    const primarySrc = ch.sources?.find((s) => !s.disabled && !s.removedFromSource) || ch.sources?.[0];
    setEditingChannel(ch);
    setEditName(ch.canonicalName);
    setEditCategory(ch.category || 'Sports');
    setEditCountry(ch.country || '');
    setEditStreamUrl(primarySrc?.streamUrl || '');
    setEditLogo(ch.logo || '');
    setEditUhd(Boolean(ch.isUhd));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChannel) return;
    setEditSaving(true);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(editingChannel.id)}`, {
        method: 'PUT',
        headers: authHeaders,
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
      if (!res.ok) throw new Error(data?.error || 'Failed to update channel');
      setEditingChannel(null);
      onNotice(`Updated channel "${editName.trim()}" (${editCategory}).`);
      await Promise.all([loadCountries(), loadChannels()]);
      onSyncOverview?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save channel');
    } finally {
      setEditSaving(false);
    }
  };

  const handleRemoveChannel = async (ch: AdminChannelItem) => {
    setRemovingId(ch.id);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(ch.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to remove channel');
      setConfirmRemoveId(null);
      setChannels((prev) => prev.filter((item) => item.id !== ch.id));
      setTotalChannels((prev) => Math.max(0, prev - 1));
      onNotice(`Removed "${ch.canonicalName}".`);
      await loadCountries();
      onSyncOverview?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to remove channel');
    } finally {
      setRemovingId(null);
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddSaving(true);
    try {
      const res = await fetch('/api/admin/iptv/channels', {
        method: 'POST',
        headers: authHeaders,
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
      if (!res.ok) throw new Error(data?.error || 'Failed to add channel');
      setAddModalOpen(false);
      setAddName('');
      setAddStreamUrl('');
      setAddLogo('');
      setAddUhd(false);
      onNotice(`Added "${data?.channel?.name || addName.trim()}" (${addCategory}).`);
      await Promise.all([loadCountries(), loadChannels()]);
      onSyncOverview?.();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add channel');
    } finally {
      setAddSaving(false);
    }
  };

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    return countries.filter((c) => {
      if (showPopulatedOnly && c.totalChannels === 0) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
    });
  }, [countries, countrySearch, showPopulatedOnly]);

  const selectedCountryMeta = useMemo(
    () => (selectedCountryCode === 'ALL' ? null : countries.find((c) => c.code === selectedCountryCode) || null),
    [countries, selectedCountryCode]
  );

  const totalCategoryChannels = useMemo(
    () => Object.values(categoryCounts).reduce((sum, n) => sum + n, 0),
    [categoryCounts]
  );

  return (
    <div className="space-y-5">
      {/* Header & Global World Country Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface p-4">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-[#3B82F6]" />
            <h2 className="font-heading text-lg font-extrabold">World Countries &amp; Categorized TV Manager</h2>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Browse all {countries.length} countries worldwide, import any country&apos;s full TV lineup classified into Movies, News, Sports, Kids, Music &amp; Entertainment, and edit or remove channels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingGlobal}
            onClick={() => void handleSyncGlobalIptvOrg()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-3.5 text-xs font-extrabold text-[#052E16] hover:brightness-110 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingGlobal ? 'animate-spin' : ''}`} />
            {syncingGlobal ? 'Syncing All A–Z...' : 'Sync Global A–Z Catalog'}
          </button>

          <button
            type="button"
            disabled={batchImporting}
            onClick={() => void handleBatchImportTopCountries()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#3B82F6] px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
          >
            {batchImporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {batchImporting ? 'Importing 20 Countries...' : 'Import Top 20 Countries'}
          </button>

          <button
            type="button"
            onClick={() => {
              setAddCountry(selectedCountryCode === 'ALL' ? '' : selectedCountryCode);
              setAddCategory(selectedCategory === 'ALL' ? 'Movies' : selectedCategory);
              setAddModalOpen(true);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-extrabold hover:border-primary/60"
          >
            <Plus className="h-3.5 w-3.5 text-primary" />
            Add Channel
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border/80 bg-surface p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">World Countries</div>
          <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums">{countries.length}</div>
        </div>
        <div className="rounded-xl border border-border/80 bg-surface p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Countries Active</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#22C55E] tabular-nums">{populatedCount}</div>
        </div>
        <div className="rounded-xl border border-border/80 bg-surface p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Total Live Channels</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#3B82F6] tabular-nums">
            {totalActiveChannels.toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-border/80 bg-surface p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Current Selection</div>
          <div className="mt-1 truncate font-heading text-base font-extrabold">
            {selectedCountryMeta ? `${selectedCountryMeta.flag} ${selectedCountryMeta.name}` : 'All Countries (A–Z)'}
          </div>
        </div>
      </div>

      {/* Main 2-Column Split: World Countries (Left) + Country Categorized Channels (Right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT COLUMN: ALL COUNTRIES DIRECTORY */}
        <div className="flex flex-col rounded-2xl border border-border/80 bg-surface p-3.5 lg:col-span-4">
          <div className="space-y-2 border-b border-border/60 pb-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
                placeholder="Search any country (e.g., Bangladesh, USA, India, UK)..."
                className="h-9 w-full rounded-lg border border-border bg-surface-2 pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setShowPopulatedOnly((v) => !v)}
                className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                  showPopulatedOnly
                    ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]'
                    : 'border-border bg-surface-2 text-muted-foreground'
                }`}
              >
                {showPopulatedOnly ? 'Populated Only' : 'Showing All Countries'}
              </button>
              <span className="font-mono text-muted-foreground tabular-nums">{filteredCountries.length} listed</span>
            </div>
          </div>

          <div className="mt-2 max-h-[680px] space-y-1 overflow-y-auto pr-1">
            {/* Master All Countries Row */}
            <button
              type="button"
              onClick={() => {
                setSelectedCountryCode('ALL');
                setSelectedCategory('ALL');
                setSelectedLetter('ALL');
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                selectedCountryCode === 'ALL'
                  ? 'border border-[#3B82F6]/60 bg-[#3B82F6]/15 text-foreground'
                  : 'border border-transparent hover:bg-surface-2'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-base">🌐</span>
                <div>
                  <div className="text-xs font-extrabold">All Countries (A–Z)</div>
                  <div className="text-[10px] text-muted-foreground">Every channel worldwide</div>
                </div>
              </div>
              <span className="rounded-md bg-primary/15 px-2 py-0.5 font-mono text-[11px] font-extrabold text-primary tabular-nums">
                {totalActiveChannels.toLocaleString()}
              </span>
            </button>

            {countriesLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading world countries...
              </div>
            ) : (
              filteredCountries.map((c) => {
                const isSelected = selectedCountryCode === c.code;
                const isImporting = importingCode === c.code;
                return (
                  <div
                    key={c.code}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition ${
                      isSelected
                        ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15'
                        : 'border-transparent hover:bg-surface-2'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCountryCode(c.code);
                        setSelectedCategory('ALL');
                        setSelectedLetter('ALL');
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span className="text-base leading-none">{c.flag}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-foreground">{c.name}</div>
                        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span className="font-mono font-semibold">{c.code}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {c.totalChannels > 0 ? `${c.totalChannels} ch` : 'Not imported'}
                          </span>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => void handleImportCountry(c.code, c.name)}
                      title={`Import all live TV channels for ${c.name}`}
                      className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg px-2 text-[10px] font-extrabold transition disabled:opacity-50 ${
                        c.totalChannels > 0
                          ? 'border border-border bg-surface-2 text-muted-foreground hover:border-[#22C55E]/50 hover:text-[#22C55E]'
                          : 'bg-[#3B82F6]/20 text-[#3B82F6] hover:bg-[#3B82F6] hover:text-white'
                      }`}
                    >
                      {isImporting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      {isImporting ? 'Adding...' : c.totalChannels > 0 ? 'Sync' : 'Import'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: SELECTED COUNTRY'S CHANNELS BY CATEGORY + A-Z + EDIT / REMOVE */}
        <div className="space-y-4 rounded-2xl border border-border/80 bg-surface p-4 lg:col-span-8">
          {/* Country Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">{selectedCountryMeta ? selectedCountryMeta.flag : '🌐'}</span>
              <div>
                <h3 className="font-heading text-base font-extrabold">
                  {selectedCountryMeta
                    ? `${selectedCountryMeta.name} (${selectedCountryMeta.code}) Channels`
                    : 'All World Channels (A–Z)'}
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  {totalChannels.toLocaleString()} matching channels · Categorized into Movies, News, Sports, Kids, Music &amp; Entertainment
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedCountryMeta && (
                <button
                  type="button"
                  disabled={importingCode === selectedCountryMeta.code}
                  onClick={() => void handleImportCountry(selectedCountryMeta.code, selectedCountryMeta.name)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[#3B82F6] px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {importingCode === selectedCountryMeta.code ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Import All {selectedCountryMeta.name} Channels
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAddCountry(selectedCountryCode === 'ALL' ? '' : selectedCountryCode);
                  setAddCategory(selectedCategory === 'ALL' ? 'Movies' : selectedCategory);
                  setAddModalOpen(true);
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#22C55E] px-3 text-xs font-extrabold text-[#052E16] hover:brightness-110"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Channel
              </button>
            </div>
          </div>

          {/* Category Filter Chips (Movies, News, Sports, etc.) with Live Counts */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setSelectedLetter('ALL');
              }}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                selectedCategory === 'ALL'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-surface-2 text-muted-foreground hover:text-foreground'
              }`}
            >
              All ({totalCategoryChannels})
            </button>
            {CATEGORY_OPTIONS.map((cat) => {
              const count = categoryCounts[cat] || 0;
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSelectedLetter('ALL');
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition tabular-nums ${
                    active
                      ? 'bg-[#3B82F6] text-white'
                      : count > 0
                      ? 'bg-surface-2 text-foreground hover:bg-primary/15 hover:text-primary'
                      : 'bg-surface-2/50 text-muted-foreground/60 hover:text-foreground'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>

          {/* Search + Sort + A-Z Letter Strip */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={channelSearch}
                  onChange={(e) => setChannelSearch(e.target.value)}
                  placeholder="Search channels by name, category or group..."
                  className="h-9 w-full rounded-lg border border-border bg-surface-2 pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
                />
              </div>

              <div className="inline-flex items-center rounded-lg border border-border bg-surface-2 p-0.5">
                <button
                  type="button"
                  onClick={() => setSortMode('az')}
                  className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-[11px] font-bold ${
                    sortMode === 'az' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                  }`}
                >
                  <ArrowDownAZ className="h-3.5 w-3.5" />
                  A–Z
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('za')}
                  className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-[11px] font-bold ${
                    sortMode === 'za' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                  }`}
                >
                  <ArrowUpZA className="h-3.5 w-3.5" />
                  Z–A
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('health')}
                  className={`inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-[11px] font-bold ${
                    sortMode === 'health' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Health
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {ALPHABET_KEYS.map((key) => {
                const count = key === 'ALL' ? totalChannels : letterCounts[key] || 0;
                const active = selectedLetter === key;
                const empty = key !== 'ALL' && count === 0;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={empty}
                    onClick={() => setSelectedLetter(key)}
                    className={`min-h-[26px] min-w-[26px] rounded px-1.5 font-mono text-[10px] font-extrabold transition ${
                      active
                        ? 'bg-[#3B82F6] text-white'
                        : empty
                        ? 'cursor-not-allowed bg-surface-2/40 text-muted-foreground/30'
                        : 'bg-surface-2 text-foreground hover:bg-primary/20 hover:text-primary'
                    }`}
                  >
                    {key}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Channel List with Edit & Remove Actions */}
          {channelsLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Loading channels...
            </div>
          ) : channels.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center">
              <Tv className="mx-auto h-7 w-7 text-muted-foreground" />
              <p className="mt-2 font-heading text-sm font-bold">
                No channels found in this country / category yet.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {selectedCountryMeta && (
                  <button
                    type="button"
                    disabled={importingCode === selectedCountryMeta.code}
                    onClick={() => void handleImportCountry(selectedCountryMeta.code, selectedCountryMeta.name)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#3B82F6] px-4 text-xs font-extrabold text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Import All {selectedCountryMeta.name} Channels
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAddCountry(selectedCountryCode === 'ALL' ? '' : selectedCountryCode);
                    setAddCategory(selectedCategory === 'ALL' ? 'Movies' : selectedCategory);
                    setAddModalOpen(true);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 text-xs font-extrabold text-[#052E16]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Manual Channel
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {channels.map((ch) => {
                const primarySrc = ch.sources?.find((s) => !s.disabled && !s.removedFromSource) || ch.sources?.[0];
                const confirming = confirmRemoveId === ch.id;
                const isRemoving = removingId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-surface-2/60 p-3 transition hover:border-primary/40"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <ChannelLogoBadge name={ch.canonicalName} logo={ch.logo} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-heading text-xs font-extrabold text-foreground">
                            {ch.canonicalName}
                          </span>
                          <span className="rounded bg-[#3B82F6]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#3B82F6]">
                            {ch.category}
                          </span>
                          {ch.country && (
                            <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] font-bold text-muted-foreground">
                              {ch.country}
                            </span>
                          )}
                          {ch.isUhd && (
                            <span className="rounded bg-[#22C55E]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#22C55E]">
                              4K
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                          {primarySrc?.streamUrl || 'No stream URL'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {confirming ? (
                        <>
                          <button
                            type="button"
                            disabled={isRemoving}
                            onClick={() => void handleRemoveChannel(ch)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#EF4444] px-2.5 text-[11px] font-extrabold text-white disabled:opacity-50"
                          >
                            {isRemoving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            className="inline-flex min-h-[32px] items-center rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-muted-foreground"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(ch)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-2.5 text-[11px] font-bold text-[#3B82F6] hover:bg-[#3B82F6]/25"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(ch.id)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-2.5 text-[11px] font-bold text-[#EF4444] hover:bg-[#EF4444]/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {channels.length < totalChannels && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-primary/40 bg-primary/15 px-5 text-xs font-extrabold text-primary hover:bg-primary/25 disabled:opacity-50"
                  >
                    {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Load More ({channels.length.toLocaleString()} of {totalChannels.toLocaleString()})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* EDIT CHANNEL MODAL */}
      {editingChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#111B2E] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-extrabold text-white">Edit Channel</h3>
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
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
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
                    value={editCountry}
                    onChange={(e) => setEditCountry(e.target.value)}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  >
                    <option value="">International</option>
                    {countries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Logo URL</label>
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
                <label className="mb-1 block text-[11px] font-bold text-slate-300">Primary Stream URL</label>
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
                4K / UHD Channel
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
                  Save Channel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD CHANNEL MODAL */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#111B2E] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-extrabold text-white">Add Country TV Channel</h3>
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
                    placeholder="e.g., HBO Movies HD"
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-300">Category</label>
                  <select
                    value={addCategory}
                    onChange={(e) => setAddCategory(e.target.value)}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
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
                    {countries.map((c) => (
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
                4K / UHD Channel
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
