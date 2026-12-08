import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { MatchItem, NotificationPrefs } from '../src/types.ts';
import { userAuthService } from './userAuthService.ts';

const TRACKING_STORE_PATH = path.resolve(process.cwd(), 'server/data/tracking-data.json');
const PROFILES_STORE_PATH = path.resolve(process.cwd(), 'server/data/visitor-profiles.json');

export interface FavoritesPayload {
  matches: string[];
  teams: string[];
  leagues: string[];
  channels: string[];
}

export interface MatchAlertSubscription {
  matchId: string;
  home_name: string;
  away_name: string;
  home_short: string;
  away_short: string;
  league_name: string;
  kickoff: string;
  venue: string;
  subscribedAt: string;
  lastStatus?: string;
  lastScoreKey?: string;
  notifiedStages: string[];
}

export interface VisitorProfileRecord {
  key: string;
  profileType: 'guest_ip' | 'account';
  ip: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
  favorites: FavoritesPayload;
  matchAlerts: MatchAlertSubscription[];
  notifPrefs: NotificationPrefs;
  device: string;
  browser: string;
  os: string;
  visitCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  lastPath: string;
}

export type TrackingEntityType = 'home' | 'match' | 'tv_channel' | 'league' | 'team' | 'player' | 'page';
export type TrackingEventType =
  | 'page_visit'
  | 'user_signup'
  | 'user_login'
  | 'password_reset'
  | 'favorite_tv'
  | 'favorite_match'
  | 'match_alert_on'
  | 'match_alert_off'
  | 'tv_play';

export interface PageVisitStat {
  path: string;
  title: string;
  entityType: TrackingEntityType;
  entityId?: string;
  visits: number;
  uniqueIps: string[];
  lastVisitedAt: string;
}

export interface DailyVisitStat {
  date: string;
  visits: number;
  uniqueIps: string[];
  signups: number;
}

export interface TrackingEventRecord {
  id: string;
  type: TrackingEventType;
  path: string;
  title: string;
  ip: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
  device: string;
  browser: string;
  os: string;
  referrer?: string;
  meta?: string;
  timestamp: string;
}

interface TrackingStore {
  totalVisits: number;
  uniqueIps: string[];
  dailyStats: Record<string, DailyVisitStat>;
  pageStats: Record<string, PageVisitStat>;
  recentEvents: TrackingEventRecord[];
}

export interface DispatchedAlertItem {
  id: string;
  matchId: string;
  stage: string;
  title: string;
  body: string;
  statusLabel: string;
  kickoff: string;
  timestamp: string;
}

const DEFAULT_FAVS: FavoritesPayload = {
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

function loadJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    }
  } catch {
    // Ignore corrupt file
  }
  return fallback;
}

const trackingStore: TrackingStore = loadJsonFile<TrackingStore>(TRACKING_STORE_PATH, {
  totalVisits: 0,
  uniqueIps: [],
  dailyStats: {},
  pageStats: {},
  recentEvents: [],
});

const profilesStore: Record<string, VisitorProfileRecord> = loadJsonFile<Record<string, VisitorProfileRecord>>(
  PROFILES_STORE_PATH,
  {}
);

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(TRACKING_STORE_PATH), { recursive: true });
      const tmpT = `${TRACKING_STORE_PATH}.tmp`;
      fs.writeFileSync(tmpT, JSON.stringify(trackingStore, null, 2), 'utf8');
      fs.renameSync(tmpT, TRACKING_STORE_PATH);

      const tmpP = `${PROFILES_STORE_PATH}.tmp`;
      fs.writeFileSync(tmpP, JSON.stringify(profilesStore, null, 2), 'utf8');
      fs.renameSync(tmpP, PROFILES_STORE_PATH);
    } catch {
      // Non-fatal
    }
  }, 400);
}

