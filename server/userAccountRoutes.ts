import express from 'express';
import { getAppliedMigrations } from './db/database.ts';
import { extractClientIp, getAdminSessionInfo, isValidAdminToken } from './security.ts';
import { trackingService } from './trackingService.ts';
import {
  clearPersistentSessionCookie,
  extractAuthTokenFromRequest,
  setPersistentSessionCookie,
  userAuthService,
} from './userAuthService.ts';
import { userProfileSystemService } from './userProfileSystemService.ts';

// Sliding-window in-memory rate limiter for sensitive endpoints
const rateBuckets = new Map<string, number[]>();

function createRateLimiter(bucketName: string, maxReq: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = extractClientIp(req);
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length >= maxReq) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

// Verify Origin/Host or X-Requested-With on cookie-authenticated mutations
function assertSameOriginIfCookieAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (hasBearer) {
    next();
    return;
  }
  const hasCookie = Boolean(req.headers.cookie?.includes('goallive_sid='));
  if (!hasCookie) {
    next();
    return;
  }
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    next();
    return;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest' || req.headers['x-goallive-client']) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host || originHost.startsWith('localhost:') || originHost.startsWith('127.0.0.1:')) {
        next();
        return;
      }
    } catch {
      // Fall through to 403
    }
    res.status(403).json({ error: 'Cross-site cookie mutation rejected.' });
    return;
  }
  next();
}

function requireUser(req: express.Request, res: express.Response, next: express.NextFunction) {
  const resolved = userAuthService.getUserFromRequest(req);
  if (!resolved || resolved.user.isAdmin) {
    res.status(401).json({ error: 'Please sign in with a user account to continue.' });
    return;
  }
  (req as express.Request & { authUser?: typeof resolved.user; authSessionId?: string | null }).authUser = resolved.user;
  (req as express.Request & { authSessionId?: string | null }).authSessionId = resolved.sessionId;
  next();
}

function requireAdminAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const tok = extractAuthTokenFromRequest(req);
  if (!isValidAdminToken(tok)) {
    res.status(401).json({ error: 'Administrator session required.' });
    return;
  }
  next();
}

