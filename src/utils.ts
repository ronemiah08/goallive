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

export function getChannelMonogram(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (words[0] || 'TV').slice(0, 3).toUpperCase();
}
