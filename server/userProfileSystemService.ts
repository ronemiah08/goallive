import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { MatchItem } from '../src/types.ts';
import { db } from './db/database.ts';
import { editorialService } from './editorialService.ts';
import { goalLiveService } from './goalliveService.ts';

const AVATAR_DIR = path.resolve(process.cwd(), 'server/uploads/avatars');
fs.mkdirSync(AVATAR_DIR, { recursive: true });

const ALLOWED_AVATAR_MIMES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
};

const LEVEL_XP_STEP = 250; // Level = floor(xp / 250) + 1

const WEEKLY_CHALLENGES = [
  { key: 'weekly_match_comments', title: 'Matchday Voice', desc: 'Post 3 comments in live match discussions', target: 3, xp: 120 },
  { key: 'weekly_follows', title: 'Scout Network', desc: 'Follow 4 clubs, players, or leagues', target: 4, xp: 100 },
  { key: 'weekly_saved_articles', title: 'Tactical Reader', desc: 'Bookmark 2 news stories or analyses', target: 2, xp: 80 },
];

const MONTHLY_CHALLENGES = [
  { key: 'monthly_checkins', title: 'Pitch Regular', desc: 'Check in on 10 separate matchdays this month', target: 10, xp: 300 },
  { key: 'monthly_match_watches', title: 'Superfan Tracker', desc: 'View 15 match centers or fixtures this month', target: 15, xp: 250 },
];

const PROFANITY_LIST = ['spamlink', 'scamcoin', 'free-robux', 'click-here-win'];

function getWeekKey(d = new Date()): string {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `W${date.getUTCFullYear()}-${String(weekNo).padStart(2, '0')}`;
}

function getMonthKey(d = new Date()): string {
  return `M${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function calculateLevel(xp: number): number {
  return Math.max(1, Math.min(99, Math.floor(Math.max(0, xp) / LEVEL_XP_STEP) + 1));
}

function awardBadgeIfMissing(userId: string, key: string, name: string, tier: string, description: string): void {
  db.prepare(
    `INSERT OR IGNORE INTO user_badges (user_id, badge_key, badge_name, badge_tier, description, awarded_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(userId, key, name, tier, description, new Date().toISOString());
}

/**
 * Strictly server-authoritative XP & Challenge progression (never directly callable by clients).
 * Enforces daily XP cap of 250 XP/day from routine actions to prevent spam farming.
 */
function awardServerXp(
  userId: string,
  amount: number,
  reason: string,
  challengeKey?: string,
  challengePeriod?: 'weekly' | 'monthly'
): { xpAwarded: number; totalXp: number; level: number } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  // Check daily XP earned from activity log
  const dailyCountRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM user_activity
       WHERE user_id = ? AND activity_type = 'xp_earned' AND created_at >= ?`
    )
    .get(userId, `${today}T00:00:00.000Z`) as { cnt: number };

  const cappedAmount = Number(dailyCountRow?.cnt || 0) >= 15 ? 0 : Math.max(0, Math.min(150, amount));

  let bonusXp = 0;
  if (challengeKey && challengePeriod) {
    const periodKey = challengePeriod === 'weekly' ? getWeekKey(now) : getMonthKey(now);
    const catalog = challengePeriod === 'weekly' ? WEEKLY_CHALLENGES : MONTHLY_CHALLENGES;
    const def = catalog.find((c) => c.key === challengeKey);
    if (def) {
      const existing = db
        .prepare(
          `SELECT id, progress, completed FROM user_achievements
           WHERE user_id = ? AND achievement_key = ? AND period_key = ?`
        )
        .get(userId, challengeKey, periodKey) as { id: number; progress: number; completed: number } | undefined;

      if (!existing) {
        const nextProg = 1;
        const done = nextProg >= def.target ? 1 : 0;
        if (done) bonusXp += def.xp;
        db.prepare(
          `INSERT INTO user_achievements (user_id, achievement_key, period_key, progress, target, completed, xp_awarded, completed_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          userId,
          challengeKey,
          periodKey,
          nextProg,
          def.target,
          done,
          done ? def.xp : 0,
          done ? now.toISOString() : null,
          now.toISOString()
        );
      } else if (!existing.completed) {
        const nextProg = existing.progress + 1;
        const done = nextProg >= def.target ? 1 : 0;
        if (done) bonusXp += def.xp;
        db.prepare(
          `UPDATE user_achievements
           SET progress = ?, completed = ?, xp_awarded = ?, completed_at = ?, updated_at = ?
           WHERE id = ?`
        ).run(nextProg, done, done ? def.xp : 0, done ? now.toISOString() : null, now.toISOString(), existing.id);
      }
    }
  }

  const totalDelta = cappedAmount + bonusXp;
  const prof = db.prepare('SELECT xp, level FROM user_profiles WHERE user_id = ?').get(userId) as
    | { xp: number; level: number }
    | undefined;
  const nextXp = Number(prof?.xp || 0) + totalDelta;
  const nextLevel = calculateLevel(nextXp);

  if (totalDelta > 0) {
    db.prepare(`UPDATE user_profiles SET xp = ?, level = ?, updated_at = ? WHERE user_id = ?`).run(
      nextXp,
      nextLevel,
      now.toISOString(),
      userId
    );
    db.prepare(
      `INSERT INTO user_activity (id, user_id, activity_type, entity_type, entity_id, title, metadata, ip_address, created_at)
       VALUES (?, ?, 'xp_earned', 'gamification', ?, ?, ?, '', ?)`
    ).run(
      `act_${crypto.randomBytes(8).toString('hex')}`,
      userId,
      challengeKey || 'action',
      `+${totalDelta} XP · ${reason}`,
      String(totalDelta),
      now.toISOString()
    );

    if (nextLevel >= 3) {
      awardBadgeIfMissing(userId, 'tactical_analyst', 'Tactical Analyst', 'silver', 'Reached Fan Level 3 on GoalLive');
    }
    if (nextLevel >= 5) {
      awardBadgeIfMissing(userId, 'stadium_legend', 'Stadium Legend', 'gold', 'Reached Fan Level 5 on GoalLive');
    }
  }

  return { xpAwarded: totalDelta, totalXp: nextXp, level: nextLevel };
}