export function parseUserAgent(uaRaw?: string): { device: string; browser: string; os: string } {
  const ua = (uaRaw || '').toLowerCase();
  let device = 'Desktop';
  if (/smart-tv|smarttv|googletv|appletv|hbbtv|webos|tizen|android tv/i.test(ua)) {
    device = 'Smart TV';
  } else if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    device = 'Tablet';
  } else if (/iphone|ipod|android.*mobile|windows phone|blackberry|mobile/i.test(ua)) {
    device = 'Mobile';
  }

  let os = 'Unknown OS';
  if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';

  return { device, browser, os };
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function ensureDailyBucket(dateKey: string): DailyVisitStat {
  if (!trackingStore.dailyStats[dateKey]) {
    trackingStore.dailyStats[dateKey] = { date: dateKey, visits: 0, uniqueIps: [], signups: 0 };
  }
  // Keep last 45 days max
  const keys = Object.keys(trackingStore.dailyStats).sort();
  if (keys.length > 45) {
    for (const k of keys.slice(0, keys.length - 45)) {
      delete trackingStore.dailyStats[k];
    }
  }
  return trackingStore.dailyStats[dateKey];
}

function classifyPath(rawPath: string, titleHint?: string): {
  cleanPath: string;
  title: string;
  entityType: TrackingEntityType;
  entityId?: string;
} {
  const cleanPath = (rawPath || '/').split('?')[0].slice(0, 200) || '/';
  if (cleanPath === '/') {
    return { cleanPath: '/', title: titleHint || 'Home — Live Matchday Hub', entityType: 'home' };
  }
  const matchM = cleanPath.match(/^\/matches\/([^/]+)/);
  if (matchM) {
    return {
      cleanPath: `/matches/${matchM[1]}`,
      title: titleHint || `Match ${matchM[1]}`,
      entityType: 'match',
      entityId: matchM[1],
    };
  }
  const tvM = cleanPath.match(/^\/tv\/channel\/([^/]+)/);
  if (tvM) {
    return {
      cleanPath: `/tv/channel/${tvM[1]}`,
      title: titleHint || `Live TV Channel ${tvM[1]}`,
      entityType: 'tv_channel',
      entityId: tvM[1],
    };
  }
  const leagueM = cleanPath.match(/^\/leagues\/([^/]+)/);
  if (leagueM) {
    return {
      cleanPath: `/leagues/${leagueM[1]}`,
      title: titleHint || `Competition: ${leagueM[1]}`,
      entityType: 'league',
      entityId: leagueM[1],
    };
  }
  const teamM = cleanPath.match(/^\/teams\/([^/]+)/);
  if (teamM) {
    return {
      cleanPath: `/teams/${teamM[1]}`,
      title: titleHint || `Team: ${teamM[1]}`,
      entityType: 'team',
      entityId: teamM[1],
    };
  }
  const playerM = cleanPath.match(/^\/players\/([^/]+)/);
  if (playerM) {
    return {
      cleanPath: `/players/${playerM[1]}`,
      title: titleHint || `Player: ${playerM[1]}`,
      entityType: 'player',
      entityId: playerM[1],
    };
  }

  const labelMap: Record<string, string> = {
    '/live': 'Live Matches',
    '/matches': 'All Fixtures & Scores',
    '/standings': 'League Standings Tables',
    '/leagues': 'Competitions Directory',
    '/tv': 'Live TV & Sports IPTV Hub',
    '/iptv': 'IPTV Playlist Manager',
    '/favorites': 'Saved Favorites',
    '/notifications': 'Matchday Alerts',
    '/search': 'Global Search',
    '/app-download': 'App & APK Download Hub',
    '/login': 'User Sign In',
    '/register': 'User Sign Up',
    '/reset-password': 'Password Reset',
    '/account': 'User Profile & Preferences',
  };

  return {
    cleanPath,
    title: titleHint || labelMap[cleanPath] || cleanPath,
    entityType: 'page',
  };
}

function getProfileKey(ip: string, userId?: string): string {
  return userId && userId !== 'admin' ? `user:${userId}` : `ip:${ip}`;
}

