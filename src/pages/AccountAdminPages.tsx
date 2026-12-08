import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Check, Globe, Shield, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdminConsolePage } from './AdminConsolePage';

const TIMEZONES = [
  'UTC',
  'Europe/London',
  'Europe/Madrid',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'America/New_York',
  'America/Los_Angeles',
];

export const NotificationsPage: React.FC = () => {
  const { notifPrefs, setNotifPrefs } = useApp();

  const items: { key: keyof typeof notifPrefs; title: string; desc: string }[] = [
    { key: 'goalAlerts', title: 'Live Goal Alerts', desc: 'Instant score alerts when a goal or red card happens in live matches.' },
    { key: 'kickoffReminders', title: 'Kick-off Reminders', desc: '15-minute pre-match alerts for followed fixtures and derbies.' },
    { key: 'channelHealthAlerts', title: 'Live TV Stream Alerts', desc: 'Notify when JioTV or priority 4K sports broadcasters finish syncing.' },
    { key: 'favoriteOnly', title: 'Followed Teams Only', desc: 'Limit matchday notifications strictly to starred matches and clubs.' },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center gap-2">
        <Bell className="h-5 w-5 text-primary" />
        <h1 className="font-heading text-2xl font-extrabold">Matchday Alerts</h1>
      </div>

      <div className="bento-tile divide-y divide-border/50">
        {items.map((item) => {
          const on = notifPrefs[item.key];
          return (
            <div key={item.key} className="flex items-center justify-between gap-4 p-4">
              <div>
                <h2 className="font-heading text-sm font-bold">{item.title}</h2>
                <p className="text-xs text-muted-foreground">{item.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => setNotifPrefs({ ...notifPrefs, [item.key]: !on })}
                className={`min-h-[38px] min-w-[74px] rounded-xl px-3 font-heading text-xs font-extrabold transition ${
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
  );
};

export const AccountPage: React.FC<{ mode?: 'account' | 'login' | 'register' }> = ({ mode = 'account' }) => {
  const { account, signInUser, signOutUser, theme, setTheme, timezone, setTimezone } = useApp();
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [saved, setSaved] = useState(false);
  const navigate = useNavigate();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    signInUser(name, email);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
    if (mode !== 'account') navigate('/account');
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <User className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-2xl font-extrabold">
            {mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Account & Preferences'}
          </h1>
        </div>
        {account.signedIn && (
          <button
            type="button"
            onClick={signOutUser}
            className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold hover:border-live"
          >
            Sign Out
          </button>
        )}
      </div>

      <form onSubmit={submit} className="bento-tile space-y-4 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Display Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@goallive.app"
              className="min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
            />
          </div>
        </div>
        <button
          type="submit"
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground"
        >
          {saved && <Check className="h-4 w-4" />}
          {account.signedIn ? 'Save Profile' : 'Continue as Supporter'}
        </button>
      </form>

      <div className="bento-tile space-y-4 p-5">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-primary" />
          <h2 className="font-heading text-base font-extrabold">Appearance &amp; Kick-off Timezone</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['dark', 'light'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setTheme(m)}
              className={`min-h-[40px] rounded-xl px-4 font-heading text-xs font-bold capitalize ${
                theme === m ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
              }`}
            >
              {m === 'dark' ? 'Pitch Night (Dark)' : 'Daylight (Light)'}
            </button>
          ))}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">Kick-off Timezone</label>
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:border-primary focus:outline-none"
          >
            {!TIMEZONES.includes(timezone) && <option value={timezone}>{timezone} (Detected)</option>}
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};

export const AdminPage: React.FC = () => <AdminConsolePage />;

export const PrivacyPage: React.FC = () => (
  <div className="bento-tile mx-auto max-w-3xl space-y-4 p-6 text-sm leading-relaxed text-muted-foreground">
    <div className="flex items-center gap-2 text-foreground">
      <Shield className="h-5 w-5 text-primary" />
      <h1 className="font-heading text-2xl font-extrabold">GoalLive Privacy Policy</h1>
    </div>
    <p>
      <strong>App Identifier:</strong> com.goallive.app · Effective Date: December 2026
    </p>
    <p>
      GoalLive stores your theme selection, preferred kick-off timezone, and favorite matches, clubs, leagues, and Live TV channels locally on your device. No personal browsing history or behavioral advertising profiles are sold or shared with third parties.
    </p>
    <p>
      When you play a Live TV or IPTV stream, your media player connects to public or user-imported broadcast servers (or via the built-in HTTPS media proxy when required for playback compatibility). You are responsible for ensuring stream usage complies with local broadcast rights in your region.
    </p>
  </div>
);

export const OfflinePage: React.FC = () => (
  <div className="bento-tile mx-auto max-w-md space-y-3 p-8 text-center">
    <h1 className="font-heading text-xl font-extrabold">You are Offline</h1>
    <p className="text-xs text-muted-foreground">
      Previously cached fixtures, league tables, and your saved favorite channels remain accessible once connectivity resumes.
    </p>
    <Link to="/" className="inline-block rounded-xl bg-primary px-4 py-2 text-xs font-extrabold text-primary-foreground">
      Retry Home
    </Link>
  </div>
);