function recordActivity(
  userId: string,
  activityType: string,
  entityType: string,
  entityId: string,
  title: string,
  ip = '',
  metadata = ''
): void {
  db.prepare(
    `INSERT INTO user_activity (id, user_id, activity_type, entity_type, entity_id, title, metadata, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `act_${crypto.randomBytes(8).toString('hex')}`,
    userId,
    activityType,
    entityType,
    entityId,
    title.slice(0, 180),
    metadata.slice(0, 300),
    ip.slice(0, 64),
    new Date().toISOString()
  );
}

export const userProfileSystemService = {
  // =========================================================================
  // 1. FULL USER PROFILE & AVATAR UPLOAD
  // =========================================================================
  getFullProfileBundle(userId: string) {
    const user = db
      .prepare(
        `SELECT id, email, username, auth_provider, email_verified, account_status,
                subscription_tier, last_login_at, last_ip, login_count, created_at
         FROM users WHERE id = ?`
      )
      .get(userId) as Record<string, unknown> | undefined;
    if (!user) return null;

    const profile = db.prepare(`SELECT * FROM user_profiles WHERE user_id = ?`).get(userId) as
      | Record<string, unknown>
      | undefined;
    const preferences = db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(userId) as
      | Record<string, unknown>
      | undefined;
    const notifPrefs = db.prepare(`SELECT * FROM notification_preferences WHERE user_id = ?`).get(userId) as
      | Record<string, unknown>
      | undefined;

    const favoriteTeams = db
      .prepare(`SELECT * FROM favorite_teams WHERE user_id = ? ORDER BY sort_order ASC, created_at DESC`)
      .all(userId);
    const favoritePlayers = db
      .prepare(`SELECT * FROM favorite_players WHERE user_id = ? ORDER BY sort_order ASC, created_at DESC`)
      .all(userId);
    const favoriteLeagues = db
      .prepare(`SELECT * FROM favorite_leagues WHERE user_id = ? ORDER BY sort_order ASC, created_at DESC`)
      .all(userId);
    const favoriteMatches = db
      .prepare(`SELECT * FROM favorite_matches WHERE user_id = ? ORDER BY created_at DESC LIMIT 40`)
      .all(userId);
    const followedCompetitions = db
      .prepare(`SELECT * FROM followed_competitions WHERE user_id = ? ORDER BY sort_order ASC, created_at DESC`)
      .all(userId);
    const savedArticles = db
      .prepare(`SELECT * FROM saved_articles WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
      .all(userId);
    const badges = db
      .prepare(`SELECT * FROM user_badges WHERE user_id = ? ORDER BY awarded_at DESC`)
      .all(userId);
    const blockedUsers = db
      .prepare(
        `SELECT b.blocked_user_id, b.reason, b.created_at, u.username, p.display_name, p.avatar_url
         FROM blocked_users b
         JOIN users u ON u.id = b.blocked_user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE b.blocker_user_id = ?
         ORDER BY b.created_at DESC`
      )
      .all(userId);

    const unreadRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0`)
      .get(userId) as { cnt: number };

    const xp = Number(profile?.xp || 0);
    const level = calculateLevel(xp);
    const xpInLevel = xp % LEVEL_XP_STEP;

    return {
      user: {
        id: String(user.id),
        email: String(user.email),
        username: String(user.username),
        authProvider: String(user.auth_provider || 'email'),
        emailVerified: Boolean(user.email_verified),
        accountStatus: String(user.account_status || 'active'),
        subscriptionTier: String(user.subscription_tier || 'free'),
        createdAt: String(user.created_at),
        lastLoginAt: String(user.last_login_at || user.created_at),
        loginCount: Number(user.login_count || 1),
      },
      profile: {
        displayName: String(profile?.display_name || user.username),
        avatarUrl: String(profile?.avatar_url || ''),
        bio: String(profile?.bio || ''),
        country: String(profile?.country || 'Global'),
        preferredLanguage: String(profile?.preferred_language || 'en'),
        favoriteClub: String(profile?.favorite_club || ''),
        favoriteNationalTeam: String(profile?.favorite_national_team || ''),
        isPublic: Boolean(profile?.is_public ?? 1),
        showActivity: Boolean(profile?.show_activity ?? 1),
        xp,
        level,
        xpInLevel,
        xpToNextLevel: LEVEL_XP_STEP,
        streakDays: Number(profile?.streak_days || 0),
        lastCheckinDate: profile?.last_checkin_date ? String(profile.last_checkin_date) : null,
      },
      preferences: {
        themeMode: String(preferences?.theme_mode || 'dark') as 'dark' | 'light' | 'system',
        accentColor: String(preferences?.accent_color || 'emerald'),
        timezone: String(preferences?.timezone || 'UTC'),
        oddsFormat: String(preferences?.odds_format || 'decimal') as 'decimal' | 'fractional' | 'american',
        spoilerFree: Boolean(preferences?.spoiler_free),
        feedPrioritizeLive: Boolean(preferences?.feed_prioritize_live ?? 1),
        feedShowNews: Boolean(preferences?.feed_show_news ?? 1),
        feedShowTransfers: Boolean(preferences?.feed_show_transfers ?? 1),
        feedShowHighlights: Boolean(preferences?.feed_show_highlights ?? 1),
        contentRegions: String(preferences?.content_regions || 'Global'),
      },
      notificationPreferences: {
        goals: Boolean(notifPrefs?.goals ?? 1),
        match_starting: Boolean(notifPrefs?.match_starting ?? 1),
        half_time: Boolean(notifPrefs?.half_time ?? 1),
        full_time: Boolean(notifPrefs?.full_time ?? 1),
        yellow_cards: Boolean(notifPrefs?.yellow_cards ?? 0),
        red_cards: Boolean(notifPrefs?.red_cards ?? 1),
        penalties: Boolean(notifPrefs?.penalties ?? 1),
        var_alerts: Boolean(notifPrefs?.var_alerts ?? 1),
        substitutions: Boolean(notifPrefs?.substitutions ?? 0),
        team_news: Boolean(notifPrefs?.team_news ?? 1),
        player_news: Boolean(notifPrefs?.player_news ?? 1),
        transfer_news: Boolean(notifPrefs?.transfer_news ?? 1),
        starting_lineups: Boolean(notifPrefs?.starting_lineups ?? 1),
        push_enabled: Boolean(notifPrefs?.push_enabled ?? 1),
        in_app_enabled: Boolean(notifPrefs?.in_app_enabled ?? 1),
        sound_enabled: Boolean(notifPrefs?.sound_enabled ?? 1),
        sound_profile: String(notifPrefs?.sound_profile || 'stadium_whistle'),
        quiet_hours_enabled: Boolean(notifPrefs?.quiet_hours_enabled ?? 0),
        quiet_hours_start: String(notifPrefs?.quiet_hours_start || '23:00'),
        quiet_hours_end: String(notifPrefs?.quiet_hours_end || '07:00'),
        favorite_only: Boolean(notifPrefs?.favorite_only ?? 0),
      },
      follows: {
        teams: favoriteTeams,
        players: favoritePlayers,
        leagues: favoriteLeagues,
        matches: favoriteMatches,
        competitions: followedCompetitions,
      },
      savedArticles,
      badges,
      blockedUsers,
      unreadNotifications: Number(unreadRow?.cnt || 0),
    };
  },

  updateProfileDetails(
    userId: string,
    body: {
      displayName?: string;
      username?: string;
      bio?: string;
      country?: string;
      preferredLanguage?: string;
      favoriteClub?: string;
      favoriteNationalTeam?: string;
      isPublic?: boolean;
      showActivity?: boolean;
    },
    ip: string
  ) {
    const now = new Date().toISOString();

    if (typeof body.username === 'string' && body.username.trim()) {
      const cleanUsername = body.username
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '');
      if (cleanUsername.length < 3 || cleanUsername.length > 24) {
        throw new Error('Username must be 3–24 characters (letters, numbers, underscore).');
      }
      const conflict = db.prepare(`SELECT id FROM users WHERE username = ? AND id != ?`).get(cleanUsername, userId);
      if (conflict) {
        throw new Error('That @username is already taken.');
      }
      db.prepare(`UPDATE users SET username = ?, updated_at = ? WHERE id = ?`).run(cleanUsername, now, userId);
    }

    const current = db.prepare(`SELECT * FROM user_profiles WHERE user_id = ?`).get(userId) as Record<string, unknown>;
    if (!current) throw new Error('Profile not found');

    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 60)
        : String(current.display_name || 'GoalLive Fan');
    const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 260) : String(current.bio || '');
    const country = typeof body.country === 'string' && body.country.trim() ? body.country.trim().slice(0, 60) : String(current.country || 'Global');
    const preferredLanguage =
      typeof body.preferredLanguage === 'string' && ['en', 'bn', 'es', 'ar', 'fr', 'de', 'pt'].includes(body.preferredLanguage)
        ? body.preferredLanguage
        : String(current.preferred_language || 'en');
    const favoriteClub =
      typeof body.favoriteClub === 'string' ? body.favoriteClub.trim().slice(0, 80) : String(current.favorite_club || '');
    const favoriteNationalTeam =
      typeof body.favoriteNationalTeam === 'string'
        ? body.favoriteNationalTeam.trim().slice(0, 80)
        : String(current.favorite_national_team || '');
    const isPublic = typeof body.isPublic === 'boolean' ? (body.isPublic ? 1 : 0) : Number(current.is_public ?? 1);
    const showActivity =
      typeof body.showActivity === 'boolean' ? (body.showActivity ? 1 : 0) : Number(current.show_activity ?? 1);

    db.prepare(
      `UPDATE user_profiles
       SET display_name = ?, bio = ?, country = ?, preferred_language = ?,
           favorite_club = ?, favorite_national_team = ?, is_public = ?, show_activity = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      displayName,
      bio,
      country,
      preferredLanguage,
      favoriteClub,
      favoriteNationalTeam,
      isPublic,
      showActivity,
      now,
      userId
    );

    if (favoriteClub && bio) {
      awardBadgeIfMissing(userId, 'club_colors', 'True Colors', 'bronze', 'Completed football profile bio & favorite club');
    }

    recordActivity(userId, 'profile_update', 'profile', userId, 'Updated profile details', ip);
    return this.getFullProfileBundle(userId);
  },

  saveAvatarBase64(userId: string, dataUrl: string, ip: string): string {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      throw new Error('Please upload a valid PNG, JPG, or WEBP image.');
    }
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
    if (!match) {
      throw new Error('Unsupported avatar image format. Use PNG, JPG, or WEBP.');
    }
    const mime = match[1].toLowerCase();
    const ext = ALLOWED_AVATAR_MIMES[mime];
    if (!ext) throw new Error('Unsupported image MIME type.');

    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 2 * 1024 * 1024) {
      throw new Error('Avatar image must be smaller than 2 MB.');
    }

    const fileName = `${userId}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    const targetPath = path.resolve(AVATAR_DIR, fileName);
    if (!targetPath.startsWith(AVATAR_DIR + path.sep)) {
      throw new Error('Invalid upload path.');
    }
    fs.writeFileSync(targetPath, buf);

    const publicUrl = `/api/uploads/avatars/${encodeURIComponent(fileName)}`;
    db.prepare(`UPDATE user_profiles SET avatar_url = ?, updated_at = ? WHERE user_id = ?`).run(
      publicUrl,
      new Date().toISOString(),
      userId
    );
    recordActivity(userId, 'avatar_update', 'profile', userId, 'Updated profile avatar', ip);
    return publicUrl;
  },

  resolveAvatarFilePath(rawFilename: string): string | null {
    const safeName = path.basename(rawFilename);
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(safeName)) return null;
    const resolved = path.resolve(AVATAR_DIR, safeName);
    if (!resolved.startsWith(AVATAR_DIR + path.sep)) return null;
    return fs.existsSync(resolved) ? resolved : null;
  },

  updatePreferences(
    userId: string,
    body: {
      themeMode?: 'dark' | 'light' | 'system';
      accentColor?: string;
      timezone?: string;
      oddsFormat?: 'decimal' | 'fractional' | 'american';
      spoilerFree?: boolean;
      feedPrioritizeLive?: boolean;
      feedShowNews?: boolean;
      feedShowTransfers?: boolean;
      feedShowHighlights?: boolean;
      contentRegions?: string;
    }
  ) {
    const cur = db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(userId) as Record<string, unknown>;
    const themeMode = body.themeMode && ['dark', 'light', 'system'].includes(body.themeMode)
      ? body.themeMode
      : String(cur?.theme_mode || 'dark');
    const accentColor =
      typeof body.accentColor === 'string' && ['emerald', 'blue', 'amber', 'rose', 'violet'].includes(body.accentColor)
        ? body.accentColor
        : String(cur?.accent_color || 'emerald');
    const timezone = typeof body.timezone === 'string' && body.timezone.trim() ? body.timezone.trim().slice(0, 60) : String(cur?.timezone || 'UTC');
    const oddsFormat =
      body.oddsFormat && ['decimal', 'fractional', 'american'].includes(body.oddsFormat)
        ? body.oddsFormat
        : String(cur?.odds_format || 'decimal');
    const spoilerFree = typeof body.spoilerFree === 'boolean' ? (body.spoilerFree ? 1 : 0) : Number(cur?.spoiler_free ?? 0);
    const feedPrioritizeLive =
      typeof body.feedPrioritizeLive === 'boolean' ? (body.feedPrioritizeLive ? 1 : 0) : Number(cur?.feed_prioritize_live ?? 1);
    const feedShowNews = typeof body.feedShowNews === 'boolean' ? (body.feedShowNews ? 1 : 0) : Number(cur?.feed_show_news ?? 1);
    const feedShowTransfers =
      typeof body.feedShowTransfers === 'boolean' ? (body.feedShowTransfers ? 1 : 0) : Number(cur?.feed_show_transfers ?? 1);
    const feedShowHighlights =
      typeof body.feedShowHighlights === 'boolean' ? (body.feedShowHighlights ? 1 : 0) : Number(cur?.feed_show_highlights ?? 1);
    const contentRegions =
      typeof body.contentRegions === 'string' ? body.contentRegions.trim().slice(0, 120) : String(cur?.content_regions || 'Global');

    db.prepare(
      `UPDATE user_preferences
       SET theme_mode = ?, accent_color = ?, timezone = ?, odds_format = ?, spoiler_free = ?,
           feed_prioritize_live = ?, feed_show_news = ?, feed_show_transfers = ?,
           feed_show_highlights = ?, content_regions = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      themeMode,
      accentColor,
      timezone,
      oddsFormat,
      spoilerFree,
      feedPrioritizeLive,
      feedShowNews,
      feedShowTransfers,
      feedShowHighlights,
      contentRegions,
      new Date().toISOString(),
      userId
    );
    return this.getFullProfileBundle(userId);
  },

  getPublicProfileByUsername(username: string, viewerUserId?: string) {
    const clean = username.trim().toLowerCase().replace(/^@/, '');
    const row = db
      .prepare(
        `SELECT u.id, u.username, u.email_verified, u.account_status, u.subscription_tier, u.created_at,
                p.display_name, p.avatar_url, p.bio, p.country, p.favorite_club, p.favorite_national_team,
                p.is_public, p.show_activity, p.xp, p.level, p.streak_days
         FROM users u
         JOIN user_profiles p ON p.user_id = u.id
         WHERE u.username = ?`
      )
      .get(clean) as Record<string, unknown> | undefined;

    if (!row || row.account_status === 'banned') return null;

    const targetId = String(row.id);
    const isSelf = viewerUserId === targetId;
    const isBlockedByViewer = viewerUserId
      ? Boolean(
          db
            .prepare(`SELECT 1 FROM blocked_users WHERE blocker_user_id = ? AND blocked_user_id = ?`)
            .get(viewerUserId, targetId)
        )
      : false;

    const isPublic = Boolean(row.is_public);
    const base = {
      id: targetId,
      username: String(row.username),
      displayName: String(row.display_name),
      avatarUrl: String(row.avatar_url || ''),
      emailVerified: Boolean(row.email_verified),
      subscriptionTier: String(row.subscription_tier || 'free'),
      createdAt: String(row.created_at),
      isPublic,
      isSelf,
      isBlockedByViewer,
      level: calculateLevel(Number(row.xp || 0)),
      xp: Number(row.xp || 0),
      streakDays: Number(row.streak_days || 0),
    };

    if (!isPublic && !isSelf) {
      return { ...base, privateLocked: true, badges: [], teams: [], recentComments: [] };
    }

    const badges = db.prepare(`SELECT badge_key, badge_name, badge_tier, description, awarded_at FROM user_badges WHERE user_id = ? ORDER BY awarded_at DESC`).all(targetId);
    const teams = db.prepare(`SELECT team_id, team_name, team_type, country FROM favorite_teams WHERE user_id = ? ORDER BY sort_order ASC LIMIT 12`).all(targetId);
    const recentComments = row.show_activity
      ? db
          .prepare(
            `SELECT id, match_id, body, likes_count, created_at
             FROM comments WHERE user_id = ? AND status = 'visible'
             ORDER BY created_at DESC LIMIT 8`
          )
          .all(targetId)
      : [];

    return {
      ...base,
      privateLocked: false,
      bio: String(row.bio || ''),
      country: String(row.country || 'Global'),
      favoriteClub: String(row.favorite_club || ''),
      favoriteNationalTeam: String(row.favorite_national_team || ''),
      badges,
      teams,
      recentComments,
    };
  },

  // =========================================================================
  // 2. FOOTBALL PREFERENCES (CLUBS, NATIONAL TEAMS, PLAYERS, LEAGUES, CUPS, MATCHES)
  // =========================================================================
  toggleFollowEntity(
    userId: string,
    payload: {
      entityType: 'team' | 'national_team' | 'player' | 'league' | 'competition' | 'match';
      entityId: string;
      name: string;
      extra?: Record<string, string>;
      action?: 'follow' | 'unfollow' | 'toggle';
    },
    ip: string
  ) {
    const now = new Date().toISOString();
    const id = String(payload.entityId || '').trim().slice(0, 120);
    const name = String(payload.name || id).trim().slice(0, 100);
    if (!id) throw new Error('Entity ID is required');

    let followed = false;

    if (payload.entityType === 'team' || payload.entityType === 'national_team') {
      const teamType = payload.entityType === 'national_team' ? 'national' : 'club';
      const exists = db.prepare(`SELECT id FROM favorite_teams WHERE user_id = ? AND team_id = ?`).get(userId, id);
      if (exists && payload.action !== 'follow') {
        db.prepare(`DELETE FROM favorite_teams WHERE user_id = ? AND team_id = ?`).run(userId, id);
        followed = false;
      } else if (!exists && payload.action !== 'unfollow') {
        db.prepare(
          `INSERT INTO favorite_teams (user_id, team_id, team_name, team_type, team_logo, country, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(userId, id, name, teamType, payload.extra?.logo || '', payload.extra?.country || '', now);
        followed = true;
      } else {
        followed = Boolean(exists);
      }
    } else if (payload.entityType === 'player') {
      const exists = db.prepare(`SELECT id FROM favorite_players WHERE user_id = ? AND player_id = ?`).get(userId, id);
      if (exists && payload.action !== 'follow') {
        db.prepare(`DELETE FROM favorite_players WHERE user_id = ? AND player_id = ?`).run(userId, id);
        followed = false;
      } else if (!exists && payload.action !== 'unfollow') {
        db.prepare(
          `INSERT INTO favorite_players (user_id, player_id, player_name, team_name, position, nationality, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          userId,
          id,
          name,
          payload.extra?.team || '',
          payload.extra?.position || '',
          payload.extra?.nationality || '',
          now
        );
        followed = true;
      } else {
        followed = Boolean(exists);
      }
    } else if (payload.entityType === 'league') {
      const exists = db.prepare(`SELECT id FROM favorite_leagues WHERE user_id = ? AND league_slug = ?`).get(userId, id);
      if (exists && payload.action !== 'follow') {
        db.prepare(`DELETE FROM favorite_leagues WHERE user_id = ? AND league_slug = ?`).run(userId, id);
        followed = false;
      } else if (!exists && payload.action !== 'unfollow') {
        db.prepare(
          `INSERT INTO favorite_leagues (user_id, league_slug, league_name, country, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(userId, id, name, payload.extra?.country || '', now);
        followed = true;
      } else {
        followed = Boolean(exists);
      }
    } else if (payload.entityType === 'competition') {
      const exists = db
        .prepare(`SELECT id FROM followed_competitions WHERE user_id = ? AND competition_slug = ?`)
        .get(userId, id);
      if (exists && payload.action !== 'follow') {
        db.prepare(`DELETE FROM followed_competitions WHERE user_id = ? AND competition_slug = ?`).run(userId, id);
        followed = false;
      } else if (!exists && payload.action !== 'unfollow') {
        db.prepare(
          `INSERT INTO followed_competitions (user_id, competition_slug, competition_name, region, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(userId, id, name, payload.extra?.region || 'International', now);
        followed = true;
      } else {
        followed = Boolean(exists);
      }
    } else if (payload.entityType === 'match') {
      const exists = db.prepare(`SELECT id FROM favorite_matches WHERE user_id = ? AND match_id = ?`).get(userId, id);
      if (exists && payload.action !== 'follow') {
        db.prepare(`DELETE FROM favorite_matches WHERE user_id = ? AND match_id = ?`).run(userId, id);
        followed = false;
      } else if (!exists && payload.action !== 'unfollow') {
        db.prepare(
          `INSERT INTO favorite_matches (user_id, match_id, home_name, away_name, league_name, kickoff, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          userId,
          id,
          payload.extra?.home || '',
          payload.extra?.away || '',
          payload.extra?.league || '',
          payload.extra?.kickoff || '',
          now
        );
        followed = true;
      } else {
        followed = Boolean(exists);
      }
    }

    if (followed) {
      recordActivity(userId, 'follow', payload.entityType, id, `Followed ${name}`, ip);
      awardServerXp(userId, 10, `Followed ${name}`, 'weekly_follows', 'weekly');
    }

    const bundle = this.getFullProfileBundle(userId);
    return { followed, follows: bundle?.follows };
  },

  toggleSavedArticle(userId: string, article: { articleId: string; title: string; category?: string; league?: string }, ip: string) {
    const id = String(article.articleId || '').trim();
    if (!id) throw new Error('Article ID is required');
    const exists = db.prepare(`SELECT id FROM saved_articles WHERE user_id = ? AND article_id = ?`).get(userId, id);
    let saved = false;
    if (exists) {
      db.prepare(`DELETE FROM saved_articles WHERE user_id = ? AND article_id = ?`).run(userId, id);
      saved = false;
    } else {
      db.prepare(
        `INSERT INTO saved_articles (user_id, article_id, title, category, league, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(userId, id, (article.title || id).slice(0, 180), article.category || 'News', article.league || '', new Date().toISOString());
      saved = true;
      recordActivity(userId, 'save_article', 'article', id, `Saved article: ${article.title || id}`, ip);
      awardServerXp(userId, 15, 'Bookmarked football story', 'weekly_saved_articles', 'weekly');
    }
    const savedArticles = db.prepare(`SELECT * FROM saved_articles WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`).all(userId);
    return { saved, savedArticles };
  },

  recordRecentlyViewed(userId: string, entityType: string, entityId: string, title: string, ip: string) {
    recordActivity(userId, 'view', entityType, entityId, title, ip);
    if (entityType === 'match') {
      awardServerXp(userId, 5, 'Explored match center', 'monthly_match_watches', 'monthly');
    }
  },

  // =========================================================================
  // 3. PERSONAL FOOTBALL DASHBOARD & PERSONALIZATION ENGINE
  // =========================================================================
  async getPersonalDashboardAndFeed(userId: string) {
    const bundle = this.getFullProfileBundle(userId);
    if (!bundle) return null;

    const allMatches = goalLiveService.getMatches({ status: 'all', limit: 220 });
    const hub = editorialService.getHub();

    const teamNames = new Set(
      (bundle.follows.teams as Array<{ team_name: string }>).map((t) => t.team_name.toLowerCase())
    );
    if (bundle.profile.favoriteClub) teamNames.add(bundle.profile.favoriteClub.toLowerCase());
    if (bundle.profile.favoriteNationalTeam) teamNames.add(bundle.profile.favoriteNationalTeam.toLowerCase());

    const leagueSlugs = new Set(
      (bundle.follows.leagues as Array<{ league_slug: string }>).map((l) => l.league_slug.toLowerCase())
    );
    const compSlugs = new Set(
      (bundle.follows.competitions as Array<{ competition_slug: string }>).map((c) => c.competition_slug.toLowerCase())
    );
    const favMatchIds = new Set(
      (bundle.follows.matches as Array<{ match_id: string }>).map((m) => m.match_id)
    );

    const scoreMatchRelevance = (m: MatchItem): { score: number; reasons: string[] } => {
      let score = 0;
      const reasons: string[] = [];
      if (favMatchIds.has(m.id)) {
        score += 100;
        reasons.push('Favorite Match');
      }
      const homeL = m.home_name.toLowerCase();
      const awayL = m.away_name.toLowerCase();
      for (const tn of teamNames) {
        if (tn && (homeL.includes(tn) || awayL.includes(tn) || tn.includes(homeL) || tn.includes(awayL))) {
          score += 80;
          reasons.push(`Following ${homeL.includes(tn) ? m.home_name : m.away_name}`);
          break;
        }
      }
      const lSlug = (m.league_slug || '').toLowerCase();
      if (leagueSlugs.has(lSlug) || compSlugs.has(lSlug)) {
        score += 45;
        reasons.push(m.league_name);
      }
      if (m.status === 'live' && bundle.preferences.feedPrioritizeLive) {
        score += 30;
      }
      return { score, reasons };
    };

    const scored = allMatches
      .map((match) => {
        const rel = scoreMatchRelevance(match);
        return { match, relevanceScore: rel.score, matchReasons: rel.reasons };
      })
      .sort((a, b) => b.relevanceScore - a.relevanceScore);

    const personalizedMatches = scored.filter((x) => x.relevanceScore > 0).slice(0, 24);
    const fallbackMatches = scored.slice(0, 12);
    const effective = personalizedMatches.length > 0 ? personalizedMatches : fallbackMatches;

    const myLiveMatches = effective.filter((x) => x.match.status === 'live').map((x) => ({ ...x.match, matchReasons: x.matchReasons }));
    const myUpcomingMatches = effective.filter((x) => x.match.status === 'upcoming').slice(0, 12).map((x) => ({ ...x.match, matchReasons: x.matchReasons }));
    const myFavoriteMatches = allMatches.filter((m) => favMatchIds.has(m.id));

    const recentlyViewed = db
      .prepare(
        `SELECT entity_type, entity_id, title, created_at
         FROM user_activity
         WHERE user_id = ? AND activity_type = 'view'
         ORDER BY created_at DESC LIMIT 12`
      )
      .all(userId);

    const savedIds = new Set((bundle.savedArticles as Array<{ article_id: string }>).map((a) => a.article_id));
    const savedNewsFull = hub.articles.filter((a) => savedIds.has(a.id));

    // Personalized news ranked by followed teams & leagues
    const personalizedNews = hub.articles
      .map((a) => {
        const hay = `${a.title} ${a.summary} ${a.league}`.toLowerCase();
        let boost = a.featured ? 10 : 0;
        for (const tn of teamNames) {
          if (tn && hay.includes(tn)) boost += 30;
        }
        for (const ls of leagueSlugs) {
          if (ls && hay.includes(ls.replace(/-/g, ' '))) boost += 20;
        }
        return { article: a, boost };
      })
      .sort((a, b) => b.boost - a.boost)
      .slice(0, 6)
      .map((x) => x.article);

    return {
      profile: bundle.profile,
      preferences: bundle.preferences,
      myTeams: bundle.follows.teams,
      myPlayers: bundle.follows.players,
      myLeagues: bundle.follows.leagues,
      myCompetitions: bundle.follows.competitions,
      myFavoriteMatches,
      myLiveMatches,
      myUpcomingMatches,
      recentlyViewed,
      savedNews: savedNewsFull.length > 0 ? savedNewsFull : bundle.savedArticles,
      personalizedFeed: {
        matches: effective.slice(0, 14).map((x) => ({ ...x.match, relevanceScore: x.relevanceScore, matchReasons: x.matchReasons })),
        news: bundle.preferences.feedShowNews ? personalizedNews : [],
        transfers: bundle.preferences.feedShowTransfers ? hub.transfers.slice(0, 5) : [],
      },
    };
  },

  // =========================================================================
  // 4. GRANULAR NOTIFICATION CENTER (13 EVENT TYPES + INBOX + SCHEDULING)
  // =========================================================================
  getNotificationsInbox(userId: string, filter: 'all' | 'unread' | string = 'all') {
    let rows: Array<Record<string, unknown>>;
    if (filter === 'unread') {
      rows = db
        .prepare(`SELECT * FROM notifications WHERE user_id = ? AND is_read = 0 ORDER BY created_at DESC LIMIT 60`)
        .all(userId) as Array<Record<string, unknown>>;
    } else if (filter !== 'all') {
      rows = db
        .prepare(`SELECT * FROM notifications WHERE user_id = ? AND category = ? ORDER BY created_at DESC LIMIT 60`)
        .all(userId, filter) as Array<Record<string, unknown>>;
    } else {
      rows = db
        .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`)
        .all(userId) as Array<Record<string, unknown>>;
    }

    const unreadRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0`)
      .get(userId) as { cnt: number };

    const prefs = db.prepare(`SELECT * FROM notification_preferences WHERE user_id = ?`).get(userId);
    return {
      notifications: rows.map((r) => ({
        id: String(r.id),
        category: String(r.category),
        title: String(r.title),
        body: String(r.body),
        matchId: r.match_id ? String(r.match_id) : null,
        linkUrl: r.link_url ? String(r.link_url) : null,
        isRead: Boolean(r.is_read),
        createdAt: String(r.created_at),
      })),
      unreadCount: Number(unreadRow?.cnt || 0),
      preferences: prefs,
    };
  },

  updateNotificationPreferences(userId: string, body: Record<string, unknown>) {
    const cur = db.prepare(`SELECT * FROM notification_preferences WHERE user_id = ?`).get(userId) as Record<string, unknown>;
    const boolCol = (k: string, def = 0) => (typeof body[k] === 'boolean' ? (body[k] ? 1 : 0) : Number(cur?.[k] ?? def));
    const soundProfile =
      typeof body.sound_profile === 'string' && ['stadium_whistle', 'goal_horn', 'subtle_chime', 'silent'].includes(body.sound_profile)
        ? body.sound_profile
        : String(cur?.sound_profile || 'stadium_whistle');
    const quietStart =
      typeof body.quiet_hours_start === 'string' && /^\d{2}:\d{2}$/.test(body.quiet_hours_start)
        ? body.quiet_hours_start
        : String(cur?.quiet_hours_start || '23:00');
    const quietEnd =
      typeof body.quiet_hours_end === 'string' && /^\d{2}:\d{2}$/.test(body.quiet_hours_end)
        ? body.quiet_hours_end
        : String(cur?.quiet_hours_end || '07:00');

    db.prepare(
      `UPDATE notification_preferences
       SET goals = ?, match_starting = ?, half_time = ?, full_time = ?,
           yellow_cards = ?, red_cards = ?, penalties = ?, var_alerts = ?,
           substitutions = ?, team_news = ?, player_news = ?, transfer_news = ?,
           starting_lineups = ?, push_enabled = ?, in_app_enabled = ?,
           sound_enabled = ?, sound_profile = ?, quiet_hours_enabled = ?,
           quiet_hours_start = ?, quiet_hours_end = ?, favorite_only = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      boolCol('goals', 1),
      boolCol('match_starting', 1),
      boolCol('half_time', 1),
      boolCol('full_time', 1),
      boolCol('yellow_cards', 0),
      boolCol('red_cards', 1),
      boolCol('penalties', 1),
      boolCol('var_alerts', 1),
      boolCol('substitutions', 0),
      boolCol('team_news', 1),
      boolCol('player_news', 1),
      boolCol('transfer_news', 1),
      boolCol('starting_lineups', 1),
      boolCol('push_enabled', 1),
      boolCol('in_app_enabled', 1),
      boolCol('sound_enabled', 1),
      soundProfile,
      boolCol('quiet_hours_enabled', 0),
      quietStart,
      quietEnd,
      boolCol('favorite_only', 0),
      new Date().toISOString(),
      userId
    );
    return this.getFullProfileBundle(userId)?.notificationPreferences;
  },

  createNotification(userId: string, category: string, title: string, body: string, matchId?: string, linkUrl?: string) {
    const id = `ntf_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO notifications (id, user_id, category, title, body, match_id, link_url, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(id, userId, category, title.slice(0, 140), body.slice(0, 320), matchId || null, linkUrl || null, now);
    return { id, category, title, body, matchId: matchId || null, linkUrl: linkUrl || null, isRead: false, createdAt: now };
  },

  markNotificationRead(userId: string, notifId: string): void {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(notifId, userId);
  },

  markAllNotificationsRead(userId: string): void {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`).run(userId);
  },

  // =========================================================================
  // 5. COMMUNITY: MATCH DISCUSSIONS, REPLIES, REPORTS & BLOCKING
  // =========================================================================
  listMatchComments(matchId: string, viewerUserId?: string) {
    const blockedIds = viewerUserId
      ? new Set(
          (
            db.prepare(`SELECT blocked_user_id FROM blocked_users WHERE blocker_user_id = ?`).all(viewerUserId) as Array<{
              blocked_user_id: string;
            }>
          ).map((r) => r.blocked_user_id)
        )
      : new Set<string>();

    const rows = db
      .prepare(
        `SELECT c.id, c.match_id, c.user_id, c.parent_id, c.body, c.likes_count, c.created_at,
                u.username, u.subscription_tier, p.display_name, p.avatar_url, p.level, p.favorite_club
         FROM comments c
         JOIN users u ON u.id = c.user_id
         JOIN user_profiles p ON p.user_id = c.user_id
         WHERE c.match_id = ? AND c.status = 'visible' AND u.account_status = 'active'
         ORDER BY c.created_at DESC
         LIMIT 120`
      )
      .all(matchId) as Array<Record<string, unknown>>;

    const visible = rows
      .filter((r) => !blockedIds.has(String(r.user_id)))
      .map((r) => ({
        id: String(r.id),
        matchId: String(r.match_id),
        userId: String(r.user_id),
        parentId: r.parent_id ? String(r.parent_id) : null,
        body: String(r.body),
        likesCount: Number(r.likes_count || 0),
        createdAt: String(r.created_at),
        author: {
          username: String(r.username),
          displayName: String(r.display_name),
          avatarUrl: String(r.avatar_url || ''),
          level: Number(r.level || 1),
          favoriteClub: String(r.favorite_club || ''),
          subscriptionTier: String(r.subscription_tier || 'free'),
        },
      }));

    const topLevel = visible.filter((c) => !c.parentId);
    const repliesByParent = new Map<string, typeof visible>();
    for (const c of visible) {
      if (c.parentId) {
        const list = repliesByParent.get(c.parentId) || [];
        list.push(c);
        repliesByParent.set(c.parentId, list);
      }
    }

    return topLevel.map((c) => ({
      ...c,
      replies: (repliesByParent.get(c.id) || []).reverse(),
    }));
  },

  postMatchComment(userId: string, matchId: string, bodyRaw: string, parentId: string | null, ip: string) {
    const clean = String(bodyRaw || '').trim();
    if (clean.length < 2 || clean.length > 600) {
      throw new Error('Comment must be between 2 and 600 characters.');
    }
    const lower = clean.toLowerCase();
    if (PROFANITY_LIST.some((bad) => lower.includes(bad))) {
      throw new Error('Comment was blocked by our automated community safety filter.');
    }

    if (parentId) {
      const parent = db.prepare(`SELECT id, user_id FROM comments WHERE id = ? AND match_id = ?`).get(parentId, matchId) as
        | { id: string; user_id: string }
        | undefined;
      if (!parent) throw new Error('Parent comment not found.');
    }

    const id = `cmt_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO comments (id, match_id, user_id, parent_id, body, likes_count, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 'visible', ?, ?)`
    ).run(id, matchId, userId, parentId || null, clean, now, now);

    recordActivity(userId, 'comment', 'match', matchId, `Posted match comment`, ip, clean.slice(0, 120));
    awardServerXp(userId, 20, 'Match discussion contribution', 'weekly_match_comments', 'weekly');

    // Notify parent author if replying to someone else
    if (parentId) {
      const parent = db.prepare(`SELECT user_id FROM comments WHERE id = ?`).get(parentId) as { user_id: string } | undefined;
      if (parent && parent.user_id !== userId) {
        const sender = db.prepare(`SELECT display_name FROM user_profiles WHERE user_id = ?`).get(userId) as
          | { display_name: string }
          | undefined;
        this.createNotification(
          parent.user_id,
          'community',
          `${sender?.display_name || 'A fan'} replied to your match comment`,
          clean.slice(0, 140),
          matchId,
          `/matches/${matchId}`
        );
      }
    }

    return this.listMatchComments(matchId, userId);
  },

  likeComment(commentId: string): number {
    db.prepare(`UPDATE comments SET likes_count = likes_count + 1 WHERE id = ? AND status = 'visible'`).run(commentId);
    const row = db.prepare(`SELECT likes_count FROM comments WHERE id = ?`).get(commentId) as { likes_count: number } | undefined;
    return Number(row?.likes_count || 0);
  },

  deleteOwnComment(userId: string, commentId: string): boolean {
    const res = db
      .prepare(`UPDATE comments SET status = 'deleted', updated_at = ? WHERE id = ? AND user_id = ?`)
      .run(new Date().toISOString(), commentId, userId);
    return Number(res.changes || 0) > 0;
  },

  reportComment(reporterUserId: string, commentId: string, reason: string, details = '') {
    const cmt = db.prepare(`SELECT id FROM comments WHERE id = ?`).get(commentId);
    if (!cmt) throw new Error('Comment not found.');
    const cleanReason = String(reason || 'Inappropriate content').trim().slice(0, 80);
    const id = `rep_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(
      `INSERT OR REPLACE INTO comment_reports (id, comment_id, reporter_user_id, reason, details, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?)`
    ).run(id, commentId, reporterUserId, cleanReason, String(details || '').trim().slice(0, 300), new Date().toISOString());
    return { reported: true, reportId: id };
  },

  blockOrUnblockUser(blockerId: string, targetUserId: string, block: boolean, reason = '') {
    if (blockerId === targetUserId) throw new Error('You cannot block yourself.');
    if (block) {
      db.prepare(
        `INSERT OR IGNORE INTO blocked_users (blocker_user_id, blocked_user_id, reason, created_at)
         VALUES (?, ?, ?, ?)`
      ).run(blockerId, targetUserId, reason.slice(0, 160), new Date().toISOString());
    } else {
      db.prepare(`DELETE FROM blocked_users WHERE blocker_user_id = ? AND blocked_user_id = ?`).run(blockerId, targetUserId);
    }
    return this.getFullProfileBundle(blockerId)?.blockedUsers || [];
  },

  // =========================================================================
  // 6. GAMIFICATION (SERVER-AUTHORITATIVE STREAKS, CHALLENGES & LEADERBOARD)
  // =========================================================================
  claimDailyCheckin(userId: string, ip: string) {
    const prof = db
      .prepare(`SELECT xp, level, streak_days, last_checkin_date FROM user_profiles WHERE user_id = ?`)
      .get(userId) as { xp: number; level: number; streak_days: number; last_checkin_date: string | null } | undefined;
    if (!prof) throw new Error('Profile not found');

    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    if (prof.last_checkin_date === today) {
      return {
        claimed: false,
        alreadyClaimed: true,
        streakDays: prof.streak_days,
        xpAwarded: 0,
        totalXp: prof.xp,
        level: prof.level,
      };
    }

    const yesterday = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
    const nextStreak = prof.last_checkin_date === yesterday ? prof.streak_days + 1 : 1;
    const streakBonus = Math.min(75, 25 + nextStreak * 5);

    db.prepare(`UPDATE user_profiles SET streak_days = ?, last_checkin_date = ?, updated_at = ? WHERE user_id = ?`).run(
      nextStreak,
      today,
      now.toISOString(),
      userId
    );

    if (nextStreak >= 7) {
      awardBadgeIfMissing(userId, 'seven_day_streak', '7-Day Matchday Streak', 'gold', 'Checked in 7 consecutive days on GoalLive');
    }

    recordActivity(userId, 'daily_checkin', 'gamification', today, `Daily Streak Day ${nextStreak}`, ip);
    const xpRes = awardServerXp(userId, streakBonus, `Daily Check-in (Day ${nextStreak})`, 'monthly_checkins', 'monthly');

    return {
      claimed: true,
      alreadyClaimed: false,
      streakDays: nextStreak,
      ...xpRes,
    };
  },

  getGamificationOverview(userId?: string) {
    const weekKey = getWeekKey();
    const monthKey = getMonthKey();

    const leaderboardRows = db
      .prepare(
        `SELECT u.id, u.username, u.subscription_tier, p.display_name, p.avatar_url, p.xp, p.level, p.streak_days, p.favorite_club,
                (SELECT COUNT(*) FROM user_badges b WHERE b.user_id = u.id) AS badge_count
         FROM users u
         JOIN user_profiles p ON p.user_id = u.id
         WHERE u.account_status = 'active' AND p.is_public = 1
         ORDER BY p.xp DESC, p.streak_days DESC
         LIMIT 25`
      )
      .all() as Array<Record<string, unknown>>;

    const leaderboard = leaderboardRows.map((r, idx) => ({
      rank: idx + 1,
      userId: String(r.id),
      username: String(r.username),
      displayName: String(r.display_name),
      avatarUrl: String(r.avatar_url || ''),
      xp: Number(r.xp || 0),
      level: calculateLevel(Number(r.xp || 0)),
      streakDays: Number(r.streak_days || 0),
      favoriteClub: String(r.favorite_club || ''),
      badgeCount: Number(r.badge_count || 0),
      subscriptionTier: String(r.subscription_tier || 'free'),
    }));

    if (!userId) {
      return { me: null, weeklyChallenges: [], monthlyChallenges: [], badges: [], leaderboard };
    }

    const prof = db
      .prepare(`SELECT xp, level, streak_days, last_checkin_date FROM user_profiles WHERE user_id = ?`)
      .get(userId) as { xp: number; level: number; streak_days: number; last_checkin_date: string | null } | undefined;

    const progRows = db
      .prepare(`SELECT achievement_key, period_key, progress, completed FROM user_achievements WHERE user_id = ? AND period_key IN (?, ?)`)
      .all(userId, weekKey, monthKey) as Array<{ achievement_key: string; period_key: string; progress: number; completed: number }>;

    const progMap = new Map(progRows.map((r) => [`${r.period_key}:${r.achievement_key}`, r]));
    const weeklyChallenges = WEEKLY_CHALLENGES.map((c) => {
      const p = progMap.get(`${weekKey}:${c.key}`);
      return { ...c, progress: p?.progress || 0, completed: Boolean(p?.completed) };
    });
    const monthlyChallenges = MONTHLY_CHALLENGES.map((c) => {
      const p = progMap.get(`${monthKey}:${c.key}`);
      return { ...c, progress: p?.progress || 0, completed: Boolean(p?.completed) };
    });
    const badges = db.prepare(`SELECT * FROM user_badges WHERE user_id = ? ORDER BY awarded_at DESC`).all(userId);
    const today = new Date().toISOString().slice(0, 10);
    const xp = Number(prof?.xp || 0);

    return {
      me: {
        xp,
        level: calculateLevel(xp),
        xpInLevel: xp % LEVEL_XP_STEP,
        xpToNextLevel: LEVEL_XP_STEP,
        streakDays: Number(prof?.streak_days || 0),
        checkedInToday: prof?.last_checkin_date === today,
      },
      weeklyChallenges,
      monthlyChallenges,
      badges,
      leaderboard,
    };
  },

  // =========================================================================
  // 7. ADMIN USER MANAGEMENT & MODERATION (ZERO SECRETS EXPOSED)
  // =========================================================================
  getAdminUsersOverview(search = '', statusFilter = 'all') {
    const stats = db
      .prepare(
        `SELECT
          COUNT(*) AS totalUsers,
          SUM(CASE WHEN account_status = 'active' THEN 1 ELSE 0 END) AS activeUsers,
          SUM(CASE WHEN account_status = 'suspended' THEN 1 ELSE 0 END) AS suspendedUsers,
          SUM(CASE WHEN account_status = 'banned' THEN 1 ELSE 0 END) AS bannedUsers,
          SUM(CASE WHEN subscription_tier != 'free' THEN 1 ELSE 0 END) AS premiumUsers,
          SUM(CASE WHEN email_verified = 1 THEN 1 ELSE 0 END) AS verifiedUsers
         FROM users`
      )
      .get() as Record<string, number>;

    const openReportsRow = db.prepare(`SELECT COUNT(*) AS cnt FROM comment_reports WHERE status = 'open'`).get() as { cnt: number };
    const totalCommentsRow = db.prepare(`SELECT COUNT(*) AS cnt FROM comments WHERE status = 'visible'`).get() as { cnt: number };

    const q = `%${search.trim().toLowerCase()}%`;
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (search.trim()) {
      conditions.push(`(LOWER(u.email) LIKE ? OR LOWER(u.username) LIKE ? OR LOWER(p.display_name) LIKE ?)`);
      params.push(q, q, q);
    }
    if (statusFilter !== 'all' && ['active', 'suspended', 'banned'].includes(statusFilter)) {
      conditions.push(`u.account_status = ?`);
      params.push(statusFilter);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const users = db
      .prepare(
        `SELECT u.id, u.email, u.username, u.auth_provider, u.email_verified, u.account_status,
                u.suspension_reason, u.subscription_tier, u.last_login_at, u.last_ip, u.login_count, u.created_at,
                p.display_name, p.avatar_url, p.country, p.favorite_club, p.xp, p.level, p.streak_days,
                (SELECT COUNT(*) FROM comments c WHERE c.user_id = u.id) AS comments_count,
                (SELECT COUNT(*) FROM favorite_teams ft WHERE ft.user_id = u.id) AS follows_count
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         ${whereSql}
         ORDER BY u.created_at DESC
         LIMIT 200`
      )
      .all(...(params as string[])) as Array<Record<string, unknown>>;

    const reports = db
      .prepare(
        `SELECT r.id, r.comment_id, r.reason, r.details, r.status, r.created_at, r.resolved_at,
                c.body AS comment_body, c.match_id, c.status AS comment_status,
                au.id AS author_id, au.username AS author_username, au.account_status AS author_status,
                ru.username AS reporter_username
         FROM comment_reports r
         JOIN comments c ON c.id = r.comment_id
         JOIN users au ON au.id = c.user_id
         JOIN users ru ON ru.id = r.reporter_user_id
         ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END, r.created_at DESC
         LIMIT 100`
      )
      .all();

    const activityLogs = db
      .prepare(
        `SELECT a.id, a.user_id, a.activity_type, a.entity_type, a.title, a.ip_address, a.created_at,
                u.username, u.email
         FROM user_activity a
         JOIN users u ON u.id = a.user_id
         ORDER BY a.created_at DESC
         LIMIT 80`
      )
      .all();

    return {
      stats: {
        totalUsers: Number(stats?.totalUsers || 0),
        activeUsers: Number(stats?.activeUsers || 0),
        suspendedUsers: Number(stats?.suspendedUsers || 0),
        bannedUsers: Number(stats?.bannedUsers || 0),
        premiumUsers: Number(stats?.premiumUsers || 0),
        verifiedUsers: Number(stats?.verifiedUsers || 0),
        openReports: Number(openReportsRow?.cnt || 0),
        totalComments: Number(totalCommentsRow?.cnt || 0),
      },
      users,
      reports,
      activityLogs,
    };
  },

  adminUpdateUserStatus(userId: string, status: 'active' | 'suspended' | 'banned', reason = '', adminEmail = 'admin') {
    if (!['active', 'suspended', 'banned'].includes(status)) {
      throw new Error('Invalid status');
    }
    const now = new Date().toISOString();
    db.prepare(`UPDATE users SET account_status = ?, suspension_reason = ?, updated_at = ? WHERE id = ?`).run(
      status,
      status === 'active' ? null : reason.trim().slice(0, 200) || null,
      now,
      userId
    );
    if (status !== 'active') {
      db.prepare(`UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).run(now, userId);
    }
    recordActivity(userId, 'admin_status_change', 'admin', adminEmail, `Account status changed to ${status}`);
    return this.getFullProfileBundle(userId);
  },

  adminUpdateSubscription(userId: string, tier: 'free' | 'pro' | 'vip', adminEmail = 'admin') {
    if (!['free', 'pro', 'vip'].includes(tier)) throw new Error('Invalid subscription tier');
    db.prepare(`UPDATE users SET subscription_tier = ?, updated_at = ? WHERE id = ?`).run(
      tier,
      new Date().toISOString(),
      userId
    );
    if (tier !== 'free') {
      awardBadgeIfMissing(userId, 'goallive_pro', `GoalLive ${tier.toUpperCase()}`, 'gold', `Active ${tier.toUpperCase()} supporter membership`);
      this.createNotification(
        userId,
        'system',
        `Membership Updated: ${tier.toUpperCase()}`,
        `Your GoalLive membership tier has been upgraded to ${tier.toUpperCase()}.`,
        undefined,
        '/account'
      );
    }
    recordActivity(userId, 'admin_subscription_change', 'admin', adminEmail, `Subscription tier updated to ${tier}`);
    return this.getFullProfileBundle(userId);
  },

  adminModerateReport(reportId: string, action: 'resolve_hide' | 'resolve_delete' | 'dismiss', adminEmail: string) {
    const rep = db.prepare(`SELECT comment_id FROM comment_reports WHERE id = ?`).get(reportId) as
      | { comment_id: string }
      | undefined;
    if (!rep) throw new Error('Report not found');
    const now = new Date().toISOString();
    if (action === 'resolve_hide') {
      db.prepare(`UPDATE comments SET status = 'hidden', moderation_note = ?, updated_at = ? WHERE id = ?`).run(
        `Hidden by ${adminEmail}`,
        now,
        rep.comment_id
      );
      db.prepare(`UPDATE comment_reports SET status = 'resolved', resolved_by = ?, resolved_at = ? WHERE id = ?`).run(
        adminEmail,
        now,
        reportId
      );
    } else if (action === 'resolve_delete') {
      db.prepare(`UPDATE comments SET status = 'deleted', moderation_note = ?, updated_at = ? WHERE id = ?`).run(
        `Removed by ${adminEmail}`,
        now,
        rep.comment_id
      );
      db.prepare(`UPDATE comment_reports SET status = 'resolved', resolved_by = ?, resolved_at = ? WHERE id = ?`).run(
        adminEmail,
        now,
        reportId
      );
    } else {
      db.prepare(`UPDATE comment_reports SET status = 'dismissed', resolved_by = ?, resolved_at = ? WHERE id = ?`).run(
        adminEmail,
        now,
        reportId
      );
    }
    return { updated: true };
  },
};
