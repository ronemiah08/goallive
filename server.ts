import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createServer as createViteServer } from 'vite';
import { consensusEngine } from './src/services/consensusEngine.ts';
import { streamHealthProber } from './src/services/streamHealthProber.ts';
import { realtimeScheduler } from './src/workers/realtimeScheduler.ts';
import { appReleaseService } from './server/appReleaseService.ts';
import {
  BRAND_ASSET_SLOTS,
  brandIdentityService,
  type BrandAssetSlot,
} from './server/brandIdentityService.ts';
import { footballSourcesService, type FootballSourceId } from './server/footballSourcesService.ts';
import { goalLiveService } from './server/goalliveService.ts';
import { ballTrackingService, type TrackerEventType } from './server/ballTrackingService.ts';
import { agentSwarmService } from './server/agentSwarmService.ts';
import { sourceIntelligenceService } from './server/sourceIntelligenceService.ts';
import { TIMEZONE_PRESETS, isValidTimeZone, timezoneService } from './server/timezoneService.ts';
import { channelAggregator } from './server/iptv/channelAggregator.ts';
import { getIptvOrgMetadata } from './server/iptv/sourceParsers.ts';
import { iptvService } from './server/iptvService.ts';
import {
  assertSafePublicHttpUrl,
  bootstrapAdminPasscode,
  changeAdminPasscode,
  extractClientIp,
  getAdminAuthStatus,
  getAdminSessionInfo,
  isValidAdminToken,
  revokeAdminToken,
  verifyAdminCredentials,
} from './server/security.ts';
import { editorialService } from './server/editorialService.ts';
import { adsService } from './server/adsService.ts';
import { siteSettingsService } from './server/siteSettingsService.ts';
import { trackingService } from './server/trackingService.ts';
import { mountUserAccountRoutes } from './server/userAccountRoutes.ts';
import { matchTvAssignmentService } from './server/matchTvAssignmentService.ts';
import {
  clearPersistentSessionCookie,
  extractAuthTokenFromRequest,
  setPersistentSessionCookie,
  userAuthService,
} from './server/userAuthService.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Android Digital Asset Links & Apple Universal Links
app.get('/.well-known/assetlinks.json', (_req, res) => {
  const fp =
    siteSettingsService.getSettings().androidSha256Fingerprint ||
    process.env.ANDROID_SHA256_FINGERPRINT ||
    '00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00';
  res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'com.goallive.app',
        sha256_cert_fingerprints: [fp],
      },
    },
  ]);
});

