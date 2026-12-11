import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Moon,
  Newspaper,
  Palette,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sun,
  Trash2,
  Tv,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AdminIptvAggregatorPanel } from '../components/AdminIptvAggregatorPanel';
import { AdminAdsPanel } from '../components/admin/AdminAdsPanel';
import { AdminAgentSwarmPanel } from '../components/admin/AdminAgentSwarmPanel';
import { AdminBrandStudioPanel } from '../components/admin/AdminBrandStudioPanel';
import { AdminCommandCenter } from '../components/admin/AdminCommandCenter';
import { AdminContentHubPanel } from '../components/admin/AdminContentHubPanel';
import { AdminHeroSliderPanel } from '../components/admin/AdminHeroSliderPanel';
import { AdminMatchBroadcastPanel } from '../components/admin/AdminMatchBroadcastPanel';
import { AdminMatchControlPanel } from '../components/admin/AdminMatchControlPanel';
import { AdminSiteControlPanel } from '../components/admin/AdminSiteControlPanel';
import { AdminTrackingPanel } from '../components/admin/AdminTrackingPanel';
import { AdminTrackerSourcesPanel } from '../components/admin/AdminTrackerSourcesPanel';
import { AdminUsersManagementPanel } from '../components/admin/AdminUsersManagementPanel';
import { AdminWorldChannelsPanel } from '../components/admin/AdminWorldChannelsPanel';
import { Wordmark } from '../components/Wordmark';
import { useApp } from '../context/AppContext';
import type {
  AdminAnalyticsData,
  AdminBrandOverview,
  AdminMatchSummary,
  FootballDirectoryEntry,
  FootballSourceConfig,
  LeagueItem,
  PlaylistPack,
  PublicReleaseInfo,
  PublicSiteSettings,
} from '../types';

interface AdminSiteSettingsFull extends PublicSiteSettings {
  appleTeamId: string;
  androidSha256Fingerprint: string;
}

interface AdminOverview {
  football: {
    totalMatches: number;
    totalLeagues: number;
    liveCount: number;
    syncedAt: string;
  };
  footballSources: FootballSourceConfig[];
  footballDirectory?: FootballDirectoryEntry[];
  allLeagues: Array<LeagueItem & { hidden?: boolean }>;
  matchesPreview: AdminMatchSummary[];
  iptv: {
    totalChannels: number;
    categories: { name: string; count: number }[];
    packs: PlaylistPack[];
  };
  release: {
    version: string;
    buildNumber: string;
    apkMirrorUrl: string;
    uploadedApkFile: string;
    uploadedApkSize: number;
    uploadedApkSha256: string;
    uploadedAt: string | null;
    releaseNotes: string;
    showMobileApkBanner: boolean;
    appDisplayName: string;
    supportEmail: string;
    updatedAt: string;
  };
  publicRelease: PublicReleaseInfo;
  siteSettings: AdminSiteSettingsFull;
  brandOverview?: AdminBrandOverview;
  analytics?: AdminAnalyticsData;
}

