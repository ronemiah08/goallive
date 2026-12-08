import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Crown,
  Eye,
  Flag,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';

interface AdminUserRow {
  id: string;
  email: string;
  username: string;
  auth_provider: string;
  email_verified: number;
  account_status: 'active' | 'suspended' | 'banned';
  suspension_reason: string | null;
  subscription_tier: 'free' | 'pro' | 'vip';
  last_login_at: string | null;
  last_ip: string | null;
  login_count: number;
  created_at: string;
  display_name: string | null;
  country: string | null;
  favorite_club: string | null;
  xp: number | null;
  level: number | null;
  streak_days: number | null;
  comments_count: number;
  follows_count: number;
}

interface AdminReportRow {
  id: string;
  comment_id: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: string;
  comment_body: string;
  match_id: string;
  comment_status: string;
  author_id: string;
  author_username: string;
  author_status: string;
  reporter_username: string;
}

interface AdminActivityRow {
  id: string;
  user_id: string;
  activity_type: string;
  entity_type: string;
  title: string;
  ip_address: string;
  created_at: string;
  username: string;
  email: string;
}

interface OverviewPayload {
  stats: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    bannedUsers: number;
    premiumUsers: number;
    verifiedUsers: number;
    openReports: number;
    totalComments: number;
  };
  users: AdminUserRow[];
  reports: AdminReportRow[];
  activityLogs: AdminActivityRow[];
}

interface Props {
  adminToken: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const AdminUsersManagementPanel: React.FC<Props> = ({ adminToken, onNotice, onError }) => {
  const [subTab, setSubTab] = useState<'users' | 'reports' | 'logs'>('users');
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'banned'>('all');
  const [inspectedUser, setInspectedUser] = useState<Record<string, unknown> | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const res = await apiFetch(`/api/admin/users/overview?${params.toString()}`, { token: adminToken });
      if (res.ok) {
        setData(await res.json());
      } else {
        onError('Unable to load Admin user management overview.');
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, search, statusFilter, onError]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleInspectUser = async (userId: string) => {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, { token: adminToken });
    if (res.ok) {
      setInspectedUser(await res.json());
    }
  };

