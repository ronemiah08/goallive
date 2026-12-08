import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  Palette,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sliders,
  Smartphone,
  Trash2,
  Tv,
  Upload,
} from 'lucide-react';
import { AdminIptvAggregatorPanel } from '../components/AdminIptvAggregatorPanel';
import { AdminBrandStudioPanel } from '../components/admin/AdminBrandStudioPanel';
import { AdminMatchControlPanel } from '../components/admin/AdminMatchControlPanel';
import { AdminSiteControlPanel } from '../components/admin/AdminSiteControlPanel';
import { useApp } from '../context/AppContext';
import type {
  AdminBrandOverview,
  AdminMatchSummary,
  LeagueItem,
  PlaylistPack,
  PublicReleaseInfo,
  PublicSiteSettings,
} from '../types';

interface FootballSourceConfig {
  id: 'espn-soccer' | 'openligadb' | 'thesportsdb' | 'openfootball' | 'livescorefootball';
  name: string;
  website: string;
  description: string;
  enabled: boolean;
  apiKey?: string;
  customBaseUrl?: string;
  status: 'ready' | 'syncing' | 'error' | 'disabled';
  lastSyncAt: string | null;
  matchesFetched: number;
  tablesFetched: number;
  lastError?: string | null;
}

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
}

type AdminTab = 'overview' | 'brand' | 'site' | 'football' | 'iptv' | 'apk' | 'system';

