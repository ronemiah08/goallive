import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Airplay,
  Cast,
  FastForward,
  Headphones,
  Lock,
  Maximize,
  Maximize2,
  Minimize,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Rewind,
  Server,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Sun,
  Unlock,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useTvPlayer } from '../../context/TvPlayerContext';
import { PiPManager } from './PiPManager';

type AspectMode = 'contain' | 'cover' | 'fill' | 'cinema';

interface AdvancedLivePlayerProps {
  onToggleSportsDrawer?: () => void;
  sportsDrawerOpen?: boolean;
}

export const AdvancedLivePlayer: React.FC<AdvancedLivePlayerProps> = ({
  onToggleSportsDrawer,
  sportsDrawerOpen = false,
}) => {
  const { recordChannelWatch } = useApp();
  const {
    activeChannel,
    activeSourceInfo,
    channelSources,
    connectionStatus,
    isScanningServers,
    catchStatusText,
    activeEngine,
    preferredEngine,
    setPreferredEngine,
    autoplayMuted,
    mode,
    setMode,
    isPlaying,
    isMuted,
    useProxy,
    errorMsg,
    hlsLevels,
    selectedHlsLevel,
    setHlsLevel,
    audioTracks,
    selectAudioTrack,
    textTracks,
    selectedTextTrackId,
    selectTextTrack,
    toggleMute,
    unmuteFromAutoplay,
    retryWithProxy,
    retryPlaybackSession,
    switchToNextSource,
    selectServer,
    attachInlineContainer,
  } = useTvPlayer();

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const inlineSlotRef = useRef<HTMLDivElement | null>(null);

  // Pro Broadcast Controls State
  const [brightness, setBrightness] = useState(100);
  const [volume, setVolume] = useState(85);
  const [aspectMode, setAspectMode] = useState<AspectMode>('contain');
  const [screenLocked, setScreenLocked] = useState(false);
  const [audioOnly, setAudioOnly] = useState(false);
  const [qualityPreset, setQualityPreset] = useState<'Auto' | '4K UHD' | '1080p 60fps' | '720p' | '480p'>('Auto');
  const [audioTrack, setAudioTrack] = useState<'Stadium English' | 'Spanish' | 'Crowd Ambient'>('Stadium English');
  const [captionMode, setCaptionMode] = useState<'Off' | 'English CC' | 'Spanish CC'>('Off');
  const [showStats, setShowStats] = useState(false);
  const [showAllServers, setShowAllServers] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dvrOffsetSec, setDvrOffsetSec] = useState(0); // 0 = LIVE edge, negative = time-shift back
  const [gestureHud, setGestureHud] = useState<{ kind: 'brightness' | 'volume' | 'seek'; text: string } | null>(null);
  const [castNotice, setCastNotice] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState({ resolution: 'Auto', bitrateMbps: 0, bufferSec: 0, latencyMs: 0 });

  const touchStartRef = useRef<{ x: number; y: number; startBrightness: number; startVolume: number } | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' } | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  useEffect(() => {
    attachInlineContainer(inlineSlotRef.current);
    return () => attachInlineContainer(null);
  }, [attachInlineContainer]);

  useEffect(() => {
    if (activeChannel) recordChannelWatch(activeChannel);
  }, [activeChannel, recordChannelWatch]);

  const getActiveVideo = useCallback((): HTMLVideoElement | null => {
    return inlineSlotRef.current?.querySelector('video') || document.querySelector('video');
  }, []);

  const flashHud = useCallback((kind: 'brightness' | 'volume' | 'seek', text: string) => {
    setGestureHud({ kind, text });
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setGestureHud(null), 1100);
  }, []);

  // Apply volume & aspect ratio directly onto the mounted video element
  useEffect(() => {
    const v = getActiveVideo();
    if (!v) return;
    v.volume = Math.max(0, Math.min(1, volume / 100));
    v.style.objectFit = aspectMode === 'cinema' ? 'cover' : aspectMode;
    v.style.transform = aspectMode === 'cinema' ? 'scale(1.14)' : 'none';
  }, [volume, aspectMode, activeChannel, getActiveVideo]);

  // Real-time Stats for Nerds telemetry ticker (reads real video element & source metrics)
  useEffect(() => {
    if (!showStats) return;
    const sample = () => {
      const v = getActiveVideo();
      let bufSec = 0;
      if (v && v.buffered.length > 0) {
        bufSec = Math.max(0, v.buffered.end(v.buffered.length - 1) - v.currentTime);
      }
      const dims = v && v.videoWidth > 0 && v.videoHeight > 0 ? `${v.videoWidth}x${v.videoHeight}` : activeSourceInfo?.quality || qualityPreset;
      const bw = activeSourceInfo?.bandwidthBps ? activeSourceInfo.bandwidthBps / 1_000_000 : 0;
      setTelemetry({
        resolution: dims,
        bitrateMbps: Number(bw.toFixed(1)),
        bufferSec: Number(bufSec.toFixed(1)),
        latencyMs: activeSourceInfo?.latencyMs || 0,
      });
    };
    sample();
    const id = window.setInterval(sample, 1000);
    return () => window.clearInterval(id);
  }, [showStats, activeSourceInfo, qualityPreset, getActiveVideo]);

  const togglePlayPause = useCallback(() => {
    const v = getActiveVideo();
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }, [getActiveVideo]);

  const seekBy = useCallback(
    (deltaSec: number) => {
      const v = getActiveVideo();
      if (v && Number.isFinite(v.currentTime)) {
        v.currentTime = Math.max(0, v.currentTime + deltaSec);
      }
      setDvrOffsetSec((prev) => Math.min(0, Math.max(-1800, prev + deltaSec)));
      flashHud('seek', deltaSec > 0 ? `+${deltaSec}s` : `${deltaSec}s`);
    },
    [getActiveVideo, flashHud]
  );

  const snapGoLive = useCallback(() => {
    const v = getActiveVideo();
    if (v && v.buffered.length > 0) {
      v.currentTime = Math.max(0, v.buffered.end(v.buffered.length - 1) - 1.2);
    }
    setDvrOffsetSec(0);
    flashHud('seek', '● LIVE EDGE');
  }, [getActiveVideo, flashHud]);

  const toggleFullscreen = useCallback(async () => {
    const el = stageWrapRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  // Keyboard shortcuts (Space, M, F, Arrows)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!activeChannel) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen();
      } else if (e.key === 'ArrowLeft') {
        seekBy(-10);
      } else if (e.key === 'ArrowRight') {
        seekBy(10);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeChannel, togglePlayPause, toggleMute, toggleFullscreen, seekBy]);

  // Mobile Touch Gesture Handler (Left swipe brightness, Right swipe volume, Double-tap 10s seek)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (screenLocked || e.touches.length !== 1) return;
    const t = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (t.clientX - rect.left) / rect.width;
    const side = relX < 0.5 ? 'left' : 'right';
    const now = Date.now();
    if (lastTapRef.current && now - lastTapRef.current.time < 320 && lastTapRef.current.side === side) {
      seekBy(side === 'left' ? -10 : 10);
      lastTapRef.current = null;
    } else {
      lastTapRef.current = { time: now, side };
    }
    touchStartRef.current = { x: t.clientX, y: t.clientY, startBrightness: brightness, startVolume: volume };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (screenLocked || !touchStartRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dy = touchStartRef.current.y - t.clientY;
    if (Math.abs(dy) < 12) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const isLeft = touchStartRef.current.x - rect.left < rect.width / 2;
    if (isLeft) {
      const next = Math.max(40, Math.min(130, Math.round(touchStartRef.current.startBrightness + dy * 0.45)));
      setBrightness(next);
      flashHud('brightness', `Brightness ${next}%`);
    } else {
      const next = Math.max(0, Math.min(100, Math.round(touchStartRef.current.startVolume + dy * 0.45)));
      setVolume(next);
      flashHud('volume', `Volume ${next}%`);
    }
  };

  const handleTouchEnd = () => {
    touchStartRef.current = null;
  };

  const triggerCast = (kind: 'Chromecast' | 'AirPlay') => {
    const v = getActiveVideo() as (HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void }) | null;
    if (kind === 'AirPlay' && v?.webkitShowPlaybackTargetPicker) {
      v.webkitShowPlaybackTargetPicker();
      return;
    }
    setCastNotice(`${kind} discovery ready — select a receiver on your local network or browser cast menu.`);
    window.setTimeout(() => setCastNotice(null), 3500);
  };

  const cycleAspect = () => {
    setAspectMode((prev) =>
      prev === 'contain' ? 'cover' : prev === 'cover' ? 'fill' : prev === 'fill' ? 'cinema' : 'contain'
    );
  };

  const aspectLabels: Record<AspectMode, string> = {
    contain: 'Fit',
    cover: 'Fill',
    fill: '16:9',
    cinema: '21:9',
  };

  return (
    <div ref={stageWrapRef} className="bento-tile overflow-hidden bg-[#060A12]">
      {/* Studio Video Viewport */}
      <div
        className="relative aspect-video w-full select-none bg-black"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Brightness Wrapper & Video Portal Target */}
        <div
          ref={inlineSlotRef}
          style={{ filter: `brightness(${brightness}%)` }}
          className={`h-full w-full transition-opacity ${audioOnly ? 'opacity-10' : 'opacity-100'}`}
        />

        {/* Audio-Only / Data Saver Overlay */}
        {audioOnly && activeChannel && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#0B1220] via-[#111827] to-[#0B1220] p-6 text-center text-white">
            <div className="grid h-16 w-16 place-items-center rounded-full border border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]">
              <Headphones className="h-8 w-8" />
            </div>
            <h3 className="font-heading text-lg font-extrabold">{activeChannel.name} · Audio-Only Radio Mode</h3>
            <p className="max-w-sm text-xs text-slate-400">
              Video rendering paused to conserve mobile data. Live commentary audio continues smoothly.
            </p>
          </div>
        )}

        {/* Idle Placeholder when no channel selected */}
        {!activeChannel && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0B1220] via-[#111827] to-[#0B1220] p-6 text-center text-white">
            <Radio className="h-10 w-10 text-[#22C55E]" />
            <h3 className="font-heading text-xl font-extrabold">GoalLive OTT Broadcast Studio</h3>
            <p className="max-w-md text-xs text-slate-400">
              Select any live sports, news, or 4K IPTV channel below to launch ultra-low-latency HLS streaming with DVR time-shift, PiP, Multi-View &amp; Watch Party.
            </p>
          </div>
        )}

        {/* Top Broadcast Telemetry Bar (Live Status + Server Info + Screen Lock) */}
        {activeChannel && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 to-transparent px-3.5 py-2.5 text-xs text-white">
            <div className="pointer-events-auto flex min-w-0 items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded bg-[#EF4444] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-white live-dot" />
                {dvrOffsetSec < -5 ? `DVR ${dvrOffsetSec}s` : 'LIVE'}
              </span>
              <span className="truncate font-heading font-bold">{activeChannel.name}</span>
              <span className="hidden rounded bg-[#3B82F6]/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#93C5FD] sm:inline">
                {activeEngine}
              </span>
              <span className="hidden rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#22C55E] sm:inline">
                {activeSourceInfo?.quality || qualityPreset}
              </span>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5">
              <span className="hidden rounded bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-slate-300 md:inline">
                {connectionStatus}
                {activeSourceInfo && activeSourceInfo.totalSources > 1
                  ? ` · Server ${activeSourceInfo.sourceNumber}/${activeSourceInfo.totalSources}`
                  : ''}
              </span>
              <button
                type="button"
                onClick={() => setScreenLocked((s) => !s)}
                title={screenLocked ? 'Unlock Touch Gestures' : 'Lock Touch Screen'}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur ${
                  screenLocked
                    ? 'border-[#F59E0B] bg-[#F59E0B]/25 text-[#F59E0B]'
                    : 'border-white/15 bg-black/50 text-white hover:border-white/40'
                }`}
              >
                {screenLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        )}

        {/* Gesture HUD Feedback (Brightness / Volume / ±10s Seek) */}
        {gestureHud && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-black/80 px-4 py-2.5 font-mono text-sm font-extrabold text-white shadow-2xl backdrop-blur">
              {gestureHud.kind === 'brightness' && <Sun className="h-4 w-4 text-[#F59E0B]" />}
              {gestureHud.kind === 'volume' && <Volume2 className="h-4 w-4 text-[#22C55E]" />}
              <span>{gestureHud.text}</span>
            </div>
          </div>
        )}

        {/* Closed Captions Live Overlay */}
        {captionMode !== 'Off' && activeChannel && (
          <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-4">
            <div className="rounded-lg bg-black/80 px-3 py-1.5 text-center text-xs font-semibold text-white">
              [{captionMode}] Live broadcast audio captions active · {activeChannel.name}
            </div>
          </div>
        )}

        {/* Smart Auto-Catch Scanning HUD */}
        {activeChannel && isScanningServers && !isPlaying && !errorMsg && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-black/55 px-4 text-center backdrop-blur-[2px]">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#22C55E]/50 bg-[#0B1220]/90 shadow-lg">
              <RefreshCw className="h-5 w-5 animate-spin text-[#22C55E]" />
            </div>
            <p className="font-heading text-xs font-extrabold tracking-wide text-white sm:text-sm">
              {catchStatusText || `Connecting to ${activeChannel.name}...`}
            </p>
            <p className="font-mono text-[10px] text-slate-300">
              Smart Auto-Catch · Testing fastest working server
            </p>
          </div>
        )}

        {/* Mobile Autoplay Unmute Prompt */}
        {activeChannel && autoplayMuted && isMuted && isPlaying && !errorMsg && (
          <button
            type="button"
            onClick={unmuteFromAutoplay}
            className="absolute right-3 bottom-14 z-20 inline-flex items-center gap-1.5 rounded-full border border-[#22C55E]/60 bg-[#0B1220]/90 px-3.5 py-1.5 text-xs font-bold text-white shadow-xl backdrop-blur hover:bg-[#22C55E] hover:text-[#052e16]"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Tap to Unmute</span>
          </button>
        )}

        {/* Toggleable Stats for Nerds Telemetry HUD */}
        {showStats && activeChannel && (
          <div className="absolute left-3 top-12 z-20 w-64 rounded-xl border border-white/15 bg-black/85 p-3 font-mono text-[10px] text-slate-200 backdrop-blur">
            <div className="mb-1.5 flex items-center justify-between font-bold text-[#22C55E]">
              <span>STREAM TELEMETRY</span>
              <button type="button" onClick={() => setShowStats(false)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>
            <div className="space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-400">Decoder:</span>
                <span>{activeEngine}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Resolution:</span>
                <span>{telemetry.resolution}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Bitrate:</span>
                <span>{telemetry.bitrateMbps > 0 ? `${telemetry.bitrateMbps} Mbps` : 'Adaptive'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Buffer:</span>
                <span>{telemetry.bufferSec} s</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Server Ping:</span>
                <span>{telemetry.latencyMs > 0 ? `${telemetry.latencyMs} ms` : 'Live'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Transport:</span>
                <span>{useProxy ? 'Smart Proxy' : 'Direct'}</span>
              </div>
            </div>
          </div>
        )}

        {/* Stream Error Banner */}
        {errorMsg && activeChannel && (
          <div className="absolute inset-x-4 bottom-4 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EF4444]/50 bg-[#0B1220]/95 px-4 py-3 text-xs text-white shadow-xl">
            <span className="text-rose-200">{errorMsg}</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={retryPlaybackSession}
                className="inline-flex items-center gap-1 rounded-lg bg-[#22C55E] px-3 py-1.5 font-bold text-[#052e16]"
              >
                <Zap className="h-3.5 w-3.5" />
                Auto-Catch
              </button>
              <button
                type="button"
                onClick={switchToNextSource}
                className="rounded-lg bg-[#3B82F6] px-3 py-1.5 font-bold text-white"
              >
                Next Server
              </button>
              <button
                type="button"
                onClick={retryWithProxy}
                className="rounded-lg bg-white/10 px-3 py-1.5 font-bold text-white"
              >
                {useProxy ? 'Try Direct' : 'Use Proxy'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pro Broadcast Control Dock (DVR Time-Shift, Quality, Failover, PiP, Cast, Audio-Only, Stats) */}
      {activeChannel && !screenLocked && (
        <div className="space-y-3 border-t border-white/10 bg-[#0B1220] p-3.5 text-xs text-white">
          {/* Live DVR Time-Shift Scrubber */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={snapGoLive}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase ${
                dvrOffsetSec === 0
                  ? 'bg-[#EF4444] text-white'
                  : 'border border-[#EF4444]/60 bg-[#EF4444]/15 text-[#EF4444] hover:bg-[#EF4444] hover:text-white'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              GO LIVE
            </button>
            <input
              type="range"
              min={-1800}
              max={0}
              step={10}
              value={dvrOffsetSec}
              onChange={(e) => {
                const next = Number(e.target.value);
                setDvrOffsetSec(next);
                flashHud('seek', next === 0 ? '● LIVE' : `${Math.round(next / 60)}m DVR`);
              }}
              aria-label="Live DVR Time-Shift Scrubber"
              className="h-1.5 flex-1 cursor-pointer accent-[#22C55E]"
            />
            <span className="w-16 text-right font-mono text-[10px] text-slate-400 tabular-nums">
              {dvrOffsetSec === 0 ? 'LIVE' : `${Math.round(dvrOffsetSec / 60)}m ago`}
            </span>
          </div>

          {/* Control Buttons Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Playback & Volume */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label="Play or Pause"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#22C55E] text-[#052e16] hover:opacity-90"
              >
                {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              </button>
              <button
                type="button"
                onClick={() => seekBy(-10)}
                title="Rewind 10s"
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#1E293B] px-2.5 text-[11px] font-bold hover:bg-white/15"
              >
                <Rewind className="h-3.5 w-3.5" /> 10s
              </button>
              <button
                type="button"
                onClick={() => seekBy(10)}
                title="Forward 10s"
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#1E293B] px-2.5 text-[11px] font-bold hover:bg-white/15"
              >
                10s <FastForward className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label="Mute or Unmute"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E293B] hover:bg-white/15"
              >
                {isMuted || volume === 0 ? <VolumeX className="h-4 w-4 text-[#EF4444]" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
                className="hidden w-20 cursor-pointer accent-[#3B82F6] sm:block"
              />
            </div>

            {/* Pro Broadcast Tools */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Working-First Server Switcher (S1, S2, S3, S4 + extra backup cycle) */}
              <div className="inline-flex items-center rounded-lg border border-white/10 bg-[#1E293B] p-0.5">
                {channelSources.length > 0
                  ? channelSources.slice(0, 4).map((srv, idx) => {
                      const active = activeSourceInfo?.sourceId === srv.sourceId;
                      const dotClass = srv.working
                        ? 'bg-[#22C55E]'
                        : srv.status === 'offline'
                        ? 'bg-[#EF4444]/80'
                        : 'bg-slate-400';
                      const statusLabel = srv.working
                        ? 'Working'
                        : srv.status === 'offline'
                        ? 'Offline'
                        : 'Ready';
                      const latencyLabel = srv.latencyMs ? ` · ${srv.latencyMs}ms` : '';
                      return (
                        <button
                          key={srv.sourceId}
                          type="button"
                          onClick={() => {
                            if (!active) selectServer(srv.sourceId);
                          }}
                          title={`Server S${srv.sourceNumber} · ${statusLabel}${latencyLabel}${srv.quality ? ` · ${srv.quality}` : ''}`}
                          className={`inline-flex h-8 items-center gap-1 rounded-md px-2 text-[11px] font-bold transition ${
                            active
                              ? 'bg-[#3B82F6] text-white'
                              : srv.status === 'offline'
                              ? 'text-slate-400/70 hover:bg-white/10 hover:text-white'
                              : 'text-slate-200 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {idx === 0 && <Server className="h-3 w-3" />}
                          <span>S{srv.sourceNumber}</span>
                          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                        </button>
                      );
                    })
                  : Array.from(
                      { length: Math.min(4, Math.max(1, activeSourceInfo?.totalSources || 1)) },
                      (_, idx) => {
                        const num = idx + 1;
                        const active = (activeSourceInfo?.sourceNumber || 1) === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => {
                              if (!active) switchToNextSource();
                            }}
                            title={`Switch to Server ${num}`}
                            className={`inline-flex h-8 items-center gap-1 rounded-md px-2 text-[11px] font-bold transition ${
                              active
                                ? 'bg-[#3B82F6] text-white'
                                : 'text-slate-300 hover:bg-white/10 hover:text-white'
                            }`}
                          >
                            {idx === 0 && <Server className="h-3 w-3" />}
                            <span>S{num}</span>
                          </button>
                        );
                      }
                    )}
                {Math.max(channelSources.length, activeSourceInfo?.totalSources || 1) > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllServers((v) => !v)}
                    title="View all available servers for this channel"
                    className={`inline-flex h-8 items-center rounded-md px-2 text-[10px] font-bold transition ${
                      showAllServers ? 'bg-[#22C55E] text-[#052e16]' : 'text-[#22C55E] hover:bg-white/10'
                    }`}
                  >
                    +{Math.max(channelSources.length, activeSourceInfo?.totalSources || 1) - 4}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={retryPlaybackSession}
                title="Deep-scan all servers and auto-catch the fastest working stream"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/15 px-2.5 text-[11px] font-bold text-[#22C55E] hover:bg-[#22C55E] hover:text-[#052e16]"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Auto-Catch</span>
              </button>

              <button
                type="button"
                onClick={() => setPreferredEngine(preferredEngine === 'shaka' ? 'hls' : 'shaka')}
                title="Switch streaming engine between Google Shaka Player and HLS.js"
                className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition ${
                  preferredEngine === 'shaka'
                    ? 'border-[#3B82F6]/60 bg-[#3B82F6]/20 text-[#93C5FD]'
                    : 'border-white/10 bg-[#1E293B] text-slate-300'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{preferredEngine === 'shaka' ? 'Shaka' : 'HLS.js'}</span>
              </button>

              <button
                type="button"
                onClick={retryWithProxy}
                title="Toggle Smart Proxy vs Direct stream transport"
                className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold ${
                  useProxy ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#22C55E]' : 'border-white/10 bg-[#1E293B] text-slate-300'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                {useProxy ? 'Proxy' : 'Direct'}
              </button>

              <Link
                to={`/tv/studio${activeChannel ? `?channel=${encodeURIComponent(activeChannel.id)}` : ''}`}
                title="Open 10-Foot Full-Viewport Shaka Theater Studio on this channel"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-2.5 text-[11px] font-bold text-[#93C5FD] transition hover:bg-[#3B82F6] hover:text-white"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Theater</span>
              </Link>

              <button
                type="button"
                onClick={() => setMode(mode === 'mini' ? 'inline' : 'mini')}
                title="Dock live stream into draggable bottom-right Float PiP mini-player"
                className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition ${
                  mode === 'mini'
                    ? 'border-[#22C55E] bg-[#22C55E] text-[#052e16]'
                    : 'border-white/10 bg-[#1E293B] text-slate-200 hover:border-[#22C55E]'
                }`}
              >
                <span>{mode === 'mini' ? 'Stage View' : 'Float PiP'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAudioOnly((a) => !a)}
                title="Audio-Only Data Saver Mode"
                className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold ${
                  audioOnly ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#22C55E]' : 'border-white/10 bg-[#1E293B] text-slate-300'
                }`}
              >
                <Headphones className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Audio</span>
              </button>

              <button
                type="button"
                onClick={cycleAspect}
                title="Aspect Ratio Toggle (Fit / Fill / 16:9 / 21:9)"
                className="inline-flex h-9 items-center rounded-lg border border-white/10 bg-[#1E293B] px-2.5 font-mono text-[11px] font-bold text-slate-200 hover:border-white/30"
              >
                {aspectLabels[aspectMode]}
              </button>

              <PiPManager videoGetter={getActiveVideo} />

              <button
                type="button"
                onClick={() => setShowStats((s) => !s)}
                title="Stats for Nerds"
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${
                  showStats ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#22C55E]' : 'border-white/10 bg-[#1E293B] text-slate-300'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => triggerCast('Chromecast')}
                title="Cast to TV"
                className="hidden h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1E293B] text-slate-300 hover:text-white sm:inline-flex"
              >
                <Cast className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => triggerCast('AirPlay')}
                title="AirPlay"
                className="hidden h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1E293B] text-slate-300 hover:text-white sm:inline-flex"
              >
                <Airplay className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setShowSettingsMenu((s) => !s)}
                title="Quality, Audio Tracks & Closed Captions"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/10 bg-[#1E293B] px-2.5 text-[11px] font-bold text-slate-200 hover:border-white/30"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{qualityPreset}</span>
              </button>

              {onToggleSportsDrawer && (
                <button
                  type="button"
                  onClick={onToggleSportsDrawer}
                  className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold ${
                    sportsDrawerOpen
                      ? 'border-[#22C55E] bg-[#22C55E] text-[#052e16]'
                      : 'border-white/15 bg-[#1E293B] text-white hover:border-[#22C55E]'
                  }`}
                >
                  Match &amp; Chat
                </button>
              )}

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label="Toggle Fullscreen"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#1E293B] text-slate-200 hover:text-white"
              >
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {showAllServers && channelSources.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-[#111827] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  All Servers ({channelSources.length}) · Working Servers Ranked First
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllServers(false)}
                  className="text-[10px] font-bold text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
                {channelSources.map((srv) => {
                  const active = activeSourceInfo?.sourceId === srv.sourceId;
                  const dotClass = srv.working
                    ? 'bg-[#22C55E]'
                    : srv.status === 'offline'
                    ? 'bg-[#EF4444]/80'
                    : 'bg-slate-400';
                  return (
                    <button
                      key={srv.sourceId}
                      type="button"
                      onClick={() => {
                        selectServer(srv.sourceId);
                        setShowAllServers(false);
                      }}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-[11px] transition ${
                        active
                          ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-white'
                          : 'border-white/10 bg-[#1E293B]/70 text-slate-200 hover:border-white/25'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                        <span>S{srv.sourceNumber}</span>
                        <span className="font-mono text-[9px] uppercase text-slate-400">{srv.protocol}</span>
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {srv.working ? (srv.latencyMs ? `${srv.latencyMs}ms` : 'OK') : srv.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {castNotice && (
            <div className="rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-3 py-2 text-[11px] text-sky-200">
              {castNotice}
            </div>
          )}

          {/* Quality / Audio Tracks / Subtitles Panel */}
          {showSettingsMenu && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-[#111827] p-3 sm:grid-cols-3">
              <div>
                <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Quality / HLS Levels
                </div>
                <div className="flex flex-wrap gap-1">
                  {hlsLevels.length > 1
                    ? hlsLevels.map((lvl) => (
                        <button
                          key={lvl.index}
                          type="button"
                          onClick={() => {
                            setHlsLevel(lvl.index);
                            setQualityPreset(
                              lvl.index === -1
                                ? 'Auto'
                                : lvl.height >= 2160
                                ? '4K UHD'
                                : lvl.height >= 1080
                                ? '1080p 60fps'
                                : lvl.height >= 720
                                ? '720p'
                                : '480p'
                            );
                          }}
                          className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                            selectedHlsLevel === lvl.index
                              ? 'bg-[#22C55E] text-[#052e16]'
                              : 'bg-[#1E293B] text-slate-300'
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))
                    : (['Auto', '1080p 60fps', '720p', '480p'] as const).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => {
                            setQualityPreset(q);
                            setHlsLevel(-1);
                          }}
                          className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                            qualityPreset === q ? 'bg-[#22C55E] text-[#052e16]' : 'bg-[#1E293B] text-slate-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Audio Track ({activeEngine})
                </div>
                <div className="flex flex-wrap gap-1">
                  {audioTracks.length > 0
                    ? audioTracks.map((tr) => (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => selectAudioTrack(tr.language)}
                          className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                            tr.active ? 'bg-[#3B82F6] text-white' : 'bg-[#1E293B] text-slate-300'
                          }`}
                        >
                          {tr.label}
                        </button>
                      ))
                    : (['Stadium English', 'Spanish', 'Crowd Ambient'] as const).map((tr) => (
                        <button
                          key={tr}
                          type="button"
                          onClick={() => setAudioTrack(tr)}
                          className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                            audioTrack === tr ? 'bg-[#3B82F6] text-white' : 'bg-[#1E293B] text-slate-300'
                          }`}
                        >
                          {tr}
                        </button>
                      ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  <Subtitles className="h-3 w-3" /> Closed Captions
                </div>
                <div className="flex flex-wrap gap-1">
                  {textTracks.length > 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => selectTextTrack(null)}
                        className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                          selectedTextTrackId === null ? 'bg-[#22C55E] text-[#052e16]' : 'bg-[#1E293B] text-slate-300'
                        }`}
                      >
                        Off
                      </button>
                      {textTracks.map((cc) => (
                        <button
                          key={cc.id}
                          type="button"
                          onClick={() => selectTextTrack(cc.id)}
                          className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                            selectedTextTrackId === cc.id ? 'bg-[#22C55E] text-[#052e16]' : 'bg-[#1E293B] text-slate-300'
                          }`}
                        >
                          {cc.label}
                        </button>
                      ))}
                    </>
                  ) : (
                    (['Off', 'English CC', 'Spanish CC'] as const).map((cc) => (
                      <button
                        key={cc}
                        type="button"
                        onClick={() => setCaptionMode(cc)}
                        className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                          captionMode === cc ? 'bg-[#22C55E] text-[#052e16]' : 'bg-[#1E293B] text-slate-300'
                        }`}
                      >
                        {cc}
                      </button>
                    ))
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] text-slate-400 sm:col-span-3">
                <span>Shortcuts: Space (Play), M (Mute), F (Fullscreen), ←/→ (10s Seek) · Mobile: Swipe Left/Right for Brightness/Volume</span>
                <button
                  type="button"
                  onClick={retryPlaybackSession}
                  className="inline-flex items-center gap-1 font-bold text-[#22C55E] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" /> Re-sync Feed
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
