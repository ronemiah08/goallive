import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { GripHorizontal, Maximize2, X } from 'lucide-react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import type { ActiveStreamSourceInfo, ConnectionQualityLabel, TvChannel } from '../types';

export type PlayerMode = 'inline' | 'mini';

interface TvPlayerContextValue {
  activeChannel: TvChannel | null;
  activeSourceInfo: ActiveStreamSourceInfo | null;
  connectionStatus: ConnectionQualityLabel;
  mode: PlayerMode;
  setMode: (mode: PlayerMode) => void;
  isPlaying: boolean;
  isMuted: boolean;
  useProxy: boolean;
  errorMsg: string | null;
  playChannel: (channel: TvChannel, forceProxy?: boolean) => void;
  stopChannel: () => void;
  toggleMute: () => void;
  retryWithProxy: () => void;
  retryPlaybackSession: () => void;
  switchToNextSource: () => void;
  attachInlineContainer: (el: HTMLDivElement | null) => void;
}

const TvPlayerContext = createContext<TvPlayerContextValue | null>(null);

function extractYouTubeEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    if (!u.hostname.includes('youtube.com') && !u.hostname.includes('youtu.be')) return null;
    if (u.pathname.includes('/embed/')) return url;
    const v = u.searchParams.get('v');
    if (v) return `https://www.youtube.com/embed/${v}?autoplay=1`;
    return null;
  } catch {
    return null;
  }
}

function extractTwitchEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    if (!u.hostname.includes('twitch.tv')) return null;
    const channel = u.pathname.replace(/\//g, '').trim();
    if (!channel) return null;
    return `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(window.location.hostname)}&autoplay=true`;
  } catch {
    return null;
  }
}