export const AdminConsolePage: React.FC = () => {
  const {
    adminToken,
    setAdminToken,
    refreshAppRelease,
    refreshSiteSettings,
    refreshBrandState,
  } = useApp();

  const [status, setStatus] = useState<{ requiresSetup: boolean; hasEnvPasscode?: boolean; authenticated: boolean } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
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

  // Security Passcode Rotation state
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');

  const [sourceEdits, setSourceEdits] = useState<Record<string, { apiKey: string; customBaseUrl: string }>>({});

  const checkStatus = async (tokenOverride?: string | null) => {
    const tok = tokenOverride !== undefined ? tokenOverride : adminToken;
    const res = await fetch('/api/admin/status', {
      headers: tok ? { Authorization: `Bearer ${tok}` } : {},
    });
    if (res.ok) {
      const d = await res.json();
      setStatus(d);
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
    const endpoint = status?.requiresSetup ? '/api/admin/bootstrap' : '/api/admin/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Authentication failed');
      return;
    }
    setAdminToken(d.token);
    setPasscode('');
    await checkStatus(d.token);
    await loadOverview(d.token);
  };

  const logout = async () => {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    });
    setAdminToken(null);
    setOverview(null);
  };

  const refreshAllControlData = async () => {
    await Promise.all([loadOverview(), refreshSiteSettings(), refreshAppRelease(), refreshBrandState()]);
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
      const res = await fetch(`/api/admin/football-sources/${encodeURIComponent(src.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          apiKey: src.id === 'thesportsdb' ? edit.apiKey : undefined,
          customBaseUrl: src.id === 'livescorefootball' ? edit.customBaseUrl : undefined,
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
        body: JSON.stringify({ currentPasscode, newPasscode }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to rotate passcode');
      setAdminToken(d.token);
      setCurrentPasscode('');
      setNewPasscode('');
      setNotice('Admin passcode updated and active sessions rotated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passcode update failed');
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

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Settings className="h-5 w-5 text-primary" />
          <div>
            <h1 className="font-heading text-2xl font-extrabold">Admin Control Center</h1>
            <p className="text-xs text-muted-foreground">
              Full self-service control across branding, features, live matches, IPTV channels, apps &amp; security
            </p>
          </div>
        </div>
        {status?.authenticated && (
          <button
            type="button"
            onClick={() => void logout()}
            className="min-h-[38px] rounded-xl border border-border bg-surface px-4 text-xs font-semibold hover:border-live"
          >
            Lock Console
          </button>
        )}
      </div>

      {!status?.authenticated ? (
        <form onSubmit={handleAuth} className="bento-tile mx-auto max-w-lg space-y-4 p-6">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-base font-extrabold">
              {status?.requiresSetup ? 'Claim First-Run Admin Passcode' : 'Sign In to Admin Console'}
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            {status?.requiresSetup
              ? 'Set an initial admin passcode (min 6 characters) or configure ADMIN_PASSCODE in server Secrets.'
              : 'Enter your server admin passcode to unlock full management controls.'}
          </p>
          {error && <p className="text-xs font-semibold text-live">{error}</p>}
          <input
            type="password"
            required
            minLength={6}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Enter admin passcode..."
            className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[44px] w-full rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground"
          >
            {status?.requiresSetup ? 'Claim Admin Access' : 'Unlock Admin'}
          </button>
        </form>
      ) : (
        <>
          {notice && (
            <div className="bento-tile flex items-center gap-2 border-primary/40 bg-primary/10 px-4 py-3 text-xs font-semibold text-primary">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div className="bento-tile border-live/40 bg-live/10 px-4 py-3 text-xs font-semibold text-live">{error}</div>
          )}

          {/* Admin Section Tabs */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {[
              { id: 'overview', label: 'Overview & Preview', icon: Activity },
              { id: 'brand', label: 'Brand & Weekly Themes', icon: Palette },
              { id: 'site', label: 'Site Design & Controls', icon: Sliders },
              { id: 'football', label: 'Football, Matches & APIs', icon: Radio },
              { id: 'iptv', label: 'Live TV & IPTV Engine', icon: Tv },
              { id: 'apk', label: 'Apps (APK, Apple & TV)', icon: Smartphone },
              { id: 'system', label: 'Security & Backups', icon: ShieldCheck },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as AdminTab)}
                className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 font-heading text-xs font-bold transition ${
                  activeTab === t.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bento-tile text-muted-foreground hover:text-foreground'
                }`}
              >
                <t.icon className="h-4 w-4" />
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="bento-tile p-4">
                  <div className="text-[11px] font-semibold text-muted-foreground">Competitions</div>
                  <div className="mt-1 font-heading text-2xl font-extrabold tabular-nums">
                    {overview?.football.totalLeagues ?? '—'}
                  </div>
                </div>
                <div className="bento-tile p-4">
                  <div className="text-[11px] font-semibold text-muted-foreground">Matches Loaded</div>
                  <div className="mt-1 font-heading text-2xl font-extrabold tabular-nums">
                    {overview?.football.totalMatches ?? '—'}
                  </div>
                </div>
                <div className="bento-tile p-4">
                  <div className="text-[11px] font-semibold text-muted-foreground">Live TV Channels</div>
                  <div className="mt-1 font-heading text-2xl font-extrabold tabular-nums text-primary">
                    {overview?.iptv.totalChannels ?? '—'}
                  </div>
                </div>
                <div className="bento-tile p-4">
                  <div className="text-[11px] font-semibold text-muted-foreground">Mobile APK Status</div>
                  <div className="mt-1 font-heading text-sm font-extrabold">
                    {overview?.publicRelease.hasDirectApk
                      ? `Live (v${overview.publicRelease.version})`
                      : `Source Kit (v${overview?.release.version || '1.0.0'})`}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="bento-tile space-y-3 p-5">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-live" />
                    <h2 className="font-heading text-base font-extrabold">Live Football Matchday Feed</h2>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Live right now: <strong>{overview?.football.liveCount ?? 0}</strong> matches · Last sync:{' '}
                    {overview?.football.syncedAt ? new Date(overview.football.syncedAt).toLocaleTimeString() : '—'}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void refreshFootball()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                    Force Refresh Football Data
                  </button>
                </div>

                <div className="bento-tile space-y-3 p-5">
                  <div className="flex items-center gap-2">
                    <Tv className="h-4 w-4 text-primary" />
                    <h2 className="font-heading text-base font-extrabold">Live TV &amp; Remote IPTV Feeds</h2>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {overview?.iptv.packs.filter((p) => p.status === 'ready').length || 0} active playlists ·{' '}
                    {overview?.iptv.totalChannels || 0} total channels
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void syncAllIptv()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-primary/50 bg-primary/15 px-4 font-heading text-xs font-extrabold text-primary hover:bg-primary hover:text-primary-foreground"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                    Sync All IPTV Sources
                  </button>
                </div>
              </div>

            </div>
          )}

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

              <div className="bento-tile flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <h2 className="font-heading text-base font-extrabold">Upstream Football Score &amp; Data Providers</h2>
                  <p className="text-xs text-muted-foreground">
                    Configure, enable/disable, or sync ESPN Soccer Scoreboard, OpenLigaDB, TheSportsDB, OpenFootball &amp; livescoreFootball.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void refreshFootball()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Sync All 5 Live Sources
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {(overview?.footballSources || []).map((src) => {
                  const edit = sourceEdits[src.id] || { apiKey: '', customBaseUrl: '' };
                  return (
                    <div key={src.id} className="bento-tile flex flex-col justify-between gap-3 p-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-heading text-sm font-extrabold">{src.name}</h3>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                              src.status === 'ready'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : src.status === 'syncing'
                                ? 'bg-primary/15 text-primary'
                                : src.status === 'disabled'
                                ? 'bg-surface-2 text-muted-foreground'
                                : 'bg-live/15 text-live'
                            }`}
                          >
                            {src.status}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{src.description}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                          <span>Matches: <strong className="text-foreground tabular-nums">{src.matchesFetched}</strong></span>
                          <span>Tables: <strong className="text-foreground tabular-nums">{src.tablesFetched}</strong></span>
                          <span className="text-muted-foreground">
                            {src.lastSyncAt ? `Synced ${new Date(src.lastSyncAt).toLocaleTimeString()}` : 'Pending sync'}
                          </span>
                        </div>
                        {src.lastError && <p className="text-[11px] text-live">{src.lastError}</p>}

                        {src.id === 'thesportsdb' && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="text"
                              value={edit.apiKey}
                              onChange={(e) =>
                                setSourceEdits((prev) => ({
                                  ...prev,
                                  [src.id]: { ...edit, apiKey: e.target.value },
                                }))
                              }
                              placeholder="TheSportsDB API Key (default 123)"
                              className="min-h-[36px] flex-1 rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void saveFootballSourceConfig(src)}
                              className="min-h-[36px] rounded-lg bg-surface-2 px-3 text-xs font-bold hover:text-primary"
                            >
                              Save Key
                            </button>
                          </div>
                        )}

                        {src.id === 'livescorefootball' && (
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
                              placeholder="Optional custom livescoreFootball server URL"
                              className="min-h-[36px] flex-1 rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void saveFootballSourceConfig(src)}
                              className="min-h-[36px] rounded-lg bg-surface-2 px-3 text-xs font-bold hover:text-primary"
                            >
                              Save URL
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void toggleFootballSource(src)}
                          className={`min-h-[34px] rounded-lg px-3 text-xs font-bold ${
                            src.enabled ? 'bg-primary/15 text-primary' : 'bg-surface-2 text-muted-foreground'
                          }`}
                        >
                          {src.enabled ? 'Enabled' : 'Disabled'}
                        </button>
                        <button
                          type="button"
                          disabled={busy || !src.enabled}
                          onClick={() => void syncFootballSourceNow(src)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-surface-2 px-3 text-xs font-semibold hover:text-primary disabled:opacity-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Sync Now
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'iptv' && adminToken && (
            <AdminIptvAggregatorPanel
              adminToken={adminToken}
              onNotice={setNotice}
              onError={setError}
              onSyncOverview={() => loadOverview()}
            />
          )}

          {activeTab === 'apk' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form onSubmit={saveApkAndStoreConfig} className="bento-tile space-y-4 p-5 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-base font-extrabold">
                    Android APK, Apple App Store &amp; Smart TV Releases
                  </h2>
                  <Link to="/app-download" className="text-xs font-bold text-primary hover:underline">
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
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Version</label>
                    <input
                      type="text"
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Build Code</label>
                    <input
                      type="text"
                      value={buildNumber}
                      onChange={(e) => setBuildNumber(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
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
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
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
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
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
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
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
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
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
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Support Email</label>
                    <input
                      type="email"
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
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
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs focus:border-primary focus:outline-none"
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
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Release Notes</label>
                  <textarea
                    rows={3}
                    value={releaseNotes}
                    onChange={(e) => setReleaseNotes(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background p-3 text-xs focus:border-primary focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={showMobileApkBanner}
                    onChange={(e) => setShowMobileApkBanner(e.target.checked)}
                    className="h-4 w-4 accent-lime-400"
                  />
                  Show &quot;Get App / APK&quot; strip on phones &amp; tablets
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] w-full rounded-xl bg-primary font-heading text-xs font-extrabold text-primary-foreground"
                >
                  Save &amp; Publish All Platform Releases
                </button>
              </form>

              <div className="space-y-4 lg:col-span-5">
                <div className="bento-tile space-y-3 p-5">
                  <h3 className="font-heading text-base font-extrabold">Upload Signed Android `.apk`</h3>
                  <p className="text-xs text-muted-foreground">
                    Upload your compiled signed <code>GoalLive.apk</code> directly to host 1-tap mobile APK downloads from this server.
                  </p>

                  {overview?.release.uploadedApkFile ? (
                    <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                      <div className="font-bold text-emerald-400">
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
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-extrabold text-primary-foreground"
                        >
                          <Download className="h-3 w-3" />
                          Test APK Download
                        </a>
                        <button
                          type="button"
                          onClick={() => void removeUploadedApk()}
                          className="inline-flex items-center gap-1 rounded-lg bg-destructive/15 px-3 py-1.5 text-[11px] font-bold text-destructive"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove Binary
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                      No `.apk` binary uploaded yet. Users can download the Universal APK Build Kit (.zip) or install on iPhone/Desktop/TV.
                    </div>
                  )}

                  <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary/50 bg-primary/15 px-4 font-heading text-xs font-extrabold text-primary hover:bg-primary hover:text-primary-foreground">
                    <Upload className="h-4 w-4" />
                    <span>{busy ? 'Uploading...' : 'Select & Upload .apk File'}</span>
                    <input type="file" accept=".apk,application/vnd.android.package-archive" onChange={uploadApkFile} className="hidden" />
                  </label>
                </div>

                <div className="bento-tile space-y-2.5 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-heading text-sm font-extrabold">Universal Native &amp; Store Kits</h3>
                    <span className="rounded bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                      Android + TV + iOS
                    </span>
                  </div>
                  <a
                    href="/api/app/download/android-apk-kit.zip"
                    download
                    className="flex min-h-[42px] items-center justify-between rounded-xl bg-surface-2 px-3.5 text-xs font-bold hover:text-primary"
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
                      className="flex min-h-[38px] items-center justify-between rounded-xl border border-border/60 bg-background px-3 text-xs font-semibold hover:border-primary/50"
                    >
                      <span>{file}</span>
                      <Download className="h-3.5 w-3.5 text-primary" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'system' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <form onSubmit={handlePasscodeChange} className="bento-tile space-y-3 p-5">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-primary" />
                  <h2 className="font-heading text-base font-extrabold">Admin Passcode Rotation</h2>
                </div>
                {status?.hasEnvPasscode ? (
                  <p className="text-xs text-muted-foreground">
                    <code>ADMIN_PASSCODE</code> is managed via environment Secrets. Update it in Settings → Secrets to rotate.
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      Change the admin passcode stored on the server. Rotating revokes previous admin sessions.
                    </p>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={currentPasscode}
                      onChange={(e) => setCurrentPasscode(e.target.value)}
                      placeholder="Current passcode"
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPasscode}
                      onChange={(e) => setNewPasscode(e.target.value)}
                      placeholder="New passcode (min 6 characters)"
                      className="min-h-[40px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[40px] w-full rounded-xl bg-primary font-heading text-xs font-extrabold text-primary-foreground"
                    >
                      Rotate Admin Passcode
                    </button>
                  </>
                )}
              </form>

              <div className="bento-tile space-y-3 p-5">
                <h2 className="font-heading text-base font-extrabold">Caches, Backups &amp; Verification</h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFlushCaches()}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/15 px-3 text-xs font-extrabold text-primary hover:bg-primary hover:text-primary-foreground"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                    Flush &amp; Re-Sync Caches
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadBackupJson()}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 px-3 text-xs font-bold hover:border-primary/50"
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
                      className="flex min-h-[38px] items-center justify-between rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-semibold hover:border-primary/50"
                    >
                      <span>{ep.label}</span>
                      <ExternalLink className="h-3.5 w-3.5 text-primary" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
