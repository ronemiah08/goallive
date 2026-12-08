import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Tv } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { TvChannel } from '../../types';

interface TVSpatialNavigatorProps {
  channels: TvChannel[];
  onTuneChannel: (ch: TvChannel) => void;
}

export const TVSpatialNavigator: React.FC<TVSpatialNavigatorProps> = ({ channels, onTuneChannel }) => {
  const { tvMode, toggleTvMode } = useApp();
  const [dialDigits, setDialDigits] = useState('');
  const [dialStatus, setDialStatus] = useState<string | null>(null);
  const dialTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      // Channel Quick-Dial (digits 0-9 -> e.g. 101 jumps to Channel #101)
      if (/^[0-9]$/.test(e.key)) {
        setDialDigits((prev) => {
          const next = (prev + e.key).slice(-3);
          if (dialTimerRef.current) window.clearTimeout(dialTimerRef.current);
          dialTimerRef.current = window.setTimeout(() => {
            const num = parseInt(next, 10);
            const idx = num >= 101 ? num - 101 : num - 1;
            const target = channels[idx];
            if (target) {
              setDialStatus(`Tuning CH ${num} · ${target.name}`);
              onTuneChannel(target);
            } else {
              setDialStatus(`CH ${num} not assigned`);
            }
            window.setTimeout(() => {
              setDialDigits('');
              setDialStatus(null);
            }, 1400);
          }, 950);
          return next;
        });
        return;
      }

      // 10-Foot Smart TV D-Pad Spatial Navigation when TV Mode is active
      if (!tvMode) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        const focusables = Array.from(
          document.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')
        ).filter((el) => el.offsetParent !== null);
        const curIdx = focusables.indexOf(document.activeElement as HTMLElement);
        if (curIdx === -1 && focusables[0]) {
          focusables[0].focus();
          return;
        }
        const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
        const nextEl = focusables[(curIdx + delta + focusables.length) % focusables.length];
        if (nextEl) {
          e.preventDefault();
          nextEl.focus();
          nextEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (dialTimerRef.current) window.clearTimeout(dialTimerRef.current);
    };
  }, [channels, onTuneChannel, tvMode]);

  return (
    <>
      <button
        type="button"
        onClick={toggleTvMode}
        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
          tvMode
            ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
            : 'border-border bg-surface text-muted-foreground hover:border-primary/50 hover:text-foreground'
        }`}
      >
        <Monitor className="h-3.5 w-3.5" />
        {tvMode ? '10-Foot TV Mode ON (D-Pad)' : 'Smart TV Mode'}
      </button>

      {/* Channel Number Quick-Dial Broadcast OSD */}
      {(dialDigits || dialStatus) && (
        <div className="fixed right-6 top-20 z-50 rounded-2xl border border-[#22C55E]/50 bg-[#0B1220]/95 px-5 py-3.5 text-right text-white shadow-2xl backdrop-blur">
          <div className="flex items-center justify-end gap-2 text-[10px] font-extrabold uppercase tracking-wider text-[#22C55E]">
            <Tv className="h-3.5 w-3.5" />
            Channel Quick-Dial
          </div>
          <div className="mt-0.5 font-mono text-3xl font-extrabold tracking-widest tabular-nums">
            {dialDigits || '---'}
          </div>
          {dialStatus && <div className="mt-1 text-xs font-semibold text-slate-300">{dialStatus}</div>}
        </div>
      )}
    </>
  );
};