function ensureProfile(input: {
  ip: string;
  userAgent?: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
}): VisitorProfileRecord {
  const key = getProfileKey(input.ip, input.userId);
  const ua = parseUserAgent(input.userAgent);
  const now = new Date().toISOString();

  let profile = profilesStore[key];
  if (!profile) {
    profile = {
      key,
      profileType: input.userId && input.userId !== 'admin' ? 'account' : 'guest_ip',
      ip: input.ip,
      userId: input.userId && input.userId !== 'admin' ? input.userId : undefined,
      userEmail: input.userEmail,
      userName: input.userName,
      favorites: {
        matches: [...DEFAULT_FAVS.matches],
        teams: [...DEFAULT_FAVS.teams],
        leagues: [...DEFAULT_FAVS.leagues],
        channels: [...DEFAULT_FAVS.channels],
      },
      matchAlerts: [],
      notifPrefs: { ...DEFAULT_NOTIFS },
      device: ua.device,
      browser: ua.browser,
      os: ua.os,
      visitCount: 0,
      firstSeenAt: now,
      lastSeenAt: now,
      lastPath: '/',
    };
    profilesStore[key] = profile;
  } else {
    profile.ip = input.ip;
    profile.lastSeenAt = now;
    profile.device = ua.device;
    profile.browser = ua.browser;
    profile.os = ua.os;
    if (input.userEmail) profile.userEmail = input.userEmail;
    if (input.userName) profile.userName = input.userName;
  }
  return profile;
}

