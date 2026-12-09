import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { assertSafePublicHttpUrl } from '../../server/security.ts';
import { SEED_STREAM_CHANNELS } from '../data/seedSources.ts';
import type {
  AdminAuditLog,
  SignedTokenPayload,
  StreamChannel,
  StreamProtocol,
  StreamSourceCandidate,
  VideoResolutionTier,
} from '../types/platform.ts';

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.STREAM_TOKEN_SECRET?.trim() || RUNTIME_FALLBACK_SECRET;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseResolutionFromManifest(text: string): {
  resolution: VideoResolutionTier;
  bandwidthKbps: number;
} {
  let maxHeight = 0;
  let maxBandwidth = 0;
  let is60fps = false;

  const resMatches = text.matchAll(/RESOLUTION=\d+x(\d+)/gi);
  for (const m of resMatches) {
    const h = Number(m[1] || 0);
    if (h > maxHeight) maxHeight = h;
  }
  const dashHeightMatches = text.matchAll(/height="(\d+)"/gi);
  for (const m of dashHeightMatches) {
    const h = Number(m[1] || 0);
    if (h > maxHeight) maxHeight = h;
  }
  const bwMatches = text.matchAll(/(?:BANDWIDTH|bandwidth)[=:]"?(\d+)"?/gi);
  for (const m of bwMatches) {
    const b = Number(m[1] || 0);
    if (b > maxBandwidth) maxBandwidth = b;
  }
  if (/FRAME-RATE=(?:5[0-9]|60)|frameRate="(?:50|60|60000\/1001)"/i.test(text)) {
    is60fps = true;
  }

  const bandwidthKbps = maxBandwidth > 0 ? Math.round(maxBandwidth / 1000) : 3200;
  let resolution: VideoResolutionTier = '720p';
  if (maxHeight >= 2160) resolution = '4K';
  else if (maxHeight >= 1080) resolution = is60fps ? '1080p60' : '1080p';
  else if (maxHeight >= 720) resolution = '720p';
  else if (maxHeight >= 480) resolution = '480p';
  else if (maxHeight > 0) resolution = 'SD';
  else if (bandwidthKbps >= 8000) resolution = '4K';
  else if (bandwidthKbps >= 4200) resolution = '1080p';

  return { resolution, bandwidthKbps };
}

export class StreamHealthProberService extends EventEmitter {
  private channels = new Map<string, StreamChannel>();
  private probeCycleCount = 0;
  private lastAvgTtfbMs = 124;

  constructor() {
    super();
    for (const ch of SEED_STREAM_CHANNELS) {
      this.channels.set(ch.id, structuredClone(ch));
    }
  }

  public getChannels(onlyOnline = false): StreamChannel[] {
    const list = Array.from(this.channels.values());
    if (!onlyOnline) return list;
    return list.filter((ch) =>
      ch.sources.some((s) => s.health.state === 'ONLINE' || s.health.state === 'DEGRADED')
    );
  }

  public getChannelById(id: string): StreamChannel | undefined {
    return this.channels.get(id);
  }

  public getProbeCycleCount(): number {
    return this.probeCycleCount;
  }

  public getLastAvgTtfbMs(): number {
    return this.lastAvgTtfbMs;
  }

  private emitAudit(log: Omit<AdminAuditLog, 'id' | 'timestamp'>): void {
    this.emit('audit', {
      id: uid('audit'),
      timestamp: new Date().toISOString(),
      ...log,
    } satisfies AdminAuditLog);
  }

  /**
   * Anti-Leech HMAC-SHA256 expiring stream token generator
   */
  public createSignedStreamToken(
    channelId: string,
    sourceId: string,
    rawUrl: string,
    ttlSec = 300
  ): SignedTokenPayload {
    const safeTtl = Math.max(30, Math.min(3600, ttlSec));
    const exp = Math.floor(Date.now() / 1000) + safeTtl;
    const payload = `${rawUrl}|${exp}`;
    const sig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payload)
      .digest('hex')
      .slice(0, 32);

