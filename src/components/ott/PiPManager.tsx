import React, { useEffect, useState } from 'react';
import { PictureInPicture2 } from 'lucide-react';
import { useTvPlayer } from '../../context/TvPlayerContext';

interface PiPManagerProps {
  videoGetter: () => HTMLVideoElement | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: {
      requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
      window: Window | null;
    };
  }
}

export const PiPManager: React.FC<PiPManagerProps> = ({ videoGetter }) => {
  const { activeChannel, mode, setMode } = useTvPlayer();
  const [nativePipActive, setNativePipActive] = useState(false);
  const [autoPipOnBlur, setAutoPipOnBlur] = useState(false);

  const launchPictureInPicture = async () => {
    const video = videoGetter();
    // 1. Try Standard HTML5 Video Picture-in-Picture first for smooth OS-level floating video
    if (video && document.pictureInPictureEnabled && !video.disablePictureInPicture) {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
          setNativePipActive(false);
        } else {
          await video.requestPictureInPicture();
          setNativePipActive(true);
        }
        return;
      } catch {
        // Fall through to Document PiP or In-App Floating Mini-Player
      }
    }

    // 2. Try Document Picture-in-Picture API if available
    if (window.documentPictureInPicture && activeChannel) {
      try {
        const pipWin = await window.documentPictureInPicture.requestWindow({ width: 400, height: 245 });
        pipWin.document.body.style.margin = '0';
        pipWin.document.body.style.background = '#0B1220';
        pipWin.document.body.style.color = '#ffffff';
        pipWin.document.body.style.fontFamily = 'Inter, sans-serif';
        const wrap = pipWin.document.createElement('div');
        wrap.style.padding = '12px';
        wrap.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:700;margin-bottom:8px;"><span>● LIVE · ${activeChannel.name}</span></div><p style="font-size:11px;color:#94a3b8;">GoalLive Floating Broadcast Window active. Return to main tab for full DVR &amp; Match Center.</p>`;
        pipWin.document.body.appendChild(wrap);
        setNativePipActive(true);
        pipWin.addEventListener('pagehide', () => setNativePipActive(false));
        return;
      } catch {
        // Fall through to draggable in-app floating mini-player
      }
    }

    // 3. Universal In-App Draggable Floating Mini-Player fallback (works on 100% of browsers & mobile!)
    setMode(mode === 'mini' ? 'inline' : 'mini');
  };

  // Optional Auto-PiP when switching browser tabs
  useEffect(() => {
    if (!autoPipOnBlur || !activeChannel) return;
    const onVisibility = () => {
      if (document.hidden && !document.pictureInPictureElement) {
        const video = videoGetter();
        if (video && document.pictureInPictureEnabled) {
          void video.requestPictureInPicture().catch(() => {});
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [autoPipOnBlur, activeChannel, videoGetter]);

  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => void launchPictureInPicture()}
        title="Launch Picture-in-Picture (OS PiP / Floating Mini-Player)"
        className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition ${
          nativePipActive || mode === 'mini'
            ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#3B82F6]'
            : 'border-white/10 bg-[#1E293B] text-slate-200 hover:border-[#3B82F6]'
        }`}
      >
        <PictureInPicture2 className="h-3.5 w-3.5" />
        <span className="hidden md:inline">PiP</span>
      </button>
      <button
        type="button"
        onClick={() => setAutoPipOnBlur((v) => !v)}
        title="Auto-PiP when switching tabs"
        className={`hidden h-9 items-center rounded-lg border px-2 text-[10px] font-bold xl:inline-flex ${
          autoPipOnBlur
            ? 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#22C55E]'
            : 'border-white/10 bg-[#1E293B] text-slate-400 hover:text-white'
        }`}
      >
        Auto-PiP
      </button>
    </div>
  );
};
