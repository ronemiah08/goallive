import { useCallback, useEffect, useRef, useState } from 'react';

export interface SpatialNavigationHandlers {
  enabled: boolean;
  isOverlayOpen: boolean; // EPG Drawer, Settings Popover, or Importer Modal open
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onTogglePiP: () => void;
  onToggleEPG: () => void;
  onToggleMultiView: () => void;
  onToggleStats: () => void;
  onInstantReplay: () => void;
  onSeekRelative: (deltaSec: number) => void;
  onChannelStep: (delta: 1 | -1) => void;
  onDirectChannelNumber: (channelNumber: number) => void;
  onEscape: () => void;
  onUserActivity: () => void;
}

type Direction = 'up' | 'down' | 'left' | 'right';

/**
 * Geometric 5-way D-Pad spatial focus engine for 10-Foot Smart TV / Android TV / Apple TV
 * interfaces. Moves focus to the closest visible `[data-tv-focusable="true"]` element
 * along the directional vector.
 */
function moveSpatialFocus(direction: Direction): boolean {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>('[data-tv-focusable="true"]:not([disabled])')
  ).filter((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && window.getComputedStyle(el).visibility !== 'hidden';
  });

  if (candidates.length === 0) return false;

  const active = document.activeElement as HTMLElement | null;
  if (!active || !candidates.includes(active)) {
    candidates[0].focus();
    candidates[0].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    return true;
  }

  const from = active.getBoundingClientRect();
  const fromCx = from.left + from.width / 2;
  const fromCy = from.top + from.height / 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === active) continue;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = cx - fromCx;
    const dy = cy - fromCy;

    let primary = 0;
    let orthogonal = 0;

    if (direction === 'right') {
      if (dx <= 6) continue;
      primary = dx;
      orthogonal = Math.abs(dy);
    } else if (direction === 'left') {
      if (dx >= -6) continue;
      primary = -dx;
      orthogonal = Math.abs(dy);
    } else if (direction === 'down') {
      if (dy <= 6) continue;
      primary = dy;
      orthogonal = Math.abs(dx);
    } else if (direction === 'up') {
      if (dy >= -6) continue;
      primary = -dy;
      orthogonal = Math.abs(dx);
    }

    // Weight orthogonal drift heavier so rows/columns stay predictable like Apple TV / Android TV
    const score = primary + orthogonal * 2.4;
    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (bestEl) {
    bestEl.focus();
    bestEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    return true;
  }
  return false;
}

export function useSpatialNavigation({
  enabled,
  isOverlayOpen,
  onTogglePlay,
  onToggleMute,
  onToggleFullscreen,
  onTogglePiP,
  onToggleEPG,
  onToggleMultiView,
  onToggleStats,
  onInstantReplay,
  onSeekRelative,
  onChannelStep,
  onDirectChannelNumber,
  onEscape,
  onUserActivity,
}: SpatialNavigationHandlers) {
  const [channelDigits, setChannelDigits] = useState('');
  const [tvModeActive, setTvModeActive] = useState(false);
  const digitTimerRef = useRef<number | null>(null);

  const clearDigitTimer = useCallback(() => {
    if (digitTimerRef.current !== null) {
      window.clearTimeout(digitTimerRef.current);
      digitTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const handlePointer = () => {
      setTvModeActive(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTyping) {
        if (e.key === 'Escape') {
          target.blur();
          onEscape();
        }
        return;
      }

      onUserActivity();

      // Numeric 0-9 Direct Channel Entry (with on-screen OSD readout)
      if (/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setTvModeActive(true);
        setChannelDigits((prev) => {
          const next = (prev + e.key).slice(-4);
          clearDigitTimer();
          digitTimerRef.current = window.setTimeout(() => {
            const parsed = Number.parseInt(next, 10);
            if (Number.isFinite(parsed)) {
              onDirectChannelNumber(parsed);
            }
            setChannelDigits('');
          }, 1900);
          return next;
        });
        return;
      }

      // Confirm numeric entry immediately on Enter
      if (e.key === 'Enter' && channelDigits.length > 0) {
        e.preventDefault();
        clearDigitTimer();
        const parsed = Number.parseInt(channelDigits, 10);
        setChannelDigits('');
        if (Number.isFinite(parsed)) {
          onDirectChannelNumber(parsed);
        }
        return;
      }

      const key = e.key;
      const lower = key.toLowerCase();

      if (key === 'Escape' || key === 'Backspace') {
        if (isOverlayOpen) {
          e.preventDefault();
          onEscape();
        }
        return;
      }

      // 5-Way D-Pad Spatial Navigation when an overlay/drawer/popover is open OR focus is already on a TV control
      if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight') {
        setTvModeActive(true);
        if (isOverlayOpen) {
          e.preventDefault();
          const dirMap: Record<string, Direction> = {
            ArrowUp: 'up',
            ArrowDown: 'down',
            ArrowLeft: 'left',
            ArrowRight: 'right',
          };
          moveSpatialFocus(dirMap[key]);
          return;
        }

        // Theater mode shortcuts when no drawer/modal is open:
        // Shift+Arrow navigates HUD buttons spatially; plain arrows zap channels / seek ±10s
        if (e.shiftKey) {
          e.preventDefault();
          const dirMap: Record<string, Direction> = {
            ArrowUp: 'up',
            ArrowDown: 'down',
            ArrowLeft: 'left',
            ArrowRight: 'right',
          };
          moveSpatialFocus(dirMap[key]);
          return;
        }

        if (key === 'ArrowLeft') {
          e.preventDefault();
          onSeekRelative(-10);
          return;
        }
        if (key === 'ArrowRight') {
          e.preventDefault();
          onSeekRelative(10);
          return;
        }
        if (key === 'ArrowUp') {
          e.preventDefault();
          onChannelStep(1);
          return;
        }
        if (key === 'ArrowDown') {
          e.preventDefault();
          onChannelStep(-1);
          return;
        }
      }

      if (key === ' ' || lower === 'k') {
        if (!isOverlayOpen) {
          e.preventDefault();
          onTogglePlay();
        }
        return;
      }
      if (lower === 'm') {
        e.preventDefault();
        onToggleMute();
        return;
      }
      if (lower === 'f') {
        e.preventDefault();
        onToggleFullscreen();
        return;
      }
      if (lower === 'p') {
        e.preventDefault();
        onTogglePiP();
        return;
      }
      if (lower === 'c') {
        e.preventDefault();
        onToggleEPG();
        return;
      }
      if (lower === 'g') {
        e.preventDefault();
        onToggleMultiView();
        return;
      }
      if (lower === 's') {
        e.preventDefault();
        onToggleStats();
        return;
      }
      if (lower === 'r') {
        e.preventDefault();
        onInstantReplay();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointermove', handlePointer, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointermove', handlePointer);
      clearDigitTimer();
    };
  }, [
    enabled,
    isOverlayOpen,
    channelDigits,
    clearDigitTimer,
    onChannelStep,
    onDirectChannelNumber,
    onEscape,
    onInstantReplay,
    onSeekRelative,
    onToggleEPG,
    onToggleFullscreen,
    onToggleMultiView,
    onToggleMute,
    onTogglePiP,
    onTogglePlay,
    onToggleStats,
    onUserActivity,
  ]);

  return {
    channelDigits,
    tvModeActive,
    moveSpatialFocus,
  };
}
