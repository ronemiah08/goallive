import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  FastForward,
  GripHorizontal,
  Loader2,
  RefreshCw,
  Rewind,
  Server,
  Shield,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getProgramContext } from '../data/demoStreams';
import type {
  AspectFillMode,
  Channel,
  PlaybackState,
  PlayerTelemetry,
  SubtitleStyle,
} from '../types/streaming';

interface PlayerCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  channel: Channel | null;
  playback: PlaybackState;
  telemetry: PlayerTelemetry;
  aspectMode: AspectFillMode;
  ambientGlow: boolean;
  subtitleStyle: SubtitleStyle;
  showChannelBanner: boolean;
  showStats: boolean;
  channelDigits: string;
  onCloseStats: () => void;
  onToggleHud: () => void;
  onSeekRelative: (deltaSec: number) => void;
  onSetVolume: (vol: number) => void;
  onCycleAspectMode: () => void;
  onRetry: () => void;
  onSwitchServer: (idx: number, useProxy?: boolean) => void;
}

const FONT_SIZE_CLASSES: Record<SubtitleStyle['fontSize'], string> = {
  sm: 'text-sm md:text-base',
  md: 'text-base md:text-xl',
  lg: 'text-lg md:text-2xl',
  xl: 'text-xl md:text-3xl',
};

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const PlayerCanvas: React.FC<PlayerCanvasProps> = ({
  videoRef,
  channel,
  playback,
  telemetry,
  aspectMode,
  ambientGlow,
  subtitleStyle,
  showChannelBanner,
  showStats,
  channelDigits,
  onCloseStats,
  onToggleHud,
  onSeekRelative,
  onSetVolume,
  onCycleAspectMode,
  onRetry,
  onSwitchServer,
}) => {
  const [brightness, setBrightness] = useState(1);
  const [gestureHud, setGestureHud] = useState<{
    type: 'rewind' | 'forward' | 'brightness' | 'volume' | 'aspect';
    label: string;
    valuePct?: number;
  } | null>(null);
  const [ambientRgb, setAmbientRgb] = useState<string>('59, 130, 246');
  const [logoFailed, setLogoFailed] = useState(false);

  // Draggable Stats for Nerds coordinates
  const [statsPos, setStatsPos] = useState({ x: 16, y: 74 });
  const dragStateRef = useRef<{ dragging: boolean; offsetX: number; offsetY: number }>({
    dragging: false,
    offsetX: 0,
    offsetY: 0,
  });

  // Touch gesture tracking refs
  const lastTapRef = useRef<{ time: number; zone: 'left' | 'center' | 'right' }>({
    time: 0,
    zone: 'center',
  });
  const singleTapTimerRef = useRef<number | null>(null);
  const swipeRef = useRef<{
    active: boolean;
    side: 'left' | 'right' | null;
    startY: number;
    startValue: number;
    moved: boolean;
  }>({ active: false, side: null, startY: 0, startValue: 1, moved: false });
  const pinchDistRef = useRef<number | null>(null);
  const gestureTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLogoFailed(false);
  }, [channel?.id]);

  // Ambient Cinema Glow edge color sampler (graceful fallback if stream lacks crossOrigin canvas access)
  useEffect(() => {
    if (!ambientGlow) return;
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 9;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const categoryFallback: Record<string, string> = {
      'Live Sports': '34, 197, 94',
      '4K UHD': '59, 130, 246',
      'Movies & Series': '139, 92, 246',
      News: '239, 68, 68',
      Entertainment: '245, 158, 11',
      Kids: '14, 165, 233',
    };

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || !ctx || video.readyState < 2 || video.paused) {
        if (channel?.category && categoryFallback[channel.category]) {
          setAmbientRgb(categoryFallback[channel.category]);
        }
        return;
      }
      try {
        ctx.drawImage(video, 0, 0, 16, 9);
        const data = ctx.getImageData(0, 0, 16, 9).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 16) {
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          count += 1;
        }
        if (count > 0) {
          const avgR = Math.max(24, Math.min(230, Math.round(r / count)));
          const avgG = Math.max(30, Math.min(230, Math.round(g / count)));
          const avgB = Math.max(48, Math.min(245, Math.round(b / count)));
          setAmbientRgb(`${avgR}, ${avgG}, ${avgB}`);
        }
      } catch {
        // Cross-origin frame without CORS headers: use dynamic category ambient aura
        if (channel?.category && categoryFallback[channel.category]) {
          setAmbientRgb(categoryFallback[channel.category]);
        }
      }
    }, 800);

    return () => window.clearInterval(timer);
  }, [ambientGlow, channel?.category, videoRef]);

  const flashGestureHud = (
    type: 'rewind' | 'forward' | 'brightness' | 'volume' | 'aspect',
    label: string,
    valuePct?: number
  ) => {
    setGestureHud({ type, label, valuePct });
    if (gestureTimerRef.current !== null) window.clearTimeout(gestureTimerRef.current);
    gestureTimerRef.current = window.setTimeout(() => setGestureHud(null), 1100);
  };

  // Mobile Touch Gesture Handlers: Double-tap ±10s, Vertical Swipe Brightness/Volume, Pinch-to-Fill
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchDistRef.current = Math.hypot(dx, dy);
      return;
    }
    if (e.touches.length !== 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = (e.touches[0].clientX - rect.left) / Math.max(1, rect.width);
    const side = xRatio <= 0.25 ? 'left' : xRatio >= 0.75 ? 'right' : null;
    swipeRef.current = {
      active: Boolean(side),
      side,
      startY: e.touches[0].clientY,
      startValue: side === 'left' ? brightness : playback.volume,
      moved: false,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchDistRef.current !== null) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dist - pinchDistRef.current) > 48) {
        pinchDistRef.current = dist;
        onCycleAspectMode();
        flashGestureHud('aspect', `Zoom: ${aspectMode === 'fit' ? 'Fill / Crop' : aspectMode === 'fill' ? 'Stretch' : 'Fit'}`);
      }
      return;
    }

    if (!swipeRef.current.active || !swipeRef.current.side || e.touches.length !== 1) return;
    const dy = swipeRef.current.startY - e.touches[0].clientY;
    if (Math.abs(dy) < 12) return;
    swipeRef.current.moved = true;

    const delta = dy / 220;
    if (swipeRef.current.side === 'left') {
      const nextB = Math.max(0.3, Math.min(1, swipeRef.current.startValue + delta));
      setBrightness(nextB);
      flashGestureHud('brightness', `${Math.round(nextB * 100)}%`, Math.round(nextB * 100));
    } else {
      const nextV = Math.max(0, Math.min(1, swipeRef.current.startValue + delta));
      onSetVolume(nextV);
      flashGestureHud('volume', `${Math.round(nextV * 100)}%`, Math.round(nextV * 100));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    pinchDistRef.current = null;
    if (swipeRef.current.moved) {
      swipeRef.current.active = false;
      swipeRef.current.moved = false;
      return;
    }
    swipeRef.current.active = false;

    const touch = e.changedTouches[0];
    if (!touch) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = (touch.clientX - rect.left) / Math.max(1, rect.width);
    const zone: 'left' | 'center' | 'right' =
      xRatio <= 0.35 ? 'left' : xRatio >= 0.65 ? 'right' : 'center';

    const now = Date.now();
    if (now - lastTapRef.current.time < 300 && lastTapRef.current.zone === zone && zone !== 'center') {
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      if (zone === 'left') {
        onSeekRelative(-10);
        flashGestureHud('rewind', '-10s');
      } else {
        onSeekRelative(10);
        flashGestureHud('forward', '+10s');
      }
      lastTapRef.current = { time: 0, zone: 'center' };
    } else {
      lastTapRef.current = { time: now, zone };
      if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = window.setTimeout(() => {
        onToggleHud();
      }, 240);
    }
  };

  // Draggable Stats for Nerds mouse/pointer drag
  const handleStatsPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    dragStateRef.current = {
      dragging: true,
      offsetX: e.clientX - statsPos.x,
      offsetY: e.clientY - statsPos.y,
    };
    const onMove = (ev: PointerEvent) => {
      if (!dragStateRef.current.dragging) return;
      setStatsPos({
        x: Math.max(8, Math.min(window.innerWidth - 320, ev.clientX - dragStateRef.current.offsetX)),
        y: Math.max(8, Math.min(window.innerHeight - 240, ev.clientY - dragStateRef.current.offsetY)),
      });
    };
    const onUp = () => {
      dragStateRef.current.dragging = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const objectFitClass =
    aspectMode === 'fill'
      ? 'object-cover'
      : aspectMode === 'stretch'
        ? 'object-fill'
        : 'object-contain';

  const programCtx = channel ? getProgramContext(channel) : null;
  const allSources = channel ? [channel.streamUrl, ...(channel.backupUrls || [])].filter(Boolean) : [];

  // Bitrate sparkline SVG path for Stats for Nerds
  const sparkData = telemetry.bitrateHistory.length > 1 ? telemetry.bitrateHistory : [0, 0];
  const sparkMax = Math.max(500, ...sparkData);
  const sparkPoints = sparkData
    .map((val, idx) => {
      const x = (idx / Math.max(1, sparkData.length - 1)) * 240;
      const y = 38 - (val / sparkMax) * 34;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#0B1220] select-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={(e) => {
        // Desktop click toggles HUD visibility cleanly without interfering with buttons
        if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'VIDEO') {
          onToggleHud();
        }
      }}
    >
      {/* Ambient Cinema Glow Aura */}
      {ambientGlow && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-6 opacity-45 blur-3xl transition-colors duration-700"
          style={{
            background: `radial-gradient(circle at 50% 50%, rgba(${ambientRgb}, 0.55) 0%, rgba(11, 18, 32, 0.96) 72%)`,
          }}
        />
      )}

      {/* Core HTML5 Video Canvas */}
      <video
        ref={videoRef}
        playsInline
        crossOrigin="anonymous"
        className={`relative z-10 h-full w-full bg-black/90 transition-all duration-200 ${objectFitClass}`}
      />

      {/* Mobile Touch Brightness Dimmer Overlay */}
      {brightness < 0.99 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-15 bg-black transition-opacity duration-75"
          style={{ opacity: Math.max(0, 1 - brightness) }}
        />
      )}

      {/* Custom Styled Closed Captions / WebVTT Subtitle Layer */}
      {playback.activeCueText && (
        <div className="pointer-events-none absolute inset-x-4 bottom-24 z-20 flex justify-center text-center md:bottom-28">
          <span
            className={`max-w-3xl whitespace-pre-line rounded-lg px-3.5 py-1.5 font-semibold leading-snug ${FONT_SIZE_CLASSES[subtitleStyle.fontSize]}`}
            style={{
              color: subtitleStyle.textColor,
              backgroundColor: `rgba(11, 18, 32, ${subtitleStyle.backgroundOpacity / 100})`,
              textShadow: subtitleStyle.dropShadow ? '0 2px 6px rgba(0,0,0,0.95)' : 'none',
            }}
          >
            {playback.activeCueText}
          </span>
        </div>
      )}

      {/* Loading / Buffering Cinema Spinner */}
      {(playback.status === 'loading' || playback.status === 'buffering') && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#0B1220]/35 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-white/10 bg-[#111B2E]/90 px-5 py-4 shadow-2xl backdrop-blur-xl">
            <Loader2 className="h-7 w-7 animate-spin text-[#3B82F6]" />
            <span className="text-xs font-semibold tracking-wide text-slate-200">
              {playback.status === 'loading'
                ? `Tuning ${channel?.name || 'Stream'}...`
                : 'Buffering adaptive stream...'}
            </span>
          </div>
        </div>
      )}

      {/* Resilient Error & Instant Failover HUD */}
      {playback.status === 'error' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B1220]/85 p-4 backdrop-blur-md">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#111B2E]/95 p-5 text-left shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EF4444]/15 text-[#EF4444]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-white">Playback Recovery Needed</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {playback.errorMessage || 'Stream feed timed out or blocked cross-origin access.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-tv-focusable="true"
                onClick={onRetry}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 text-xs font-bold text-[#052E16] transition hover:brightness-110 focus-visible:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
              >
                <RefreshCw className="h-4 w-4" />
                Retry Stream
              </button>
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => onSwitchServer(playback.activeSourceIndex, true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#172338] px-3.5 text-xs font-semibold text-white transition hover:bg-[#1E2E49] focus-visible:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
              >
                <Shield className="h-4 w-4 text-[#3B82F6]" />
                Route via CORS Proxy
              </button>
              {allSources.length > 1 && (
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => onSwitchServer((playback.activeSourceIndex + 1) % allSources.length)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#172338] px-3.5 text-xs font-semibold text-white transition hover:bg-[#1E2E49] focus-visible:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
                >
                  <Server className="h-4 w-4 text-[#22C55E]" />
                  Switch Server ({((playback.activeSourceIndex + 1) % allSources.length) + 1}/{allSources.length})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Double-Tap Ripple & Vertical Swipe Indicator HUD */}
      {gestureHud && (
        <div
          className={`pointer-events-none absolute inset-y-0 z-25 flex items-center ${
            gestureHud.type === 'rewind' || gestureHud.type === 'brightness'
              ? 'left-6 md:left-12'
              : gestureHud.type === 'forward' || gestureHud.type === 'volume'
                ? 'right-6 md:right-12'
                : 'inset-x-0 justify-center'
          }`}
        >
          {gestureHud.type === 'brightness' || gestureHud.type === 'volume' ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-[#111B2E]/90 px-3 py-3.5 shadow-xl backdrop-blur-xl">
              {gestureHud.type === 'brightness' ? (
                <Sun className="h-4 w-4 text-[#FACC15]" />
              ) : (gestureHud.valuePct ?? 0) === 0 ? (
                <VolumeX className="h-4 w-4 text-[#EF4444]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#3B82F6]" />
              )}
              <div className="relative h-28 w-1.5 overflow-hidden rounded-full bg-white/15">
                <div
                  className="absolute inset-x-0 bottom-0 rounded-full bg-[#3B82F6] transition-all duration-75"
                  style={{ height: `${gestureHud.valuePct ?? 0}%` }}
                />
              </div>
              <span className="text-[11px] font-bold tabular-nums text-white">{gestureHud.label}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#111B2E]/90 px-4 py-3 text-white shadow-2xl backdrop-blur-xl animate-pulse">
              {gestureHud.type === 'rewind' && <Rewind className="h-5 w-5 text-[#3B82F6]" />}
              {gestureHud.type === 'forward' && <FastForward className="h-5 w-5 text-[#22C55E]" />}
              <span className="text-sm font-bold tabular-nums">{gestureHud.label}</span>
            </div>
          )}
        </div>
      )}

      {/* Numeric Remote / Keyboard Channel Dialer OSD (0-9 Entry) */}
      {channelDigits && (
        <div className="pointer-events-none absolute right-6 top-6 z-30 rounded-2xl border border-[#3B82F6]/60 bg-[#111B2E]/92 px-5 py-3 shadow-2xl backdrop-blur-xl">
          <div className="text-[10px] font-bold uppercase tracking-widest text-[#3B82F6]">Channel Tune</div>
          <div className="mt-0.5 font-mono text-3xl font-black tracking-widest text-white tabular-nums">
            {channelDigits}
          </div>
        </div>
      )}

      {/* Classic 10-Foot TV Channel Banner OSD (4 seconds on channel zap) */}
      {showChannelBanner && channel && (
        <div className="pointer-events-none absolute inset-x-4 top-16 z-25 mx-auto max-w-2xl md:top-20">
          <div className="flex items-center gap-4 rounded-2xl border border-white/12 bg-[#111B2E]/90 p-4 shadow-2xl backdrop-blur-xl">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#172338]">
              {channel.logo && !logoFailed ? (
                <img
                  src={channel.logo}
                  alt={channel.name}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="h-10 w-10 object-contain"
                />
              ) : (
                <span className="font-mono text-sm font-black tracking-tight text-[#3B82F6]">
                  {channel.callSign}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-[#3B82F6]/20 px-2 py-0.5 font-mono text-xs font-extrabold text-[#3B82F6] tabular-nums">
                  CH {channel.number}
                </span>
                <span className="truncate text-base font-bold text-white">{channel.name}</span>
                <span className="text-xs font-semibold text-slate-400">
                  {[
                    channel.is4K ? '4K UHD' : 'HD',
                    channel.isHDR ? 'HDR10' : null,
                    channel.isAtmos ? 'Atmos' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              {programCtx?.current && (
                <>
                  <p className="mt-1 truncate text-sm font-semibold text-slate-100">
                    {programCtx.current.title}
                  </p>
                  <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-300 tabular-nums">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#22C55E]"
                        style={{ width: `${programCtx.progressPct}%` }}
                      />
                    </div>
                    <span>{programCtx.remainingMin}m left</span>
                    {programCtx.next && (
                      <span className="hidden truncate text-slate-400 sm:inline">
                        Next {formatClock(programCtx.next.startTime)}: {programCtx.next.title}
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Draggable "Stats for Nerds" Engineering Telemetry Overlay */}
      {showStats && (
        <div
          style={{ left: statsPos.x, top: statsPos.y }}
          className="absolute z-35 w-[310px] max-w-[calc(100vw-24px)] rounded-2xl border border-white/12 bg-[#0B1220]/92 p-3.5 text-[11px] text-slate-200 shadow-2xl backdrop-blur-xl"
        >
          <div
            onPointerDown={handleStatsPointerDown}
            className="mb-2.5 flex cursor-grab items-center justify-between border-b border-white/10 pb-2 active:cursor-grabbing"
          >
            <div className="flex items-center gap-1.5 font-bold text-white">
              <Activity className="h-3.5 w-3.5 text-[#22C55E]" />
              <span>Stats for Nerds</span>
              <GripHorizontal className="h-3.5 w-3.5 text-slate-500" />
            </div>
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onCloseStats}
              aria-label="Close telemetry overlay"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 tabular-nums">
            <span className="text-slate-400">Engine / Proto</span>
            <span className="text-right font-mono font-semibold text-white">
              {telemetry.engineMode === 'shaka' ? 'Shaka' : 'Native'} · {telemetry.protocol}
            </span>

            <span className="text-slate-400">DRM System</span>
            <span className="truncate text-right font-mono font-semibold text-[#3B82F6]">
              {telemetry.drmSystem}
            </span>

            <span className="text-slate-400">Viewport / Video</span>
            <span className="text-right font-mono text-white">
              {telemetry.viewportWidth}×{telemetry.viewportHeight} / {telemetry.videoWidth}×{telemetry.videoHeight}@{telemetry.fps}
            </span>

            <span className="text-slate-400">Codecs (V / A)</span>
            <span className="truncate text-right font-mono text-slate-200">
              {telemetry.videoCodec} / {telemetry.audioCodec}
            </span>

            <span className="text-slate-400">Est. BW / Stream</span>
            <span className="text-right font-mono text-[#22C55E]">
              {(telemetry.estimatedBandwidthKbps / 1000).toFixed(1)} / {(telemetry.streamBitrateKbps / 1000).toFixed(2)} Mbps
            </span>

            <span className="text-slate-400">Buffer / Latency</span>
            <span className="text-right font-mono text-white">
              {telemetry.bufferHealthSec.toFixed(1)}s · {telemetry.liveLatencySec.toFixed(1)}s
            </span>

            <span className="text-slate-400">Dropped / Stalls</span>
            <span className="text-right font-mono text-white">
              {telemetry.droppedFrames} / {telemetry.decodedFrames} ({telemetry.stallCount})
            </span>
          </div>

          {/* Live Real-Time Bitrate Sparkline Graph */}
          <div className="mt-3 rounded-xl border border-white/8 bg-[#111B2E]/90 p-2">
            <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
              <span>Live Bitrate (30s)</span>
              <span className="font-mono font-semibold text-[#22C55E]">
                {telemetry.streamBitrateKbps > 0 ? `${telemetry.streamBitrateKbps} kbps` : 'Sampling...'}
              </span>
            </div>
            <svg viewBox="0 0 240 42" className="h-10 w-full overflow-visible">
              <defs>
                <linearGradient id="bitrateSparkFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#22C55E" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#22C55E" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <polyline
                fill="none"
                stroke="#22C55E"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={sparkPoints}
              />
              <polygon
                fill="url(#bitrateSparkFill)"
                points={`0,40 ${sparkPoints} 240,40`}
              />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
};