type AdminTab = 'overview' | 'agent-swarm' | 'command' | 'tracker-sources' | 'tracking' | 'users' | 'football' | 'hero' | 'broadcasts' | 'world-tv' | 'iptv' | 'editorial' | 'brand' | 'ads' | 'site' | 'apk' | 'system';

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: AdminTab; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    title: 'Overview & Analytics',
    items: [
      { id: 'overview', label: 'Dashboard Overview', subtitle: 'Live metrics, traffic snapshot & quick controls', icon: Activity },
      { id: 'agent-swarm', label: '50-Agent Swarm & TV Auto', subtitle: 'Adaptive 1s match/TV scaling, pre-warmer & 1s cache sweeper', icon: Bot },
      { id: 'tracker-sources', label: 'Live Tracker & Speed', subtitle: '2D pitch ball tracking, 1s turbo sync & source speed rank', icon: Radio },
      { id: 'command', label: 'Source Transparency', subtitle: 'Multi-source score proof, CDN failover & cleaner bot', icon: ShieldCheck },
      { id: 'tracking', label: 'User & Visitor Tracking', subtitle: 'Accounts, guest IPs, page views & activity log', icon: BarChart3 },
      { id: 'users', label: 'User Accounts & Moderation', subtitle: 'Manage users, suspensions, Pro/VIP tiers & reports', icon: Users },
    ],
  },
  {
    title: 'Live Operations',
    items: [
      { id: 'football', label: 'Football & Matches', subtitle: 'Custom matches, overrides & 12 live score APIs', icon: Radio },
      { id: 'hero', label: 'Hero Slider & Featured', subtitle: 'Featured leagues, highlighted matches & live priority', icon: Activity },
      { id: 'broadcasts', label: 'Match TV & Broadcasts', subtitle: 'Assign per-match TV channels, logos & live schedule', icon: Tv },
      { id: 'world-tv', label: 'World Countries & TV', subtitle: 'All 200+ countries · Movies, News, Sports · Edit & Remove', icon: Globe },
      { id: 'iptv', label: 'Live TV & IPTV Engine', subtitle: 'Channels, failover sources, deduplication & health', icon: Tv },
      { id: 'editorial', label: 'News, Transfers & TV Guide', subtitle: 'Breaking stories, transfer tracker & regional broadcasters', icon: Newspaper },
    ],
  },
  {
    title: 'Experience & Branding',
    items: [
      { id: 'brand', label: 'Brand & Weekly Themes', subtitle: 'Logos, app icons, palettes & auto-rotation', icon: Palette },
      { id: 'ads', label: 'Desktop Ads Manager', subtitle: 'Home (20%) & Match Detail (30%) desktop ad slots', icon: Megaphone },
      { id: 'site', label: 'Site Design & Controls', subtitle: 'Feature flags, announcements & maintenance mode', icon: Sliders },
    ],
  },
  {
    title: 'Distribution & Security',
    items: [
      { id: 'apk', label: 'Apps (APK, iOS & TV)', subtitle: 'Direct APK hosting, store links & native kits', icon: Smartphone },
      { id: 'system', label: 'Security & Backups', subtitle: 'Admin credentials, cache flush & config export', icon: ShieldCheck },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export const AdminConsolePage: React.FC = () => {
  const {
    adminToken,
    setAdminToken,
    setAdminSession,
    account,
    theme,
    toggleTheme,
    siteSettings,
    brandState,
    refreshAppRelease,
    refreshSiteSettings,
    refreshBrandState,
  } = useApp();

  const [status, setStatus] = useState<{
    requiresSetup: boolean;
    hasEnvPasscode?: boolean;
    requiresEmail?: boolean;
    authenticated: boolean;
    adminEmail?: string;
  } | null>(null);
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [passcode, setPasscode] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // APK & Multi-Platform Store Release state
  const [appDisplayName, setAppDisplayName] = useState('GoalLive');
  const [version, setVersion] = useState('1.0.0');
  const [buildNumber, setBuildNumber] = useState('100');
  const [apkMirrorUrl, setApkMirrorUrl] = useState('');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [supportEmail, setSupportEmail] = useState('support@goallive.app');
  const [showMobileApkBanner, setShowMobileApkBanner] = useState(true);

  const [iosAppStoreUrl, setIosAppStoreUrl] = useState('');
  const [iosTestFlightUrl, setIosTestFlightUrl] = useState('');
  const [androidPlayStoreUrl, setAndroidPlayStoreUrl] = useState('');
  const [androidTvApkUrl, setAndroidTvApkUrl] = useState('');
  const [appleTeamId, setAppleTeamId] = useState('');
  const [androidSha256Fingerprint, setAndroidSha256Fingerprint] = useState('');

  // Security Credential Rotation state
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');

  const [sourceEdits, setSourceEdits] = useState<Record<string, { apiKey: string; customBaseUrl: string }>>({});

  const checkStatus = async (tokenOverride?: string | null) => {
    const tok = tokenOverride !== undefined ? tokenOverride : adminToken;
    const res = await fetch('/api/admin/status', {
      headers: tok ? { Authorization: `Bearer ${tok}` } : {},
    });
    if (res.ok) {
      const d = await res.json();
      setStatus(d);
      if (d.adminEmail) setNewAdminEmail(d.adminEmail);
      return Boolean(d.authenticated);
    }
    return false;
  };

  const loadOverview = async (tokOverride?: string | null) => {
    const tok = tokOverride !== undefined ? tokOverride : adminToken;
    if (!tok) return;
    const res = await fetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.ok) {
      const data: AdminOverview = await res.json();
      setOverview(data);
      setAppDisplayName(data.release.appDisplayName);
      setVersion(data.release.version);
      setBuildNumber(data.release.buildNumber);
      setApkMirrorUrl(data.release.apkMirrorUrl);
      setReleaseNotes(data.release.releaseNotes);
      setSupportEmail(data.release.supportEmail);
      setShowMobileApkBanner(data.release.showMobileApkBanner);

      if (data.siteSettings) {
        setIosAppStoreUrl(data.siteSettings.iosAppStoreUrl || '');
        setIosTestFlightUrl(data.siteSettings.iosTestFlightUrl || '');
        setAndroidPlayStoreUrl(data.siteSettings.androidPlayStoreUrl || '');
        setAndroidTvApkUrl(data.siteSettings.androidTvApkUrl || '');
        setAppleTeamId(data.siteSettings.appleTeamId || '');
        setAndroidSha256Fingerprint(data.siteSettings.androidSha256Fingerprint || '');
      }

      const editMap: Record<string, { apiKey: string; customBaseUrl: string }> = {};
      for (const s of data.footballSources || []) {
        editMap[s.id] = { apiKey: s.apiKey || '', customBaseUrl: s.customBaseUrl || '' };
      }
      setSourceEdits(editMap);
    }
  };

  useEffect(() => {
    void checkStatus().then((authed) => {
      if (authed) {
        void loadOverview();
      }
    });
  }, [adminToken]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint = status?.requiresSetup ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmailInput.trim(), passcode }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Authentication failed');
        return;
      }
      setAdminSession(d.token, d.email || adminEmailInput.trim());
      setPasscode('');
      await checkStatus(d.token);
      await loadOverview(d.token);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    });
    setAdminToken(null);
    setOverview(null);
    setStatus((prev) => (prev ? { ...prev, authenticated: false, adminEmail: undefined } : prev));
  };

  const refreshAllControlData = async () => {
    setBusy(true);
    try {
      await Promise.all([loadOverview(), refreshSiteSettings(), refreshAppRelease(), refreshBrandState()]);
    } finally {
      setBusy(false);
    }
  };

  const refreshFootball = async () => {
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/refresh-football', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Football refresh failed');
      await loadOverview();
      setNotice('Live football fixtures, scores & league tables refreshed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed');
    } finally {
      setBusy(false);
    }
  };

  const toggleFootballSource = async (src: FootballSourceConfig) => {
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/football-sources/${encodeURIComponent(src.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ enabled: !src.enabled }),
      });
      if (!res.ok) throw new Error('Failed to update source state');
      await loadOverview();
      setNotice(`${src.name} ${!src.enabled ? 'enabled and synced' : 'disabled'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const saveFootballSourceConfig = async (src: FootballSourceConfig) => {
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const edit = sourceEdits[src.id] || { apiKey: '', customBaseUrl: '' };
      const keyCapable = ['thesportsdb', 'football-data-org', 'api-football', 'scorebat', 'highlightly'].includes(src.id);
      const urlCapable = ['sportscore', 'livescorefootball'].includes(src.id);
      const res = await fetch(`/api/admin/football-sources/${encodeURIComponent(src.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          apiKey: keyCapable ? edit.apiKey : undefined,
          customBaseUrl: urlCapable ? edit.customBaseUrl : undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to save configuration');
      await loadOverview();
      setNotice(`${src.name} configuration updated and re-synced.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save source config');
    } finally {
      setBusy(false);
    }
  };

  const syncFootballSourceNow = async (src: FootballSourceConfig) => {
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/football-sources/${encodeURIComponent(src.id)}/sync`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Sync failed');
      await loadOverview();
      setNotice(`${src.name} live scores & standings synchronized.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setBusy(false);
    }
  };

  const syncAllIptv = async () => {
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/tv/sync-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('IPTV sync failed');
      await loadOverview();
      setNotice('All remote IPTV feeds synchronized.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'IPTV sync failed');
    } finally {
      setBusy(false);
    }
  };

  const saveApkAndStoreConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const [apkRes, storeRes] = await Promise.all([
        fetch('/api/admin/apk/config', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            appDisplayName,
            version,
            buildNumber,
            apkMirrorUrl,
            releaseNotes,
            supportEmail,
            showMobileApkBanner,
          }),
        }),
        fetch('/api/admin/site-settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            iosAppStoreUrl,
            iosTestFlightUrl,
            androidPlayStoreUrl,
            androidTvApkUrl,
            appleTeamId,
            androidSha256Fingerprint,
          }),
        }),
      ]);

      const apkJson = await apkRes.json();
      if (!apkRes.ok) throw new Error(apkJson.error || 'Failed to update APK settings');
      const storeJson = await storeRes.json();
      if (!storeRes.ok) throw new Error(storeJson.error || 'Failed to update Apple/TV store settings');

      await refreshAllControlData();
      setNotice('Android APK, Apple iOS/App Store & Smart TV release settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save release config');
    } finally {
      setBusy(false);
    }
  };

  const uploadApkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const buf = await file.arrayBuffer();
      const res = await fetch('/api/admin/apk/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/octet-stream',
        },
        body: buf,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'APK upload failed');
      await refreshAllControlData();
      setNotice(`Uploaded ${file.name} — direct mobile APK download is now live.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload APK');
    } finally {
      e.target.value = '';
      setBusy(false);
    }
  };

  const removeUploadedApk = async () => {
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/apk', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Failed to remove APK');
      await refreshAllControlData();
      setNotice('Hosted APK binary removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Remove failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePasscodeChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ currentPasscode, newPasscode, newEmail: newAdminEmail }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to rotate credentials');
      setAdminSession(d.token, d.email || newAdminEmail);
      setCurrentPasscode('');
      setNewPasscode('');
      setNotice('Administrator credentials updated and active sessions rotated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credential update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleFlushCaches = async () => {
    if (!adminToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/cache/flush', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Cache flush failed');
      await refreshAllControlData();
      setNotice('All football & IPTV caches flushed and re-synchronized.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cache flush failed');
    } finally {
      setBusy(false);
    }
  };

  const downloadBackupJson = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/export-backup', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Backup export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'goallive-admin-backup.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup download failed');
    }
  };

  // Exclusive Admin Authentication Gate (blocks all non-admin users)
  if (!status?.authenticated) {
    const isRegularUserSignedIn = account.signedIn && !account.isAdmin;
    return (
      <div className="mx-auto flex min-h-[72vh] max-w-md flex-col justify-center py-8">
        <div className="rounded-2xl border border-border/80 bg-surface p-6 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-bold tracking-tight text-foreground">
                {status?.requiresSetup ? 'Initialize Admin Access' : 'Administrator Sign In'}
              </h1>
              <p className="text-xs text-muted-foreground">
                Restricted workspace · Authorized administrator only
              </p>
            </div>
          </div>

          {isRegularUserSignedIn && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-semibold">Standard user account detected</div>
                <p className="mt-0.5 text-amber-200/80">
                  Signed in as {account.email}. Only the site administrator has access to this dashboard.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-live/40 bg-live/10 px-3.5 py-2.5 text-xs font-semibold text-live">
              {error}
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                Administrator Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={adminEmailInput}
                  onChange={(e) => setAdminEmailInput(e.target.value)}
                  placeholder="admin@domain.com"
                  className="min-h-[44px] w-full rounded-xl border border-border bg-background pl-10 pr-3.5 text-sm focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="current-password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter administrator password"
                className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {busy
                ? 'Verifying...'
                : status?.requiresSetup
                ? 'Claim Administrator Access'
                : 'Sign In to Admin Dashboard'}
            </button>
          </form>

          <div className="mt-5 border-t border-border/60 pt-4 text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to GoalLive Public Site
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentNav = ALL_NAV_ITEMS.find((n) => n.id === activeTab) || ALL_NAV_ITEMS[0];
  const brandName = siteSettings?.siteName || 'GoalLive';
  const activeIconUrl = brandState?.activeAssets?.icon || '/icon.svg';
  const analyticsSummary = overview?.analytics?.summary;

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      {/* Sidebar Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-border/70 px-5">
        <div className="flex items-center gap-2.5">
          <Wordmark compact name={brandName} iconUrl={activeIconUrl} />
          <span className="text-xs font-semibold text-muted-foreground">/ Admin</span>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Admin sections">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="mb-1.5 px-3 text-[11px] font-semibold text-muted-foreground">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-surface-2 hover:text-foreground'
                    }`}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sidebar Admin Footer */}
      <div className="border-t border-border/70 p-3 space-y-2">
        <div className="rounded-lg bg-surface-2 px-3 py-2">
          <div className="text-[11px] font-semibold text-foreground">Administrator</div>
          <div className="truncate font-mono text-[11px] text-muted-foreground">
            {status.adminEmail || account.email}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Live Site
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-muted-foreground hover:border-live hover:text-live"
          >
            <LogOut className="h-3.5 w-3.5" />
            Lock
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh-screen bg-background text-foreground">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border/80 bg-surface lg:block">
        <div className="sticky top-0 h-dvh">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex bg-black/60 backdrop-blur-sm lg:hidden">
          <div className="safe-pt safe-pb h-full w-72 max-w-[85vw] border-r border-border bg-surface">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            aria-label="Close sidebar overlay"
            className="flex-1"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Contextual Workspace Header */}
        <header className="safe-pt sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-border/80 bg-background/95 px-3 backdrop-blur-md sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin navigation"
              className="tap-44 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface text-foreground lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>Admin</span>
                <span aria-hidden="true">/</span>
                <span className="truncate font-semibold text-foreground">{currentNav.label}</span>
              </div>
              <p className="hidden truncate text-[11px] text-muted-foreground sm:block">
                {currentNav.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground hover:text-foreground"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-primary" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void refreshAllControlData()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-foreground hover:border-primary/60 disabled:opacity-60 sm:px-3"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin text-primary' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link
              to="/"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 sm:px-3.5"
            >
              <span className="hidden xs:inline sm:inline">View Site</span>
              <span className="sm:hidden">Site</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
          {notice && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-xs font-semibold text-primary">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
              <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {error && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-live/40 bg-live/10 px-4 py-3 text-xs font-semibold text-live">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* TAB 0: SOURCE TRANSPARENCY COMMAND CENTER */}
          {activeTab === 'command' && adminToken && <AdminCommandCenter adminToken={adminToken} />}

          {/* TAB 0A: 50-AGENT AUTONOMOUS SWARM & TV/CACHE AUTOMATION */}
          {activeTab === 'agent-swarm' && adminToken && <AdminAgentSwarmPanel adminToken={adminToken} />}

          {/* TAB 0B: LIVE BALL TRACKER & REAL-TIME SOURCE SPEED INTELLIGENCE */}
          {activeTab === 'tracker-sources' && adminToken && <AdminTrackerSourcesPanel adminToken={adminToken} />}

          {/* TAB 1: DASHBOARD OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Primary KPI Grid */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-xl border border-border/80 bg-surface p-5">
                  <div className="text-xs font-medium text-muted-foreground">Total Site Visits</div>
                  <div className="mt-2 font-heading text-3xl font-bold tracking-tight tabular-nums">
                    {(analyticsSummary?.totalVisits ?? 0).toLocaleString()}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {analyticsSummary?.todayVisits ?? 0} today · {analyticsSummary?.uniqueVisitors ?? 0} unique IPs
                  </div>
                </div>

                <div className="rounded-xl border border-border/80 bg-surface p-5">
                  <div className="text-xs font-medium text-muted-foreground">Registered Accounts</div>
                  <div className="mt-2 font-heading text-3xl font-bold tracking-tight tabular-nums">
                    {(analyticsSummary?.registeredUsersCount ?? 0).toLocaleString()}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    +{analyticsSummary?.todaySignups ?? 0} today · {analyticsSummary?.guestIpProfilesCount ?? 0} guest IPs
                  </div>
                </div>

                <div className="rounded-xl border border-border/80 bg-surface p-5">
                  <div className="text-xs font-medium text-muted-foreground">Football Matchday</div>
                  <div className="mt-2 font-heading text-3xl font-bold tracking-tight tabular-nums">
                    {overview?.football.totalMatches ?? '—'}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {overview?.football.liveCount ?? 0} live now · {overview?.football.totalLeagues ?? 0} leagues
                  </div>
                </div>

                <div className="rounded-xl border border-border/80 bg-surface p-5">
                  <div className="text-xs font-medium text-muted-foreground">Live TV Channels</div>
                  <div className="mt-2 font-heading text-3xl font-bold tracking-tight text-primary tabular-nums">
                    {overview?.iptv.totalChannels ?? '—'}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {overview?.iptv.packs.filter((p) => p.status === 'ready').length || 0} active playlists · {analyticsSummary?.totalActiveAlerts ?? 0} alerts
                  </div>
                </div>
              </div>

              {/* Operations + Quick Tracking Summary Split */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="rounded-xl border border-border/80 bg-surface p-5 lg:col-span-7">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h2 className="font-heading text-sm font-bold text-foreground">Top Visited Pages &amp; Posts</h2>
                      <p className="text-xs text-muted-foreground">Highest traffic routes across matches, TV &amp; leagues</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('tracking')}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Open Full Tracking →
                    </button>
                  </div>

                  {overview?.analytics?.topPages?.length ? (
                    <div className="divide-y divide-border/50">
                      {overview.analytics.topPages.slice(0, 6).map((p) => (
                        <div key={p.path} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-foreground">{p.title}</div>
                            <div className="truncate font-mono text-[11px] text-muted-foreground">{p.path}</div>
                          </div>
                          <div className="shrink-0 text-right font-mono tabular-nums">
                            <div className="font-semibold text-foreground">{p.visits.toLocaleString()}</div>
                            <div className="text-[10px] text-muted-foreground">{p.uniqueVisitors} unique</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Visit metrics appear automatically as visitors browse pages, matches, and Live TV channels.
                    </p>
                  )}
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="rounded-xl border border-border/80 bg-surface p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="font-heading text-sm font-bold text-foreground">Live Score Engine</h2>
                      <Radio className="h-4 w-4 text-live" />
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Live now: <strong className="text-foreground tabular-nums">{overview?.football.liveCount ?? 0}</strong> matches · Last sync:{' '}
                      <span className="font-mono tabular-nums">
                        {overview?.football.syncedAt ? new Date(overview.football.syncedAt).toLocaleTimeString() : '—'}
                      </span>
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void refreshFootball()}
                      className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                      Refresh Football Feeds
                    </button>
                  </div>

                  <div className="rounded-xl border border-border/80 bg-surface p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="font-heading text-sm font-bold text-foreground">Live TV &amp; IPTV Aggregation</h2>
                      <Tv className="h-4 w-4 text-primary" />
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      <strong className="text-foreground tabular-nums">
                        {overview?.iptv.packs.filter((p) => p.status === 'ready').length || 0}
                      </strong>{' '}
                      ready packs · <strong className="text-foreground tabular-nums">{overview?.iptv.totalChannels || 0}</strong> total streams
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void syncAllIptv()}
                        className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface-2 px-3.5 text-xs font-semibold text-foreground hover:border-primary/60"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                        Sync IPTV Packs
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('broadcasts')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
                      >
                        <Tv className="h-3.5 w-3.5" />
                        Assign Match TV Channels
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('tracking')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3.5 text-xs font-semibold text-foreground hover:border-primary/60"
                      >
                        <Users className="h-3.5 w-3.5 text-primary" />
                        User Analytics
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DETAILED USER & VISITOR TRACKING */}
          {activeTab === 'tracking' && (
            <AdminTrackingPanel
              analytics={overview?.analytics || null}
              busy={busy}
              onRefresh={refreshAllControlData}
            />
          )}

          {/* TAB 2B: ADMIN USER ACCOUNTS, SUBSCRIPTIONS & MODERATION */}
          {activeTab === 'users' && adminToken && (
            <AdminUsersManagementPanel
              adminToken={adminToken}
              onNotice={(m) => {
                setError(null);
                setNotice(m);
              }}
              onError={(m) => {
                setNotice(null);
                setError(m);
              }}
            />
          )}

          {/* TAB 3: BRAND & WEEKLY THEMES */}
          {activeTab === 'brand' && adminToken && overview?.brandOverview && (
            <AdminBrandStudioPanel
              adminToken={adminToken}
              brandOverview={overview.brandOverview}
              onUpdated={refreshAllControlData}
              onNotice={(m) => {
                setError(null);
                setNotice(m);
              }}
              onError={(m) => {
                setNotice(null);
                setError(m);
              }}
            />
          )}

          {/* TAB 3B: DESKTOP ADS MANAGER */}
          {activeTab === 'ads' && adminToken && <AdminAdsPanel adminToken={adminToken} />}

          {/* TAB 4: SITE DESIGN & CONTROLS */}
          {activeTab === 'site' && adminToken && overview?.siteSettings && (
            <AdminSiteControlPanel
              adminToken={adminToken}
              settings={overview.siteSettings}
              onSaved={refreshAllControlData}
              onNotice={(m) => {
                setError(null);
                setNotice(m);
              }}
              onError={(m) => {
                setNotice(null);
                setError(m);
              }}
            />
          )}

          {/* TAB 4B: EDITORIAL NEWS, TRANSFERS & TV GUIDE */}
          {activeTab === 'editorial' && adminToken && (
            <AdminContentHubPanel
              adminToken={adminToken}
              onNotice={(m) => {
                setError(null);
                setNotice(m);
              }}
              onError={(m) => {
                setNotice(null);
                setError(m);
              }}
            />
          )}

          {/* TAB 5: FOOTBALL, MATCHES & APIS */}
          {activeTab === 'football' && adminToken && (
            <div className="space-y-6">
              {overview?.siteSettings && (
                <AdminMatchControlPanel
                  adminToken={adminToken}
                  settings={overview.siteSettings}
                  allLeagues={overview.allLeagues || []}
                  matches={overview.matchesPreview || []}
                  onUpdated={refreshAllControlData}
                  onNotice={(m) => {
                    setError(null);
                    setNotice(m);
                  }}
                  onError={(m) => {
                    setNotice(null);
                    setError(m);
                  }}
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface p-4">
                <div>
                  <h2 className="font-heading text-sm font-bold">Multi-Source Live Football Chain ({overview?.footballSources?.length || 0} Connectors)</h2>
                  <p className="text-xs text-muted-foreground">
                    Automatic failover &amp; consensus verification across SportScore, ESPN Soccer, OpenLigaDB, TheSportsDB, Football-Data.org, API-Football, ScoreBat, Highlightly &amp; GitHub datasets.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void refreshFootball()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Sync All Sources
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {(overview?.footballSources || []).map((src) => {
                  const edit = sourceEdits[src.id] || { apiKey: src.apiKey || '', customBaseUrl: src.customBaseUrl || '' };
                  const keyCapable = ['thesportsdb', 'football-data-org', 'api-football', 'scorebat', 'highlightly'].includes(src.id);
                  const urlCapable = ['sportscore', 'livescorefootball'].includes(src.id);
                  return (
                    <div key={src.id} className="flex flex-col justify-between gap-3 rounded-xl border border-border/80 bg-surface p-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <h3 className="truncate font-heading text-sm font-bold">{src.name}</h3>
                            <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                              {src.category}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 text-xs font-semibold capitalize ${
                              src.status === 'ready'
                                ? 'text-emerald-500'
                                : src.status === 'syncing'
                                ? 'text-primary'
                                : src.status === 'disabled'
                                ? 'text-muted-foreground'
                                : 'text-live'
                            }`}
                          >
                            {src.status}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{src.description}</p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                          <span>Items: <strong className="text-foreground">{src.matchesFetched}</strong></span>
                          <span aria-hidden="true">·</span>
                          <span>Tables: <strong className="text-foreground">{src.tablesFetched}</strong></span>
                          {typeof src.latencyMs === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{src.latencyMs}ms</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{src.lastSyncAt ? `Synced ${new Date(src.lastSyncAt).toLocaleTimeString()}` : 'Pending sync'}</span>
                        </div>
                        {src.lastError && <p className="text-xs text-live">{src.lastError}</p>}

                        {keyCapable && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="password"
                              value={edit.apiKey}
                              onChange={(e) =>
                                setSourceEdits((prev) => ({
                                  ...prev,
                                  [src.id]: { ...edit, apiKey: e.target.value },
                                }))
                              }
                              placeholder={
                                src.id === 'thesportsdb'
                                  ? 'TheSportsDB API Key (default 123)'
                                  : `Optional ${src.name} API key / token`
                              }
                              className="h-9 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void saveFootballSourceConfig(src)}
                              className="h-9 rounded-lg bg-surface-2 px-3 text-xs font-semibold hover:text-primary"
                            >
                              Save Key
                            </button>
                          </div>
                        )}

                        {urlCapable && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="url"
                              value={edit.customBaseUrl}
                              onChange={(e) =>
                                setSourceEdits((prev) => ({
                                  ...prev,
                                  [src.id]: { ...edit, customBaseUrl: e.target.value },
                                }))
                              }
                              placeholder={`Custom ${src.name} endpoint URL`}
                              className="h-9 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void saveFootballSourceConfig(src)}
                              className="h-9 rounded-lg bg-surface-2 px-3 text-xs font-semibold hover:text-primary"
                            >
                              Save URL
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleFootballSource(src)}
                            className={`h-8 rounded-lg px-3 text-xs font-semibold ${
                              src.enabled ? 'bg-primary/15 text-primary' : 'bg-surface-2 text-muted-foreground'
                            }`}
                          >
                            {src.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <a
                            href={src.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 px-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                          >
                            Site <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                        <button
                          type="button"
                          disabled={busy || !src.enabled}
                          onClick={() => void syncFootballSourceNow(src)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-semibold hover:text-primary disabled:opacity-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Sync Now
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Complete 5-Category Football Data, GitHub & Live Score Reference Directory */}
              {overview?.footballDirectory && overview.footballDirectory.length > 0 && (
                <div className="space-y-4 rounded-xl border border-border/80 bg-surface p-5">
                  <div>
                    <h2 className="font-heading text-sm font-bold">
                      Complete Football APIs, GitHub Repositories &amp; Live Data Directory ({overview.footballDirectory.length} Sources)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      All integrated APIs, open GitHub datasets, statistics hubs, live score portals &amp; API discovery links.
                    </p>
                  </div>

                  {(
                    [
                      'Free Football APIs',
                      'Free GitHub Repositories',
                      'Free Football Data & Statistics',
                      'Free Football Live Score Websites',
                      'Free API Discovery Websites',
                    ] as const
                  ).map((groupName) => {
                    const items = overview.footballDirectory?.filter((d) => d.group === groupName) || [];
                    if (!items.length) return null;
                    return (
                      <div key={groupName} className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-primary">{groupName}</h3>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {items.map((item) => (
                            <a
                              key={`${groupName}-${item.name}`}
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-start justify-between gap-2 rounded-lg border border-border/70 bg-surface-2 p-3 text-xs transition hover:border-primary/50"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate font-heading font-bold text-foreground">{item.name}</span>
                                  {item.mode !== 'reference' && (
                                    <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-400">
                                      {item.mode === 'live_api'
                                        ? 'Live'
                                        : item.mode === 'github_feed'
                                        ? 'GitHub'
                                        : item.mode === 'highlights_api'
                                        ? 'Video'
                                        : 'API'}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate font-mono text-[10px] text-primary/80">{item.url}</p>
                                <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{item.note}</p>
                              </div>
                              <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            </a>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 5A: HERO SLIDER & FEATURED MATCH CONTROLS */}
          {activeTab === 'hero' && adminToken && (
            <AdminHeroSliderPanel
              adminToken={adminToken}
              onNotice={(m) => {
                setError(null);
                setNotice(m);
              }}
              onError={(m) => {
                setNotice(null);
                setError(m);
              }}
            />
          )}

          {/* TAB 5B: PER-MATCH TV CHANNELS & BROADCAST SCHEDULE */}
          {activeTab === 'broadcasts' && adminToken && (
            <AdminMatchBroadcastPanel
              adminToken={adminToken}
              onNotice={(m) => {
                setError(null);
                setNotice(m);
              }}
              onError={(m) => {
                setNotice(null);
                setError(m);
              }}
            />
          )}

          {/* TAB 5C: WORLD COUNTRIES & CATEGORIZED TV MANAGER */}
          {activeTab === 'world-tv' && adminToken && (
            <AdminWorldChannelsPanel
              adminToken={adminToken}
              onNotice={(m) => {
                setError(null);
                setNotice(m);
              }}
              onError={(m) => {
                setNotice(null);
                setError(m);
              }}
              onSyncOverview={() => loadOverview()}
            />
          )}

          {/* TAB 6: LIVE TV & IPTV ENGINE */}
          {activeTab === 'iptv' && adminToken && (
            <AdminIptvAggregatorPanel
              adminToken={adminToken}
              onNotice={setNotice}
              onError={setError}
              onSyncOverview={() => loadOverview()}
            />
          )}

          {/* TAB 7: APPS (APK, APPLE & TV) */}
          {activeTab === 'apk' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form onSubmit={saveApkAndStoreConfig} className="space-y-4 rounded-xl border border-border/80 bg-surface p-5 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-sm font-bold">
                    Android APK, Apple App Store &amp; Smart TV Releases
                  </h2>
                  <Link to="/app-download" className="text-xs font-semibold text-primary hover:underline">
                    View Download Hub →
                  </Link>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">App Name</label>
                    <input
                      type="text"
                      value={appDisplayName}
                      onChange={(e) => setAppDisplayName(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Version</label>
                    <input
                      type="text"
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Build Code</label>
                    <input
                      type="text"
                      value={buildNumber}
                      onChange={(e) => setBuildNumber(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      External Android APK Mirror URL
                    </label>
                    <input
                      type="url"
                      value={apkMirrorUrl}
                      onChange={(e) => setApkMirrorUrl(e.target.value)}
                      placeholder="https://.../GoalLive.apk"
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Google Play Store URL
                    </label>
                    <input
                      type="url"
                      value={androidPlayStoreUrl}
                      onChange={(e) => setAndroidPlayStoreUrl(e.target.value)}
                      placeholder="https://play.google.com/store/apps/details?id=com.goallive.app"
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Apple App Store URL (iPhone / iPad)
                    </label>
                    <input
                      type="url"
                      value={iosAppStoreUrl}
                      onChange={(e) => setIosAppStoreUrl(e.target.value)}
                      placeholder="https://apps.apple.com/app/id..."
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Apple TestFlight Beta URL
                    </label>
                    <input
                      type="url"
                      value={iosTestFlightUrl}
                      onChange={(e) => setIosTestFlightUrl(e.target.value)}
                      placeholder="https://testflight.apple.com/join/..."
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Android TV / Smart TV APK URL
                    </label>
                    <input
                      type="url"
                      value={androidTvApkUrl}
                      onChange={(e) => setAndroidTvApkUrl(e.target.value)}
                      placeholder="https://.../GoalLive-TV.apk"
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Support Email</label>
                    <input
                      type="email"
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Apple Team ID (Universal Links)
                    </label>
                    <input
                      type="text"
                      value={appleTeamId}
                      onChange={(e) => setAppleTeamId(e.target.value)}
                      placeholder="TEAMID0000"
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Android Signing SHA-256 Fingerprint
                    </label>
                    <input
                      type="text"
                      value={androidSha256Fingerprint}
                      onChange={(e) => setAndroidSha256Fingerprint(e.target.value)}
                      placeholder="AA:BB:CC:..."
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Release Notes</label>
                  <textarea
                    rows={3}
                    value={releaseNotes}
                    onChange={(e) => setReleaseNotes(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background p-3 text-xs focus:border-primary focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={showMobileApkBanner}
                    onChange={(e) => setShowMobileApkBanner(e.target.checked)}
                    className="h-4 w-4 accent-rose-500"
                  />
                  Enable mobile app banner metadata in release config
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 w-full rounded-lg bg-primary font-heading text-xs font-bold text-primary-foreground"
                >
                  Save &amp; Publish Platform Releases
                </button>
              </form>

              <div className="space-y-4 lg:col-span-5">
                <div className="space-y-3 rounded-xl border border-border/80 bg-surface p-5">
                  <h3 className="font-heading text-sm font-bold">Upload Signed Android `.apk`</h3>
                  <p className="text-xs text-muted-foreground">
                    Upload your compiled signed <code>GoalLive.apk</code> directly to host 1-tap mobile downloads.
                  </p>

                  {overview?.release.uploadedApkFile ? (
                    <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                      <div className="font-semibold text-emerald-400">
                        Active Hosted APK: {overview.release.uploadedApkFile} (
                        {(overview.release.uploadedApkSize / (1024 * 1024)).toFixed(2)} MB)
                      </div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        SHA-256: {overview.release.uploadedApkSha256}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <a
                          href="/api/app/download/goallive.apk"
                          download
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground"
                        >
                          <Download className="h-3 w-3" />
                          Test APK Download
                        </a>
                        <button
                          type="button"
                          onClick={() => void removeUploadedApk()}
                          className="inline-flex items-center gap-1 rounded-lg bg-destructive/15 px-3 py-1.5 text-[11px] font-semibold text-destructive"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove Binary
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                      No `.apk` binary uploaded yet. Users can download the Universal APK Build Kit (.zip) or install as PWA.
                    </div>
                  )}

                  <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-4 text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground">
                    <Upload className="h-4 w-4" />
                    <span>{busy ? 'Uploading...' : 'Select & Upload .apk File'}</span>
                    <input type="file" accept=".apk,application/vnd.android.package-archive" onChange={uploadApkFile} className="hidden" />
                  </label>
                </div>

                <div className="space-y-2 rounded-xl border border-border/80 bg-surface p-5">
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <h3 className="font-heading text-sm font-bold">Universal Native &amp; Store Kits</h3>
                    <span className="text-[11px] text-muted-foreground">Android · TV · iOS</span>
                  </div>
                  <a
                    href="/api/app/download/android-apk-kit.zip"
                    download
                    className="flex h-10 items-center justify-between rounded-lg bg-surface-2 px-3.5 text-xs font-semibold hover:text-primary"
                  >
                    <span>Universal Android Gradle + Cloud Workflow (.zip)</span>
                    <Download className="h-4 w-4 text-primary" />
                  </a>
                  {[
                    'play-store-metadata.json',
                    'apple-app-store-metadata.json',
                    'AndroidManifest.xml',
                    'Info.plist',
                    'PrivacyInfo.xcprivacy',
                    'capacitor.config.ts',
                  ].map((file) => (
                    <a
                      key={file}
                      href={`/api/store-kit/download/${encodeURIComponent(file)}`}
                      download={file}
                      className="flex h-9 items-center justify-between rounded-lg border border-border/60 bg-background px-3 text-xs font-medium hover:border-primary/50"
                    >
                      <span>{file}</span>
                      <Download className="h-3.5 w-3.5 text-primary" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: SECURITY & BACKUPS */}
          {activeTab === 'system' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <form onSubmit={handlePasscodeChange} className="space-y-3.5 rounded-xl border border-border/80 bg-surface p-5">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-primary" />
                  <h2 className="font-heading text-sm font-bold">Administrator Credentials</h2>
                </div>
                {status?.hasEnvPasscode ? (
                  <p className="text-xs text-muted-foreground">
                    <code>ADMIN_PASSCODE</code> is managed via server Secrets. Update it in Settings → Secrets to rotate.
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      Update the administrator email or rotate your password. Rotating revokes all other admin sessions.
                    </p>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-muted-foreground">Admin Email</label>
                      <input
                        type="email"
                        required
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-muted-foreground">Current Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={currentPasscode}
                        onChange={(e) => setCurrentPasscode(e.target.value)}
                        placeholder="Enter current password"
                        className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-muted-foreground">New Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newPasscode}
                        onChange={(e) => setNewPasscode(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="h-10 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="h-10 w-full rounded-lg bg-primary font-heading text-xs font-bold text-primary-foreground"
                    >
                      Save New Admin Credentials
                    </button>
                  </>
                )}
              </form>

              <div className="space-y-3.5 rounded-xl border border-border/80 bg-surface p-5">
                <h2 className="font-heading text-sm font-bold">Caches, Backups &amp; Endpoints</h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFlushCaches()}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                    Flush &amp; Re-Sync Caches
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadBackupJson()}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/50"
                  >
                    <Download className="h-3.5 w-3.5 text-primary" />
                    Export Config Backup
                  </button>
                </div>

                <div className="space-y-2 pt-1">
                  {[
                    { label: 'Public Site Settings JSON', href: '/api/site/settings' },
                    { label: 'Public Release JSON', href: '/api/app/release' },
                    { label: 'Web App Manifest (PWA)', href: '/manifest.webmanifest' },
                    { label: 'Android Asset Links', href: '/.well-known/assetlinks.json' },
                    { label: 'Apple Universal Links', href: '/.well-known/apple-app-site-association' },
                  ].map((ep) => (
                    <a
                      key={ep.href}
                      href={ep.href}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-9 items-center justify-between rounded-lg border border-border/70 bg-background px-3.5 text-xs font-medium hover:border-primary/50"
                    >
                      <span>{ep.label}</span>
                      <ExternalLink className="h-3.5 w-3.5 text-primary" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
