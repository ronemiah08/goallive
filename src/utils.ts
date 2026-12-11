export type OddsFormat = 'decimal' | 'fractional' | 'american';

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function isLiveMatch(statusShort?: string, status?: string): boolean {
  if (status === 'live') return true;
  return Boolean(statusShort && ['1H', '2H', 'HT', 'ET', 'P', 'LIVE'].includes(statusShort.toUpperCase()));
}

export function formatKickoffTime(iso: string, timeZone: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '--:--';
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timeZone || 'UTC',
    }).format(d);
  } catch {
    return iso.slice(11, 16) || '--:--';
  }
}

export function formatMatchDate(iso: string, timeZone: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: timeZone || 'UTC',
    }).format(d);
  } catch {
    return '';
  }
}

export function getDateKeyInTimezone(dateOrIso: Date | string, timeZone: string): string {
  try {
    const d = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso;
    if (Number.isNaN(d.getTime())) return '';
    const safeTz = timeZone || 'UTC';
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
    return d.toISOString().slice(0, 10);
  } catch {
    return typeof dateOrIso === 'string' ? dateOrIso.slice(0, 10) : dateOrIso.toISOString().slice(0, 10);
  }
}

export function getTodayDateKeyInTimezone(timeZone: string): string {
  return getDateKeyInTimezone(new Date(), timeZone);
}

export function getOffsetDateKeyInTimezone(timeZone: string, dayOffset: number): string {
  const todayKey = getTodayDateKeyInTimezone(timeZone);
  const anchorMs = Date.parse(`${todayKey}T12:00:00Z`);
  if (!Number.isFinite(anchorMs)) {
    return new Date(Date.now() + dayOffset * 86_400_000).toISOString().slice(0, 10);
  }
  return new Date(anchorMs + dayOffset * 86_400_000).toISOString().slice(0, 10);
}

export function getChannelMonogram(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (words[0] || 'TV').slice(0, 3).toUpperCase();
}

export function formatOdds(decimalOdds: number, format: OddsFormat): string {
  if (!Number.isFinite(decimalOdds) || decimalOdds <= 1.01) return format === 'american' ? '-1000' : '1.01';
  if (format === 'decimal') return decimalOdds.toFixed(2);
  if (format === 'american') {
    if (decimalOdds >= 2) {
      return `+${Math.round((decimalOdds - 1) * 100)}`;
    }
    return `${Math.round(-100 / (decimalOdds - 1))}`;
  }
  // Fractional approximation
  const frac = decimalOdds - 1;
  const denominators = [1, 2, 4, 5, 8, 10];
  let bestNum = Math.round(frac * 10);
  let bestDen = 10;
  let bestErr = Infinity;
  for (const den of denominators) {
    const num = Math.max(1, Math.round(frac * den));
    const err = Math.abs(num / den - frac);
    if (err < bestErr) {
      bestErr = err;
      bestNum = num;
      bestDen = den;
    }
  }
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const g = gcd(bestNum, bestDen);
  return `${bestNum / g}/${bestDen / g}`;
}

export function computeQuickMatchOdds(matchId: string, homeScore: number | null, awayScore: number | null) {
  let h = 2166136261;
  for (let i = 0; i < matchId.length; i++) {
    h ^= matchId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const seed = Math.abs(h >>> 0);
  const diff = (homeScore ?? 0) - (awayScore ?? 0);
  const baseHome = Math.max(1.22, Number((1.65 + (seed % 140) / 100 - diff * 0.22).toFixed(2)));
  const baseDraw = Math.max(2.75, Number((3.15 + ((seed >> 3) % 90) / 100 + Math.abs(diff) * 0.35).toFixed(2)));
  const baseAway = Math.max(1.25, Number((2.2 + ((seed >> 5) % 190) / 100 + diff * 0.26).toFixed(2)));
  return {
    home: { val: baseHome, dir: diff >= 0 ? ('down' as const) : ('up' as const) },
    draw: { val: baseDraw, dir: diff === 0 ? ('down' as const) : ('up' as const) },
    away: { val: baseAway, dir: diff < 0 ? ('down' as const) : ('up' as const) },
  };
}

export function getRatingBadgeClasses(rating: number): string {
  if (rating >= 8.0) return 'bg-[#3B82F6] text-white border-[#60A5FA]';
  if (rating >= 7.0) return 'bg-[#22C55E] text-[#052e16] border-[#4ADE80]';
  if (rating >= 6.0) return 'bg-[#F59E0B] text-[#1c1917] border-[#FBBF24]';
  return 'bg-[#EF4444] text-white border-[#F87171]';
}

export function downloadMatchIcs(params: {
  title: string;
  startIso: string;
  durationMin?: number;
  location?: string;
  description?: string;
}) {
  const start = new Date(params.startIso);
  const end = new Date(start.getTime() + (params.durationMin || 110) * 60_000);
  const fmt = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GoalLive//Broadcast Guide//EN',
    'BEGIN:VEVENT',
    `UID:goallive-${Date.now()}@goallive.app`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${params.title.replace(/[\r\n,]/g, ' ')}`,
    `LOCATION:${(params.location || 'GoalLive Live Broadcast').replace(/[\r\n,]/g, ' ')}`,
    `DESCRIPTION:${(params.description || 'Watch live scores & TV stream on GoalLive.').replace(/[\r\n]/g, ' ')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function buildGoogleCalendarUrl(params: {
  title: string;
  startIso: string;
  durationMin?: number;
  location?: string;
  description?: string;
}): string {
  const start = new Date(params.startIso);
  const end = new Date(start.getTime() + (params.durationMin || 110) * 60_000);
  const fmt = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title,
    dates: `${fmt(start)}/${fmt(end)}`,
    location: params.location || 'GoalLive Live TV',
    details: params.description || 'Live match broadcast & tactical tracker on GoalLive',
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
