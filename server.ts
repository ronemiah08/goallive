import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createServer as createViteServer } from 'vite';
import { appReleaseService } from './server/appReleaseService.ts';
import {
  BRAND_ASSET_SLOTS,
  brandIdentityService,
  type BrandAssetSlot,
} from './server/brandIdentityService.ts';
import { footballSourcesService, type FootballSourceId } from './server/footballSourcesService.ts';
import { goalLiveService } from './server/goalliveService.ts';
import { channelAggregator } from './server/iptv/channelAggregator.ts';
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

const PORT = 3000;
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

// Football & Matchday APIs
app.get('/api/home', async (_req, res) => {
  try {
    const bundle = await goalLiveService.getHomeBundle();
    res.json(bundle);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load matchday feed' });
  }
});

app.get('/api/matches', (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const league = typeof req.query.league === 'string' ? req.query.league : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const date = typeof req.query.date === 'string' ? req.query.date : undefined;
  const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined;
  const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : undefined;
  res.json({ matches: goalLiveService.getMatches({ status, league, q, date, fromDate, toDate, limit }) });
});

app.get('/api/matches/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const matchIdFilter = typeof req.query.matchId === 'string' ? req.query.matchId : null;

  const sendEvent = (eventName: string, data: unknown) => {
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Client disconnected
    }
  };

  // Send immediate live snapshot upon connection
  const initialLive = goalLiveService.getMatches({ status: 'live', limit: 24 });
  const targetMatch = matchIdFilter
    ? goalLiveService.getMatches({ status: 'all', limit: 250 }).find((m) => m.id === matchIdFilter) || null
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
      ? (payload.events || []).filter((e: any) => e.matchId === matchIdFilter)
      : payload.events || [];
    const updatedTarget = matchIdFilter
      ? goalLiveService.getMatches({ status: 'all', limit: 250 }).find((m) => m.id === matchIdFilter) || null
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
  const detail = await goalLiveService.getLeagueDetail(req.params.slug);
  res.json(detail);
});

app.get('/api/standings', async (req, res) => {
  const league = typeof req.query.league === 'string' ? req.query.league : 'premier-league';
  const rows = await goalLiveService.getStandings(league);
  res.json({ league, rows });
});

app.get('/api/teams', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  res.json({ teams: goalLiveService.getTeams(q) });
});

