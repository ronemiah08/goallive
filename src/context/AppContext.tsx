import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  NotificationPrefs,
  PreviewDevicePreset,
  PublicBrandState,
  PublicReleaseInfo,
  PublicSiteSettings,
} from '../types';

export type ThemeMode = 'dark' | 'light';

interface FavoritesStore {
  matches: string[];
  teams: string[];
  leagues: string[];
  channels: string[];
}

interface UserAccount {
  name: string;
  email: string;
  signedIn: boolean;
}

interface AppContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
  timezone: string;
  setTimezone: (tz: string) => void;
  favorites: FavoritesStore;
  toggleFavorite: (kind: keyof FavoritesStore, id: string) => void;
  isFavorite: (kind: keyof FavoritesStore, id: string) => boolean;
  notifPrefs: NotificationPrefs;
  setNotifPrefs: (next: NotificationPrefs) => void;
  account: UserAccount;
  signInUser: (name: string, email: string) => void;
  signOutUser: () => void;
  adminToken: string | null;
  setAdminToken: (token: string | null) => void;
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
}

const DEFAULT_FAVS: FavoritesStore = { matches: [], teams: [], leagues: ['premier-league', 'champions-league'], channels: [] };
const DEFAULT_NOTIFS: NotificationPrefs = {
  goalAlerts: true,
  kickoffReminders: true,
  channelHealthAlerts: false,
  favoriteOnly: false,
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('goallive:theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [timezone, setTimezoneState] = useState<string>(() => {
    try {
      return localStorage.getItem('goallive:tz') || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  });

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

  const [account, setAccount] = useState<UserAccount>(() => {
    try {
      const raw = localStorage.getItem('goallive:account');
      if (raw) return JSON.parse(raw);
    } catch {
      // Ignore storage error
    }
    return { name: 'Matchday Fan', email: '', signedIn: false };
  });

  // Security rule: keep privileged bearer tokens strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [appRelease, setAppRelease] = useState<PublicReleaseInfo | null>(null);
  const [siteSettings, setSiteSettings] = useState<PublicSiteSettings | null>(null);
  const [brandState, setBrandState] = useState<PublicBrandState | null>(null);

  const [splitMobilePreview, setSplitMobilePreviewState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('goallive:splitMobilePreview');
      if (saved === 'true') return true;
      return false;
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

  const [tvMode, setTvModeState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('goallive:tvMode') === 'true';
    } catch {
      return false;
    }
  });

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

        // Apply admin defaults only when the user hasn't set an explicit local override
        try {
          if (!localStorage.getItem('goallive:theme') && (next.defaultTheme === 'dark' || next.defaultTheme === 'light')) {
            setThemeState(next.defaultTheme);
          }
          if (!localStorage.getItem('goallive:previewDevice') && next.defaultPreviewDevice) {
            setPreviewDeviceState(next.defaultPreviewDevice);
          }
          if (!localStorage.getItem('goallive:splitMobilePreview')) {
            setSplitMobilePreviewState(Boolean(next.showSplitPreviewByDefault));
          }
          if (!localStorage.getItem('goallive:tvMode')) {
            setTvModeState(Boolean(next.tvFocusModeDefault));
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

  useEffect(() => {
    void refreshAppRelease();
    void refreshSiteSettings();
    void refreshBrandState();
  }, [refreshAppRelease, refreshSiteSettings, refreshBrandState]);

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

  // Apply active brand identity CSS variables + dynamic favicon, Apple touch icon & social tags
  useEffect(() => {
    if (!brandState?.activeConcept) return;
    const root = document.documentElement;
    const hsl = brandState.activeConcept.paletteHsl;
    if (hsl) {
      const primary = theme === 'dark' ? hsl.primaryDark : hsl.primaryLight;
      const primaryFg = theme === 'dark' ? hsl.primaryDarkFg : hsl.primaryLightFg;
      root.style.setProperty('--primary', primary);
      root.style.setProperty('--primary-foreground', primaryFg);
      root.style.setProperty('--ring', primary);
    }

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
  }, [brandState, theme]);

  useEffect(() => {
    document.documentElement.classList.toggle('tv-mode', tvMode);
  }, [tvMode]);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
  }, []);

  const setTimezone = useCallback((tz: string) => {
    setTimezoneState(tz);
    try {
      localStorage.setItem('goallive:tz', tz);
    } catch {
      // Ignore
    }
  }, []);

  const toggleFavorite = useCallback((kind: keyof FavoritesStore, id: string) => {
    setFavorites((prev) => {
      const list = prev[kind];
      const nextList = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      const next = { ...prev, [kind]: nextList };
      try {
        localStorage.setItem('goallive:favorites', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const isFavorite = useCallback(
    (kind: keyof FavoritesStore, id: string) => favorites[kind].includes(id),
    [favorites]
  );

  const setNotifPrefs = useCallback((next: NotificationPrefs) => {
    setNotifPrefsState(next);
    try {
      localStorage.setItem('goallive:notifs', JSON.stringify(next));
    } catch {
      // Ignore
    }
  }, []);

  const signInUser = useCallback((name: string, email: string) => {
    const next = { name: name.trim() || 'Matchday Fan', email: email.trim(), signedIn: true };
    setAccount(next);
    try {
      localStorage.setItem('goallive:account', JSON.stringify(next));
    } catch {
      // Ignore
    }
  }, []);

  const signOutUser = useCallback(() => {
    const next = { name: 'Matchday Fan', email: '', signedIn: false };
    setAccount(next);
    try {
      localStorage.setItem('goallive:account', JSON.stringify(next));
    } catch {
      // Ignore
    }
  }, []);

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

  const setTvMode = useCallback((enabled: boolean) => {
    setTvModeState(enabled);
    try {
      localStorage.setItem('goallive:tvMode', String(enabled));
    } catch {
      // Ignore
    }
  }, []);

  const toggleTvMode = useCallback(() => {
    setTvModeState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('goallive:tvMode', String(next));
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
        toggleTheme,
        setTheme,
        timezone,
        setTimezone,
        favorites,
        toggleFavorite,
        isFavorite,
        notifPrefs,
        setNotifPrefs,
        account,
        signInUser,
        signOutUser,
        adminToken,
        setAdminToken,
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