app.get('/.well-known/apple-app-site-association', (_req, res) => {
  const teamId = siteSettingsService.getSettings().appleTeamId || process.env.APPLE_TEAM_ID || 'TEAMID0000';
  res.type('application/json').json({
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.com.goallive.app`],
          components: [{ '/': '/*' }],
        },
      ],
    },
    webcredentials: {
      apps: [`${teamId}.com.goallive.app`],
    },
  });
});

// Public Site Settings & Feature Controls
app.get('/api/site/settings', (_req, res) => {
  res.json(siteSettingsService.getPublicSettings());
});

// Public Desktop Ad Placements (Home Right 20% + Match Detail Right 30%)
app.get('/api/ads', (_req, res) => {
  res.json(adsService.getPublicAds());
});

// Brand Identity, Weekly Rotation & Dynamic Icon/Asset Routes
function sendBrandPayload(
  res: express.Response,
  payload: { filePath?: string; svg?: string; contentType: string }
) {
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.type(payload.contentType);
  if (payload.filePath) {
    res.sendFile(payload.filePath);
    return;
  }
  res.send(payload.svg || '');
}

app.get('/api/brand/public', (_req, res) => {
  res.json(brandIdentityService.getPublicBrandState());
});

app.get('/api/brand/active/:slot', (req, res) => {
  try {
    const slot = req.params.slot as BrandAssetSlot;
    if (!BRAND_ASSET_SLOTS.includes(slot)) {
      res.status(404).json({ error: 'Unknown brand slot' });
      return;
    }
    sendBrandPayload(res, brandIdentityService.resolveAssetPayload('active', slot));
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Asset not found' });
  }
});

app.get('/api/brand/assets/:conceptId/:slot', (req, res) => {
  try {
    const slot = req.params.slot as BrandAssetSlot;
    if (!BRAND_ASSET_SLOTS.includes(slot)) {
      res.status(404).json({ error: 'Unknown brand slot' });
      return;
    }
    sendBrandPayload(res, brandIdentityService.resolveAssetPayload(req.params.conceptId, slot));
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Asset not found' });
  }
});

app.get('/icon.svg', (_req, res) => {
  try {
    sendBrandPayload(res, brandIdentityService.resolveAssetPayload('active', 'favicon'));
  } catch {
    res.status(404).end();
  }
});

app.get('/favicon.ico', (_req, res, next) => {
  try {
    const payload = brandIdentityService.resolveAssetPayload('active', 'favicon');
    if (payload.filePath || payload.svg) {
      sendBrandPayload(res, payload);
      return;
    }
  } catch {
    // Fall through to static fallback
  }
  next();
});

// Safe allowlisted Store & Mobile Packaging Kit downloads
const STORE_KIT_FILES: Record<string, string> = {
  'play-store-metadata.json': 'store-kits/play-store-metadata.json',
  'apple-app-store-metadata.json': 'store-kits/apple-app-store-metadata.json',
  'capacitor.config.ts': 'capacitor.config.ts',
  'AndroidManifest.xml': 'android/app/src/main/AndroidManifest.xml',
  'Info.plist': 'ios/App/App/Info.plist',
  'PrivacyInfo.xcprivacy': 'ios/App/App/PrivacyInfo.xcprivacy',
};

app.get('/api/store-kit/download/:name', (req, res) => {
  const relPath = STORE_KIT_FILES[req.params.name];
  if (!relPath) {
    res.status(404).json({ error: 'Unknown store kit artifact' });
    return;
  }
  const absPath = path.resolve(process.cwd(), relPath);
  if (!fs.existsSync(absPath)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.download(absPath, req.params.name);
});

// Mobile App & APK Download Routes
app.get('/api/app/release', (_req, res) => {
  res.json(appReleaseService.getPublicReleaseInfo());
});

app.get('/api/app/download/goallive.apk', async (_req, res) => {
  const info = appReleaseService.getPublicReleaseInfo();
  const hostedPath = appReleaseService.getHostedApkPath();
  if (hostedPath) {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.download(hostedPath, `GoalLive-v${info.version}.apk`);
    return;
  }
  const raw = appReleaseService.getRawConfig();
  if (raw.apkMirrorUrl) {
    try {
      const safe = await assertSafePublicHttpUrl(raw.apkMirrorUrl);
      res.redirect(302, safe.toString());
      return;
    } catch {
      res.status(400).json({ error: 'Configured APK mirror URL is invalid' });
      return;
    }
  }
  res.status(404).json({ error: 'No APK binary has been uploaded or linked yet by Admin.' });
});

app.get('/api/app/download/android-apk-kit.zip', async (_req, res) => {
  try {
    const info = appReleaseService.getPublicReleaseInfo();
    const zipPath = await appReleaseService.buildAndroidKitZip();
    res.download(zipPath, `GoalLive-Android-APK-Kit-v${info.version}.zip`);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to package Android kit' });
  }
});

// Timezone & Country Date Resolution
app.get('/api/timezone/resolve', (req, res) => {
  res.json(timezoneService.resolveForRequest(req));
});

// Football & Matchday APIs
app.get('/api/home', async (req, res) => {
  try {
    const resolved = timezoneService.resolveForRequest(req);
    const bundle = await goalLiveService.getHomeBundle(resolved.effectiveTimezone);
    res.json(bundle);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load matchday feed' });
  }
});

app.get('/api/matches', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const league = typeof req.query.league === 'string' ? req.query.league : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const date = typeof req.query.date === 'string' ? req.query.date : undefined;
  const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined;
  const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : undefined;
  const resolved = timezoneService.resolveForRequest(req);
  await goalLiveService.ensureInitialSyncReady(3500).catch(() => {});
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    await goalLiveService.ensureDateSynced(date).catch(() => {});
  }
  res.json({
    timeZone: resolved.effectiveTimezone,
    matches: goalLiveService.getMatches({
      status,
      league,
      q,
      date,
      fromDate,
      toDate,
      limit,
      timeZone: resolved.effectiveTimezone,
    }),
  });
});

app.get('/api/realtime/health', (_req, res) => {
  const football = goalLiveService.getRealtimeHealth();
  const tvOverview = channelAggregator.getAdminOverview();
  res.json({
    ...football,
    iptv: {
      totalChannels: tvOverview.totalUnifiedChannels,
      totalSources: tvOverview.totalRawSources,
      healthySources: tvOverview.healthBreakdown.healthy,
      repositories: tvOverview.repositories.map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        channelCount: r.channelCount,
        sourceCount: r.sourceCount,
        lastSynced: r.lastSynced,
      })),
    },
  });
});

app.get('/api/matches/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  await goalLiveService.ensureInitialSyncReady(2500).catch(() => {});
  if (res.writableEnded) return;

  const matchIdFilter = typeof req.query.matchId === 'string' ? req.query.matchId : null;

  const sendEvent = (eventName: string, data: unknown) => {
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Client disconnected
    }
  };

  // Send immediate live snapshot upon connection
  const initialLive = goalLiveService.getMatches({ status: 'live', limit: 40 });
  const targetMatch = matchIdFilter
    ? goalLiveService.getRawMatchById(matchIdFilter) || null
    : null;

  sendEvent('snapshot', {
    timestamp: new Date().toISOString(),
    liveCount: initialLive.length,
    liveMatches: initialLive,
    targetMatch,
    recentEvents: goalLiveService.getRecentLiveEvents().slice(0, 10),
  });

  const onLiveUpdate = (payload: any) => {
    const filteredEvents = matchIdFilter
      ? (payload.events || []).filter((e: any) => e.matchId === matchIdFilter || (targetMatch && e.matchId === targetMatch.id))
      : payload.events || [];
    const updatedTarget = matchIdFilter
      ? goalLiveService.getRawMatchById(matchIdFilter) || null
      : null;

    sendEvent('update', {
      timestamp: payload.timestamp,
      liveCount: payload.liveCount,
      liveMatches: payload.liveMatches,
      targetMatch: updatedTarget,
      events: filteredEvents,
      sourcesActive: payload.sourcesActive,
    });
  };

  goalLiveService.liveEvents.on('live-update', onLiveUpdate);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      // Ignore write error on closing socket
    }
  }, 20_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    goalLiveService.liveEvents.off('live-update', onLiveUpdate);
  });
});

app.get('/api/football/sources-catalog', (_req, res) => {
  const sources = footballSourcesService.getSources().map(({ apiKey: _k, ...rest }) => ({
    ...rest,
    hasKey: Boolean(_k),
  }));
  res.json({
    sources,
    directory: footballSourcesService.getDirectory(),
    highlightsCount: footballSourcesService.getHighlights().length,
  });
});

app.get('/api/matches/:id', async (req, res) => {
  const data = await goalLiveService.getMatchById(req.params.id);
  if (!data) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  res.json(data);
});

app.get('/api/leagues', (_req, res) => {
  res.json({ leagues: goalLiveService.getLeagues() });
});

app.get('/api/leagues/:slug', async (req, res) => {
  const season = typeof req.query.season === 'string' ? req.query.season : undefined;
  const detail = await goalLiveService.getLeagueDetail(req.params.slug, season);
  res.json(detail);
});

app.get('/api/standings', async (req, res) => {
  const league = typeof req.query.league === 'string' ? req.query.league : 'premier-league';
  const season = typeof req.query.season === 'string' ? req.query.season : undefined;
  const rows = await goalLiveService.getStandings(league, season);
  res.json({
    league,
    season: season || 'current',
    availableSeasons: [
      { value: 'current', label: 'Current (2026/27)' },
      { value: '2025', label: '2025/26' },
      { value: '2024', label: '2024/25' },
      { value: '2023', label: '2023/24' },
      { value: '2022', label: '2022/23' },
    ],
    rows,
  });
});

app.get('/api/teams', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  res.json({ teams: goalLiveService.getTeams(q) });
});

app.get('/api/teams/:id', async (req, res) => {
  const season = typeof req.query.season === 'string' ? req.query.season : undefined;
  const detail = await goalLiveService.getTeamById(req.params.id, season);
  if (!detail) {
    res.status(404).json({ error: 'Club not found' });
    return;
  }
  res.json(detail);
});

app.get('/api/players', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  res.json({ players: goalLiveService.getPlayers(q) });
});

app.get('/api/players/:id', (req, res) => {
  const player = goalLiveService.getPlayerById(req.params.id);
  if (!player) {
    res.status(404).json({ error: 'Player not found' });
    return;
  }
  res.json({ player });
});

app.get('/api/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const data = goalLiveService.searchAll(q);
  res.json(data);
});

// Editorial News, Transfers, Team of the Week, Tactical Match Center, Polls, EPG, Watch Party, Brackets & Comparison
app.get('/api/editorial/hub', (_req, res) => {
  const hub = editorialService.getHub();
  res.json({
    ...hub,
    highlights: footballSourcesService.getHighlights().slice(0, 12),
  });
});

app.get('/api/matches/:id/tactical', async (req, res) => {
  const detail = await goalLiveService.getMatchById(req.params.id);
  if (!detail?.match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const pack = editorialService.getTacticalPack(detail.match, detail.table || []);
  res.json(pack);
});

app.get('/api/matches/:id/tracker', async (req, res) => {
  await goalLiveService.ensureInitialSyncReady();
  const frame = await ballTrackingService.getFrame(req.params.id);
  if (!frame) {
    res.status(404).json({ error: 'Match not found for tracker' });
    return;
  }
  res.json({ frame });
});

app.get('/api/matches/:id/tracker/stream', async (req, res) => {
  const matchId = req.params.id;
  await goalLiveService.ensureInitialSyncReady();
  const initialFrame = await ballTrackingService.getFrame(matchId);
  if (!initialFrame) {
    res.status(404).json({ error: 'Match not found for tracker stream' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  ballTrackingService.addViewer(matchId);
  let closed = false;

  const pushFrame = async () => {
    if (closed) return;
    try {
      const frame = await ballTrackingService.getFrame(matchId);
      if (frame && !closed) {
        res.write(`data: ${JSON.stringify({ frame })}\n\n`);
      }
    } catch {
      // Keep SSE connection healthy across transient ticks
    }
  };

  res.write(`data: ${JSON.stringify({ frame: initialFrame })}\n\n`);

  const tickMs = Math.max(1000, Math.min(10000, ballTrackingService.getConfig().tickIntervalMs || 1000));
  const timer = setInterval(() => {
    void pushFrame();
  }, tickMs);

  const keepAlive = setInterval(() => {
    if (!closed) {
      res.write(': keepalive\n\n');
    }
  }, 20_000);

  req.on('close', () => {
    closed = true;
    clearInterval(timer);
    clearInterval(keepAlive);
    ballTrackingService.removeViewer(matchId);
  });
});

app.get('/api/sources/speed-rank', (_req, res) => {
  res.json(sourceIntelligenceService.getSummary());
});

app.post('/api/matches/:id/poll', (req, res) => {
  const { pick, exactScore } = req.body || {};
  const validPick = pick === 'home' || pick === 'draw' || pick === 'away' ? pick : undefined;
  const scoreStr = typeof exactScore === 'string' ? exactScore.trim() : undefined;
  if (!validPick && !scoreStr) {
    res.status(400).json({ error: 'Provide pick (home/draw/away) or exactScore (e.g. 2-1)' });
    return;
  }
  const poll = editorialService.votePoll(req.params.id, validPick, scoreStr);
  res.json({ poll });
});

app.get('/api/tv/epg', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const tv = iptvService.queryChannels({ category, limit: 24 });
  res.json(editorialService.buildEpgGuide(tv.channels));
});

app.get('/api/tv/watch-party/:channelId', (req, res) => {
  res.json({ messages: editorialService.getWatchPartyMessages(req.params.channelId) });
});

app.post('/api/tv/watch-party/:channelId', (req, res) => {
  const { author, text, reaction } = req.body || {};
  if (!text && !reaction) {
    res.status(400).json({ error: 'Message text or reaction is required' });
    return;
  }
  const msg = editorialService.addWatchPartyMessage(
    req.params.channelId,
    typeof author === 'string' ? author : 'Fan',
    typeof text === 'string' ? text : '',
    typeof reaction === 'string' ? reaction : undefined
  );
  res.status(201).json({ message: msg, messages: editorialService.getWatchPartyMessages(req.params.channelId) });
});

app.get('/api/compare/players', (_req, res) => {
  res.json({ players: editorialService.getComparisonPlayers() });
});

app.get('/api/competitions/:slug/bracket', async (req, res) => {
  const seasonParam = typeof req.query.season === 'string' ? Number(req.query.season) : undefined;
  const validSeason = seasonParam && Number.isFinite(seasonParam) && seasonParam >= 2018 && seasonParam <= 2027 ? seasonParam : undefined;
  const realBracket = await footballSourcesService.fetchRealKnockoutBracket(req.params.slug, validSeason);
  res.json(realBracket);
});

// Live TV & Multi-Source IPTV APIs
app.get('/api/tv/metadata', (_req, res) => {
  const meta = getIptvOrgMetadata();
  const sample = iptvService.queryChannels({ limit: 1 });
  res.json({
    categories: meta.categories,
    countries: meta.countries,
    syncedAt: meta.syncedAt,
    totalChannels: sample.total,
    availableCategories: sample.categories,
  });
});

app.get('/api/tv/countries', async (_req, res) => {
  try {
    const catalog = await channelAggregator.getWorldCountriesCatalog();
    res.json(catalog);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load world countries' });
  }
});

app.get('/api/tv/channels', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const country = typeof req.query.country === 'string' ? req.query.country : undefined;
  const pack = typeof req.query.pack === 'string' ? req.query.pack : undefined;
  const letter = typeof req.query.letter === 'string' ? req.query.letter : undefined;
  const sort =
    req.query.sort === 'az' || req.query.sort === 'za' || req.query.sort === 'health'
      ? req.query.sort
      : undefined;
  const hlsOnly = req.query.hlsOnly === 'true';
  const limit = req.query.limit ? Number(req.query.limit) : 60;
  const offset = req.query.offset ? Number(req.query.offset) : 0;
  res.json(iptvService.queryChannels({ q, category, country, pack, letter, sort, hlsOnly, limit, offset }));
});

app.get('/api/tv/channels/:id', (req, res) => {
  const ch = iptvService.getChannelById(req.params.id);
  if (!ch) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json({ channel: ch });
});

app.post('/api/tv/channels/:id/session', async (req, res) => {
  const forceRecheck = req.body?.forceRecheck === true;
  const channelName = typeof req.body?.channelName === 'string' ? req.body.channelName : undefined;
  const session = await channelAggregator.startPlaybackSession(req.params.id, { forceRecheck, channelName });
  if (!session) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json(session);
});

app.post('/api/tv/channels/:id/select-source', async (req, res) => {
  const { sourceId, channelName } = req.body || {};
  if (typeof sourceId !== 'string' || !sourceId.trim()) {
    res.status(400).json({ error: 'sourceId is required' });
    return;
  }
  const session = await channelAggregator.selectPlaybackSource(
    req.params.id,
    sourceId.trim(),
    typeof channelName === 'string' ? channelName : undefined
  );
  if (!session) {
    res.status(404).json({ error: 'Channel or server source not found' });
    return;
  }
  res.json(session);
});

app.post('/api/tv/channels/:id/failover', async (req, res) => {
  const { failedSourceId, reason, excludeSourceIds, channelName } = req.body || {};
  const allowedReasons = ['fatal_error', 'segment_error', 'timeout', 'buffering', 'manual_next'] as const;
  const safeReason = allowedReasons.includes(reason) ? reason : 'fatal_error';
  const safeExcludes = Array.isArray(excludeSourceIds)
    ? excludeSourceIds.filter((x): x is string => typeof x === 'string').slice(0, 50)
    : [];

  const next = await channelAggregator.failoverPlayback({
    channelId: req.params.id,
    channelName: typeof channelName === 'string' ? channelName : undefined,
    failedSourceId: typeof failedSourceId === 'string' ? failedSourceId : undefined,
    reason: safeReason,
    excludeSourceIds: safeExcludes,
  });
  if (!next) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json(next);
});

app.post('/api/tv/channels/:id/telemetry', (req, res) => {
  const { sourceId, event, startupMs, resolution, bandwidthBps } = req.body || {};
  if (typeof sourceId !== 'string' || (event !== 'playback_started' && event !== 'buffering_event')) {
    res.status(400).json({ error: 'Invalid telemetry payload' });
    return;
  }
  channelAggregator.reportTelemetry({
    channelId: req.params.id,
    sourceId,
    event,
    startupMs: typeof startupMs === 'number' ? startupMs : undefined,
    resolution: typeof resolution === 'string' ? resolution.slice(0, 24) : undefined,
    bandwidthBps: typeof bandwidthBps === 'number' ? bandwidthBps : undefined,
  });
  res.json({ recorded: true });
});

app.post('/api/tv/sync-jiotv', async (_req, res) => {
  const pack = await iptvService.syncJioTv();
  res.json({ pack });
});

app.post('/api/tv/sync-all', async (_req, res) => {
  const packs = await iptvService.syncAllRemotePacks();
  res.json({ packs });
});

app.post('/api/tv/sync/:packId', async (req, res) => {
  const { packId } = req.params;
  if (packId === 'jiotv') {
    const pack = await iptvService.syncJioTv();
    res.json({ pack });
    return;
  }
  const pack = await iptvService.syncRemotePack(packId);
  if (!pack) {
    res.status(404).json({ error: 'Remote playlist pack not found' });
    return;
  }
  res.json({ pack });
});

app.post('/api/tv/check/:id', async (req, res) => {
  const ch = await iptvService.checkChannelStatus(req.params.id);
  if (!ch) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json({ channel: ch });
});

app.post('/api/tv/import-url', requireAdmin, async (req, res) => {
  try {
    const { url, label } = req.body || {};
    if (typeof url !== 'string' || !url.trim()) {
      res.status(400).json({ error: 'Valid playlist URL is required' });
      return;
    }
    const result = await iptvService.importPlaylistUrl(url, typeof label === 'string' ? label : undefined);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to import playlist URL' });
  }
});

app.post('/api/tv/channels', requireAdmin, async (req, res) => {
  try {
    const { name, stream_url, backup_urls, logo, country, group, category, is_uhd } = req.body || {};
    if (typeof name !== 'string' || typeof stream_url !== 'string') {
      res.status(400).json({ error: 'Channel name and stream_url are required' });
      return;
    }
    const channel = await channelAggregator.addSingleChannel({
      name,
      stream_url,
      backup_urls: Array.isArray(backup_urls) ? backup_urls : undefined,
      logo: typeof logo === 'string' ? logo : undefined,
      country: typeof country === 'string' ? country : undefined,
      group: typeof group === 'string' ? group : undefined,
      category,
      is_uhd: typeof is_uhd === 'boolean' ? is_uhd : undefined,
    });
    res.status(201).json({ channel });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add channel' });
  }
});

app.delete('/api/tv/channels/:id', requireAdmin, (req, res) => {
  const ok = iptvService.removeChannel(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json({ removed: true });
});

const PROXY_UA_PROFILES: Record<string, string> = {
  chrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  exo: 'ExoPlayerLib/2.19.1 (Linux;Android 14) ExoPlayerLib/2.19.1',
  vlc: 'VLC/3.0.18 LibVLC/3.0.18',
};

interface GeoProfileConfig {
  ip: string;
  acceptLanguage: string;
  countryCode: string;
}

const GEO_UNBLOCK_PROFILES: Record<string, GeoProfileConfig> = {
  MENA: { ip: '94.200.145.12', acceptLanguage: 'ar-AE,ar;q=0.9,en-US;q=0.8,en;q=0.7', countryCode: 'AE' },
  AE: { ip: '94.200.145.12', acceptLanguage: 'ar-AE,ar;q=0.9,en;q=0.8', countryCode: 'AE' },
  QA: { ip: '37.210.128.10', acceptLanguage: 'ar-QA,ar;q=0.9,en;q=0.8', countryCode: 'QA' },
  SA: { ip: '212.138.64.10', acceptLanguage: 'ar-SA,ar;q=0.9,en;q=0.8', countryCode: 'SA' },
  EG: { ip: '41.33.128.10', acceptLanguage: 'ar-EG,ar;q=0.9,en;q=0.8', countryCode: 'EG' },
  KW: { ip: '37.36.128.10', acceptLanguage: 'ar-KW,ar;q=0.9,en;q=0.8', countryCode: 'KW' },
  OM: { ip: '85.154.128.10', acceptLanguage: 'ar-OM,ar;q=0.9,en;q=0.8', countryCode: 'OM' },
  BH: { ip: '80.95.128.10', acceptLanguage: 'ar-BH,ar;q=0.9,en;q=0.8', countryCode: 'BH' },
  JO: { ip: '176.29.128.10', acceptLanguage: 'ar-JO,ar;q=0.9,en;q=0.8', countryCode: 'JO' },
  MA: { ip: '41.140.128.10', acceptLanguage: 'ar-MA,fr-MA;q=0.9,en;q=0.8', countryCode: 'MA' },
  BD: { ip: '103.108.140.10', acceptLanguage: 'bn-BD,bn;q=0.9,en;q=0.8', countryCode: 'BD' },
  IN: { ip: '49.36.128.10', acceptLanguage: 'en-IN,hi;q=0.9,en;q=0.8', countryCode: 'IN' },
  GB: { ip: '81.2.69.142', acceptLanguage: 'en-GB,en;q=0.9', countryCode: 'GB' },
  US: { ip: '104.16.132.229', acceptLanguage: 'en-US,en;q=0.9', countryCode: 'US' },
  EU: { ip: '185.60.216.35', acceptLanguage: 'en-GB,de;q=0.8,fr;q=0.7', countryCode: 'DE' },
};

// Bounded per-host upstream cookie jar (15-min TTL) so CDN session tokens persist across 10s+ live playlist refreshes
const UPSTREAM_COOKIE_JAR = new Map<string, { cookies: Map<string, string>; expiresAt: number }>();
const COOKIE_JAR_TTL_MS = 15 * 60_000;
const COOKIE_JAR_MAX_HOSTS = 500;

function storeUpstreamCookies(hostname: string, headers: Headers): void {
  const hostKey = hostname.toLowerCase();
  const rawList: string[] = [];
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === 'function') {
    rawList.push(...getSetCookie.call(headers));
  } else {
    const single = headers.get('set-cookie');
    if (single) rawList.push(single);
  }
  if (!rawList.length) return;

  const now = Date.now();
  let bucket = UPSTREAM_COOKIE_JAR.get(hostKey);
  if (!bucket || bucket.expiresAt < now) {
    if (UPSTREAM_COOKIE_JAR.size >= COOKIE_JAR_MAX_HOSTS) {
      const oldestKey = UPSTREAM_COOKIE_JAR.keys().next().value;
      if (oldestKey) UPSTREAM_COOKIE_JAR.delete(oldestKey);
    }
    bucket = { cookies: new Map<string, string>(), expiresAt: now + COOKIE_JAR_TTL_MS };
    UPSTREAM_COOKIE_JAR.set(hostKey, bucket);
  } else {
    bucket.expiresAt = now + COOKIE_JAR_TTL_MS;
  }

  for (const raw of rawList) {
    const pair = raw.split(';')[0]?.trim();
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (name && val && bucket.cookies.size < 30) {
      bucket.cookies.set(name, val);
    }
  }
}

function getUpstreamCookieHeader(hostname: string): string | undefined {
  const bucket = UPSTREAM_COOKIE_JAR.get(hostname.toLowerCase());
  if (!bucket) return undefined;
  if (bucket.expiresAt < Date.now()) {
    UPSTREAM_COOKIE_JAR.delete(hostname.toLowerCase());
    return undefined;
  }
  if (!bucket.cookies.size) return undefined;
  return Array.from(bucket.cookies.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

interface BroadcasterHostHint {
  geo: string;
  referer?: string;
  noReferer?: boolean;
  preferUa?: 'chrome' | 'exo' | 'vlc';
}

function inferBroadcasterHostHint(url: URL): BroadcasterHostHint | null {
  const host = url.hostname.toLowerCase();
  if (host.includes('edgenextcdn.net') || host.includes('shahid.net')) {
    // EdgeNext / MBC / SBC / Al Saudiya reject arbitrary Referer on child chunklists
    return { geo: 'MENA', noReferer: true, preferUa: 'chrome' };
  }
  if (host.includes('mangomolo.com') || host.includes('mgmlcdn.com')) {
    return { geo: 'MENA', preferUa: 'chrome' };
  }
  if (host.includes('streamlock.net') || host.includes('ercdn.net') || host.includes('livemediama.com')) {
    return { geo: 'MENA', preferUa: 'chrome' };
  }
  if (host.includes('getaj.net') || host.includes('aljazeera')) {
    return { geo: 'QA', referer: 'https://www.aljazeera.net/', preferUa: 'chrome' };
  }
  if (host.includes('alarabiya.net') || host.includes('asharq.com')) {
    return { geo: 'SA', preferUa: 'chrome' };
  }
  if (host.includes('skynewsarabia.com')) {
    return { geo: 'AE', preferUa: 'chrome' };
  }
  if (host.includes('alkassdigital.net')) {
    return { geo: 'QA', referer: 'https://www.alkass.net/', preferUa: 'chrome' };
  }
  if (host.includes('itworkscdn.net')) {
    return { geo: 'AE', referer: 'https://maraya.sba.net.ae/', preferUa: 'chrome' };
  }
  if (host.includes('rotana.hibridcdn.net')) {
    return { geo: 'SA', referer: 'https://rotana.net/', preferUa: 'chrome' };
  }
  if (host.includes('starzplayarabia.com')) {
    return { geo: 'AE', referer: 'https://adtv.ae/', preferUa: 'chrome' };
  }
  if (host.includes('kwikmotion.com') || host.includes('alrayyancdn')) {
    return { geo: 'QA', preferUa: 'chrome' };
  }
  if (host.includes('aynaott.com') || host.includes('toffeelive.com') || host.includes('tsports')) {
    return { geo: 'BD', preferUa: 'chrome' };
  }
  if (host.includes('jiotv') || host.includes('jio.com') || host.includes('sonyliv')) {
    return { geo: 'IN', preferUa: 'exo' };
  }
  return null;
}

function buildGeoHeaders(geoKey?: string): Record<string, string> {
  if (!geoKey) return {};
  const prof = GEO_UNBLOCK_PROFILES[geoKey.toUpperCase()];
  if (!prof) return {};
  return {
    'X-Forwarded-For': prof.ip,
    'X-Real-IP': prof.ip,
    'True-Client-IP': prof.ip,
    'Accept-Language': prof.acceptLanguage,
  };
}

function rewriteM3u8Manifest(
  text: string,
  base: string,
  proxyPrefix: string,
  safeReferer?: string,
  uaProfile?: string,
  geoKey?: string,
  safeRelayUrl?: string
): string {
  const refSuffix = safeReferer ? `&referer=${encodeURIComponent(safeReferer)}` : '';
  const uaSuffix = uaProfile && PROXY_UA_PROFILES[uaProfile] ? `&ua=${encodeURIComponent(uaProfile)}` : '';
  const geoSuffix = geoKey && GEO_UNBLOCK_PROFILES[geoKey] ? `&geo=${encodeURIComponent(geoKey)}` : '';
  const relaySuffix = safeRelayUrl ? `&relay=${encodeURIComponent(safeRelayUrl)}` : '';
  const extra = `${refSuffix}${uaSuffix}${geoSuffix}${relaySuffix}`;

  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        if (trimmed.includes('URI="')) {
          return trimmed.replace(/URI="([^"]+)"/g, (_m, uri) => {
            try {
              const abs = new URL(uri, base).toString();
              return `URI="${proxyPrefix}?url=${encodeURIComponent(abs)}${extra}"`;
            } catch {
              return `URI="${uri}"`;
            }
          });
        }
        return line;
      }
      try {
        const abs = new URL(trimmed, base).toString();
        return `${proxyPrefix}?url=${encodeURIComponent(abs)}${extra}`;
      } catch {
        return line;
      }
    })
    .join('\n');
}

// Cache the winning UA/Geo/Referer profile per upstream hostname (30-min TTL) so every subsequent manifest refresh & .ts segment succeeds on Attempt #1 with zero stall!
interface CachedHostProfile {
  uaKey: 'chrome' | 'exo' | 'vlc';
  geoKey?: string;
  referer?: string;
  viaRelay?: boolean;
  expiresAt: number;
}
const HOST_WINNING_PROFILE_CACHE = new Map<string, CachedHostProfile>();
const HOST_PROFILE_TTL_MS = 30 * 60_000;
const HOST_PROFILE_MAX = 600;

function rememberWinningHostProfile(hostname: string, profile: Omit<CachedHostProfile, 'expiresAt'>): void {
  const key = hostname.toLowerCase();
  if (HOST_WINNING_PROFILE_CACHE.size >= HOST_PROFILE_MAX && !HOST_WINNING_PROFILE_CACHE.has(key)) {
    const oldest = HOST_WINNING_PROFILE_CACHE.keys().next().value;
    if (oldest) HOST_WINNING_PROFILE_CACHE.delete(oldest);
  }
  HOST_WINNING_PROFILE_CACHE.set(key, { ...profile, expiresAt: Date.now() + HOST_PROFILE_TTL_MS });
}

function getCachedHostProfile(hostname: string): CachedHostProfile | undefined {
  const key = hostname.toLowerCase();
  const entry = HOST_WINNING_PROFILE_CACHE.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    HOST_WINNING_PROFILE_CACHE.delete(key);
    return undefined;
  }
  return entry;
}

agentSwarmService.registerProxyHooks({
  pruneExpired: () => {
    const now = Date.now();
    let expiredProfiles = 0;
    for (const [k, v] of HOST_WINNING_PROFILE_CACHE.entries()) {
      if (v.expiresAt < now) {
        HOST_WINNING_PROFILE_CACHE.delete(k);
        expiredProfiles++;
      }
    }
    let expiredCookies = 0;
    for (const [k, v] of UPSTREAM_COOKIE_JAR.entries()) {
      if (v.expiresAt < now) {
        UPSTREAM_COOKIE_JAR.delete(k);
        expiredCookies++;
      }
    }
    return { expiredProfiles, expiredCookies };
  },
  flushAll: () => {
    const clearedProfiles = HOST_WINNING_PROFILE_CACHE.size;
    const clearedCookies = UPSTREAM_COOKIE_JAR.size;
    HOST_WINNING_PROFILE_CACHE.clear();
    UPSTREAM_COOKIE_JAR.clear();
    return { clearedProfiles, clearedCookies };
  },
  getStats: () => ({
    hostProfilesCount: HOST_WINNING_PROFILE_CACHE.size,
    cookieHostsCount: UPSTREAM_COOKIE_JAR.size,
  }),
});
goalLiveService.registerMatchCenterHydrators({
  buildTacticalPack: (m, table) => editorialService.getTacticalPack(m, table),
  buildTrackerFrame: (id) => ballTrackingService.getSnapshotFrame(id),
});
agentSwarmService.start();

const MENA_COUNTRY_SET = new Set(['AE', 'QA', 'SA', 'EG', 'KW', 'BH', 'OM', 'JO', 'LB', 'MA', 'DZ', 'TN', 'IQ', 'SY']);

// Safe HTTPS Stream & HLS Manifest Proxy (100% Automatic Backend Geo-Unblock, Per-Host Winning Profile Cache, Cookie Jar persistence, Range/206 support)
const handleStreamProxy: express.RequestHandler = async (req, res) => {
  const proxyPrefix = req.path === '/api/proxy' ? '/api/proxy' : '/api/tv/proxy';
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  let safeUrl: URL;
  try {
    safeUrl = await assertSafePublicHttpUrl(rawUrl);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid stream URL' });
    return;
  }

  const hostHint = inferBroadcasterHostHint(safeUrl);
  const cachedProfile = getCachedHostProfile(safeUrl.hostname);
  const storedHeaders = channelAggregator.getStreamHeadersForUrl(safeUrl.toString());
  const rawReferer =
    (typeof req.query.referer === 'string' && req.query.referer.trim()) ||
    storedHeaders?.referer ||
    cachedProfile?.referer ||
    '';
  let safeRefererStr: string | undefined;
  if (rawReferer && !hostHint?.noReferer) {
    try {
      const safeRefUrl = await assertSafePublicHttpUrl(rawReferer);
      safeRefererStr = safeRefUrl.toString();
    } catch {
      safeRefererStr = undefined;
    }
  }

  // Anti-leech HMAC-SHA256 expiring stream token verification when sig/exp are provided
  const rawExp = typeof req.query.exp === 'string' ? req.query.exp.trim() : '';
  const rawSig = typeof req.query.sig === 'string' ? req.query.sig.trim() : '';
  if (rawExp || rawSig) {
    const validToken = streamHealthProber.verifySignedStreamToken(safeUrl.toString(), rawExp, rawSig);
    if (!validToken) {
      res.status(403).json({ error: 'Invalid or expired stream playback token' });
      return;
    }
  }

  const requestedUaKey =
    typeof req.query.ua === 'string' && PROXY_UA_PROFILES[req.query.ua]
      ? (req.query.ua as 'chrome' | 'exo' | 'vlc')
      : undefined;

  // Automatic backend Geo detection: explicit query (from rewritten manifest) -> cached winning profile -> broadcaster host rule -> channel country lookup!
  const rawGeo = typeof req.query.geo === 'string' ? req.query.geo.trim().toUpperCase() : '';
  const channelCountry = channelAggregator.getChannelCountryForUrl(safeUrl.toString());
  const inferredCountryGeo = channelCountry
    ? GEO_UNBLOCK_PROFILES[channelCountry]
      ? channelCountry
      : MENA_COUNTRY_SET.has(channelCountry)
      ? 'MENA'
      : undefined
    : undefined;

  const effectiveGeoKey =
    rawGeo && rawGeo !== 'AUTO' && rawGeo !== 'NONE' && GEO_UNBLOCK_PROFILES[rawGeo]
      ? rawGeo
      : cachedProfile?.geoKey || hostHint?.geo || inferredCountryGeo;

  // Optional server-configured regional Edge Relay Worker URL (validated for SSRF safety)
  const rawRelay =
    (typeof req.query.relay === 'string' && req.query.relay.trim()) ||
    (process.env.GEO_RELAY_URL || '').trim();
  let safeRelayStr: string | undefined;
  if (rawRelay) {
    try {
      const parsedRelay = await assertSafePublicHttpUrl(rawRelay);
      safeRelayStr = parsedRelay.toString();
    } catch {
      safeRelayStr = undefined;
    }
  }

  const connectController = new AbortController();
  const overallTimer = setTimeout(() => connectController.abort(new Error('Upstream connection timeout')), 22000);
  // Use res.on('close') with !res.writableEnded guard (Node 22 safe: req.on('close') can fire early on GET requests!)
  res.on('close', () => {
    if (!res.writableEnded) {
      clearTimeout(overallTimer);
      connectController.abort();
    }
  });

  try {
    const baseHeaders: Record<string, string> = {
      Accept: '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      ...buildGeoHeaders(effectiveGeoKey),
    };
    const storedCookie = getUpstreamCookieHeader(safeUrl.hostname);
    if (storedCookie) {
      baseHeaders.Cookie = storedCookie;
    }
    if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/i.test(req.headers.range.trim())) {
      baseHeaders.Range = req.headers.range.trim();
    }

    const attempts: Array<{
      uaKey: 'chrome' | 'exo' | 'vlc';
      headers: Record<string, string>;
      ref?: string;
      geoKey?: string;
      viaRelay?: boolean;
    }> = [];

    const primaryUaKey: 'chrome' | 'exo' | 'vlc' =
      requestedUaKey || cachedProfile?.uaKey || hostHint?.preferUa || 'chrome';

    // If this host previously required the Edge Relay, try relay immediately first!
    if (cachedProfile?.viaRelay && safeRelayStr) {
      attempts.push({
        uaKey: primaryUaKey,
        ref: safeRefererStr,
        geoKey: effectiveGeoKey,
        viaRelay: true,
        headers: { ...baseHeaders, 'User-Agent': PROXY_UA_PROFILES[primaryUaKey] },
      });
    }

    if (storedHeaders?.userAgent && !requestedUaKey) {
      const h: Record<string, string> = { ...baseHeaders, 'User-Agent': storedHeaders.userAgent };
      if (safeRefererStr) h.Referer = safeRefererStr;
      attempts.push({ uaKey: primaryUaKey, headers: h, ref: safeRefererStr, geoKey: effectiveGeoKey });
    } else {
      const hPrimary: Record<string, string> = { ...baseHeaders, 'User-Agent': PROXY_UA_PROFILES[primaryUaKey] };
      if (safeRefererStr) {
        hPrimary.Referer = safeRefererStr;
        try {
          hPrimary.Origin = new URL(safeRefererStr).origin;
        } catch {
          // ignore
        }
      }
      attempts.push({ uaKey: primaryUaKey, headers: hPrimary, ref: safeRefererStr, geoKey: effectiveGeoKey });
    }

    // Attempt 2: Automatic Geo-Unblock + Broadcaster Referer/Origin (when CDN enforces Referer or Geo-IP header)
    if (!hostHint?.noReferer) {
      const autoGeo = effectiveGeoKey || 'MENA';
      const geoRef = safeRefererStr || hostHint?.referer || `${safeUrl.origin}/`;
      const hGeoChrome: Record<string, string> = {
        ...baseHeaders,
        ...buildGeoHeaders(autoGeo),
        'User-Agent': PROXY_UA_PROFILES.chrome,
        Referer: geoRef,
      };
      try {
        hGeoChrome.Origin = new URL(geoRef).origin;
      } catch {
        // ignore
      }
      attempts.push({ uaKey: 'chrome', ref: geoRef, geoKey: autoGeo, headers: hGeoChrome });
    }

    // Attempt 3: Android TV ExoPlayer + Automatic Regional Geo-Unblock headers (clean, no Referer)
    if (primaryUaKey !== 'exo') {
      const autoGeo = effectiveGeoKey || 'MENA';
      attempts.push({
        uaKey: 'exo',
        ref: safeRefererStr,
        geoKey: autoGeo,
        headers: {
          ...baseHeaders,
          ...buildGeoHeaders(autoGeo),
          'User-Agent': PROXY_UA_PROFILES.exo,
          ...(safeRefererStr ? { Referer: safeRefererStr } : {}),
        },
      });
    }

    // Attempt 4: LibVLC fallback for legacy Xtream/MPEG-TS panels
    if (primaryUaKey !== 'vlc') {
      attempts.push({
        uaKey: 'vlc',
        ref: safeRefererStr,
        geoKey: effectiveGeoKey,
        headers: {
          ...baseHeaders,
          'User-Agent': PROXY_UA_PROFILES.vlc,
          ...(safeRefererStr ? { Referer: safeRefererStr } : {}),
        },
      });
    }

    // Attempt 5: Optional server-side regional Edge Relay Worker
    if (safeRelayStr && !cachedProfile?.viaRelay) {
      attempts.push({
        uaKey: 'chrome',
        ref: safeRefererStr,
        geoKey: effectiveGeoKey,
        viaRelay: true,
        headers: {
          ...baseHeaders,
          'User-Agent': PROXY_UA_PROFILES.chrome,
        },
      });
    }

    let upstream: Response | null = null;
    let winningUaKey: 'chrome' | 'exo' | 'vlc' = primaryUaKey;
    let winningRef: string | undefined = safeRefererStr;
    let winningGeoKey: string | undefined = effectiveGeoKey;
    let lastFetchErr: unknown = null;

    for (let i = 0; i < attempts.length; i++) {
      const att = attempts[i];
      const attemptTimeoutMs = i === 0 ? 7500 : 6000;
      const attemptCtrl = new AbortController();
      const attemptTimer = setTimeout(() => attemptCtrl.abort(new Error('Attempt timeout')), attemptTimeoutMs);
      const onParentAbort = () => attemptCtrl.abort();
      connectController.signal.addEventListener('abort', onParentAbort, { once: true });

      try {
        const targetFetchUrl =
          att.viaRelay && safeRelayStr
            ? `${safeRelayStr}${safeRelayStr.includes('?') ? '&' : '?'}url=${encodeURIComponent(safeUrl.toString())}`
            : safeUrl.toString();

        const resp = await fetch(targetFetchUrl, {
          headers: att.headers,
          redirect: 'follow',
          signal: attemptCtrl.signal,
        });
        clearTimeout(attemptTimer);
        connectController.signal.removeEventListener('abort', onParentAbort);

        // Capture any upstream session cookies immediately so subsequent refreshes stay authorized
        storeUpstreamCookies(safeUrl.hostname, resp.headers);
        if (resp.url) {
          try {
            storeUpstreamCookies(new URL(resp.url).hostname, resp.headers);
          } catch {
            // ignore
          }
        }

        upstream = resp;
        winningUaKey = att.uaKey;
        winningRef = att.ref;
        winningGeoKey = att.geoKey;
        if (resp.ok) {
          rememberWinningHostProfile(safeUrl.hostname, {
            uaKey: att.uaKey,
            geoKey: att.geoKey,
            referer: hostHint?.noReferer ? undefined : att.ref,
            viaRelay: att.viaRelay,
          });
          break;
        }
        const retryableBlock =
          resp.status === 401 || resp.status === 403 || resp.status === 406 || resp.status === 451;
        if (!retryableBlock) break;
        void resp.body?.cancel().catch(() => {});
      } catch (err) {
        clearTimeout(attemptTimer);
        connectController.signal.removeEventListener('abort', onParentAbort);
        lastFetchErr = err;
        if (connectController.signal.aborted) break;
      }
    }

    clearTimeout(overallTimer);

    if (!upstream || !upstream.ok || !upstream.body) {
      if (!upstream && lastFetchErr) {
        res.status(504).json({ error: lastFetchErr instanceof Error ? lastFetchErr.message : 'Upstream connection failed' });
        return;
      }
      const upstreamStatus = upstream?.status ?? 502;
      const isGeoBlock = upstreamStatus === 403 || upstreamStatus === 451;
      res.status(isGeoBlock ? 451 : 502).json({
        error: isGeoBlock
          ? `Stream restricted in this region (HTTP ${upstreamStatus}). Switching to backup server.`
          : `Upstream stream returned HTTP ${upstreamStatus}`,
        geoBlocked: isGeoBlock,
      });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const lowerPath = safeUrl.pathname.toLowerCase();
    const declaredPlaylist =
      contentType.includes('mpegurl') ||
      lowerPath.endsWith('.m3u8') ||
      lowerPath.endsWith('.m3u');
    const isDashManifest = contentType.includes('dash+xml') || lowerPath.endsWith('.mpd');
    const isKnownBinaryMedia =
      !declaredPlaylist &&
      !isDashManifest &&
      (/\.(ts|m4s|mp4|m4a|m4v|aac|webm|key|cmfv|cmfa)$/i.test(lowerPath) ||
        contentType.includes('video/') ||
        contentType.includes('audio/') ||
        contentType.includes('mp2t'));

    if (isKnownBinaryMedia) {
      res.setHeader('Cache-Control', 'public, max-age=15');
    } else {
      // Live HLS/DASH playlists MUST never be cached by browser/CDN or playback freezes after 10-12 seconds
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', '*');
    res.setHeader('X-Accel-Buffering', 'no');

    const base = upstream.url || safeUrl.toString();

    if (declaredPlaylist) {
      const text = await upstream.text();
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.send(
        rewriteM3u8Manifest(
          text,
          base,
          proxyPrefix,
          hostHint?.noReferer ? undefined : winningRef,
          winningUaKey,
          winningGeoKey,
          safeRelayStr
        )
      );
      return;
    }

    if (isDashManifest) {
      const xml = await upstream.text();
      res.setHeader('Content-Type', 'application/dash+xml; charset=utf-8');
      res.send(xml);
      return;
    }

    // Fast-path binary video/audio segments (.ts, .m4s, .mp4) directly with zero text-sniffing overhead to prevent live lag
    if (isKnownBinaryMedia) {
      if (upstream.status === 206) {
        res.status(206);
        const cr = upstream.headers.get('content-range');
        if (cr) res.setHeader('Content-Range', cr);
      }
      const ar = upstream.headers.get('accept-ranges');
      if (ar) res.setHeader('Accept-Ranges', ar);
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      res.setHeader('Content-Type', contentType);

      const webStream = upstream.body as unknown as import('node:stream/web').ReadableStream;
      const directStream = Readable.fromWeb(webStream);
      directStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      res.on('close', () => {
        if (!res.writableEnded) {
          directStream.destroy();
        }
      });
      directStream.pipe(res);
      return;
    }

    // Peek the first chunk to catch dynamic .php or bare-path endpoints that serve #EXTM3U manifests
    const reader = upstream.body.getReader();
    const first = await reader.read();
    if (first.done || !first.value) {
      res.status(502).end();
      return;
    }

    const headText = new TextDecoder('utf-8', { fatal: false }).decode(first.value.slice(0, 64)).trimStart();
    if (headText.startsWith('#EXTM3U')) {
      const chunks: Uint8Array[] = [first.value];
      let totalBytes = first.value.byteLength;
      while (totalBytes < 2 * 1024 * 1024) {
        const next = await reader.read();
        if (next.done || !next.value) break;
        chunks.push(next.value);
        totalBytes += next.value.byteLength;
      }
      const text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.send(
        rewriteM3u8Manifest(
          text,
          base,
          proxyPrefix,
          hostHint?.noReferer ? undefined : winningRef,
          winningUaKey,
          winningGeoKey,
          safeRelayStr
        )
      );
      return;
    }

    if (upstream.status === 206) {
      res.status(206);
      const cr = upstream.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);
    }
    const ar = upstream.headers.get('accept-ranges');
    if (ar) res.setHeader('Accept-Ranges', ar);
    const cl = upstream.headers.get('content-length');
    if (cl) res.setHeader('Content-Length', cl);

    res.setHeader('Content-Type', contentType);
    const nodeStream = Readable.from(
      (async function* () {
        yield Buffer.from(first.value);
        while (true) {
          const next = await reader.read();
          if (next.done || !next.value) break;
          yield Buffer.from(next.value);
        }
      })()
    );
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    res.on('close', () => {
      if (!res.writableEnded) {
        void reader.cancel().catch(() => {});
      }
    });
    nodeStream.pipe(res);
  } catch (err) {
    clearTimeout(overallTimer);
    if (!res.headersSent) {
      res.status(504).json({ error: err instanceof Error ? err.message : 'Stream proxy timeout' });
    }
  }
};

app.get('/api/tv/proxy', handleStreamProxy);
app.get('/api/proxy', handleStreamProxy);

// User Authentication (Email + Password, Persistent HttpOnly Sessions, Instant Sync)
app.post('/api/auth/signup', (req, res) => {
  try {
    const ip = extractClientIp(req);
    const { name, username, email, password } = req.body || {};
    const result = userAuthService.signup({ name, username, email, password, ip, userAgent: req.headers['user-agent'] });
    setPersistentSessionCookie(res, result.token);
    const mergedProfile = trackingService.mergeGuestIpIntoUser({
      ip,
      userId: result.user.id,
      userEmail: result.user.email,
      userName: result.user.name,
      userAgent: req.headers['user-agent'],
    });
    trackingService.recordAuthEvent({
      type: 'user_signup',
      ip,
      userAgent: req.headers['user-agent'],
      userId: result.user.id,
      userEmail: result.user.email,
      userName: result.user.name,
    });
    res.status(201).json({
      token: result.token,
      user: result.user,
      verificationCode: result.verificationToken,
      profile: {
        profileType: mergedProfile.profileType,
        favorites: mergedProfile.favorites,
        matchAlerts: mergedProfile.matchAlerts,
        notifPrefs: mergedProfile.notifPrefs,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Signup failed' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const ip = extractClientIp(req);
    const { email, password } = req.body || {};
    const result = userAuthService.login({ email, password, ip, userAgent: req.headers['user-agent'] });
    if (!result) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    setPersistentSessionCookie(res, result.token);
    const profile = !result.user.isAdmin
      ? trackingService.mergeGuestIpIntoUser({
          ip,
          userId: result.user.id,
          userEmail: result.user.email,
          userName: result.user.name,
          userAgent: req.headers['user-agent'],
        })
      : trackingService.getVisitorProfile({
          ip,
          userAgent: req.headers['user-agent'],
        });
    trackingService.recordAuthEvent({
      type: 'user_login',
      ip,
      userAgent: req.headers['user-agent'],
      userId: result.user.id,
      userEmail: result.user.email,
      userName: result.user.name,
    });
    res.json({
      token: result.token,
      adminToken: result.adminToken || null,
      user: result.user,
      profile: {
        profileType: profile.profileType,
        favorites: profile.favorites,
        matchAlerts: profile.matchAlerts,
        notifPrefs: profile.notifPrefs,
      },
    });
  } catch (err) {
    res.status(403).json({ error: err instanceof Error ? err.message : 'Unable to sign in' });
  }
});

app.post('/api/auth/reset-password', (req, res) => {
  try {
    const ip = extractClientIp(req);
    const { email, newPassword, resetToken } = req.body || {};
    const result = userAuthService.resetPassword({ email, newPassword, resetToken, ip });
    trackingService.recordAuthEvent({
      type: 'password_reset',
      ip,
      userAgent: req.headers['user-agent'],
      userEmail: result.email,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Password reset failed' });
  }
});

app.get('/api/auth/me', (req, res) => {
  const resolved = userAuthService.getUserFromRequest(req);
  if (!resolved) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  const tok = extractAuthTokenFromRequest(req);
  res.json({ user: resolved.user, token: tok || undefined, expiresAt: resolved.expiresAt });
});

app.put('/api/auth/profile', (req, res) => {
  try {
    const { name } = req.body || {};
    const tok = extractAuthTokenFromRequest(req);
    const user = userAuthService.updateProfile(tok ? `Bearer ${tok}` : undefined, String(name || ''));
    res.json({ user });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update profile' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  const tok = extractAuthTokenFromRequest(req);
  userAuthService.revokeToken(tok);
  revokeAdminToken(tok);
  clearPersistentSessionCookie(res);
  res.json({ loggedOut: true });
});

// Guest IP & User Visitor Profile, Favorites Sync, Page Tracking & Mobile Match Alert Routes
function resolveVisitorContext(req: express.Request) {
  const ip = extractClientIp(req);
  const resolved = userAuthService.getUserFromRequest(req);
  const user = resolved?.user || null;
  return {
    ip,
    userAgent: req.headers['user-agent'],
    userId: user && !user.isAdmin ? user.id : undefined,
    userEmail: user?.email,
    userName: user?.name,
  };
}

app.post('/api/track/visit', (req, res) => {
  const ctx = resolveVisitorContext(req);
  const { path: visitPath, title, referrer } = req.body || {};
  trackingService.recordVisit({
    ...ctx,
    path: typeof visitPath === 'string' ? visitPath : '/',
    title: typeof title === 'string' ? title : undefined,
    referrer: typeof referrer === 'string' ? referrer : undefined,
  });
  res.json({ ok: true });
});

app.get('/api/visitor/profile', (req, res) => {
  const ctx = resolveVisitorContext(req);
  const profile = trackingService.getVisitorProfile(ctx);
  res.json({
    profileType: profile.profileType,
    ip: profile.ip,
    favorites: profile.favorites,
    matchAlerts: profile.matchAlerts,
    notifPrefs: profile.notifPrefs,
    visitCount: profile.visitCount,
  });
});

app.put('/api/visitor/favorites', (req, res) => {
  const ctx = resolveVisitorContext(req);
  const { favorites, toggledKind, toggledId, toggledLabel, added } = req.body || {};
  const profile = trackingService.saveFavorites({
    ...ctx,
    favorites: favorites || {},
    toggledKind,
    toggledId: typeof toggledId === 'string' ? toggledId : undefined,
    toggledLabel: typeof toggledLabel === 'string' ? toggledLabel : undefined,
    added: typeof added === 'boolean' ? added : undefined,
  });
  res.json({
    profileType: profile.profileType,
    ip: profile.ip,
    favorites: profile.favorites,
  });
});

app.put('/api/visitor/notif-prefs', (req, res) => {
  const ctx = resolveVisitorContext(req);
  const profile = trackingService.saveNotifPrefs({
    ...ctx,
    notifPrefs: req.body || {},
  });
  res.json({
    profileType: profile.profileType,
    notifPrefs: profile.notifPrefs,
  });
});

app.post('/api/visitor/match-alerts/:matchId', async (req, res) => {
  const ctx = resolveVisitorContext(req);
  const detail = await goalLiveService.getMatchById(req.params.matchId);
  if (!detail?.match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const forceEnable = req.body?.forceEnable === true;
  const result = trackingService.toggleMatchAlert({
    ...ctx,
    match: detail.match,
    forceEnable,
  });
  res.json({
    subscribed: result.subscribed,
    matchAlerts: result.matchAlerts,
    favorites: result.profile.favorites,
    instantNotification: result.instantNotification,
    profileType: result.profile.profileType,
    ip: result.profile.ip,
  });
});

app.get('/api/visitor/alerts-poll', (req, res) => {
  const ctx = resolveVisitorContext(req);
  const allMatches = goalLiveService.getMatches({ status: 'all', limit: 300 });
  const result = trackingService.pollMatchAlerts({
    ...ctx,
    allMatches,
  });
  res.json({
    ...result,
    ip: ctx.ip,
    profileType: ctx.userId ? 'account' : 'guest_ip',
  });
});

// Admin Authentication & Full-Access Control Center Routes
function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const tok = extractAuthTokenFromRequest(req);
  if (!isValidAdminToken(tok)) {
    res.status(401).json({ error: 'Admin authentication required' });
    return;
  }
  next();
}

app.get('/api/admin/status', (req, res) => {
  const status = getAdminAuthStatus();
  const tok = extractAuthTokenFromRequest(req);
  const session = getAdminSessionInfo(tok);
  res.json({
    ...status,
    authenticated: Boolean(session),
    adminEmail: session ? session.email : undefined,
    expiresAt: session ? new Date(session.expiresAt).toISOString() : undefined,
  });
});

app.post('/api/admin/bootstrap', (req, res) => {
  try {
    const { email, passcode } = req.body || {};
    const result = bootstrapAdminPasscode(passcode, email);
    setPersistentSessionCookie(res, result.token);
    res.json({ token: result.token, email: result.email });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to configure admin credentials' });
  }
});

app.post('/api/admin/login', (req, res) => {
  const { email, passcode } = req.body || {};
  const result = verifyAdminCredentials(email, passcode);
  if (!result) {
    res.status(401).json({ error: 'Invalid admin email or password' });
    return;
  }
  setPersistentSessionCookie(res, result.token);
  const ip = extractClientIp(req);
  trackingService.recordAuthEvent({
    type: 'user_login',
    ip,
    userAgent: req.headers['user-agent'],
    userId: 'admin',
    userEmail: result.email,
    userName: 'Administrator',
  });
  res.json({ token: result.token, email: result.email });
});

app.post('/api/admin/logout', (req, res) => {
  const tok = extractAuthTokenFromRequest(req);
  revokeAdminToken(tok);
  clearPersistentSessionCookie(res);
  res.json({ loggedOut: true });
});

app.get('/api/admin/analytics', requireAdmin, (_req, res) => {
  res.json(trackingService.getAdminAnalytics());
});

app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  const home = await goalLiveService.getHomeBundle();
  const tv = iptvService.queryChannels({ limit: 1 });
  const analytics = trackingService.getAdminAnalytics();
  res.json({
    football: {
      totalMatches: home.totalMatches,
      totalLeagues: home.totalLeagues,
      liveCount: home.live.length,
      syncedAt: home.syncedAt,
    },
    footballSources: footballSourcesService.getSources(),
    footballDirectory: footballSourcesService.getDirectory(),
    allLeagues: goalLiveService.getLeagues(true),
    matchesPreview: goalLiveService.getAdminMatchesSummary(60),
    iptv: {
      totalChannels: tv.total,
      categories: tv.categories,
      packs: tv.packs,
    },
    release: appReleaseService.getRawConfig(),
    publicRelease: appReleaseService.getPublicReleaseInfo(),
    siteSettings: siteSettingsService.getSettings(),
    brandOverview: brandIdentityService.getAdminBrandOverview(),
    analytics,
  });
});

// Admin Brand Identity Studio & Weekly Auto-Rotation Controls
app.get('/api/admin/brands', requireAdmin, (_req, res) => {
  res.json(brandIdentityService.getAdminBrandOverview());
});

app.put('/api/admin/brands/rotation', requireAdmin, (req, res) => {
  try {
    const overview = brandIdentityService.updateRotationSettings(req.body || {});
    res.json(overview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update rotation settings' });
  }
});

app.put('/api/admin/brands/override/slot', requireAdmin, (req, res) => {
  try {
    const { slot, sourceConceptId } = req.body || {};
    const overview = brandIdentityService.setActiveSlotOverrideFromConcept(
      slot as BrandAssetSlot,
      typeof sourceConceptId === 'string' && sourceConceptId.trim() ? sourceConceptId.trim() : null
    );
    res.json(overview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to override brand slot' });
  }
});

app.post('/api/admin/brands', requireAdmin, (req, res) => {
  try {
    const overview = brandIdentityService.createConcept(req.body || {});
    res.status(201).json(overview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create brand concept' });
  }
});

app.post('/api/admin/brands/:id/apply', requireAdmin, (req, res) => {
  try {
    const clearOverrides = req.body?.clearOverrides !== false;
    const overview = brandIdentityService.applyWholeConcept(req.params.id, clearOverrides);
    res.json(overview);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Brand concept not found' });
  }
});

app.put('/api/admin/brands/:id', requireAdmin, (req, res) => {
  try {
    const overview = brandIdentityService.updateConcept(req.params.id, req.body || {});
    res.json(overview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update brand concept' });
  }
});

app.delete('/api/admin/brands/:id', requireAdmin, (req, res) => {
  try {
    const overview = brandIdentityService.deleteConcept(req.params.id);
    res.json(overview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete brand concept' });
  }
});

app.post(
  '/api/admin/brands/:id/assets/:slot',
  requireAdmin,
  express.raw({ type: '*/*', limit: '6mb' }),
  (req, res) => {
    try {
      const slot = req.params.slot as BrandAssetSlot;
      const extHeader = typeof req.headers['x-file-ext'] === 'string' ? req.headers['x-file-ext'] : undefined;
      const applyNow = req.query.apply === 'true';
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
      const overview = brandIdentityService.uploadAsset(req.params.id, slot, buf, extHeader, applyNow);
      res.json(overview);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to upload brand asset' });
    }
  }
);

app.delete('/api/admin/brands/:id/assets/:slot', requireAdmin, (req, res) => {
  try {
    const slot = req.params.slot as BrandAssetSlot;
    const overview = brandIdentityService.clearUploadedSlotAsset(req.params.id, slot);
    res.json(overview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to remove asset' });
  }
});

app.put('/api/admin/site-settings', requireAdmin, async (req, res) => {
  try {
    const updated = await siteSettingsService.updateSettings(req.body || {});
    res.json({
      siteSettings: updated,
      publicSettings: siteSettingsService.getPublicSettings(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update site settings' });
  }
});

// Admin Desktop Ads Management
app.get('/api/admin/ads', requireAdmin, (_req, res) => {
  res.json(adsService.getAdminAds());
});

app.patch('/api/admin/ads/config', requireAdmin, (req, res) => {
  try {
    adsService.updateSlotConfig(req.body?.slotEnabled || req.body || {});
    res.json(adsService.getAdminAds());
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update ad slot settings' });
  }
});

app.post('/api/admin/ads', requireAdmin, (req, res) => {
  try {
    const ad = adsService.upsertAd(req.body || {});
    res.status(201).json({ ad, ...adsService.getAdminAds() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create ad' });
  }
});

app.patch('/api/admin/ads/:id', requireAdmin, (req, res) => {
  try {
    const ad = adsService.upsertAd({ ...(req.body || {}), id: req.params.id });
    res.json({ ad, ...adsService.getAdminAds() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update ad' });
  }
});

app.delete('/api/admin/ads/:id', requireAdmin, (req, res) => {
  const removed = adsService.deleteAd(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Ad not found' });
    return;
  }
  res.json({ removed: true, ...adsService.getAdminAds() });
});

app.get('/api/admin/timezone', requireAdmin, (_req, res) => {
  res.json({
    config: timezoneService.getConfig(),
    presets: TIMEZONE_PRESETS,
    resolvedNow: timezoneService.resolveForRequest(null),
  });
});

app.patch('/api/admin/timezone', requireAdmin, (req, res) => {
  const { mode, defaultTimezone, fixedTimezone, fixedCountry, allowVisitorOverride } = req.body || {};
  if (defaultTimezone !== undefined && !isValidTimeZone(defaultTimezone)) {
    res.status(400).json({ error: 'Invalid defaultTimezone IANA identifier' });
    return;
  }
  if (fixedTimezone !== undefined && !isValidTimeZone(fixedTimezone)) {
    res.status(400).json({ error: 'Invalid fixedTimezone IANA identifier' });
    return;
  }
  const config = timezoneService.updateConfig({
    mode: mode === 'fixed' ? 'fixed' : mode === 'auto' ? 'auto' : undefined,
    defaultTimezone: typeof defaultTimezone === 'string' ? defaultTimezone : undefined,
    fixedTimezone: typeof fixedTimezone === 'string' ? fixedTimezone : undefined,
    fixedCountry: typeof fixedCountry === 'string' ? fixedCountry : undefined,
    allowVisitorOverride: typeof allowVisitorOverride === 'boolean' ? allowVisitorOverride : undefined,
  });
  res.json({
    config,
    presets: TIMEZONE_PRESETS,
    resolvedNow: timezoneService.resolveForRequest(null),
  });
});

app.post('/api/admin/matches/custom', requireAdmin, (req, res) => {
  try {
    const match = siteSettingsService.upsertCustomMatch(req.body || {});
    res.status(201).json({
      match,
      siteSettings: siteSettingsService.getSettings(),
      matchesPreview: goalLiveService.getAdminMatchesSummary(60),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save custom match' });
  }
});

app.delete('/api/admin/matches/custom/:id', requireAdmin, (req, res) => {
  const removed = siteSettingsService.deleteCustomMatch(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Custom match not found' });
    return;
  }
  res.json({
    removed: true,
    siteSettings: siteSettingsService.getSettings(),
    matchesPreview: goalLiveService.getAdminMatchesSummary(60),
  });
});

app.put('/api/admin/matches/:id/override', requireAdmin, (req, res) => {
  try {
    const clear = req.body?.clear === true;
    const siteSettings = siteSettingsService.setMatchOverride(req.params.id, clear ? null : req.body || {});
    res.json({
      siteSettings,
      matchesPreview: goalLiveService.getAdminMatchesSummary(60),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update match override' });
  }
});

app.post('/api/admin/passcode', requireAdmin, (req, res) => {
  try {
    const { currentPasscode, newPasscode, newEmail } = req.body || {};
    const result = changeAdminPasscode(currentPasscode, newPasscode, newEmail);
    setPersistentSessionCookie(res, result.token);
    res.json({ token: result.token, email: result.email, updated: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to change admin credentials' });
  }
});

app.post('/api/admin/cache/flush', requireAdmin, async (_req, res) => {
  await goalLiveService.flushCachesAndRefresh();
  const packs = await iptvService.syncAllRemotePacks();
  res.json({
    flushed: true,
    packsCount: packs.length,
    syncedAt: new Date().toISOString(),
  });
});

app.get('/api/admin/export-backup', requireAdmin, (_req, res) => {
  const payload = {
    exportedAt: new Date().toISOString(),
    siteSettings: siteSettingsService.getSettings(),
    brandIdentity: brandIdentityService.getAdminBrandOverview(),
    release: appReleaseService.getRawConfig(),
    footballSources: footballSourcesService.getSources().map(({ apiKey: _apiKey, ...rest }) => rest),
    iptvOverview: channelAggregator.getAdminOverview(),
  };
  res.setHeader('Content-Disposition', 'attachment; filename="goallive-admin-backup.json"');
  res.json(payload);
});

app.put('/api/admin/football-sources/:id', requireAdmin, async (req, res) => {
  try {
    const id = req.params.id as FootballSourceId;
    const { enabled, apiKey, customBaseUrl } = req.body || {};
    const updated = await footballSourcesService.updateSource(id, { enabled, apiKey, customBaseUrl });
    await goalLiveService.syncSingleFootballSource(id);
    res.json({ source: updated, sources: footballSourcesService.getSources() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update football data source' });
  }
});

app.post('/api/admin/football-sources/:id/sync', requireAdmin, async (req, res) => {
  try {
    const id = req.params.id as FootballSourceId;
    const source = await goalLiveService.syncSingleFootballSource(id);
    res.json({ source, sources: footballSourcesService.getSources() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to sync football data source' });
  }
});

app.post('/api/admin/refresh-football', requireAdmin, async (_req, res) => {
  await goalLiveService.refreshHomeIfStale(true);
  const home = await goalLiveService.getHomeBundle();
  res.json({
    totalMatches: home.totalMatches,
    totalLeagues: home.totalLeagues,
    liveCount: home.live.length,
    syncedAt: home.syncedAt,
    sources: footballSourcesService.getSources(),
  });
});

app.post('/api/admin/tv/sync-all', requireAdmin, async (_req, res) => {
  const packs = await iptvService.syncAllRemotePacks();
  res.json({ packs });
});

// Admin Multi-Source IPTV Aggregation, Deduplication & Health Engine Controls
app.get('/api/admin/iptv/overview', requireAdmin, (_req, res) => {
  res.json(channelAggregator.getAdminOverview());
});

app.post('/api/admin/iptv/repositories', requireAdmin, async (req, res) => {
  try {
    const { name, url, urls, defaultCountry, note } = req.body || {};
    if (typeof url !== 'string' || !url.trim()) {
      res.status(400).json({ error: 'Valid repository or playlist URL is required' });
      return;
    }
    const repository = await channelAggregator.addRepository({
      name: typeof name === 'string' ? name : undefined,
      url,
      urls: Array.isArray(urls) ? urls.filter((x): x is string => typeof x === 'string') : undefined,
      defaultCountry: typeof defaultCountry === 'string' ? defaultCountry : undefined,
      note: typeof note === 'string' ? note : undefined,
    });
    res.status(201).json({ repository, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add repository' });
  }
});

app.put('/api/admin/iptv/repositories/:id', requireAdmin, async (req, res) => {
  try {
    const { name, url, urls, defaultCountry, enabled, note } = req.body || {};
    const repository = await channelAggregator.updateRepository(req.params.id, {
      name: typeof name === 'string' ? name : undefined,
      url: typeof url === 'string' ? url : undefined,
      urls: Array.isArray(urls) ? urls.filter((x): x is string => typeof x === 'string') : undefined,
      defaultCountry: typeof defaultCountry === 'string' ? defaultCountry : undefined,
      enabled: typeof enabled === 'boolean' ? enabled : undefined,
      note: typeof note === 'string' ? note : undefined,
    });
    res.json({ repository, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update repository' });
  }
});

app.delete('/api/admin/iptv/repositories/:id', requireAdmin, (req, res) => {
  const removed = channelAggregator.removeRepository(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Repository not found or built-in pack cannot be deleted (disable instead)' });
    return;
  }
  res.json({ removed: true, overview: channelAggregator.getAdminOverview() });
});

app.post('/api/admin/iptv/repositories/:id/sync', requireAdmin, async (req, res) => {
  const repository = await channelAggregator.syncRepository(req.params.id);
  if (!repository) {
    res.status(404).json({ error: 'Repository not found' });
    return;
  }
  res.json({ repository, overview: channelAggregator.getAdminOverview() });
});

// Admin Reference Links & External Portals Directory CRUD
app.get('/api/admin/iptv/references', requireAdmin, (_req, res) => {
  res.json({ references: channelAggregator.getReferenceSources() });
});

app.post('/api/admin/iptv/references', requireAdmin, async (req, res) => {
  try {
    const { name, url, category, country, description, notes, enabled } = req.body || {};
    if (typeof name !== 'string' || typeof url !== 'string' || !name.trim() || !url.trim()) {
      res.status(400).json({ error: 'Name and public HTTP/HTTPS URL are required' });
      return;
    }
    const reference = await channelAggregator.addReferenceSource({
      name,
      url,
      category,
      country: typeof country === 'string' ? country : undefined,
      description: typeof description === 'string' ? description : undefined,
      notes: typeof notes === 'string' ? notes : undefined,
      enabled: typeof enabled === 'boolean' ? enabled : undefined,
    });
    res.status(201).json({ reference, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add reference source' });
  }
});

app.put('/api/admin/iptv/references/:id', requireAdmin, async (req, res) => {
  try {
    const { name, url, category, country, description, notes, enabled } = req.body || {};
    const reference = await channelAggregator.updateReferenceSource(req.params.id, {
      name: typeof name === 'string' ? name : undefined,
      url: typeof url === 'string' ? url : undefined,
      category,
      country: typeof country === 'string' ? country : undefined,
      description: typeof description === 'string' ? description : undefined,
      notes: typeof notes === 'string' ? notes : undefined,
      enabled: typeof enabled === 'boolean' ? enabled : undefined,
    });
    res.json({ reference, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update reference source' });
  }
});

app.delete('/api/admin/iptv/references/:id', requireAdmin, (req, res) => {
  const removed = channelAggregator.removeReferenceSource(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Reference source not found' });
    return;
  }
  res.json({ removed: true, overview: channelAggregator.getAdminOverview() });
});

app.get('/api/admin/iptv/countries', requireAdmin, async (_req, res) => {
  try {
    const catalog = await channelAggregator.getWorldCountriesCatalog();
    res.json(catalog);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load world countries' });
  }
});

app.post('/api/admin/iptv/countries/:code/import', requireAdmin, async (req, res) => {
  try {
    const result = await channelAggregator.importCountryChannels(req.params.code);
    res.json({ ...result, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to import country channels' });
  }
});

app.post('/api/admin/iptv/countries/import-batch', requireAdmin, async (req, res) => {
  try {
    const codes = Array.isArray(req.body?.codes)
      ? req.body.codes.filter((c: unknown): c is string => typeof c === 'string')
      : [];
    const result = await channelAggregator.importCountriesBatch(codes);
    res.json({ ...result, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to batch import countries' });
  }
});

app.get('/api/admin/iptv/channels', requireAdmin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const country = typeof req.query.country === 'string' ? req.query.country : undefined;
  const letter = typeof req.query.letter === 'string' ? req.query.letter : undefined;
  const sort =
    req.query.sort === 'az' || req.query.sort === 'za' || req.query.sort === 'health'
      ? req.query.sort
      : undefined;
  const multiSourceOnly = req.query.multiSourceOnly === 'true';
  const workableOnly = req.query.workableOnly === 'true';
  const offset = req.query.offset ? Number(req.query.offset) : 0;
  const limit = req.query.limit ? Number(req.query.limit) : 80;
  res.json(
    channelAggregator.queryAdminChannels({
      q,
      category,
      country,
      letter,
      sort,
      multiSourceOnly,
      workableOnly,
      offset,
      limit,
    })
  );
});

app.post('/api/admin/iptv/channels', requireAdmin, async (req, res) => {
  try {
    const { name, stream_url, backup_urls, logo, country, group, category, is_uhd } = req.body || {};
    if (typeof name !== 'string' || typeof stream_url !== 'string' || !name.trim() || !stream_url.trim()) {
      res.status(400).json({ error: 'Channel name and primary stream URL are required' });
      return;
    }
    const channel = await channelAggregator.addSingleChannel({
      name,
      stream_url,
      backup_urls: Array.isArray(backup_urls) ? backup_urls.filter((x): x is string => typeof x === 'string') : undefined,
      logo: typeof logo === 'string' ? logo : undefined,
      country: typeof country === 'string' ? country : undefined,
      group: typeof group === 'string' ? group : undefined,
      category,
      is_uhd: typeof is_uhd === 'boolean' ? is_uhd : undefined,
    });
    res.status(201).json({ channel, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add channel' });
  }
});

app.put('/api/admin/iptv/channels/:id', requireAdmin, async (req, res) => {
  try {
    const { name, category, country, group, logo, is_uhd, stream_url } = req.body || {};
    const channel = await channelAggregator.updateChannel(req.params.id, {
      name: typeof name === 'string' ? name : undefined,
      category,
      country: typeof country === 'string' ? country : undefined,
      group: typeof group === 'string' ? group : undefined,
      logo: typeof logo === 'string' ? logo : undefined,
      is_uhd: typeof is_uhd === 'boolean' ? is_uhd : undefined,
      stream_url: typeof stream_url === 'string' ? stream_url : undefined,
    });
    res.json({ channel, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update channel' });
  }
});

app.post('/api/admin/iptv/channels/:id/move', requireAdmin, (req, res) => {
  try {
    const { direction, targetCategory, position, orderedVisibleIds } = req.body || {};
    const channel = channelAggregator.moveChannel(req.params.id, {
      direction: direction === 'up' || direction === 'down' || direction === 'top' ? direction : undefined,
      targetCategory,
      position: typeof position === 'number' ? position : undefined,
      orderedVisibleIds: Array.isArray(orderedVisibleIds)
        ? orderedVisibleIds.filter((x): x is string => typeof x === 'string')
        : undefined,
    });
    res.json({ channel, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to move channel' });
  }
});

app.delete('/api/admin/iptv/channels/:id', requireAdmin, (req, res) => {
  const removed = channelAggregator.removeChannel(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json({ removed: true, overview: channelAggregator.getAdminOverview() });
});

app.post('/api/admin/iptv/channels/:id/probe', requireAdmin, async (req, res) => {
  try {
    const channel = await channelAggregator.checkChannelHealth(req.params.id);
    if (!channel) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }
    res.json({ channel, overview: channelAggregator.getAdminOverview() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Channel stream probe failed' });
  }
});

app.post('/api/admin/iptv/purge-adults', requireAdmin, (_req, res) => {
  const result = channelAggregator.purgeAdultChannels(true);
  res.json({ ...result, overview: channelAggregator.getAdminOverview() });
});

app.get('/api/admin/iptv/duplicates', requireAdmin, (_req, res) => {
  res.json(channelAggregator.getDuplicateGroupsAndCandidates());
});

app.post('/api/admin/iptv/channels/merge', requireAdmin, (req, res) => {
  try {
    const { sourceChannelId, targetChannelId } = req.body || {};
    if (typeof sourceChannelId !== 'string' || typeof targetChannelId !== 'string') {
      res.status(400).json({ error: 'sourceChannelId and targetChannelId are required' });
      return;
    }
    const merged = channelAggregator.mergeChannels(sourceChannelId, targetChannelId);
    res.json({ channel: merged });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to merge channels' });
  }
});

app.post('/api/admin/iptv/channels/:id/unmerge', requireAdmin, (req, res) => {
  try {
    const { sourceId } = req.body || {};
    if (typeof sourceId !== 'string') {
      res.status(400).json({ error: 'sourceId is required' });
      return;
    }
    const result = channelAggregator.unmergeSource(req.params.id, sourceId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to unmerge source' });
  }
});

app.put('/api/admin/iptv/channels/:id/preferred-source', requireAdmin, (req, res) => {
  try {
    const { sourceId } = req.body || {};
    const updated = channelAggregator.setPreferredSource(
      req.params.id,
      typeof sourceId === 'string' ? sourceId : null
    );
    res.json({ channel: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update preferred source' });
  }
});

app.post('/api/admin/iptv/sources/:sourceId/test', requireAdmin, async (req, res) => {
  try {
    const result = await channelAggregator.testStreamSource(req.params.sourceId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Stream test failed' });
  }
});

app.put('/api/admin/iptv/sources/:sourceId', requireAdmin, (req, res) => {
  try {
    const { priority, disabled } = req.body || {};
    const source = channelAggregator.updateStreamSource(req.params.sourceId, {
      priority: typeof priority === 'number' ? priority : undefined,
      disabled: typeof disabled === 'boolean' ? disabled : undefined,
    });
    res.json({ source });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update source' });
  }
});

app.put('/api/admin/iptv/monitor-config', requireAdmin, (req, res) => {
  const monitorConfig = channelAggregator.updateMonitorConfig(req.body || {});
  res.json({ monitorConfig });
});

app.post('/api/admin/iptv/health-sweep', requireAdmin, async (req, res) => {
  const maxChannels = typeof req.body?.maxChannels === 'number' ? Math.min(Math.max(req.body.maxChannels, 1), 40) : 16;
  const summary = await channelAggregator.runHealthSweep(maxChannels);
  res.json({ summary, overview: channelAggregator.getAdminOverview() });
});

app.put('/api/admin/apk/config', requireAdmin, async (req, res) => {
  try {
    const updated = await appReleaseService.updateConfig(req.body || {});
    res.json({ release: updated, publicRelease: appReleaseService.getPublicReleaseInfo() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update APK config' });
  }
});

app.post(
  '/api/admin/apk/upload',
  requireAdmin,
  express.raw({ type: '*/*', limit: '155mb' }),
  (req, res) => {
    try {
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
      const updated = appReleaseService.saveUploadedApk(buf);
      res.json({ release: updated, publicRelease: appReleaseService.getPublicReleaseInfo() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to store uploaded APK' });
    }
  }
);

app.delete('/api/admin/apk', requireAdmin, (_req, res) => {
  const updated = appReleaseService.removeUploadedApk();
  res.json({ release: updated, publicRelease: appReleaseService.getPublicReleaseInfo() });
});

// Admin Editorial News, Transfer Tracker & Broadcast TV Guide CRUD
app.get('/api/admin/editorial/overview', requireAdmin, (_req, res) => {
  res.json(editorialService.getHub());
});

app.post('/api/admin/editorial/news', requireAdmin, (req, res) => {
  try {
    const article = editorialService.upsertArticle(req.body || {});
    res.status(201).json({ article, hub: editorialService.getHub() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save article' });
  }
});

app.delete('/api/admin/editorial/news/:id', requireAdmin, (req, res) => {
  const removed = editorialService.deleteArticle(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Article not found' });
    return;
  }
  res.json({ removed: true, hub: editorialService.getHub() });
});

app.post('/api/admin/editorial/transfers', requireAdmin, (req, res) => {
  try {
    const transfer = editorialService.upsertTransfer(req.body || {});
    res.status(201).json({ transfer, hub: editorialService.getHub() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save transfer' });
  }
});

app.delete('/api/admin/editorial/transfers/:id', requireAdmin, (req, res) => {
  const removed = editorialService.deleteTransfer(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Transfer not found' });
    return;
  }
  res.json({ removed: true, hub: editorialService.getHub() });
});

app.post('/api/admin/editorial/broadcasts', requireAdmin, (req, res) => {
  try {
    const broadcast = editorialService.upsertBroadcast(req.body || {});
    res.status(201).json({ broadcast, hub: editorialService.getHub() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save broadcast' });
  }
});

app.delete('/api/admin/editorial/broadcasts/:id', requireAdmin, (req, res) => {
  const removed = editorialService.deleteBroadcast(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Broadcast not found' });
    return;
  }
  res.json({ removed: true, hub: editorialService.getHub() });
});

// Public Country / Region Directory Explorer (flag, leagues, live/upcoming/finished matches)
app.get('/api/countries/:country', (req, res) => {
  res.json(goalLiveService.getCountryDetail(req.params.country));
});

// Admin Per-Match TV Channel & Broadcast Manager (real-time search, date/schedule filter, multi-channel selection)
app.get('/api/admin/match-broadcasts', requireAdmin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
  const date = typeof req.query.date === 'string' ? req.query.date : '';
  const limit = Number(req.query.limit || 140);
  const channelQ = typeof req.query.channelQ === 'string' ? req.query.channelQ : '';
  const result = goalLiveService.getAdminBroadcastMatches({ q, scope, date, limit });
  const catalog = iptvService.queryChannels({ q: channelQ || undefined, limit: 80 }).channels.map((ch) => ({
    id: ch.id,
    name: ch.name,
    logo: ch.logo || '',
    url: ch.stream_url || '',
    category: ch.category || 'Sports',
    country: ch.country || 'International',
    quality: ch.active_quality || (ch.is_uhd ? '4K' : 'HD'),
    isFreeStream: true,
  }));
  res.json({ ...result, channelCatalog: catalog });
});

app.put('/api/admin/match-broadcasts/:matchId', requireAdmin, (req, res) => {
  try {
    const matchId = decodeURIComponent(req.params.matchId || '');
    const channels = Array.isArray(req.body?.channels) ? req.body.channels : [];
    const saved = matchTvAssignmentService.setMatchChannels(matchId, channels, 'admin');
    goalLiveService.emitBroadcastRefresh();
    res.json({ ok: true, matchId, assignedChannels: saved });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save match TV channels' });
  }
});

app.delete('/api/admin/match-broadcasts/:matchId', requireAdmin, (req, res) => {
  const matchId = decodeURIComponent(req.params.matchId || '');
  matchTvAssignmentService.clearMatchChannels(matchId);
  goalLiveService.emitBroadcastRefresh();
  res.json({ ok: true, matchId, assignedChannels: [] });
});

// Admin Hero Slider & Featured Match Controls
app.get('/api/admin/hero-config', requireAdmin, (_req, res) => {
  const s = siteSettingsService.getSettings();
  res.json({
    heroMode: s.heroMode,
    heroPrioritizeLive: s.heroPrioritizeLive,
    heroLeagueSlugs: s.heroLeagueSlugs,
    heroMatchIds: s.heroMatchIds,
    heroIntervalSec: s.heroIntervalSec,
    heroMaxSlides: s.heroMaxSlides,
    featuredMatchId: s.featuredMatchId,
    availableLeagues: goalLiveService.getLeagues(true).slice(0, 60),
    matches: goalLiveService.getAdminMatchesSummary(180),
  });
});

app.put('/api/admin/hero-config', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const updated = await siteSettingsService.updateSettings({
      heroMode: body.heroMode,
      heroPrioritizeLive: body.heroPrioritizeLive,
      heroLeagueSlugs: body.heroLeagueSlugs,
      heroMatchIds: body.heroMatchIds,
      heroIntervalSec: typeof body.heroIntervalSec === 'number' ? body.heroIntervalSec : Number(body.heroIntervalSec),
      heroMaxSlides: typeof body.heroMaxSlides === 'number' ? body.heroMaxSlides : Number(body.heroMaxSlides),
      featuredMatchId: body.featuredMatchId !== undefined ? body.featuredMatchId : undefined,
    });
    goalLiveService.emitBroadcastRefresh();
    res.json({
      ok: true,
      heroMode: updated.heroMode,
      heroPrioritizeLive: updated.heroPrioritizeLive,
      heroLeagueSlugs: updated.heroLeagueSlugs,
      heroMatchIds: updated.heroMatchIds,
      heroIntervalSec: updated.heroIntervalSec,
      heroMaxSlides: updated.heroMaxSlides,
      featuredMatchId: updated.featuredMatchId,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save hero slider configuration' });
  }
});

mountUserAccountRoutes(app);

// ============================================================================
// Autonomous 24/7 Verification Engine, Watch Party & Admin Command Center APIs
// ============================================================================
app.get('/api/platform/matches', (_req, res) => {
  const cached = realtimeScheduler.cache.get('platform:matches');
  const matches = Array.isArray(cached) ? cached : consensusEngine.getMatches();
  res.json({
    matches,
    reports: consensusEngine.getConsensusReports(),
    serverTime: new Date().toISOString(),
  });
});

app.get('/api/platform/matches/:matchId', (req, res) => {
  const matchId = decodeURIComponent(req.params.matchId || '');
  const match = consensusEngine.getMatchById(matchId) || consensusEngine.getMatches()[0];
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  res.json({ match });
});

app.get('/api/platform/streams', (req, res) => {
  const includeAll = req.query.all === '1';
  const channels = streamHealthProber.getChannels(!includeAll);
  const enriched = channels.map((ch) => {
    const active = ch.sources[ch.activeSourceIndex] || ch.sources[0];
    const token = active
      ? streamHealthProber.createSignedStreamToken(ch.id, active.id, active.url, 600)
      : null;
    return {
      ...ch,
      signedActiveUrl: active?.requiresProxy ? token?.proxiedUrl || active.url : active?.url || '',
      tokenExpiresAt: token?.exp || null,
    };
  });
  res.json({
    channels: enriched,
    serverTime: new Date().toISOString(),
  });
});

app.post('/api/platform/token', (req, res) => {
  const { channelId, sourceId } = req.body || {};
  const channel = streamHealthProber.getChannelById(String(channelId || ''));
  if (!channel) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  const source =
    (sourceId ? channel.sources.find((s) => s.id === String(sourceId)) : null) ||
    channel.sources[channel.activeSourceIndex] ||
    channel.sources[0];
  if (!source) {
    res.status(404).json({ error: 'No active source available' });
    return;
  }
  const signed = streamHealthProber.createSignedStreamToken(channel.id, source.id, source.url, 300);
  res.json({
    ...signed,
    playbackUrl: source.requiresProxy ? signed.proxiedUrl : source.url,
    protocol: source.protocol,
    cdnName: source.cdnName,
  });
});

app.get('/api/platform/watch-party/:roomId', (req, res) => {
  const roomId = decodeURIComponent(req.params.roomId || 'global-match');
  res.json(realtimeScheduler.getPartySnapshot(roomId));
});

app.get('/api/admin/command-center', requireAdmin, (_req, res) => {
  res.json({
    matches: consensusEngine.getMatches(),
    reports: consensusEngine.getConsensusReports(),
    channels: streamHealthProber.getChannels(false),
    auditLogs: realtimeScheduler.getAuditLogs(80),
    telemetry: realtimeScheduler.getTelemetrySnapshot(),
    serverTime: new Date().toISOString(),
  });
});

app.post('/api/admin/consensus/override', requireAdmin, (req, res) => {
  const { matchId, homeScore, awayScore, minute, status } = req.body || {};
  if (!matchId || typeof homeScore !== 'number' || typeof awayScore !== 'number') {
    res.status(400).json({ error: 'matchId, homeScore, and awayScore are required' });
    return;
  }
  const updated = consensusEngine.applyManualOverride({
    matchId: String(matchId),
    homeScore,
    awayScore,
    minute: typeof minute === 'number' ? minute : 0,
    status,
    actor: 'Admin Operator',
  });
  if (!updated) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  realtimeScheduler.broadcastToChannel('scores', {
    type: 'scores:update',
    matches: consensusEngine.getMatches(),
    reports: consensusEngine.getConsensusReports(),
  });
  res.json({ ok: true, match: updated });
});

app.post('/api/admin/consensus/resync', requireAdmin, async (req, res) => {
  const { matchId } = req.body || {};
  if (!matchId) {
    const result = await consensusEngine.runConsensusCycle();
    realtimeScheduler.broadcastToChannel('scores', {
      type: 'scores:update',
      matches: result.matches,
      reports: result.reports,
    });
    res.json({ ok: true, reports: result.reports });
    return;
  }
  const report = await consensusEngine.forceResyncMatch(String(matchId), 'Admin Operator');
  if (!report) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  realtimeScheduler.broadcastToChannel('scores', {
    type: 'scores:update',
    matches: consensusEngine.getMatches(),
    reports: consensusEngine.getConsensusReports(),
  });
  res.json({ ok: true, report });
});

app.post('/api/admin/streams/switch', requireAdmin, (req, res) => {
  const { channelId, sourceId } = req.body || {};
  if (!channelId || !sourceId) {
    res.status(400).json({ error: 'channelId and sourceId are required' });
    return;
  }
  const updated = streamHealthProber.manualSwitchSource(String(channelId), String(sourceId), 'Admin Operator');
  if (!updated) {
    res.status(404).json({ error: 'Channel or source not found' });
    return;
  }
  res.json({ ok: true, channel: updated });
});

app.post('/api/admin/streams/import', requireAdmin, async (req, res) => {
  const { rawText } = req.body || {};
  if (typeof rawText !== 'string' || !rawText.trim()) {
    res.status(400).json({ error: 'Provide .m3u or JSON stream payload' });
    return;
  }
  const summary = await streamHealthProber.importSources(rawText, 'Admin Operator');
  realtimeScheduler.broadcastToChannel('streams', {
    type: 'streams:snapshot',
    channels: streamHealthProber.getChannels(true),
  });
  res.json({ ok: true, ...summary, channels: streamHealthProber.getChannels(false) });
});

app.post('/api/admin/streams/scan-dead', requireAdmin, async (_req, res) => {
  const summary = await streamHealthProber.runDeadLinkCleanerBot('Admin Operator');
  realtimeScheduler.broadcastToChannel('streams', {
    type: 'streams:snapshot',
    channels: streamHealthProber.getChannels(true),
  });
  res.json({ ok: true, ...summary, channels: streamHealthProber.getChannels(false) });
});

// Admin Live Ball Tracker Engine & Pluggable External Telemetry Ingestion
app.get('/api/admin/tracker/overview', requireAdmin, (_req, res) => {
  const base = ballTrackingService.getAdminOverview();
  const swarm = agentSwarmService.getOverview();
  res.json({
    ...base,
    stats: {
      ...base.stats,
      activeSwarmAgents: swarm.summary.activeCount,
      standbySwarmAgents: swarm.summary.standbyCount,
      totalSwarmAgents: swarm.summary.totalAgents,
    },
  });
});

app.patch('/api/admin/tracker/config', requireAdmin, (req, res) => {
  const body = req.body || {};
  const config = ballTrackingService.updateConfig({
    enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
    tickIntervalMs: body.tickIntervalMs !== undefined ? Number(body.tickIntervalMs) : undefined,
    showBallTrail: typeof body.showBallTrail === 'boolean' ? body.showBallTrail : undefined,
    disabledMatchIds: Array.isArray(body.disabledMatchIds) ? body.disabledMatchIds.map(String) : undefined,
  });
  res.json({ ok: true, config, overview: ballTrackingService.getAdminOverview() });
});

app.post('/api/admin/tracker/event/:matchId', requireAdmin, (req, res) => {
  const body = req.body || {};
  const validTypes: TrackerEventType[] = [
    'goal',
    'yellow_card',
    'red_card',
    'corner',
    'dangerous_attack',
    'attack',
    'ball_safe',
    'shot',
    'free_kick',
    'offside',
    'var',
    'half_time',
    'full_time',
    'injury_time',
    'kickoff',
  ];
  const type = validTypes.includes(body.type) ? (body.type as TrackerEventType) : 'dangerous_attack';
  const ev = ballTrackingService.triggerAdminEvent(req.params.matchId, {
    type,
    side: body.side === 'away' ? 'away' : body.side === 'neutral' ? 'neutral' : 'home',
    player: typeof body.player === 'string' ? body.player.trim().slice(0, 80) : undefined,
    title: typeof body.title === 'string' ? body.title.trim().slice(0, 80) : undefined,
    subtitle: typeof body.subtitle === 'string' ? body.subtitle.trim().slice(0, 120) : undefined,
  });
  if (!ev) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  res.json({ ok: true, event: ev });
});

app.post('/api/admin/tracker/ingest/:matchId', requireAdmin, (req, res) => {
  const body = req.body || {};
  const result = ballTrackingService.ingestExternalTelemetry(req.params.matchId, body);
  if (!result) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  res.json(result);
});

// Admin Real-Time Source Speed Ranking & Polling Intelligence
app.get('/api/admin/sources/intelligence', requireAdmin, (_req, res) => {
  res.json(sourceIntelligenceService.getSummary());
});

app.patch('/api/admin/sources/intelligence', requireAdmin, (req, res) => {
  const body = req.body || {};
  const config = sourceIntelligenceService.updateConfig({
    fastPollIntervalSec: body.fastPollIntervalSec !== undefined ? Number(body.fastPollIntervalSec) : undefined,
    autoPrioritizeFastest: typeof body.autoPrioritizeFastest === 'boolean' ? body.autoPrioritizeFastest : undefined,
    sourceBoosts: body.sourceBoosts && typeof body.sourceBoosts === 'object' ? body.sourceBoosts : undefined,
    disabledSources: Array.isArray(body.disabledSources) ? body.disabledSources.map(String) : undefined,
    allowIsraelInUefaCompetitions:
      typeof body.allowIsraelInUefaCompetitions === 'boolean' ? body.allowIsraelInUefaCompetitions : undefined,
  });
  res.json({ ok: true, config, summary: sourceIntelligenceService.getSummary() });
});

app.post('/api/admin/sources/boost', requireAdmin, (req, res) => {
  const { sourceId, delta } = req.body || {};
  if (typeof sourceId !== 'string' || !sourceId.trim()) {
    res.status(400).json({ error: 'sourceId is required' });
    return;
  }
  const config = sourceIntelligenceService.boostSource(sourceId.trim(), Number(delta) || 0);
  res.json({ ok: true, config, summary: sourceIntelligenceService.getSummary() });
});

app.post('/api/admin/sources/sync-now', requireAdmin, async (_req, res) => {
  const result = await goalLiveService.forceFastSyncNow();
  res.json({ ok: true, ...result, summary: sourceIntelligenceService.getSummary() });
});

// Admin 50-Agent Swarm, Adaptive Scaling, TV Pre-Warmer & 1s Cache Sweeper
app.get('/api/admin/agents/overview', requireAdmin, (_req, res) => {
  res.json(agentSwarmService.getOverview());
});

app.patch('/api/admin/agents/config', requireAdmin, (req, res) => {
  const body = req.body || {};
  const config = agentSwarmService.updateConfig({
    enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
    adaptiveScaling: typeof body.adaptiveScaling === 'boolean' ? body.adaptiveScaling : undefined,
    pollIntervalMs: body.pollIntervalMs !== undefined ? Number(body.pollIntervalMs) : undefined,
    maxConcurrency: body.maxConcurrency !== undefined ? Number(body.maxConcurrency) : undefined,
    auto1sCacheCleaner: typeof body.auto1sCacheCleaner === 'boolean' ? body.auto1sCacheCleaner : undefined,
    autoTvPrewarm: typeof body.autoTvPrewarm === 'boolean' ? body.autoTvPrewarm : undefined,
    autoGithubSync: typeof body.autoGithubSync === 'boolean' ? body.autoGithubSync : undefined,
    pausedAgentIds: Array.isArray(body.pausedAgentIds) ? body.pausedAgentIds.map(String) : undefined,
  });
  res.json({ ok: true, config, overview: agentSwarmService.getOverview() });
});

app.post('/api/admin/agents/:agentId/toggle', requireAdmin, (req, res) => {
  const agent = agentSwarmService.toggleAgentPaused(req.params.agentId);
  if (!agent) {
    res.status(404).json({ error: 'Agent not found' });
    return;
  }
  res.json({ ok: true, agent, overview: agentSwarmService.getOverview() });
});

app.patch('/api/admin/agents/:agentId', requireAdmin, (req, res) => {
  const body = req.body || {};
  const agent = agentSwarmService.updateAgentSettings(req.params.agentId, {
    role: typeof body.role === 'string' ? body.role : undefined,
    assignedTarget: typeof body.assignedTarget === 'string' ? body.assignedTarget : undefined,
    capabilities: Array.isArray(body.capabilities) ? body.capabilities : undefined,
    priority: body.priority === 'low' || body.priority === 'normal' || body.priority === 'high' ? body.priority : undefined,
    paused: typeof body.paused === 'boolean' ? body.paused : undefined,
  });
  if (!agent) {
    res.status(404).json({ error: 'Agent not found' });
    return;
  }
  res.json({ ok: true, agent, overview: agentSwarmService.getOverview() });
});

app.post('/api/admin/agents/assign', requireAdmin, (req, res) => {
  const body = req.body || {};
  const agentIds = Array.isArray(body.agentIds) ? body.agentIds.map(String) : [];
  const target = typeof body.target === 'string' ? body.target : 'auto';
  const updatedCount = agentSwarmService.assignMatchToAgents(agentIds, target);
  res.json({ ok: true, updatedCount, overview: agentSwarmService.getOverview() });
});

app.post('/api/admin/agents/sweep-now', requireAdmin, async (_req, res) => {
  const result = await agentSwarmService.triggerImmediateSweep();
  res.json({ ok: true, result, overview: agentSwarmService.getOverview() });
});

app.post('/api/admin/agents/cache-flush', requireAdmin, async (_req, res) => {
  const result = await agentSwarmService.flushAllCaches();
  res.json({ ok: true, result, overview: agentSwarmService.getOverview() });
});

// Unmatched API routes return clean JSON 404 instead of SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Mount Vite dev middleware in development or static dist/ in production
const isProd = process.env.NODE_ENV === 'production';
if (!isProd) {
  app.get('/@vite/client', (_req, res) => {
    res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (parsed.search ? '&' + parsed.search.slice(1) : '') + (parsed.hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
  });
  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: false,
      ws: false,
      watch: null,
    },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  const distDir = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Connect GoalLive REAL live + today's verified fixtures & per-source votes into the 24/7 Multi-Source Consensus Engine
consensusEngine.registerExternalFeedProvider(() => {
  try {
    const live = goalLiveService.getMatches({ status: 'live', limit: 24 });
    const today = goalLiveService.getMatches({ status: 'today', limit: 24 });
    const seen = new Set<string>();
    const combined = [...live, ...today].filter((m) => {
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
    return combined.slice(0, 20).map((m) => ({
      id: m.id,
      league: m.league_name || 'Live Football',
      leagueSlug: m.league_slug,
      leagueCountry: 'International',
      venue: m.venue || 'Stadium',
      kickoffIso: m.kickoff || new Date().toISOString(),
      status: m.status_short || m.status || 'LIVE',
      minute: Number(m.minute || 0),
      homeName: m.home_name,
      awayName: m.away_name,
      homeScore: Number(m.home_score ?? 0),
      awayScore: Number(m.away_score ?? 0),
      homeLogo: m.home_logo,
      awayLogo: m.away_logo,
      sourceVotes: (m.source_votes || []).map((v) => ({
        sourceId: v.sourceId,
        sourceName: v.sourceName,
        homeScore: Number(v.homeScore ?? m.home_score ?? 0),
        awayScore: Number(v.awayScore ?? m.away_score ?? 0),
        minute: Number(v.minute ?? m.minute ?? 0),
        status:
          v.status === 'finished'
            ? 'FT'
            : v.statusShort === 'HT'
            ? 'HT'
            : v.status === 'live'
            ? 'LIVE'
            : 'SCHEDULED',
        latencyMs: v.latencyMs || 120,
        fetchedAt: v.fetchedAt || new Date().toISOString(),
        isStale: false,
      })),
    }));
  } catch {
    return [];
  }
});

let lastConsensusSyncMs = 0;
goalLiveService.liveEvents.on('live-update', () => {
  const now = Date.now();
  if (now - lastConsensusSyncMs > 6000) {
    lastConsensusSyncMs = now;
    void consensusEngine.runConsensusCycle();
  }
});

const httpServer = http.createServer(app);
realtimeScheduler.attachWebSocketServer(httpServer);
realtimeScheduler.start();

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`GoalLive server + Realtime WS listening on http://0.0.0.0:${PORT}`);
});
