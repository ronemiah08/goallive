import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Star,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { HorizontalScroller } from '../HorizontalScroller';
import { TeamCrest } from '../TeamCrest';
import { formatKickoffTime, formatMatchDate, isLiveMatch } from '../../utils';

export interface AssignedChannelItem {
  id: string;
  name: string;
  logo: string;
  url: string;
  category?: string;
  country?: string;
  quality?: string;
  isFreeStream?: boolean;
}

interface BroadcastMatchRow {
  id: string;
  league_slug: string;
  league_name: string;
  home_name: string;
  home_short: string;
  home_logo: string;
  away_name: string;
  away_short: string;
  away_logo: string;
  kickoff: string;
  status: string;
  status_short: string;
  minute: number | null;
  home_score: number | null;
  away_score: number | null;
  assignedChannels: AssignedChannelItem[];
}

interface Props {
  adminToken: string;
  onNotice?: (msg: string) => void;
  onError?: (msg: string) => void;
}

type ScheduleScope = 'today' | 'live' | 'upcoming' | 'assigned' | 'past' | 'all';

export const AdminMatchBroadcastPanel: React.FC<Props> = ({ adminToken, onNotice, onError }) => {
  const [scope, setScope] = useState<ScheduleScope>('today');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [channelSearch, setChannelSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [matches, setMatches] = useState<BroadcastMatchRow[]>([]);
  const [catalog, setCatalog] = useState<AssignedChannelItem[]>([]);
  const [stats, setStats] = useState({
    assignedMatchCount: 0,
    totalChannelLinks: 0,
    liveCount: 0,
    todayCount: 0,
    upcomingCount: 0,
  });

  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [draftChannels, setDraftChannels] = useState<AssignedChannelItem[]>([]);

  // Custom channel quick-add state
  const [customName, setCustomName] = useState('');
  const [customLogo, setCustomLogo] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customFree, setCustomFree] = useState(true);

  const loadData = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      if (selectedDate) qs.set('date', selectedDate);
      else qs.set('scope', scope);
      if (channelSearch.trim()) qs.set('channelQ', channelSearch.trim());
      qs.set('limit', '180');

      const res = await fetch(`/api/admin/match-broadcasts?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Unable to load match broadcast schedule');
      const data = await res.json();
      setMatches(data.matches || []);
      setCatalog(data.channelCatalog || []);
      if (data.stats) setStats(data.stats);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Failed to load broadcast manager');
    } finally {
      setLoading(false);
    }
  }, [adminToken, searchQuery, selectedDate, scope, channelSearch, onError]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadData(), 200);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const selectedMatch = matches.find((m) => m.id === selectedMatchId) || null;

  const selectMatch = (m: BroadcastMatchRow) => {
    setSelectedMatchId(m.id);
    setDraftChannels([...(m.assignedChannels || [])]);
  };

  const toggleCatalogChannel = (ch: AssignedChannelItem) => {
    setDraftChannels((prev) => {
      const exists = prev.some((x) => x.id === ch.id);
      if (exists) return prev.filter((x) => x.id !== ch.id);
      if (prev.length >= 15) return prev;
      return [...prev, { ...ch }];
    });
  };

  const moveChannel = (index: number, delta: -1 | 1) => {
    setDraftChannels((prev) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const promoteToPrimary = (index: number) => {
    if (index <= 0) return;
    setDraftChannels((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.unshift(item);
      return copy;
    });
  };

  const removeDraftChannel = (id: string) => {
    setDraftChannels((prev) => prev.filter((x) => x.id !== id));
  };

  const toggleFreeStreamFlag = (id: string) => {
    setDraftChannels((prev) =>
      prev.map((x) => (x.id === id ? { ...x, isFreeStream: !x.isFreeStream } : x))
    );
  };

  const addCustomChannel = () => {
    const name = customName.trim();
    if (!name) return;
    const item: AssignedChannelItem = {
      id: `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
      name,
      logo: customLogo.trim(),
      url: customUrl.trim(),
      category: 'Custom Broadcast',
      country: 'International',
      quality: 'HD',
      isFreeStream: customFree,
    };
    setDraftChannels((prev) => [...prev, item]);
    setCustomName('');
    setCustomLogo('');
    setCustomUrl('');
  };

  const saveAssignment = async (channelsToSave: AssignedChannelItem[]) => {
    if (!selectedMatch) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/match-broadcasts/${encodeURIComponent(selectedMatch.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ channels: channelsToSave }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save channel assignment');
      const saved: AssignedChannelItem[] = data.assignedChannels || [];
      setDraftChannels(saved);
      setMatches((prev) =>
        prev.map((m) => (m.id === selectedMatch.id ? { ...m, assignedChannels: saved } : m))
      );
      if (saved.length > 0) {
        onNotice?.(
          `Assigned ${saved.length} TV channel(s) to ${selectedMatch.home_short} vs ${selectedMatch.away_short}. Primary shown on match cards: ${saved[0].name}`
        );
      } else {
        onNotice?.(
          `Cleared TV channels for ${selectedMatch.home_short} vs ${selectedMatch.away_short}. No channel badge will be displayed.`
        );
      }
      void loadData();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="bento-tile p-3.5">
          <div className="text-[11px] font-semibold text-muted-foreground">Matches With TV Channels</div>
          <div className="mt-1 font-heading text-2xl font-extrabold text-primary tabular-nums">
            {stats.assignedMatchCount}
          </div>
          <div className="text-[10px] text-muted-foreground">{stats.totalChannelLinks} total channel links</div>
        </div>
        <div className="bento-tile p-3.5">
          <div className="text-[11px] font-semibold text-muted-foreground">Live Now</div>
          <div className="mt-1 font-heading text-2xl font-extrabold text-[#EF4444] tabular-nums">{stats.liveCount}</div>
          <div className="text-[10px] text-muted-foreground">Real-time fixtures</div>
        </div>
        <div className="bento-tile p-3.5">
          <div className="text-[11px] font-semibold text-muted-foreground">Today&apos;s Schedule</div>
          <div className="mt-1 font-heading text-2xl font-extrabold tabular-nums">{stats.todayCount}</div>
          <div className="text-[10px] text-muted-foreground">Ready to assign</div>
        </div>
        <div className="bento-tile p-3.5">
          <div className="text-[11px] font-semibold text-muted-foreground">Upcoming Window</div>
          <div className="mt-1 font-heading text-2xl font-extrabold text-[#3B82F6] tabular-nums">
            {stats.upcomingCount}
          </div>
          <div className="text-[10px] text-muted-foreground">Next 10 days</div>
        </div>
      </div>

      {/* Real-time Search + Date Picker + Schedule Scope Tabs */}
      <div className="bento-tile space-y-3 p-4">
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Real-time search by team name, league, date (YYYY-MM-DD), or TV channel..."
              className="min-h-[42px] w-full rounded-xl border border-border bg-surface-2 pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold text-muted-foreground hover:border-primary/50">
              <Calendar className="h-4 w-4 text-primary" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Filter schedule by date"
                className="bg-transparent text-xs text-foreground focus:outline-none"
              />
              {selectedDate && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setSelectedDate('');
                  }}
                  aria-label="Clear date"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-bold hover:border-primary/60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <HorizontalScroller ariaLabel="Broadcast schedule tabs" scrollStep={220}>
          <div className="flex w-max items-center gap-1.5 pb-1 pr-3">
            {(
              [
                { id: 'today', label: `Today's Matches (${stats.todayCount})` },
                { id: 'live', label: `Live Now (${stats.liveCount})` },
                { id: 'upcoming', label: `Upcoming Schedule (${stats.upcomingCount})` },
                { id: 'assigned', label: `Assigned TV (${stats.assignedMatchCount})` },
                { id: 'past', label: 'Ended / Past' },
                { id: 'all', label: 'All Fixtures' },
              ] as Array<{ id: ScheduleScope; label: string }>
            ).map((tab) => {
              const active = !selectedDate && scope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSelectedDate('');
                    setScope(tab.id);
                  }}
                  className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3.5 text-xs font-bold transition ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </HorizontalScroller>
      </div>

      {/* Split Workspace: Match Schedule Selector (Left) + Multi-Channel Broadcast Picker (Right) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Match List */}
        <div className="bento-tile flex flex-col p-4 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-sm font-extrabold">Select a Match to Assign TV Channels</h3>
              <p className="text-[11px] text-muted-foreground">
                Showing {matches.length} fixtures · Only Channel #1 logo &amp; name displays on public match cards
              </p>
            </div>
          </div>

          <div className="max-h-[620px] space-y-2 overflow-y-auto pr-1">
            {loading && matches.length === 0 ? (
              <div className="space-y-2">
                <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
                <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
                <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
              </div>
            ) : matches.length === 0 ? (
              <div className="rounded-xl bg-surface-2 p-6 text-center text-xs text-muted-foreground">
                No matches found for this search or date. Try switching to &ldquo;Upcoming Schedule&rdquo; or &ldquo;All Fixtures&rdquo;.
              </div>
            ) : (
              matches.map((m) => {
                const isSelected = selectedMatchId === m.id;
                const primary = m.assignedChannels?.[0] || null;
                const extraCount = Math.max(0, (m.assignedChannels?.length || 0) - 1);
                const fin =
                  ['FT', 'AET', 'PEN', 'ENDED', 'FINISHED'].includes((m.status_short || '').toUpperCase()) ||
                  m.status === 'finished';
                const live = !fin && isLiveMatch(m.status_short, m.status);

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectMatch(m)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-primary bg-primary/10'
                        : 'border-border/70 bg-surface-2/60 hover:border-primary/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-semibold text-muted-foreground">
                      <span className="truncate font-bold text-foreground">{m.league_name}</span>
                      <span className="tabular-nums">
                        {formatMatchDate(m.kickoff, 'UTC')} · {formatKickoffTime(m.kickoff, 'UTC')} UTC
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <TeamCrest name={m.home_name} short={m.home_short} logo={m.home_logo} color="#22C55E" size="xs" />
                        <span className="truncate text-xs font-bold">{m.home_name}</span>
                        <span className="shrink-0 font-mono text-xs font-extrabold text-muted-foreground tabular-nums">
                          {m.home_score !== null ? `${m.home_score}-${m.away_score}` : 'vs'}
                        </span>
                        <TeamCrest name={m.away_name} short={m.away_short} logo={m.away_logo} color="#3B82F6" size="xs" />
                        <span className="truncate text-xs font-bold">{m.away_name}</span>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          live
                            ? 'bg-[#EF4444]/15 text-[#EF4444]'
                            : fin
                            ? 'bg-surface text-muted-foreground'
                            : 'bg-[#3B82F6]/15 text-[#3B82F6]'
                        }`}
                      >
                        {live ? `${m.minute ?? 1}'` : fin ? 'ENDED' : 'UPCOMING'}
                      </span>
                    </div>

                    {/* Current Primary Assigned Channel Preview */}
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/40 pt-1.5">
                      {primary ? (
                        <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-primary">
                          {primary.logo ? (
                            <img
                              src={primary.logo}
                              alt={primary.name}
                              referrerPolicy="no-referrer"
                              className="h-4 w-4 shrink-0 rounded-sm object-contain bg-black/20"
                            />
                          ) : (
                            <Tv className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="truncate">{primary.name}</span>
                          {extraCount > 0 && (
                            <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px]">
                              +{extraCount} more
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">No TV channel assigned (hidden on site)</span>
                      )}
                      <span className="shrink-0 text-[10px] font-semibold text-primary">
                        {isSelected ? 'Editing' : 'Configure →'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Multi-Channel Selector & Ordering Panel */}
        <div className="bento-tile space-y-4 p-4 lg:col-span-6">
          {!selectedMatch ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center text-center">
              <Tv className="h-10 w-10 text-primary/70" />
              <h3 className="mt-3 font-heading text-base font-extrabold">Pick Any Match to Assign TV Channels</h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                Select multiple TV channels for any live, today&apos;s, or upcoming match. Channel #1 is automatically featured with its logo and name on public match cards. Matches with zero channels show no TV badge.
              </p>
            </div>
          ) : (
            <>
              {/* Selected Match Header */}
              <div className="rounded-xl border border-primary/40 bg-primary/10 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-primary">{selectedMatch.league_name}</div>
                    <h3 className="truncate font-heading text-sm font-extrabold sm:text-base">
                      {selectedMatch.home_name} vs {selectedMatch.away_name}
                    </h3>
                    <div className="text-[11px] text-muted-foreground">
                      {formatMatchDate(selectedMatch.kickoff, 'UTC')} · {formatKickoffTime(selectedMatch.kickoff, 'UTC')} UTC
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void saveAssignment(draftChannels)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground shadow hover:opacity-90 disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {saving ? 'Saving...' : 'Save Channels'}
                    </button>
                    {draftChannels.length > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void saveAssignment([])}
                        title="Clear all channels for this match"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 text-xs font-bold text-[#EF4444] hover:bg-[#EF4444] hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Assigned Channels Ordered List (#1 = Primary Shown on Cards!) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-heading text-xs font-extrabold uppercase tracking-wider">
                    Assigned Channels ({draftChannels.length})
                  </h4>
                  <span className="text-[11px] text-muted-foreground">Channel #1 shows on Home &amp; Match Cards</span>
                </div>

                {draftChannels.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No channels selected. Pick channels below or add a custom broadcaster, then click <strong>Save Channels</strong>.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {draftChannels.map((ch, idx) => (
                      <div
                        key={ch.id}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                          idx === 0
                            ? 'border-primary/60 bg-primary/10'
                            : 'border-border/70 bg-surface-2/70'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`grid h-6 w-6 shrink-0 place-items-center rounded-md font-mono text-[11px] font-extrabold ${
                              idx === 0
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-surface text-muted-foreground'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          {ch.logo ? (
                            <img
                              src={ch.logo}
                              alt={ch.name}
                              referrerPolicy="no-referrer"
                              className="h-6 w-6 shrink-0 rounded bg-black/20 object-contain"
                            />
                          ) : (
                            <Tv className="h-4 w-4 shrink-0 text-primary" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-bold">{ch.name}</span>
                              {idx === 0 && (
                                <span className="shrink-0 rounded bg-primary/20 px-1.5 py-0.5 text-[9px] font-extrabold text-primary">
                                  PRIMARY ON CARD
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleFreeStreamFlag(ch.id)}
                              className={`text-[10px] font-semibold ${
                                ch.isFreeStream ? 'text-emerald-400' : 'text-muted-foreground'
                              }`}
                            >
                              {ch.isFreeStream ? '✓ Listed in Free Stream filter' : 'Mark as Free Stream'}
                            </button>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => promoteToPrimary(idx)}
                              title="Make #1 Primary"
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2 text-[10px] font-bold hover:border-primary hover:text-primary"
                            >
                              <Star className="h-3 w-3" />
                              #1
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => moveChannel(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Move up"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground hover:text-foreground disabled:opacity-40"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveChannel(idx, 1)}
                            disabled={idx === draftChannels.length - 1}
                            aria-label="Move down"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground hover:text-foreground disabled:opacity-40"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeDraftChannel(ch.id)}
                            aria-label="Remove channel"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground hover:border-[#EF4444] hover:text-[#EF4444]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Search & Multi-Select from Live TV Catalog */}
              <div className="space-y-2 border-t border-border/60 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-heading text-xs font-extrabold uppercase tracking-wider">
                    Select TV Channels (Multi-Select)
                  </h4>
                  <span className="text-[10px] text-muted-foreground">{catalog.length} matching</span>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    value={channelSearch}
                    onChange={(e) => setChannelSearch(e.target.value)}
                    placeholder="Search Sky Sports, beIN, T Sports, ESPN, TNT, Star Sports, Sony..."
                    className="min-h-[38px] w-full rounded-xl border border-border bg-surface-2 pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="grid max-h-[210px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {catalog.map((ch) => {
                    const picked = draftChannels.some((x) => x.id === ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => toggleCatalogChannel(ch)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                          picked
                            ? 'border-primary bg-primary/15 text-foreground'
                            : 'border-border/70 bg-surface-2/60 hover:border-primary/40'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {ch.logo ? (
                            <img
                              src={ch.logo}
                              alt={ch.name}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="h-5 w-5 shrink-0 rounded bg-black/20 object-contain"
                            />
                          ) : (
                            <Tv className="h-4 w-4 shrink-0 text-primary" />
                          )}
                          <span className="truncate font-semibold">{ch.name.replace(' p13', '')}</span>
                        </div>
                        {picked ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                        ) : (
                          <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Add Custom TV Channel (Name + Optional Logo + Optional Stream URL) */}
              <div className="space-y-2 border-t border-border/60 pt-3">
                <h4 className="font-heading text-xs font-extrabold uppercase tracking-wider">
                  Or Add Custom Channel (Logo &amp; Name)
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Channel Name (e.g. T Sports HD)"
                    className="min-h-[38px] rounded-xl border border-border bg-surface-2 px-3 text-xs focus:border-primary focus:outline-none"
                  />
                  <input
                    type="url"
                    value={customLogo}
                    onChange={(e) => setCustomLogo(e.target.value)}
                    placeholder="Logo Image URL (optional)"
                    className="min-h-[38px] rounded-xl border border-border bg-surface-2 px-3 text-xs focus:border-primary focus:outline-none"
                  />
                  <input
                    type="url"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="Stream URL .m3u8 (optional)"
                    className="min-h-[38px] rounded-xl border border-border bg-surface-2 px-3 text-xs focus:border-primary focus:outline-none sm:col-span-2"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={customFree}
                      onChange={(e) => setCustomFree(e.target.checked)}
                      className="rounded border-border"
                    />
                    Include in &ldquo;Free Stream&rdquo; filter
                  </label>
                  <button
                    type="button"
                    onClick={addCustomChannel}
                    disabled={!customName.trim()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/15 px-3 text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Add Custom Channel
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