export const TvPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeChannel, setActiveChannel] = useState<TvChannel | null>(null);
  const [activeSourceInfo, setActiveSourceInfo] = useState<ActiveStreamSourceInfo | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionQualityLabel>('Good Connection');
  const [mode, setMode] = useState<PlayerMode>('inline');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [useProxy, setUseProxy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inlineTarget, setInlineTarget] = useState<HTMLDivElement | null>(null);
  const [sessionNonce, setSessionNonce] = useState(0);

  const navigate = useNavigate();
  const location = useLocation();
  const [miniPosition, setMiniPosition] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingMini, setIsDraggingMini] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const miniCardRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const playbackRequestIdRef = useRef(0);
  const hlsRef = useRef<Hls | null>(null);
  const mpegtsRef = useRef<mpegts.Player | null>(null);
  const triedSourceIdsRef = useRef<Set<string>>(new Set());
  const failoverInProgressRef = useRef(false);
  const stallTimerRef = useRef<number | null>(null);
  const segmentErrorsRef = useRef(0);
  const playbackStartMsRef = useRef<number>(0);
  const resumePositionRef = useRef<number | null>(null);
  const isLiveStreamRef = useRef<boolean>(true);

  const clearTimers = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  const destroyPlayer = useCallback(() => {
    clearTimers();
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.pause();
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
      } catch {
        // ignore mpegts teardown errors
      }
      mpegtsRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
  }, [clearTimers]);

  const attachInlineContainer = useCallback((el: HTMLDivElement | null) => {
    setInlineTarget(el);
  }, []);

  const loadSessionForChannel = useCallback(async (channel: TvChannel, forceProxy?: boolean) => {
    const reqId = ++playbackRequestIdRef.current;
    triedSourceIdsRef.current = new Set();
    failoverInProgressRef.current = false;
    segmentErrorsRef.current = 0;
    resumePositionRef.current = null;
    setErrorMsg(null);
    setConnectionStatus('Reconnecting');

    try {
      const res = await fetch(`/api/tv/channels/${encodeURIComponent(channel.id)}/session`, {
        method: 'POST',
      });
      if (playbackRequestIdRef.current !== reqId) return;
      if (res.ok) {
        const data = await res.json();
        if (playbackRequestIdRef.current !== reqId) return;
        if (data.allUnavailable || !data.source) {
          setActiveSourceInfo(null);
          setConnectionStatus('All Sources Unavailable');
          setErrorMsg('All stream sources for this channel are currently unavailable. Tap Retry to re-check.');
          return;
        }
        const src: ActiveStreamSourceInfo = {
          ...data.source,
          sourceNumber: data.sourceNumber || 1,
          totalSources: data.totalSources || 1,
        };
        triedSourceIdsRef.current.add(src.sourceId);
        const shouldProxy =
          forceProxy !== undefined
            ? forceProxy
            : src.streamUrl.startsWith('http://') || src.streamType === 'direct';
        setActiveSourceInfo(src);
        setUseProxy(shouldProxy);
        setConnectionStatus(data.connectionQuality || 'Good Connection');
        setSessionNonce((n) => n + 1);
        return;
      }
    } catch {
      if (playbackRequestIdRef.current !== reqId) return;
      // Fallback to direct channel payload if session endpoint unavailable
    }

    if (playbackRequestIdRef.current !== reqId) return;
    const fallbackSrc: ActiveStreamSourceInfo = {
      sourceId: channel.id,
      streamUrl: channel.stream_url,
      proxyUrl: channel.proxy_url,
      streamType: channel.stream_type,
      protocol: channel.stream_type,
      status: 'unchecked',
      quality: channel.active_quality || null,
      bandwidthBps: null,
      latencyMs: channel.active_latency_ms ?? null,
      lastCheckedAt: channel.last_checked_at ?? null,
      healthScore: 50,
      sourceNumber: channel.active_source_number || 1,
      totalSources: channel.source_count || 1,
    };
    const needsProxy =
      forceProxy !== undefined
        ? forceProxy
        : channel.stream_url.startsWith('http://') || channel.stream_type === 'direct';
    setActiveSourceInfo(fallbackSrc);
    setUseProxy(needsProxy);
    setConnectionStatus('Good Connection');
    setSessionNonce((n) => n + 1);
  }, []);

  const triggerFailover = useCallback(
    async (
      channel: TvChannel,
      failedSource: ActiveStreamSourceInfo | null,
      reason: 'fatal_error' | 'segment_error' | 'timeout' | 'buffering' | 'manual_next'
    ) => {
      if (failoverInProgressRef.current) return;
      failoverInProgressRef.current = true;

      // Capture VOD playback position if stream is not live (e.g. finite duration)
      const video = videoRef.current;
      if (video && !isLiveStreamRef.current && Number.isFinite(video.duration) && video.duration > 0) {
        resumePositionRef.current = video.currentTime;
      } else {
        resumePositionRef.current = null;
      }

      if (failedSource?.sourceId) {
        triedSourceIdsRef.current.add(failedSource.sourceId);
      }

      setConnectionStatus('Switching Stream');
      try {
        const res = await fetch(`/api/tv/channels/${encodeURIComponent(channel.id)}/failover`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            failedSourceId: failedSource?.sourceId,
            reason,
            excludeSourceIds: Array.from(triedSourceIdsRef.current),
          }),
        });
        if (!res.ok) {
          setConnectionStatus('All Sources Unavailable');
          setErrorMsg('Unable to switch stream source right now. Tap Retry to try again.');
          setIsPlaying(false);
          return;
        }
        const data = await res.json();
        if (data.allUnavailable || !data.source) {
          setConnectionStatus('All Sources Unavailable');
          setErrorMsg('All available stream sources failed or timed out. Tap Retry to test sources again.');
          setIsPlaying(false);
          return;
        }
        const nextSrc: ActiveStreamSourceInfo = {
          ...data.source,
          sourceNumber: data.sourceNumber || 1,
          totalSources: data.totalSources || 1,
        };
        triedSourceIdsRef.current.add(nextSrc.sourceId);
        segmentErrorsRef.current = 0;
        const needsProxy = nextSrc.streamUrl.startsWith('http://') || nextSrc.streamType === 'direct';
        setActiveSourceInfo(nextSrc);
        setUseProxy(needsProxy);
        setErrorMsg(null);
        setConnectionStatus(data.connectionQuality || 'Backup Source Active');
        setSessionNonce((n) => n + 1);
      } finally {
        failoverInProgressRef.current = false;
      }
    },
    []
  );

  const playChannel = useCallback(
    (channel: TvChannel, forceProxy?: boolean) => {
      setActiveChannel(channel);
      setMode('inline');
      void loadSessionForChannel(channel, forceProxy);
    },
    [loadSessionForChannel]
  );

  const retryPlaybackSession = useCallback(() => {
    if (!activeChannel) return;
    void loadSessionForChannel(activeChannel);
  }, [activeChannel, loadSessionForChannel]);

  const switchToNextSource = useCallback(() => {
    if (!activeChannel) return;
    void triggerFailover(activeChannel, activeSourceInfo, 'manual_next');
  }, [activeChannel, activeSourceInfo, triggerFailover]);

  const stopChannel = useCallback(() => {
    playbackRequestIdRef.current += 1;
    failoverInProgressRef.current = false;
    destroyPlayer();
    setActiveChannel(null);
    setActiveSourceInfo(null);
    setIsPlaying(false);
    setErrorMsg(null);
    setMode('inline');
    if (location.pathname.startsWith('/tv/channel/')) {
      navigate('/tv', { replace: true });
    }
  }, [destroyPlayer, location.pathname, navigate]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  }, []);

  const retryWithProxy = useCallback(() => {
    if (!activeChannel) return;
    setUseProxy((prev) => !prev);
    setErrorMsg(null);
  }, [activeChannel]);

  useEffect(() => {
    const channel = activeChannel;
    const srcInfo = activeSourceInfo;
    const video = videoRef.current;
    if (!channel || !srcInfo || !video) return;

    destroyPlayer();
    if (srcInfo.streamType === 'youtube' || srcInfo.streamType === 'twitch') {
      setIsPlaying(true);
      setConnectionStatus('Good Connection');
      return;
    }

    const src = useProxy ? srcInfo.proxyUrl : srcInfo.streamUrl;
    video.muted = isMuted;
    playbackStartMsRef.current = Date.now();
    segmentErrorsRef.current = 0;
    let hasStarted = false;

    // Timeout safeguard if playback fails to load within 14s
    const loadTimeout = window.setTimeout(() => {
      if (!hasStarted && activeChannel?.id === channel.id) {
        void triggerFailover(channel, srcInfo, 'timeout');
      }
    }, 14_000);

    const reportSuccessTelemetry = (startupMs: number, resolution?: string, bandwidthBps?: number) => {
      void fetch(`/api/tv/channels/${encodeURIComponent(channel.id)}/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceId: srcInfo.sourceId,
          event: 'playback_started',
          startupMs,
          resolution,
          bandwidthBps,
        }),
      }).catch(() => {});
    };

    const onWaiting = () => {
      if (stallTimerRef.current !== null) return;
      setConnectionStatus('Reconnecting');
      stallTimerRef.current = window.setTimeout(() => {
        stallTimerRef.current = null;
        void triggerFailover(channel, srcInfo, 'buffering');
      }, 12_000);
    };

    const onPlaying = () => {
      hasStarted = true;
      window.clearTimeout(loadTimeout);
      clearTimers();
      setIsPlaying(true);
      setErrorMsg(null);
      setConnectionStatus((prev) =>
        prev === 'Backup Source Active' || srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection'
      );
    };

    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);

    if (srcInfo.streamType === 'direct' && mpegts.getFeatureList().mseLivePlayback) {
      const tsUrl = src.startsWith('/') ? `${window.location.origin}${src}` : src;
      const player = mpegts.createPlayer(
        {
          type: 'mpegts',
          isLive: true,
          url: tsUrl,
        },
        {
          enableWorker: true,
          stashInitialSize: 384,
          liveBufferLatencyChasing: true,
          liveBufferLatencyMaxLatency: 5.0,
          liveBufferLatencyMinRemain: 1.2,
        }
      );
      mpegtsRef.current = player;
      player.attachMediaElement(video);
      player.load();

      player.on(mpegts.Events.MEDIA_INFO, (info: { width?: number; height?: number }) => {
        const resLabel = info?.height ? (info.height >= 2160 ? '2160p' : `${info.height}p`) : srcInfo.quality || undefined;
        if (resLabel) {
          setActiveSourceInfo((prev) =>
            prev && prev.sourceId === srcInfo.sourceId ? { ...prev, quality: resLabel } : prev
          );
        }
      });

      player.on(mpegts.Events.ERROR, () => {
        window.clearTimeout(loadTimeout);
        if (!useProxy) {
          setUseProxy(true);
          return;
        }
        void triggerFailover(channel, srcInfo, 'fatal_error');
      });

      void Promise.resolve(player.play())
        .then(() => {
          hasStarted = true;
          window.clearTimeout(loadTimeout);
          setIsPlaying(true);
          reportSuccessTelemetry(Date.now() - playbackStartMsRef.current);
          setConnectionStatus(srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection');
        })
        .catch(() => {
          setIsPlaying(false);
        });
    } else if (srcInfo.streamType !== 'direct' && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 10,
        backBufferLength: 30,
        manifestLoadingTimeOut: 12_000,
        manifestLoadingMaxRetry: 3,
        levelLoadingTimeOut: 12_000,
        levelLoadingMaxRetry: 3,
        fragLoadingTimeOut: 14_000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 800,
      });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        window.clearTimeout(loadTimeout);
        setErrorMsg(null);
        const level = data.levels?.[0];
        const resLabel = level?.height ? `${level.height}p` : srcInfo.quality || undefined;
        const bw = level?.bitrate || undefined;
        if (resLabel || bw) {
          setActiveSourceInfo((prev) =>
            prev && prev.sourceId === srcInfo.sourceId
              ? { ...prev, quality: resLabel || prev.quality, bandwidthBps: bw || prev.bandwidthBps }
              : prev
          );
        }

        if (resumePositionRef.current !== null && !isLiveStreamRef.current) {
          video.currentTime = resumePositionRef.current;
        }
        void video
          .play()
          .then(() => {
            hasStarted = true;
            setIsPlaying(true);
            const startupMs = Date.now() - playbackStartMsRef.current;
            reportSuccessTelemetry(startupMs, resLabel, bw);
            setConnectionStatus(srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection');
          })
          .catch(() => setIsPlaying(false));
      });

      hls.on(Hls.Events.LEVEL_LOADED, (_evt, data) => {
        isLiveStreamRef.current = Boolean(data.details?.live);
      });

      hls.on(Hls.Events.FRAG_LOADED, (_evt, data) => {
        clearTimers();
        segmentErrorsRef.current = 0;
        const level = hls.levels?.[data.frag.level];
        if (level?.height) {
          const q = level.height >= 2160 ? '2160p' : `${level.height}p`;
          setActiveSourceInfo((prev) =>
            prev && prev.sourceId === srcInfo.sourceId
              ? { ...prev, quality: q, bandwidthBps: level.bitrate || prev.bandwidthBps }
              : prev
          );
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) {
          if (
            data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT
          ) {
            segmentErrorsRef.current += 1;
            if (segmentErrorsRef.current >= 3) {
              window.clearTimeout(loadTimeout);
              void triggerFailover(channel, srcInfo, 'segment_error');
            }
          }
          return;
        }

        window.clearTimeout(loadTimeout);
        if (!useProxy) {
          setUseProxy(true);
          return;
        }
        void triggerFailover(channel, srcInfo, 'fatal_error');
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      void video
        .play()
        .then(() => {
          hasStarted = true;
          window.clearTimeout(loadTimeout);
          setIsPlaying(true);
          reportSuccessTelemetry(Date.now() - playbackStartMsRef.current);
        })
        .catch(() => {
          window.clearTimeout(loadTimeout);
          setErrorMsg('Tap play on the player to begin streaming.');
        });
    } else {
      video.src = src;
      void video
        .play()
        .then(() => {
          hasStarted = true;
          window.clearTimeout(loadTimeout);
          setIsPlaying(true);
          reportSuccessTelemetry(Date.now() - playbackStartMsRef.current);
        })
        .catch(() => {
          window.clearTimeout(loadTimeout);
          void triggerFailover(channel, srcInfo, 'fatal_error');
        });
    }

    return () => {
      window.clearTimeout(loadTimeout);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      destroyPlayer();
    };
  }, [activeChannel, activeSourceInfo?.sourceId, useProxy, sessionNonce, destroyPlayer, clearTimers, triggerFailover]);

  const activeStreamUrl = activeSourceInfo?.streamUrl || activeChannel?.stream_url || '';
  const activeStreamType = activeSourceInfo?.streamType || activeChannel?.stream_type || 'hls';
  const ytUrl = activeStreamType === 'youtube' ? extractYouTubeEmbed(activeStreamUrl) : null;
  const twitchUrl = activeStreamType === 'twitch' ? extractTwitchEmbed(activeStreamUrl) : null;

  const mediaElement = activeChannel ? (
    <div className="relative h-full w-full bg-black">
      {ytUrl ? (
        <iframe src={ytUrl} title={activeChannel.name} className="h-full w-full border-0" allow="autoplay; fullscreen" />
      ) : twitchUrl ? (
        <iframe src={twitchUrl} title={activeChannel.name} className="h-full w-full border-0" allowFullScreen />
      ) : activeStreamType === 'youtube' ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="font-heading text-base font-bold text-white">{activeChannel.name}</p>
          <p className="max-w-sm text-xs text-white/70">
            This public broadcaster hosts its live feed on YouTube Live.
          </p>
          <a
            href={activeStreamUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
          >
            Open Live Broadcast
          </a>
        </div>
      ) : (
        <video
          ref={videoRef}
          controls
          playsInline
          x-webkit-airplay="allow"
          className="h-full w-full object-contain"
        />
      )}
    </div>
  ) : null;

  const clampMiniCoords = useCallback((x: number, y: number) => {
    const el = miniCardRef.current;
    const width = el?.offsetWidth || 320;
    const height = el?.offsetHeight || 225;
    const margin = 8;
    const maxX = Math.max(margin, window.innerWidth - width - margin);
    const maxY = Math.max(margin, window.innerHeight - height - margin);
    return {
      x: Math.min(Math.max(margin, x), maxX),
      y: Math.min(Math.max(margin, y), maxY),
    };
  }, []);

  useEffect(() => {
    if (!miniPosition) return;
    const onResize = () => {
      setMiniPosition((prev) => (prev ? clampMiniCoords(prev.x, prev.y) : null));
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [miniPosition, clampMiniCoords]);

  useEffect(() => {
    if (!isDraggingMini) return;
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      const next = clampMiniCoords(drag.originX + (e.clientX - drag.startX), drag.originY + (e.clientY - drag.startY));
      setMiniPosition(next);
    };
    const onPointerUp = () => {
      dragStateRef.current = null;
      setIsDraggingMini(false);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isDraggingMini, clampMiniCoords]);

  const startMiniDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const el = miniCardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      dragStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        originX: miniPosition?.x ?? rect.left,
        originY: miniPosition?.y ?? rect.top,
      };
      setIsDraggingMini(true);
    },
    [miniPosition]
  );

  const handleExpandMini = useCallback(() => {
    setMode('inline');
    if (!inlineTarget && activeChannel) {
      navigate(`/tv/channel/${activeChannel.id}`);
    }
  }, [inlineTarget, activeChannel, navigate]);

  const showInlinePortal = Boolean(activeChannel && mode === 'inline' && inlineTarget);
  const showMiniPlayer = Boolean(activeChannel && (!showInlinePortal || mode === 'mini'));

  return (
    <TvPlayerContext.Provider
      value={{
        activeChannel,
        activeSourceInfo,
        connectionStatus,
        mode,
        setMode,
        isPlaying,
        isMuted,
        useProxy,
        errorMsg,
        playChannel,
        stopChannel,
        toggleMute,
        retryWithProxy,
        retryPlaybackSession,
        switchToNextSource,
        attachInlineContainer,
      }}
    >
      {children}
      {showInlinePortal && inlineTarget ? createPortal(mediaElement, inlineTarget) : null}
      {showMiniPlayer && activeChannel && (
        <div
          ref={miniCardRef}
          style={miniPosition ? { left: `${miniPosition.x}px`, top: `${miniPosition.y}px` } : undefined}
          className={`safe-pb fixed z-50 w-[min(320px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border bg-surface shadow-2xl lg:w-[340px] ${
            isDraggingMini ? 'border-primary/80 ring-2 ring-primary/30' : 'border-white/15'
          } ${miniPosition ? '' : 'bottom-20 right-3 lg:bottom-5 lg:right-5'}`}
        >
          <div
            onPointerDown={startMiniDrag}
            title="Drag to move anywhere"
            className="flex touch-none select-none items-center justify-between gap-2 border-b border-border/60 bg-background/95 px-2.5 py-2 text-xs cursor-grab active:cursor-grabbing"
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="h-2 w-2 shrink-0 rounded-full bg-live live-dot" />
              <span className="truncate font-heading font-bold">{activeChannel.name}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={handleExpandMini}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-primary hover:bg-white/10"
              >
                <Maximize2 className="h-3 w-3" />
                <span>Expand</span>
              </button>
              <button
                type="button"
                aria-label="Close mini player"
                onClick={stopChannel}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-foreground/80 hover:bg-destructive/20 hover:text-destructive"
              >
                <X className="h-3.5 w-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>
          <div className="aspect-video w-full bg-black">{mediaElement}</div>
        </div>
      )}
    </TvPlayerContext.Provider>
  );
};

export function useTvPlayer() {
  const ctx = useContext(TvPlayerContext);
  if (!ctx) throw new Error('useTvPlayer must be used inside TvPlayerProvider');
  return ctx;
}
