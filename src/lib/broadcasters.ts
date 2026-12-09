import { useEffect, useState } from 'react';
import type { MatchItem, TvChannel } from '../types';

export type BroadcasterCountryCode = 'BD' | 'IN' | 'GB' | 'US' | 'MENA' | 'ES' | 'DE' | 'IT' | 'FR';

export interface BroadcasterCountryOption {
  code: BroadcasterCountryCode;
  label: string;
  shortLabel: string;
  channelCountryFilter: string;
}

export const BROADCASTER_COUNTRIES: BroadcasterCountryOption[] = [
  { code: 'BD', label: 'Bangladesh', shortLabel: 'BD', channelCountryFilter: 'BD' },
  { code: 'IN', label: 'India', shortLabel: 'IN', channelCountryFilter: 'IN' },
  { code: 'GB', label: 'United Kingdom', shortLabel: 'UK', channelCountryFilter: 'GB' },
  { code: 'US', label: 'United States', shortLabel: 'USA', channelCountryFilter: 'US' },
  { code: 'MENA', label: 'Middle East (MENA)', shortLabel: 'MENA', channelCountryFilter: 'MENA' },
  { code: 'ES', label: 'Spain', shortLabel: 'ES', channelCountryFilter: 'ES' },
  { code: 'DE', label: 'Germany', shortLabel: 'DE', channelCountryFilter: 'DE' },
  { code: 'IT', label: 'Italy', shortLabel: 'IT', channelCountryFilter: 'IT' },
  { code: 'FR', label: 'France', shortLabel: 'FR', channelCountryFilter: 'FR' },
];

const STORAGE_KEY = 'goallive_broadcaster_country';
const SYNC_EVENT = 'goallive:broadcaster-country-change';

const LEAGUE_COUNTRY_MAP: Record<BroadcasterCountryCode, Record<string, string[]>> = {
  BD: {
    'premier-league': ['myco', 'Toffee', 'T Sports', 'Star Sports'],
    'la-liga': ['T Sports', 'Toffee', 'tapmad'],
    'champions-league': ['Sony Sports', 'Toffee', 'tapmad'],
    'europa-league': ['Sony Sports', 'Toffee'],
    'serie-a': ['T Sports', 'Toffee', 'myco'],
    bundesliga: ['Sony Sports', 'Toffee', 'tapmad'],
    'ligue-1': ['T Sports', 'Toffee', 'myco'],
    default: ['myco', 'Toffee', 'T Sports', 'Sony Sports', 'tapmad'],
  },
  IN: {
    'premier-league': ['Star Sports', 'JioHotstar'],
    'la-liga': ['JioHotstar', 'Star Sports'],
    'champions-league': ['Sony Sports', 'SonyLIV'],
    'europa-league': ['Sony Sports', 'SonyLIV'],
    'serie-a': ['JioHotstar', 'SonyLIV'],
    bundesliga: ['Sony Sports', 'SonyLIV'],
    'ligue-1': ['JioHotstar', 'SonyLIV'],
    default: ['Star Sports', 'JioHotstar', 'SonyLIV'],
  },
  GB: {
    'premier-league': ['Sky Sports', 'TNT Sports'],
    'la-liga': ['Premier Sports', 'ITV'],
    'champions-league': ['TNT Sports', 'Amazon Prime'],
    'europa-league': ['TNT Sports'],
    'serie-a': ['TNT Sports', 'OneFootball'],
    bundesliga: ['Sky Sports'],
    'ligue-1': ['TNT Sports', 'Ligue 1 Pass'],
    default: ['Sky Sports', 'TNT Sports'],
  },
  US: {
    'premier-league': ['NBC', 'Peacock', 'USA Network'],
    'la-liga': ['ESPN+', 'ESPN Deportes'],
    'champions-league': ['Paramount+', 'CBS Sports'],
    'europa-league': ['Paramount+'],
    'serie-a': ['Paramount+'],
    bundesliga: ['ESPN+'],
    'ligue-1': ['beIN SPORTS', 'beIN SPORTS XTRA'],
    default: ['NBC', 'Peacock', 'Paramount+', 'ESPN+'],
  },
  MENA: {
    'premier-league': ['beIN SPORTS', 'TOD'],
    'la-liga': ['beIN SPORTS', 'TOD'],
    'champions-league': ['beIN SPORTS', 'TOD'],
    'europa-league': ['beIN SPORTS', 'TOD'],
    'serie-a': ['STARZPLAY', 'AD Sports'],
    bundesliga: ['beIN SPORTS', 'TOD'],
    'ligue-1': ['beIN SPORTS', 'TOD'],
    default: ['beIN SPORTS', 'TOD'],
  },
  ES: {
    'premier-league': ['DAZN ES', 'Movistar+'],
    'la-liga': ['Movistar LaLiga', 'DAZN ES'],
    'champions-league': ['Movistar Liga de Campeones'],
    'serie-a': ['DAZN ES'],
    bundesliga: ['DAZN ES'],
    'ligue-1': ['Eurosport ES'],
    default: ['Movistar+', 'DAZN ES'],
  },
  DE: {
    'premier-league': ['Sky Sport DE'],
    'la-liga': ['DAZN DE'],
    'champions-league': ['DAZN DE', 'Amazon Prime DE'],
    'serie-a': ['DAZN DE'],
    bundesliga: ['Sky Sport DE', 'DAZN DE'],
    'ligue-1': ['DAZN DE'],
    default: ['Sky Sport DE', 'DAZN DE'],
  },
  IT: {
    'premier-league': ['Sky Sport IT', 'NOW'],
    'la-liga': ['DAZN IT'],
    'champions-league': ['Sky Sport IT', 'Amazon Prime IT'],
    'serie-a': ['DAZN IT', 'Sky Sport IT'],
    bundesliga: ['Sky Sport IT'],
    'ligue-1': ['Sky Sport IT'],
    default: ['DAZN IT', 'Sky Sport IT'],
  },
  FR: {
    'premier-league': ['Canal+'],
    'la-liga': ['beIN SPORTS FR'],
    'champions-league': ['Canal+'],
    'serie-a': ['beIN SPORTS FR'],
    bundesliga: ['beIN SPORTS FR'],
    'ligue-1': ['DAZN FR', 'beIN SPORTS FR'],
    default: ['Canal+', 'beIN SPORTS FR', 'DAZN FR'],
  },
};

