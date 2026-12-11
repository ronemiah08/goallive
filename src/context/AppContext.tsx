import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  LiveAlertNotification,
  LiveMatchEventAlert,
  MatchAlertSubscription,
  MatchItem,
  NotificationPrefs,
  PreviewDevicePreset,
  PublicBrandState,
  PublicReleaseInfo,
  PublicSiteSettings,
  TvChannel,
} from '../types';
import { ACCENT_PRESETS, apiFetch } from '../lib/apiClient';
import type { OddsFormat } from '../utils';

export type ThemeMode = 'dark' | 'light';
export type ThemePreference = 'dark' | 'light' | 'system';

export interface FavoritesStore {
  matches: string[];
  teams: string[];
  leagues: string[];
  channels: string[];
}

export interface UserAccount {
  id?: string;
  name: string;
  username?: string;
  email: string;
  avatarUrl?: string;
  emailVerified?: boolean;
  accountStatus?: string;
  subscriptionTier?: string;
  signedIn: boolean;
  isAdmin: boolean;
}

export interface ProfileBundle {
  user: {
    id: string;
    email: string;
    username: string;
    authProvider: string;
    emailVerified: boolean;
    accountStatus: string;
    subscriptionTier: string;
    createdAt: string;
    lastLoginAt: string;
    loginCount: number;
  };
  profile: {
    displayName: string;
    avatarUrl: string;
    bio: string;
    country: string;
    preferredLanguage: string;
    favoriteClub: string;
    favoriteNationalTeam: string;
    isPublic: boolean;
    showActivity: boolean;
    xp: number;
    level: number;
    xpInLevel: number;
    xpToNextLevel: number;
    streakDays: number;
    lastCheckinDate: string | null;
  };
  preferences: {
    themeMode: ThemePreference;
    accentColor: string;
    timezone: string;
    oddsFormat: OddsFormat;
    spoilerFree: boolean;
    feedPrioritizeLive: boolean;
    feedShowNews: boolean;
    feedShowTransfers: boolean;
    feedShowHighlights: boolean;
    contentRegions: string;
  };
  notificationPreferences: Record<string, boolean | string>;
  follows: {
    teams: Array<{ team_id: string; team_name: string; team_type: string; country: string }>;
    players: Array<{ player_id: string; player_name: string; team_name: string; position: string; nationality: string }>;
    leagues: Array<{ league_slug: string; league_name: string; country: string }>;
    matches: Array<{ match_id: string; home_name: string; away_name: string; league_name: string; kickoff: string }>;
    competitions: Array<{ competition_slug: string; competition_name: string; region: string }>;
  };
  savedArticles: Array<{ article_id: string; title: string; category: string; league: string; created_at: string }>;
  badges: Array<{ badge_key: string; badge_name: string; badge_tier: string; description: string; awarded_at: string }>;
  blockedUsers: Array<{ blocked_user_id: string; username: string; display_name: string; avatar_url: string; reason: string; created_at: string }>;
  unreadNotifications: number;
}

interface AppContextValue {
  theme: ThemeMode;
  themePreference: ThemePreference;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
  setThemePreference: (pref: ThemePreference) => void;
  accentColor: string;
  setAccentColor: (accent: string) => void;
  language: string;
  setLanguage: (lang: string) => void;
  timezone: string;
  setTimezone: (tz: string) => void;
  resolvedCountry: string;
  timezoneMode: 'auto' | 'fixed';
  allowVisitorTimezoneOverride: boolean;
  timezonePresets: Array<{ countryCode: string; countryName: string; timeZone: string; utcOffsetLabel: string }>;
  refreshTimezoneResolution: () => Promise<void>;
  favorites: FavoritesStore;
  toggleFavorite: (kind: keyof FavoritesStore, id: string, label?: string) => void;
  isFavorite: (kind: keyof FavoritesStore, id: string) => boolean;
  matchAlerts: MatchAlertSubscription[];
  isMatchAlertActive: (matchId: string) => boolean;
  toggleMatchAlert: (matchId: string) => Promise<{ subscribed: boolean; error?: string }>;
  liveNotifications: LiveAlertNotification[];
  unreadNotifications: number;
  setUnreadNotifications: (count: number) => void;
  dismissLiveNotification: (id: string) => void;
  pushLocalNotification: (title: string, body: string, matchId?: string, statusLabel?: string) => void;
  liveMatchesById: Record<string, MatchItem>;
  recentLiveEvents: LiveMatchEventAlert[];
  liveStreamConnected: boolean;
  browserNotifPermission: NotificationPermission | 'unsupported';
  requestBrowserNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
  visitorIp: string | null;
  profileType: 'guest_ip' | 'account';
  notifPrefs: NotificationPrefs;
  setNotifPrefs: (next: NotificationPrefs) => void;
  account: UserAccount;
  userToken: string | null;
  profileBundle: ProfileBundle | null;
  refreshProfileBundle: (tokOverride?: string | null) => Promise<void>;
  signupAccount: (email: string, password: string, name?: string) => Promise<{ ok: boolean; error?: string; verificationCode?: string }>;
  loginAccount: (email: string, password: string) => Promise<{ ok: boolean; isAdmin?: boolean; error?: string }>;
  loginWithGoogleToken: (idToken: string) => Promise<{ ok: boolean; error?: string }>;
  resetPasswordAccount: (email: string, newPassword: string, resetToken?: string) => Promise<{ ok: boolean; error?: string }>;
  updateProfileName: (name: string) => Promise<{ ok: boolean; error?: string }>;
  signOutUser: () => Promise<void>;
  adminToken: string | null;
  setAdminToken: (token: string | null) => void;
  setAdminSession: (token: string, email: string) => void;
  appRelease: PublicReleaseInfo | null;
  refreshAppRelease: () => Promise<void>;
  siteSettings: PublicSiteSettings | null;
  refreshSiteSettings: () => Promise<void>;
  brandState: PublicBrandState | null;
  refreshBrandState: () => Promise<void>;
  splitMobilePreview: boolean;
  setSplitMobilePreview: (open: boolean) => void;
  toggleSplitMobilePreview: () => void;
  previewDevice: PreviewDevicePreset;
  setPreviewDevice: (device: PreviewDevicePreset) => void;
  tvMode: boolean;
  setTvMode: (enabled: boolean) => void;
  toggleTvMode: () => void;
  oddsFormat: OddsFormat;
  setOddsFormat: (fmt: OddsFormat) => void;
  cycleOddsFormat: () => void;
  spoilerFree: boolean;
  toggleSpoilerFree: () => void;
  pinnedMatchIds: string[];
  togglePinMatch: (matchId: string) => void;
  isMatchPinned: (matchId: string) => boolean;
  clearPinnedMatches: () => void;
  bookmarkedNewsIds: string[];
  toggleBookmarkNews: (id: string, title?: string) => void;
  parentalPin: string | null;
  setParentalPin: (pin: string | null) => void;
  watchHistory: TvChannel[];
  recordChannelWatch: (ch: TvChannel) => void;
}

