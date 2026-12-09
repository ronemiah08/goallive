import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Flag,
  Grid2x2,
  ListVideo,
  Lock,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Smartphone,
  Square,
  Star,
  Subtitles,
  Sun,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SEED_STREAM_CHANNELS } from '../../data/seedSources';
import { useUniversalPlayer } from '../../hooks/useUniversalPlayer';
import type { MatchKeyEvent, StreamChannel } from '../../types/platform';

type MultiViewLayout = '1x1' | '2x1' | '2x2';

interface UniversalLivePlayerProps {
  initialChannelId?: string;
  channels?: StreamChannel[];
  compact?: boolean;
  onExitTheater?: () => void;
}

function formatBehindLive(sec: number): string {
  if (sec <= 12) return 'LIVE';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `-${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '--:--';
  }
}

const MultiViewTile: React.FC<{
  channel: StreamChannel;
  focused: boolean;
  onFocus: () => void;
  onSwapMain: () => void;
}> = ({ channel, focused, onFocus, onSwapMain }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const engine = useUniversalPlayer({
    videoRef,
    channel,
    isBackgroundTile: !focused,
    autoPlay: true,
  });

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onFocus}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onFocus();
        }
      }}
      className={`group relative h-full w-full overflow-hidden rounded-xl bg-[#0B1220] transition-transform duration-150 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
        focused ? 'ring-2 ring-[#22C55E]' : 'border border-white/10 hover:border-white/25'
      }`}
    >
      <video ref={videoRef} playsInline className="h-full w-full object-cover" />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/40 to-transparent px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <span className="font-mono tabular-nums text-slate-300">CH {channel.number}</span>
          <span className="truncate">{channel.name}</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-300">
          <span>{focused ? engine.stats.resolution : '480p Eco'}</span>
          <span>{focused ? 'Audio ON' : 'Muted'}</span>
        </div>
      </div>
      <div className="absolute bottom-2 right-2 flex items-center gap-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSwapMain();
          }}
          className="min-h-[36px] rounded-lg bg-[#111B2E]/90 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md hover:bg-[#3B82F6] focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
        >
          Swap to Main
        </button>
      </div>
    </div>
  );
};

export const UniversalLivePlayer: React.FC<UniversalLivePlayerProps> = ({
  initialChannelId,
  channels: propChannels,
  compact = false,
  onExitTheater,
}) => {
  const [channels, setChannels] = useState<StreamChannel[]>(
    propChannels && propChannels.length > 0 ? propChannels : SEED_STREAM_CHANNELS
  );
  const [activeChannelId, setActiveChannelId] = useState<string>(
    initialChannelId || (propChannels?.[0]?.id ?? SEED_STREAM_CHANNELS[0].id)
  );
  const [multiView, setMultiView] = useState<MultiViewLayout>('1x1');
  const [focusedTileIdx, setFocusedTileIdx] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isTvMode, setIsTvMode] = useState(false);
  const [orientationLocked, setOrientationLocked] = useState(false);
  const [brightness, setBrightness] = useState(1);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('goallive_universal_favs');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [osdBannerVisible, setOsdBannerVisible] = useState(true);
  const [digitBuffer, setDigitBuffer] = useState('');
  const [seekRipple, setSeekRipple] = useState<{ side: 'left' | 'right'; label: string } | null>(null);
  const [hoverTimeLabel, setHoverTimeLabel] = useState<{ pct: number; label: string } | null>(null);
  const [failoverNotice, setFailoverNotice] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const digitTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number }>({ time: 0, x: 0 });
  const swipeStartRef = useRef<{ x: number; y: number; side: 'left' | 'right' } | null>(null);

  // Sync live channels & zero-downtime failover notifications via API + WebSocket
  useEffect(() => {
    if (propChannels && propChannels.length > 0) {
      setChannels(propChannels);
      return;
    }
    let mounted = true;
    void fetch('/api/platform/streams')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (mounted && Array.isArray(d?.channels) && d.channels.length > 0) {
          setChannels(d.channels);
        }
      })
      .catch(() => {});

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${proto}//${window.location.host}/ws/realtime`);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'streams:snapshot' && Array.isArray(msg.channels) && msg.channels.length > 0) {
            setChannels(msg.channels);
          } else if (msg.type === 'streams:failover' && msg.channel) {
            setChannels((prev) => prev.map((c) => (c.id === msg.channelId ? msg.channel : c)));
            setFailoverNotice(`Auto-switched ${msg.channel.name} to healthy backup CDN in <1s`);
            window.setTimeout(() => setFailoverNotice(null), 4500);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
    return () => {
      mounted = false;
      ws?.close();
    };
  }, [propChannels]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || channels[0] || null,
    [channels, activeChannelId]
  );

  const handleAutoFailover = useCallback((channelId: string) => {
    setChannels((prev) =>
      prev.map((ch) => {
        if (ch.id !== channelId || ch.sources.length < 2) return ch;
        const nextIdx = (ch.activeSourceIndex + 1) % ch.sources.length;
        setFailoverNotice(`Failover active: Switched ${ch.name} to ${ch.sources[nextIdx].label}`);
        window.setTimeout(() => setFailoverNotice(null), 4000);
        return { ...ch, activeSourceIndex: nextIdx };
      })
    );
  }, []);

  const player = useUniversalPlayer({
    videoRef,
    channel: multiView === '1x1' ? activeChannel : null,
    autoPlay: true,
    onAutoFailover: handleAutoFailover,
  });

  // 4-second TV Channel Banner OSD whenever active channel changes
  useEffect(() => {
    setOsdBannerVisible(true);
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => setOsdBannerVisible(false), 4000);
    return () => {
      if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    };
  }, [activeChannel?.id]);

  // 3.0s Desktop HUD auto-hide timer (stays open when paused or drawers open)
  const pokeHud = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    if (player.isPlaying && !drawerOpen && !settingsOpen) {
      hudTimerRef.current = window.setTimeout(() => setHudVisible(false), 3000);
    }
  }, [player.isPlaying, drawerOpen, settingsOpen]);

  useEffect(() => {
    pokeHud();
    return () => {
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [pokeHud]);

  const zapChannel = useCallback(
    (delta: number) => {
      if (channels.length === 0) return;
      const idx = channels.findIndex((c) => c.id === activeChannel?.id);
      const next = channels[(idx + delta + channels.length) % channels.length];
      if (next) setActiveChannelId(next.id);
    },
    [channels, activeChannel?.id]
  );

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      void document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  const togglePiP = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // ignore unsupported PiP state
    }
  }, []);

  const toggleOrientationLock = useCallback(async () => {
    try {
      const orient = screen.orientation as unknown as { lock?: (m: string) => Promise<void>; unlock?: () => void };
      if (!orientationLocked && orient?.lock) {
        await orient.lock('landscape');
        setOrientationLocked(true);
      } else if (orient?.unlock) {
        orient.unlock();
        setOrientationLocked(false);
      } else {
        setOrientationLocked((v) => !v);
      }
    } catch {
      setOrientationLocked((v) => !v);
    }
  }, [orientationLocked]);

  // Desktop Keyboard + 5-Way Smart TV D-Pad Shortcut Engine
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      pokeHud();
      if (/^[0-9]$/.test(e.key)) {
        const nextDigits = (digitBuffer + e.key).slice(-3);
        setDigitBuffer(nextDigits);
        if (digitTimerRef.current) window.clearTimeout(digitTimerRef.current);
        digitTimerRef.current = window.setTimeout(() => {
          const num = Number(nextDigits);
          const match = channels.find((c) => c.number === num);
          if (match) setActiveChannelId(match.id);
          setDigitBuffer('');
        }, 1200);
        return;
      }

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          player.togglePlay();
          break;
        case 'm':
          player.toggleMute();
          break;
        case 'f':
          toggleFullscreen();
          break;
        case 'p':
          void togglePiP();
          break;
        case 'c':
          setDrawerOpen((o) => !o);
          break;
        case 'g':
          setMultiView((m) => (m === '1x1' ? '2x1' : m === '2x1' ? '2x2' : '1x1'));
          break;
        case 's':
          setStatsOpen((o) => !o);
          break;
        case 'arrowup':
          if (!drawerOpen) {
            e.preventDefault();
            zapChannel(-1);
          }
          break;
        case 'arrowdown':
          if (!drawerOpen) {
            e.preventDefault();
            zapChannel(1);
          }
          break;
        case 'arrowleft':
          if (!drawerOpen) {
            e.preventDefault();
            player.seekBy(-10);
          }
          break;
        case 'arrowright':
          if (!drawerOpen) {
            e.preventDefault();
            player.seekBy(10);
          }
          break;
        case 'escape':
          setDrawerOpen(false);
          setSettingsOpen(false);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [player, pokeHud, toggleFullscreen, togglePiP, zapChannel, drawerOpen, digitBuffer, channels]);

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem('goallive_universal_favs', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Mobile Touch Gestures: double-tap ±10s + left/right vertical swipe for brightness/volume
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (touch.clientX - rect.left) / rect.width;
    swipeStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      side: relX < 0.5 ? 'left' : 'right',
    };

    const now = Date.now();
    if (now - lastTapRef.current.time < 280) {
      if (relX < 0.35) {
        player.seekBy(-10);
        setSeekRipple({ side: 'left', label: '-10s' });
        window.setTimeout(() => setSeekRipple(null), 650);
      } else if (relX > 0.65) {
        player.seekBy(10);
        setSeekRipple({ side: 'right', label: '+10s' });
        window.setTimeout(() => setSeekRipple(null), 650);
      }
    }
    lastTapRef.current = { time: now, x: touch.clientX };
    pokeHud();
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dy = swipeStartRef.current.y - touch.clientY;
    if (Math.abs(dy) < 12) return;
    const step = dy / 260;
    if (swipeStartRef.current.side === 'left') {
      setBrightness((b) => Math.max(0.45, Math.min(1.25, Number((b + step).toFixed(2)))));
    } else {
      player.setVolume(player.volume + step);
    }
    swipeStartRef.current.y = touch.clientY;
  };

  const filteredChannels = useMemo(() => {
    return channels.filter((ch) => {
      if (categoryFilter === 'Favorites' && !favorites.includes(ch.id)) return false;
      if (categoryFilter !== 'All' && categoryFilter !== 'Favorites' && ch.category !== categoryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          ch.name.toLowerCase().includes(q) ||
          String(ch.number).includes(q) ||
          ch.epg.some((p) => p.title.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [channels, categoryFilter, favorites, searchQuery]);

  const categories = ['All', 'Live Sports', 'MENA Sports', '4K UHD', 'News', 'Favorites'];
  const dvrSpan = Math.max(60, player.seekableEnd - player.seekableStart);
  const progressPct = Math.max(
    0,
    Math.min(100, ((player.currentTime - player.seekableStart) / dvrSpan) * 100)
  );
  const currentEpg = activeChannel?.epg[0];
  const nextEpg = activeChannel?.epg[1];
  const keyMarkers: MatchKeyEvent[] = activeChannel?.keyMarkers || [];

  const multiViewChannels = useMemo(() => {
    const count = multiView === '2x2' ? 4 : multiView === '2x1' ? 2 : 1;
    const ordered = activeChannel
      ? [activeChannel, ...channels.filter((c) => c.id !== activeChannel.id)]
      : channels;
    return ordered.slice(0, count);
  }, [multiView, activeChannel, channels]);

  return (
    <div
      ref={containerRef}
      onMouseMove={pokeHud}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      className={`relative w-full overflow-hidden bg-[#0B1220] text-slate-100 select-none ${
        compact ? 'aspect-video rounded-2xl border border-white/10' : 'h-[82vh] min-h-[520px] rounded-2xl border border-white/10'
      }`}
    >
      {/* Main 1x1 Video Stage OR Multi-View 2x1 / 2x2 Grid */}
      {multiView === '1x1' ? (
        <video
          ref={videoRef}
          playsInline
          onClick={player.togglePlay}
          style={{ filter: `brightness(${brightness})` }}
          className="h-full w-full cursor-pointer bg-black object-contain"
        />
      ) : (
        <div
          className={`grid h-full w-full gap-2 bg-[#0B1220] p-2 ${
            multiView === '2x2' ? 'grid-cols-1 sm:grid-cols-2 grid-rows-2' : 'grid-cols-1 md:grid-cols-2'
          }`}
        >
          {multiViewChannels.map((ch, idx) => (
            <MultiViewTile
              key={ch.id}
              channel={ch}
              focused={focusedTileIdx === idx}
              onFocus={() => setFocusedTileIdx(idx)}
              onSwapMain={() => {
                setActiveChannelId(ch.id);
                setMultiView('1x1');
              }}
            />
          ))}
        </div>
      )}

      {/* Double-Tap Seek Ripple Feedback */}
      {seekRipple && (
        <div
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-2xl bg-[#111B2E]/90 px-5 py-3 font-mono text-lg font-bold text-white shadow-xl backdrop-blur-xl ${
            seekRipple.side === 'left' ? 'left-8' : 'right-8'
          }`}
        >
          {seekRipple.label}
        </div>
      )}

      {/* Direct Channel Number Entry OSD (0-9 Keys) */}
      {digitBuffer && (
        <div className="pointer-events-none absolute right-6 top-6 z-40 rounded-xl border border-[#3B82F6]/60 bg-[#111B2E]/90 px-4 py-2 font-mono text-2xl font-bold tabular-nums text-white backdrop-blur-xl">
          CH {digitBuffer}
        </div>
      )}

      {/* Auto-Failover Banner */}
      {failoverNotice && (
        <div className="absolute left-1/2 top-4 z-40 -translate-x-1/2 rounded-xl border border-[#22C55E]/40 bg-[#111B2E]/95 px-4 py-2 text-xs font-medium text-[#22C55E] shadow-xl backdrop-blur-xl">
          {failoverNotice}
        </div>
      )}

      {/* Classic 4-Second Smart TV Channel Banner OSD */}
      {osdBannerVisible && activeChannel && multiView === '1x1' && (
        <div className="pointer-events-none absolute left-4 right-4 top-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#111B2E]/85 px-4 py-3 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-14 place-items-center rounded-lg bg-[#172338] font-mono text-lg font-bold tabular-nums text-[#3B82F6]">
              {activeChannel.number}
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <span>{activeChannel.name}</span>
                <span className="text-xs font-normal text-slate-400">
                  {activeChannel.badges.join(' · ')}
                </span>
              </div>
              <div className="text-xs text-slate-300">
                Now: <span className="font-medium text-white">{currentEpg?.title || 'Live Broadcast'}</span>
                {nextEpg && (
                  <span className="ml-2 text-slate-400">
                    · Next ({formatClock(nextEpg.startTimeIso)}): {nextEpg.title}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="text-right text-xs font-mono tabular-nums text-slate-300">
            <div>{player.activeSource?.cdnName || 'Verified CDN'}</div>
            <div className="text-[#22C55E]">{player.activeSource?.health.ttfbMs || 95}ms TTFB</div>
          </div>
        </div>
      )}

      {/* Stats for Nerds Telemetry Overlay */}
      {statsOpen && multiView === '1x1' && (
        <div className="absolute right-4 top-20 z-30 w-80 rounded-xl border border-white/10 bg-[#111B2E]/92 p-4 font-mono text-xs tabular-nums text-slate-200 shadow-2xl backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-sans text-xs font-semibold text-white">Stats for Nerds</span>
            <button
              type="button"
              onClick={() => setStatsOpen(false)}
              className="rounded p-1 text-slate-400 hover:text-white"
              aria-label="Close stats"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <dl className="space-y-1.5">
            <div className="flex justify-between"><dt className="text-slate-400">Engine</dt><dd>{player.stats.engine}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Protocol</dt><dd>{player.stats.protocol}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Resolution</dt><dd>{player.stats.resolution} @ {player.stats.framerate}fps</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Bitrate</dt><dd>{player.stats.bitrateKbps} kbps</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Est. Bandwidth</dt><dd>{player.stats.estimatedBandwidthKbps} kbps</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Buffer Ahead</dt><dd>{player.stats.bufferAheadSec}s</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Live Latency</dt><dd>{player.stats.liveLatencySec}s</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Frames</dt><dd>{player.stats.droppedFrames} dropped / {player.stats.decodedFrames}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Active CDN</dt><dd className="truncate pl-2">{player.stats.activeCdn}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">DRM / Token</dt><dd className="text-[#22C55E]">{player.stats.drmSystem}</dd></div>
          </dl>
        </div>
      )}

      {/* Buffering / Error State */}
      {multiView === '1x1' && (player.isBuffering || player.errorMessage) && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/45">
          {player.errorMessage ? (
            <div className="pointer-events-auto max-w-sm rounded-xl border border-[#EF4444]/40 bg-[#111B2E]/95 p-4 text-center backdrop-blur-xl">
              <ShieldAlert className="mx-auto mb-2 h-6 w-6 text-[#EF4444]" />
              <p className="text-sm font-medium text-white">{player.errorMessage}</p>
              <button
                type="button"
                onClick={player.reloadStream}
                className="mt-3 min-h-[44px] rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
              >
                Retry Stream
              </button>
            </div>
          ) : (
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/20 border-t-[#22C55E]" />
          )}
        </div>
      )}

      {/* Glassmorphic Bottom Controls HUD */}
      <div
        className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#0B1220] via-[#0B1220]/85 to-transparent px-4 pb-4 pt-12 transition-opacity duration-200 ${
          hudVisible || !player.isPlaying || multiView !== '1x1' ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {/* Interactive DVR Timeline with Key-Moment Goal / Red Card / VAR Replay Pins */}
        {multiView === '1x1' && (
          <div className="relative mb-3">
            {hoverTimeLabel && (
              <div
                style={{ left: `${hoverTimeLabel.pct}%` }}
                className="pointer-events-none absolute -top-9 -translate-x-1/2 rounded-md bg-[#111B2E] px-2.5 py-1 font-mono text-[11px] tabular-nums text-white shadow-lg border border-white/10"
              >
                {hoverTimeLabel.label}
              </div>
            )}

            <div
              role="slider"
              tabIndex={0}
              aria-label="Live DVR timeline"
              aria-valuenow={Math.round(progressPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                const behind = Math.round(((100 - pct) / 100) * dvrSpan);
                setHoverTimeLabel({ pct, label: formatBehindLive(behind) });
              }}
              onMouseLeave={() => setHoverTimeLabel(null)}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                player.seekTo(player.seekableStart + pct * dvrSpan);
              }}
              className="relative flex h-6 cursor-pointer items-center"
            >
              <div className="relative h-1.5 w-full rounded-full bg-white/20">
                <div
                  style={{ width: `${progressPct}%` }}
                  className="h-full rounded-full bg-[#22C55E]"
                />
                {/* Clickable Key-Moment Replay Markers */}
                {keyMarkers.map((mk) => {
                  const offset = mk.dvrOffsetSec ?? -600;
                  const pct = Math.max(8, Math.min(92, 100 + (offset / Math.max(3600, activeChannel?.dvrWindowSec || 7200)) * 100));
                  const color =
                    mk.type === 'GOAL'
                      ? 'bg-[#22C55E] text-[#0B1220]'
                      : mk.type === 'RED_CARD'
                      ? 'bg-[#EF4444] text-white'
                      : 'bg-[#3B82F6] text-white';
                  return (
                    <button
                      key={mk.id}
                      type="button"
                      title={`${mk.minute}' ${mk.type}: ${mk.player} — Click for Instant Replay`}
                      onClick={(e) => {
                        e.stopPropagation();
                        player.jumpToDvrOffset(Math.max(-dvrSpan + 5, offset));
                      }}
                      style={{ left: `${pct}%` }}
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 grid h-5 w-5 place-items-center rounded-full text-[9px] font-bold shadow-md ring-2 ring-[#0B1220] transition-transform hover:scale-125 focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${color}`}
                    >
                      {mk.type === 'GOAL' ? 'G' : mk.type === 'RED_CARD' ? 'R' : mk.type === 'PENALTY' ? 'P' : 'V'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {onExitTheater && (
              <button
                type="button"
                onClick={onExitTheater}
                className="min-h-[44px] min-w-[44px] grid place-items-center rounded-xl bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338] focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
                aria-label="Back"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {multiView === '1x1' && (
              <>
                <button
                  type="button"
                  onClick={player.togglePlay}
                  className={`min-h-[44px] min-w-[44px] grid place-items-center rounded-xl bg-[#3B82F6] text-white transition-transform hover:bg-blue-500 focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                    isTvMode ? 'scale-105' : ''
                  }`}
                  aria-label={player.isPlaying ? 'Pause' : 'Play'}
                >
                  {player.isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                </button>

                <button
                  type="button"
                  onClick={() => player.seekBy(-15)}
                  title="Instant Replay (-15s)"
                  className="min-h-[44px] flex items-center gap-1.5 rounded-xl bg-[#111B2E]/85 px-3 text-xs font-medium text-slate-200 hover:bg-[#172338] focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span className="hidden sm:inline">-15s</span>
                </button>

                <button
                  type="button"
                  onClick={player.jumpToLiveEdge}
                  className={`min-h-[44px] flex items-center gap-2 rounded-xl px-3 font-mono text-xs font-semibold tabular-nums transition-colors focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                    player.isLiveEdge
                      ? 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40'
                      : 'bg-[#172338] text-slate-300 hover:text-white'
                  }`}
                >
                  <Radio className={`h-3.5 w-3.5 ${player.isLiveEdge ? 'animate-pulse text-[#22C55E]' : 'text-slate-400'}`} />
                  <span>{formatBehindLive(player.behindLiveSec)}</span>
                </button>

                <div className="hidden md:flex items-center gap-1.5 rounded-xl bg-[#111B2E]/85 px-2.5">
                  <button
                    type="button"
                    onClick={player.toggleMute}
                    className="min-h-[44px] min-w-[36px] grid place-items-center text-slate-200 hover:text-white"
                    aria-label={player.isMuted ? 'Unmute' : 'Mute'}
                  >
                    {player.isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={player.isMuted ? 0 : player.volume}
                    onChange={(e) => player.setVolume(Number(e.target.value))}
                    aria-label="Volume"
                    className="w-20 accent-[#3B82F6]"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {/* Multi-View Switcher (1x1 / 2x1 / 2x2) */}
            <button
              type="button"
              onClick={() => setMultiView((m) => (m === '1x1' ? '2x1' : m === '2x1' ? '2x2' : '1x1'))}
              className={`min-h-[44px] flex items-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                multiView !== '1x1' ? 'bg-[#22C55E] text-[#0B1220] font-semibold' : 'bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338]'
              }`}
              title="Toggle Multi-View Grid (G)"
            >
              {multiView === '1x1' ? <Square className="h-4 w-4" /> : <Grid2x2 className="h-4 w-4" />}
              <span>{multiView}</span>
            </button>

            {/* EPG & Channel Guide Drawer */}
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              className={`min-h-[44px] flex items-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                drawerOpen ? 'bg-[#3B82F6] text-white' : 'bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338]'
              }`}
              title="Channel Guide & EPG (C)"
            >
              <ListVideo className="h-4 w-4" />
              <span className="hidden sm:inline">Guide</span>
            </button>

            {/* 10-Foot Smart TV Focus Mode */}
            <button
              type="button"
              onClick={() => setIsTvMode((v) => !v)}
              className={`min-h-[44px] flex items-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                isTvMode ? 'bg-[#3B82F6] text-white' : 'bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338]'
              }`}
              title="Toggle 10-Foot TV D-Pad Mode"
            >
              <Tv className="h-4 w-4" />
              <span className="hidden lg:inline">TV Mode</span>
            </button>

            {/* Mobile Orientation Lock */}
            <button
              type="button"
              onClick={() => void toggleOrientationLock()}
              className={`min-h-[44px] min-w-[44px] grid place-items-center rounded-xl sm:hidden focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                orientationLocked ? 'bg-[#3B82F6] text-white' : 'bg-[#111B2E]/85 text-slate-200'
              }`}
              aria-label="Lock landscape orientation"
            >
              <Smartphone className="h-4 w-4" />
            </button>

            {/* Picture-in-Picture */}
            {multiView === '1x1' && (
              <button
                type="button"
                onClick={() => void togglePiP()}
                className="min-h-[44px] min-w-[44px] grid place-items-center rounded-xl bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338] focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
                title="Picture-in-Picture (P)"
                aria-label="Picture-in-Picture"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}

            {/* Stats for Nerds */}
            <button
              type="button"
              onClick={() => setStatsOpen((o) => !o)}
              className={`min-h-[44px] min-w-[44px] grid place-items-center rounded-xl focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                statsOpen ? 'bg-[#3B82F6] text-white' : 'bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338]'
              }`}
              title="Stats for Nerds (S)"
              aria-label="Stats for Nerds"
            >
              <Activity className="h-4 w-4" />
            </button>

            {/* Quality / Audio / Subtitle Settings */}
            {multiView === '1x1' && (
              <button
                type="button"
                onClick={() => setSettingsOpen((o) => !o)}
                className={`min-h-[44px] min-w-[44px] grid place-items-center rounded-xl focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                  settingsOpen ? 'bg-[#3B82F6] text-white' : 'bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338]'
                }`}
                title="Quality, Audio & Subtitles"
                aria-label="Stream Settings"
              >
                <Settings className="h-4 w-4" />
              </button>
            )}

            {/* Fullscreen */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="min-h-[44px] min-w-[44px] grid place-items-center rounded-xl bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338] focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
              title="Fullscreen (F)"
              aria-label="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Quality / Audio / Subtitles / Brightness Popover */}
      {settingsOpen && multiView === '1x1' && (
        <div className="absolute bottom-24 right-4 z-40 w-72 rounded-xl border border-white/10 bg-[#111B2E]/95 p-4 text-xs shadow-2xl backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-semibold text-white">Playback Settings</span>
            <button type="button" onClick={() => setSettingsOpen(false)} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-3">
            <div className="mb-1.5 text-[11px] font-medium text-slate-400">Video Quality (ABR)</div>
            <div className="grid grid-cols-2 gap-1.5">
              {player.qualities.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => player.selectQuality(q.id)}
                  className={`min-h-[36px] rounded-lg px-2.5 text-left font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    player.selectedQualityId === q.id
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-[#172338] text-slate-300 hover:text-white'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {player.audioTracks.length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 text-[11px] font-medium text-slate-400">Audio Language</div>
              <div className="flex flex-wrap gap-1.5">
                {player.audioTracks.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => player.selectAudioLanguage(a.language)}
                    className={`min-h-[34px] rounded-lg px-2.5 font-medium ${
                      a.active ? 'bg-[#22C55E] text-[#0B1220]' : 'bg-[#172338] text-slate-300'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {player.subtitles.length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <Subtitles className="h-3.5 w-3.5" />
                <span>Subtitles (WebVTT / TTML)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => player.selectSubtitle(null)}
                  className={`min-h-[34px] rounded-lg px-2.5 ${
                    !player.subtitlesVisible ? 'bg-[#3B82F6] text-white' : 'bg-[#172338] text-slate-300'
                  }`}
                >
                  Off
                </button>
                {player.subtitles.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => player.selectSubtitle(s.id)}
                    className={`min-h-[34px] rounded-lg px-2.5 ${
                      s.active && player.subtitlesVisible ? 'bg-[#3B82F6] text-white' : 'bg-[#172338] text-slate-300'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
              <span className="flex items-center gap-1"><Sun className="h-3.5 w-3.5" /> Screen Brightness</span>
              <span className="font-mono tabular-nums">{Math.round(brightness * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.25}
              step={0.05}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              className="w-full accent-[#3B82F6]"
            />
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-[11px] text-slate-400">
            <span className="flex items-center gap-1"><Lock className="h-3.5 w-3.5 text-[#22C55E]" /> Signed Stream</span>
            <span>{player.stats.drmSystem}</span>
          </div>
        </div>
      )}

      {/* Slide-Over Channel Guide & EPG Drawer (Video Continues Playing Behind) */}
      {drawerOpen && (
        <aside className="absolute inset-y-0 left-0 z-40 flex w-full max-w-sm flex-col border-r border-white/10 bg-[#111B2E]/95 backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-white">Live Channel Guide & EPG</h3>
              <p className="text-xs text-slate-400">{channels.length} verified streams online</p>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="min-h-[44px] min-w-[44px] grid place-items-center rounded-xl text-slate-300 hover:bg-[#172338] focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
              aria-label="Close guide"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="space-y-2.5 border-b border-white/10 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search channel, number, or match..."
                className="w-full rounded-xl border border-white/10 bg-[#0B1220] py-2.5 pl-9 pr-3 text-xs text-white placeholder-slate-400 focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-[#172338] text-slate-300 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
            {filteredChannels.map((ch) => {
              const isSelected = ch.id === activeChannel?.id;
              const nowShow = ch.epg[0];
              const activeSrc = ch.sources[ch.activeSourceIndex] || ch.sources[0];
              return (
                <div
                  key={ch.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setActiveChannelId(ch.id);
                    setMultiView('1x1');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveChannelId(ch.id);
                      setMultiView('1x1');
                    }
                  }}
                  className={`flex items-start justify-between gap-2 rounded-xl p-3 transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                    isSelected
                      ? 'bg-[#172338] ring-1 ring-[#22C55E]'
                      : 'bg-[#0B1220]/70 hover:bg-[#172338]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold tabular-nums text-[#3B82F6]">
                        {ch.number}
                      </span>
                      <span className="truncate text-sm font-semibold text-white">{ch.name}</span>
                      <span className="text-[11px] font-mono text-[#22C55E]">
                        {activeSrc?.health.detectedResolution || 'HD'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-300">
                      {nowShow?.title || 'Live Sports Feed'}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
                      <span>{ch.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{activeSrc?.health.ttfbMs || 110}ms</span>
                      {ch.keyMarkers.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-[#22C55E]">
                            <Flag className="h-3 w-3" /> {ch.keyMarkers.length} key moments
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(ch.id);
                      }}
                      className="min-h-[36px] min-w-[36px] grid place-items-center rounded-lg text-slate-400 hover:text-amber-400"
                      aria-label="Toggle favorite"
                    >
                      <Star
                        className={`h-4 w-4 ${favorites.includes(ch.id) ? 'fill-amber-400 text-amber-400' : ''}`}
                      />
                    </button>
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
};
