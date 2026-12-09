import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTvPlayer } from '../context/TvPlayerContext';
import {
  DEMO_CHANNELS,
  getProgramContext,
  mapGoalLiveChannelToStreamChannel,
} from '../data/demoStreams';
import { useShakaEngine } from '../hooks/useShakaEngine';
import { useSpatialNavigation } from '../hooks/useSpatialNavigation';
import type { TvChannel } from '../types';
import type {
  AspectFillMode,
  Channel,
  MultiViewLayout,
  SleepTimerOption,
  SubtitleStyle,
} from '../types/streaming';
import { ControlBar } from './ControlBar';
import { EPGDrawer } from './EPGDrawer';
import { MultiViewGrid } from './MultiViewGrid';
import { PlayerCanvas } from './PlayerCanvas';

interface CinemaStreamingStudioProps {
  mode?: 'theater' | 'embedded';
  initialChannelId?: string;
  externalChannels?: TvChannel[];
}

const LS_FAVORITES = 'ott_studio_favorites_v1';
const LS_SUBTITLE_STYLE = 'ott_studio_subtitle_style_v1';
const LS_CUSTOM_CHANNELS = 'ott_studio_custom_channels_v1';

const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  fontSize: 'md',
  textColor: '#FFFFFF',
  backgroundOpacity: 85,
  dropShadow: true,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const CinemaStreamingStudio: React.FC<CinemaStreamingStudioProps> = ({
  mode = 'theater',
  initialChannelId,
  externalChannels,
}) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { activeChannel: liveTvActiveChannel, activeSourceInfo: liveTvActiveSource } = useTvPlayer();
  const requestedChannelId = initialChannelId || searchParams.get('channel') || liveTvActiveChannel?.id || undefined;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  const [fetchedIptvChannels, setFetchedIptvChannels] = useState<TvChannel[]>([]);
  const [directRequestedChannel, setDirectRequestedChannel] = useState<TvChannel | null>(null);
  const [customChannels, setCustomChannels] = useState<Channel[]>(() =>
    readStorage<Channel[]>(LS_CUSTOM_CHANNELS, [])
  );
  const [favorites, setFavorites] = useState<string[]>(() =>
    readStorage<string[]>(LS_FAVORITES, ['cinema-sports-uhd', 'shaka-angel-one-dash'])
  );
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>(() =>
    readStorage<SubtitleStyle>(LS_SUBTITLE_STYLE, DEFAULT_SUBTITLE_STYLE)
  );

  // Fetch GoalLive's real live IPTV sports channels (and specific requested channel like T Sports if needed)
  useEffect(() => {
    if (externalChannels && externalChannels.length > 0) return;
    let active = true;
    fetch('/api/tv/channels?category=Sports&limit=80')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && Array.isArray(d?.channels)) {
          setFetchedIptvChannels(d.channels);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [externalChannels]);

  useEffect(() => {
    if (!requestedChannelId) return;
    if (liveTvActiveChannel?.id === requestedChannelId) {
      setDirectRequestedChannel({
        ...liveTvActiveChannel,
        stream_url: liveTvActiveSource?.streamUrl || liveTvActiveChannel.stream_url,
        proxy_url: liveTvActiveSource?.proxyUrl || liveTvActiveChannel.proxy_url,
      });
      return;
    }
    let active = true;
    fetch(`/api/tv/channels/${encodeURIComponent(requestedChannelId)}/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forceRecheck: false }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.channel) {
          setDirectRequestedChannel({
            ...d.channel,
            stream_url: d.source?.streamUrl || d.channel.stream_url,
            proxy_url: d.source?.proxyUrl || d.channel.proxy_url,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [requestedChannelId, liveTvActiveChannel, liveTvActiveSource]);

  // Unified channel catalog: Custom Imports + Real Live IPTV Channels (prioritizing active channel) + Instant-Play 4K Demo Streams
  const channels = useMemo<Channel[]>(() => {
    const iptvRaw = externalChannels && externalChannels.length > 0 ? externalChannels : fetchedIptvChannels;
    const dedup = new Map<string, TvChannel>();
    if (directRequestedChannel) dedup.set(directRequestedChannel.id, directRequestedChannel);
    for (const c of iptvRaw) {
      if (!dedup.has(c.id)) dedup.set(c.id, c);
    }
    const mappedIptv = Array.from(dedup.values())
      .slice(0, 90)
      .map((ch, idx) => mapGoalLiveChannelToStreamChannel(ch, 101 + idx));
    const renumberedDemos = DEMO_CHANNELS.map((c, idx) => ({ ...c, number: 501 + idx }));
    return [...customChannels, ...mappedIptv, ...renumberedDemos];
  }, [customChannels, directRequestedChannel, externalChannels, fetchedIptvChannels]);

  const [activeChannelId, setActiveChannelId] = useState<string>(
    () => requestedChannelId || DEMO_CHANNELS[0].id
  );

  useEffect(() => {
    if (requestedChannelId && channels.some((c) => c.id === requestedChannelId)) {
      setActiveChannelId(requestedChannelId);
    }
  }, [requestedChannelId, channels]);

  const activeChannel = useMemo<Channel | null>(
    () => channels.find((c) => c.id === activeChannelId) || channels[0] || null,
    [channels, activeChannelId]
  );

  // Multi-View State
  const [multiViewLayout, setMultiViewLayout] = useState<MultiViewLayout>('1x1');
  const [tileChannelIds, setTileChannelIds] = useState<string[]>([
    DEMO_CHANNELS[0].id,
    DEMO_CHANNELS[1].id,
    DEMO_CHANNELS[2].id,
    DEMO_CHANNELS[3].id,
  ]);
  const [focusedTileIndex, setFocusedTileIndex] = useState(0);

  // Overlay & UI Preferences State
  const [hudVisible, setHudVisible] = useState(true);
  const [epgOpen, setEpgOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showChannelBanner, setShowChannelBanner] = useState(false);
  const [aspectMode, setAspectMode] = useState<AspectFillMode>('fit');
  const [ambientGlow, setAmbientGlow] = useState(true);
  const [autoPip, setAutoPip] = useState(true);
  const [orientationLocked, setOrientationLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sleepTimerMin, setSleepTimerMin] = useState<SleepTimerOption>(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [castAvailable, setCastAvailable] = useState(false);
  const [airPlayAvailable, setAirPlayAvailable] = useState(false);

  // Persist user preferences in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LS_FAVORITES, JSON.stringify(favorites));
    } catch {
      // ignore quota errors
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_SUBTITLE_STYLE, JSON.stringify(subtitleStyle));
    } catch {
      // ignore
    }
  }, [subtitleStyle]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_CUSTOM_CHANNELS, JSON.stringify(customChannels.slice(0, 40)));
    } catch {
      // ignore
    }
  }, [customChannels]);

  // Core Shaka Player Engine (paused when Multi-View grid takes over)
  const shakaEngine = useShakaEngine({
    videoRef,
    channel: multiViewLayout === '1x1' ? activeChannel : null,
    autoPlay: true,
    muted: false,
  });

  // Trigger 4-second Classic TV Channel Banner OSD whenever active channel changes
  useEffect(() => {
    if (!activeChannel || multiViewLayout !== '1x1') return;
    setShowChannelBanner(true);
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setShowChannelBanner(false);
    }, 4000);
    return () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    };
  }, [activeChannel?.id, multiViewLayout]);

  // Auto-hide HUD after 3.0 seconds of inactivity (keeps visible when paused or any menu open)
  const scheduleHudAutoHide = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
    if (epgOpen || settingsOpen || !shakaEngine.playback.isPlaying) {
      return;
    }
    hudTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, 3000);
  }, [epgOpen, settingsOpen, shakaEngine.playback.isPlaying]);

  useEffect(() => {
    if (epgOpen || settingsOpen || !shakaEngine.playback.isPlaying) {
      setHudVisible(true);
      if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
      return;
    }
    scheduleHudAutoHide();
    return () => {
      if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
    };
  }, [epgOpen, settingsOpen, shakaEngine.playback.isPlaying, scheduleHudAutoHide]);

  // Detect Fullscreen changes
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Detect Cast (RemotePlayback API) and Apple AirPlay availability
  useEffect(() => {
    const video = videoRef.current as
      | (HTMLVideoElement & {
          webkitShowPlaybackTargetPicker?: () => void;
          remote?: { watchAvailability?: (cb: (avail: boolean) => void) => Promise<number> };
        })
      | null;
    if (!video) return;
    if (typeof video.webkitShowPlaybackTargetPicker === 'function') {
      setAirPlayAvailable(true);
    }
    if (video.remote && typeof video.remote.watchAvailability === 'function') {
      video.remote
        .watchAvailability((avail) => setCastAvailable(avail))
        .catch(() => setCastAvailable(true));
    }
  }, []);

  // Auto-PiP on tab switch (`visibilitychange`)
  useEffect(() => {
    if (!autoPip) return;
    const onVisibility = () => {
      const video = videoRef.current;
      if (!video || !document.pictureInPictureEnabled) return;
      if (document.hidden && !video.paused && !document.pictureInPictureElement) {
        void video.requestPictureInPicture().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [autoPip]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepTimerMin === 0) {
      setSleepRemainingSec(null);
      return;
    }
    if (sleepTimerMin === -1 && activeChannel) {
      const prog = getProgramContext(activeChannel);
      setSleepRemainingSec(Math.max(60, prog.remainingMin * 60));
    } else if (sleepTimerMin > 0) {
      setSleepRemainingSec(sleepTimerMin * 60);
    }
  }, [sleepTimerMin, activeChannel?.id]);

  useEffect(() => {
    if (sleepRemainingSec === null) return;
    const t = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          videoRef.current?.pause();
          setSleepTimerMin(0);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [sleepRemainingSec !== null]);

  // Action Handlers
  const handleSelectChannel = useCallback((ch: Channel) => {
    setActiveChannelId(ch.id);
    setMultiViewLayout('1x1');
  }, []);

  const handleChannelStep = useCallback(
    (delta: 1 | -1) => {
      if (channels.length === 0) return;
      const idx = Math.max(0, channels.findIndex((c) => c.id === activeChannel?.id));
      const nextIdx = (idx + delta + channels.length) % channels.length;
      setActiveChannelId(channels[nextIdx].id);
    },
    [activeChannel?.id, channels]
  );

  const handleDirectChannelNumber = useCallback(
    (num: number) => {
      const exact = channels.find((c) => c.number === num);
      if (exact) {
        handleSelectChannel(exact);
        return;
      }
      if (num >= 1 && num <= channels.length) {
        handleSelectChannel(channels[num - 1]);
      }
    },
    [channels, handleSelectChannel]
  );

  const handleToggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen().catch(() => {});
    }
  }, []);

  const handleTogglePiP = useCallback(() => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => {});
    } else {
      void video.requestPictureInPicture().catch(() => {});
    }
  }, []);

  const handleTriggerCast = useCallback(() => {
    const video = videoRef.current as
      | (HTMLVideoElement & {
          webkitShowPlaybackTargetPicker?: () => void;
          remote?: { prompt?: () => Promise<void> };
        })
      | null;
    if (!video) return;
    if (typeof video.webkitShowPlaybackTargetPicker === 'function') {
      video.webkitShowPlaybackTargetPicker();
    } else if (video.remote && typeof video.remote.prompt === 'function') {
      void video.remote.prompt().catch(() => {});
    }
  }, []);

  const handleToggleOrientationLock = useCallback(() => {
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
      unlock?: () => void;
    };
    if (!orientationLocked) {
      setOrientationLocked(true);
      if (orient && typeof orient.lock === 'function') {
        void orient.lock('landscape').catch(() => {});
      }
    } else {
      setOrientationLocked(false);
      if (orient && typeof orient.unlock === 'function') {
        try {
          orient.unlock();
        } catch {
          // ignore
        }
      }
    }
  }, [orientationLocked]);

  const handleCycleAspectMode = useCallback(() => {
    setAspectMode((prev) => (prev === 'fit' ? 'fill' : prev === 'fill' ? 'stretch' : 'fit'));
  }, []);

  const handleCycleMultiView = useCallback(() => {
    setMultiViewLayout((prev) => (prev === '1x1' ? '2x1' : prev === '2x1' ? '2x2' : '1x1'));
  }, []);

  const handleToggleFavorite = useCallback((channelId: string) => {
    setFavorites((prev) =>
      prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId]
    );
  }, []);

  const handleImportChannels = useCallback((imported: Channel[], autoPlayFirst: boolean) => {
    setCustomChannels((prev) => [...imported, ...prev]);
    if (autoPlayFirst && imported[0]) {
      setActiveChannelId(imported[0].id);
      setMultiViewLayout('1x1');
      setEpgOpen(false);
    }
  }, []);

  // Spatial TV D-Pad & Desktop Keyboard Shortcut Engine
  const { channelDigits } = useSpatialNavigation({
    enabled: true,
    isOverlayOpen: epgOpen || settingsOpen || multiViewLayout !== '1x1',
    onTogglePlay: shakaEngine.togglePlay,
    onToggleMute: shakaEngine.toggleMute,
    onToggleFullscreen: handleToggleFullscreen,
    onTogglePiP: handleTogglePiP,
    onToggleEPG: () => setEpgOpen((o) => !o),
    onToggleMultiView: handleCycleMultiView,
    onToggleStats: () => setShowStats((s) => !s),
    onInstantReplay: shakaEngine.instantReplay15s,
    onSeekRelative: shakaEngine.seekRelative,
    onChannelStep: handleChannelStep,
    onDirectChannelNumber: handleDirectChannelNumber,
    onEscape: () => {
      if (settingsOpen) setSettingsOpen(false);
      else if (epgOpen) setEpgOpen(false);
      else if (multiViewLayout !== '1x1') setMultiViewLayout('1x1');
    },
    onUserActivity: scheduleHudAutoHide,
  });

  const containerClasses =
    mode === 'theater'
      ? 'fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-[#0B1220] text-white'
      : 'relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-[#0B1220] text-white shadow-2xl';

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHudAutoHide}
      className={containerClasses}
    >
      {multiViewLayout !== '1x1' ? (
        <MultiViewGrid
          layout={multiViewLayout}
          channels={channels}
          tileChannelIds={tileChannelIds}
          focusedTileIndex={focusedTileIndex}
          onLayoutChange={setMultiViewLayout}
          onTileChannelChange={(idx, ch) =>
            setTileChannelIds((prev) => {
              const copy = [...prev];
              copy[idx] = ch.id;
              return copy;
            })
          }
          onFocusTile={setFocusedTileIndex}
          onSwapToMain={(ch) => {
            setActiveChannelId(ch.id);
            setMultiViewLayout('1x1');
          }}
        />
      ) : (
        <>
          <PlayerCanvas
            videoRef={videoRef}
            channel={activeChannel}
            playback={shakaEngine.playback}
            telemetry={shakaEngine.telemetry}
            aspectMode={aspectMode}
            ambientGlow={ambientGlow}
            subtitleStyle={subtitleStyle}
            showChannelBanner={showChannelBanner}
            showStats={showStats}
            channelDigits={channelDigits}
            onCloseStats={() => setShowStats(false)}
            onToggleHud={() => {
              if (settingsOpen) {
                setSettingsOpen(false);
                return;
              }
              setHudVisible((v) => !v);
            }}
            onSeekRelative={shakaEngine.seekRelative}
            onSetVolume={shakaEngine.setVolume}
            onCycleAspectMode={handleCycleAspectMode}
            onRetry={shakaEngine.retryPlayback}
            onSwitchServer={shakaEngine.switchServerSource}
          />

          <ControlBar
            visible={hudVisible}
            channel={activeChannel}
            playback={shakaEngine.playback}
            videoTracks={shakaEngine.videoTracks}
            audioTracks={shakaEngine.audioTracks}
            textTracks={shakaEngine.textTracks}
            selectedTextTrackId={shakaEngine.selectedTextTrackId}
            subtitleStyle={subtitleStyle}
            aspectMode={aspectMode}
            ambientGlow={ambientGlow}
            autoPip={autoPip}
            orientationLocked={orientationLocked}
            isFullscreen={isFullscreen}
            multiViewLayout={multiViewLayout}
            showStats={showStats}
            sleepTimerMin={sleepTimerMin}
            sleepRemainingSec={sleepRemainingSec}
            castAvailable={castAvailable}
            airPlayAvailable={airPlayAvailable}
            settingsOpen={settingsOpen}
            onSettingsOpenChange={setSettingsOpen}
            onTogglePlay={shakaEngine.togglePlay}
            onSeekTo={shakaEngine.seekTo}
            onSeekRelative={shakaEngine.seekRelative}
            onSeekToLiveEdge={shakaEngine.seekToLiveEdge}
            onInstantReplay={shakaEngine.instantReplay15s}
            onSetVolume={shakaEngine.setVolume}
            onToggleMute={shakaEngine.toggleMute}
            onSelectVideoTrack={shakaEngine.selectVideoTrack}
            onSelectAudioTrack={shakaEngine.selectAudioTrack}
            onSelectTextTrack={shakaEngine.selectTextTrack}
            onUpdateSubtitleStyle={(patch) =>
              setSubtitleStyle((prev) => ({ ...prev, ...patch }))
            }
            onSetPlaybackRate={shakaEngine.setPlaybackRate}
            onCycleAspectMode={handleCycleAspectMode}
            onToggleAmbientGlow={() => setAmbientGlow((v) => !v)}
            onToggleAutoPip={() => setAutoPip((v) => !v)}
            onToggleOrientationLock={handleToggleOrientationLock}
            onSetSleepTimer={setSleepTimerMin}
            onTogglePiP={handleTogglePiP}
            onTriggerCast={handleTriggerCast}
            onToggleFullscreen={handleToggleFullscreen}
            onOpenEPG={() => setEpgOpen(true)}
            onCycleMultiView={handleCycleMultiView}
            onToggleStats={() => setShowStats((s) => !s)}
            onSwitchServer={(idx) => shakaEngine.switchServerSource(idx)}
            onExitStudio={mode === 'theater' ? () => navigate('/tv') : undefined}
            onLaunchFullStudio={mode === 'embedded' ? () => navigate('/tv/studio') : undefined}
          />

          <EPGDrawer
            open={epgOpen}
            channels={channels}
            activeChannelId={activeChannel?.id || null}
            favorites={favorites}
            onClose={() => setEpgOpen(false)}
            onSelectChannel={(ch) => {
              handleSelectChannel(ch);
              setEpgOpen(false);
            }}
            onToggleFavorite={handleToggleFavorite}
            onImportChannels={handleImportChannels}
          />
        </>
      )}
    </div>
  );
};
