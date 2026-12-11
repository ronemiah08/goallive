import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type AdSlotId =
  | 'home_banner'
  | 'home_long'
  | 'match_detail_banner'
  | 'match_detail_long';

export const AD_SLOT_IDS: AdSlotId[] = [
  'home_banner',
  'home_long',
  'match_detail_banner',
  'match_detail_long',
];

export interface AdSlotMeta {
  id: AdSlotId;
  label: string;
  placement: string;
  format: 'banner' | 'long';
  recommendedSize: string;
}

export const AD_SLOT_META: Record<AdSlotId, AdSlotMeta> = {
  home_banner: {
    id: 'home_banner',
    label: 'Home · Small Banner',
    placement: 'Home Page Right Sidebar (20% Desktop Column)',
    format: 'banner',
    recommendedSize: '320 x 140 · Compact Horizontal Card',
  },
  home_long: {
    id: 'home_long',
    label: 'Home · Long Banner',
    placement: 'Home Page Right Sidebar Bottom (20% Desktop Column)',
    format: 'long',
    recommendedSize: '300 x 600 · Tall Vertical Showcase',
  },
  match_detail_banner: {
    id: 'match_detail_banner',
    label: 'Match Detail · Small Banner',
    placement: 'Match Detail Right Column Top (30% Desktop Column)',
    format: 'banner',
    recommendedSize: '360 x 150 · Featured Sponsor Card',
  },
  match_detail_long: {
    id: 'match_detail_long',
    label: 'Match Detail · Long Banner',
    placement: 'Match Detail Right Column Bottom (30% Desktop Column)',
    format: 'long',
    recommendedSize: '360 x 620 · Tall Matchday Vertical Card',
  },
};

export interface AdItem {
  id: string;
  slot: AdSlotId;
  title: string;
  description: string;
  imageUrl: string;
  linkUrl: string;
  ctaText: string;
  badge: string;
  sponsorName: string;
  accentColor: string;
  enabled: boolean;
  order: number;
  updatedAt: string;
}

export interface AdsConfig {
  slotEnabled: Record<AdSlotId, boolean>;
  ads: AdItem[];
  updatedAt: string;
}

const DATA_FILE = path.resolve(process.cwd(), 'server/data/ads-config.json');

function sanitizePublicUrl(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s.slice(0, 500);
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 800);
    }
  } catch {
    return '';
  }
  return '';
}

function buildDefaultConfig(): AdsConfig {
  const now = new Date().toISOString();
  return {
    slotEnabled: {
      home_banner: true,
      home_long: true,
      match_detail_banner: true,
      match_detail_long: true,
    },
    ads: [
      {
        id: 'demo-home-banner-1',
        slot: 'home_banner',
        title: 'GoalLive Pro Multi-View Pass',
        description: 'Follow 4 live pitches at once with 1-second ball tracking & instant goal alerts.',
        imageUrl: '',
        linkUrl: '/app-download',
        ctaText: 'Explore Pro',
        badge: 'Sponsored',
        sponsorName: 'GoalLive Plus',
        accentColor: '#22C55E',
        enabled: true,
        order: 1,
        updatedAt: now,
      },
      {
        id: 'demo-home-long-1',
        slot: 'home_long',
        title: 'GoalLive Mobile & Smart TV Suite',
        description:
          'Stream HD sports channels, get live stoppage-time boards, full lineups, and zero-delay goal alerts across Android, iOS, and Android TV.',
        imageUrl: '',
        linkUrl: '/app-download',
        ctaText: 'Get Native Apps',
        badge: 'Featured Partner',
        sponsorName: 'GoalLive Mobile',
        accentColor: '#3B82F6',
        enabled: true,
        order: 1,
        updatedAt: now,
      },
      {
        id: 'demo-match-banner-1',
        slot: 'match_detail_banner',
        title: 'Matchday Tactical Analytics Pro',
        description: 'Deep xG shotmaps, live win probability & player touch heatmaps every matchday.',
        imageUrl: '',
        linkUrl: '/leagues',
        ctaText: 'View Leagues',
        badge: 'Match Sponsor',
        sponsorName: 'TacticalLab FC',
        accentColor: '#10B981',
        enabled: true,
        order: 1,
        updatedAt: now,
      },
      {
        id: 'demo-match-long-1',
        slot: 'match_detail_long',
        title: 'Watch Live HD Broadcast Channels',
        description:
          'Switch instantly between global sports feeds with multi-server failover, 4K streams, and real-time fixture sync across 200+ countries.',
        imageUrl: '',
        linkUrl: '/tv',
        ctaText: 'Open Live TV Hub',
        badge: 'Live Broadcast',
        sponsorName: 'GoalLive TV Network',
        accentColor: '#F59E0B',
        enabled: true,
        order: 1,
        updatedAt: now,
      },
    ],
    updatedAt: now,
  };
}

