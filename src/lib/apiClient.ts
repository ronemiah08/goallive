/**
 * Cross-Platform API Client for GoalLive Website, PWA, and Capacitor Android APK.
 * Uses VITE_API_BASE_URL when bundled into native Android/iOS containers so Web and Android
 * synchronize against the exact same shared backend and SQLite database.
 */
const RAW_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export async function apiFetch(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<Response> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers || {});
  mergedHeaders.set('X-GoalLive-Client', 'web-android-sync');
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }
  return fetch(apiUrl(path), {
    ...rest,
    headers: mergedHeaders,
    credentials: 'include',
  });
}

export const ACCENT_PRESETS: Record<
  string,
  { label: string; darkHsl: string; lightHsl: string; swatch: string }
> = {
  emerald: { label: 'Pitch Green', darkHsl: '142 71% 45%', lightHsl: '142 72% 36%', swatch: '#22C55E' },
  blue: { label: 'Electric Blue', darkHsl: '217 91% 60%', lightHsl: '221 83% 50%', swatch: '#3B82F6' },
  amber: { label: 'Trophy Gold', darkHsl: '38 92% 50%', lightHsl: '35 92% 42%', swatch: '#F59E0B' },
  rose: { label: 'Derby Crimson', darkHsl: '350 89% 60%', lightHsl: '346 77% 49%', swatch: '#F43F5E' },
  violet: { label: 'Champions Violet', darkHsl: '263 70% 60%', lightHsl: '262 83% 52%', swatch: '#8B5CF6' },
};

export const LANGUAGE_OPTIONS = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'bn', label: 'Bangla', native: 'বাংলা' },
  { code: 'es', label: 'Spanish', native: 'Español' },
  { code: 'ar', label: 'Arabic', native: 'العربية' },
  { code: 'fr', label: 'French', native: 'Français' },
  { code: 'de', label: 'German', native: 'Deutsch' },
  { code: 'pt', label: 'Portuguese', native: 'Português' },
];
