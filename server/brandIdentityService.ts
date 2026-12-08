import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type BrandAssetSlot = 'logo' | 'icon' | 'app-icon' | 'favicon' | 'social';

export const BRAND_ASSET_SLOTS: BrandAssetSlot[] = ['logo', 'icon', 'app-icon', 'favicon', 'social'];

export interface BrandConcept {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  styleNote: string;
  weekOrder: number;
  enabledInRotation: boolean;
  isBuiltIn: boolean;
  palette: {
    primaryDark: string;
    primaryLight: string;
    secondaryAccent: string;
    darkBg: string;
    lightBg: string;
  };
  uploadedAssets: Partial<Record<BrandAssetSlot, string>>;
  createdAt: string;
  updatedAt: string;
}

export interface BrandIdentityStore {
  rotationMode: 'manual' | 'weekly';
  activeConceptId: string;
  rotationStartAt: string;
  rotationIntervalDays: number;
  slotOverrides: Partial<Record<BrandAssetSlot, string>>;
  concepts: BrandConcept[];
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'server/data');
const STORE_PATH = path.join(DATA_DIR, 'brand-identities.json');
const UPLOAD_ROOT = path.resolve(process.cwd(), 'server/uploads/brands');

const SEED_CONCEPTS: BrandConcept[] = [
  {
    id: '01-pitch-crest',
    slug: '01-pitch-crest',
    name: 'Pitch Crest',
    tagline: 'Electric floodlights & bold matchday energy',
    styleNote: 'Flat geometric crest with stadium pitch lines & lime floodlight accent',
    weekOrder: 1,
    enabledInRotation: true,
    isBuiltIn: true,
    palette: {
      primaryDark: '#DFFF00',
      primaryLight: '#186F43',
      secondaryAccent: '#10B981',
      darkBg: '#0A0B10',
      lightBg: '#F6F8FB',
    },
    uploadedAssets: {},
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: '02-torii-goal',
    slug: '02-torii-goal',
    name: 'Torii Goal',
    tagline: 'Hand-crafted Torii goalpost framing live matchday action',
    styleNote: 'Flat crimson Torii goalposts framing a crisp geometric match ball',
    weekOrder: 2,
    enabledInRotation: true,
    isBuiltIn: true,
    palette: {
      primaryDark: '#F43F5E',
      primaryLight: '#BE123C',
      secondaryAccent: '#F59E0B',
      darkBg: '#0B0C12',
      lightBg: '#FAF8F8',
    },
    uploadedAssets: {},
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: '03-floodlight-90',
    slug: '03-floodlight-90',
    name: 'Floodlight 90',
    tagline: 'European night-kickoff broadcast clarity',
    styleNote: 'Flat broadcast beam pillars & clean ninety-minute stadium arc',
    weekOrder: 3,
    enabledInRotation: true,
    isBuiltIn: true,
    palette: {
      primaryDark: '#38BDF8',
      primaryLight: '#0369A1',
      secondaryAccent: '#818CF8',
      darkBg: '#070B14',
      lightBg: '#F4F8FC',
    },
    uploadedAssets: {},
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: '04-derby-shield',
    slug: '04-derby-shield',
    name: 'Derby Shield',
    tagline: 'Championship heritage badge & cup gold finish',
    styleNote: 'Hand-drawn flat silverware shield with crisp ribbon sash',
    weekOrder: 4,
    enabledInRotation: true,
    isBuiltIn: true,
    palette: {
      primaryDark: '#FBBF24',
      primaryLight: '#B45309',
      secondaryAccent: '#FB923C',
      darkBg: '#0C0C10',
      lightBg: '#FBF9F5',
    },
    uploadedAssets: {},
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: '05-midnight-tifo',
    slug: '05-midnight-tifo',
    name: 'Midnight Tifo',
    tagline: 'Supporters banner geometry & emerald pitch turf',
    styleNote: 'Flat terrace scarf stripes & stadium floodlight diamond',
    weekOrder: 5,
    enabledInRotation: true,
    isBuiltIn: true,
    palette: {
      primaryDark: '#34D399',
      primaryLight: '#047857',
      secondaryAccent: '#2DD4BF',
      darkBg: '#080D0B',
      lightBg: '#F4FAF7',
    },
    uploadedAssets: {},
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

function createDefaultStore(): BrandIdentityStore {
  return {
    rotationMode: 'manual',
    activeConceptId: '02-torii-goal',
    rotationStartAt: new Date().toISOString(),
    rotationIntervalDays: 7,
    slotOverrides: {},
    concepts: SEED_CONCEPTS.map((c) => ({ ...c, palette: { ...c.palette }, uploadedAssets: {} })),
    updatedAt: new Date().toISOString(),
  };
}

function normalizeHex(input: unknown, fallback: string): string {
  if (typeof input === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.trim())) {
    return input.trim().toUpperCase();
  }
  return fallback;
}

export function hexToHslTriplet(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function contrastForegroundHsl(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 148 ? '219 47% 6%' : '0 0% 100%';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSvgContent(svgRaw: string): string {
  const cleaned = svgRaw
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
  if (!cleaned.toLowerCase().includes('<svg')) {
    throw new Error('Uploaded SVG does not contain a valid <svg> root element.');
  }
  return cleaned;
}

function detectAndValidateUpload(
  buf: Buffer,
  declaredExt?: string
): { ext: '.svg' | '.png' | '.jpg' | '.webp' | '.ico'; sanitizedBuffer: Buffer } {
  if (!buf || buf.length < 12) {
    throw new Error('Uploaded file is empty or unreadable.');
  }
  if (buf.length > 5 * 1024 * 1024) {
    throw new Error('Brand asset file size must be 5 MB or less.');
  }

  // PNG magic
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: '.png', sanitizedBuffer: buf };
  }
  // JPEG magic
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', sanitizedBuffer: buf };
  }
  // WEBP magic
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: '.webp', sanitizedBuffer: buf };
  }
  // ICO magic
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return { ext: '.ico', sanitizedBuffer: buf };
  }

  // SVG XML inspection
  const textSample = buf.toString('utf8').trimStart();
  if (
    textSample.startsWith('<svg') ||
    textSample.startsWith('<?xml') ||
    (declaredExt?.toLowerCase() === '.svg' && textSample.includes('<svg'))
  ) {
    const safeSvg = sanitizeSvgContent(buf.toString('utf8'));
    return { ext: '.svg', sanitizedBuffer: Buffer.from(safeSvg, 'utf8') };
  }

  throw new Error('Unsupported image format. Upload SVG, PNG, JPG, WEBP, or ICO.');
}

