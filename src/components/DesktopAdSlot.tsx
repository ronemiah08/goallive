import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Sparkles } from 'lucide-react';

export type AdSlotId =
  | 'home_banner'
  | 'home_long'
  | 'match_detail_banner'
  | 'match_detail_long';

export interface PublicAdItem {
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
}

interface PublicAdsPayload {
  slotEnabled: Record<AdSlotId, boolean>;
  ads: PublicAdItem[];
  updatedAt: string;
}

let cachedAds: PublicAdsPayload | null = null;
let cachedAt = 0;
let inflightAdsPromise: Promise<PublicAdsPayload | null> | null = null;
const adsSubscribers = new Set<(payload: PublicAdsPayload | null) => void>();

export function invalidatePublicAdsCache(): void {
  cachedAt = 0;
  void loadPublicAds(true);
}

async function loadPublicAds(force = false): Promise<PublicAdsPayload | null> {
  const now = Date.now();
  if (!force && cachedAds && now - cachedAt < 20_000) {
    return cachedAds;
  }
  if (inflightAdsPromise && !force) {
    return inflightAdsPromise;
  }
  inflightAdsPromise = fetch('/api/ads', { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<PublicAdsPayload>) : null))
    .then((payload) => {
      if (payload && Array.isArray(payload.ads)) {
        cachedAds = payload;
        cachedAt = Date.now();
        adsSubscribers.forEach((cb) => cb(payload));
      }
      return payload;
    })
    .catch(() => cachedAds)
    .finally(() => {
      inflightAdsPromise = null;
    });
  return inflightAdsPromise;
}

function isSafeLink(url: string): boolean {
  const clean = (url || '').trim();
  if (!clean) return false;
  if (clean.startsWith('/') && !clean.startsWith('//')) return true;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const AdCardVisual: React.FC<{ ad: PublicAdItem; isLong: boolean }> = ({ ad, isLong }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const accent = /^#[0-9a-fA-F]{6}$/.test(ad.accentColor) ? ad.accentColor : '#22C55E';
  const hasImage = Boolean(ad.imageUrl && !imgFailed);
  const href = isSafeLink(ad.linkUrl) ? ad.linkUrl : '/';
  const isInternal = href.startsWith('/');

  const cardBody = (
    <div
      className={`bento-tile card-3d group relative overflow-hidden border transition hover:border-primary/50 ${
        isLong ? 'flex min-h-[360px] flex-col justify-between p-4' : 'space-y-2.5 p-3.5'
      }`}
      style={{
        borderColor: `${accent}36`,
        backgroundImage: isLong
          ? `radial-gradient(120% 70% at 100% 0%, ${accent}22 0%, transparent 58%)`
          : `radial-gradient(110% 80% at 100% 0%, ${accent}1c 0%, transparent 60%)`,
      }}
    >
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-heading font-extrabold uppercase tracking-wider"
            style={{ backgroundColor: `${accent}20`, color: accent }}
          >
            <Sparkles className="h-2.5 w-2.5 shrink-0" />
            {ad.badge || 'Sponsored'}
          </span>
          {ad.sponsorName && (
            <span className="truncate font-semibold text-muted-foreground">{ad.sponsorName}</span>
          )}
        </div>

        {hasImage && (
          <div
            className={`overflow-hidden rounded-xl border border-border/60 bg-surface-2 ${
              isLong ? 'aspect-[4/3] w-full' : 'aspect-[16/7] w-full'
            }`}
          >
            <img
              src={ad.imageUrl}
              alt={ad.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <h3 className={`font-heading font-extrabold leading-snug text-foreground ${isLong ? 'text-base' : 'text-xs sm:text-sm'}`}>
            {ad.title}
          </h3>
          {ad.description && (
            <p className={`leading-relaxed text-muted-foreground ${isLong ? 'text-xs' : 'line-clamp-2 text-[11px]'}`}>
              {ad.description}
            </p>
          )}
        </div>
      </div>

      {isLong && !hasImage && (
        <div
          className="my-3 rounded-xl border border-border/50 bg-surface-2/65 p-3 text-[11px] text-muted-foreground"
          style={{ borderColor: `${accent}28` }}
        >
          <div className="flex items-center justify-between font-heading font-bold text-foreground">
            <span>Desktop Matchday Partner</span>
            <span className="font-mono text-[10px]" style={{ color: accent }}>
              HD READY
            </span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            Manage or customize this desktop placement anytime from Admin Console → Ads.
          </p>
        </div>
      )}

      <div className="pt-1">
        <span
          className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold text-white shadow-sm transition group-hover:opacity-95"
          style={{ backgroundColor: accent }}
        >
          <span>{ad.ctaText || 'Learn More'}</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
        </span>
      </div>
    </div>
  );

  return isInternal ? (
    <Link to={href} className="block">
      {cardBody}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer sponsored" className="block">
      {cardBody}
    </a>
  );
};

/**
 * Desktop-only Ad Slot (`hidden lg:block`).
 * Mobile viewports (<1024px) never render any ads.
 */
export const DesktopAdSlot: React.FC<{
  slot: AdSlotId;
  className?: string;
}> = ({ slot, className = '' }) => {
  const [payload, setPayload] = useState<PublicAdsPayload | null>(cachedAds);

  useEffect(() => {
    let active = true;
    const sub = (next: PublicAdsPayload | null) => {
      if (active) setPayload(next);
    };
    adsSubscribers.add(sub);
    void loadPublicAds().then((d) => {
      if (active && d) setPayload(d);
    });
    return () => {
      active = false;
      adsSubscribers.delete(sub);
    };
  }, []);

  if (!payload) return null;
  if (payload.slotEnabled && payload.slotEnabled[slot] === false) return null;

  const slotAds = payload.ads.filter((a) => a.slot === slot && a.enabled);
  if (slotAds.length === 0) return null;

  const isLong = slot.endsWith('_long');

  return (
    <div className={`hidden lg:block space-y-3 ${className}`} data-ad-slot={slot}>
      {slotAds.map((ad) => (
        <AdCardVisual key={ad.id} ad={ad} isLong={isLong} />
      ))}
    </div>
  );
};
