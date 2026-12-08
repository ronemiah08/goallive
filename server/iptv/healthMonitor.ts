import { assertSafePublicHttpUrl } from '../security.ts';
import type { HealthMonitorConfig, StreamHealthStatus, StreamSourceRecord } from './types.ts';

export const DEFAULT_HEALTH_CONFIG: HealthMonitorConfig = {
  intervalMs: 120_000, // background sweep every 2 minutes
  timeoutMs: 6500, // per-request timeout
  retryLimit: 2, // failover retry limit per probe
  failureThreshold: 2, // consecutive failures before marking offline
  recoveryIntervalMs: 90_000, // base cooldown before retrying failed sources
  maxConcurrentChecks: 4, // bounded concurrency so checking never saturates network
  cacheTtlMs: 90_000, // cache health result for 90s
};

export interface StreamProbeResult {
  status: StreamHealthStatus;
  latencyMs: number | null;
  startupMs: number | null;
  resolution: string | null;
  bandwidthBps: number | null;
  note: string;
}

const inFlightProbes = new Map<string, Promise<StreamProbeResult>>();
const probeCache = new Map<string, { expiresAt: number; result: StreamProbeResult }>();
const hostLastProbe = new Map<string, number>();

function parseResolutionFromM3u8(text: string): { resolution: string | null; bandwidthBps: number | null; variantUrl: string | null } {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let bestHeight = 0;
  let bestBandwidth = 0;
  let bestVariant: string | null = null;
  let pendingInfo: string | null = null;

  for (const line of lines) {
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      pendingInfo = line;
      continue;
    }
    if (pendingInfo && line && !line.startsWith('#')) {
      const resMatch = pendingInfo.match(/RESOLUTION=\d+x(\d+)/i);
      const bwMatch = pendingInfo.match(/BANDWIDTH=(\d+)/i);
      const height = resMatch ? Number(resMatch[1]) : 0;
      const bw = bwMatch ? Number(bwMatch[1]) : 0;
      if (!bestVariant || height > bestHeight || (height === bestHeight && bw > bestBandwidth)) {
        bestHeight = height;
        bestBandwidth = bw;
        bestVariant = line;
      }
      pendingInfo = null;
    }
  }

  let resolution: string | null = null;
  if (bestHeight >= 2160) resolution = '2160p';
  else if (bestHeight >= 1080) resolution = '1080p';
  else if (bestHeight >= 720) resolution = '720p';
  else if (bestHeight >= 480) resolution = '480p';
  else if (bestHeight > 0) resolution = `${bestHeight}p`;

  return {
    resolution,
    bandwidthBps: bestBandwidth > 0 ? bestBandwidth : null,
    variantUrl: bestVariant,
  };
}

function extractFirstMediaSegment(text: string): string | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let expectUri = false;
  for (const line of lines) {
    if (line.startsWith('#EXT-X-MAP:')) {
      const m = line.match(/URI="([^"]+)"/i);
      if (m?.[1]) return m[1];
    }
    if (line.startsWith('#EXTINF:')) {
      expectUri = true;
      continue;
    }
    if (expectUri && line && !line.startsWith('#')) {
      return line;
    }
  }
  return null;
}

async function buildProbeHeaders(
  streamHeaders?: StreamSourceRecord['streamHeaders'],
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'User-Agent': streamHeaders?.userAgent || 'VLC/3.0.18 LibVLC/3.0.18',
    Accept: '*/*',
    ...extra,
  };
  if (streamHeaders?.referer) {
    try {
      const safeRef = await assertSafePublicHttpUrl(streamHeaders.referer);
      headers.Referer = safeRef.toString();
    } catch {
      // Ignore unsafe referer cleanly
    }
  }
  return headers;
}