  const handleStatusChange = async (userId: string, status: 'active' | 'suspended' | 'banned', reason = '') => {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PUT',
      token: adminToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, reason }),
    });
    const d = await res.json();
    if (!res.ok) onError(d.error || 'Failed to update account status');
    else {
      onNotice(`Account status set to ${status}.`);
      await loadOverview();
    }
  };

  const handleSubscriptionChange = async (userId: string, tier: 'free' | 'pro' | 'vip') => {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/subscription`, {
      method: 'PUT',
      token: adminToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tier }),
    });
    const d = await res.json();
    if (!res.ok) onError(d.error || 'Failed to update subscription tier');
    else {
      onNotice(`Membership updated to ${tier.toUpperCase()}.`);
      await loadOverview();
    }
  };

  const handleModerateReport = async (reportId: string, action: 'resolve_hide' | 'resolve_delete' | 'dismiss') => {
    const res = await apiFetch(`/api/admin/reports/${encodeURIComponent(reportId)}/moderate`, {
      method: 'POST',
      token: adminToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      onNotice('Moderation action applied.');
      await loadOverview();
    }
  };

  const stats = data?.stats;

  return (
    <div className="space-y-5">
      {/* KPI Statistics Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: 'Total Users', value: stats?.totalUsers ?? 0 },
          { label: 'Active', value: stats?.activeUsers ?? 0, tone: 'text-emerald-400' },
          { label: 'Suspended / Banned', value: (stats?.suspendedUsers ?? 0) + (stats?.bannedUsers ?? 0), tone: 'text-live' },
          { label: 'Premium (Pro/VIP)', value: stats?.premiumUsers ?? 0, tone: 'text-amber-400' },
          { label: 'Verified Emails', value: stats?.verifiedUsers ?? 0, tone: 'text-primary' },
          { label: 'Open Reports', value: stats?.openReports ?? 0, tone: (stats?.openReports ?? 0) > 0 ? 'text-live' : '' },
          { label: 'Comments', value: stats?.totalComments ?? 0 },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-border/80 bg-surface p-3.5">
            <div className="text-[11px] text-muted-foreground">{k.label}</div>
            <div className={`mt-1 font-heading text-xl font-extrabold tabular-nums ${k.tone || 'text-foreground'}`}>
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Sub-Tabs & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
              subTab === 'users'
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-surface text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            User Directory ({data?.users.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
              subTab === 'reports'
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-surface text-muted-foreground hover:text-foreground'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            Moderation Reports ({stats?.openReports ?? 0} open)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('logs')}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
              subTab === 'logs'
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-surface text-muted-foreground hover:text-foreground'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            Activity Audit Logs ({data?.activityLogs.length ?? 0})
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* USERS DIRECTORY */}
      {subTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by email, @username, or display name..."
                className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex gap-1 rounded-lg border border-border bg-surface p-1">
              {(['all', 'active', 'suspended', 'banned'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`rounded-md px-2.5 py-1 text-xs font-bold capitalize ${
                    statusFilter === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border/80 bg-surface">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border/60 bg-surface-2 text-[11px] font-bold text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Membership</th>
                  <th className="px-3 py-3">XP / Level</th>
                  <th className="px-3 py-3">Activity</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {(data?.users || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      No matching user accounts found.
                    </td>
                  </tr>
                ) : (
                  (data?.users || []).map((u) => (
                    <tr key={u.id} className="hover:bg-surface-2/40">
                      <td className="px-4 py-3">
                        <div className="font-heading font-bold text-foreground">
                          {u.display_name || u.username}
                          {u.email_verified ? <CheckCircle2 className="ml-1 inline h-3.5 w-3.5 text-primary" /> : null}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          @{u.username} · {u.email}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`font-semibold capitalize ${
                            u.account_status === 'active'
                              ? 'text-emerald-400'
                              : u.account_status === 'suspended'
                              ? 'text-amber-400'
                              : 'text-live'
                          }`}
                        >
                          {u.account_status}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={u.subscription_tier}
                          onChange={(e) => void handleSubscriptionChange(u.id, e.target.value as 'free' | 'pro' | 'vip')}
                          className="h-7 rounded-md border border-border bg-background px-2 text-[11px] font-bold uppercase"
                        >
                          <option value="free">Free</option>
                          <option value="pro">Pro</option>
                          <option value="vip">VIP</option>
                        </select>
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums">
                        Lv.{u.level ?? 1} · {(u.xp ?? 0).toLocaleString()} XP
                      </td>
                      <td className="px-3 py-3 text-[11px] text-muted-foreground tabular-nums">
                        {u.login_count} logins · {u.follows_count} teams · {u.comments_count} comments
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleInspectUser(u.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface-2 px-2 text-[11px] font-semibold hover:border-primary/50"
                            title="Inspect safe profile"
                          >
                            <Eye className="h-3 w-3" />
                            View
                          </button>
                          {u.account_status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(u.id, 'suspended', 'Suspended by administrator')}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 text-[11px] font-semibold text-amber-400"
                            >
                              <ShieldAlert className="h-3 w-3" />
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(u.id, 'active')}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 text-[11px] font-semibold text-emerald-400"
                            >
                              <UserCheck className="h-3 w-3" />
                              Restore
                            </button>
                          )}
                          {u.account_status !== 'banned' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(u.id, 'banned', 'Banned for policy violation')}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-live/40 bg-live/10 px-2 text-[11px] font-semibold text-live"
                            >
                              <Ban className="h-3 w-3" />
                              Ban
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Privacy Safeguard: Password hashes, salts, reset tokens, and active session tokens are strictly withheld from administrator endpoints and UI.
          </p>
        </div>
      )}

      {/* MODERATION REPORTS QUEUE */}
      {subTab === 'reports' && (
        <div className="space-y-3">
          {(data?.reports || []).length === 0 ? (
            <div className="rounded-xl border border-border/80 bg-surface p-8 text-center text-xs text-muted-foreground">
              No community comment reports in the queue.
            </div>
          ) : (
            (data?.reports || []).map((r) => (
              <div key={r.id} className="rounded-xl border border-border/80 bg-surface p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-bold uppercase ${r.status === 'open' ? 'text-live' : 'text-emerald-400'}`}>
                      {r.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold">Reason: {r.reason}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-muted-foreground">
                      Reported by @{r.reporter_username} against @{r.author_username}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {new Date(r.created_at).toLocaleString()}
                  </span>
                </div>
                <div className="rounded-lg bg-background p-3 text-foreground">
                  &ldquo;{r.comment_body}&rdquo;
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Comment state: {r.comment_status} · Match ID: {r.match_id}
                  </div>
                </div>
                {r.status === 'open' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleModerateReport(r.id, 'resolve_hide')}
                      className="h-8 rounded-lg bg-amber-500/15 px-3 font-bold text-amber-400"
                    >
                      Hide Comment
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleModerateReport(r.id, 'resolve_delete')}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-live/15 px-3 font-bold text-live"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete Comment
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(r.author_id, 'suspended', `Community report: ${r.reason}`)}
                      className="h-8 rounded-lg border border-live/40 px-3 font-bold text-live"
                    >
                      Suspend Author
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleModerateReport(r.id, 'dismiss')}
                      className="h-8 rounded-lg border border-border bg-surface-2 px-3 font-semibold text-muted-foreground"
                    >
                      Dismiss Report
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ACTIVITY AUDIT LOGS */}
      {subTab === 'logs' && (
        <div className="overflow-x-auto rounded-xl border border-border/80 bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/60 bg-surface-2 text-[11px] font-bold text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-3 py-2.5">User</th>
                <th className="px-3 py-2.5">Event</th>
                <th className="px-3 py-2.5">Details</th>
                <th className="px-4 py-2.5 text-right">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {(data?.activityLogs || []).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5 font-semibold">@{log.username}</td>
                  <td className="px-3 py-2.5 text-primary">{log.activity_type}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{log.title}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-[11px] text-muted-foreground">{log.ip_address || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SAFE PROFILE INSPECTOR MODAL */}
      {inspectedUser && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-primary" />
                <h3 className="font-heading text-base font-extrabold">User Profile Inspector (Safe View)</h3>
              </div>
              <button type="button" onClick={() => setInspectedUser(null)} aria-label="Close inspector">
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-xl border border-border bg-background p-3.5 font-mono text-[11px] text-muted-foreground">
              {JSON.stringify(inspectedUser, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
