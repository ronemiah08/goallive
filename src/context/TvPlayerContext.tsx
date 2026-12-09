import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { GripHorizontal, Maximize2, X } from 'lucide-react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import shaka from 'shaka-player';
import type { ActiveStreamSourceInfo, ConnectionQualityLabel, TvChannel } from '../types';

const shakaLib = ((shaka as unknown as { default?: typeof shaka }).default || shaka) as typeof shaka;
let shakaPolyfillsReady = false;
function ensureShakaReady() {
  if (!shakaPolyfillsReady && typeof window !== 'undefined' && shakaLib?.polyfill?.installAll) {
    shakaLib.polyfill.installAll();
    shakaPolyfillsReady = true;
  }
}

// Silence noisy mpegts.js internal console logging; all errors are handled via mpegts.Events.ERROR & pre-sniffing
if (mpegts?.LoggingControl) {
  mpegts.LoggingControl.enableAll = false;
  mpegts.LoggingControl.enableError = false;
  mpegts.LoggingControl.enableWarn = false;
  mpegts.LoggingControl.enableInfo = false;
  mpegts.LoggingControl.enableVerbose = false;
}

export type PlayerMode = 'inline' | 'mini';

export interface HlsQualityOption {
  index: number; // -1 = Auto
  height: number;
  bitrate: number;
  label: string;
}

export interface PlaybackServerOption {
  sourceNumber: number;
  sourceId: string;
  status: 'healthy' | 'degraded' | 'offline' | 'unchecked';
  working: boolean;
  quality: string | null;
  latencyMs: number | null;
  protocol: string;
  healthScore: number;
}

export type PreferredStreamEngine = 'shaka' | 'hls';

export interface SimpleAudioTrackOption {
  id: string;
  language: string;
  label: string;
  active: boolean;
}

export interface SimpleTextTrackOption {
  id: number;
  language: string;
  label: string;
  active: boolean;
}