async function probeSegmentByteRange(
  segmentUrl: string,
  timeoutMs: number,
  streamHeaders?: StreamSourceRecord['streamHeaders']
): Promise<{ ok: boolean; status: number; note: string }> {
  const safeSeg = await assertSafePublicHttpUrl(segmentUrl);
  const headers = await buildProbeHeaders(streamHeaders, { Range: 'bytes=0-1023' });
  const res = await fetch(safeSeg.toString(), {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok && res.status !== 206) {
    return { ok: false, status: res.status, note: `Segment returned HTTP ${res.status}` };
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    return { ok: false, status: res.status, note: 'Segment returned HTML error page instead of media' };
  }
  if (res.body) {
    const reader = res.body.getReader();
    const first = await reader.read().catch(() => ({ done: true, value: undefined }));
    void reader.cancel().catch(() => {});
    if (!first.value || first.value.byteLength === 0) {
      return { ok: false, status: res.status, note: 'Segment payload was empty' };
    }
  }
  return { ok: true, status: res.status, note: 'Media segment verified' };
}

async function validateM3u8Content(
  text: string,
  baseUrl: string,
  timeoutMs: number,
  depth = 0,
  streamHeaders?: StreamSourceRecord['streamHeaders']
): Promise<{ ok: boolean; degraded?: boolean; resolution: string | null; bandwidthBps: number | null; note: string }> {
  if (!text.trimStart().startsWith('#EXTM3U')) {
    return { ok: false, resolution: null, bandwidthBps: null, note: 'Invalid HLS manifest (missing #EXTM3U)' };
  }

  // Master playlist -> pick variant and follow once
  if (text.includes('#EXT-X-STREAM-INF') && depth < 2) {
    const masterInfo = parseResolutionFromM3u8(text);
    if (!masterInfo.variantUrl) {
      return { ok: false, resolution: null, bandwidthBps: null, note: 'Master playlist has no variant streams' };
    }
    const variantAbs = new URL(masterInfo.variantUrl, baseUrl).toString();
    const safeVar = await assertSafePublicHttpUrl(variantAbs);
    const varHeaders = await buildProbeHeaders(streamHeaders);
    const varRes = await fetch(safeVar.toString(), {
      headers: varHeaders,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!varRes.ok) {
      return {
        ok: false,
        resolution: masterInfo.resolution,
        bandwidthBps: masterInfo.bandwidthBps,
        note: `Variant playlist returned HTTP ${varRes.status}`,
      };
    }
    const varText = await varRes.text();
    const sub = await validateM3u8Content(varText, varRes.url || safeVar.toString(), timeoutMs, depth + 1, streamHeaders);
    return {
      ...sub,
      resolution: sub.resolution || masterInfo.resolution,
      bandwidthBps: sub.bandwidthBps || masterInfo.bandwidthBps,
    };
  }

  const firstSegment = extractFirstMediaSegment(text);
  if (!firstSegment) {
    return { ok: false, resolution: null, bandwidthBps: null, note: 'Playlist contains zero playable media segments' };
  }
  const segAbs = new URL(firstSegment, baseUrl).toString();
  const segCheck = await probeSegmentByteRange(segAbs, timeoutMs, streamHeaders);
  if (!segCheck.ok) {
    return { ok: false, resolution: null, bandwidthBps: null, note: segCheck.note };
  }
  return { ok: true, resolution: null, bandwidthBps: null, note: 'Valid manifest & playable media segment' };
}

async function runSingleStreamProbe(source: StreamSourceRecord, config: HealthMonitorConfig): Promise<StreamProbeResult> {
  const startedAt = Date.now();
  let safeUrl: URL;
  try {
    safeUrl = await assertSafePublicHttpUrl(source.streamUrl);
  } catch (err) {
    return {
      status: 'offline',
      latencyMs: null,
      startupMs: null,
      resolution: source.resolution,
      bandwidthBps: source.bandwidthBps,
      note: err instanceof Error ? err.message : 'Unsafe or malformed stream URL',
    };
  }

  // Gentle per-host rate limiting (150ms spacing) so we don't hammer streaming servers
  const lastAt = hostLastProbe.get(safeUrl.hostname) || 0;
  const elapsedHost = Date.now() - lastAt;
  if (elapsedHost < 150) {
    await new Promise((r) => setTimeout(r, 150 - elapsedHost));
  }
  hostLastProbe.set(safeUrl.hostname, Date.now());

  if (source.protocol === 'youtube' || source.protocol === 'twitch') {
    try {
      const res = await fetch(safeUrl.toString(), {
        method: 'GET',
        headers: { 'User-Agent': 'GoalLive/1.0' },
        signal: AbortSignal.timeout(config.timeoutMs),
      });
      const latencyMs = Date.now() - startedAt;
      return {
        status: res.ok ? 'healthy' : 'offline',
        latencyMs,
        startupMs: latencyMs,
        resolution: source.resolution,
        bandwidthBps: source.bandwidthBps,
        note: res.ok ? 'Embed platform reachable' : `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        status: 'offline',
        latencyMs: null,
        startupMs: null,
        resolution: source.resolution,
        bandwidthBps: source.bandwidthBps,
        note: err instanceof Error ? err.message : 'Timeout',
      };
    }
  }

  try {
    const reqHeaders = await buildProbeHeaders(source.streamHeaders);
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      headers: reqHeaders,
      redirect: 'follow',
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    const latencyMs = Date.now() - startedAt;

    if (!res.ok || !res.body) {
      return {
        status: 'offline',
        latencyMs,
        startupMs: null,
        resolution: source.resolution,
        bandwidthBps: source.bandwidthBps,
        note: `Upstream returned HTTP ${res.status}`,
      };
    }

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isManifestDeclared =
      source.protocol === 'hls' ||
      ct.includes('mpegurl') ||
      safeUrl.pathname.toLowerCase().endsWith('.m3u8');

    // Read first chunk to verify either #EXTM3U manifest or real binary media stream (never accept HTML 200 error pages!)
    const reader = res.body.getReader();
    const first = await reader.read();
    if (first.done || !first.value || first.value.byteLength === 0) {
      void reader.cancel().catch(() => {});
      return {
        status: 'offline',
        latencyMs,
        startupMs: null,
        resolution: source.resolution,
        bandwidthBps: source.bandwidthBps,
        note: 'Stream returned empty response body',
      };
    }

    const headSample = new TextDecoder('utf-8', { fatal: false }).decode(first.value.slice(0, 128)).trimStart();
    if (headSample.startsWith('#EXTM3U') || isManifestDeclared) {
      const chunks: Uint8Array[] = [first.value];
      let bytes = first.value.byteLength;
      while (bytes < 512 * 1024) {
        const next = await reader.read();
        if (next.done || !next.value) break;
        chunks.push(next.value);
        bytes += next.value.byteLength;
      }
      void reader.cancel().catch(() => {});
      const manifestText = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
      const m3uCheck = await validateM3u8Content(
        manifestText,
        res.url || safeUrl.toString(),
        config.timeoutMs,
        0,
        source.streamHeaders
      );
      const startupMs = Date.now() - startedAt;
      if (!m3uCheck.ok) {
        return {
          status: 'offline',
          latencyMs,
          startupMs,
          resolution: m3uCheck.resolution || source.resolution,
          bandwidthBps: m3uCheck.bandwidthBps || source.bandwidthBps,
          note: m3uCheck.note,
        };
      }
      const status: StreamHealthStatus = startupMs > 4000 ? 'degraded' : 'healthy';
      return {
        status,
        latencyMs,
        startupMs,
        resolution: m3uCheck.resolution || source.resolution,
        bandwidthBps: m3uCheck.bandwidthBps || source.bandwidthBps,
        note: status === 'degraded' ? `Slow startup (${startupMs}ms) — ${m3uCheck.note}` : m3uCheck.note,
      };
    }

    // Direct stream (TS/MP4/AAC/etc.) - reject HTML error pages!
    void reader.cancel().catch(() => {});
    if (ct.includes('text/html') || headSample.startsWith('<!DOCTYPE') || headSample.startsWith('<html')) {
      return {
        status: 'offline',
        latencyMs,
        startupMs: null,
        resolution: source.resolution,
        bandwidthBps: source.bandwidthBps,
        note: 'Stream URL returned HTML webpage instead of media',
      };
    }

    const startupMs = Date.now() - startedAt;
    return {
      status: startupMs > 4000 ? 'degraded' : 'healthy',
      latencyMs,
      startupMs,
      resolution: source.resolution,
      bandwidthBps: source.bandwidthBps,
      note: 'Direct media byte stream verified',
    };
  } catch (err) {
    return {
      status: 'offline',
      latencyMs: null,
      startupMs: null,
      resolution: source.resolution,
      bandwidthBps: source.bandwidthBps,
      note: err instanceof Error ? err.message : 'Stream probe timed out',
    };
  }
}

export async function checkStreamHealthWithDedupe(
  source: StreamSourceRecord,
  config: HealthMonitorConfig,
  bypassCache = false
): Promise<StreamProbeResult> {
  if (!bypassCache) {
    const cached = probeCache.get(source.streamUrl);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  const existing = inFlightProbes.get(source.streamUrl);
  if (existing) return existing;

  const p = runSingleStreamProbe(source, config)
    .then((result) => {
      probeCache.set(source.streamUrl, {
        expiresAt: Date.now() + config.cacheTtlMs,
        result,
      });
      return result;
    })
    .finally(() => {
      inFlightProbes.delete(source.streamUrl);
    });

  inFlightProbes.set(source.streamUrl, p);
  return p;
}

/**
 * Weighted stream ranking engine.
 * Reliability, availability, startup speed, and low buffering strongly outweigh raw resolution
 * so a rock-solid 720p stream always outranks an unstable/buffering 1080p stream.
 */
export function computeStreamHealthScore(src: StreamSourceRecord, now = Date.now()): number {
  if (src.disabled || src.removedFromSource) return -1;

  // Base availability score
  let score = 0;
  if (src.healthStatus === 'healthy') score += 58;
  else if (src.healthStatus === 'unchecked') score += 38;
  else if (src.healthStatus === 'degraded') score += 24;
  else score += 2; // offline

  // Cooldown penalty for recently failed streams
  if (src.cooldownUntil > now && src.healthStatus === 'offline') {
    score -= 20;
  }

  // Historical segment/playback reliability (0..22 pts)
  score += Math.round(Math.max(0, Math.min(1, src.segmentSuccessRate)) * 22);

  // Startup & latency performance (0..14 pts)
  const effectiveSpeed = src.startupMs ?? src.latencyMs;
  if (effectiveSpeed !== null) {
    if (effectiveSpeed <= 600) score += 14;
    else if (effectiveSpeed <= 1200) score += 11;
    else if (effectiveSpeed <= 2200) score += 7;
    else if (effectiveSpeed <= 3800) score += 3;
    else score -= 4;
  } else {
    score += 4;
  }

  // Buffering & failure penalties
  score -= Math.min(24, src.bufferingCount * 5);
  score -= Math.min(20, src.consecutiveFailures * 7);

  // Resolution/bitrate tie-breaker (max +5 pts so reliability always dominates)
  const res = (src.resolution || '').toLowerCase();
  if (res.includes('2160') || res.includes('4k')) score += 5;
  else if (res.includes('1080')) score += 4;
  else if (res.includes('720')) score += 3;
  else if (res.includes('480')) score += 1;

  // Admin priority bias (-8..+8 around neutral 50)
  score += Math.round(((src.priority ?? 50) - 50) * 0.16);

  return Math.max(0, Math.min(100, Math.round(score)));
}

export function applyProbeResultToSource(
  src: StreamSourceRecord,
  probe: StreamProbeResult,
  config: HealthMonitorConfig
): void {
  const nowIso = new Date().toISOString();
  src.lastCheckedAt = nowIso;
  if (probe.resolution) src.resolution = probe.resolution;
  if (probe.bandwidthBps) src.bandwidthBps = probe.bandwidthBps;
  if (probe.latencyMs !== null) src.latencyMs = probe.latencyMs;
  if (probe.startupMs !== null) src.startupMs = probe.startupMs;

  if (probe.status === 'healthy' || probe.status === 'degraded') {
    src.healthStatus = probe.status;
    src.lastSuccessAt = nowIso;
    src.lastError = probe.status === 'degraded' ? probe.note : null;
    src.consecutiveFailures = 0;
    src.cooldownUntil = 0;
    src.segmentSuccessRate = Math.min(1, Number((src.segmentSuccessRate * 0.7 + 0.3).toFixed(2)));
  } else {
    src.failureCount += 1;
    src.consecutiveFailures += 1;
    src.lastFailedAt = nowIso;
    src.lastError = probe.note;
    src.segmentSuccessRate = Math.max(0, Number((src.segmentSuccessRate * 0.7).toFixed(2)));
    if (src.consecutiveFailures >= config.failureThreshold || !src.lastSuccessAt) {
      src.healthStatus = 'offline';
      const backoffFactor = Math.pow(2, Math.min(Math.max(0, src.consecutiveFailures - config.failureThreshold), 4));
      src.cooldownUntil = Date.now() + config.recoveryIntervalMs * backoffFactor;
    } else {
      src.healthStatus = 'degraded';
      src.cooldownUntil = Date.now() + Math.round(config.recoveryIntervalMs * 0.5);
    }
  }

  src.history = [
    {
      ts: nowIso,
      status: src.healthStatus,
      latencyMs: probe.latencyMs,
      startupMs: probe.startupMs,
      note: probe.note,
    },
    ...src.history,
  ].slice(0, 20);

  src.healthScore = computeStreamHealthScore(src);
}
