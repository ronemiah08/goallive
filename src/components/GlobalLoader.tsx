import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Crisp animated Football (Soccer Ball) SVG with classic pentagon pattern,
 * smooth continuous rotation, buoyant pitch bounce, and dynamic ground shadow.
 */
export const FootballBallIcon: React.FC<{ className?: string }> = ({ className = 'h-10 w-10' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`gl-football-spin ${className}`}
  >
    <defs>
      <radialGradient id="glBallGrad" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="68%" stopColor="#E2E8F0" />
        <stop offset="100%" stopColor="#94A3B8" />
      </radialGradient>
    </defs>
    {/* Outer spherical body */}
    <circle cx="32" cy="32" r="29" fill="url(#glBallGrad)" stroke="#0F172A" strokeWidth="2.5" />
    {/* Center classic pentagon */}
    <polygon points="32,20 42,27.5 38.2,39 25.8,39 22,27.5" fill="#0F172A" />
    {/* Seam lines radiating to outer pentagons */}
    <path
      d="M32 20V7M42 27.5L55 23M38.2 39L47 51M25.8 39L17 51M22 27.5L9 23"
      stroke="#0F172A"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    {/* Outer edge pentagons */}
    <polygon points="32,3 39,8.5 32,12 25,8.5" fill="#0F172A" />
    <polygon points="58,20 60,29 53,27 54,19" fill="#0F172A" />
    <polygon points="6,20 10,19 11,27 4,29" fill="#0F172A" />
    <polygon points="49,54 41,58 43,49 51,48" fill="#0F172A" />
    <polygon points="15,54 13,48 21,49 23,58" fill="#0F172A" />
    {/* Subtle highlight gloss */}
    <ellipse cx="23" cy="18" rx="6" ry="3.2" transform="rotate(-24 23 18)" fill="#FFFFFF" fillOpacity="0.65" />
  </svg>
);

export const FootballLoader: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}> = ({ size = 'md', label, className = '' }) => {
  const ballMap = {
    xs: 'h-4 w-4',
    sm: 'h-7 w-7',
    md: 'h-11 w-11',
    lg: 'h-14 w-14',
  };
  const shadowMap = {
    xs: 'h-1 w-3.5',
    sm: 'h-1.5 w-6',
    md: 'h-2 w-10',
    lg: 'h-2.5 w-12',
  };

  if (size === 'xs') {
    return (
      <span className={`inline-flex items-center gap-1.5 ${className}`}>
        <FootballBallIcon className={ballMap.xs} />
        {label && <span className="text-[11px] font-bold">{label}</span>}
      </span>
    );
  }

  return (
    <div className={`flex flex-col items-center justify-center gap-2.5 ${className}`} role="status" aria-live="polite">
      <div className="relative flex flex-col items-center">
        <div className="gl-football-bounce relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1.5 rounded-full bg-primary/20 blur-md"
          />
          <FootballBallIcon className={`relative ${ballMap[size]} drop-shadow-[0_6px_14px_rgba(34,197,94,0.35)]`} />
        </div>
        <span
          aria-hidden="true"
          className={`gl-football-shadow mt-1.5 rounded-full bg-primary/40 blur-[2px] ${shadowMap[size]}`}
        />
      </div>
      {label && (
        <p className="font-heading text-xs font-bold tracking-wide text-muted-foreground">{label}</p>
      )}
    </div>
  );
};

/**
 * Global Football Loading Animation across Website, Mobile Web, PWA & Android APK:
 * 1. Smoothly dismisses the instant native-feeling #goallive-boot-loader football splash on mount.
 * 2. Displays an electric-green/blue progress bar + bouncing spinning football badge on route changes.
 */
export const GlobalLoader: React.FC = () => {
  const location = useLocation();
  const [transitioning, setTransitioning] = useState(false);
  const [progress, setProgress] = useState(0);
  const firstMountRef = useRef(true);

  useEffect(() => {
    const bootEl = document.getElementById('goallive-boot-loader');
    if (bootEl) {
      const t1 = window.setTimeout(() => bootEl.classList.add('gl-hidden'), 260);
      const t2 = window.setTimeout(() => bootEl.remove(), 680);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
  }, []);

  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }

    setTransitioning(true);
    setProgress(24);
    const t1 = window.setTimeout(() => setProgress(68), 90);
    const t2 = window.setTimeout(() => setProgress(94), 220);
    const t3 = window.setTimeout(() => {
      setProgress(100);
      window.setTimeout(() => {
        setTransitioning(false);
        setProgress(0);
      }, 180);
    }, 360);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [location.pathname, location.search]);

  if (!transitioning) return null;

  return (
    <>
      {/* Top Electric Progress Bar (Web, Mobile Web, PWA & Android APK) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[90] h-[3px] bg-transparent"
      >
        <div
          className="h-full bg-gradient-to-r from-[#22C55E] via-[#3B82F6] to-[#22C55E] shadow-[0_0_12px_rgba(34,197,94,0.85)] transition-all duration-200 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Floating Animated Football Indicator */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-20 right-3.5 z-[85] flex items-center gap-2 rounded-full border border-primary/40 bg-[#0B1220]/95 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-2xl backdrop-blur-md lg:bottom-5 lg:right-5"
      >
        <FootballBallIcon className="h-4 w-4" />
        <span className="tracking-wide">Loading...</span>
      </div>
    </>
  );
};

export const SectionLoader: React.FC<{ label?: string }> = ({ label = 'Loading live football data...' }) => (
  <div className="bento-tile flex flex-col items-center justify-center p-10 text-center">
    <FootballLoader size="md" label={label} />
  </div>
);