function renderBuiltInMarkInner(conceptId: string, primary: string, secondary: string, ink: string): string {
  switch (conceptId) {
    case '02-torii-goal':
      // Flat, hand-crafted Torii Goalpost gate framing a geometric football
      return `
        <path d="M10 18 Q32 13 54 18 L52 24 Q32 20 12 24 Z" fill="${primary}" />
        <rect x="14" y="29" width="36" height="5" rx="2" fill="${primary}" />
        <rect x="17" y="23" width="6" height="31" rx="2.2" fill="${primary}" />
        <rect x="41" y="23" width="6" height="31" rx="2.2" fill="${primary}" />
        <rect x="29.5" y="21" width="5" height="9" rx="1.5" fill="${secondary}" />
        <rect x="14.5" y="51" width="11" height="4" rx="1.5" fill="${ink}" opacity="0.9" />
        <rect x="38.5" y="51" width="11" height="4" rx="1.5" fill="${ink}" opacity="0.9" />
        <circle cx="32" cy="43" r="8.2" fill="#FFFFFF" stroke="${ink}" stroke-width="2.2" />
        <polygon points="32,38.2 35.6,40.8 34.2,45 29.8,45 28.4,40.8" fill="${ink}" />
        <path d="M32 34.8V38.2M39.5 40.5L35.6 40.8M36.8 48.8L34.2 45M27.2 48.8L29.8 45M24.5 40.5L28.4 40.8" stroke="${ink}" stroke-width="1.3" stroke-linecap="round" />
      `;
    case '03-floodlight-90':
      // Floodlight 90 stadium arc + crisp match ball
      return `
        <path d="M12 46 A20 20 0 0 1 52 46" stroke="${primary}" stroke-width="5" stroke-linecap="round" fill="none" />
        <path d="M18 46 A14 14 0 0 1 46 46" stroke="${secondary}" stroke-width="3" stroke-linecap="round" fill="none" />
        <circle cx="16" cy="20" r="3" fill="${primary}" />
        <circle cx="32" cy="14" r="3.4" fill="${primary}" />
        <circle cx="48" cy="20" r="3" fill="${primary}" />
        <circle cx="32" cy="42" r="9.5" fill="#FFFFFF" stroke="${ink}" stroke-width="2.2" />
        <polygon points="32,36.8 36,39.8 34.5,44.5 29.5,44.5 28,39.8" fill="${ink}" />
      `;
    case '04-derby-shield':
      // Flat heritage championship shield + sash
      return `
        <path d="M14 14 H50 V32 C50 43 32 52 32 52 C32 52 14 43 14 32 Z" fill="${primary}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round" />
        <path d="M16 25 H48" stroke="${ink}" stroke-width="4" />
        <circle cx="32" cy="36" r="8.2" fill="#FFFFFF" stroke="${ink}" stroke-width="2" />
        <polygon points="32,31.5 35.4,34 34,38 30,38 28.6,34" fill="${ink}" />
      `;
    case '05-midnight-tifo':
      // Flat supporters scarf diamond & turf pitch badge
      return `
        <rect x="13" y="13" width="38" height="38" rx="9" fill="${primary}" />
        <path d="M13 24 H51 M13 40 H51" stroke="${ink}" stroke-width="3.2" />
        <circle cx="32" cy="32" r="9" fill="#FFFFFF" stroke="${ink}" stroke-width="2.2" />
        <polygon points="32,27 35.8,29.8 34.3,34.4 29.7,34.4 28.2,29.8" fill="${ink}" />
      `;
    case '01-pitch-crest':
    default:
      // Classic electric stadium pitch badge
      return `
        <circle cx="32" cy="32" r="22" stroke="${primary}" stroke-width="3" stroke-dasharray="10 4" fill="none" />
        <circle cx="32" cy="32" r="14" fill="#FFFFFF" stroke="${primary}" stroke-width="2.4" />
        <polygon points="32,23 39,28 36.5,36.5 27.5,36.5 25,28" fill="${ink}" />
        <path d="M32 18V23M45 27L39 28M40.5 42.5L36.5 36.5M23.5 42.5L27.5 36.5M19 27L25 28" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" />
      `;
  }
}

