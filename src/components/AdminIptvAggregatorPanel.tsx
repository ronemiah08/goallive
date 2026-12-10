import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  FolderGit2,
  GitMerge,
  Globe,
  Layers,
  Link2,
  Play,
  Plus,
  Power,
  RefreshCw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Split,
  Star,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useTvPlayer } from '../context/TvPlayerContext';

const CHANNEL_CATEGORIES = [
  'Sports 4K',
  'Sports',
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

type SubTab = 'repositories' | 'references' | 'channels' | 'duplicates' | 'health';

interface StreamHistoryEntry {
  ts: string;
  status: 'healthy' | 'degraded' | 'offline' | 'unchecked';
  latencyMs: number | null;
  startupMs: number | null;
  note: string;
}

interface AdminStreamSource {
  id: string;
  channelId: string;
  repositoryId: string;
  repositoryName: string;
  repositoryUrl: string;
  playlistRef: string;
  originalName: string;
  streamUrl: string;
  protocol: string;
  priority: number;
  disabled: boolean;
  removedFromSource: boolean;
  healthStatus: 'healthy' | 'degraded' | 'offline' | 'unchecked';
  healthScore: number;
  latencyMs: number | null;
  startupMs: number | null;
  segmentSuccessRate: number;
  bufferingCount: number;
  resolution: string | null;
  bandwidthBps: number | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastFailedAt: string | null;
  lastError: string | null;
  failureCount: number;
  consecutiveFailures: number;
  history: StreamHistoryEntry[];
}

interface AdminUnifiedChannel {
  id: string;
  canonicalName: string;
  alternativeNames: string[];
  logo: string;
  country: string;
  language: string;
  category: string;
  group: string;
  epgId: string;
  active: boolean;
  preferredSourceId: string | null;
  activeSourceId: string | null;
  sourceIds: string[];
  lastHealthCheckAt: string | null;
  isUhd?: boolean;
  manualOrder?: number | null;
  sources: AdminStreamSource[];
}

interface AdminRepository {
  id: string;
  name: string;
  url: string;
  urls?: string[];
  type: 'builtin' | 'github-repo' | 'm3u-url' | 'json-url' | 'xmltv-url';
  enabled: boolean;
  status: 'ready' | 'syncing' | 'upstream_unavailable';
  lastSynced: string | null;
  channelCount: number;
  sourceCount: number;
  addedUrlsCount: number;
  removedUrlsCount: number;
  discoveredFiles: string[];
  epgUrls: string[];
  defaultCountry?: string;
  note?: string;
}

type ReferenceCategory = 'web-portal' | 'github-topic' | 'github-app' | 'android-app' | 'playlist-shortlink';

interface AdminReferenceSource {
  id: string;
  name: string;
  url: string;
  category: ReferenceCategory;
  country?: string;
  description: string;
  notes?: string;
  enabled: boolean;
  addedAt: string;
}

interface MonitorConfig {
  intervalMs: number;
  timeoutMs: number;
  retryLimit: number;
  failureThreshold: number;
  recoveryIntervalMs: number;
  maxConcurrentChecks: number;
  cacheTtlMs: number;
}

interface IptvEngineOverview {
  totalUnifiedChannels: number;
  workableChannelsCount?: number;
  verifiedWorkingChannelsCount?: number;
  offlineOnlyChannelsCount?: number;
  adultBlockedCount?: number;
  deletedChannelsCount?: number;
  totalRawSources: number;
  deduplicatedSavedCount: number;
  multiSourceChannelsCount: number;
  healthBreakdown: {
    healthy: number;
    degraded: number;
    offline: number;
    unchecked: number;
    disabled: number;
  };
  repositories: AdminRepository[];
  referenceSources: AdminReferenceSource[];
  monitorConfig: MonitorConfig;
}

interface MergedGroupSummary {
  channelId: string;
  canonicalName: string;
  category: string;
  country: string;
  alternativeNames: string[];
  sourceCount: number;
}

interface DuplicateCandidate {
  channelAId: string;
  channelAName: string;
  channelBId: string;
  channelBName: string;
  confidence: number;
  reasons: string[];
}

interface AdminIptvAggregatorPanelProps {
  adminToken: string;
  onNotice: (msg: string | null) => void;
  onError: (msg: string | null) => void;
  onSyncOverview?: () => Promise<void>;
}

const healthBadgeClass = (status: AdminStreamSource['healthStatus']) => {
  if (status === 'healthy') return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  if (status === 'degraded') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  if (status === 'offline') return 'bg-live/15 text-live border-live/30';
  return 'bg-surface text-muted-foreground border-border';
};

export const AdminIptvAggregatorPanel: React.FC<AdminIptvAggregatorPanelProps> = ({
  adminToken,
  onNotice,
  onError,
  onSyncOverview,
}) => {
  const navigate = useNavigate();
  const { playChannel } = useTvPlayer();

  const [subTab, setSubTab] = useState<SubTab>('repositories');
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<IptvEngineOverview | null>(null);

  // Repositories & Single channel add
  const [repoName, setRepoName] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [repoCountry, setRepoCountry] = useState('');
  const [repoNote, setRepoNote] = useState('');
  const [expandedRepoId, setExpandedRepoId] = useState<string | null>(null);
  const [editingRepoId, setEditingRepoId] = useState<string | null>(null);
  const [repoDraft, setRepoDraft] = useState<{
    name: string;
    url: string;
    mirrorsText: string;
    defaultCountry: string;
    note: string;
    enabled: boolean;
  }>({ name: '', url: '', mirrorsText: '', defaultCountry: '', note: '', enabled: true });

  // Reference Sources Directory state
  const [refFilterCat, setRefFilterCat] = useState<'all' | ReferenceCategory>('all');
  const [refSearchQ, setRefSearchQ] = useState('');
  const [newRefName, setNewRefName] = useState('');
  const [newRefUrl, setNewRefUrl] = useState('');
  const [newRefCat, setNewRefCat] = useState<ReferenceCategory>('web-portal');
  const [newRefCountry, setNewRefCountry] = useState('');
  const [newRefDesc, setNewRefDesc] = useState('');
  const [newRefNotes, setNewRefNotes] = useState('');
  const [editingRefId, setEditingRefId] = useState<string | null>(null);
  const [refDraft, setRefDraft] = useState<{
    name: string;
    url: string;
    category: ReferenceCategory;
    country: string;
    description: string;
    notes: string;
    enabled: boolean;
  }>({ name: '', url: '', category: 'web-portal', country: '', description: '', notes: '', enabled: true });

  const [chName, setChName] = useState('');
  const [chUrl, setChUrl] = useState('');
  const [chBackupUrls, setChBackupUrls] = useState('');
  const [chLogo, setChLogo] = useState('');
  const [chGroup, setChGroup] = useState('Sports');
  const [chCountry, setChCountry] = useState('');
  const [chIsUhd, setChIsUhd] = useState(false);

  // Channels & Sources Inspector
  const [searchQ, setSearchQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [multiSourceOnly, setMultiSourceOnly] = useState(false);
  const [workableOnly, setWorkableOnly] = useState(true);
  const [showAddChannelBox, setShowAddChannelBox] = useState(false);
  const [channels, setChannels] = useState<AdminUnifiedChannel[]>([]);
  const [expandedChannelId, setExpandedChannelId] = useState<string | null>(null);
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [channelDraft, setChannelDraft] = useState<{
    name: string;
    category: string;
    country: string;
    logo: string;
    is_uhd: boolean;
  }>({ name: '', category: 'Sports', country: '', logo: '', is_uhd: false });
  const [priorityDrafts, setPriorityDrafts] = useState<Record<string, number>>({});

  // Duplicates & Merge
  const [mergedGroups, setMergedGroups] = useState<MergedGroupSummary[]>([]);
  const [candidates, setCandidates] = useState<DuplicateCandidate[]>([]);
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');

  // Monitor Config
  const [monitorDraft, setMonitorDraft] = useState<MonitorConfig>({
    intervalMs: 120000,
    timeoutMs: 6500,
    retryLimit: 2,
    failureThreshold: 3,
    recoveryIntervalMs: 60000,
    maxConcurrentChecks: 4,
    cacheTtlMs: 90000,
  });

  const authHeaders = useCallback(
    (json = false): HeadersInit => {
      const h: Record<string, string> = { Authorization: `Bearer ${adminToken}` };
      if (json) h['Content-Type'] = 'application/json';
      return h;
    },
    [adminToken]
  );

  const loadEngineOverview = useCallback(async () => {
    const res = await fetch('/api/admin/iptv/overview', { headers: authHeaders() });
    if (res.ok) {
      const data: IptvEngineOverview = await res.json();
      setOverview(data);
      setMonitorDraft(data.monitorConfig);
    }
  }, [authHeaders]);

  const loadAdminChannels = useCallback(
    async (
      q = searchQ,
      onlyMulti = multiSourceOnly,
      cat = categoryFilter,
      onlyWorkable = workableOnly
    ) => {
      const params = new URLSearchParams({ limit: '100' });
      if (q.trim()) params.set('q', q.trim());
      if (onlyMulti) params.set('multiSourceOnly', 'true');
      if (cat && cat !== 'all') params.set('category', cat);
      if (onlyWorkable) params.set('workableOnly', 'true');
      const res = await fetch(`/api/admin/iptv/channels?${params.toString()}`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        const d = await res.json();
        const list: AdminUnifiedChannel[] = d.channels || [];
        setChannels(list);
        const pMap: Record<string, number> = {};
        for (const ch of list) {
          for (const s of ch.sources) {
            pMap[s.id] = s.priority;
          }
        }
        setPriorityDrafts(pMap);
        setExpandedChannelId((prev) => (prev && list.some((c) => c.id === prev) ? prev : null));
      }
    },
    [authHeaders, searchQ, multiSourceOnly, categoryFilter, workableOnly]
  );

  const loadDuplicates = useCallback(async () => {
    const res = await fetch('/api/admin/iptv/duplicates', { headers: authHeaders() });
    if (res.ok) {
      const d = await res.json();
      setMergedGroups(d.mergedGroups || []);
      setCandidates(d.candidates || []);
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadEngineOverview();
    void loadAdminChannels('', false, 'all', true);
    void loadDuplicates();
  }, [adminToken]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAdminChannels(searchQ, multiSourceOnly, categoryFilter, workableOnly);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQ, multiSourceOnly, categoryFilter, workableOnly, loadAdminChannels]);

  const refreshAll = async () => {
    await Promise.all([
      loadEngineOverview(),
      loadAdminChannels(),
      loadDuplicates(),
      onSyncOverview ? onSyncOverview() : Promise.resolve(),
    ]);
  };

  const handleAddRepository = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch('/api/admin/iptv/repositories', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: repoName.trim() || undefined,
          url: repoUrl.trim(),
          defaultCountry: repoCountry.trim() || undefined,
          note: repoNote.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to scan and import repository');
      setRepoName('');
      setRepoUrl('');
      setRepoCountry('');
      setRepoNote('');
      await refreshAll();
      onNotice(
        `Scanned ${d.repository.name}: ${d.repository.sourceCount} streams unified across ${d.repository.channelCount} channels.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Repository import failed');
    } finally {
      setBusy(false);
    }
  };

  const beginEditRepository = (repo: AdminRepository) => {
    setEditingRepoId(repo.id);
    setRepoDraft({
      name: repo.name,
      url: repo.url,
      mirrorsText: (repo.urls || []).filter((u) => u !== repo.url).join('\n'),
      defaultCountry: repo.defaultCountry || '',
      note: repo.note || '',
      enabled: repo.enabled,
    });
  };

  const handleSaveRepository = async (repo: AdminRepository) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const mirrorList = repoDraft.mirrorsText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch(`/api/admin/iptv/repositories/${encodeURIComponent(repo.id)}`, {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: repoDraft.name.trim(),
          url: repo.type === 'builtin' ? undefined : repoDraft.url.trim(),
          urls: repo.type === 'builtin' ? undefined : [repoDraft.url.trim(), ...mirrorList],
          defaultCountry: repoDraft.defaultCountry.trim(),
          note: repoDraft.note.trim(),
          enabled: repoDraft.enabled,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update repository');
      setEditingRepoId(null);
      await refreshAll();
      onNotice(`Updated source "${d.repository.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Repository update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRepositoryEnabled = async (repo: AdminRepository) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/admin/iptv/repositories/${encodeURIComponent(repo.id)}`, {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({ enabled: !repo.enabled }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to toggle source');
      await refreshAll();
      onNotice(`${d.repository.name} is now ${d.repository.enabled ? 'ENABLED' : 'DISABLED'}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Toggle failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncRepository = async (repoId: string) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/admin/iptv/repositories/${encodeURIComponent(repoId)}/sync`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Sync failed');
      await refreshAll();
      onNotice(d.repository?.note || 'Repository refreshed.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Repository sync failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveRepository = async (repoId: string, name: string) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/admin/iptv/repositories/${encodeURIComponent(repoId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to remove repository');
      await refreshAll();
      onNotice(`Removed repository "${name}" and updated channel failover pools.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to remove repository');
    } finally {
      setBusy(false);
    }
  };

  const handleAddReference = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch('/api/admin/iptv/references', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: newRefName.trim(),
          url: newRefUrl.trim(),
          category: newRefCat,
          country: newRefCountry.trim() || undefined,
          description: newRefDesc.trim() || undefined,
          notes: newRefNotes.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to add external source');
      setNewRefName('');
      setNewRefUrl('');
      setNewRefCountry('');
      setNewRefDesc('');
      setNewRefNotes('');
      await loadEngineOverview();
      onNotice(`Added "${d.reference.name}" to All Sources Directory.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add source');
    } finally {
      setBusy(false);
    }
  };

  const beginEditReference = (item: AdminReferenceSource) => {
    setEditingRefId(item.id);
    setRefDraft({
      name: item.name,
      url: item.url,
      category: item.category,
      country: item.country || '',
      description: item.description,
      notes: item.notes || '',
      enabled: item.enabled,
    });
  };

  const handleSaveReference = async (id: string) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/admin/iptv/references/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: refDraft.name.trim(),
          url: refDraft.url.trim(),
          category: refDraft.category,
          country: refDraft.country.trim(),
          description: refDraft.description.trim(),
          notes: refDraft.notes.trim(),
          enabled: refDraft.enabled,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to save source');
      setEditingRefId(null);
      await loadEngineOverview();
      onNotice(`Saved "${d.reference.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save source');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReferenceEnabled = async (item: AdminReferenceSource) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch(`/api/admin/iptv/references/${encodeURIComponent(item.id)}`, {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      if (!res.ok) throw new Error('Failed to toggle reference status');
      await loadEngineOverview();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Toggle failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReference = async (id: string, name: string) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch(`/api/admin/iptv/references/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error('Failed to delete source');
      await loadEngineOverview();
      onNotice(`Deleted "${name}" from directory.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncAllRemote = async () => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch('/api/admin/tv/sync-all', {
        method: 'POST',
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error('Batch sync failed');
      await refreshAll();
      onNotice('All enabled remote repositories & playlists synchronized and deduplicated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSingleChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const backups = chBackupUrls
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch('/api/admin/iptv/channels', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: chName.trim(),
          stream_url: chUrl.trim(),
          backup_urls: backups.length ? backups : undefined,
          logo: chLogo.trim() || undefined,
          category: chGroup.trim() || 'Sports',
          group: chGroup.trim() || 'Sports',
          country: chCountry.trim() || undefined,
          is_uhd: chIsUhd,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to add channel');
      setChName('');
      setChUrl('');
      setChBackupUrls('');
      setChLogo('');
      setChCountry('');
      setChIsUhd(false);
      setShowAddChannelBox(false);
      await refreshAll();
      onNotice(
        `Added "${d.channel.name}" (${d.channel.source_count || 1} merged server${(d.channel.source_count || 1) === 1 ? '' : 's'}) and started auto-working stream verification.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add channel');
    } finally {
      setBusy(false);
    }
  };

  const beginEditChannel = (ch: AdminUnifiedChannel) => {
    setEditingChannelId(ch.id);
    setChannelDraft({
      name: ch.canonicalName,
      category: ch.category,
      country: ch.country || '',
      logo: ch.logo || '',
      is_uhd: Boolean(ch.isUhd),
    });
  };

  const handleSaveChannelEdit = async (channelId: string) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(channelId)}`, {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: channelDraft.name.trim(),
          category: channelDraft.category,
          group: channelDraft.category,
          country: channelDraft.country.trim(),
          logo: channelDraft.logo.trim(),
          is_uhd: channelDraft.is_uhd,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update channel');
      setEditingChannelId(null);
      await refreshAll();
      onNotice(`Updated channel "${d.channel.canonicalName}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Channel update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleMoveChannel = async (
    channelId: string,
    opts: { direction?: 'up' | 'down' | 'top'; targetCategory?: string }
  ) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(channelId)}/move`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          ...opts,
          orderedVisibleIds: channels.map((c) => c.id),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to move channel');
      await refreshAll();
      onNotice(
        opts.targetCategory
          ? `Moved "${d.channel.canonicalName}" to ${opts.targetCategory}.`
          : `Moved "${d.channel.canonicalName}" ${opts.direction === 'top' ? 'to top' : opts.direction}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Move channel failed');
    } finally {
      setBusy(false);
    }
  };

  const handleProbeChannel = async (channelId: string, name: string) => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(channelId)}/probe`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Stream probe failed');
      await Promise.all([loadAdminChannels(), loadEngineOverview()]);
      onNotice(
        `Checked "${name}": status ${String(d.channel?.status || 'checked').toUpperCase()} (${d.channel?.healthy_source_count ?? 0}/${d.channel?.source_count ?? 0} working servers).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Channel probe failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePurgeAdults = async () => {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch('/api/admin/iptv/purge-adults', {
        method: 'POST',
        headers: authHeaders(),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Adult purge failed');
      await refreshAll();
      onNotice(
        d.removedChannels > 0
          ? `Removed ${d.removedChannels} adult/18+ channels (${d.removedSources} streams).`
          : 'Clean scan complete — 0 adult/18+ channels present.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Adult purge failed');
    } finally {
      setBusy(false);
    }
  };

  const handleTestSource = async (sourceId: string) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch(`/api/admin/iptv/sources/${encodeURIComponent(sourceId)}/test`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Source health test failed');
      await Promise.all([loadAdminChannels(), loadEngineOverview()]);
      onNotice(
        `Source checked: ${d.source.healthStatus.toUpperCase()} · Score ${d.source.healthScore}/100${
          d.source.latencyMs ? ` · ${d.source.latencyMs}ms` : ''
        }`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Source test failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSource = async (sourceId: string, patch: { priority?: number; disabled?: boolean }) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch(`/api/admin/iptv/sources/${encodeURIComponent(sourceId)}`, {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify(patch),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update source');
      await Promise.all([loadAdminChannels(), loadEngineOverview()]);
      onNotice(`Stream source updated (Priority ${d.source.priority}, ${d.source.disabled ? 'Disabled' : 'Enabled'}).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Source update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSetPreferredSource = async (channelId: string, sourceId: string | null) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(channelId)}/preferred-source`, {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({ sourceId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update preferred source');
      await loadAdminChannels();
      onNotice(sourceId ? `Preferred source locked for ${d.channel.canonicalName}.` : `Cleared preferred override — automatic ranking restored.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Preferred source update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUnmergeSource = async (channelId: string, sourceId: string) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(channelId)}/unmerge`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ sourceId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to unmerge source');
      await refreshAll();
      onNotice(`Unmerged stream into standalone channel "${d.unmergedChannel.canonicalName}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unmerge failed');
    } finally {
      setBusy(false);
    }
  };

  const handleMergePair = async (sourceChannelId: string, targetChannelId: string) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch('/api/admin/iptv/channels/merge', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ sourceChannelId, targetChannelId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Merge failed');
      setMergeSourceId('');
      setMergeTargetId('');
      await refreshAll();
      onNotice(`Merged into unified channel "${d.channel.canonicalName}" (${d.channel.sources.length} sources).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Channel merge failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChannel = async (channelId: string, name: string) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch(`/api/admin/iptv/channels/${encodeURIComponent(channelId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Failed to remove channel');
      await refreshAll();
      onNotice(`Permanently removed channel "${name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePlayChannel = async (channelId: string) => {
    try {
      const res = await fetch(`/api/tv/channels/${encodeURIComponent(channelId)}`);
      if (res.ok) {
        const d = await res.json();
        if (d.channel) playChannel(d.channel);
      }
    } catch {
      // ignore and let route resolve channel
    }
    navigate(`/tv/channel/${channelId}`);
  };

  const handleSaveMonitorConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError(null);
    try {
      const res = await fetch('/api/admin/iptv/monitor-config', {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify(monitorDraft),
      });
      const d = await res.json();
      if (!res.ok) throw new Error('Failed to update health monitor settings');
      setMonitorDraft(d.monitorConfig);
      await loadEngineOverview();
      onNotice('Stream health monitor thresholds and failover intervals updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save monitor config');
    } finally {
      setBusy(false);
    }
  };

  const handleRunHealthSweep = async (maxChannels = 30) => {
    setBusy(true);
    onError(null);
    try {
      const res = await fetch('/api/admin/iptv/health-sweep', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ maxChannels }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error('Health sweep failed');
      await Promise.all([loadEngineOverview(), loadAdminChannels()]);
      onNotice(
        `Health sweep finished: checked ${d.summary.checkedSources} streams (${d.summary.healthy} working, ${d.summary.offline} offline).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Health sweep failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="bento-tile p-4">
          <div className="text-[11px] font-semibold text-muted-foreground">Total Workable Channels</div>
          <div className="mt-1 font-heading text-2xl font-extrabold tabular-nums text-emerald-400">
            {overview?.workableChannelsCount ?? overview?.totalUnifiedChannels ?? '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
            of {overview?.totalUnifiedChannels ?? '—'} unified · {overview?.verifiedWorkingChannelsCount ?? 0} verified live
          </div>
        </div>
        <div className="bento-tile p-4">
          <div className="text-[11px] font-semibold text-muted-foreground">Merged Stream Servers</div>
          <div className="mt-1 font-heading text-2xl font-extrabold tabular-nums text-primary">
            {overview?.totalRawSources ?? '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-400 tabular-nums">
            {overview ? `${overview.deduplicatedSavedCount} duplicates auto-merged` : '—'}
          </div>
        </div>
        <div className="bento-tile p-4">
          <div className="text-[11px] font-semibold text-muted-foreground">Multi-Server Auto-Failover</div>
          <div className="mt-1 font-heading text-2xl font-extrabold tabular-nums">
            {overview?.multiSourceChannelsCount ?? '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">Auto-picks working backup</div>
        </div>
        <div className="bento-tile p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
            <span>Adult Filter &amp; Health</span>
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 font-heading text-xs font-extrabold tabular-nums">
            <span className="text-emerald-400">{overview?.healthBreakdown.healthy ?? 0} OK</span>
            <span className="text-amber-300">{overview?.healthBreakdown.degraded ?? 0} Slow</span>
            <span className="text-live">{overview?.healthBreakdown.offline ?? 0} Off</span>
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
            0 Adult · {overview?.adultBlockedCount ?? 0} blocked · {overview?.offlineOnlyChannelsCount ?? 0} dead
          </div>
        </div>
      </div>

      {/* Engine Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {[
            { id: 'repositories', label: `Repositories & Feeds (${overview?.repositories.length ?? 0})`, icon: FolderGit2 },
            { id: 'references', label: `All External Sources (${overview?.referenceSources.length ?? 0})`, icon: Link2 },
            { id: 'channels', label: 'Unified Channels & Sources', icon: Layers },
            { id: 'duplicates', label: `Duplicates & Merge (${candidates.length})`, icon: GitMerge },
            { id: 'health', label: 'Health Monitor & Settings', icon: Settings2 },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as SubTab)}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 font-heading text-xs font-bold transition ${
                subTab === tab.id
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-surface-2 text-muted-foreground hover:text-foreground'
              }`}
            >
              <tab.icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSyncAllRemote()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3.5 font-heading text-xs font-extrabold text-primary hover:bg-primary hover:text-primary-foreground"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          Sync All Repositories
        </button>
      </div>

      {/* TAB 1: REPOSITORIES & SCANNER */}
      {subTab === 'repositories' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <form onSubmit={handleAddRepository} className="bento-tile space-y-3 p-4">
              <div className="flex items-center gap-2">
                <FolderGit2 className="h-4 w-4 text-primary" />
                <h3 className="font-heading text-sm font-extrabold">Add GitHub Repository or Playlist Source</h3>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Supports GitHub repos (auto-scans M3U, M3U8, JSON, XMLTV files), direct M3U/M3U8 links, JSON databases, and XMLTV feeds.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder="Source Label (optional)"
                  className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none sm:col-span-2"
                />
                <input
                  type="text"
                  maxLength={2}
                  value={repoCountry}
                  onChange={(e) => setRepoCountry(e.target.value.toUpperCase())}
                  placeholder="Country (BD, GB)"
                  className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs uppercase focus:border-primary focus:outline-none"
                />
              </div>
              <input
                type="url"
                required
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/iptv-repo or https://.../playlist.m3u8"
                className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
              <input
                type="text"
                value={repoNote}
                onChange={(e) => setRepoNote(e.target.value)}
                placeholder="Admin notes (optional)"
                className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] w-full rounded-xl bg-primary font-heading text-xs font-extrabold text-primary-foreground"
              >
                {busy ? 'Scanning Source...' : 'Scan, Deduplicate & Import'}
              </button>
            </form>

            <form onSubmit={handleAddSingleChannel} className="bento-tile space-y-3 p-4">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-primary" />
                <h3 className="font-heading text-sm font-extrabold">Add Live TV Channel (Multi-Server Supported)</h3>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Add a channel with primary + optional backup stream URLs. Adult/18+ channels are automatically rejected.
              </p>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={chName}
                  onChange={(e) => setChName(e.target.value)}
                  placeholder="Channel name (e.g. T-Sports)"
                  className="col-span-2 min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={2}
                  value={chCountry}
                  onChange={(e) => setChCountry(e.target.value.toUpperCase())}
                  placeholder="Country (BD)"
                  className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs uppercase focus:border-primary focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="url"
                  required
                  value={chUrl}
                  onChange={(e) => setChUrl(e.target.value)}
                  placeholder="Primary URL (https://.../stream.m3u8)"
                  className="col-span-2 min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                />
                <select
                  value={chGroup}
                  onChange={(e) => setChGroup(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                >
                  {CHANNEL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                value={chBackupUrls}
                onChange={(e) => setChBackupUrls(e.target.value)}
                placeholder="Backup server URLs (optional, one per line — auto-merged for failover)"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-[11px] focus:border-primary focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={chLogo}
                  onChange={(e) => setChLogo(e.target.value)}
                  placeholder="Logo image URL (optional)"
                  className="min-h-[36px] flex-1 rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                />
                <label className="flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={chIsUhd}
                    onChange={(e) => setChIsUhd(e.target.checked)}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  4K / UHD
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] w-full rounded-xl border border-primary/50 bg-primary/15 font-heading text-xs font-extrabold text-primary hover:bg-primary hover:text-primary-foreground"
              >
                Add &amp; Auto-Merge Channel
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(overview?.repositories || []).map((repo) => {
              const isExpanded = expandedRepoId === repo.id;
              const isEditing = editingRepoId === repo.id;
              return (
                <div
                  key={repo.id}
                  className={`bento-tile flex flex-col justify-between gap-3 p-4 ${!repo.enabled ? 'opacity-70' : ''}`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-heading text-xs font-extrabold text-primary">
                          Edit Repository / Pack ({repo.type})
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingRepoId(null)}
                          className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={repoDraft.name}
                          onChange={(e) => setRepoDraft({ ...repoDraft, name: e.target.value })}
                          placeholder="Source name"
                          className="min-h-[36px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none sm:col-span-2"
                        />
                        <input
                          type="text"
                          maxLength={2}
                          value={repoDraft.defaultCountry}
                          onChange={(e) => setRepoDraft({ ...repoDraft, defaultCountry: e.target.value.toUpperCase() })}
                          placeholder="Country"
                          className="min-h-[36px] rounded-xl border border-border bg-background px-3 text-xs uppercase focus:border-primary focus:outline-none"
                        />
                      </div>
                      {repo.type !== 'builtin' && (
                        <>
                          <input
                            type="url"
                            value={repoDraft.url}
                            onChange={(e) => setRepoDraft({ ...repoDraft, url: e.target.value })}
                            placeholder="Primary URL"
                            className="min-h-[36px] w-full rounded-xl border border-border bg-background px-3 font-mono text-[11px] focus:border-primary focus:outline-none"
                          />
                          <textarea
                            rows={2}
                            value={repoDraft.mirrorsText}
                            onChange={(e) => setRepoDraft({ ...repoDraft, mirrorsText: e.target.value })}
                            placeholder="Fallback mirror URLs (one per line, optional)"
                            className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-[11px] focus:border-primary focus:outline-none"
                          />
                        </>
                      )}
                      <input
                        type="text"
                        value={repoDraft.note}
                        onChange={(e) => setRepoDraft({ ...repoDraft, note: e.target.value })}
                        placeholder="Notes / attribution"
                        className="min-h-[36px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <label className="flex items-center gap-2 text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={repoDraft.enabled}
                            onChange={(e) => setRepoDraft({ ...repoDraft, enabled: e.target.checked })}
                            className="h-4 w-4 accent-primary"
                          />
                          Enabled in Live Pool
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingRepoId(null)}
                            className="min-h-[34px] rounded-lg border border-border px-3 text-xs font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveRepository(repo)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-primary px-3 text-xs font-extrabold text-primary-foreground"
                          >
                            <Save className="h-3.5 w-3.5" />
                            Save
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-heading text-sm font-extrabold">{repo.name}</span>
                              <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                                {repo.type}
                              </span>
                              {repo.defaultCountry && (
                                <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                                  {repo.defaultCountry}
                                </span>
                              )}
                              {!repo.enabled && (
                                <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-bold text-live">
                                  DISABLED
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{repo.url}</p>
                          </div>
                          <span
                            className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                              repo.status === 'ready'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : repo.status === 'syncing'
                                ? 'bg-primary/15 text-primary'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {repo.status.replace(/_/g, ' ')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                          <span>
                            <strong className="text-foreground">{repo.channelCount}</strong> unified
                          </span>
                          <span>
                            <strong className="text-foreground">{repo.sourceCount}</strong> streams
                          </span>
                          {repo.addedUrlsCount > 0 && <span className="text-emerald-400">+{repo.addedUrlsCount} added</span>}
                          {repo.removedUrlsCount > 0 && <span className="text-amber-300">-{repo.removedUrlsCount} removed</span>}
                          {repo.epgUrls.length > 0 && <span>{repo.epgUrls.length} XMLTV</span>}
                        </div>

                        {repo.note && <p className="text-[11px] text-muted-foreground">{repo.note}</p>}

                        {repo.discoveredFiles.length > 0 && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setExpandedRepoId(isExpanded ? null : repo.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                            >
                              {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                              {repo.discoveredFiles.length} discovered source file(s)
                            </button>
                            {isExpanded && (
                              <div className="mt-1.5 max-h-28 space-y-1 overflow-y-auto rounded-lg border border-border/60 bg-background p-2 text-[10px] text-muted-foreground">
                                {repo.discoveredFiles.map((f) => (
                                  <div key={f} className="truncate">
                                    {f}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px]">
                        <span className="text-muted-foreground">
                          {repo.lastSynced ? `Synced ${new Date(repo.lastSynced).toLocaleTimeString()}` : 'Built-in snapshot'}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => beginEditRepository(repo)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border bg-background px-2.5 font-semibold hover:border-primary/50"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleRepositoryEnabled(repo)}
                            className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 font-semibold ${
                              repo.enabled
                                ? 'bg-surface-2 text-muted-foreground hover:text-live'
                                : 'bg-emerald-500/15 text-emerald-400'
                            }`}
                          >
                            <Power className="h-3 w-3" />
                            {repo.enabled ? 'Disable' : 'Enable'}
                          </button>
                          {repo.type !== 'builtin' && (
                            <>
                              <button
                                type="button"
                                disabled={busy || !repo.enabled}
                                onClick={() => void handleSyncRepository(repo.id)}
                                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-surface-2 px-2.5 font-semibold hover:text-primary disabled:opacity-50"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Sync
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRemoveRepository(repo.id, repo.name)}
                                aria-label={`Remove ${repo.name}`}
                                className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-destructive/15 text-destructive hover:bg-destructive hover:text-white"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1B: ALL EXTERNAL SOURCES & REFERENCE PORTALS DIRECTORY */}
      {subTab === 'references' && (
        <div className="space-y-5">
          <form onSubmit={handleAddReference} className="bento-tile space-y-3 p-4">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-primary" />
              <h3 className="font-heading text-sm font-extrabold">Add External Portal, Companion App or Reference Source</h3>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Manage all non-playlist web TV portals, GitHub topic hubs, companion app repositories, APK links, and playlist shortlinks in one admin directory. Private LAN IPs and third-party user/pass portals are automatically blocked.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <input
                type="text"
                required
                value={newRefName}
                onChange={(e) => setNewRefName(e.target.value)}
                placeholder="Source name (e.g. RoarZone Web TV)"
                className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
              <input
                type="url"
                required
                value={newRefUrl}
                onChange={(e) => setNewRefUrl(e.target.value)}
                placeholder="https://..."
                className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
              <select
                value={newRefCat}
                onChange={(e) => setNewRefCat(e.target.value as ReferenceCategory)}
                className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              >
                <option value="web-portal">Web TV Portal</option>
                <option value="github-topic">GitHub Topic Directory</option>
                <option value="github-app">GitHub App / Tool Repo</option>
                <option value="android-app">Android / TV App Link</option>
                <option value="playlist-shortlink">Playlist Shortlink</option>
              </select>
              <input
                type="text"
                maxLength={2}
                value={newRefCountry}
                onChange={(e) => setNewRefCountry(e.target.value.toUpperCase())}
                placeholder="Country (optional, e.g. BD)"
                className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs uppercase focus:border-primary focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={newRefDesc}
                onChange={(e) => setNewRefDesc(e.target.value)}
                placeholder="Short description"
                className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none sm:col-span-2"
              />
              <input
                type="text"
                value={newRefNotes}
                onChange={(e) => setNewRefNotes(e.target.value)}
                placeholder="Admin notes (optional)"
                className="min-h-[38px] rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground"
            >
              <Plus className="h-4 w-4" />
              Add External Source to Directory
            </button>
          </form>

          <div className="bento-tile space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="no-scrollbar flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Types' },
                    { id: 'web-portal', label: 'Web Portals' },
                    { id: 'github-topic', label: 'GitHub Topics' },
                    { id: 'github-app', label: 'App Repos' },
                    { id: 'android-app', label: 'APK / TV Links' },
                    { id: 'playlist-shortlink', label: 'Shortlinks' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setRefFilterCat(cat.id)}
                    className={`min-h-[34px] rounded-xl px-3 text-xs font-bold ${
                      refFilterCat === cat.id
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border bg-surface-2 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={refSearchQ}
                  onChange={(e) => setRefSearchQ(e.target.value)}
                  placeholder="Filter external sources..."
                  className="min-h-[36px] w-full rounded-xl border border-border bg-background pl-9 pr-3 text-xs focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(overview?.referenceSources || [])
                .filter((r) => refFilterCat === 'all' || r.category === refFilterCat)
                .filter((r) => {
                  const q = refSearchQ.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    r.name.toLowerCase().includes(q) ||
                    r.url.toLowerCase().includes(q) ||
                    r.description.toLowerCase().includes(q) ||
                    (r.notes || '').toLowerCase().includes(q)
                  );
                })
                .map((item) => {
                  const isEditing = editingRefId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border border-border bg-surface-2 p-3.5 ${!item.enabled ? 'opacity-65' : ''}`}
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <input
                              type="text"
                              value={refDraft.name}
                              onChange={(e) => setRefDraft({ ...refDraft, name: e.target.value })}
                              placeholder="Name"
                              className="min-h-[34px] rounded-lg border border-border bg-background px-2.5 text-xs sm:col-span-2"
                            />
                            <input
                              type="text"
                              maxLength={2}
                              value={refDraft.country}
                              onChange={(e) => setRefDraft({ ...refDraft, country: e.target.value.toUpperCase() })}
                              placeholder="Country"
                              className="min-h-[34px] rounded-lg border border-border bg-background px-2.5 text-xs uppercase"
                            />
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <input
                              type="url"
                              value={refDraft.url}
                              onChange={(e) => setRefDraft({ ...refDraft, url: e.target.value })}
                              placeholder="URL"
                              className="min-h-[34px] rounded-lg border border-border bg-background px-2.5 font-mono text-[11px] sm:col-span-2"
                            />
                            <select
                              value={refDraft.category}
                              onChange={(e) => setRefDraft({ ...refDraft, category: e.target.value as ReferenceCategory })}
                              className="min-h-[34px] rounded-lg border border-border bg-background px-2.5 text-xs"
                            >
                              <option value="web-portal">Web Portal</option>
                              <option value="github-topic">GitHub Topic</option>
                              <option value="github-app">GitHub App Repo</option>
                              <option value="android-app">Android / TV App</option>
                              <option value="playlist-shortlink">Shortlink</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            value={refDraft.description}
                            onChange={(e) => setRefDraft({ ...refDraft, description: e.target.value })}
                            placeholder="Description"
                            className="min-h-[34px] w-full rounded-lg border border-border bg-background px-2.5 text-xs"
                          />
                          <input
                            type="text"
                            value={refDraft.notes}
                            onChange={(e) => setRefDraft({ ...refDraft, notes: e.target.value })}
                            placeholder="Notes"
                            className="min-h-[34px] w-full rounded-lg border border-border bg-background px-2.5 text-xs"
                          />
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingRefId(null)}
                              className="min-h-[32px] rounded-lg border border-border px-3 text-xs font-semibold"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSaveReference(item.id)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-primary px-3 text-xs font-extrabold text-primary-foreground"
                            >
                              <Save className="h-3.5 w-3.5" />
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-heading text-xs font-extrabold">{item.name}</span>
                                <span className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                                  {item.category}
                                </span>
                                {item.country && (
                                  <span className="rounded bg-background px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                                    {item.country}
                                  </span>
                                )}
                              </div>
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-mono text-[11px] text-primary hover:underline"
                              >
                                <span className="truncate">{item.url}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            </div>
                          </div>
                          <p className="text-[11px] text-foreground/85">{item.description}</p>
                          {item.notes && <p className="text-[10px] text-muted-foreground">{item.notes}</p>}
                          <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border/50 pt-2 text-[11px]">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => beginEditReference(item)}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border bg-background px-2.5 font-semibold hover:border-primary/50"
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleReferenceEnabled(item)}
                              className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 font-semibold ${
                                item.enabled
                                  ? 'bg-background text-muted-foreground hover:text-live'
                                  : 'bg-emerald-500/15 text-emerald-400'
                              }`}
                            >
                              <Power className="h-3 w-3" />
                              {item.enabled ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteReference(item.id, item.name)}
                              aria-label={`Delete ${item.name}`}
                              className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg bg-destructive/15 text-destructive hover:bg-destructive hover:text-white"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UNIFIED CHANNELS & MULTI-SOURCE INSPECTOR */}
      {subTab === 'channels' && (
        <div className="bento-tile space-y-4 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-heading text-sm font-extrabold">
                Full Live TV Channel Manager ({overview?.workableChannelsCount ?? channels.length} Workable Channels)
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Add channels with backup servers, reorder (Move Top/Up/Down), move categories, edit details, auto-probe working servers, or permanently delete channels.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddChannelBox((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-extrabold text-primary-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
                {showAddChannelBox ? 'Close Add Form' : 'Add Channel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunHealthSweep(40)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/50"
              >
                <Zap className="h-3.5 w-3.5 text-primary" />
                Probe 40 Streams
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePurgeAdults()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Purge Adult
              </button>
            </div>
          </div>

          {showAddChannelBox && (
            <form
              onSubmit={handleAddSingleChannel}
              className="space-y-2.5 rounded-xl border border-primary/40 bg-background/80 p-3.5"
            >
              <div className="font-heading text-xs font-extrabold text-primary">
                Add New Live TV Channel (Primary + Optional Backup Servers)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  value={chName}
                  onChange={(e) => setChName(e.target.value)}
                  placeholder="Channel name (e.g. T-Sports HD)"
                  className="min-h-[36px] rounded-xl border border-border bg-surface px-3 text-xs focus:border-primary focus:outline-none sm:col-span-2"
                />
                <select
                  value={chGroup}
                  onChange={(e) => setChGroup(e.target.value)}
                  className="min-h-[36px] rounded-xl border border-border bg-surface px-2.5 text-xs focus:border-primary focus:outline-none"
                >
                  {CHANNEL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={2}
                  value={chCountry}
                  onChange={(e) => setChCountry(e.target.value.toUpperCase())}
                  placeholder="Country (BD, UK, IN)"
                  className="min-h-[36px] rounded-xl border border-border bg-surface px-3 text-xs uppercase focus:border-primary focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="url"
                  required
                  value={chUrl}
                  onChange={(e) => setChUrl(e.target.value)}
                  placeholder="Primary stream URL (https://.../index.m3u8)"
                  className="min-h-[36px] rounded-xl border border-border bg-surface px-3 font-mono text-[11px] focus:border-primary focus:outline-none"
                />
                <input
                  type="url"
                  value={chLogo}
                  onChange={(e) => setChLogo(e.target.value)}
                  placeholder="Logo URL (optional)"
                  className="min-h-[36px] rounded-xl border border-border bg-surface px-3 text-xs focus:border-primary focus:outline-none"
                />
              </div>
              <textarea
                rows={2}
                value={chBackupUrls}
                onChange={(e) => setChBackupUrls(e.target.value)}
                placeholder="Optional backup stream URLs (one per line — automatically merged into failover pool)"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[11px] focus:border-primary focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={chIsUhd}
                    onChange={(e) => setChIsUhd(e.target.checked)}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  Mark as 4K / UHD
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[36px] rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
                >
                  Save Channel
                </button>
              </div>
            </form>
          )}

          {/* Filters Row */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[36px] rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold focus:border-primary focus:outline-none"
            >
              <option value="all">All Categories</option>
              {CHANNEL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold">
              <input
                type="checkbox"
                checked={workableOnly}
                onChange={(e) => setWorkableOnly(e.target.checked)}
                className="h-3.5 w-3.5 accent-primary"
              />
              Workable only
            </label>
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 text-xs font-semibold">
              <input
                type="checkbox"
                checked={multiSourceOnly}
                onChange={(e) => setMultiSourceOnly(e.target.checked)}
                className="h-3.5 w-3.5 accent-primary"
              />
              Multi-server only
            </label>
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search T-Sports, Sky, beIN, Star..."
                className="min-h-[36px] w-full rounded-xl border border-border bg-background pl-9 pr-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            {channels.length === 0 ? (
              <div className="rounded-xl border border-border/60 bg-surface-2 p-6 text-center text-xs text-muted-foreground">
                No unified channels matched the current filter.
              </div>
            ) : (
              channels.map((ch, rowIdx) => {
                const isOpen = expandedChannelId === ch.id;
                const isEditing = editingChannelId === ch.id;
                const activeSrc = ch.sources.find((s) => s.id === ch.activeSourceId) || ch.sources[0];

                return (
                  <div key={ch.id} className="overflow-hidden rounded-xl border border-border bg-surface-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => setExpandedChannelId(isOpen ? null : ch.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-[11px] font-extrabold text-primary">
                          {ch.logo ? (
                            <img src={ch.logo} alt="" className="h-6 w-6 object-contain" loading="lazy" />
                          ) : (
                            ch.canonicalName.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-heading text-xs font-extrabold">{ch.canonicalName}</span>
                            {typeof ch.manualOrder === 'number' && (
                              <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary tabular-nums">
                                #{rowIdx + 1}
                              </span>
                            )}
                            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary tabular-nums">
                              {ch.sources.length} {ch.sources.length === 1 ? 'server' : 'servers'}
                            </span>
                            {ch.preferredSourceId && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                Manual Preferred
                              </span>
                            )}
                            {activeSrc && (
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${healthBadgeClass(
                                  activeSrc.healthStatus
                                )}`}
                              >
                                {activeSrc.healthStatus}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {ch.category} {ch.country ? `· ${ch.country}` : ''}
                            {ch.alternativeNames.length > 1
                              ? ` · Aliases: ${ch.alternativeNames.slice(0, 4).join(', ')}`
                              : ''}
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-wrap shrink-0 items-center gap-1">
                        {/* Move Position Controls */}
                        <button
                          type="button"
                          disabled={busy}
                          title="Move to Top"
                          onClick={() => void handleMoveChannel(ch.id, { direction: 'top' })}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-primary"
                        >
                          <ArrowUpToLine className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy || rowIdx === 0}
                          title="Move Up"
                          onClick={() => void handleMoveChannel(ch.id, { direction: 'up' })}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-primary disabled:opacity-40"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy || rowIdx === channels.length - 1}
                          title="Move Down"
                          onClick={() => void handleMoveChannel(ch.id, { direction: 'down' })}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-primary disabled:opacity-40"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>

                        {/* Quick Move to Category */}
                        <select
                          aria-label={`Move ${ch.canonicalName} category`}
                          disabled={busy}
                          value={ch.category}
                          onChange={(e) => void handleMoveChannel(ch.id, { targetCategory: e.target.value })}
                          className="h-8 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold focus:border-primary focus:outline-none"
                        >
                          {CHANNEL_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => (isEditing ? setEditingChannelId(null) : beginEditChannel(ch))}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold hover:border-primary/50"
                        >
                          <Edit3 className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          title="Test merged servers and auto-select working server"
                          onClick={() => void handleProbeChannel(ch.id, ch.canonicalName)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold hover:border-primary/50"
                        >
                          <Zap className="h-3 w-3 text-primary" />
                          Auto-Check
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePlayChannel(ch.id)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-bold text-primary-foreground"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedChannelId(isOpen ? null : ch.id)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold hover:border-primary/50"
                        >
                          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          Servers
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteChannel(ch.id, ch.canonicalName)}
                          aria-label={`Delete ${ch.canonicalName}`}
                          className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg bg-destructive/15 text-destructive hover:bg-destructive hover:text-white"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="space-y-2.5 border-t border-border/60 bg-background/85 p-3">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                          <input
                            type="text"
                            value={channelDraft.name}
                            onChange={(e) => setChannelDraft({ ...channelDraft, name: e.target.value })}
                            placeholder="Channel display name"
                            className="min-h-[34px] rounded-lg border border-border bg-surface px-2.5 text-xs focus:border-primary focus:outline-none sm:col-span-2"
                          />
                          <select
                            value={channelDraft.category}
                            onChange={(e) => setChannelDraft({ ...channelDraft, category: e.target.value })}
                            className="min-h-[34px] rounded-lg border border-border bg-surface px-2 text-xs focus:border-primary focus:outline-none"
                          >
                            {CHANNEL_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            maxLength={2}
                            value={channelDraft.country}
                            onChange={(e) => setChannelDraft({ ...channelDraft, country: e.target.value.toUpperCase() })}
                            placeholder="Country (BD)"
                            className="min-h-[34px] rounded-lg border border-border bg-surface px-2.5 text-xs uppercase focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="url"
                            value={channelDraft.logo}
                            onChange={(e) => setChannelDraft({ ...channelDraft, logo: e.target.value })}
                            placeholder="Logo image URL"
                            className="min-h-[34px] flex-1 rounded-lg border border-border bg-surface px-2.5 text-xs focus:border-primary focus:outline-none"
                          />
                          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                            <input
                              type="checkbox"
                              checked={channelDraft.is_uhd}
                              onChange={(e) => setChannelDraft({ ...channelDraft, is_uhd: e.target.checked })}
                              className="h-3.5 w-3.5 accent-primary"
                            />
                            4K UHD
                          </label>
                          <button
                            type="button"
                            onClick={() => setEditingChannelId(null)}
                            className="min-h-[32px] rounded-lg border border-border px-3 text-xs font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveChannelEdit(ch.id)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-primary px-3 text-xs font-extrabold text-primary-foreground"
                          >
                            <Save className="h-3 w-3" />
                            Save
                          </button>
                        </div>
                      </div>
                    )}

                    {isOpen && (
                      <div className="space-y-2 border-t border-border/60 bg-background/70 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono text-muted-foreground">ID: {ch.id}</span>
                          {ch.preferredSourceId && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSetPreferredSource(ch.id, null)}
                              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-300 hover:bg-amber-500/20"
                            >
                              Clear Manual Override (Auto-Rank)
                            </button>
                          )}
                        </div>

                        <div className="space-y-2">
                          {ch.sources.map((src, idx) => {
                            const isActive = ch.activeSourceId === src.id;
                            const isPreferred = ch.preferredSourceId === src.id;
                            return (
                              <div
                                key={src.id}
                                className={`rounded-xl border p-3 text-xs ${
                                  isActive ? 'border-primary/50 bg-primary/5' : 'border-border/70 bg-surface'
                                } ${src.disabled ? 'opacity-65' : ''}`}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-heading font-extrabold tabular-nums">
                                        #{idx + 1} · {src.repositoryName}
                                      </span>
                                      <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                                        {src.protocol}
                                      </span>
                                      <span
                                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${healthBadgeClass(
                                          src.healthStatus
                                        )}`}
                                      >
                                        {src.healthStatus}
                                      </span>
                                      {isActive && (
                                        <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                                          ACTIVE
                                        </span>
                                      )}
                                      {isPreferred && (
                                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                          PREFERRED
                                        </span>
                                      )}
                                      {src.disabled && (
                                        <span className="rounded bg-destructive/20 px-1.5 py-0.5 text-[10px] font-bold text-live">
                                          DISABLED
                                        </span>
                                      )}
                                    </div>
                                    <div className="truncate font-mono text-[10px] text-muted-foreground">
                                      {src.streamUrl}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                                      <span>
                                        Score: <strong className="text-foreground">{src.healthScore}</strong>/100
                                      </span>
                                      <span>Quality: {src.resolution || 'Auto'}</span>
                                      <span>Latency: {src.latencyMs !== null ? `${src.latencyMs}ms` : '—'}</span>
                                      <span>Startup: {src.startupMs !== null ? `${src.startupMs}ms` : '—'}</span>
                                      <span>Segments: {Math.round(src.segmentSuccessRate * 100)}%</span>
                                      <span>Fails: {src.failureCount}</span>
                                    </div>
                                    {(src.lastError || src.history[0]) && (
                                      <div className="truncate text-[10px] text-muted-foreground">
                                        {src.lastError ? `Last error: ${src.lastError}` : `Latest: ${src.history[0]?.note}`}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleTestSource(src.id)}
                                      className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold hover:border-primary/50"
                                    >
                                      <Zap className="h-3 w-3 text-primary" />
                                      Test
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleSetPreferredSource(ch.id, isPreferred ? null : src.id)}
                                      className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold ${
                                        isPreferred
                                          ? 'bg-amber-500/20 text-amber-300'
                                          : 'border border-border bg-background hover:border-amber-500/40'
                                      }`}
                                    >
                                      <Star className="h-3 w-3" />
                                      {isPreferred ? 'Preferred' : 'Prefer'}
                                    </button>
                                    <div className="flex items-center gap-1 rounded-lg border border-border bg-background px-1.5 py-0.5">
                                      <span className="text-[10px] text-muted-foreground">Pri</span>
                                      <input
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={priorityDrafts[src.id] ?? src.priority}
                                        onChange={(e) =>
                                          setPriorityDrafts((prev) => ({
                                            ...prev,
                                            [src.id]: Number(e.target.value) || 50,
                                          }))
                                        }
                                        className="w-11 bg-transparent text-center text-[11px] font-bold tabular-nums focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          void handleUpdateSource(src.id, {
                                            priority: priorityDrafts[src.id] ?? src.priority,
                                          })
                                        }
                                        className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold hover:text-primary"
                                      >
                                        Set
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleUpdateSource(src.id, { disabled: !src.disabled })}
                                      className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-semibold ${
                                        src.disabled
                                          ? 'bg-emerald-500/15 text-emerald-400'
                                          : 'bg-destructive/15 text-live'
                                      }`}
                                    >
                                      {src.disabled ? 'Enable' : 'Disable'}
                                    </button>
                                    {ch.sources.length > 1 && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleUnmergeSource(ch.id, src.id)}
                                        className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold hover:border-primary/50"
                                        title="Split this stream into a standalone channel"
                                      >
                                        <Split className="h-3 w-3" />
                                        Unmerge
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DUPLICATE GROUPS & MANUAL MERGE */}
      {subTab === 'duplicates' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (mergeSourceId.trim() && mergeTargetId.trim()) {
                void handleMergePair(mergeSourceId.trim(), mergeTargetId.trim());
              }
            }}
            className="bento-tile space-y-3 p-4"
          >
            <div className="flex items-center gap-2">
              <GitMerge className="h-4 w-4 text-primary" />
              <h3 className="font-heading text-sm font-extrabold">Manual Channel Merge</h3>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Copy channel IDs from the Unified Channels tab to merge two separate records into one unified channel. Numbered editions (e.g. Star Sports 1 vs 2) are kept separate automatically unless merged manually.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                required
                value={mergeSourceId}
                onChange={(e) => setMergeSourceId(e.target.value)}
                placeholder="Source Channel ID (absorbed)"
                className="min-h-[38px] rounded-xl border border-border bg-background px-3 font-mono text-xs focus:border-primary focus:outline-none"
              />
              <input
                type="text"
                required
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value)}
                placeholder="Target Channel ID (kept)"
                className="min-h-[38px] rounded-xl border border-border bg-background px-3 font-mono text-xs focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[38px] rounded-xl bg-primary font-heading text-xs font-extrabold text-primary-foreground"
              >
                Merge into Target
              </button>
            </div>
          </form>

          {/* Near-Duplicate Candidates */}
          <div className="bento-tile space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-sm font-extrabold">
                Near-Duplicate Review Queue ({candidates.length})
              </h3>
              <button
                type="button"
                onClick={() => void loadDuplicates()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 text-[11px] font-semibold hover:border-primary/50"
              >
                <RefreshCw className="h-3 w-3" />
                Rescan
              </button>
            </div>
            {candidates.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No borderline duplicate candidates awaiting manual review. High-confidence matches have already been unified automatically.
              </p>
            ) : (
              <div className="space-y-2">
                {candidates.map((cand) => (
                  <div
                    key={`${cand.channelAId}-${cand.channelBId}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-heading font-bold">
                        <span>{cand.channelAName}</span>
                        <span className="text-muted-foreground">↔</span>
                        <span>{cand.channelBName}</span>
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary tabular-nums">
                          {Math.round(cand.confidence * 100)}% match
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {cand.reasons.join(' · ')}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleMergePair(cand.channelBId, cand.channelAId)}
                        className="min-h-[30px] rounded-lg bg-primary px-2.5 text-[11px] font-bold text-primary-foreground"
                      >
                        Keep {cand.channelAName}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleMergePair(cand.channelAId, cand.channelBId)}
                        className="min-h-[30px] rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold hover:border-primary/50"
                      >
                        Keep {cand.channelBName}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Merged Multi-Source Groups */}
          <div className="bento-tile space-y-3 p-4">
            <h3 className="font-heading text-sm font-extrabold">
              Active Unified Multi-Source Groups ({mergedGroups.length})
            </h3>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {mergedGroups.map((g) => (
                <div
                  key={g.channelId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-heading font-extrabold">{g.canonicalName}</span>
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400 tabular-nums">
                        {g.sourceCount} streams
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {g.category} {g.country ? `· ${g.country}` : ''} · Aliases: {g.alternativeNames.join(', ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQ(g.canonicalName);
                      setSubTab('channels');
                    }}
                    className="shrink-0 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold hover:border-primary/50"
                  >
                    Inspect
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: HEALTH MONITOR & FAILOVER SETTINGS */}
      {subTab === 'health' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="bento-tile space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              <h3 className="font-heading text-sm font-extrabold">On-Demand Health Sweep</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Probes stale HLS manifests, variants, 1KB media segments, and expired-cooldown offline sources using bounded concurrency.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunHealthSweep()}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-primary font-heading text-xs font-extrabold text-primary-foreground"
            >
              <Zap className="h-4 w-4" />
              {busy ? 'Probing Streams...' : 'Run Health Sweep (20 Streams)'}
            </button>
            <div className="space-y-1.5 rounded-xl border border-border/60 bg-surface-2 p-3 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Healthy Sources</span>
                <span className="font-bold text-emerald-400 tabular-nums">{overview?.healthBreakdown.healthy ?? 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Degraded / Buffering</span>
                <span className="font-bold text-amber-300 tabular-nums">{overview?.healthBreakdown.degraded ?? 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Offline (Cooldown Backoff)</span>
                <span className="font-bold text-live tabular-nums">{overview?.healthBreakdown.offline ?? 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Unchecked Queue</span>
                <span className="font-bold tabular-nums">{overview?.healthBreakdown.unchecked ?? 0}</span>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveMonitorConfig} className="bento-tile space-y-4 p-5 lg:col-span-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary" />
              <h3 className="font-heading text-sm font-extrabold">Health Checker &amp; Auto-Failover Thresholds</h3>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-muted-foreground">Background Sweep Interval (ms)</span>
                <input
                  type="number"
                  min={15000}
                  max={900000}
                  step={5000}
                  value={monitorDraft.intervalMs}
                  onChange={(e) => setMonitorDraft({ ...monitorDraft, intervalMs: Number(e.target.value) })}
                  className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-muted-foreground">Probe Timeout (ms)</span>
                <input
                  type="number"
                  min={2000}
                  max={20000}
                  step={500}
                  value={monitorDraft.timeoutMs}
                  onChange={(e) => setMonitorDraft({ ...monitorDraft, timeoutMs: Number(e.target.value) })}
                  className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-muted-foreground">Probe Retry Limit</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={monitorDraft.retryLimit}
                  onChange={(e) => setMonitorDraft({ ...monitorDraft, retryLimit: Number(e.target.value) })}
                  className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-muted-foreground">Failures Before Marking Offline</span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={monitorDraft.failureThreshold}
                  onChange={(e) => setMonitorDraft({ ...monitorDraft, failureThreshold: Number(e.target.value) })}
                  className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-muted-foreground">Recovery Cooldown Base (ms)</span>
                <input
                  type="number"
                  min={15000}
                  max={600000}
                  step={5000}
                  value={monitorDraft.recoveryIntervalMs}
                  onChange={(e) => setMonitorDraft({ ...monitorDraft, recoveryIntervalMs: Number(e.target.value) })}
                  className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-muted-foreground">Max Concurrent Probes</span>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={monitorDraft.maxConcurrentChecks}
                  onChange={(e) => setMonitorDraft({ ...monitorDraft, maxConcurrentChecks: Number(e.target.value) })}
                  className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-semibold text-muted-foreground">Health Cache TTL (ms)</span>
                <input
                  type="number"
                  min={15000}
                  max={600000}
                  step={5000}
                  value={monitorDraft.cacheTtlMs}
                  onChange={(e) => setMonitorDraft({ ...monitorDraft, cacheTtlMs: Number(e.target.value) })}
                  className="min-h-[38px] w-full rounded-xl border border-border bg-background px-3 tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground"
            >
              <CheckCircle2 className="h-4 w-4" />
              Save Monitor Configuration
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