interface TvPlayerContextValue {
  activeChannel: TvChannel | null;
  activeSourceInfo: ActiveStreamSourceInfo | null;
  channelSources: PlaybackServerOption[];
  connectionStatus: ConnectionQualityLabel;
  isScanningServers: boolean;
  catchStatusText: string | null;
  activeEngine: string;
  preferredEngine: PreferredStreamEngine;
  setPreferredEngine: (engine: PreferredStreamEngine) => void;
  autoplayMuted: boolean;
  mode: PlayerMode;
  setMode: (mode: PlayerMode) => void;
  isPlaying: boolean;
  isMuted: boolean;
  useProxy: boolean;
  errorMsg: string | null;
  failoverToast: string | null;
  hlsLevels: HlsQualityOption[];
  selectedHlsLevel: number;
  setHlsLevel: (levelIndex: number) => void;
  audioTracks: SimpleAudioTrackOption[];
  selectAudioTrack: (language: string) => void;
  textTracks: SimpleTextTrackOption[];
  selectedTextTrackId: number | null;
  selectTextTrack: (trackId: number | null) => void;
  playChannel: (channel: TvChannel, forceProxy?: boolean) => void;
  playCustomStreamUrl: (url: string, title?: string) => void;
  stopChannel: () => void;
  toggleMute: () => void;
  unmuteFromAutoplay: () => void;
  retryWithProxy: () => void;
  retryPlaybackSession: () => void;
  switchToNextSource: () => void;
  selectServer: (sourceId: string) => void;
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
  const [channelSources, setChannelSources] = useState<PlaybackServerOption[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionQualityLabel>('Good Connection');
  const [isScanningServers, setIsScanningServers] = useState(false);
  const [catchStatusText, setCatchStatusText] = useState<string | null>(null);
  const [activeEngine, setActiveEngine] = useState<string>('Shaka Player');
  const [preferredEngine, setPreferredEngineState] = useState<PreferredStreamEngine>('shaka');
  const [autoplayMuted, setAutoplayMuted] = useState(false);
  const [mode, setMode] = useState<PlayerMode>('inline');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [useProxy, setUseProxy] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failoverToast, setFailoverToast] = useState<string | null>(null);
  const [hlsLevels, setHlsLevels] = useState<HlsQualityOption[]>([{ index: -1, height: 0, bitrate: 0, label: 'Auto' }]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState<number>(-1);
  const [audioTracks, setAudioTracks] = useState<SimpleAudioTrackOption[]>([]);
  const [textTracks, setTextTracks] = useState<SimpleTextTrackOption[]>([]);
  const [selectedTextTrackId, setSelectedTextTrackId] = useState<number | null>(null);
  const [inlineTarget, setInlineTarget] = useState<HTMLDivElement | null>(null);
  const [sessionNonce, setSessionNonce] = useState(0);
  const toastTimerRef = useRef<number | null>(null);

  const showFailoverToast = useCallback((msg: string) => {
    setFailoverToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setFailoverToast(null);
      toastTimerRef.current = null;
    }, 3600);
  }, []);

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
  const shakaRef = useRef<shaka.Player | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const mpegtsRef = useRef<mpegts.Player | null>(null);
  const triedSourceIdsRef = useRef<Set<string>>(new Set());
  const triedAltTransportRef = useRef<Set<string>>(new Set());
  const failoverInProgressRef = useRef(false);
  const stallTimerRef = useRef<number | null>(null);
  const nudgeTimerRef = useRef<number | null>(null);
  const segmentErrorsRef = useRef(0);
  const playbackStartMsRef = useRef<number>(0);
  const resumePositionRef = useRef<number | null>(null);
  const isLiveStreamRef = useRef<boolean>(true);

  const clearTimers = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
    if (nudgeTimerRef.current !== null) {
      window.clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = null;
    }
  }, []);

  const destroyPlayer = useCallback(() => {
    clearTimers();
    if (shakaRef.current) {
      const sp = shakaRef.current;
      shakaRef.current = null;
      void sp.destroy().catch(() => {});
    }
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // ignore hls teardown errors
      }
      hlsRef.current = null;
    }
    if (mpegtsRef.current) {
      const player = mpegtsRef.current;
      mpegtsRef.current = null;
      try {
        player.pause();
      } catch {
        // ignore pause errors
      }
      try {
        player.unload();
      } catch {
        // ignore unload errors
      }
      try {
        player.detachMediaElement();
      } catch {
        // ignore detach errors
      }
      try {
        player.destroy();
      } catch {
        // ignore destroy errors
      }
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

  const loadSessionForChannel = useCallback(async (channel: TvChannel, forceProxy?: boolean, forceRecheck = false) => {
    const reqId = ++playbackRequestIdRef.current;
    triedSourceIdsRef.current = new Set();
    triedAltTransportRef.current = new Set();
    failoverInProgressRef.current = false;
    segmentErrorsRef.current = 0;
    resumePositionRef.current = null;
    setErrorMsg(null);
    setIsPlaying(false);
    setIsScanningServers(true);
    setCatchStatusText(
      forceRecheck
        ? `Deep-scanning all servers for ${channel.name}...`
        : `Finding fastest working server for ${channel.name}...`
    );
    setConnectionStatus('Reconnecting');

    try {
      const res = await fetch(`/api/tv/channels/${encodeURIComponent(channel.id)}/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceRecheck, channelName: channel.name }),
      });
      if (playbackRequestIdRef.current !== reqId) return;
      if (res.ok) {
        const data = await res.json();
        if (playbackRequestIdRef.current !== reqId) return;
        const orderedServers: PlaybackServerOption[] = Array.isArray(data.sources) ? data.sources : [];
        setChannelSources(orderedServers);
        if (data.allUnavailable || !data.source) {
          setActiveSourceInfo(null);
          setIsScanningServers(false);
          setCatchStatusText(null);
          setConnectionStatus('All Sources Unavailable');
          setErrorMsg('All stream sources for this channel are currently unavailable. Tap Auto-Catch to re-scan.');
          return;
        }
        const src: ActiveStreamSourceInfo = {
          ...data.source,
          sourceNumber: data.sourceNumber || 1,
          totalSources: data.totalSources || orderedServers.length || 1,
        };
        triedSourceIdsRef.current.add(src.sourceId);
        // Route HLS/Direct streams through CORS proxy by default so upstream CORS blocks never delay playback
        const shouldProxy =
          forceProxy !== undefined
            ? forceProxy
            : src.streamType === 'hls' || src.streamType === 'direct';
        setActiveSourceInfo(src);
        setUseProxy(shouldProxy);
        setCatchStatusText(`Connecting to Server S${src.sourceNumber}/${src.totalSources}...`);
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
        : channel.stream_type === 'hls' || channel.stream_type === 'direct';
    setChannelSources([
      {
        sourceNumber: 1,
        sourceId: fallbackSrc.sourceId,
        status: 'unchecked',
        working: false,
        quality: fallbackSrc.quality,
        latencyMs: fallbackSrc.latencyMs,
        protocol: fallbackSrc.protocol,
        healthScore: 50,
      },
    ]);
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
      setIsScanningServers(true);
      setCatchStatusText(
        reason === 'manual_next'
          ? 'Switching to next server...'
          : 'Auto-catching next working backup server...'
      );
      showFailoverToast(
        reason === 'manual_next'
          ? 'Switching to Backup Server...'
          : 'Stream stalled or blocked — Auto-catching backup server...'
      );
      try {
        const excludeList =
          reason === 'manual_next'
            ? failedSource?.sourceId
              ? [failedSource.sourceId]
              : []
            : Array.from(triedSourceIdsRef.current);
        const res = await fetch(`/api/tv/channels/${encodeURIComponent(channel.id)}/failover`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channelName: channel.name,
            failedSourceId: failedSource?.sourceId,
            reason,
            excludeSourceIds: excludeList,
          }),
        });
        if (!res.ok) {
          setIsScanningServers(false);
          setCatchStatusText(null);
          setConnectionStatus('All Sources Unavailable');
          setErrorMsg('Unable to switch stream source right now. Tap Auto-Catch to scan again.');
          setIsPlaying(false);
          return;
        }
        const data = await res.json();
        if (Array.isArray(data.sources)) {
          setChannelSources(data.sources);
        }
        if (data.allUnavailable || !data.source) {
          setIsScanningServers(false);
          setCatchStatusText(null);
          setConnectionStatus('All Sources Unavailable');
          setErrorMsg('All available stream sources failed or timed out. Tap Auto-Catch to re-scan.');
          setIsPlaying(false);
          return;
        }
        const nextSrc: ActiveStreamSourceInfo = {
          ...data.source,
          sourceNumber: data.sourceNumber || 1,
          totalSources: data.totalSources || 1,
        };
        if (reason === 'manual_next') {
          triedSourceIdsRef.current = new Set([nextSrc.sourceId]);
          triedAltTransportRef.current.delete(nextSrc.sourceId);
        } else {
          triedSourceIdsRef.current.add(nextSrc.sourceId);
        }
        segmentErrorsRef.current = 0;
        const needsProxy = nextSrc.streamType === 'hls' || nextSrc.streamType === 'direct';
        setActiveSourceInfo(nextSrc);
        setUseProxy(needsProxy);
        setErrorMsg(null);
        setCatchStatusText(`Locked onto Server S${nextSrc.sourceNumber}/${nextSrc.totalSources}...`);
        setConnectionStatus(data.connectionQuality || 'Backup Source Active');
        showFailoverToast(`Switched to Server S${nextSrc.sourceNumber}/${nextSrc.totalSources}`);
        setSessionNonce((n) => n + 1);
      } catch {
        setIsScanningServers(false);
        setCatchStatusText(null);
        setConnectionStatus('All Sources Unavailable');
        setErrorMsg('Connection interrupted while switching server. Tap Auto-Catch to scan working servers.');
        setIsPlaying(false);
      } finally {
        failoverInProgressRef.current = false;
      }
    },
    [showFailoverToast]
  );

  const setPreferredEngine = useCallback(
    (engine: PreferredStreamEngine) => {
      setPreferredEngineState(engine);
      showFailoverToast(`Playback Engine: ${engine === 'shaka' ? 'Google Shaka Player' : 'HLS.js Compatibility'}`);
      setSessionNonce((n) => n + 1);
    },
    [showFailoverToast]
  );

  const setHlsLevel = useCallback((levelIndex: number) => {
    setSelectedHlsLevel(levelIndex);
    if (shakaRef.current) {
      if (levelIndex === -1) {
        shakaRef.current.configure({ abr: { enabled: true } });
      } else {
        const variants = shakaRef.current.getVariantTracks();
        const match = variants.find((v) => v.id === levelIndex);
        if (match) {
          shakaRef.current.configure({ abr: { enabled: false } });
          shakaRef.current.selectVariantTrack(match, true);
        }
      }
      return;
    }
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  }, []);

  const selectAudioTrack = useCallback((language: string) => {
    if (shakaRef.current) {
      const tracks = shakaRef.current.getAudioTracks();
      const match = tracks.find((t) => t.language === language);
      if (match) {
        shakaRef.current.selectAudioTrack(match);
      } else {
        shakaRef.current.configure({ preferredAudio: [{ language, role: '' }] });
      }
      setAudioTracks((prev) => prev.map((a) => ({ ...a, active: a.language === language })));
    }
  }, []);

  const selectTextTrack = useCallback((trackId: number | null) => {
    setSelectedTextTrackId(trackId);
    const video = videoRef.current;
    if (shakaRef.current) {
      if (trackId === null) {
        shakaRef.current.selectTextTrack(null);
        if (video) {
          for (let i = 0; i < video.textTracks.length; i += 1) {
            video.textTracks[i].mode = 'disabled';
          }
        }
      } else {
        const target = shakaRef.current.getTextTracks().find((t) => t.id === trackId);
        if (target) {
          shakaRef.current.selectTextTrack(target);
          if (video) {
            for (let i = 0; i < video.textTracks.length; i += 1) {
              video.textTracks[i].mode = video.textTracks[i].language === target.language ? 'showing' : 'disabled';
            }
          }
        }
      }
      setTextTracks((prev) => prev.map((t) => ({ ...t, active: t.id === trackId })));
    }
  }, []);

  const playChannel = useCallback(
    (channel: TvChannel, forceProxy?: boolean) => {
      setActiveChannel(channel);
      setMode('inline');
      setSelectedHlsLevel(-1);
      setHlsLevels([{ index: -1, height: 0, bitrate: 0, label: 'Auto' }]);
      setAudioTracks([]);
      setTextTracks([]);
      setSelectedTextTrackId(null);
      void loadSessionForChannel(channel, forceProxy);
    },
    [loadSessionForChannel]
  );

  const playCustomStreamUrl = useCallback((rawUrl: string, title = 'Custom Live Stream') => {
    const cleaned = rawUrl.trim();
    if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) return;
    const isDirectTs = /\.ts(\?|$)/i.test(cleaned);
    const proxyUrl = `/api/proxy?url=${encodeURIComponent(cleaned)}`;
    const customChannel: TvChannel = {
      id: `custom-url-${Date.now()}`,
      name: title.trim() || 'Custom Live Stream',
      stream_url: cleaned,
      proxy_url: proxyUrl,
      stream_type: isDirectTs ? 'direct' : 'hls',
      logo: '',
      country: 'INT',
      group: 'Custom Stream',
      category: 'Sports',
      source_pack: 'custom',
      is_uhd: false,
      leagues: [],
      status: 'live',
      source_count: 1,
      active_source_number: 1,
    };
    const customSource: ActiveStreamSourceInfo = {
      sourceId: customChannel.id,
      streamUrl: cleaned,
      proxyUrl,
      streamType: customChannel.stream_type,
      protocol: customChannel.stream_type,
      status: 'unchecked',
      quality: null,
      bandwidthBps: null,
      latencyMs: null,
      lastCheckedAt: null,
      healthScore: 90,
      sourceNumber: 1,
      totalSources: 1,
    };
    playbackRequestIdRef.current += 1;
    triedSourceIdsRef.current = new Set([customSource.sourceId]);
    setErrorMsg(null);
    setActiveChannel(customChannel);
    setActiveSourceInfo(customSource);
    setChannelSources([
      {
        sourceNumber: 1,
        sourceId: customSource.sourceId,
        status: 'unchecked',
        working: false,
        quality: null,
        latencyMs: null,
        protocol: customSource.protocol,
        healthScore: 90,
      },
    ]);
    setUseProxy(true);
    setMode('inline');
    setSelectedHlsLevel(-1);
    setHlsLevels([{ index: -1, height: 0, bitrate: 0, label: 'Auto' }]);
    setConnectionStatus('Good Connection');
    setSessionNonce((n) => n + 1);
  }, []);

  const retryPlaybackSession = useCallback(() => {
    if (!activeChannel) return;
    if (activeChannel.id.startsWith('custom-url-')) {
      setSessionNonce((n) => n + 1);
      return;
    }
    showFailoverToast('Testing all servers to find the best working stream...');
    void loadSessionForChannel(activeChannel, undefined, true);
  }, [activeChannel, loadSessionForChannel, showFailoverToast]);

  const switchToNextSource = useCallback(() => {
    if (!activeChannel) return;
    void triggerFailover(activeChannel, activeSourceInfo, 'manual_next');
  }, [activeChannel, activeSourceInfo, triggerFailover]);

  const selectServer = useCallback(
    async (sourceId: string) => {
      if (!activeChannel || activeChannel.id.startsWith('custom-url-')) return;
      if (activeSourceInfo?.sourceId === sourceId && !errorMsg) return;
      setConnectionStatus('Switching Stream');
      setIsScanningServers(true);
      setCatchStatusText('Switching server...');
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/tv/channels/${encodeURIComponent(activeChannel.id)}/select-source`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceId, channelName: activeChannel.name }),
        });
        if (!res.ok) {
          setIsScanningServers(false);
          setCatchStatusText(null);
          return;
        }
        const data = await res.json();
        if (Array.isArray(data.sources)) {
          setChannelSources(data.sources);
        }
        if (data.source) {
          const nextSrc: ActiveStreamSourceInfo = {
            ...data.source,
            sourceNumber: data.sourceNumber || 1,
            totalSources: data.totalSources || 1,
          };
          triedSourceIdsRef.current = new Set([nextSrc.sourceId]);
          triedAltTransportRef.current.delete(nextSrc.sourceId);
          segmentErrorsRef.current = 0;
          setActiveSourceInfo(nextSrc);
          setUseProxy(nextSrc.streamType === 'hls' || nextSrc.streamType === 'direct');
          setCatchStatusText(`Connecting to Server S${nextSrc.sourceNumber}/${nextSrc.totalSources}...`);
          setConnectionStatus(data.connectionQuality || 'Good Connection');
          showFailoverToast(`Switched to Server S${nextSrc.sourceNumber}/${nextSrc.totalSources}`);
          setSessionNonce((n) => n + 1);
        }
      } catch {
        setIsScanningServers(false);
        setCatchStatusText(null);
        showFailoverToast('Unable to switch server right now');
      }
    },
    [activeChannel, activeSourceInfo?.sourceId, errorMsg, showFailoverToast]
  );

  const stopChannel = useCallback(() => {
    playbackRequestIdRef.current += 1;
    failoverInProgressRef.current = false;
    destroyPlayer();
    setActiveChannel(null);
    setActiveSourceInfo(null);
    setChannelSources([]);
    setIsScanningServers(false);
    setCatchStatusText(null);
    setAutoplayMuted(false);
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
      if (!next) setAutoplayMuted(false);
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  }, []);

  const unmuteFromAutoplay = useCallback(() => {
    setIsMuted(false);
    setAutoplayMuted(false);
    if (videoRef.current) {
      videoRef.current.muted = false;
      if (videoRef.current.paused) {
        void videoRef.current.play().catch(() => {});
      }
    }
  }, []);

  const retryWithProxy = useCallback(() => {
    if (!activeChannel) return;
    if (activeSourceInfo?.sourceId) {
      triedAltTransportRef.current.add(activeSourceInfo.sourceId);
    }
    setUseProxy((prev) => !prev);
    setErrorMsg(null);
  }, [activeChannel, activeSourceInfo?.sourceId]);

  useEffect(() => {
    const channel = activeChannel;
    const srcInfo = activeSourceInfo;
    const video = videoRef.current;
    if (!channel || !srcInfo || !video) return;

    destroyPlayer();
    if (srcInfo.streamType === 'youtube' || srcInfo.streamType === 'twitch') {
      setActiveEngine(srcInfo.streamType === 'youtube' ? 'YouTube Embed' : 'Twitch Embed');
      setIsScanningServers(false);
      setCatchStatusText(null);
      setIsPlaying(true);
      setConnectionStatus('Good Connection');
      return;
    }

    // Backend proxy handles all regional Geo-Unblock automatically — zero manual user selection required
    const src = useProxy ? srcInfo.proxyUrl : srcInfo.streamUrl;
    video.muted = isMuted;
    playbackStartMsRef.current = Date.now();
    segmentErrorsRef.current = 0;
    setIsScanningServers(true);
    setCatchStatusText(`Connecting to S${srcInfo.sourceNumber}/${srcInfo.totalSources}...`);
    let hasStarted = false;
    let disposed = false;
    let mediaRecoveryAttempts = 0;
    let networkRecoveryAttempts = 0;
    let shakaMidStreamRetries = 0;
    let handedOffToHls = false;
    let lastPlayheadTime = -1;
    let stallCheckStartTime = -1;

    // Dual-mode smart catch: try flipping Proxy <-> Direct ONCE on HTTPS streams before giving up on a server
    const tryAlternateTransportOrFailover = (
      reason: 'fatal_error' | 'segment_error' | 'timeout' | 'buffering'
    ) => {
      if (disposed) return;
      const canTryDirect =
        useProxy &&
        srcInfo.streamUrl.startsWith('https://') &&
        !triedAltTransportRef.current.has(srcInfo.sourceId);
      const canTryProxy = !useProxy && !triedAltTransportRef.current.has(srcInfo.sourceId);

      if (canTryProxy) {
        triedAltTransportRef.current.add(srcInfo.sourceId);
        setCatchStatusText('Direct stream blocked — Routing via Smart Proxy...');
        showFailoverToast('Direct stream blocked — Routing via Smart Proxy...');
        setUseProxy(true);
        return;
      }
      if (canTryDirect) {
        triedAltTransportRef.current.add(srcInfo.sourceId);
        setCatchStatusText('Proxy blocked — Testing Direct Mode (Geo-Friendly)...');
        showFailoverToast('Testing Direct Mode for geo-local server...');
        setUseProxy(false);
        return;
      }
      void triggerFailover(channel, srcInfo, reason);
    };

    const playVideoWithAutoplayRescue = (onSuccess: () => void, onFatal?: () => void) => {
      void video
        .play()
        .then(() => {
          if (disposed) return;
          onSuccess();
        })
        .catch((err) => {
          if (disposed) return;
          const isPolicyBlock =
            err?.name === 'NotAllowedError' || String(err?.message || '').toLowerCase().includes('interact');
          if (isPolicyBlock && !video.muted) {
            video.muted = true;
            setIsMuted(true);
            setAutoplayMuted(true);
            void video
              .play()
              .then(() => {
                if (disposed) return;
                showFailoverToast('Stream live (muted for autoplay) — tap Unmute for audio');
                onSuccess();
              })
              .catch(() => {
                if (!disposed) {
                  setIsPlaying(false);
                  if (onFatal) onFatal();
                }
              });
            return;
          }
          setIsPlaying(false);
          if (onFatal) onFatal();
        });
    };

    // Auto-failover timeout safeguard if stream fails to load within 14s
    const loadTimeout = window.setTimeout(() => {
      if (disposed) return;
      if (!hasStarted && activeChannel?.id === channel.id) {
        tryAlternateTransportOrFailover('timeout');
      }
    }, 14_000);

    const reportSuccessTelemetry = (startupMs: number, resolution?: string, bandwidthBps?: number) => {
      if (disposed || channel.id.startsWith('custom-url-')) return;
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

    const isDashStream =
      srcInfo.protocol === 'dash' ||
      srcInfo.streamUrl.toLowerCase().includes('.mpd') ||
      src.toLowerCase().includes('.mpd');

    // Playhead-verified anti-cutoff watchdog: NEVER kills an actively advancing stream!
    // Only nudges at 5s or softly heals via Shaka/HLS at 12s if video.currentTime is genuinely frozen,
    // and only fails over after 24s of confirmed zero-progress freeze.
    const onTimeUpdate = () => {
      if (disposed || !video) return;
      const t = video.currentTime;
      if (Number.isFinite(t) && Math.abs(t - lastPlayheadTime) > 0.05) {
        lastPlayheadTime = t;
        hasStarted = true;
        window.clearTimeout(loadTimeout);
        if (stallTimerRef.current !== null || nudgeTimerRef.current !== null) {
          clearTimers();
          setConnectionStatus(srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection');
        }
      }
    };

    const onCanPlay = () => {
      if (disposed || !video) return;
      if (hasStarted && !video.paused) {
        clearTimers();
      }
    };

    const onWaiting = () => {
      if (disposed || !hasStarted || video.paused) return;
      stallCheckStartTime = video.currentTime;

      if (nudgeTimerRef.current === null) {
        nudgeTimerRef.current = window.setTimeout(() => {
          nudgeTimerRef.current = null;
          if (disposed || !video || video.paused) return;
          // If playhead already resumed moving, abort nudge
          if (Math.abs(video.currentTime - stallCheckStartTime) > 0.15) return;
          try {
            if (video.buffered.length > 0) {
              const end = video.buffered.end(video.buffered.length - 1);
              if (end - video.currentTime > 1.0) {
                video.currentTime = Math.min(end - 0.6, video.currentTime + 0.5);
                return;
              }
            }
            // Gently trigger non-destructive recovery on active engine without cutting off the stream
            if (shakaRef.current) {
              if (shakaMidStreamRetries < 2) {
                shakaMidStreamRetries += 1;
                shakaRef.current.retryStreaming(1);
              } else if (!handedOffToHls && !isDashStream && Hls.isSupported()) {
                // If Shaka struggles with a live MPEG-TS IPTV sliding window/discontinuity, silently switch to HLS.js on this same server!
                handedOffToHls = true;
                const sp = shakaRef.current;
                shakaRef.current = null;
                if (sp) void sp.destroy().catch(() => {});
                startHlsPlayback(src);
              }
            } else if (hlsRef.current && networkRecoveryAttempts < 4) {
              networkRecoveryAttempts += 1;
              hlsRef.current.startLoad();
            }
          } catch {
            // ignore minor seek/retry errors
          }
        }, 5000);
      }
      if (stallTimerRef.current !== null) return;
      setConnectionStatus('Reconnecting');
      stallTimerRef.current = window.setTimeout(() => {
        stallTimerRef.current = null;
        if (disposed || !video || video.paused) return;
        // Double-check playhead actually froze before ever triggering failover!
        if (Math.abs(video.currentTime - stallCheckStartTime) > 0.2) {
          setConnectionStatus(srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection');
          return;
        }
        void triggerFailover(channel, srcInfo, 'buffering');
      }, 24_000);
    };

    const onPlaying = () => {
      if (disposed) return;
      hasStarted = true;
      lastPlayheadTime = video.currentTime;
      window.clearTimeout(loadTimeout);
      clearTimers();
      setIsScanningServers(false);
      setCatchStatusText(null);
      setIsPlaying(true);
      setErrorMsg(null);
      setConnectionStatus((prev) =>
        prev === 'Backup Source Active' || srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection'
      );
    };

    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('canplay', onCanPlay);

    const sniffAbort = new AbortController();

    const startHlsPlayback = (streamSrc: string) => {
      if (disposed) return;
      if (Hls.isSupported()) {
        setActiveEngine('HLS.js');
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 36,
          maxMaxBufferLength: 75,
          maxBufferHole: 1.2,
          nudgeOffset: 0.25,
          nudgeMaxRetry: 10,
          liveSyncDurationCount: 4,
          liveMaxLatencyDurationCount: 14,
          backBufferLength: 35,
          manifestLoadingTimeOut: 16_000,
          manifestLoadingMaxRetry: 5,
          manifestLoadingRetryDelay: 700,
          levelLoadingTimeOut: 16_000,
          levelLoadingMaxRetry: 5,
          levelLoadingRetryDelay: 700,
          fragLoadingTimeOut: 18_000,
          fragLoadingMaxRetry: 6,
          fragLoadingRetryDelay: 650,
        });
        hlsRef.current = hls;
        hls.loadSource(streamSrc);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
          if (disposed) return;
          window.clearTimeout(loadTimeout);
          setErrorMsg(null);
          const parsedLevels: HlsQualityOption[] = [
            { index: -1, height: 0, bitrate: 0, label: 'Auto' },
            ...(data.levels || []).map((lvl, idx) => ({
              index: idx,
              height: lvl.height || 0,
              bitrate: lvl.bitrate || 0,
              label: lvl.height ? (lvl.height >= 2160 ? '4K UHD' : `${lvl.height}p`) : `Stream ${idx + 1}`,
            })),
          ];
          const uniqueLevels: HlsQualityOption[] = [];
          const seenLabels = new Set<string>();
          for (const opt of parsedLevels) {
            if (!seenLabels.has(opt.label)) {
              seenLabels.add(opt.label);
              uniqueLevels.push(opt);
            }
          }
          setHlsLevels(uniqueLevels);
          setSelectedHlsLevel(-1);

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
          playVideoWithAutoplayRescue(() => {
            hasStarted = true;
            setIsScanningServers(false);
            setCatchStatusText(null);
            setIsPlaying(true);
            const startupMs = Date.now() - playbackStartMsRef.current;
            reportSuccessTelemetry(startupMs, resLabel, bw);
            setConnectionStatus(srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection');
          });
        });

        hls.on(Hls.Events.LEVEL_LOADED, (_evt, data) => {
          if (disposed) return;
          isLiveStreamRef.current = Boolean(data.details?.live);
        });

        hls.on(Hls.Events.FRAG_LOADED, (_evt, data) => {
          if (disposed) return;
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
          if (disposed) return;
          if (!data.fatal) {
            if (
              data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR ||
              data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT
            ) {
              segmentErrorsRef.current += 1;
              if (segmentErrorsRef.current >= 5) {
                window.clearTimeout(loadTimeout);
                tryAlternateTransportOrFailover('segment_error');
              }
            }
            return;
          }

          // Self-heal transient media/network glitches before abandoning a working server
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveryAttempts < 3) {
            mediaRecoveryAttempts += 1;
            if (mediaRecoveryAttempts === 2) {
              hls.swapAudioCodec();
            }
            hls.recoverMediaError();
            return;
          }
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && hasStarted && networkRecoveryAttempts < 4) {
            networkRecoveryAttempts += 1;
            window.setTimeout(() => {
              if (!disposed && hlsRef.current === hls) {
                hls.startLoad();
              }
            }, 600 * networkRecoveryAttempts);
            return;
          }

          window.clearTimeout(loadTimeout);
          tryAlternateTransportOrFailover('fatal_error');
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        setActiveEngine('Native HLS');
        video.src = streamSrc;
        playVideoWithAutoplayRescue(
          () => {
            hasStarted = true;
            window.clearTimeout(loadTimeout);
            setIsScanningServers(false);
            setCatchStatusText(null);
            setIsPlaying(true);
            reportSuccessTelemetry(Date.now() - playbackStartMsRef.current);
          },
          () => {
            window.clearTimeout(loadTimeout);
            setIsScanningServers(false);
            setCatchStatusText(null);
            setErrorMsg('Tap play on the player to begin streaming.');
          }
        );
      } else {
        setActiveEngine('Native HTML5');
        video.src = streamSrc;
        playVideoWithAutoplayRescue(
          () => {
            hasStarted = true;
            window.clearTimeout(loadTimeout);
            setIsScanningServers(false);
            setCatchStatusText(null);
            setIsPlaying(true);
            reportSuccessTelemetry(Date.now() - playbackStartMsRef.current);
          },
          () => {
            window.clearTimeout(loadTimeout);
            tryAlternateTransportOrFailover('fatal_error');
          }
        );
      }
    };

    const startMpegtsPlayback = (tsUrl: string, containerType: 'mpegts' | 'flv') => {
      if (disposed) return;
      setActiveEngine(containerType === 'flv' ? 'FLV Live' : 'MPEG-TS');
      const player = mpegts.createPlayer(
        {
          type: containerType,
          isLive: true,
          url: tsUrl,
        },
        {
          // Disable mpegts.js Blob Web Worker & unused stats interval to prevent upstream _ioctl.currentURL null crashes on abort/teardown
          enableWorker: false,
          enableWorkerForMSE: false,
          lazyLoad: false,
          statisticsInfoReportInterval: 2_147_483_647,
          stashInitialSize: 384,
          liveBufferLatencyChasing: true,
          liveBufferLatencyMaxLatency: 5.0,
          liveBufferLatencyMinRemain: 1.2,
        }
      );
      mpegtsRef.current = player;
      player.attachMediaElement(video);

      player.on(mpegts.Events.MEDIA_INFO, (info: { width?: number; height?: number }) => {
        if (disposed) return;
        const resLabel = info?.height ? (info.height >= 2160 ? '2160p' : `${info.height}p`) : srcInfo.quality || undefined;
        if (resLabel) {
          setActiveSourceInfo((prev) =>
            prev && prev.sourceId === srcInfo.sourceId ? { ...prev, quality: resLabel } : prev
          );
        }
      });

      player.on(mpegts.Events.ERROR, () => {
        if (disposed) return;
        window.clearTimeout(loadTimeout);
        tryAlternateTransportOrFailover('fatal_error');
      });

      player.load();

      void Promise.resolve(player.play())
        .then(() => {
          if (disposed) return;
          hasStarted = true;
          window.clearTimeout(loadTimeout);
          setIsScanningServers(false);
          setCatchStatusText(null);
          setIsPlaying(true);
          reportSuccessTelemetry(Date.now() - playbackStartMsRef.current);
          setConnectionStatus(srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection');
        })
        .catch(() => {
          if (!disposed) {
            playVideoWithAutoplayRescue(() => {
              hasStarted = true;
              window.clearTimeout(loadTimeout);
              setIsScanningServers(false);
              setCatchStatusText(null);
              setIsPlaying(true);
              reportSuccessTelemetry(Date.now() - playbackStartMsRef.current);
              setConnectionStatus(srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection');
            });
          }
        });
    };

    // Unified Google Shaka Player v5 Engine (Primary for HLS & MPEG-DASH) with instant fallback to HLS.js for quirky IPTV manifests
    const startShakaPlayback = async (streamSrc: string, isDashOnly = false) => {
      if (disposed) return;
      ensureShakaReady();
      if (!shakaLib?.Player?.isBrowserSupported?.()) {
        startHlsPlayback(streamSrc);
        return;
      }

      setActiveEngine('Shaka Player');
      try {
        const player = new shakaLib.Player();
        await player.attach(video);
        if (disposed) {
          void player.destroy().catch(() => {});
          return;
        }
        shakaRef.current = player;

        // Live IPTV-safe Shaka v5 configuration (14s bufferingGoal fits standard 12-20s live sliding windows cleanly without stalling!)
        player.configure({
          streaming: {
            rebufferingGoal: 1.2,
            bufferingGoal: 14,
            bufferBehind: 25,
            lowLatencyMode: false,
            ignoreTextStreamFailures: true,
            inaccurateManifestTolerance: 2.0,
            gapDetectionThreshold: 0.8,
            stallEnabled: true,
            stallThreshold: 1.5,
            stallSkip: 0.35,
            safeSeekOffset: 4,
            retryParameters: {
              maxAttempts: 6,
              baseDelay: 400,
              backoffFactor: 1.8,
              fuzzFactor: 0.25,
              timeout: 20000,
            },
          },
          abr: {
            enabled: true,
            defaultBandwidthEstimate: 3_500_000,
            switchInterval: 5,
          },
        });

        const syncShakaTracks = () => {
          if (disposed || !shakaRef.current) return;
          const variants = shakaRef.current.getVariantTracks();
          const byHeight = new Map<number, HlsQualityOption>();
          for (const v of variants) {
            if (!v.height) continue;
            const prev = byHeight.get(v.height);
            const candidate: HlsQualityOption = {
              index: v.id,
              height: v.height,
              bitrate: v.bandwidth || 0,
              label: v.height >= 2160 ? '4K UHD' : `${v.height}p`,
            };
            if (!prev || v.active || candidate.bitrate > prev.bitrate) {
              byHeight.set(v.height, candidate);
            }
          }
          const sortedLevels: HlsQualityOption[] = [
            { index: -1, height: 0, bitrate: 0, label: 'Auto' },
            ...Array.from(byHeight.values()).sort((a, b) => b.height - a.height),
          ];
          setHlsLevels(sortedLevels);

          const activeVar = variants.find((v) => v.active);
          if (activeVar?.height) {
            const q = activeVar.height >= 2160 ? '2160p' : `${activeVar.height}p`;
            setActiveSourceInfo((prev) =>
              prev && prev.sourceId === srcInfo.sourceId
                ? { ...prev, quality: q, bandwidthBps: activeVar.bandwidth || prev.bandwidthBps }
                : prev
            );
          }

          const aTracks = shakaRef.current.getAudioTracks();
          const seenLangs = new Set<string>();
          const mappedAudio: SimpleAudioTrackOption[] = [];
          for (const at of aTracks) {
            const lang = at.language || 'und';
            if (seenLangs.has(lang)) continue;
            seenLangs.add(lang);
            mappedAudio.push({
              id: `${lang}-${at.id}`,
              language: lang,
              label: at.label || (lang === 'und' ? 'Original Broadcast' : lang.toUpperCase()),
              active: Boolean(at.active),
            });
          }
          setAudioTracks(mappedAudio);

          const tTracks = shakaRef.current.getTextTracks();
          setTextTracks(
            tTracks.map((t) => ({
              id: t.id,
              language: t.language || 'und',
              label: t.label || (t.language || 'CC').toUpperCase(),
              active: Boolean(t.active),
            }))
          );
        };

        player.addEventListener('adaptation', syncShakaTracks);
        player.addEventListener('trackschanged', syncShakaTracks);
        player.addEventListener('error', (ev: Event) => {
          if (disposed) return;
          const detail = (ev as CustomEvent)?.detail;
          if (detail?.severity !== 2) return;
          // Non-destructive live healing: if stream already started playing, retry live streaming up to 3x before tearing down!
          if (hasStarted && shakaMidStreamRetries < 3 && shakaRef.current === player) {
            shakaMidStreamRetries += 1;
            setConnectionStatus('Reconnecting');
            const recovered = player.retryStreaming(1);
            if (recovered) return;
          }
          // If Shaka fails on a quirky IPTV HLS feed, transparently hand off to HLS.js on the same server!
          if (!isDashOnly && Hls.isSupported()) {
            const sp = shakaRef.current;
            shakaRef.current = null;
            if (sp) void sp.destroy().catch(() => {});
            startHlsPlayback(streamSrc);
            return;
          }
          window.clearTimeout(loadTimeout);
          tryAlternateTransportOrFailover('fatal_error');
        });

        // For proxied streams where Shaka resolves relative DASH/HLS URIs, route any external sub-request through backend proxy
        const net = player.getNetworkingEngine();
        if (net && useProxy) {
          net.registerRequestFilter((_type, request) => {
            if (!request.uris?.length) return;
            request.uris = request.uris.map((u) => {
              if (!u || u.startsWith('/') || u.startsWith(window.location.origin) || u.includes('/api/tv/proxy') || u.includes('/api/proxy')) {
                return u;
              }
              return `/api/tv/proxy?url=${encodeURIComponent(u)}`;
            });
          });
        }

        await player.load(streamSrc);
        if (disposed) return;

        window.clearTimeout(loadTimeout);
        isLiveStreamRef.current = player.isLive();
        syncShakaTracks();
        setSelectedHlsLevel(-1);

        if (resumePositionRef.current !== null && !isLiveStreamRef.current) {
          video.currentTime = resumePositionRef.current;
        }

        playVideoWithAutoplayRescue(() => {
          hasStarted = true;
          setIsScanningServers(false);
          setCatchStatusText(null);
          setIsPlaying(true);
          setErrorMsg(null);
          const activeVar = player.getVariantTracks().find((v) => v.active);
          const resLabel = activeVar?.height ? `${activeVar.height}p` : srcInfo.quality || undefined;
          const bw = activeVar?.bandwidth || undefined;
          reportSuccessTelemetry(Date.now() - playbackStartMsRef.current, resLabel, bw);
          setConnectionStatus(srcInfo.sourceNumber > 1 ? 'Backup Source Active' : 'Excellent Connection');
        });
      } catch {
        if (disposed) return;
        const sp = shakaRef.current;
        shakaRef.current = null;
        if (sp) void sp.destroy().catch(() => {});
        // Seamless automatic fallback to HLS.js for non-standard IPTV playlists before giving up on this server!
        if (!isDashOnly && Hls.isSupported()) {
          startHlsPlayback(streamSrc);
          return;
        }
        window.clearTimeout(loadTimeout);
        tryAlternateTransportOrFailover('fatal_error');
      }
    };

    if (isDashStream) {
      void startShakaPlayback(src, true);
    } else if (srcInfo.streamType === 'direct' && mpegts.getFeatureList().mseLivePlayback) {
      const tsUrl = src.startsWith('/') ? `${window.location.origin}${src}` : src;
      // Sniff actual container format before initializing mpegts.js so HLS/MP4/non-TS streams never hit TransmuxingController errors
      void (async () => {
        try {
          const res = await fetch(tsUrl, { signal: sniffAbort.signal });
          if (disposed) return;
          if (!res.ok || !res.body) {
            window.clearTimeout(loadTimeout);
            tryAlternateTransportOrFailover('fatal_error');
            return;
          }
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          const reader = res.body.getReader();
          const first = await reader.read();
          void reader.cancel().catch(() => {});
          if (disposed) return;

          const bytes = first.value || new Uint8Array(0);
          const headText = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 64)).trimStart();

          // 1. Misclassified HLS manifest (#EXTM3U) -> play seamlessly with Shaka (or HLS.js if preferred)!
          if (ct.includes('mpegurl') || headText.startsWith('#EXTM3U')) {
            if (preferredEngine === 'shaka') void startShakaPlayback(src, false);
            else startHlsPlayback(src);
            return;
          }

          // 2. Genuine MPEG-TS (0x47 sync byte)
          let isTs = bytes.byteLength >= 4 && bytes[0] === 0x47;
          if (!isTs && bytes.byteLength >= 192) {
            const limit = Math.min(bytes.byteLength - 189, 512);
            for (let i = 0; i <= limit; i++) {
              if (bytes[i] === 0x47 && bytes[i + 188] === 0x47) {
                isTs = true;
                break;
              }
            }
          }
          if (isTs || ct.includes('video/mp2t')) {
            startMpegtsPlayback(tsUrl, 'mpegts');
            return;
          }

          // 3. Genuine FLV ("FLV" signature)
          const isFlv =
            (bytes.byteLength >= 4 && bytes[0] === 0x46 && bytes[1] === 0x4c && bytes[2] === 0x56) ||
            ct.includes('video/x-flv');
          if (isFlv) {
            startMpegtsPlayback(tsUrl, 'flv');
            return;
          }

          // 4. Native HTML5 video/audio (MP4 / WebM / AAC)
          const isMp4 =
            bytes.byteLength >= 8 &&
            bytes[4] === 0x66 &&
            bytes[5] === 0x74 &&
            bytes[6] === 0x79 &&
            bytes[7] === 0x70;
          if (isMp4 || ct.includes('video/mp4') || ct.includes('video/webm') || ct.includes('audio/')) {
            setActiveEngine('Native HTML5');
            video.src = tsUrl;
            playVideoWithAutoplayRescue(
              () => {
                hasStarted = true;
                window.clearTimeout(loadTimeout);
                setIsScanningServers(false);
                setCatchStatusText(null);
                setIsPlaying(true);
                reportSuccessTelemetry(Date.now() - playbackStartMsRef.current);
              },
              () => {
                window.clearTimeout(loadTimeout);
                tryAlternateTransportOrFailover('fatal_error');
              }
            );
            return;
          }

          // 5. Unsupported / HTML / non-media response -> cleanly try alternate transport or fail over
          window.clearTimeout(loadTimeout);
          tryAlternateTransportOrFailover('fatal_error');
        } catch {
          if (disposed || sniffAbort.signal.aborted) return;
          window.clearTimeout(loadTimeout);
          tryAlternateTransportOrFailover('fatal_error');
        }
      })();
    } else if (preferredEngine === 'shaka') {
      void startShakaPlayback(src, false);
    } else {
      startHlsPlayback(src);
    }

    return () => {
      disposed = true;
      sniffAbort.abort();
      window.clearTimeout(loadTimeout);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('canplay', onCanPlay);
      destroyPlayer();
    };
  }, [activeChannel, activeSourceInfo?.sourceId, useProxy, preferredEngine, sessionNonce, destroyPlayer, clearTimers, triggerFailover]);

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
        failoverToast,
        hlsLevels,
        selectedHlsLevel,
        setHlsLevel,
        audioTracks,
        selectAudioTrack,
        textTracks,
        selectedTextTrackId,
        selectTextTrack,
        playChannel,
        playCustomStreamUrl,
        stopChannel,
        toggleMute,
        unmuteFromAutoplay,
        retryWithProxy,
        retryPlaybackSession,
        switchToNextSource,
        selectServer,
        attachInlineContainer,
      }}
    >
      {children}
      {failoverToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-xl border border-primary/50 bg-[#0B1220]/95 px-4 py-2.5 text-xs font-bold text-white shadow-2xl backdrop-blur-md lg:bottom-6"
        >
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-primary live-dot" />
            <span>{failoverToast}</span>
          </span>
        </div>
      )}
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
