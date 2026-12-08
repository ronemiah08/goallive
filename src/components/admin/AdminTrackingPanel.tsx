import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Download,
  Eye,
  Globe,
  RefreshCw,
  Search,
  Star,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AdminAnalyticsData } from '../../types';

interface AdminTrackingPanelProps {
  analytics: AdminAnalyticsData | null;
  busy: boolean;
  onRefresh: () => Promise<void>;
}

type TrackingSubTab = 'pages' | 'users' | 'guests' | 'events';

const EVENT_LABELS: Record<string, string> = {
  page_visit: 'Page Visit',
  user_signup: 'Account Signup',
  user_login: 'User Sign In',
  password_reset: 'Password Reset',
  favorite_tv: 'Favorite TV',
  favorite_match: 'Favorite Match',
  match_alert_on: 'Match Alert On',
  match_alert_off: 'Match Alert Off',
  tv_play: 'TV Stream Play',
};

const ENTITY_LABELS: Record<string, string> = {
  home: 'Home',
  match: 'Match',
  tv_channel: 'Live TV',
  league: 'League',
  team: 'Team',
  player: 'Player',
  page: 'Page',
};

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const AdminTrackingPanel: React.FC<AdminTrackingPanelProps> = ({
  analytics,
  busy,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<TrackingSubTab>('pages');
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [eventFilter, setEventFilter] = useState<string>('all');

  const summary = analytics?.summary;
  const dailySeries = analytics?.dailySeries || [];
  const maxDailyVisits = Math.max(1, ...dailySeries.map((d) => d.visits));

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (analytics?.topPages || []).filter((p) => {
      if (entityFilter !== 'all' && p.entityType !== entityFilter) return false;
      if (!q) return true;
      return p.path.toLowerCase().includes(q) || p.title.toLowerCase().includes(q);
    });
  }, [analytics?.topPages, entityFilter, search]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (analytics?.registeredUsers || []).filter((u) => {
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.lastIp || '').toLowerCase().includes(q)
      );
    });
  }, [analytics?.registeredUsers, search]);

  const filteredGuests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (analytics?.guestVisitors || []).filter((g) => {
      if (!q) return true;
      return (
        g.ip.toLowerCase().includes(q) ||
        g.device.toLowerCase().includes(q) ||
        g.os.toLowerCase().includes(q) ||
        g.lastPath.toLowerCase().includes(q)
      );
    });
  }, [analytics?.guestVisitors, search]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (analytics?.recentEvents || []).filter((e) => {
      if (eventFilter !== 'all' && e.type !== eventFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.path.toLowerCase().includes(q) ||
        e.ip.toLowerCase().includes(q) ||
        (e.userEmail || '').toLowerCase().includes(q)
      );
    });
  }, [analytics?.recentEvents, eventFilter, search]);

  const exportCsv = () => {
    if (!analytics) return;
    const rows: string[][] = [
      ['Timestamp', 'Event', 'User Email', 'IP Address', 'Path', 'Title', 'Device', 'OS', 'Browser'],
      ...analytics.recentEvents.map((e) => [
        e.timestamp,
        EVENT_LABELS[e.type] || e.type,
        e.userEmail || 'Guest',
        e.ip,
        e.path,
        e.title,
        e.device,
        e.os,
        e.browser,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `goallive-user-tracking-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!analytics) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-xl border border-border/70 bg-surface" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-surface" />
      </div>
    );
  }

  const totalDevices = Math.max(
    1,
    analytics.deviceBreakdown.reduce((sum, d) => sum + d.count, 0)
  );

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold tracking-tight text-foreground">
            User, Visitor &amp; Page Traffic Intelligence
          </h2>
          <p className="text-xs text-muted-foreground">
            Real-time tracking of every page &amp; match visit, registered accounts, guest IP profiles, favorites, and notification alerts
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary/60"
          >
            <Download className="h-3.5 w-3.5 text-primary" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onRefresh()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3.5 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            Refresh Live Data
          </button>
        </div>
      </div>

      {/* KPI Strip — 6 Flat Single-Elevation Metrics */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          {
            label: 'Total Visits',
            value: summary?.totalVisits ?? 0,
            sub: `${summary?.todayVisits ?? 0} today`,
            icon: Eye,
          },
          {
            label: 'Unique Visitors',
            value: summary?.uniqueVisitors ?? 0,
            sub: `${summary?.todayUniqueVisitors ?? 0} unique today`,
            icon: Globe,
          },
          {
            label: 'Registered Users',
            value: summary?.registeredUsersCount ?? 0,
            sub: `+${summary?.todaySignups ?? 0} signed up today`,
            icon: UserCheck,
          },
          {
            label: 'Guest IP Profiles',
            value: summary?.guestIpProfilesCount ?? 0,
            sub: 'Tracked without login',
            icon: Users,
          },
          {
            label: 'Active Match Alerts',
            value: summary?.totalActiveAlerts ?? 0,
            sub: `${summary?.totalAlertSubscribers ?? 0} subscribers`,
            icon: Bell,
          },
          {
            label: 'Saved Favorites',
            value: summary?.totalSavedFavorites ?? 0,
            sub: 'TV, matches & clubs',
            icon: Star,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-border/80 bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{kpi.label}</span>
              <kpi.icon className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <div className="mt-2 font-heading text-2xl font-bold tracking-tight text-foreground tabular-nums">
              {kpi.value.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* 7-Day Traffic Trend + Device Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-border/80 bg-surface p-5 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-heading text-sm font-bold text-foreground">7-Day Visits &amp; Signups</h3>
              <p className="text-xs text-muted-foreground">Daily page views and unique IP activity</p>
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              Peak: {maxDailyVisits.toLocaleString()} visits
            </span>
          </div>

          <div className="grid h-40 grid-cols-7 items-end gap-2.5 pt-2">
            {dailySeries.map((day) => {
              const pct = Math.max(6, Math.round((day.visits / maxDailyVisits) * 100));
              const shortLabel = day.date.slice(5);
              return (
                <div key={day.date} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <span className="font-mono text-[11px] font-semibold text-foreground tabular-nums">
                    {day.visits}
                  </span>
                  <div className="relative flex w-full flex-1 items-end overflow-hidden rounded-md bg-surface-2">
                    <div
                      className="w-full rounded-md bg-primary/80 transition-all"
                      style={{ height: `${pct}%` }}
                      title={`${day.date}: ${day.visits} visits · ${day.uniqueVisitors} unique · ${day.signups} signups`}
                    />
                  </div>
                  <div className="text-center">
                    <div className="font-mono text-[10px] text-muted-foreground tabular-nums">{shortLabel}</div>
                    {day.signups > 0 && (
                      <div className="font-mono text-[9px] font-semibold text-emerald-500 tabular-nums">
                        +{day.signups} usr
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-surface p-5 lg:col-span-4">
          <h3 className="font-heading text-sm font-bold text-foreground">Visitor Devices</h3>
          <p className="mb-4 text-xs text-muted-foreground">Tracked across mobile, desktop &amp; Smart TV</p>
          {analytics.deviceBreakdown.length === 0 ? (
            <p className="text-xs text-muted-foreground">Device stats populate as visitors browse.</p>
          ) : (
            <div className="space-y-3">
              {analytics.deviceBreakdown
                .sort((a, b) => b.count - a.count)
                .map((d) => {
                  const pct = Math.round((d.count / totalDevices) * 100);
                  return (
                    <div key={d.device} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">{d.device}</span>
                        <span className="font-mono text-muted-foreground tabular-nums">
                          {d.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {/* Detailed Explorer Workspace */}
      <div className="rounded-xl border border-border/80 bg-surface">
        {/* Sub-Tabs & Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
          <div className="flex items-center gap-1 rounded-lg bg-surface-2 p-1">
            {[
              { id: 'pages', label: `Pages & Posts (${analytics.topPages.length})` },
              { id: 'users', label: `Accounts (${analytics.registeredUsers.length})` },
              { id: 'guests', label: `Guest IPs (${analytics.guestVisitors.length})` },
              { id: 'events', label: `Activity Log (${analytics.recentEvents.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as TrackingSubTab)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  subTab === t.id
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'pages' && (
              <select
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
                aria-label="Filter page type"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:border-primary focus:outline-none"
              >
                <option value="all">All Types</option>
                <option value="match">Matches</option>
                <option value="tv_channel">Live TV Channels</option>
                <option value="league">Leagues</option>
                <option value="home">Home</option>
                <option value="page">General Pages</option>
              </select>
            )}

            {subTab === 'events' && (
              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                aria-label="Filter event type"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:border-primary focus:outline-none"
              >
                <option value="all">All Events</option>
                <option value="page_visit">Page Visits</option>
                <option value="user_signup">Signups</option>
                <option value="user_login">Sign Ins</option>
                <option value="password_reset">Password Resets</option>
                <option value="favorite_tv">Favorite Live TV</option>
                <option value="favorite_match">Favorite Matches</option>
                <option value="match_alert_on">Match Alerts Enabled</option>
              </select>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search email, IP, page..."
                className="h-9 w-52 rounded-lg border border-border bg-background pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 1. Top Pages / Posts Table */}
        {subTab === 'pages' && (
          <div className="overflow-x-auto">
            {filteredPages.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No tracked page or post visits match your current filter.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] font-semibold text-muted-foreground">
                    <th className="px-4 py-2.5">Page / Match / Channel</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5 text-right">Total Visits</th>
                    <th className="px-4 py-2.5 text-right">Unique Visitors</th>
                    <th className="px-4 py-2.5 text-right">Last Visited</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredPages.map((row) => (
                    <tr key={row.path} className="transition-colors hover:bg-surface-2/60">
                      <td className="max-w-md px-4 py-2.5">
                        <div className="truncate font-semibold text-foreground">{row.title}</div>
                        <div className="truncate font-mono text-[11px] text-muted-foreground">{row.path}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {ENTITY_LABELS[row.entityType] || row.entityType}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-foreground tabular-nums">
                        {row.visits.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                        {row.uniqueVisitors.toLocaleString()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(row.lastVisitedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 2. Registered User Accounts Table */}
        {subTab === 'users' && (
          <div className="overflow-x-auto">
            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No registered user accounts yet. When fans sign up with Gmail &amp; password, their full profile and stats appear here.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] font-semibold text-muted-foreground">
                    <th className="px-4 py-2.5">User</th>
                    <th className="px-4 py-2.5">Last IP &amp; Device</th>
                    <th className="px-4 py-2.5 text-right">Visits</th>
                    <th className="px-4 py-2.5 text-right">TV / Match Favs</th>
                    <th className="px-4 py-2.5 text-right">Alerts</th>
                    <th className="px-4 py-2.5 text-right">Signed Up</th>
                    <th className="px-4 py-2.5 text-right">Last Login</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="transition-colors hover:bg-surface-2/60">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-foreground">{u.name}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">{u.email}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        <div className="font-mono text-[11px] text-foreground">{u.lastIp || '—'}</div>
                        <div className="text-[11px]">
                          {u.device} · {u.os} · {u.browser}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                        {u.visitCount.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                        {u.favoriteChannelsCount} TV / {u.favoriteMatchesCount} M
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-primary tabular-nums">
                        {u.matchAlertsCount}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(u.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 3. Guest IP Profiles Table */}
        {subTab === 'guests' && (
          <div className="overflow-x-auto">
            {filteredGuests.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No guest IP visitors recorded yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] font-semibold text-muted-foreground">
                    <th className="px-4 py-2.5">Guest IP Address</th>
                    <th className="px-4 py-2.5">Device / OS</th>
                    <th className="px-4 py-2.5">Last Page</th>
                    <th className="px-4 py-2.5 text-right">Visits</th>
                    <th className="px-4 py-2.5 text-right">Favorites</th>
                    <th className="px-4 py-2.5 text-right">Active Alerts</th>
                    <th className="px-4 py-2.5 text-right">Last Seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredGuests.map((g) => (
                    <tr key={g.ip} className="transition-colors hover:bg-surface-2/60">
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-foreground">
                        {g.ip}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {g.device} · {g.os} · {g.browser}
                      </td>
                      <td className="max-w-[200px] truncate px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {g.lastPath}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                        {g.visitCount.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                        {g.favoriteChannelsCount} TV / {g.favoriteMatchesCount} M
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-primary tabular-nums">
                        {g.matchAlertsCount}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(g.lastSeenAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 4. Real-Time Activity Log */}
        {subTab === 'events' && (
          <div className="overflow-x-auto">
            {filteredEvents.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No tracked events match your filter.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] font-semibold text-muted-foreground">
                    <th className="px-4 py-2.5">Time</th>
                    <th className="px-4 py-2.5">Activity</th>
                    <th className="px-4 py-2.5">Visitor / Account</th>
                    <th className="px-4 py-2.5">Target Page / Details</th>
                    <th className="px-4 py-2.5 text-right">Device</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredEvents.map((ev) => (
                    <tr key={ev.id} className="transition-colors hover:bg-surface-2/60">
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(ev.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-foreground">
                        <span
                          className={
                            ev.type === 'user_signup'
                              ? 'text-emerald-500'
                              : ev.type === 'match_alert_on'
                              ? 'text-primary'
                              : 'text-foreground'
                          }
                        >
                          {EVENT_LABELS[ev.type] || ev.type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-foreground">
                          {ev.userEmail || 'Guest Visitor'}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">{ev.ip}</div>
                      </td>
                      <td className="max-w-md px-4 py-2.5">
                        <div className="truncate font-medium text-foreground">{ev.title}</div>
                        <div className="truncate font-mono text-[11px] text-muted-foreground">{ev.path}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-[11px] text-muted-foreground">
                        {ev.device} · {ev.os}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Footer note */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Activity className="h-3.5 w-3.5 text-primary" />
        <span>
          Guest favorites and match notification subscriptions are persisted server-side by visitor IP and automatically merged when a guest creates an account.
        </span>
      </div>
    </div>
  );
};
