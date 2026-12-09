/**
 * Native Mobile, PWA & Android APK Runtime Bridge for GoalLive.
 *
 * Guarantees seamless live operation across:
 *  - Desktop & Laptop browsers
 *  - Mobile Web (iOS Safari, Android Chrome, Samsung Internet)
 *  - Installed Standalone PWA (iOS & Android Home Screen)
 *  - Packaged Capacitor Android APK / iOS App WebViews
 *
 * Key responsibilities:
 *  1. Automatically routes relative `/api/*` `fetch()` and `EventSource` requests
 *     to `VITE_API_BASE_URL` (or saved runtime host) when inside a bundled APK WebView.
 *  2. Handles Android hardware Back button navigation so pressing Back navigates
 *     within React Router history instead of immediately closing the app.
 *  3. Tags `<html>` with `data-device-platform` (`apk` | `pwa` | `mobile-web` | `desktop`)
 *     and updates `<meta name="theme-color">` to keep status bars synced.
 */

const ENV_API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
      Plugins?: {
        App?: {
          addListener?: (event: string, cb: (data: { canGoBack?: boolean }) => void) => void;
          exitApp?: () => void;
        };
        StatusBar?: {
          setBackgroundColor?: (opts: { color: string }) => Promise<void>;
          setStyle?: (opts: { style: string }) => Promise<void>;
        };
      };
    };
    GoalLiveNative?: {
      isApk?: () => boolean;
      getVersion?: () => string;
      setStatusBarTheme?: (isDark: boolean) => void;
    };
  }
}

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.GoalLiveNative?.isApk?.()) return true;
    if (typeof navigator !== 'undefined' && /GoalLiveAPK/i.test(navigator.userAgent || '')) return true;
    if (window.Capacitor?.isNativePlatform?.()) return true;
    const proto = window.location.protocol;
    if (proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:') return true;
  } catch {
    // Ignore
  }
  return false;
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function getResolvedApiBase(): string {
  if (ENV_API_BASE) return ENV_API_BASE;
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('goallive:apiBaseUrl');
      if (saved && /^https?:\/\//i.test(saved)) {
        return saved.replace(/\/+$/, '');
      }
    } catch {
      // Ignore
    }
  }
  return '';
}

function shouldRewriteApiUrl(url: string): boolean {
  return url.startsWith('/api/') || url === '/api';
}

export function syncStatusBarTheme(theme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  const color = theme === 'dark' ? '#0B1220' : '#F8FAFC';
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = color;

  // Sync native GoalLive Android APK or Capacitor StatusBar plugin if present
  try {
    window.GoalLiveNative?.setStatusBarTheme?.(theme === 'dark');
    const sb = window.Capacitor?.Plugins?.StatusBar;
    if (sb?.setBackgroundColor) {
      void sb.setBackgroundColor({ color }).catch(() => {});
    }
    if (sb?.setStyle) {
      void sb.setStyle({ style: theme === 'dark' ? 'DARK' : 'LIGHT' }).catch(() => {});
    }
  } catch {
    // Non-fatal outside native APK
  }
}

export function initNativeRuntime(): void {
  if (typeof window === 'undefined') return;

  const native = isNativeApp();
  const standalone = isStandalonePwa();
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const platform = native
    ? 'apk'
    : standalone
    ? 'pwa'
    : isTouch && window.innerWidth < 1024
    ? 'mobile-web'
    : 'desktop';

  document.documentElement.dataset.devicePlatform = platform;
  if (native) {
    document.documentElement.classList.add('is-native-apk');
  }
  if (standalone) {
    document.documentElement.classList.add('is-standalone-pwa');
  }

  // 1. Intercept relative `/api/*` fetch & EventSource calls when an external API base is configured (Android APK / iOS)
  const apiBase = getResolvedApiBase();
  if (apiBase) {
    const origFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (typeof input === 'string' && shouldRewriteApiUrl(input)) {
        return origFetch(`${apiBase}${input}`, init);
      }
      if (input instanceof Request) {
        try {
          const parsed = new URL(input.url);
          if (parsed.origin === window.location.origin && shouldRewriteApiUrl(parsed.pathname)) {
            const rewritten = `${apiBase}${parsed.pathname}${parsed.search}`;
            return origFetch(new Request(rewritten, input), init);
          }
        } catch {
          // Fallback to original
        }
      }
      return origFetch(input, init);
    };

    if (typeof window.EventSource !== 'undefined') {
      const OrigEventSource = window.EventSource;
      const PatchedEventSource = function (url: string | URL, eventSourceInitDict?: EventSourceInit) {
        const raw = typeof url === 'string' ? url : url.toString();
        const finalUrl = shouldRewriteApiUrl(raw) ? `${apiBase}${raw}` : raw;
        return new OrigEventSource(finalUrl, eventSourceInitDict);
      } as unknown as typeof EventSource;
      PatchedEventSource.prototype = OrigEventSource.prototype;
      Object.defineProperties(PatchedEventSource, {
        CONNECTING: { value: OrigEventSource.CONNECTING },
        OPEN: { value: OrigEventSource.OPEN },
        CLOSED: { value: OrigEventSource.CLOSED },
      });
      window.EventSource = PatchedEventSource;
    }
  }

  // 2. Android APK hardware back button support (Capacitor + Cordova WebView fallback)
  const handleNativeBack = () => {
    if (window.location.pathname !== '/' && window.history.length > 1) {
      window.history.back();
    } else {
      window.Capacitor?.Plugins?.App?.exitApp?.();
    }
  };

  try {
    window.Capacitor?.Plugins?.App?.addListener?.('backButton', ({ canGoBack }) => {
      if (canGoBack && window.location.pathname !== '/') {
        window.history.back();
      } else {
        window.Capacitor?.Plugins?.App?.exitApp?.();
      }
    });
  } catch {
    // Ignore outside Capacitor
  }

  document.addEventListener('backbutton', (e) => {
    e.preventDefault();
    handleNativeBack();
  });

  // 3. Keep viewport height CSS var updated on mobile address-bar show/hide & Android soft keyboard
  const updateViewportMetrics = () => {
    const vh = (window.visualViewport?.height || window.innerHeight) * 0.01;
    document.documentElement.style.setProperty('--app-vh', `${vh}px`);
  };
  updateViewportMetrics();
  window.addEventListener('resize', updateViewportMetrics, { passive: true });
  window.visualViewport?.addEventListener('resize', updateViewportMetrics, { passive: true });
}