export function mountUserAccountRoutes(app: express.Express): void {
  const authLimit = createRateLimiter('auth', 25, 60_000);
  const communityLimit = createRateLimiter('community', 20, 60_000);
  const uploadLimit = createRateLimiter('upload', 10, 60_000);

  app.use('/api', assertSameOriginIfCookieAuth);

  // =========================================================================
  // AUTH EXTENSIONS (Google OAuth, Email Verify, Forgot/Change Password, Sessions, Delete)
  // =========================================================================
  app.get('/api/auth/providers', (_req, res) => {
    res.json({
      emailPassword: true,
      googleEnabled: userAuthService.isGoogleAuthConfigured(),
      googleClientId: process.env.VITE_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '',
    });
  });

  app.post('/api/auth/google', authLimit, async (req, res) => {
    try {
      const ip = extractClientIp(req);
      const { idToken } = req.body || {};
      const result = await userAuthService.authenticateWithGoogle({
        idToken: String(idToken || ''),
        ip,
        userAgent: req.headers['user-agent'],
      });
      setPersistentSessionCookie(res, result.token);
      const mergedProfile = trackingService.mergeGuestIpIntoUser({
        ip,
        userId: result.user.id,
        userEmail: result.user.email,
        userName: result.user.name,
        userAgent: req.headers['user-agent'],
      });
      res.json({
        token: result.token,
        user: result.user,
        profile: mergedProfile,
        bundle: userProfileSystemService.getFullProfileBundle(result.user.id),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Google sign-in failed' });
    }
  });

  app.post('/api/auth/request-verification', authLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const out = userAuthService.requestEmailVerification(user.id);
      res.json({
        sent: true,
        alreadyVerified: out.alreadyVerified,
        // Returned for immediate preview verification when SMTP isn't configured
        verificationCode: out.alreadyVerified ? undefined : out.verificationToken,
        expiresAt: out.expiresAt || undefined,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not start verification' });
    }
  });

  app.post('/api/auth/verify-email', authLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const { token } = req.body || {};
      const updated = userAuthService.verifyEmail(user.id, String(token || ''));
      res.json({ verified: true, user: updated, bundle: userProfileSystemService.getFullProfileBundle(user.id) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Email verification failed' });
    }
  });

  app.post('/api/auth/forgot-password', authLimit, (req, res) => {
    const ip = extractClientIp(req);
    const { email } = req.body || {};
    const out = userAuthService.requestPasswordReset(String(email || ''), ip);
    res.json(out);
  });

  app.post('/api/auth/change-password', authLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const { currentPassword, newPassword } = req.body || {};
      userAuthService.changePassword(user.id, String(currentPassword || ''), String(newPassword || ''), extractClientIp(req));
      res.json({ updated: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to change password' });
    }
  });

  app.post('/api/auth/change-email', authLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const { newEmail, currentPassword } = req.body || {};
      const updated = userAuthService.changeEmail(user.id, String(newEmail || ''), String(currentPassword || ''), extractClientIp(req));
      res.json({ updated: true, user: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to change email' });
    }
  });

  app.get('/api/auth/sessions', requireUser, (req, res) => {
    const authReq = req as express.Request & { authUser: { id: string }; authSessionId: string | null };
    res.json({ sessions: userAuthService.listUserSessions(authReq.authUser.id, authReq.authSessionId) });
  });

  app.delete('/api/auth/sessions/:sessionId', requireUser, (req, res) => {
    const authReq = req as express.Request & { authUser: { id: string }; authSessionId: string | null };
    const revoked = userAuthService.revokeSessionById(authReq.authUser.id, req.params.sessionId);
    res.json({ revoked, sessions: userAuthService.listUserSessions(authReq.authUser.id, authReq.authSessionId) });
  });

  app.post('/api/auth/sessions/revoke-others', requireUser, (req, res) => {
    const authReq = req as express.Request & { authUser: { id: string }; authSessionId: string | null };
    const count = userAuthService.revokeOtherSessions(authReq.authUser.id, authReq.authSessionId);
    res.json({ revokedCount: count, sessions: userAuthService.listUserSessions(authReq.authUser.id, authReq.authSessionId) });
  });

  app.delete('/api/auth/account', authLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const { password } = req.body || {};
      userAuthService.deleteAccount(user.id, String(password || ''));
      clearPersistentSessionCookie(res);
      res.json({ deleted: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to delete account' });
    }
  });

  // =========================================================================
  // USER PROFILE, AVATAR & PREFERENCES
  // =========================================================================
  app.get('/api/profile/bundle', requireUser, (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    const bundle = userProfileSystemService.getFullProfileBundle(user.id);
    if (!bundle) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    res.json(bundle);
  });

  app.put('/api/profile/details', requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const bundle = userProfileSystemService.updateProfileDetails(user.id, req.body || {}, extractClientIp(req));
      res.json(bundle);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update profile' });
    }
  });

  app.post('/api/profile/avatar', uploadLimit, express.json({ limit: '3mb' }), requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const { dataUrl } = req.body || {};
      const avatarUrl = userProfileSystemService.saveAvatarBase64(user.id, String(dataUrl || ''), extractClientIp(req));
      res.json({ avatarUrl, bundle: userProfileSystemService.getFullProfileBundle(user.id) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Avatar upload failed' });
    }
  });

  app.get('/api/uploads/avatars/:filename', (req, res) => {
    const filePath = userProfileSystemService.resolveAvatarFilePath(req.params.filename);
    if (!filePath) {
      res.status(404).json({ error: 'Avatar not found' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(filePath);
  });

  app.put('/api/profile/preferences', requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const bundle = userProfileSystemService.updatePreferences(user.id, req.body || {});
      res.json(bundle);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save preferences' });
    }
  });

  app.get('/api/users/:username/public', (req, res) => {
    const resolved = userAuthService.getUserFromRequest(req);
    const viewerId = resolved && !resolved.user.isAdmin ? resolved.user.id : undefined;
    const profile = userProfileSystemService.getPublicProfileByUsername(req.params.username, viewerId);
    if (!profile) {
      res.status(404).json({ error: 'User profile not found' });
      return;
    }
    res.json(profile);
  });

  // =========================================================================
  // FOOTBALL FOLLOWS, PERSONAL DASHBOARD & PERSONALIZED FEED
  // =========================================================================
  app.post('/api/preferences/follows', requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const out = userProfileSystemService.toggleFollowEntity(user.id, req.body || {}, extractClientIp(req));
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update follow' });
    }
  });

  app.post('/api/saved-articles', requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const out = userProfileSystemService.toggleSavedArticle(user.id, req.body || {}, extractClientIp(req));
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save article' });
    }
  });

  app.post('/api/activity/view', requireUser, (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    const { entityType, entityId, title } = req.body || {};
    if (entityType && entityId) {
      userProfileSystemService.recordRecentlyViewed(
        user.id,
        String(entityType),
        String(entityId),
        String(title || entityId),
        extractClientIp(req)
      );
    }
    res.json({ ok: true });
  });

  app.get('/api/dashboard/personal', requireUser, async (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    const dashboard = await userProfileSystemService.getPersonalDashboardAndFeed(user.id);
    if (!dashboard) {
      res.status(404).json({ error: 'Dashboard unavailable' });
      return;
    }
    res.json(dashboard);
  });

  app.get('/api/feed/personalized', async (req, res) => {
    const resolved = userAuthService.getUserFromRequest(req);
    if (!resolved || resolved.user.isAdmin) {
      res.json({ personalized: false, matches: [], news: [], transfers: [] });
      return;
    }
    const dash = await userProfileSystemService.getPersonalDashboardAndFeed(resolved.user.id);
    res.json({ personalized: true, ...(dash?.personalizedFeed || { matches: [], news: [], transfers: [] }) });
  });

  // =========================================================================
  // GRANULAR NOTIFICATION CENTER (13 EVENT TYPES + INBOX)
  // =========================================================================
  app.get('/api/notifications/inbox', requireUser, (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
    res.json(userProfileSystemService.getNotificationsInbox(user.id, filter));
  });

  app.put('/api/notifications/preferences', requireUser, (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    const updated = userProfileSystemService.updateNotificationPreferences(user.id, req.body || {});
    res.json({ preferences: updated });
  });

  app.post('/api/notifications/:id/read', requireUser, (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    userProfileSystemService.markNotificationRead(user.id, req.params.id);
    res.json(userProfileSystemService.getNotificationsInbox(user.id, 'all'));
  });

  app.post('/api/notifications/mark-all-read', requireUser, (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    userProfileSystemService.markAllNotificationsRead(user.id);
    res.json(userProfileSystemService.getNotificationsInbox(user.id, 'all'));
  });

  app.post('/api/notifications/test', requireUser, (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    const item = userProfileSystemService.createNotification(
      user.id,
      'goal',
      'Goal Alert Test · 89\' Winner!',
      'Your GoalLive instant notifications, sound profile, and schedule settings are working smoothly.',
      undefined,
      '/notifications'
    );
    res.status(201).json({ notification: item, inbox: userProfileSystemService.getNotificationsInbox(user.id, 'all') });
  });

  // =========================================================================
  // COMMUNITY: MATCH COMMENTS, REPLIES, REPORTS & BLOCKING
  // =========================================================================
  app.get('/api/matches/:matchId/comments', (req, res) => {
    const resolved = userAuthService.getUserFromRequest(req);
    const viewerId = resolved && !resolved.user.isAdmin ? resolved.user.id : undefined;
    res.json({ comments: userProfileSystemService.listMatchComments(req.params.matchId, viewerId) });
  });

  app.post('/api/matches/:matchId/comments', communityLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const { body, parentId } = req.body || {};
      const comments = userProfileSystemService.postMatchComment(
        user.id,
        req.params.matchId,
        String(body || ''),
        parentId ? String(parentId) : null,
        extractClientIp(req)
      );
      res.status(201).json({ comments });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to post comment' });
    }
  });

  app.post('/api/comments/:commentId/like', communityLimit, requireUser, (req, res) => {
    const likesCount = userProfileSystemService.likeComment(req.params.commentId);
    res.json({ likesCount });
  });

  app.delete('/api/comments/:commentId', requireUser, (req, res) => {
    const user = (req as express.Request & { authUser: { id: string } }).authUser;
    const deleted = userProfileSystemService.deleteOwnComment(user.id, req.params.commentId);
    res.json({ deleted });
  });

  app.post('/api/comments/:commentId/report', communityLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const { reason, details } = req.body || {};
      res.status(201).json(userProfileSystemService.reportComment(user.id, req.params.commentId, String(reason || ''), String(details || '')));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to submit report' });
    }
  });

  app.post('/api/users/block', communityLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const { targetUserId, block = true, reason = '' } = req.body || {};
      const blockedUsers = userProfileSystemService.blockOrUnblockUser(user.id, String(targetUserId || ''), Boolean(block), String(reason || ''));
      res.json({ blockedUsers });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update block list' });
    }
  });

  // =========================================================================
  // SERVER-AUTHORITATIVE GAMIFICATION
  // =========================================================================
  app.get('/api/gamification/overview', (req, res) => {
    const resolved = userAuthService.getUserFromRequest(req);
    const uid = resolved && !resolved.user.isAdmin ? resolved.user.id : undefined;
    res.json(userProfileSystemService.getGamificationOverview(uid));
  });

  app.post('/api/gamification/checkin', authLimit, requireUser, (req, res) => {
    try {
      const user = (req as express.Request & { authUser: { id: string } }).authUser;
      const result = userProfileSystemService.claimDailyCheckin(user.id, extractClientIp(req));
      res.json({ ...result, overview: userProfileSystemService.getGamificationOverview(user.id) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Check-in failed' });
    }
  });

  // =========================================================================
  // ADMIN USER MANAGEMENT & MODERATION (STRICTLY SAFE — NO PASSWORDS/TOKENS)
  // =========================================================================
  app.get('/api/admin/users/overview', requireAdminAuth, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    res.json(userProfileSystemService.getAdminUsersOverview(q, status));
  });

  app.get('/api/admin/users/:userId', requireAdminAuth, (req, res) => {
    const bundle = userProfileSystemService.getFullProfileBundle(req.params.userId);
    if (!bundle) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json(bundle);
  });

  app.put('/api/admin/users/:userId/status', requireAdminAuth, (req, res) => {
    try {
      const admin = getAdminSessionInfo(req.headers.authorization);
      const { status, reason } = req.body || {};
      const updated = userProfileSystemService.adminUpdateUserStatus(
        req.params.userId,
        status,
        String(reason || ''),
        admin?.email || 'admin'
      );
      res.json({ updated: true, bundle: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update status' });
    }
  });

  app.put('/api/admin/users/:userId/subscription', requireAdminAuth, (req, res) => {
    try {
      const admin = getAdminSessionInfo(req.headers.authorization);
      const { tier } = req.body || {};
      const updated = userProfileSystemService.adminUpdateSubscription(req.params.userId, tier, admin?.email || 'admin');
      res.json({ updated: true, bundle: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update subscription' });
    }
  });

  app.post('/api/admin/reports/:reportId/moderate', requireAdminAuth, (req, res) => {
    try {
      const admin = getAdminSessionInfo(req.headers.authorization);
      const { action } = req.body || {};
      res.json(userProfileSystemService.adminModerateReport(req.params.reportId, action, admin?.email || 'admin'));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to moderate report' });
    }
  });

  // =========================================================================
  // API DOCUMENTATION & SCHEMA METADATA ENDPOINT
  // =========================================================================
  app.get('/api/docs/user-system', (_req, res) => {
    res.json({
      service: 'GoalLive Cross-Platform User Profile & Account Management API',
      platforms: ['Web (React/Vite)', 'PWA', 'Android APK (Capacitor)', 'iOS'],
      database: 'SQLite (Normalized 18-table relational schema)',
      migrations: getAppliedMigrations(),
      endpoints: {
        auth: [
          'POST /api/auth/signup',
          'POST /api/auth/login',
          'POST /api/auth/google',
          'POST /api/auth/logout',
          'GET /api/auth/me',
          'POST /api/auth/request-verification',
          'POST /api/auth/verify-email',
          'POST /api/auth/forgot-password',
          'POST /api/auth/reset-password',
          'POST /api/auth/change-password',
          'POST /api/auth/change-email',
          'GET /api/auth/sessions',
          'DELETE /api/auth/sessions/:sessionId',
          'POST /api/auth/sessions/revoke-others',
          'DELETE /api/auth/account',
        ],
        profileAndFollows: [
          'GET /api/profile/bundle',
          'PUT /api/profile/details',
          'POST /api/profile/avatar',
          'PUT /api/profile/preferences',
          'GET /api/users/:username/public',
          'POST /api/preferences/follows',
          'POST /api/saved-articles',
          'POST /api/activity/view',
          'GET /api/dashboard/personal',
          'GET /api/feed/personalized',
        ],
        notifications: [
          'GET /api/notifications/inbox',
          'PUT /api/notifications/preferences',
          'POST /api/notifications/:id/read',
          'POST /api/notifications/mark-all-read',
          'POST /api/notifications/test',
        ],
        communityAndGamification: [
          'GET /api/matches/:matchId/comments',
          'POST /api/matches/:matchId/comments',
          'POST /api/comments/:commentId/like',
          'DELETE /api/comments/:commentId',
          'POST /api/comments/:commentId/report',
          'POST /api/users/block',
          'GET /api/gamification/overview',
          'POST /api/gamification/checkin',
        ],
        admin: [
          'GET /api/admin/users/overview',
          'GET /api/admin/users/:userId',
          'PUT /api/admin/users/:userId/status',
          'PUT /api/admin/users/:userId/subscription',
          'POST /api/admin/reports/:reportId/moderate',
        ],
      },
    });
  });

  // Helper reference so linter knows extractAuthTokenFromRequest is exported cleanly
  void extractAuthTokenFromRequest;
}