    const proxiedUrl = `/api/tv/proxy?url=${encodeURIComponent(rawUrl)}&exp=${exp}&sig=${sig}`;
    return {
      channelId,
      sourceId,
      url: rawUrl,
      exp,
      sig,
      proxiedUrl,
    };
  }

  /**
   * Constant-time HMAC-SHA256 verification for anti-leech stream tokens
   */
  public verifySignedStreamToken(rawUrl: string, expRaw: string, sigRaw: string): boolean {
    const exp = Number(expRaw);
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
      return false;
    }
    const expected = crypto
      .createHmac('sha256', getSigningSecret())
      .update(`${rawUrl}|${exp}`)
      .digest('hex')
      .slice(0, 32);

    const a = Buffer.from(sigRaw || '', 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  /**
   * Probes a single HLS/DASH source within a tight budget (<1.8s):
   * 1) SSRF safety validation
   * 2) HTTP 200 OK & valid #EXTM3U / <MPD> check
   * 3) Live segment sequence advancement & resolution/bandwidth detection
   */
  public async probeSource(source: StreamSourceCandidate): Promise<StreamSourceCandidate> {
    const t0 = Date.now();
    try {
      await assertSafePublicHttpUrl(source.url);
    } catch (err) {
      source.health = {
        ...source.health,
        state: 'OFFLINE',
        httpStatus: 403,
        validManifest: false,
        segmentsAdvancing: false,
        ttfbMs: Date.now() - t0,
        checkedAt: new Date().toISOString(),
        consecutiveFailures: source.health.consecutiveFailures + 1,
        errorReason: err instanceof Error ? err.message : 'Blocked unsafe URL',
      };
      return source;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    try {
      const res = await fetch(source.url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          Accept: 'application/vnd.apple.mpegurl, application/dash+xml, */*',
          ...(source.headers || {}),
        },
      });
      const ttfbMs = Date.now() - t0;
      const body = res.ok ? (await res.text()).slice(0, 64_000) : '';
      const trimmed = body.trimStart();
      const isHls = trimmed.startsWith('#EXTM3U');
      const isDash = trimmed.includes('<MPD') || trimmed.includes('urn:mpeg:dash');
      const validManifest = res.ok && (isHls || isDash);

      if (!validManifest) {
        source.health = {
          ...source.health,
          state: 'OFFLINE',
          httpStatus: res.status,
          validManifest: false,
          segmentsAdvancing: false,
          ttfbMs,
          checkedAt: new Date().toISOString(),
          consecutiveFailures: source.health.consecutiveFailures + 1,
          errorReason: res.ok ? 'Invalid HLS/DASH manifest payload' : `HTTP ${res.status}`,
        };
        return source;
      }

      const seqMatch = body.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/);
      const currentSeq = seqMatch ? Number(seqMatch[1]) : null;
      const prevSeq = source.health.lastMediaSequence;
      const segmentsAdvancing =
        currentSeq === null ? true : prevSeq === null ? true : currentSeq >= prevSeq;

      const parsed = parseResolutionFromManifest(body);
      source.health = {
        state: ttfbMs > 1300 ? 'DEGRADED' : 'ONLINE',
        httpStatus: res.status,
        validManifest: true,
        segmentsAdvancing,
        lastMediaSequence: currentSeq ?? prevSeq,
        ttfbMs,
        detectedResolution: parsed.resolution || source.health.detectedResolution,
        bandwidthKbps: parsed.bandwidthKbps || source.health.bandwidthKbps,
        checkedAt: new Date().toISOString(),
        consecutiveFailures: 0,
        errorReason: undefined,
      };
      return source;
    } catch (err) {
      source.health = {
        ...source.health,
        state: 'OFFLINE',
        httpStatus: 0,
        validManifest: false,
        segmentsAdvancing: false,
        ttfbMs: Date.now() - t0,
        checkedAt: new Date().toISOString(),
        consecutiveFailures: source.health.consecutiveFailures + 1,
        errorReason: err instanceof Error ? err.message : 'Probe timeout',
      };
      return source;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Probes all channels concurrently (bounded batch) and promotes the fastest healthy backup in <1s if active drops.
   */
  public async probeAllChannels(): Promise<StreamChannel[]> {
    this.probeCycleCount += 1;
    const allChannels = Array.from(this.channels.values());
    const ttfbSamples: number[] = [];

    for (const channel of allChannels) {
      await Promise.allSettled(channel.sources.map((src) => this.probeSource(src)));

      for (const s of channel.sources) {
        if (s.health.state === 'ONLINE' || s.health.state === 'DEGRADED') {
          ttfbSamples.push(s.health.ttfbMs);
        }
      }

      const active = channel.sources[channel.activeSourceIndex];
      const activeBroken = !active || active.health.state === 'OFFLINE';
      if (activeBroken && channel.sources.length > 1) {
        // Pick fastest healthy backup
        let bestIdx = -1;
        let bestTtfb = Infinity;
        channel.sources.forEach((src, idx) => {
          if (idx === channel.activeSourceIndex) return;
          if (src.health.state === 'ONLINE' || src.health.state === 'DEGRADED') {
            if (src.health.ttfbMs < bestTtfb) {
              bestTtfb = src.health.ttfbMs;
              bestIdx = idx;
            }
          }
        });

        if (bestIdx >= 0) {
          const prevSource = active;
          const nextSource = channel.sources[bestIdx];
          channel.activeSourceIndex = bestIdx;
          const reason = prevSource?.health.errorReason || 'Upstream dropped / timed out';
          this.emit('failover', {
            channelId: channel.id,
            fromSourceId: prevSource?.id || 'unknown',
            toSourceId: nextSource.id,
            reason,
            channel,
          });
          this.emitAudit({
            category: 'FAILOVER',
            severity: 'WARNING',
            title: `Auto-Failover: ${channel.name}`,
            detail: `Promoted ${nextSource.label} (${nextSource.health.detectedResolution}, ${nextSource.health.ttfbMs}ms TTFB) after ${prevSource?.label || 'Primary'} failed (${reason}).`,
            entityId: channel.id,
            latencyMs: nextSource.health.ttfbMs,
          });
        }
      }
    }

    if (ttfbSamples.length > 0) {
      this.lastAvgTtfbMs = Math.round(
        ttfbSamples.reduce((a, b) => a + b, 0) / ttfbSamples.length
      );
    }

    return allChannels;
  }

  public manualSwitchSource(
    channelId: string,
    sourceId: string,
    actor = 'Admin'
  ): StreamChannel | null {
    const channel = this.channels.get(channelId);
    if (!channel) return null;
    const idx = channel.sources.findIndex((s) => s.id === sourceId);
    if (idx < 0) return null;
    const prev = channel.sources[channel.activeSourceIndex];
    channel.activeSourceIndex = idx;
    const next = channel.sources[idx];
    this.emit('failover', {
      channelId: channel.id,
      fromSourceId: prev?.id || 'none',
      toSourceId: next.id,
      reason: `Manual switch by ${actor}`,
      channel,
    });
    this.emitAudit({
      category: 'ADMIN',
      severity: 'INFO',
      title: `Manual Source Switch: ${channel.name}`,
      detail: `${actor} routed ${channel.name} to ${next.label} (${next.cdnName}).`,
      entityId: channel.id,
      latencyMs: next.health.ttfbMs,
    });
    return channel;
  }

  /**
   * Bulk .m3u or JSON source importer with SSRF verification + live health probe
   */
  public async importSources(rawText: string, actor = 'Admin'): Promise<{
    addedChannels: number;
    addedSources: number;
    rejected: number;
  }> {
    let addedChannels = 0;
    let addedSources = 0;
    let rejected = 0;
    const trimmed = (rawText || '').trim();
    if (!trimmed) return { addedChannels, addedSources, rejected };

    const entries: Array<{ name: string; url: string; category?: StreamChannel['category']; country?: string }> = [];

    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of arr) {
          if (item && typeof item.url === 'string') {
            entries.push({
              name: String(item.name || 'Imported Channel').slice(0, 80),
              url: item.url.trim(),
              category: item.category || 'Live Sports',
              country: String(item.country || 'INT').slice(0, 12),
            });
          }
        }
      } catch {
        rejected += 1;
      }
    } else {
      const lines = trimmed.split(/\r?\n/);
      let pendingName = 'Imported Stream';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.startsWith('#EXTINF:')) {
          const commaIdx = line.lastIndexOf(',');
          if (commaIdx >= 0) pendingName = line.slice(commaIdx + 1).trim() || 'Imported Stream';
        } else if (/^https?:\/\//i.test(line)) {
          entries.push({ name: pendingName, url: line, category: 'Live Sports', country: 'INT' });
          pendingName = 'Imported Stream';
        }
      }
    }

    for (const entry of entries.slice(0, 25)) {
      try {
        await assertSafePublicHttpUrl(entry.url);
      } catch {
        rejected += 1;
        continue;
      }

      const protocol: StreamProtocol = entry.url.toLowerCase().includes('.mpd') ? 'dash' : 'hls';
      const existing = Array.from(this.channels.values()).find(
        (c) => c.name.toLowerCase() === entry.name.toLowerCase()
      );
      const newCandidate: StreamSourceCandidate = {
        id: uid('src'),
        label: `Imported ${protocol.toUpperCase()} Feed`,
        cdnName: new URL(entry.url).hostname,
        url: entry.url,
        protocol,
        priority: existing ? existing.sources.length + 1 : 1,
        requiresProxy: true,
        health: {
          state: 'PROBING',
          httpStatus: 0,
          validManifest: false,
          segmentsAdvancing: false,
          lastMediaSequence: null,
          ttfbMs: 0,
          detectedResolution: '720p',
          bandwidthKbps: 3000,
          checkedAt: new Date().toISOString(),
          consecutiveFailures: 0,
        },
      };

      await this.probeSource(newCandidate);
      if (newCandidate.health.state === 'OFFLINE') {
        rejected += 1;
        continue;
      }

      if (existing) {
        existing.sources.push(newCandidate);
        addedSources += 1;
      } else {
        const nextNum =
          Math.max(100, ...Array.from(this.channels.values()).map((c) => c.number)) + 1;
        const chId = uid('ch');
        this.channels.set(chId, {
          id: chId,
          number: nextNum,
          name: entry.name,
          shortName: entry.name.slice(0, 12).toUpperCase(),
          category: entry.category || 'Live Sports',
          country: entry.country || 'INT',
          badges: newCandidate.health.detectedResolution === '4K' ? ['4K', 'HDR'] : ['HD'],
          activeSourceIndex: 0,
          sources: [newCandidate],
          epg: [
            {
              id: `${chId}-now`,
              channelId: chId,
              title: `${entry.name} Live Broadcast`,
              category: entry.category || 'Live Sports',
              startTimeIso: new Date(Date.now() - 30 * 60_000).toISOString(),
              endTimeIso: new Date(Date.now() + 90 * 60_000).toISOString(),
              isLiveEvent: true,
            },
          ],
          dvrWindowSec: 3600,
          keyMarkers: [],
          viewers: 420,
        });
        addedChannels += 1;
        addedSources += 1;
      }
    }

    this.emitAudit({
      category: 'DISCOVERY',
      severity: addedSources > 0 ? 'SUCCESS' : 'INFO',
      title: `Bulk Stream Import (${actor})`,
      detail: `Verified & added ${addedSources} healthy source(s) across ${addedChannels} new channel(s); rejected ${rejected} unreachable/unsafe link(s).`,
    });

    return { addedChannels, addedSources, rejected };
  }

  /**
   * Automated Stream Discovery & Dead-Link Cleaner Bot
   */
  public async runDeadLinkCleanerBot(actor = 'Autonomous Bot'): Promise<{
    scanned: number;
    removedDeadSources: number;
    healthySources: number;
  }> {
    await this.probeAllChannels();
    let scanned = 0;
    let removedDeadSources = 0;
    let healthySources = 0;

    for (const ch of this.channels.values()) {
      scanned += ch.sources.length;
      const healthy = ch.sources.filter(
        (s) => s.health.state === 'ONLINE' || s.health.state === 'DEGRADED'
      );
      healthySources += healthy.length;

      // Remove chronically dead backups when at least one healthy source exists
      if (healthy.length > 0 && healthy.length < ch.sources.length) {
        const before = ch.sources.length;
        const activeId = ch.sources[ch.activeSourceIndex]?.id;
        ch.sources = ch.sources.filter(
          (s) => s.health.state !== 'OFFLINE' || s.health.consecutiveFailures < 2
        );
        removedDeadSources += before - ch.sources.length;
        const newIdx = ch.sources.findIndex((s) => s.id === activeId);
        ch.activeSourceIndex = newIdx >= 0 ? newIdx : 0;
      }
    }

    this.emitAudit({
      category: 'DISCOVERY',
      severity: 'SUCCESS',
      title: `Dead-Link Cleaner Bot Completed (${actor})`,
      detail: `Scanned ${scanned} stream source(s): ${healthySources} verified ONLINE, pruned ${removedDeadSources} dead backup link(s).`,
    });

    return { scanned, removedDeadSources, healthySources };
  }
}

export const streamHealthProber = new StreamHealthProberService();
