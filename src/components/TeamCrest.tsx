import React, { useEffect, useMemo, useState } from 'react';
import { cn } from '../utils';

interface TeamCrestProps {
  name: string;
  short?: string;
  logo?: string;
  fallbackLogos?: string[];
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  animate?: boolean;
  onDarkSurface?: boolean;
}

const SIZE_MAP = {
  xs: 'h-6 w-6 text-[9px]',
  sm: 'h-8 w-8 text-[10px]',
  md: 'h-11 w-11 text-xs',
  lg: 'h-14 w-14 sm:h-[70px] sm:w-[70px] text-sm',
};

const FRAME_PAD = {
  xs: 'p-[3px] rounded-lg',
  sm: 'p-1 rounded-xl',
  md: 'p-1.5 rounded-2xl',
  lg: 'p-2 rounded-2xl',
};

/** Generate multi-variant logo fallback chain so every club displays a crisp authentic badge in Day & Night mode */
function buildLogoCandidates(primary?: string, extras?: string[]): string[] {
  const list: string[] = [];
  const pushWithMirrors = (url?: string) => {
    const clean = (url || '').trim();
    if (!clean) return;
    const add = (u: string) => {
      if (u && !list.includes(u)) list.push(u);
    };
    add(clean);
    if (clean.includes('espncdn.com/i/teamlogos/soccer/500/')) {
      add(clean.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/'));
      add(clean.replace('https://a.espncdn.com/', 'https://a2.espncdn.com/'));
      add(clean.replace('/soccer/500/', '/soccer/500-dark/'));
      add(
        clean.replace(
          'https://a.espncdn.com/i/teamlogos/soccer/500/',
          'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/'
        ) + '&h=160&w=160'
      );
    } else if (clean.includes('espncdn.com/i/teamlogos/soccer/500-dark/')) {
      add(clean.replace('/soccer/500-dark/', '/soccer/500/'));
      add(clean.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/'));
      add(clean.replace('https://a.espncdn.com/', 'https://a2.espncdn.com/'));
    } else if (clean.includes('imagecache.365scores.com')) {
      add(clean.replace('/w_48,h_48', '/w_96,h_96'));
    } else if (clean.includes('lsm-static-prod.livescore.com/medium/')) {
      add(clean.replace('/medium/', '/high/'));
    }
  };
  pushWithMirrors(primary);
  if (Array.isArray(extras)) {
    for (const u of extras) pushWithMirrors(u);
  }
  return list;
}

/** Deterministic vibrant club accent color if none provided */
function clubAccent(name: string, explicit?: string): string {
  if (explicit && /^#[0-9a-fA-F]{3,8}$/.test(explicit) && explicit.toLowerCase() !== '#ffffff' && explicit.toLowerCase() !== '#000000') {
    return explicit;
  }
  const palette = ['#22C55E', '#3B82F6', '#EF4444', '#F59E0B', '#8B5CF6', '#06B6D4', '#EC4899', '#10B981'];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return palette[Math.abs(hash) % palette.length];
}

export const TeamCrest: React.FC<TeamCrestProps> = ({
  name,
  short,
  logo,
  fallbackLogos,
  color,
  size = 'sm',
  animate = false,
  onDarkSurface = false,
}) => {
  const candidates = useMemo(() => buildLogoCandidates(logo, fallbackLogos), [logo, fallbackLogos]);
  const [candidateIdx, setCandidateIdx] = useState(0);

  const fallbackKey = (fallbackLogos || []).join('|');
  useEffect(() => {
    setCandidateIdx(0);
  }, [logo, name, fallbackKey]);

  const activeUrl = candidates[candidateIdx];
  const initials = (
    short ||
    name
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .slice(0, 3) ||
    name.slice(0, 3)
  )
    .toUpperCase()
    .slice(0, 3);
  const accent = clubAccent(name || 'CLB', color);

  if (activeUrl) {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center',
          onDarkSurface
            ? 'border border-white/60 bg-gradient-to-b from-white/95 to-slate-200/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_8px_20px_-6px_rgba(0,0,0,0.65)]'
            : 'crest-plate',
          FRAME_PAD[size],
          SIZE_MAP[size],
          animate && 'gl-logo-slide'
        )}
      >
        <img
          src={activeUrl}
          alt={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setCandidateIdx((prev) => prev + 1)}
          className="logo-3d h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden font-heading font-black tracking-tight text-white shadow-md',
        FRAME_PAD[size],
        SIZE_MAP[size],
        animate && 'gl-logo-slide'
      )}
      style={{
        background: `linear-gradient(145deg, ${accent}, #0F172A 135%)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.35), 0 6px 14px -6px rgba(0,0,0,0.5)`,
      }}
      title={name}
      aria-label={name}
    >
      <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">{initials}</span>
    </span>
  );
};