function generateConceptSvg(concept: BrandConcept, slot: BrandAssetSlot): string {
  const primary = concept.palette.primaryDark;
  const secondary = concept.palette.secondaryAccent;
  const darkBg = concept.palette.darkBg;
  const inner = renderBuiltInMarkInner(concept.id, primary, secondary, darkBg);
  const safeName = escapeXml(concept.name.toUpperCase());

  if (slot === 'icon' || slot === 'favicon') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="16" fill="${darkBg}"/>
  ${inner}
</svg>`;
  }

  if (slot === 'app-icon') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect width="512" height="512" rx="112" fill="${darkBg}"/>
  <rect x="24" y="24" width="464" height="464" rx="94" stroke="${primary}" stroke-opacity="0.32" stroke-width="8"/>
  <g transform="translate(64,64) scale(6)">
    ${inner}
  </g>
</svg>`;
  }

  if (slot === 'social') {
    const safeTag = escapeXml(concept.tagline);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" fill="none">
  <rect width="1200" height="630" fill="${darkBg}"/>
  <rect x="44" y="44" width="1112" height="542" rx="36" stroke="${primary}" stroke-opacity="0.3" stroke-width="4"/>
  <g transform="translate(110,145) scale(5.2)">
    ${inner}
  </g>
  <text x="485" y="285" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="84" font-weight="800" letter-spacing="-2">GOALLIVE</text>
  <text x="488" y="346" fill="${primary}" font-family="system-ui, -apple-system, sans-serif" font-size="30" font-weight="700" letter-spacing="3">${safeName}</text>
  <text x="488" y="408" fill="#94A3B8" font-family="system-ui, -apple-system, sans-serif" font-size="26" font-weight="500">${safeTag}</text>
</svg>`;
  }

  // 'logo' wide horizontal mark
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="15" fill="${darkBg}" stroke="${primary}" stroke-width="2.5"/>
  <g transform="translate(2,2) scale(0.9375)">
    ${inner}
  </g>
  <text x="76" y="39" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" letter-spacing="-0.8">GOAL</text>
  <text x="163" y="39" fill="${primary}" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" letter-spacing="-0.8">LIVE</text>
  <text x="76" y="55" fill="#94A3B8" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">${safeName}</text>
</svg>`;
}