function pushEvent(evt: Omit<TrackingEventRecord, 'id' | 'timestamp'>): void {
  trackingStore.recentEvents.unshift({
    ...evt,
    id: `ev_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: new Date().toISOString(),
  });
  if (trackingStore.recentEvents.length > 500) {
    trackingStore.recentEvents.length = 500;
  }
  schedulePersist();
}

function sanitizeIdList(arr: unknown, maxLen = 200): string[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(
      arr
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0 && x.length <= 120)
        .map((x) => x.trim())
    )
  ).slice(0, maxLen);
}

export function buildMatchStatusNotification(match: MatchItem): {
  title: string;
  body: string;
  statusLabel: string;
} {
  const short = (match.status_short || '').toUpperCase();
  const isLive = ['1H', '2H', 'HT', 'ET', 'P', 'LIVE', 'BT'].includes(short) || match.status === 'live';
  const isFinished = ['FT', 'AET', 'PEN'].includes(short) || match.status === 'finished';

  if (short === 'HT') {
    const score = `${match.home_score ?? 0} - ${match.away_score ?? 0}`;
    return {
      title: `Half Time: ${match.home_name} ${score} ${match.away_name}`,
      body: `Half-time in ${match.league_name}. Second half & live updates will alert automatically.`,
      statusLabel: `HT ${score}`,
    };
  }
  if (isLive) {
    const score = `${match.home_score ?? 0} - ${match.away_score ?? 0}`;
    const min = match.minute ? `${match.minute}'` : short;
    return {
      title: `LIVE ${min} · ${match.home_name} ${score} ${match.away_name}`,
      body: `${match.league_name} — You will get instant goal, half-time & full-time alerts on this device.`,
      statusLabel: `LIVE ${min} (${score})`,
    };
  }
  if (isFinished) {
    const score = `${match.home_score ?? 0} - ${match.away_score ?? 0}`;
    return {
      title: `Full Time: ${match.home_name} ${score} ${match.away_name}`,
      body: `Final score in ${match.league_name}.`,
      statusLabel: `FT ${score}`,
    };
  }

  const kickoffMs = new Date(match.kickoff).getTime();
  const diffMin = Math.round((kickoffMs - Date.now()) / 60000);
  let countdown = 'Upcoming';
  if (!Number.isNaN(kickoffMs)) {
    if (diffMin <= 0) {
      countdown = 'Starting shortly';
    } else if (diffMin < 60) {
      countdown = `Starts in ${diffMin} min`;
    } else if (diffMin < 1440) {
      const h = Math.floor(diffMin / 60);
      const m = diffMin % 60;
      countdown = `Starts in ${h}h ${m}m`;
    } else {
      const d = Math.floor(diffMin / 1440);
      countdown = `Starts in ${d}d`;
    }
  }

  return {
    title: `Alert Active · ${match.home_name} vs ${match.away_name}`,
    body: `${countdown} · ${match.league_name}${match.venue ? ` at ${match.venue}` : ''}. We'll notify you before kick-off, at goals, HT & FT.`,
    statusLabel: countdown,
  };
}

export const trackingService = {
  recordVisit(input: {
    path: string;
    title?: string;
    referrer?: string;
    ip: string;
    userAgent?: string;
    userId?: string;
    userEmail?: string;
    userName?: string;
  }): void {
    // Do not pollute public visit stats with admin console internal visits
    if (input.path && input.path.startsWith('/admin')) return;

    const info = classifyPath(input.path, input.title);
    const ua = parseUserAgent(input.userAgent);
    const now = new Date().toISOString();
    const today = getTodayKey();

    trackingStore.totalVisits += 1;
    if (!trackingStore.uniqueIps.includes(input.ip)) {
      trackingStore.uniqueIps.push(input.ip);
      if (trackingStore.uniqueIps.length > 10000) {
        trackingStore.uniqueIps.shift();
      }
    }

    const daily = ensureDailyBucket(today);
    daily.visits += 1;
    if (!daily.uniqueIps.includes(input.ip)) {
      daily.uniqueIps.push(input.ip);
    }

    let pageStat = trackingStore.pageStats[info.cleanPath];
    if (!pageStat) {
      pageStat = {
        path: info.cleanPath,
        title: info.title,
        entityType: info.entityType,
        entityId: info.entityId,
        visits: 0,
        uniqueIps: [],
        lastVisitedAt: now,
      };
      trackingStore.pageStats[info.cleanPath] = pageStat;
    }
    pageStat.visits += 1;
    pageStat.lastVisitedAt = now;
    if (input.title && input.title.trim()) {
      pageStat.title = input.title.trim().slice(0, 140);
    }
    if (!pageStat.uniqueIps.includes(input.ip)) {
      pageStat.uniqueIps.push(input.ip);
    }

    const profile = ensureProfile({
      ip: input.ip,
      userAgent: input.userAgent,
      userId: input.userId,
      userEmail: input.userEmail,
      userName: input.userName,
    });
    profile.visitCount += 1;
    profile.lastPath = info.cleanPath;
    profile.lastSeenAt = now;

    pushEvent({
      type: 'page_visit',
      path: info.cleanPath,
      title: pageStat.title,
      ip: input.ip,
      userId: input.userId,
      userEmail: input.userEmail,
      userName: input.userName,
      device: ua.device,
      browser: ua.browser,
      os: ua.os,
      referrer: input.referrer ? input.referrer.slice(0, 200) : undefined,
    });
  },

  recordAuthEvent(input: {
    type: 'user_signup' | 'user_login' | 'password_reset';
    ip: string;
    userAgent?: string;
    userId?: string;
    userEmail?: string;
    userName?: string;
  }): void {
    const ua = parseUserAgent(input.userAgent);
    if (input.type === 'user_signup') {
      const daily = ensureDailyBucket(getTodayKey());
      daily.signups += 1;
    }
    const label =
      input.type === 'user_signup'
        ? `New account created (${input.userEmail})`
        : input.type === 'user_login'
        ? `User signed in (${input.userEmail})`
        : `Password reset (${input.userEmail})`;
    pushEvent({
      type: input.type,
      path: input.type === 'user_signup' ? '/register' : input.type === 'user_login' ? '/login' : '/reset-password',
      title: label,
      ip: input.ip,
      userId: input.userId,
      userEmail: input.userEmail,
      userName: input.userName,
      device: ua.device,
      browser: ua.browser,
      os: ua.os,
    });
  },

  mergeGuestIpIntoUser(input: {
    ip: string;
    userId: string;
    userEmail: string;
    userName: string;
    userAgent?: string;
  }): VisitorProfileRecord {
    const guestKey = `ip:${input.ip}`;
    const guest = profilesStore[guestKey];
    const userProfile = ensureProfile({
      ip: input.ip,
      userAgent: input.userAgent,
      userId: input.userId,
      userEmail: input.userEmail,
      userName: input.userName,
    });

    if (guest) {
      userProfile.favorites = {
        matches: Array.from(new Set([...userProfile.favorites.matches, ...guest.favorites.matches])),
        teams: Array.from(new Set([...userProfile.favorites.teams, ...guest.favorites.teams])),
        leagues: Array.from(new Set([...userProfile.favorites.leagues, ...guest.favorites.leagues])),
        channels: Array.from(new Set([...userProfile.favorites.channels, ...guest.favorites.channels])),
      };
      const existingAlertIds = new Set(userProfile.matchAlerts.map((a) => a.matchId));
      for (const al of guest.matchAlerts) {
        if (!existingAlertIds.has(al.matchId)) {
          userProfile.matchAlerts.push(al);
        }
      }
      userProfile.visitCount = Math.max(userProfile.visitCount, guest.visitCount);
      schedulePersist();
    }

    return userProfile;
  },

  getVisitorProfile(input: {
    ip: string;
    userAgent?: string;
    userId?: string;
    userEmail?: string;
    userName?: string;
  }): VisitorProfileRecord {
    const p = ensureProfile(input);
    schedulePersist();
    return p;
  },

  saveFavorites(input: {
    ip: string;
    userAgent?: string;
    userId?: string;
    userEmail?: string;
    userName?: string;
    favorites: Partial<FavoritesPayload>;
    toggledKind?: keyof FavoritesPayload;
    toggledId?: string;
    toggledLabel?: string;
    added?: boolean;
  }): VisitorProfileRecord {
    const profile = ensureProfile(input);
    if (input.favorites.matches) profile.favorites.matches = sanitizeIdList(input.favorites.matches);
    if (input.favorites.teams) profile.favorites.teams = sanitizeIdList(input.favorites.teams);
    if (input.favorites.leagues) profile.favorites.leagues = sanitizeIdList(input.favorites.leagues);
    if (input.favorites.channels) profile.favorites.channels = sanitizeIdList(input.favorites.channels);

    const ua = parseUserAgent(input.userAgent);
    if (input.toggledKind === 'channels' || input.toggledKind === 'matches') {
      pushEvent({
        type: input.toggledKind === 'channels' ? 'favorite_tv' : 'favorite_match',
        path: input.toggledKind === 'channels' ? `/tv/channel/${input.toggledId || ''}` : `/matches/${input.toggledId || ''}`,
        title: `${input.added ? 'Favorited' : 'Unfavorited'} ${input.toggledLabel || input.toggledId || input.toggledKind}`,
        ip: input.ip,
        userId: input.userId,
        userEmail: input.userEmail,
        userName: input.userName,
        device: ua.device,
        browser: ua.browser,
        os: ua.os,
        meta: input.toggledId,
      });
    } else {
      schedulePersist();
    }
    return profile;
  },

  saveNotifPrefs(input: {
    ip: string;
    userAgent?: string;
    userId?: string;
    userEmail?: string;
    userName?: string;
    notifPrefs: Partial<NotificationPrefs>;
  }): VisitorProfileRecord {
    const profile = ensureProfile(input);
    profile.notifPrefs = {
      goalAlerts: typeof input.notifPrefs.goalAlerts === 'boolean' ? input.notifPrefs.goalAlerts : profile.notifPrefs.goalAlerts,
      kickoffReminders:
        typeof input.notifPrefs.kickoffReminders === 'boolean'
          ? input.notifPrefs.kickoffReminders
          : profile.notifPrefs.kickoffReminders,
      channelHealthAlerts:
        typeof input.notifPrefs.channelHealthAlerts === 'boolean'
          ? input.notifPrefs.channelHealthAlerts
          : profile.notifPrefs.channelHealthAlerts,
      favoriteOnly:
        typeof input.notifPrefs.favoriteOnly === 'boolean' ? input.notifPrefs.favoriteOnly : profile.notifPrefs.favoriteOnly,
    };
    schedulePersist();
    return profile;
  },

  toggleMatchAlert(input: {
    ip: string;
    userAgent?: string;
    userId?: string;
    userEmail?: string;
    userName?: string;
    match: MatchItem;
    forceEnable?: boolean;
  }): {
    subscribed: boolean;
    matchAlerts: MatchAlertSubscription[];
    instantNotification: { title: string; body: string; statusLabel: string } | null;
    profile: VisitorProfileRecord;
  } {
    const profile = ensureProfile(input);
    const existingIdx = profile.matchAlerts.findIndex((a) => a.matchId === input.match.id);
    const ua = parseUserAgent(input.userAgent);

    if (existingIdx >= 0 && !input.forceEnable) {
      profile.matchAlerts.splice(existingIdx, 1);
      pushEvent({
        type: 'match_alert_off',
        path: `/matches/${input.match.id}`,
        title: `Disabled alert: ${input.match.home_name} vs ${input.match.away_name}`,
        ip: input.ip,
        userId: input.userId,
        userEmail: input.userEmail,
        userName: input.userName,
        device: ua.device,
        browser: ua.browser,
        os: ua.os,
      });
      return { subscribed: false, matchAlerts: profile.matchAlerts, instantNotification: null, profile };
    }

    const scoreKey = `${input.match.home_score ?? '-'}-${input.match.away_score ?? '-'}`;
    const sub: MatchAlertSubscription = {
      matchId: input.match.id,
      home_name: input.match.home_name,
      away_name: input.match.away_name,
      home_short: input.match.home_short,
      away_short: input.match.away_short,
      league_name: input.match.league_name,
      kickoff: input.match.kickoff,
      venue: input.match.venue || '',
      subscribedAt: new Date().toISOString(),
      lastStatus: input.match.status_short,
      lastScoreKey: scoreKey,
      notifiedStages: [],
    };

    if (existingIdx >= 0) {
      profile.matchAlerts[existingIdx] = sub;
    } else {
      profile.matchAlerts.unshift(sub);
      if (profile.matchAlerts.length > 60) {
        profile.matchAlerts.length = 60;
      }
    }

    // Also auto-add to favorite matches for convenience
    if (!profile.favorites.matches.includes(input.match.id)) {
      profile.favorites.matches.push(input.match.id);
    }

    pushEvent({
      type: 'match_alert_on',
      path: `/matches/${input.match.id}`,
      title: `Alert subscribed: ${input.match.home_name} vs ${input.match.away_name}`,
      ip: input.ip,
      userId: input.userId,
      userEmail: input.userEmail,
      userName: input.userName,
      device: ua.device,
      browser: ua.browser,
      os: ua.os,
    });

    return {
      subscribed: true,
      matchAlerts: profile.matchAlerts,
      instantNotification: buildMatchStatusNotification(input.match),
      profile,
    };
  },

  pollMatchAlerts(input: {
    ip: string;
    userAgent?: string;
    userId?: string;
    userEmail?: string;
    userName?: string;
    allMatches: MatchItem[];
  }): {
    alerts: DispatchedAlertItem[];
    subscriptions: Array<MatchAlertSubscription & { liveSummary: ReturnType<typeof buildMatchStatusNotification> }>;
  } {
    const profile = ensureProfile(input);
    const matchMap = new Map<string, MatchItem>();
    for (const m of input.allMatches) {
      matchMap.set(m.id, m);
    }

    const alerts: DispatchedAlertItem[] = [];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let dirty = false;

    const subscriptions = profile.matchAlerts.map((sub) => {
      const m = matchMap.get(sub.matchId);
      if (!m) {
        return {
          ...sub,
          liveSummary: {
            title: `${sub.home_name} vs ${sub.away_name}`,
            body: `${sub.league_name}`,
            statusLabel: 'Scheduled',
          },
        };
      }

      const short = (m.status_short || '').toUpperCase();
      const isLive = ['1H', '2H', 'HT', 'ET', 'P', 'LIVE', 'BT'].includes(short) || m.status === 'live';
      const isFinished = ['FT', 'AET', 'PEN'].includes(short) || m.status === 'finished';
      const scoreKey = `${m.home_score ?? 0}-${m.away_score ?? 0}`;

      const emit = (stage: string, title: string, body: string, statusLabel: string) => {
        if (!sub.notifiedStages.includes(stage)) {
          sub.notifiedStages.push(stage);
          dirty = true;
          alerts.push({
            id: `${sub.matchId}:${stage}`,
            matchId: sub.matchId,
            stage,
            title,
            body,
            statusLabel,
            kickoff: m.kickoff,
            timestamp: nowIso,
          });
        }
      };

      // 1. Pre-match countdown milestones (30m, 15m, 5m)
      if (!isLive && !isFinished && profile.notifPrefs.kickoffReminders) {
        const kickoffMs = new Date(m.kickoff).getTime();
        const minsLeft = Math.round((kickoffMs - nowMs) / 60000);
        if (minsLeft > 0 && minsLeft <= 5) {
          emit(
            'kickoff_5m',
            `Starting in ${minsLeft} min · ${m.home_name} vs ${m.away_name}`,
            `${m.league_name} kicks off in ${minsLeft} minutes${m.venue ? ` at ${m.venue}` : ''}!`,
            `${minsLeft}m to KO`
          );
        } else if (minsLeft > 5 && minsLeft <= 15) {
          emit(
            'kickoff_15m',
            `Kick-off in ${minsLeft} min · ${m.home_name} vs ${m.away_name}`,
            `${m.league_name} starts soon${m.venue ? ` at ${m.venue}` : ''}. Lineups ready!`,
            `${minsLeft}m to KO`
          );
        } else if (minsLeft > 15 && minsLeft <= 30) {
          emit(
            'kickoff_30m',
            `30 min to Kick-off · ${m.home_name} vs ${m.away_name}`,
            `${m.league_name} begins in ~${minsLeft} minutes.`,
            `${minsLeft}m to KO`
          );
        }
      }

      // 2. Kick-off started
      if (isLive && short !== 'HT') {
        emit(
          'kickoff_live',
          `Kick-off! ${m.home_name} vs ${m.away_name}`,
          `${m.league_name} is now LIVE (${m.minute ? `${m.minute}'` : short}) · Score ${m.home_score ?? 0}-${m.away_score ?? 0}`,
          `LIVE ${m.minute ? `${m.minute}'` : ''}`
        );
      }

      // 3. Goal / Score update
      if (isLive && profile.notifPrefs.goalAlerts && sub.lastScoreKey && sub.lastScoreKey !== scoreKey && scoreKey !== '0-0') {
        const lastEv = m.events && m.events.length > 0 ? m.events[m.events.length - 1] : null;
        emit(
          `goal_${scoreKey}`,
          `GOAL! ${m.home_name} ${m.home_score ?? 0} - ${m.away_score ?? 0} ${m.away_name}`,
          `${m.minute ? `${m.minute}' · ` : ''}${lastEv ? `${lastEv.player} (${lastEv.detail})` : m.league_name}`,
          `${m.minute ? `${m.minute}'` : 'GOAL'} ${scoreKey}`
        );
      }

      // 4. Half-Time
      if (short === 'HT') {
        emit(
          'half_time',
          `Half Time · ${m.home_name} ${m.home_score ?? 0} - ${m.away_score ?? 0} ${m.away_name}`,
          `Half-time whistle in ${m.league_name}. Second half resumes shortly.`,
          `HT ${scoreKey}`
        );
      }

      // 5. Full-Time
      if (isFinished) {
        emit(
          'full_time',
          `Full Time · ${m.home_name} ${m.home_score ?? 0} - ${m.away_score ?? 0} ${m.away_name}`,
          `Final result in ${m.league_name}. Open Match Centre for full stats.`,
          `FT ${scoreKey}`
        );
      }

      if (sub.lastScoreKey !== scoreKey || sub.lastStatus !== short) {
        sub.lastScoreKey = scoreKey;
        sub.lastStatus = short;
        dirty = true;
      }

      return {
        ...sub,
        liveSummary: buildMatchStatusNotification(m),
      };
    });

    if (dirty) schedulePersist();
    return { alerts, subscriptions };
  },

  getAdminAnalytics() {
    const todayKey = getTodayKey();
    const todayBucket = trackingStore.dailyStats[todayKey] || { date: todayKey, visits: 0, uniqueIps: [], signups: 0 };

    const registeredUsers = userAuthService.getAllUsersForAdmin();
    const allProfiles = Object.values(profilesStore);
    const guestProfiles = allProfiles
      .filter((p) => p.profileType === 'guest_ip')
      .sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime());

    const userProfileMap = new Map<string, VisitorProfileRecord>();
    for (const p of allProfiles) {
      if (p.userId) userProfileMap.set(p.userId, p);
    }

    const enrichedUsers = registeredUsers.map((u) => {
      const prof = userProfileMap.get(u.id);
      return {
        ...u,
        visitCount: prof?.visitCount || u.loginCount || 1,
        favoriteChannelsCount: prof?.favorites.channels.length || 0,
        favoriteMatchesCount: prof?.favorites.matches.length || 0,
        matchAlertsCount: prof?.matchAlerts.length || 0,
        device: prof?.device || 'Unknown',
        os: prof?.os || 'Unknown',
        browser: prof?.browser || 'Browser',
        lastPath: prof?.lastPath || '/',
      };
    });

    const pages = Object.values(trackingStore.pageStats)
      .map((p) => ({
        path: p.path,
        title: p.title,
        entityType: p.entityType,
        entityId: p.entityId,
        visits: p.visits,
        uniqueVisitors: p.uniqueIps.length,
        lastVisitedAt: p.lastVisitedAt,
      }))
      .sort((a, b) => b.visits - a.visits);

    // Build 7-day trend
    const dailySeries: Array<{ date: string; visits: number; uniqueVisitors: number; signups: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
      const b = trackingStore.dailyStats[d];
      dailySeries.push({
        date: d,
        visits: b?.visits || 0,
        uniqueVisitors: b?.uniqueIps.length || 0,
        signups: b?.signups || 0,
      });
    }

    // Device breakdown across tracked profiles
    const deviceCounts: Record<string, number> = {};
    for (const p of allProfiles) {
      deviceCounts[p.device] = (deviceCounts[p.device] || 0) + 1;
    }

    const totalAlertSubscribers = allProfiles.filter((p) => p.matchAlerts.length > 0).length;
    const totalActiveAlerts = allProfiles.reduce((sum, p) => sum + p.matchAlerts.length, 0);
    const totalSavedFavorites = allProfiles.reduce(
      (sum, p) => sum + p.favorites.channels.length + p.favorites.matches.length + p.favorites.teams.length,
      0
    );

    return {
      summary: {
        totalVisits: trackingStore.totalVisits,
        todayVisits: todayBucket.visits,
        uniqueVisitors: trackingStore.uniqueIps.length,
        todayUniqueVisitors: todayBucket.uniqueIps.length,
        registeredUsersCount: registeredUsers.length,
        todaySignups: todayBucket.signups,
        guestIpProfilesCount: guestProfiles.length,
        totalAlertSubscribers,
        totalActiveAlerts,
        totalSavedFavorites,
      },
      dailySeries,
      deviceBreakdown: Object.entries(deviceCounts).map(([device, count]) => ({ device, count })),
      topPages: pages.slice(0, 150),
      registeredUsers: enrichedUsers,
      guestVisitors: guestProfiles.slice(0, 150).map((g) => ({
        ip: g.ip,
        device: g.device,
        browser: g.browser,
        os: g.os,
        visitCount: g.visitCount,
        favoriteChannelsCount: g.favorites.channels.length,
        favoriteMatchesCount: g.favorites.matches.length,
        matchAlertsCount: g.matchAlerts.length,
        matchAlerts: g.matchAlerts.map((a) => ({
          matchId: a.matchId,
          label: `${a.home_short} vs ${a.away_short}`,
          league: a.league_name,
        })),
        firstSeenAt: g.firstSeenAt,
        lastSeenAt: g.lastSeenAt,
        lastPath: g.lastPath,
      })),
      recentEvents: trackingStore.recentEvents.slice(0, 150),
    };
  },
};
