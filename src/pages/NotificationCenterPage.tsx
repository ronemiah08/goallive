import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Clock,
  SlidersHorizontal,
  Smartphone,
  Volume2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/apiClient';
import { formatKickoffTime } from '../utils';

interface InboxItem {
  id: string;
  category: string;
  title: string;
  body: string;
  matchId: string | null;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

const MATCH_EVENT_CONTROLS = [
  { key: 'goals', label: 'Goals', desc: 'Instant score alerts when a goal is scored' },
  { key: 'match_starting', label: 'Match Starting', desc: 'Kick-off whistle and pre-match reminders' },
  { key: 'half_time', label: 'Half Time', desc: '45-minute half-time score summary' },
  { key: 'full_time', label: 'Full Time', desc: 'Final whistle result and match summary' },
  { key: 'yellow_cards', label: 'Yellow Cards', desc: 'Bookings and cautions during live play' },
  { key: 'red_cards', label: 'Red Cards', desc: 'Sendings-off and second yellow dismissals' },
  { key: 'penalties', label: 'Penalties', desc: 'Penalty awarded, scored, or saved alerts' },
  { key: 'var_alerts', label: 'VAR Decisions', desc: 'VAR check reviews and overturned goals' },
  { key: 'substitutions', label: 'Substitutions', desc: 'Tactical player changes on the pitch' },
] as const;

const NEWS_LINEUP_CONTROLS = [
  { key: 'starting_lineups', label: 'Starting Lineups', desc: 'Official XI announcements 60 min before kick-off' },
  { key: 'team_news', label: 'Team News', desc: 'Injury updates, manager pressers, and squad lists' },
  { key: 'player_news', label: 'Player News', desc: 'Milestones, ratings, and updates for followed players' },
  { key: 'transfer_news', label: 'Transfer News', desc: 'Done deals, confirmed loans, and breaking rumours' },
] as const;

export const NotificationCenterPage: React.FC = () => {
  const {
    account,
    userToken,
    profileBundle,
    refreshProfileBundle,
    setUnreadNotifications,
    matchAlerts,
    toggleMatchAlert,
    browserNotifPermission,
    requestBrowserNotificationPermission,
    pushLocalNotification,
    timezone,
  } = useApp();

  const [viewTab, setViewTab] = useState<'inbox' | 'preferences' | 'matches'>('inbox');
  const [filter, setFilter] = useState<'all' | 'unread' | 'goal' | 'community' | 'system'>('all');
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const [prefs, setPrefs] = useState<Record<string, boolean | string>>({
    goals: true,
    match_starting: true,
    half_time: true,
    full_time: true,
    yellow_cards: false,
    red_cards: true,
    penalties: true,
    var_alerts: true,
    substitutions: false,
    team_news: true,
    player_news: true,
    transfer_news: true,
    starting_lineups: true,
    push_enabled: true,
    in_app_enabled: true,
    sound_enabled: true,
    sound_profile: 'stadium_whistle',
    quiet_hours_enabled: false,
    quiet_hours_start: '23:00',
    quiet_hours_end: '07:00',
    favorite_only: false,
  });

  useEffect(() => {
    if (profileBundle?.notificationPreferences) {
      setPrefs(profileBundle.notificationPreferences);
    }
  }, [profileBundle]);

  const loadInbox = useCallback(async () => {
    if (!account.signedIn || account.isAdmin) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/notifications/inbox?filter=${encodeURIComponent(filter)}`, {
        token: userToken,
      });
      if (res.ok) {
        const d = await res.json();
        setInbox(d.notifications || []);
        setUnreadCount(d.unreadCount || 0);
        setUnreadNotifications(d.unreadCount || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [account.signedIn, account.isAdmin, filter, userToken, setUnreadNotifications]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const savePrefUpdate = async (patch: Record<string, boolean | string>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    if (account.signedIn && !account.isAdmin) {
      const res = await apiFetch('/api/notifications/preferences', {
        method: 'PUT',
        token: userToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (res.ok) {
        await refreshProfileBundle();
      }
    }
  };

  const handleMarkRead = async (id: string) => {
    const res = await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
      token: userToken,
    });
    if (res.ok) {
      const d = await res.json();
      setInbox(d.notifications || []);
      setUnreadCount(d.unreadCount || 0);
      setUnreadNotifications(d.unreadCount || 0);
    }
  };

  const handleMarkAllRead = async () => {
    const res = await apiFetch('/api/notifications/mark-all-read', {
      method: 'POST',
      token: userToken,
    });
    if (res.ok) {
      const d = await res.json();
      setInbox(d.notifications || []);
      setUnreadCount(0);
      setUnreadNotifications(0);
    }
  };

  const handleSendTest = async () => {
    pushLocalNotification(
      'Goal Alert Test · 89\' Winner!',
      'Live Goal, VAR, Lineup & Transfer notifications are active across your device.',
      matchAlerts[0]?.matchId || '',
      'GOAL!'
    );
    if (account.signedIn && !account.isAdmin) {
      const res = await apiFetch('/api/notifications/test', { method: 'POST', token: userToken });
      if (res.ok) {
        const d = await res.json();
        if (d.inbox) {
          setInbox(d.inbox.notifications || []);
          setUnreadCount(d.inbox.unreadCount || 0);
          setUnreadNotifications(d.inbox.unreadCount || 0);
        }
      }
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-extrabold">Notification Center</h1>
            <p className="text-xs text-muted-foreground">
              {account.signedIn && !account.isAdmin
                ? `${unreadCount} unread · Synced across Web & Android APK`
                : 'Sign in to sync 13 granular match event alerts and inbox history across devices'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {account.signedIn && !account.isAdmin && unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold hover:border-primary/50"
            >
              <CheckCheck className="h-3.5 w-3.5 text-primary" />
              Mark All Read
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSendTest()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground"
          >
            <BellRing className="h-3.5 w-3.5" />
            Test Alert
          </button>
        </div>
      </div>

      {/* Android & Browser Push Permission Strip */}
      <div className="bento-tile flex flex-wrap items-center justify-between gap-4 p-4 sm:px-5">
        <div className="flex items-start gap-3">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="text-xs">
            <div className="font-heading font-bold">Android APK &amp; Browser Push Notifications</div>
            <p className="mt-0.5 text-muted-foreground">
              {browserNotifPermission === 'granted'
                ? 'Device push notifications are active for Goals, VAR, Penalties, Lineups, and Transfers.'
                : 'Enable device notifications to receive instant match alerts even when the tab is minimized.'}
            </p>
          </div>
        </div>
        {browserNotifPermission !== 'granted' && browserNotifPermission !== 'unsupported' && (
          <button
            type="button"
            onClick={() => void requestBrowserNotificationPermission()}
            className="h-9 shrink-0 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground"
          >
            Enable Device Push
          </button>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'inbox', label: `Inbox History (${unreadCount} unread)`, icon: Bell },
            { id: 'preferences', label: '13 Event Controls & Schedule', icon: SlidersHorizontal },
            { id: 'matches', label: `Subscribed Matches (${matchAlerts.length})`, icon: BellRing },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setViewTab(t.id)}
              className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 font-heading text-xs font-bold transition ${
                viewTab === t.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bento-tile text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: INBOX HISTORY */}
      {viewTab === 'inbox' && (
        <div className="bento-tile overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-5 py-3">
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'unread', 'goal', 'community', 'system'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold capitalize transition ${
                    filter === f ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {!account.signedIn || account.isAdmin ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-xs text-muted-foreground">
                Sign in to access your persistent cross-device notification history and granular 13-event alert controls.
              </p>
              <Link to="/login" className="inline-flex h-9 items-center rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground">
                Sign In to Sync Notifications
              </Link>
            </div>
          ) : loading ? (
            <div className="p-6 text-xs text-muted-foreground">Loading notifications...</div>
          ) : inbox.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No notifications in this filter yet. Tap &ldquo;Test Alert&rdquo; or subscribe to a live match to see alerts arrive here.
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {inbox.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start justify-between gap-3 px-5 py-3.5 transition ${
                    !item.isRead ? 'bg-primary/5' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="font-semibold uppercase text-primary">{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{new Date(item.createdAt).toLocaleString()}</span>
                      {!item.isRead && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-foreground">Unread</span>
                        </>
                      )}
                    </div>
                    <div className="font-heading text-sm font-bold">{item.title}</div>
                    <p className="text-xs text-muted-foreground">{item.body}</p>
                    {item.linkUrl && (
                      <Link to={item.linkUrl} className="inline-block text-xs font-semibold text-primary hover:underline">
                        Open →
                      </Link>
                    )}
                  </div>
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(item.id)}
                      className="shrink-0 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-[11px] font-semibold hover:border-primary/50"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 13 EVENT CONTROLS, SOUND & QUIET HOURS */}
      {viewTab === 'preferences' && (
        <div className="space-y-5">
          <div className="bento-tile p-5 space-y-3">
            <h2 className="font-heading text-sm font-extrabold">Live Match Events (9 Controls)</h2>
            <div className="divide-y divide-border/50">
              {MATCH_EVENT_CONTROLS.map((c) => {
                const on = Boolean(prefs[c.key]);
                return (
                  <div key={c.key} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <div className="font-heading text-xs font-bold">{c.label}</div>
                      <div className="text-[11px] text-muted-foreground">{c.desc}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void savePrefUpdate({ [c.key]: !on })}
                      className={`h-8 min-w-[66px] rounded-lg px-3 text-xs font-bold transition ${
                        on ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                      }`}
                    >
                      {on ? 'Active' : 'Off'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bento-tile p-5 space-y-3">
            <h2 className="font-heading text-sm font-extrabold">Lineups, Teams, Players &amp; Transfer Alerts (4 Controls)</h2>
            <div className="divide-y divide-border/50">
              {NEWS_LINEUP_CONTROLS.map((c) => {
                const on = Boolean(prefs[c.key]);
                return (
                  <div key={c.key} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <div className="font-heading text-xs font-bold">{c.label}</div>
                      <div className="text-[11px] text-muted-foreground">{c.desc}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void savePrefUpdate({ [c.key]: !on })}
                      className={`h-8 min-w-[66px] rounded-lg px-3 text-xs font-bold transition ${
                        on ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                      }`}
                    >
                      {on ? 'Active' : 'Off'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sound & Notification Scheduling */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="bento-tile p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-primary" />
                <h3 className="font-heading text-sm font-bold">Sound &amp; Delivery</h3>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Sound Effects</span>
                <button
                  type="button"
                  onClick={() => void savePrefUpdate({ sound_enabled: !prefs.sound_enabled })}
                  className={`h-8 rounded-lg px-3 font-bold ${
                    prefs.sound_enabled ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                  }`}
                >
                  {prefs.sound_enabled ? 'On' : 'Muted'}
                </button>
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Alert Sound Profile</label>
                <select
                  value={String(prefs.sound_profile || 'stadium_whistle')}
                  onChange={(e) => void savePrefUpdate({ sound_profile: e.target.value })}
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs font-semibold"
                >
                  <option value="stadium_whistle">Stadium Whistle</option>
                  <option value="goal_horn">Matchday Goal Horn</option>
                  <option value="subtle_chime">Subtle Chime</option>
                  <option value="silent">Silent (Visual Only)</option>
                </select>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Followed Clubs &amp; Starred Matches Only</span>
                <button
                  type="button"
                  onClick={() => void savePrefUpdate({ favorite_only: !prefs.favorite_only })}
                  className={`h-8 rounded-lg px-3 font-bold ${
                    prefs.favorite_only ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                  }`}
                >
                  {prefs.favorite_only ? 'Favorites Only' : 'All Alerts'}
                </button>
              </div>
            </div>

            <div className="bento-tile p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                <h3 className="font-heading text-sm font-bold">Notification Schedule (Quiet Hours)</h3>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Enable Quiet Hours</span>
                <button
                  type="button"
                  onClick={() => void savePrefUpdate({ quiet_hours_enabled: !prefs.quiet_hours_enabled })}
                  className={`h-8 rounded-lg px-3 font-bold ${
                    prefs.quiet_hours_enabled ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                  }`}
                >
                  {prefs.quiet_hours_enabled ? 'Scheduled' : 'Off'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 block text-muted-foreground">Silence From</label>
                  <input
                    type="time"
                    value={String(prefs.quiet_hours_start || '23:00')}
                    onChange={(e) => void savePrefUpdate({ quiet_hours_start: e.target.value })}
                    className="h-9 w-full rounded-lg border border-border bg-background px-2.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-muted-foreground">Resume At</label>
                  <input
                    type="time"
                    value={String(prefs.quiet_hours_end || '07:00')}
                    onChange={(e) => void savePrefUpdate({ quiet_hours_end: e.target.value })}
                    className="h-9 w-full rounded-lg border border-border bg-background px-2.5 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SUBSCRIBED MATCHES */}
      {viewTab === 'matches' && (
        <div className="bento-tile overflow-hidden">
          {matchAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No individual matches subscribed yet. Tap the bell icon on any fixture to follow its live events.
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {matchAlerts.map((sub) => (
                <div key={sub.matchId} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <Link to={`/matches/${sub.matchId}`} className="min-w-0 flex-1">
                    <div className="text-xs text-muted-foreground">
                      {sub.league_name} · <span className="tabular-nums">{formatKickoffTime(sub.kickoff, timezone)}</span>
                    </div>
                    <div className="mt-0.5 truncate font-heading text-sm font-bold">
                      {sub.home_name} vs {sub.away_name}
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void toggleMatchAlert(sub.matchId)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-live hover:text-live"
                  >
                    <BellOff className="h-3.5 w-3.5" />
                    Mute
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