class BrandIdentityService {
  private store: BrandIdentityStore;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    this.store = this.load();
  }

  private load(): BrandIdentityStore {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
        if (parsed && Array.isArray(parsed.concepts) && parsed.concepts.length > 0) {
          const parsedMap = new Map<string, BrandConcept>(
            parsed.concepts.map((c: BrandConcept) => [c.id, c])
          );
          const mergedConcepts: BrandConcept[] = SEED_CONCEPTS.map((seed) => {
            const existing = parsedMap.get(seed.id);
            if (!existing) return { ...seed, palette: { ...seed.palette }, uploadedAssets: {} };
            return {
              ...seed,
              ...existing,
              isBuiltIn: true,
              palette: { ...seed.palette, ...(existing.palette || {}) },
              uploadedAssets: existing.uploadedAssets || {},
            };
          });
          for (const custom of parsed.concepts as BrandConcept[]) {
            if (!SEED_CONCEPTS.some((s) => s.id === custom.id)) {
              mergedConcepts.push({
                ...custom,
                isBuiltIn: false,
                uploadedAssets: custom.uploadedAssets || {},
              });
            }
          }
          return {
            rotationMode: parsed.rotationMode === 'weekly' ? 'weekly' : 'manual',
            activeConceptId:
              typeof parsed.activeConceptId === 'string' && mergedConcepts.some((c) => c.id === parsed.activeConceptId)
                ? parsed.activeConceptId
                : '02-torii-goal',
            rotationStartAt:
              typeof parsed.rotationStartAt === 'string' && !Number.isNaN(Date.parse(parsed.rotationStartAt))
                ? parsed.rotationStartAt
                : new Date().toISOString(),
            rotationIntervalDays:
              typeof parsed.rotationIntervalDays === 'number' && Number.isFinite(parsed.rotationIntervalDays)
                ? Math.min(Math.max(Math.round(parsed.rotationIntervalDays), 1), 90)
                : 7,
            slotOverrides: parsed.slotOverrides && typeof parsed.slotOverrides === 'object' ? parsed.slotOverrides : {},
            concepts: mergedConcepts,
            updatedAt: parsed.updatedAt || new Date().toISOString(),
          };
        }
      }
    } catch {
      // Fallback to default seed store
    }
    const fresh = createDefaultStore();
    this.persist(fresh);
    return fresh;
  }

  private persist(next: BrandIdentityStore): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  }

  private resolveSafeUploadPath(relName: string): string | null {
    if (!relName || typeof relName !== 'string') return null;
    const resolved = path.resolve(UPLOAD_ROOT, relName);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) return null;
    return fs.existsSync(resolved) ? resolved : null;
  }

  private resolveRotationState(now = Date.now()) {
    const sortedQueue = [...this.store.concepts]
      .filter((c) => c.enabledInRotation)
      .sort((a, b) => a.weekOrder - b.weekOrder || a.name.localeCompare(b.name));

    const queue = sortedQueue.length > 0 ? sortedQueue : this.store.concepts;
    const intervalMs = Math.max(1, this.store.rotationIntervalDays) * 24 * 60 * 60 * 1000;
    const startMs = Date.parse(this.store.rotationStartAt) || now;
    const elapsed = Math.max(0, now - startMs);
    const weekIndex = Math.floor(elapsed / intervalMs);
    const currentIndex = weekIndex % queue.length;
    const nextIndex = (currentIndex + 1) % queue.length;
    const nextRotationAt = new Date(startMs + (weekIndex + 1) * intervalMs).toISOString();

    const activeConcept =
      this.store.rotationMode === 'weekly'
        ? queue[currentIndex] || this.store.concepts[0]
        : this.store.concepts.find((c) => c.id === this.store.activeConceptId) ||
          this.store.concepts.find((c) => c.id === '02-torii-goal') ||
          this.store.concepts[0];

    const nextConcept = queue[nextIndex] || activeConcept;

    return {
      activeConcept,
      nextConcept,
      weekNumber: weekIndex + 1,
      nextRotationAt,
      queue,
    };
  }

  private buildAssetUrls(conceptId: string, versionStamp: string) {
    const v = encodeURIComponent(versionStamp);
    return {
      logo: `/api/brand/assets/${encodeURIComponent(conceptId)}/logo?v=${v}`,
      icon: `/api/brand/assets/${encodeURIComponent(conceptId)}/icon?v=${v}`,
      appIcon: `/api/brand/assets/${encodeURIComponent(conceptId)}/app-icon?v=${v}`,
      favicon: `/api/brand/assets/${encodeURIComponent(conceptId)}/favicon?v=${v}`,
      social: `/api/brand/assets/${encodeURIComponent(conceptId)}/social?v=${v}`,
    };
  }

  getPublicBrandState() {
    const { activeConcept, nextConcept, weekNumber, nextRotationAt, queue } = this.resolveRotationState();
    const ver = `${this.store.updatedAt}:${activeConcept.updatedAt}`;
    const v = encodeURIComponent(ver);

    const resolvedAssets: Record<BrandAssetSlot, string> = {
      logo: `/api/brand/active/logo?v=${v}`,
      icon: `/api/brand/active/icon?v=${v}`,
      'app-icon': `/api/brand/active/app-icon?v=${v}`,
      favicon: `/api/brand/active/favicon?v=${v}`,
      social: `/api/brand/active/social?v=${v}`,
    };

    const overrideMap = this.store.slotOverrides || {};

    return {
      rotationMode: this.store.rotationMode,
      rotationIntervalDays: this.store.rotationIntervalDays,
      rotationStartAt: this.store.rotationStartAt,
      currentWeekNumber: weekNumber,
      nextRotationAt,
      activeConcept: {
        ...activeConcept,
        assets: this.buildAssetUrls(activeConcept.id, activeConcept.updatedAt),
        paletteHsl: {
          primaryDark: hexToHslTriplet(activeConcept.palette.primaryDark),
          primaryDarkFg: contrastForegroundHsl(activeConcept.palette.primaryDark),
          primaryLight: hexToHslTriplet(activeConcept.palette.primaryLight),
          primaryLightFg: contrastForegroundHsl(activeConcept.palette.primaryLight),
        },
      },
      nextScheduledConcept: {
        id: nextConcept.id,
        name: nextConcept.name,
        weekOrder: nextConcept.weekOrder,
      },
      activeAssets: resolvedAssets,
      hasIndividualOverrides: Object.keys(overrideMap).length > 0,
      slotOverrides: overrideMap,
      rotationCount: queue.length,
      updatedAt: this.store.updatedAt,
    };
  }

  getAdminBrandOverview() {
    const pub = this.getPublicBrandState();
    return {
      ...pub,
      concepts: this.store.concepts
        .slice()
        .sort((a, b) => a.weekOrder - b.weekOrder || a.name.localeCompare(b.name))
        .map((c) => ({
          ...c,
          assets: this.buildAssetUrls(c.id, c.updatedAt),
          uploadedSlots: BRAND_ASSET_SLOTS.filter((slot) => Boolean(c.uploadedAssets?.[slot])),
        })),
    };
  }

  updateRotationSettings(patch: {
    rotationMode?: 'manual' | 'weekly';
    activeConceptId?: string;
    rotationIntervalDays?: number;
    resetAnchorToNow?: boolean;
    clearSlotOverrides?: boolean;
  }) {
    if (patch.rotationMode === 'manual' || patch.rotationMode === 'weekly') {
      this.store.rotationMode = patch.rotationMode;
    }
    if (patch.activeConceptId && this.store.concepts.some((c) => c.id === patch.activeConceptId)) {
      this.store.activeConceptId = patch.activeConceptId;
    }
    if (typeof patch.rotationIntervalDays === 'number' && Number.isFinite(patch.rotationIntervalDays)) {
      this.store.rotationIntervalDays = Math.min(Math.max(Math.round(patch.rotationIntervalDays), 1), 90);
    }
    if (patch.resetAnchorToNow) {
      this.store.rotationStartAt = new Date().toISOString();
    }
    if (patch.clearSlotOverrides) {
      this.store.slotOverrides = {};
    }
    this.store.updatedAt = new Date().toISOString();
    this.persist(this.store);
    return this.getAdminBrandOverview();
  }

  applyWholeConcept(conceptId: string, clearOverrides = true) {
    const found = this.store.concepts.find((c) => c.id === conceptId);
    if (!found) {
      throw new Error('Brand concept not found');
    }
    this.store.activeConceptId = found.id;
    this.store.rotationMode = 'manual';
    if (clearOverrides) {
      this.store.slotOverrides = {};
    }
    this.store.updatedAt = new Date().toISOString();
    this.persist(this.store);
    return this.getAdminBrandOverview();
  }

  createConcept(input: {
    name: string;
    tagline?: string;
    styleNote?: string;
    primaryDark?: string;
    primaryLight?: string;
    secondaryAccent?: string;
    darkBg?: string;
    lightBg?: string;
    enabledInRotation?: boolean;
    weekOrder?: number;
    activateNow?: boolean;
  }) {
    const name = (input.name || '').trim();
    if (!name) {
      throw new Error('Concept name is required');
    }
    const baseSlug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'custom-brand';
    const nextNum = this.store.concepts.length + 1;
    let id = `${String(nextNum).padStart(2, '0')}-${baseSlug}`;
    if (this.store.concepts.some((c) => c.id === id)) {
      id = `${id}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const now = new Date().toISOString();
    const concept: BrandConcept = {
      id,
      slug: id,
      name: name.slice(0, 48),
      tagline: (input.tagline || `${name} matchday identity`).trim().slice(0, 120),
      styleNote: (input.styleNote || 'Custom Admin Brand Concept').trim().slice(0, 120),
      weekOrder:
        typeof input.weekOrder === 'number' && Number.isFinite(input.weekOrder)
          ? Math.max(1, Math.min(99, Math.round(input.weekOrder)))
          : nextNum,
      enabledInRotation: input.enabledInRotation ?? true,
      isBuiltIn: false,
      palette: {
        primaryDark: normalizeHex(input.primaryDark, '#F43F5E'),
        primaryLight: normalizeHex(input.primaryLight, '#BE123C'),
        secondaryAccent: normalizeHex(input.secondaryAccent, '#F59E0B'),
        darkBg: normalizeHex(input.darkBg, '#0A0B10'),
        lightBg: normalizeHex(input.lightBg, '#F8FAFC'),
      },
      uploadedAssets: {},
      createdAt: now,
      updatedAt: now,
    };

    this.store.concepts.push(concept);
    if (input.activateNow) {
      this.store.activeConceptId = concept.id;
      this.store.rotationMode = 'manual';
      this.store.slotOverrides = {};
    }
    this.store.updatedAt = now;
    this.persist(this.store);
    return this.getAdminBrandOverview();
  }

  updateConcept(
    conceptId: string,
    patch: {
      name?: string;
      tagline?: string;
      styleNote?: string;
      weekOrder?: number;
      enabledInRotation?: boolean;
      palette?: Partial<BrandConcept['palette']>;
    }
  ) {
    const concept = this.store.concepts.find((c) => c.id === conceptId);
    if (!concept) {
      throw new Error('Brand concept not found');
    }
    if (typeof patch.name === 'string' && patch.name.trim()) {
      concept.name = patch.name.trim().slice(0, 48);
    }
    if (typeof patch.tagline === 'string') {
      concept.tagline = patch.tagline.trim().slice(0, 120);
    }
    if (typeof patch.styleNote === 'string') {
      concept.styleNote = patch.styleNote.trim().slice(0, 120);
    }
    if (typeof patch.weekOrder === 'number' && Number.isFinite(patch.weekOrder)) {
      concept.weekOrder = Math.max(1, Math.min(99, Math.round(patch.weekOrder)));
    }
    if (typeof patch.enabledInRotation === 'boolean') {
      concept.enabledInRotation = patch.enabledInRotation;
    }
    if (patch.palette && typeof patch.palette === 'object') {
      concept.palette = {
        primaryDark: normalizeHex(patch.palette.primaryDark, concept.palette.primaryDark),
        primaryLight: normalizeHex(patch.palette.primaryLight, concept.palette.primaryLight),
        secondaryAccent: normalizeHex(patch.palette.secondaryAccent, concept.palette.secondaryAccent),
        darkBg: normalizeHex(patch.palette.darkBg, concept.palette.darkBg),
        lightBg: normalizeHex(patch.palette.lightBg, concept.palette.lightBg),
      };
    }
    const now = new Date().toISOString();
    concept.updatedAt = now;
    this.store.updatedAt = now;
    this.persist(this.store);
    return this.getAdminBrandOverview();
  }

  deleteConcept(conceptId: string) {
    const concept = this.store.concepts.find((c) => c.id === conceptId);
    if (!concept) {
      throw new Error('Brand concept not found');
    }
    if (concept.isBuiltIn) {
      throw new Error('Built-in core concepts cannot be deleted; disable rotation instead.');
    }
    // Remove uploaded asset files safely
    for (const slot of BRAND_ASSET_SLOTS) {
      const rel = concept.uploadedAssets?.[slot];
      if (rel) {
        const safe = this.resolveSafeUploadPath(rel);
        if (safe) {
          try {
            fs.unlinkSync(safe);
          } catch {
            // Ignore unlink error
          }
        }
      }
    }
    this.store.concepts = this.store.concepts.filter((c) => c.id !== conceptId);
    if (this.store.activeConceptId === conceptId) {
      this.store.activeConceptId = '02-torii-goal';
    }
    this.store.updatedAt = new Date().toISOString();
    this.persist(this.store);
    return this.getAdminBrandOverview();
  }

  uploadAsset(conceptId: string, slot: BrandAssetSlot, fileBuffer: Buffer, originalExt?: string, applySlotNow = false) {
    if (!BRAND_ASSET_SLOTS.includes(slot)) {
      throw new Error('Invalid brand asset slot');
    }
    let targetId = conceptId;
    if (conceptId === '__global__') {
      targetId = '__global__';
    } else if (!this.store.concepts.some((c) => c.id === conceptId)) {
      throw new Error('Brand concept not found');
    }

    const { ext, sanitizedBuffer } = detectAndValidateUpload(fileBuffer, originalExt);
    const safePrefix = targetId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const relName = `${safePrefix}__${slot}__${Date.now()}${ext}`;
    const dest = path.resolve(UPLOAD_ROOT, relName);
    if (!dest.startsWith(UPLOAD_ROOT + path.sep)) {
      throw new Error('Invalid asset storage destination');
    }

    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    fs.writeFileSync(dest, sanitizedBuffer);

    const now = new Date().toISOString();
    if (targetId === '__global__') {
      const oldRel = this.store.slotOverrides[slot];
      if (oldRel) {
        const oldPath = this.resolveSafeUploadPath(oldRel);
        if (oldPath) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // Ignore
          }
        }
      }
      this.store.slotOverrides[slot] = relName;
    } else {
      const concept = this.store.concepts.find((c) => c.id === targetId)!;
      const oldRel = concept.uploadedAssets?.[slot];
      if (oldRel) {
        const oldPath = this.resolveSafeUploadPath(oldRel);
        if (oldPath) {
          try {
            fs.unlinkSync(oldPath);
          } catch {
            // Ignore
          }
        }
      }
      concept.uploadedAssets = { ...(concept.uploadedAssets || {}), [slot]: relName };
      concept.updatedAt = now;
      if (applySlotNow) {
        this.store.slotOverrides[slot] = relName;
      }
    }

    this.store.updatedAt = now;
    this.persist(this.store);
    return this.getAdminBrandOverview();
  }

  setActiveSlotOverrideFromConcept(slot: BrandAssetSlot, sourceConceptId: string | null) {
    if (!BRAND_ASSET_SLOTS.includes(slot)) {
      throw new Error('Invalid asset slot');
    }
    if (!sourceConceptId) {
      delete this.store.slotOverrides[slot];
    } else {
      const sourceConcept = this.store.concepts.find((c) => c.id === sourceConceptId);
      if (!sourceConcept) {
        throw new Error('Source brand concept not found');
      }
      this.store.slotOverrides[slot] = `concept:${sourceConcept.id}`;
    }
    this.store.updatedAt = new Date().toISOString();
    this.persist(this.store);
    return this.getAdminBrandOverview();
  }

  clearUploadedSlotAsset(conceptId: string, slot: BrandAssetSlot) {
    if (conceptId === '__global__') {
      const rel = this.store.slotOverrides[slot];
      if (rel && !rel.startsWith('concept:')) {
        const abs = this.resolveSafeUploadPath(rel);
        if (abs) {
          try {
            fs.unlinkSync(abs);
          } catch {
            // Ignore
          }
        }
      }
      delete this.store.slotOverrides[slot];
    } else {
      const concept = this.store.concepts.find((c) => c.id === conceptId);
      if (!concept) throw new Error('Brand concept not found');
      const rel = concept.uploadedAssets?.[slot];
      if (rel) {
        const abs = this.resolveSafeUploadPath(rel);
        if (abs) {
          try {
            fs.unlinkSync(abs);
          } catch {
            // Ignore
          }
        }
        delete concept.uploadedAssets[slot];
        concept.updatedAt = new Date().toISOString();
      }
    }
    this.store.updatedAt = new Date().toISOString();
    this.persist(this.store);
    return this.getAdminBrandOverview();
  }

  resolveAssetPayload(
    conceptId: string | 'active',
    slot: BrandAssetSlot
  ): { filePath?: string; svg?: string; contentType: string } {
    if (!BRAND_ASSET_SLOTS.includes(slot)) {
      throw new Error('Invalid slot');
    }

    if (conceptId === 'active') {
      const override = this.store.slotOverrides?.[slot];
      if (override) {
        if (override.startsWith('concept:')) {
          const refId = override.slice('concept:'.length);
          return this.resolveAssetPayload(refId, slot);
        }
        const abs = this.resolveSafeUploadPath(override);
        if (abs) {
          return { filePath: abs, contentType: this.mimeForPath(abs) };
        }
      }
      const { activeConcept } = this.resolveRotationState();
      return this.resolveAssetPayload(activeConcept.id, slot);
    }

    const concept =
      this.store.concepts.find((c) => c.id === conceptId) ||
      this.store.concepts.find((c) => c.id === '02-torii-goal') ||
      this.store.concepts[0];

    const uploadedRel = concept.uploadedAssets?.[slot];
    if (uploadedRel) {
      const abs = this.resolveSafeUploadPath(uploadedRel);
      if (abs) {
        return { filePath: abs, contentType: this.mimeForPath(abs) };
      }
    }

    return {
      svg: generateConceptSvg(concept, slot),
      contentType: 'image/svg+xml; charset=utf-8',
    };
  }

  private mimeForPath(absPath: string): string {
    const ext = path.extname(absPath).toLowerCase();
    switch (ext) {
      case '.svg':
        return 'image/svg+xml; charset=utf-8';
      case '.png':
        return 'image/png';
      case '.jpg':
      case '.jpeg':
        return 'image/jpeg';
      case '.webp':
        return 'image/webp';
      case '.ico':
        return 'image/x-icon';
      default:
        return 'application/octet-stream';
    }
  }
}

export const brandIdentityService = new BrandIdentityService();