app.get('/api/teams/:id', async (req, res) => {
  const detail = await goalLiveService.getTeamById(req.params.id);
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

app.get('/api/competitions/:slug/bracket', (req, res) => {
  res.json(editorialService.getKnockoutBracket(req.params.slug));
});

// Live TV & Multi-Source IPTV APIs
app.get('/api/tv/channels', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const country = typeof req.query.country === 'string' ? req.query.country : undefined;
  const pack = typeof req.query.pack === 'string' ? req.query.pack : undefined;
  const hlsOnly = req.query.hlsOnly === 'true';
  const limit = req.query.limit ? Number(req.query.limit) : 60;
  const offset = req.query.offset ? Number(req.query.offset) : 0;
  res.json(iptvService.queryChannels({ q, category, country, pack, hlsOnly, limit, offset }));
});

app.get('/api/tv/channels/:id', (req, res) => {
  const ch = iptvService.getChannelById(req.params.id);
  if (!ch) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json({ channel: ch });
});

app.post('/api/tv/channels/:id/session', (req, res) => {
  const session = channelAggregator.startPlaybackSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json(session);
});

app.post('/api/tv/channels/:id/failover', (req, res) => {
  const { failedSourceId, reason, excludeSourceIds } = req.body || {};
  const allowedReasons = ['fatal_error', 'segment_error', 'timeout', 'buffering', 'manual_next'] as const;
  const safeReason = allowedReasons.includes(reason) ? reason : 'fatal_error';
  const safeExcludes = Array.isArray(excludeSourceIds)
    ? excludeSourceIds.filter((x): x is string => typeof x === 'string').slice(0, 50)
    : [];

  const next = channelAggregator.failoverPlayback({
    channelId: req.params.id,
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

app.post('/api/tv/import-url', async (req, res) => {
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

app.post('/api/tv/channels', async (req, res) => {
  try {
    const { name, stream_url, logo, country, group } = req.body || {};
    if (typeof name !== 'string' || typeof stream_url !== 'string') {
      res.status(400).json({ error: 'Channel name and stream_url are required' });
      return;
    }
    const channel = await iptvService.addSingleChannel({ name, stream_url, logo, country, group });
    res.status(201).json({ channel });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add channel' });
  }
});

app.delete('/api/tv/channels/:id', (req, res) => {
  const ok = iptvService.removeChannel(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json({ removed: true });
});

function rewriteM3u8Manifest(text: string, base: string, safeReferer?: string): string {
  const refSuffix = safeReferer ? `&referer=${encodeURIComponent(safeReferer)}` : '';
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        if (trimmed.includes('URI="')) {
          return trimmed.replace(/URI="([^"]+)"/g, (_m, uri) => {
            try {
              const abs = new URL(uri, base).toString();
              return `URI="/api/tv/proxy?url=${encodeURIComponent(abs)}${refSuffix}"`;
            } catch {
              return `URI="${uri}"`;
            }
          });
        }
        return line;
      }
      try {
        const abs = new URL(trimmed, base).toString();
        return `/api/tv/proxy?url=${encodeURIComponent(abs)}${refSuffix}`;
      } catch {
        return line;
      }
    })
    .join('\n');
}

// Safe HTTPS Stream & HLS Manifest Proxy (prevents mixed-content & CORS blocks on http:// IPTV streams)
app.get('/api/tv/proxy', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  let safeUrl: URL;
  try {
    safeUrl = await assertSafePublicHttpUrl(rawUrl);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid stream URL' });
    return;
  }

  const storedHeaders = channelAggregator.getStreamHeadersForUrl(safeUrl.toString());
  const rawReferer =
    (typeof req.query.referer === 'string' && req.query.referer.trim()) ||
    storedHeaders?.referer ||
    '';
  let safeRefererStr: string | undefined;
  if (rawReferer) {
    try {
      const safeRefUrl = await assertSafePublicHttpUrl(rawReferer);
      safeRefererStr = safeRefUrl.toString();
    } catch {
      safeRefererStr = undefined;
    }
  }

  const connectController = new AbortController();
  const connectTimer = setTimeout(() => connectController.abort(new Error('Upstream connection timeout')), 12000);
  req.on('close', () => {
    clearTimeout(connectTimer);
    connectController.abort();
  });

  try {
    const upstreamHeaders: Record<string, string> = {
      'User-Agent': storedHeaders?.userAgent || 'VLC/3.0.18 LibVLC/3.0.18',
      Accept: '*/*',
    };
    if (safeRefererStr) {
      upstreamHeaders.Referer = safeRefererStr;
    }

    const upstream = await fetch(safeUrl.toString(), {
      headers: upstreamHeaders,
      redirect: 'follow',
      signal: connectController.signal,
    });
    clearTimeout(connectTimer);

    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: `Upstream stream returned HTTP ${upstream.status}` });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const declaredPlaylist =
      contentType.includes('mpegurl') ||
      safeUrl.pathname.toLowerCase().endsWith('.m3u8') ||
      safeUrl.pathname.toLowerCase().endsWith('.m3u');

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');

    const base = upstream.url || safeUrl.toString();

    if (declaredPlaylist) {
      const text = await upstream.text();
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.send(rewriteM3u8Manifest(text, base, safeRefererStr));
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
      res.send(rewriteM3u8Manifest(text, base, safeRefererStr));
      return;
    }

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
    req.on('close', () => {
      void reader.cancel().catch(() => {});
    });
    nodeStream.pipe(res);
  } catch (err) {
    clearTimeout(connectTimer);
    if (!res.headersSent) {
      res.status(504).json({ error: err instanceof Error ? err.message : 'Stream proxy timeout' });
    }
  }
});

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

app.get('/api/admin/iptv/channels', requireAdmin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const multiSourceOnly = req.query.multiSourceOnly === 'true';
  const limit = req.query.limit ? Number(req.query.limit) : 50;
  res.json({ channels: channelAggregator.getAdminChannels({ q, multiSourceOnly, limit }) });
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`GoalLive server listening on http://0.0.0.0:${PORT}`);
});