class AdsService {
  private config: AdsConfig = buildDefaultConfig();

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(DATA_FILE)) {
        this.save();
        return;
      }
      const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) as Partial<AdsConfig>;
      const defaults = buildDefaultConfig();
      const slotEnabled: Record<AdSlotId, boolean> = {
        home_banner: raw?.slotEnabled?.home_banner ?? defaults.slotEnabled.home_banner,
        home_long: raw?.slotEnabled?.home_long ?? defaults.slotEnabled.home_long,
        match_detail_banner: raw?.slotEnabled?.match_detail_banner ?? defaults.slotEnabled.match_detail_banner,
        match_detail_long: raw?.slotEnabled?.match_detail_long ?? defaults.slotEnabled.match_detail_long,
      };
      const ads: AdItem[] = Array.isArray(raw?.ads)
        ? raw.ads
            .filter((item): item is AdItem => Boolean(item && typeof item.id === 'string' && AD_SLOT_IDS.includes(item.slot)))
            .map((item, i) => ({
              id: item.id,
              slot: item.slot,
              title: String(item.title || 'Sponsored Placement').slice(0, 140),
              description: String(item.description || '').slice(0, 400),
              imageUrl: sanitizePublicUrl(item.imageUrl),
              linkUrl: sanitizePublicUrl(item.linkUrl) || '/',
              ctaText: String(item.ctaText || 'Learn More').slice(0, 48),
              badge: String(item.badge || 'Sponsored').slice(0, 32),
              sponsorName: String(item.sponsorName || '').slice(0, 64),
              accentColor:
                typeof item.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.accentColor)
                  ? item.accentColor
                  : '#22C55E',
              enabled: item.enabled !== false,
              order: Number.isFinite(Number(item.order)) ? Number(item.order) : i + 1,
              updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
            }))
        : defaults.ads;

      this.config = {
        slotEnabled,
        ads,
        updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      };
    } catch {
      this.config = buildDefaultConfig();
    }
  }

  private save(): void {
    try {
      const dir = path.dirname(DATA_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), 'utf8');
      fs.renameSync(tmp, DATA_FILE);
    } catch {
      // Non-fatal
    }
  }

  getPublicAds(): {
    slotEnabled: Record<AdSlotId, boolean>;
    ads: AdItem[];
    updatedAt: string;
  } {
    const activeAds = this.config.ads
      .filter((a) => a.enabled && this.config.slotEnabled[a.slot])
      .sort((a, b) => a.order - b.order);
    return {
      slotEnabled: { ...this.config.slotEnabled },
      ads: activeAds,
      updatedAt: this.config.updatedAt,
    };
  }

  getAdminAds(): AdsConfig & { slotMeta: Record<AdSlotId, AdSlotMeta> } {
    return {
      slotEnabled: { ...this.config.slotEnabled },
      ads: [...this.config.ads].sort((a, b) => a.slot.localeCompare(b.slot) || a.order - b.order),
      updatedAt: this.config.updatedAt,
      slotMeta: AD_SLOT_META,
    };
  }

  updateSlotConfig(partial: Partial<Record<AdSlotId, boolean>>): AdsConfig {
    for (const id of AD_SLOT_IDS) {
      if (typeof partial[id] === 'boolean') {
        this.config.slotEnabled[id] = Boolean(partial[id]);
      }
    }
    this.config.updatedAt = new Date().toISOString();
    this.save();
    return this.config;
  }

  upsertAd(input: Partial<AdItem> & { id?: string }): AdItem {
    const now = new Date().toISOString();
    const slot = AD_SLOT_IDS.includes(input.slot as AdSlotId) ? (input.slot as AdSlotId) : 'home_banner';
    const existingIdx = input.id ? this.config.ads.findIndex((a) => a.id === input.id) : -1;
    const prev = existingIdx >= 0 ? this.config.ads[existingIdx] : null;

    const title = String(input.title ?? prev?.title ?? '').trim().slice(0, 140);
    if (!title) {
      throw new Error('Ad title is required');
    }

    const nextItem: AdItem = {
      id: prev?.id || `ad-${crypto.randomBytes(4).toString('hex')}`,
      slot: input.slot && AD_SLOT_IDS.includes(input.slot) ? input.slot : prev?.slot || slot,
      title,
      description: String(input.description ?? prev?.description ?? '').trim().slice(0, 400),
      imageUrl: input.imageUrl !== undefined ? sanitizePublicUrl(input.imageUrl) : prev?.imageUrl || '',
      linkUrl:
        input.linkUrl !== undefined
          ? sanitizePublicUrl(input.linkUrl) || '/'
          : prev?.linkUrl || '/',
      ctaText: String(input.ctaText ?? prev?.ctaText ?? 'Learn More').trim().slice(0, 48) || 'Learn More',
      badge: String(input.badge ?? prev?.badge ?? 'Sponsored').trim().slice(0, 32) || 'Sponsored',
      sponsorName: String(input.sponsorName ?? prev?.sponsorName ?? '').trim().slice(0, 64),
      accentColor:
        typeof input.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.accentColor)
          ? input.accentColor
          : prev?.accentColor || '#22C55E',
      enabled: typeof input.enabled === 'boolean' ? input.enabled : prev ? prev.enabled : true,
      order:
        typeof input.order === 'number' && Number.isFinite(input.order)
          ? Math.max(1, Math.min(99, Math.round(input.order)))
          : prev?.order ?? this.config.ads.filter((a) => a.slot === slot).length + 1,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      this.config.ads[existingIdx] = nextItem;
    } else {
      this.config.ads.push(nextItem);
    }
    this.config.updatedAt = now;
    this.save();
    return nextItem;
  }

  deleteAd(id: string): boolean {
    const before = this.config.ads.length;
    this.config.ads = this.config.ads.filter((a) => a.id !== id);
    if (this.config.ads.length !== before) {
      this.config.updatedAt = new Date().toISOString();
      this.save();
      return true;
    }
    return false;
  }
}

export const adsService = new AdsService();