const DEFAULT_FAVS: FavoritesStore = {
  matches: [],
  teams: [],
  leagues: ['premier-league', 'champions-league'],
  channels: [],
};

const DEFAULT_NOTIFS: NotificationPrefs = {
  goalAlerts: true,
  kickoffReminders: true,
  channelHealthAlerts: false,
  favoriteOnly: false,
};

const GUEST_ACCOUNT: UserAccount = {
  name: 'Guest Fan',
  email: '',
  signedIn: false,
  isAdmin: false,
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem('goallive:themePref') || localStorage.getItem('goallive:theme');
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // Ignore
    }
    return 'dark';
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  const theme: ThemeMode = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference;

  const [accentColor, setAccentColorState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('goallive:accent');
      if (saved && ACCENT_PRESETS[saved]) return saved;
    } catch {
      // Ignore
    }
    return 'emerald';
  });

  const [language, setLanguageState] = useState<string>(() => {
    try {
      return localStorage.getItem('goallive:lang') || 'en';
    } catch {
      return 'en';
    }
  });

  const [timezone, setTimezoneState] = useState<string>(() => {
    try {
      return localStorage.getItem('goallive:tz') || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dhaka';
    } catch {
      return 'Asia/Dhaka';
    }
  });
  const [resolvedCountry, setResolvedCountry] = useState<string>('Bangladesh');
  const [timezoneMode, setTimezoneMode] = useState<'auto' | 'fixed'>('auto');
  const [allowVisitorTimezoneOverride, setAllowVisitorTimezoneOverride] = useState<boolean>(true);
  const [timezonePresets, setTimezonePresets] = useState<
    Array<{ countryCode: string; countryName: string; timeZone: string; utcOffsetLabel: string }>
  >([]);

  const [favorites, setFavorites] = useState<FavoritesStore>(() => {
    try {
      const raw = localStorage.getItem('goallive:favorites');
      if (raw) return { ...DEFAULT_FAVS, ...JSON.parse(raw) };
    } catch {
      // Ignore storage error
    }
    return DEFAULT_FAVS;
  });

  const [notifPrefs, setNotifPrefsState] = useState<NotificationPrefs>(() => {
    try {
      const raw = localStorage.getItem('goallive:notifs');
      if (raw) return { ...DEFAULT_NOTIFS, ...JSON.parse(raw) };
    } catch {
      // Ignore storage error
    }
    return DEFAULT_NOTIFS;
  });

  const [matchAlerts, setMatchAlerts] = useState<MatchAlertSubscription[]>([]);
  const [liveNotifications, setLiveNotifications] = useState<LiveAlertNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);
  const [liveMatchesById, setLiveMatchesById] = useState<Record<string, MatchItem>>({});
  const [recentLiveEvents, setRecentLiveEvents] = useState<LiveMatchEventAlert[]>([]);
  const [liveStreamConnected, setLiveStreamConnected] = useState(false);
  const [visitorIp, setVisitorIp] = useState<string | null>(null);
  const [profileType, setProfileType] = useState<'guest_ip' | 'account'>('guest_ip');

  const [browserNotifPermission, setBrowserNotifPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  // Security rule: keep auth & admin bearer tokens strictly in React memory (never localStorage);
  // persistent login across refreshes is handled by the HttpOnly server cookie via /api/auth/me.
  const [userToken, setUserToken] = useState<string | null>(null);
  const [adminToken, setAdminTokenState] = useState<string | null>(null);
  const [account, setAccount] = useState<UserAccount>(GUEST_ACCOUNT);
  const [profileBundle, setProfileBundle] = useState<ProfileBundle | null>(null);

  const [appRelease, setAppRelease] = useState<PublicReleaseInfo | null>(null);
  const [siteSettings, setSiteSettings] = useState<PublicSiteSettings | null>(null);
  const [brandState, setBrandState] = useState<PublicBrandState | null>(null);

  const [splitMobilePreview, setSplitMobilePreviewState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('goallive:splitMobilePreview') === 'true';
    } catch {
      return false;
    }
  });

  const [previewDevice, setPreviewDeviceState] = useState<PreviewDevicePreset>(() => {
    try {
      const saved = localStorage.getItem('goallive:previewDevice') as PreviewDevicePreset | null;
      if (saved && ['iphone', 'android', 'tablet', 'laptop', 'tv'].includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage error
    }
    return 'iphone';
  });

  // Smart TV 10-Foot Mode & Spoiler-Free Mode permanently disabled per site configuration
  const [tvMode] = useState<boolean>(false);
  const [oddsFormat, setOddsFormatState] = useState<OddsFormat>('decimal');
  const [spoilerFree] = useState<boolean>(false);

  const [pinnedMatchIds, setPinnedMatchIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('goallive:pinnedMatches');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 4);
      }
    } catch {
      // Ignore
    }
    return [];
  });

  const [bookmarkedNewsIds, setBookmarkedNewsIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('goallive:bookmarkedNews');
      if (raw) return JSON.parse(raw);
    } catch {
      // Ignore
    }
    return [];
  });

  const [parentalPin, setParentalPinState] = useState<string | null>(() => {
    try {
      return localStorage.getItem('goallive:parentalPin');
    } catch {
      return null;
    }
  });

  const [watchHistory, setWatchHistory] = useState<TvChannel[]>(() => {
    try {
      const raw = localStorage.getItem('goallive:watchHistory');
      if (raw) return JSON.parse(raw);
    } catch {
      // Ignore
    }
    return [];
  });

  const activeAuthHeader = useCallback((): Record<string, string> => {
    const tok = userToken || adminToken;
    return tok ? { Authorization: `Bearer ${tok}` } : {};
  }, [userToken, adminToken]);

  const dismissLiveNotification = useCallback((id: string) => {
    setLiveNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const dispatchOsNotification = useCallback(async (title: string, body: string, matchId?: string) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    const options: NotificationOptions = {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: matchId ? `goallive-match-${matchId}` : 'goallive-alert',
      data: { url: matchId ? `/matches/${matchId}` : '/notifications' },
    };
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return;
        }
      }
      new Notification(title, options);
    } catch {
      try {
        new Notification(title, options);
      } catch {
        // Silent fallback to in-app top notification card
      }
    }
  }, []);

  const pushLocalNotification = useCallback(
    (title: string, body: string, matchId = '', statusLabel = 'Match Update') => {
      const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const item: LiveAlertNotification = {
        id,
        matchId,
        title,
        body,
        statusLabel,
        timestamp: new Date().toISOString(),
      };
      setLiveNotifications((prev) => [item, ...prev].slice(0, 4));
      void dispatchOsNotification(title, body, matchId || undefined);
      window.setTimeout(() => {
        setLiveNotifications((prev) => prev.filter((n) => n.id !== id));
      }, 8500);
    },
    [dispatchOsNotification]
  );

  const requestBrowserNotificationPermission = useCallback(async (): Promise<NotificationPermission | 'unsupported'> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserNotifPermission('unsupported');
      return 'unsupported';
    }
    try {
      const res = await Notification.requestPermission();
      setBrowserNotifPermission(res);
      return res;
    } catch {
      return Notification.permission;
    }
  }, []);

  const loadVisitorProfile = useCallback(
    async (tokOverride?: string | null) => {
      try {
        const tok = tokOverride !== undefined ? tokOverride : userToken || adminToken;
        const res = await fetch('/api/visitor/profile', {
          headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        });
        if (!res.ok) return;
        const data = await res.json();
        if (typeof data.ip === 'string') setVisitorIp(data.ip);
        if (data.profileType === 'account' || data.profileType === 'guest_ip') {
          setProfileType(data.profileType);
        }
        if (data.favorites) {
          setFavorites((prev) => {
            const merged: FavoritesStore = {
              matches: Array.from(new Set([...(data.favorites.matches || []), ...prev.matches])),
              teams: Array.from(new Set([...(data.favorites.teams || []), ...prev.teams])),
              leagues: Array.from(new Set([...(data.favorites.leagues || []), ...prev.leagues])),
              channels: Array.from(new Set([...(data.favorites.channels || []), ...prev.channels])),
            };
            try {
              localStorage.setItem('goallive:favorites', JSON.stringify(merged));
            } catch {
              // Ignore
            }
            return merged;
          });
        }
        if (Array.isArray(data.matchAlerts)) {
          setMatchAlerts(data.matchAlerts);
        }
        if (data.notifPrefs) {
          setNotifPrefsState(data.notifPrefs);
        }
      } catch {
        // Non-fatal
      }
    },
    [userToken, adminToken]
  );

  const refreshAppRelease = useCallback(async () => {
    try {
      const res = await fetch('/api/app/release');
      if (res.ok) setAppRelease(await res.json());
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshSiteSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/site/settings');
      if (res.ok) {
        const next: PublicSiteSettings = await res.json();
        setSiteSettings(next);

        if (next.siteName) {
          document.title = `${next.siteName} — ${next.tagline || 'Live football scores, fixtures & TV'}`;
        }

        try {
          if (!localStorage.getItem('goallive:themePref') && !localStorage.getItem('goallive:theme') && (next.defaultTheme === 'dark' || next.defaultTheme === 'light')) {
            setThemePreferenceState(next.defaultTheme);
          }
          if (!localStorage.getItem('goallive:previewDevice') && next.defaultPreviewDevice) {
            setPreviewDeviceState(next.defaultPreviewDevice);
          }
          if (!localStorage.getItem('goallive:splitMobilePreview')) {
            setSplitMobilePreviewState(Boolean(next.showSplitPreviewByDefault));
          }
        } catch {
          // Ignore storage error
        }
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshBrandState = useCallback(async () => {
    try {
      const res = await fetch('/api/brand/public');
      if (res.ok) {
        setBrandState(await res.json());
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshProfileBundle = useCallback(
    async (tokOverride?: string | null) => {
      try {
        const tok = tokOverride !== undefined ? tokOverride : userToken;
        const res = await apiFetch('/api/profile/bundle', { token: tok });
        if (!res.ok) return;
        const bundle: ProfileBundle = await res.json();
        setProfileBundle(bundle);
        setUnreadNotifications(bundle.unreadNotifications || 0);
        setAccount((prev) => ({
          ...prev,
          id: bundle.user.id,
          name: bundle.profile.displayName,
          username: bundle.user.username,
          email: bundle.user.email,
          avatarUrl: bundle.profile.avatarUrl,
          emailVerified: bundle.user.emailVerified,
          accountStatus: bundle.user.accountStatus,
          subscriptionTier: bundle.user.subscriptionTier,
          signedIn: true,
        }));
        if (bundle.preferences?.themeMode) {
          setThemePreferenceState(bundle.preferences.themeMode);
        }
        if (bundle.preferences?.accentColor && ACCENT_PRESETS[bundle.preferences.accentColor]) {
          setAccentColorState(bundle.preferences.accentColor);
        }
        if (bundle.profile?.preferredLanguage) {
          setLanguageState(bundle.profile.preferredLanguage);
        }
        if (bundle.preferences?.timezone) {
          setTimezoneState(bundle.preferences.timezone);
        }
        if (bundle.savedArticles?.length) {
          setBookmarkedNewsIds(bundle.savedArticles.map((a) => a.article_id));
        }
      } catch {
        // Non-fatal
      }
    },
    [userToken]
  );

  // Hydrate 30-day persistent HttpOnly session across page reloads & Web/Android APK launches
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    let mounted = true;
    void (async () => {
      try {
        const res = await apiFetch('/api/auth/me');
        if (!mounted || !res.ok) return;
        const data = await res.json();
        if (data?.user) {
          const isAdmin = Boolean(data.user.isAdmin);
          if (data.token) {
            setUserToken(data.token);
            if (isAdmin) setAdminTokenState(data.token);
          }
          setAccount({
            id: data.user.id,
            name: data.user.name,
            username: data.user.username,
            email: data.user.email,
            avatarUrl: data.user.avatarUrl,
            emailVerified: data.user.emailVerified,
            accountStatus: data.user.accountStatus,
            subscriptionTier: data.user.subscriptionTier,
            signedIn: true,
            isAdmin,
          });
          setProfileType(isAdmin ? 'guest_ip' : 'account');
          if (!isAdmin) {
            await refreshProfileBundle(data.token || null);
          }
        }
      } catch {
        // Guest session
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshProfileBundle]);

  const refreshTimezoneResolution = useCallback(async () => {
    try {
      let savedTz = '';
      try {
        savedTz = localStorage.getItem('goallive:tz') || '';
      } catch {
        savedTz = '';
      }
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      const clientTz = savedTz || browserTz;
      const res = await fetch(
        `/api/timezone/resolve${clientTz ? `?clientTz=${encodeURIComponent(clientTz)}` : ''}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.mode === 'auto' || data.mode === 'fixed') setTimezoneMode(data.mode);
      if (typeof data.allowVisitorOverride === 'boolean') setAllowVisitorTimezoneOverride(data.allowVisitorOverride);
      if (Array.isArray(data.presets)) setTimezonePresets(data.presets);
      if (typeof data.effectiveCountry === 'string' && data.effectiveCountry) {
        setResolvedCountry(data.effectiveCountry);
      }
      if (typeof data.effectiveTimezone === 'string' && data.effectiveTimezone) {
        if ((data.mode === 'fixed' && !data.allowVisitorOverride) || !savedTz) {
          setTimezoneState(data.effectiveTimezone);
        }
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshAppRelease();
    void refreshSiteSettings();
    void refreshBrandState();
    void loadVisitorProfile();
    void refreshTimezoneResolution();
  }, [refreshAppRelease, refreshSiteSettings, refreshBrandState, loadVisitorProfile, refreshTimezoneResolution]);

  // Background Live Match Alert Poller + Real-Time SSE Stream (zero-delay mobile/PC notifications)
  const matchAlertIdsRef = useRef<Set<string>>(new Set());
  const favoriteMatchIdsRef = useRef<Set<string>>(new Set());
  const notifPrefsRef = useRef<NotificationPrefs>(notifPrefs);
  const seenSseEventIdsRef = useRef<Set<string>>(new Set());

  matchAlertIdsRef.current = new Set(matchAlerts.map((a) => a.matchId));
  favoriteMatchIdsRef.current = new Set(favorites.matches);
  notifPrefsRef.current = notifPrefs;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
    let es: EventSource | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      es = new EventSource('/api/matches/stream');
      es.onopen = () => setLiveStreamConnected(true);
      es.onerror = () => setLiveStreamConnected(false);

      const ingestPayload = (raw: string, notifyEvents: boolean) => {
        try {
          const data = JSON.parse(raw);
          if (Array.isArray(data.liveMatches)) {
            setLiveMatchesById((prev) => {
              const next = { ...prev };
              for (const m of data.liveMatches as MatchItem[]) {
                next[m.id] = m;
              }
              return next;
            });
          }
          const incomingEvents: LiveMatchEventAlert[] = Array.isArray(data.events)
            ? data.events
            : Array.isArray(data.recentEvents)
            ? data.recentEvents
            : [];

          if (incomingEvents.length > 0) {
            setRecentLiveEvents((prev) => {
              const byId = new Map<string, LiveMatchEventAlert>();
              for (const ev of [...incomingEvents, ...prev]) {
                byId.set(ev.id, ev);
              }
              return Array.from(byId.values()).slice(0, 20);
            });

            if (notifyEvents) {
              for (const ev of incomingEvents) {
                if (seenSseEventIdsRef.current.has(ev.id)) continue;
                seenSseEventIdsRef.current.add(ev.id);
                const isSubscribed = matchAlertIdsRef.current.has(ev.matchId);
                const isFav = favoriteMatchIdsRef.current.has(ev.matchId);
                if (isSubscribed || isFav) {
                  const statusLabel =
                    ev.type === 'goal'
                      ? 'GOAL!'
                      : ev.type === 'half_time'
                      ? 'HALF TIME'
                      : ev.type === 'full_time'
                      ? 'FULL TIME'
                      : ev.type === 'extra_time'
                      ? 'ADDED / EXTRA TIME'
                      : ev.type === 'red_card'
                      ? 'RED CARD'
                      : ev.type === 'yellow_card'
                      ? 'YELLOW CARD'
                      : ev.type === 'foul'
                      ? 'FOUL'
                      : 'KICK-OFF';
                  pushLocalNotification(ev.title, ev.detail, ev.matchId, statusLabel);
                }
              }
            }
          }
        } catch {
          // Ignore malformed chunk
        }
      };

      es.addEventListener('snapshot', (e) => ingestPayload((e as MessageEvent).data, false));
      es.addEventListener('update', (e) => ingestPayload((e as MessageEvent).data, true));
    };

    connect();
    return () => {
      closed = true;
      setLiveStreamConnected(false);
      es?.close();
    };
  }, [pushLocalNotification]);

  useEffect(() => {
    const poll = async () => {
      if (matchAlertIdsRef.current.size === 0) return;
      try {
        const res = await fetch('/api/visitor/alerts-poll', {
          headers: activeAuthHeader(),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.subscriptions)) {
          setMatchAlerts(data.subscriptions);
        }
        if (Array.isArray(data.alerts) && data.alerts.length > 0) {
          for (const al of data.alerts) {
            pushLocalNotification(al.title, al.body, al.matchId, al.statusLabel);
          }
        }
      } catch {
        // Non-fatal
      }
    };

    const intervalId = window.setInterval(() => {
      void poll();
    }, 25_000);
    return () => window.clearInterval(intervalId);
  }, [activeAuthHeader, pushLocalNotification]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const darkColor = brandState?.activeConcept?.palette?.darkBg || '#0A0B10';
      const lightColor = brandState?.activeConcept?.palette?.lightBg || '#F8FAFC';
      metaTheme.setAttribute('content', theme === 'dark' ? darkColor : lightColor);
    }
    try {
      localStorage.setItem('goallive:theme', theme);
    } catch {
      // Ignore
    }
  }, [theme, brandState]);

  useEffect(() => {
    const root = document.documentElement;
    const preset = ACCENT_PRESETS[accentColor];
    if (preset) {
      const val = theme === 'dark' ? preset.darkHsl : preset.lightHsl;
      root.style.setProperty('--primary', val);
      root.style.setProperty('--ring', val);
      return;
    }
    if (!brandState?.activeConcept) return;
    const hsl = brandState.activeConcept.paletteHsl;
    if (hsl) {
      const primary = theme === 'dark' ? hsl.primaryDark : hsl.primaryLight;
      const primaryFg = theme === 'dark' ? hsl.primaryDarkFg : hsl.primaryLightFg;
      root.style.setProperty('--primary', primary);
      root.style.setProperty('--primary-foreground', primaryFg);
      root.style.setProperty('--ring', primary);
    }
  }, [accentColor, brandState, theme]);

  useEffect(() => {
    if (!brandState?.activeAssets) return;
    const faviconHref = brandState.activeAssets?.favicon || '/icon.svg';
    const appIconHref = brandState.activeAssets?.['app-icon'] || '/apple-touch-icon.png';
    const socialHref = brandState.activeAssets?.social || '';

    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (iconLink) {
      iconLink.href = faviconHref;
      iconLink.removeAttribute('type');
    }
    const touchLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (touchLink) {
      touchLink.href = appIconHref;
    }
    if (socialHref) {
      const ogImg = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
      if (ogImg) ogImg.content = socialHref;
      const twImg = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
      if (twImg) twImg.content = socialHref;
    }
  }, [brandState]);

  useEffect(() => {
    document.documentElement.classList.toggle('tv-mode', tvMode);
  }, [tvMode]);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setThemePreferenceState(pref);
    try {
      localStorage.setItem('goallive:themePref', pref);
    } catch {
      // Ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemePreference(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setThemePreference]);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      setThemePreference(mode);
    },
    [setThemePreference]
  );

  const setAccentColor = useCallback((accent: string) => {
    if (!ACCENT_PRESETS[accent]) return;
    setAccentColorState(accent);
    try {
      localStorage.setItem('goallive:accent', accent);
    } catch {
      // Ignore
    }
  }, []);

  const setLanguage = useCallback((lang: string) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('goallive:lang', lang);
    } catch {
      // Ignore
    }
  }, []);

  const setTimezone = useCallback((tz: string) => {
    setTimezoneState(tz);
    try {
      localStorage.setItem('goallive:tz', tz);
    } catch {
      // Ignore
    }
    const matched = timezonePresets.find((p) => p.timeZone === tz);
    if (matched) setResolvedCountry(matched.countryName);
  }, [timezonePresets]);

  const toggleFavorite = useCallback(
    (kind: keyof FavoritesStore, id: string, label?: string) => {
      setFavorites((prev) => {
        const list = prev[kind];
        const added = !list.includes(id);
        const nextList = added ? [...list, id] : list.filter((x) => x !== id);
        const next = { ...prev, [kind]: nextList };
        try {
          localStorage.setItem('goallive:favorites', JSON.stringify(next));
        } catch {
          // Ignore
        }
        // Persist to server under Guest IP profile or User Account
        void apiFetch('/api/visitor/favorites', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...activeAuthHeader(),
          },
          body: JSON.stringify({
            favorites: next,
            toggledKind: kind,
            toggledId: id,
            toggledLabel: label,
            added,
          }),
        }).catch(() => {});

        // Also mirror to normalized SQLite football follows for cross-platform Web + Android sync
        if (account.signedIn && !account.isAdmin && (kind === 'teams' || kind === 'leagues' || kind === 'matches')) {
          const entityType = kind === 'teams' ? 'team' : kind === 'leagues' ? 'league' : 'match';
          void apiFetch('/api/preferences/follows', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...activeAuthHeader(),
            },
            body: JSON.stringify({
              entityType,
              entityId: id,
              name: label || id,
              action: added ? 'follow' : 'unfollow',
            }),
          })
            .then(() => refreshProfileBundle())
            .catch(() => {});
        }
        return next;
      });
    },
    [account.isAdmin, account.signedIn, activeAuthHeader, refreshProfileBundle]
  );

  const isFavorite = useCallback(
    (kind: keyof FavoritesStore, id: string) => favorites[kind].includes(id),
    [favorites]
  );

  const isMatchAlertActive = useCallback(
    (matchId: string) => matchAlerts.some((a) => a.matchId === matchId),
    [matchAlerts]
  );

  const toggleMatchAlert = useCallback(
    async (matchId: string): Promise<{ subscribed: boolean; error?: string }> => {
      try {
        const currentlyActive = matchAlerts.some((a) => a.matchId === matchId);
        // Only ask for OS notification permission on explicit user click when enabling an alert
        if (!currentlyActive && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
          void requestBrowserNotificationPermission();
        }
        const res = await fetch(`/api/visitor/match-alerts/${encodeURIComponent(matchId)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...activeAuthHeader(),
          },
          body: JSON.stringify({}),
        });
        const data = await res.json();
        if (!res.ok) {
          return { subscribed: currentlyActive, error: data.error || 'Could not update alert' };
        }
        if (Array.isArray(data.matchAlerts)) {
          setMatchAlerts(data.matchAlerts);
        }
        if (data.favorites) {
          setFavorites(data.favorites);
          try {
            localStorage.setItem('goallive:favorites', JSON.stringify(data.favorites));
          } catch {
            // Ignore
          }
        }
        if (typeof data.ip === 'string') setVisitorIp(data.ip);
        if (data.subscribed && data.instantNotification) {
          pushLocalNotification(
            data.instantNotification.title,
            data.instantNotification.body,
            matchId,
            data.instantNotification.statusLabel
          );
        }
        return { subscribed: Boolean(data.subscribed) };
      } catch (err) {
        return { subscribed: false, error: err instanceof Error ? err.message : 'Network error' };
      }
    },
    [activeAuthHeader, matchAlerts, pushLocalNotification, requestBrowserNotificationPermission]
  );

  const setNotifPrefs = useCallback(
    (next: NotificationPrefs) => {
      setNotifPrefsState(next);
      try {
        localStorage.setItem('goallive:notifs', JSON.stringify(next));
      } catch {
        // Ignore
      }
      void fetch('/api/visitor/notif-prefs', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...activeAuthHeader(),
        },
        body: JSON.stringify(next),
      }).catch(() => {});
    },
    [activeAuthHeader]
  );

  const signupAccount = useCallback(
    async (
      email: string,
      password: string,
      name?: string
    ): Promise<{ ok: boolean; error?: string; verificationCode?: string }> => {
      try {
        const res = await apiFetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, name }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Sign up failed' };
        }
        setUserToken(data.token);
        setAccount({
          id: data.user.id,
          name: data.user.name,
          username: data.user.username,
          email: data.user.email,
          avatarUrl: data.user.avatarUrl,
          emailVerified: data.user.emailVerified,
          accountStatus: data.user.accountStatus,
          subscriptionTier: data.user.subscriptionTier,
          signedIn: true,
          isAdmin: Boolean(data.user.isAdmin),
        });
        setProfileType('account');
        if (data.profile?.favorites) setFavorites(data.profile.favorites);
        if (Array.isArray(data.profile?.matchAlerts)) setMatchAlerts(data.profile.matchAlerts);
        await refreshProfileBundle(data.token);
        return { ok: true, verificationCode: data.verificationCode };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
      }
    },
    [refreshProfileBundle]
  );

  const loginAccount = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; isAdmin?: boolean; error?: string }> => {
      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Invalid email or password' };
        }
        const isAdmin = Boolean(data.user?.isAdmin);
        setUserToken(data.token);
        if (data.adminToken) {
          setAdminTokenState(data.adminToken);
        }
        setAccount({
          id: data.user.id,
          name: data.user.name,
          username: data.user.username,
          email: data.user.email,
          avatarUrl: data.user.avatarUrl,
          emailVerified: data.user.emailVerified,
          accountStatus: data.user.accountStatus,
          subscriptionTier: data.user.subscriptionTier,
          signedIn: true,
          isAdmin,
        });
        setProfileType(isAdmin ? 'guest_ip' : 'account');
        if (data.profile?.favorites) setFavorites(data.profile.favorites);
        if (Array.isArray(data.profile?.matchAlerts)) setMatchAlerts(data.profile.matchAlerts);
        if (!isAdmin) {
          await refreshProfileBundle(data.token);
        }
        return { ok: true, isAdmin };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
      }
    },
    [refreshProfileBundle]
  );

  const loginWithGoogleToken = useCallback(
    async (idToken: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await apiFetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'Google sign-in failed' };
        setUserToken(data.token);
        setAccount({
          id: data.user.id,
          name: data.user.name,
          username: data.user.username,
          email: data.user.email,
          avatarUrl: data.user.avatarUrl,
          emailVerified: true,
          accountStatus: data.user.accountStatus,
          subscriptionTier: data.user.subscriptionTier,
          signedIn: true,
          isAdmin: false,
        });
        setProfileType('account');
        if (data.bundle) setProfileBundle(data.bundle);
        else await refreshProfileBundle(data.token);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
      }
    },
    [refreshProfileBundle]
  );

  const resetPasswordAccount = useCallback(
    async (email: string, newPassword: string, resetToken?: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await apiFetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, newPassword, resetToken }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Password reset failed' };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
      }
    },
    []
  );

  const updateProfileName = useCallback(
    async (name: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await apiFetch('/api/auth/profile', {
          method: 'PUT',
          token: userToken,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'Update failed' };
        setAccount((prev) => ({ ...prev, name: data.user.name }));
        await refreshProfileBundle();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
      }
    },
    [userToken, refreshProfileBundle]
  );

  const setAdminToken = useCallback((token: string | null) => {
    setAdminTokenState(token);
    if (!token) {
      setAccount((prev) => (prev.isAdmin ? GUEST_ACCOUNT : prev));
    }
  }, []);

  const setAdminSession = useCallback((token: string, email: string) => {
    setAdminTokenState(token);
    setUserToken(token);
    setAccount({
      id: 'admin',
      name: 'Administrator',
      username: 'admin',
      email,
      signedIn: true,
      isAdmin: true,
    });
  }, []);

  const signOutUser = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', {
        method: 'POST',
        token: userToken || adminToken,
      });
    } catch {
      // Ignore
    }
    setUserToken(null);
    setAdminTokenState(null);
    setAccount(GUEST_ACCOUNT);
    setProfileBundle(null);
    setUnreadNotifications(0);
    setProfileType('guest_ip');
    await loadVisitorProfile(null);
  }, [userToken, adminToken, loadVisitorProfile]);

  const setSplitMobilePreview = useCallback((open: boolean) => {
    setSplitMobilePreviewState(open);
    try {
      localStorage.setItem('goallive:splitMobilePreview', String(open));
    } catch {
      // Ignore
    }
  }, []);

  const toggleSplitMobilePreview = useCallback(() => {
    setSplitMobilePreviewState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('goallive:splitMobilePreview', String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const setPreviewDevice = useCallback((device: PreviewDevicePreset) => {
    setPreviewDeviceState(device);
    try {
      localStorage.setItem('goallive:previewDevice', device);
    } catch {
      // Ignore
    }
  }, []);

  const setTvMode = useCallback((_enabled: boolean) => {
    try {
      localStorage.removeItem('goallive:tvMode');
    } catch {
      // Ignore
    }
  }, []);

  const toggleTvMode = useCallback(() => {
    try {
      localStorage.removeItem('goallive:tvMode');
    } catch {
      // Ignore
    }
  }, []);

  const setOddsFormat = useCallback((fmt: OddsFormat) => {
    setOddsFormatState(fmt);
  }, []);

  const cycleOddsFormat = useCallback(() => {
    setOddsFormatState('decimal');
  }, []);

  const toggleSpoilerFree = useCallback(() => {
    try {
      localStorage.removeItem('goallive:spoilerFree');
    } catch {
      // Ignore
    }
  }, []);

  const togglePinMatch = useCallback((matchId: string) => {
    setPinnedMatchIds((prev) => {
      const exists = prev.includes(matchId);
      const next = exists ? prev.filter((id) => id !== matchId) : [matchId, ...prev].slice(0, 4);
      try {
        localStorage.setItem('goallive:pinnedMatches', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const isMatchPinned = useCallback((matchId: string) => pinnedMatchIds.includes(matchId), [pinnedMatchIds]);

  const clearPinnedMatches = useCallback(() => {
    setPinnedMatchIds([]);
    try {
      localStorage.setItem('goallive:pinnedMatches', '[]');
    } catch {
      // Ignore
    }
  }, []);

  const toggleBookmarkNews = useCallback(
    (id: string, title?: string) => {
      setBookmarkedNewsIds((prev) => {
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
        try {
          localStorage.setItem('goallive:bookmarkedNews', JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      if (account.signedIn && !account.isAdmin) {
        void apiFetch('/api/saved-articles', {
          method: 'POST',
          token: userToken,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ articleId: id, title: title || id }),
        })
          .then(() => refreshProfileBundle())
          .catch(() => {});
      }
    },
    [account.signedIn, account.isAdmin, userToken, refreshProfileBundle]
  );

  const setParentalPin = useCallback((pin: string | null) => {
    setParentalPinState(pin);
    try {
      if (pin) localStorage.setItem('goallive:parentalPin', pin);
      else localStorage.removeItem('goallive:parentalPin');
    } catch {
      // Ignore
    }
  }, []);

  const recordChannelWatch = useCallback((ch: TvChannel) => {
    setWatchHistory((prev) => {
      const next = [ch, ...prev.filter((x) => x.id !== ch.id)].slice(0, 12);
      try {
        localStorage.setItem('goallive:watchHistory', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  return (
    <AppContext.Provider
      value={{
        theme,
        themePreference,
        toggleTheme,
        setTheme,
        setThemePreference,
        accentColor,
        setAccentColor,
        language,
        setLanguage,
        timezone,
        setTimezone,
        resolvedCountry,
        timezoneMode,
        allowVisitorTimezoneOverride,
        timezonePresets,
        refreshTimezoneResolution,
        favorites,
        toggleFavorite,
        isFavorite,
        matchAlerts,
        isMatchAlertActive,
        toggleMatchAlert,
        liveNotifications,
        unreadNotifications,
        setUnreadNotifications,
        dismissLiveNotification,
        pushLocalNotification,
        liveMatchesById,
        recentLiveEvents,
        liveStreamConnected,
        browserNotifPermission,
        requestBrowserNotificationPermission,
        visitorIp,
        profileType,
        notifPrefs,
        setNotifPrefs,
        account,
        userToken,
        profileBundle,
        refreshProfileBundle,
        signupAccount,
        loginAccount,
        loginWithGoogleToken,
        resetPasswordAccount,
        updateProfileName,
        signOutUser,
        adminToken,
        setAdminToken,
        setAdminSession,
        appRelease,
        refreshAppRelease,
        siteSettings,
        refreshSiteSettings,
        brandState,
        refreshBrandState,
        splitMobilePreview,
        setSplitMobilePreview,
        toggleSplitMobilePreview,
        previewDevice,
        setPreviewDevice,
        tvMode,
        setTvMode,
        toggleTvMode,
        oddsFormat,
        setOddsFormat,
        cycleOddsFormat,
        spoilerFree,
        toggleSpoilerFree,
        pinnedMatchIds,
        togglePinMatch,
        isMatchPinned,
        clearPinnedMatches,
        bookmarkedNewsIds,
        toggleBookmarkNews,
        parentalPin,
        setParentalPin,
        watchHistory,
        recordChannelWatch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
