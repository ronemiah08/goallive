import { db } from './db/database.ts';
import { iptvService, type TvChannel } from './iptvService.ts';

export interface AssignedMatchChannel {
  id: string;
  name: string;
  logo: string;
  url: string;
  category?: string;
  isFreeStream?: boolean;
  country?: string;
  quality?: string;
}

// Ensure normalized SQLite table for per-match Admin TV channel assignments exists
db.exec(`
  CREATE TABLE IF NOT EXISTS match_tv_assignments (
    match_id TEXT PRIMARY KEY,
    channels_json TEXT NOT NULL DEFAULT '[]',
    updated_by TEXT NOT NULL DEFAULT 'admin',
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_match_tv_assignments_updated ON match_tv_assignments(updated_at DESC);
`);

function sanitizeChannel(ch: Partial<AssignedMatchChannel>, idx: number): AssignedMatchChannel | null {
  const name = String(ch.name || '').trim().slice(0, 120);
  if (!name) return null;
  const rawId = String(ch.id || `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`).trim().slice(0, 140);
  const logo = String(ch.logo || '').trim().slice(0, 600);
  const url = String(ch.url || '').trim().slice(0, 800);
  return {
    id: rawId,
    name,
    logo: /^https?:\/\//i.test(logo) || logo.startsWith('/') ? logo : '',
    url: /^https?:\/\//i.test(url) ? url : '',
    category: String(ch.category || 'Sports TV').trim().slice(0, 60),
    isFreeStream: Boolean(ch.isFreeStream),
    country: String(ch.country || 'International').trim().slice(0, 60),
    quality: String(ch.quality || 'HD').trim().slice(0, 20),
  };
}

function toTvChannel(ch: AssignedMatchChannel): TvChannel & { is_free_stream?: boolean } {
  const existing = iptvService.getChannelById(ch.id);
  if (existing) {
    return {
      ...existing,
      name: ch.name || existing.name,
      logo: ch.logo || existing.logo,
      is_free_stream: Boolean(ch.isFreeStream ?? true),
    };
  }
  const streamUrl = ch.url || '';
  return {
    id: ch.id,
    name: ch.name,
    stream_url: streamUrl,
    proxy_url: streamUrl ? `/api/iptv/stream?url=${encodeURIComponent(streamUrl)}` : '',
    stream_type: 'hls',
    logo: ch.logo,
    country: ch.country || 'International',
    language: 'English',
    group: ch.category || 'Sports TV',
    category: 'Sports',
    source_pack: ch.isFreeStream ? 'Free Stream' : 'Admin Assigned',
    is_uhd: (ch.quality || '').toUpperCase().includes('4K'),
    leagues: [],
    status: 'live',
    active_quality: ch.quality || 'HD',
    source_count: streamUrl ? 1 : 0,
    healthy_source_count: streamUrl ? 1 : 0,
    active_source_number: 1,
    active_latency_ms: null,
    last_checked_at: null,
    is_free_stream: Boolean(ch.isFreeStream),
  };
}

class MatchTvAssignmentService {
  private cache = new Map<string, AssignedMatchChannel[]>();
  private loaded = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.cache.clear();
    const rows = db
      .prepare('SELECT match_id, channels_json FROM match_tv_assignments')
      .all() as Array<{ match_id: string; channels_json: string }>;
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.channels_json);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.cache.set(row.match_id, parsed);
        }
      } catch {
        // Ignore corrupted row
      }
    }
    this.loaded = true;
  }

  getAssignedChannelsRaw(matchId: string): AssignedMatchChannel[] {
    this.ensureLoaded();
    return [...(this.cache.get(matchId) || [])];
  }

  getChannelsForMatch(matchId: string): TvChannel[] {
    const list = this.getAssignedChannelsRaw(matchId);
    return list.map(toTvChannel);
  }

  getAllAssignmentsMap(): Record<string, AssignedMatchChannel[]> {
    this.ensureLoaded();
    const out: Record<string, AssignedMatchChannel[]> = {};
    for (const [k, v] of this.cache.entries()) {
      if (v.length > 0) out[k] = [...v];
    }
    return out;
  }

  setMatchChannels(
    matchId: string,
    rawChannels: Array<Partial<AssignedMatchChannel>>,
    updatedBy = 'admin'
  ): AssignedMatchChannel[] {
    this.ensureLoaded();
    const cleanMatchId = String(matchId || '').trim().slice(0, 160);
    if (!cleanMatchId) throw new Error('Match ID is required');

    const seen = new Set<string>();
    const clean: AssignedMatchChannel[] = [];
    for (let i = 0; i < (rawChannels || []).length && clean.length < 15; i++) {
      const item = sanitizeChannel(rawChannels[i], i);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      clean.push(item);
    }

    const now = new Date().toISOString();
    if (clean.length === 0) {
      db.prepare('DELETE FROM match_tv_assignments WHERE match_id = ?').run(cleanMatchId);
      this.cache.delete(cleanMatchId);
      return [];
    }

    db.prepare(
      `INSERT INTO match_tv_assignments (match_id, channels_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(match_id) DO UPDATE SET
         channels_json = excluded.channels_json,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`
    ).run(cleanMatchId, JSON.stringify(clean), updatedBy, now);

    this.cache.set(cleanMatchId, clean);
    return [...clean];
  }

  clearMatchChannels(matchId: string): void {
    this.ensureLoaded();
    const cleanMatchId = String(matchId || '').trim();
    if (!cleanMatchId) return;
    db.prepare('DELETE FROM match_tv_assignments WHERE match_id = ?').run(cleanMatchId);
    this.cache.delete(cleanMatchId);
  }

  getStats(): { assignedMatchCount: number; totalChannelLinks: number } {
    this.ensureLoaded();
    let totalChannelLinks = 0;
    for (const list of this.cache.values()) {
      totalChannelLinks += list.length;
    }
    return {
      assignedMatchCount: this.cache.size,
      totalChannelLinks,
    };
  }
}

export const matchTvAssignmentService = new MatchTvAssignmentService();