export function readStoredBroadcasterCountry(): BroadcasterCountryCode {
  if (typeof window === 'undefined') return 'BD';
  const raw = window.localStorage.getItem(STORAGE_KEY) as BroadcasterCountryCode | null;
  if (raw && BROADCASTER_COUNTRIES.some((c) => c.code === raw)) return raw;
  return 'BD';
}

export function setStoredBroadcasterCountry(code: BroadcasterCountryCode) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, code);
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: code }));
  } catch {
    // Ignore storage errors
  }
}

export function useBroadcasterCountry(): [BroadcasterCountryCode, (c: BroadcasterCountryCode) => void] {
  const [country, setCountry] = useState<BroadcasterCountryCode>(() => readStoredBroadcasterCountry());

  useEffect(() => {
    const onSync = (ev: Event) => {
      const next = (ev as CustomEvent<BroadcasterCountryCode>).detail;
      if (next) setCountry(next);
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, []);

  const update = (next: BroadcasterCountryCode) => {
    setCountry(next);
    setStoredBroadcasterCountry(next);
  };

  return [country, update];
}

export function getBroadcastersForMatch(
  leagueSlug: string,
  espnBroadcasts: string[] | undefined,
  countryCode: BroadcasterCountryCode
): string[] {
  const map = LEAGUE_COUNTRY_MAP[countryCode] || LEAGUE_COUNTRY_MAP.BD;
  const regional = map[leagueSlug] || map.default || [];
  const merged: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (name: string) => {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(trimmed);
  };

  if (countryCode === 'US' && Array.isArray(espnBroadcasts) && espnBroadcasts.length > 0) {
    for (const b of espnBroadcasts) pushUnique(b);
  }
  for (const r of regional) pushUnique(r);
  if (countryCode !== 'US' && Array.isArray(espnBroadcasts) && espnBroadcasts.length > 0) {
    for (const b of espnBroadcasts) {
      if (merged.length < 4) pushUnique(b);
    }
  }

  return merged.slice(0, 4);
}

export function getAllCountryBroadcasters(
  leagueSlug: string,
  espnBroadcasts: string[] | undefined
): Array<BroadcasterCountryOption & { broadcasters: string[] }> {
  return BROADCASTER_COUNTRIES.map((option) => ({
    ...option,
    broadcasters: getBroadcastersForMatch(leagueSlug, espnBroadcasts, option.code),
  }));
}

function normalizeSearchToken(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('t sports')) return 'T Sports';
  if (lower.includes('sony')) return 'Sony';
  if (lower.includes('star sports')) return 'Star Sports';
  if (lower.includes('bein')) return 'beIN';
  if (lower.includes('sky sport')) return 'Sky Sports';
  if (lower.includes('tnt')) return 'TNT';
  if (lower.includes('espn')) return 'ESPN';
  if (lower.includes('dazn')) return 'DAZN';
  if (lower.includes('canal')) return 'Canal';
  if (lower.includes('movistar')) return 'Movistar';
  if (lower.includes('cbs') || lower.includes('paramount')) return 'CBS';
  if (lower.includes('nbc') || lower.includes('usa')) return 'NBC';
  return name.split(/\s+/).slice(0, 2).join(' ');
}

export async function resolveWatchChannelForMatch(
  match: MatchItem,
  countryCode: BroadcasterCountryCode
): Promise<TvChannel | null> {
  // 1. Prefer Admin-assigned channel if playable
  const assigned = (match.recommended_channels || []).find((ch) => Boolean(ch.stream_url));
  if (assigned) return assigned;

  // 2. Search live IPTV channels matching country broadcasters
  const broadcasters = getBroadcastersForMatch(match.league_slug, match.broadcasts, countryCode);
  for (const b of broadcasters.slice(0, 3)) {
    const q = normalizeSearchToken(b);
    if (!q || q.length < 2) continue;
    try {
      const res = await fetch(`/api/tv/channels?q=${encodeURIComponent(q)}&limit=8`);
      if (res.ok) {
        const d = await res.json();
        const found = (d.channels || []).find((c: TvChannel) => Boolean(c.stream_url));
        if (found) return found;
      }
    } catch {
      // Try next broadcaster
    }
  }

  // 3. Fallback to top live Sports channel for the user's region or global sports
  const countryOpt = BROADCASTER_COUNTRIES.find((c) => c.code === countryCode);
  const attempts = [
    countryOpt ? `/api/tv/channels?category=Sports&country=${encodeURIComponent(countryOpt.channelCountryFilter)}&limit=8` : null,
    '/api/tv/channels?category=Sports&limit=8',
  ].filter(Boolean) as string[];

  for (const url of attempts) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const d = await res.json();
        const found = (d.channels || []).find((c: TvChannel) => Boolean(c.stream_url));
        if (found) return found;
      }
    } catch {
      // Continue
    }
  }

  return null;
}
