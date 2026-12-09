import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import shaka from 'shaka-player';
import type {
  DRMConfig,
  PlayerStatsForNerds,
  StreamChannel,
  StreamSourceCandidate,
} from '../types/platform';

export interface QualityTrackOption {
  id: string;
  label: string;
  height: number;
  bandwidth: number;
  isAuto?: boolean;
  isDataSaver?: boolean;
}

export interface AudioTrackOption {
  id: string;
  language: string;
  label: string;
  active: boolean;
}

export interface SubtitleTrackOption {
  id: string;
  language: string;
  label: string;
  active: boolean;
}

export interface UseUniversalPlayerOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  channel: StreamChannel | null;
  sourceOverrideUrl?: string | null;
  /** When true (unfocused tile in Multi-View), caps resolution to 480p and mutes audio */
  isBackgroundTile?: boolean;
  autoPlay?: boolean;
  onAutoFailover?: (channelId: string, reason: string) => void;
}

export interface UseUniversalPlayerReturn {
  isPlaying: boolean;
  isBuffering: boolean;
  isMuted: boolean;
  volume: number;
  currentTime: number;
  seekableStart: number;
  seekableEnd: number;
  behindLiveSec: number;
  isLiveEdge: boolean;
  errorMessage: string | null;
  activeSource: StreamSourceCandidate | null;
  activeEngine: 'Shaka Player' | 'HLS.js' | 'Native HLS';
  qualities: QualityTrackOption[];
  selectedQualityId: string;
  audioTracks: AudioTrackOption[];
  subtitles: SubtitleTrackOption[];
  subtitlesVisible: boolean;
  stats: PlayerStatsForNerds;
  togglePlay: () => void;
  toggleMute: () => void;
  setVolume: (v: number) => void;
  seekTo: (seconds: number) => void;
  seekBy: (deltaSec: number) => void;
  jumpToLiveEdge: () => void;
  jumpToDvrOffset: (negativeOffsetSec: number) => void;
  selectQuality: (id: string) => void;
  selectAudioLanguage: (language: string) => void;
  selectSubtitle: (id: string | null) => void;
  reloadStream: () => void;
}

function buildDrmConfig(drm?: DRMConfig): Record<string, unknown> {
  const servers: Record<string, string> = {};
  const advanced: Record<string, Record<string, unknown>> = {};
  const robustness = drm?.robustness || 'SW_SECURE_CRYPTO';

  if (drm?.widevineLicenseUrl) {
    servers['com.widevine.alpha'] = drm.widevineLicenseUrl;
    advanced['com.widevine.alpha'] = {
      videoRobustness: robustness,
      audioRobustness: robustness,
    };
  }
  if (drm?.playReadyLicenseUrl) {
    servers['com.microsoft.playready'] = drm.playReadyLicenseUrl;
    advanced['com.microsoft.playready'] = {
      videoRobustness: robustness,
      audioRobustness: robustness,
    };
  }
  if (drm?.fairPlayLicenseUrl) {
    servers['com.apple.fps.1_0'] = drm.fairPlayLicenseUrl;
  }

  return {
    servers,
    clearKeys: drm?.clearKeys || {},
    advanced,
  };
}

export function useUniversalPlayer({
  videoRef,
  channel,
  sourceOverrideUrl,
  isBackgroundTile = false,
  autoPlay = true,
  onAutoFailover,
}: UseUniversalPlayerOptions): UseUniversalPlayerReturn {
  const shakaRef = useRef<shaka.Player | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const stallCountRef = useRef(0);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(isBackgroundTile);
  const [volume, setVolumeState] = useState(0.85);
  const [currentTime, setCurrentTime] = useState(0);
  const [seekableStart, setSeekableStart] = useState(0);
  const [seekableEnd, setSeekableEnd] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeEngine, setActiveEngine] = useState<'Shaka Player' | 'HLS.js' | 'Native HLS'>('Shaka Player');
  const [qualities, setQualities] = useState<QualityTrackOption[]>([
    { id: 'auto', label: 'Auto (ABR)', height: 0, bandwidth: 0, isAuto: true },
    { id: 'saver', label: 'Data Saver (480p)', height: 480, bandwidth: 1200_000, isDataSaver: true },
  ]);
  const [selectedQualityId, setSelectedQualityId] = useState<string>('auto');
  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleTrackOption[]>([]);
  const [subtitlesVisible, setSubtitlesVisible] = useState(false);
  const [stats, setStats] = useState<PlayerStatsForNerds>({
    engine: 'Shaka Player',
    protocol: 'HLS',
    resolution: 'Auto',
    framerate: 60,
    bitrateKbps: 0,
    estimatedBandwidthKbps: 0,
    bufferAheadSec: 0,
    liveLatencySec: 0,
    droppedFrames: 0,
    decodedFrames: 0,
    streamUrl: '',
    activeCdn: 'Edge CDN',
    drmSystem: 'Clear / Token Signed',
  });

  const activeSource: StreamSourceCandidate | null = channel
    ? channel.sources[channel.activeSourceIndex] || channel.sources[0] || null
    : null;

  const cleanupEngines = useCallback(async () => {
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // ignore
      }
      hlsRef.current = null;
    }
    if (shakaRef.current) {
      const p = shakaRef.current;
      shakaRef.current = null;
      try {
        await p.destroy();
      } catch {
        // ignore
      }
    }
  }, []);

  // Multi-View dynamic bandwidth throttle (unfocused tiles locked <= 480p, focused tile unlocked up to 4K)
  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = isBackgroundTile ? true : isMuted;
    }
    if (shakaRef.current) {
      try {
        shakaRef.current.configure({
          abr: {
            enabled: selectedQualityId === 'auto' || selectedQualityId === 'saver',
            restrictions: {
              maxHeight: isBackgroundTile ? 480 : selectedQualityId === 'saver' ? 480 : Infinity,
            },
          },
        });
      } catch {
        // ignore
      }
    } else if (hlsRef.current) {
      if (isBackgroundTile || selectedQualityId === 'saver') {
        const capIdx = hlsRef.current.levels.findIndex((l) => l.height > 0 && l.height <= 480);
        hlsRef.current.autoLevelCapping = capIdx >= 0 ? capIdx : 0;
      } else {
        hlsRef.current.autoLevelCapping = -1;
      }
    }
  }, [isBackgroundTile, isMuted, selectedQualityId, videoRef]);

  // Core playback loader (requests HMAC-SHA256 signed URL for proxied feeds, loads via Shaka with HLS.js fallback)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel || !activeSource) return;

    let cancelled = false;
    stallCountRef.current = 0;
    setErrorMessage(null);
    setIsBuffering(true);

    const safePlay = async () => {
      if (!autoPlay || cancelled) return;
      try {
        video.muted = isBackgroundTile ? true : isMuted;
        await video.play();
      } catch {
        // Autoplay fallback: retry muted so video never stays frozen on mobile/desktop
        try {
          video.muted = true;
          setIsMuted(true);
          await video.play();
        } catch {
          // User can tap play
        }
      }
    };

    const startHlsFallback = (playbackUrl: string) => {
      if (cancelled) return;
      if (Hls.isSupported()) {
        setActiveEngine('HLS.js');
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: isBackgroundTile ? 14 : 28,
          maxMaxBufferLength: 48,
          liveSyncDurationCount: 3,
          manifestLoadingTimeOut: 14_000,
          fragLoadingTimeOut: 16_000,
        });
        hlsRef.current = hls;
        hls.loadSource(playbackUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
          if (cancelled) return;
          setIsBuffering(false);
          const opts: QualityTrackOption[] = [
            { id: 'auto', label: 'Auto (ABR)', height: 0, bandwidth: 0, isAuto: true },
            { id: 'saver', label: 'Data Saver (480p)', height: 480, bandwidth: 1200_000, isDataSaver: true },
            ...data.levels
              .map((lvl, idx) => ({
                id: `hls-${idx}`,
                label: lvl.height >= 2160 ? '4K UHD' : `${lvl.height || 720}p`,
                height: lvl.height || 720,
                bandwidth: lvl.bitrate || 0,
              }))
              .sort((a, b) => b.height - a.height),
          ];
          setQualities(opts);
          if (isBackgroundTile) {
            const capIdx = data.levels.findIndex((l) => l.height > 0 && l.height <= 480);
            hls.autoLevelCapping = capIdx >= 0 ? capIdx : 0;
          }
          void safePlay();
        });
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (cancelled || !data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          setErrorMessage('Stream interrupted — requesting instant backup failover.');
          onAutoFailover?.(channel.id, data.details || 'HLS fatal error');
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        setActiveEngine('Native HLS');
        video.src = playbackUrl;
        setIsBuffering(false);
        void safePlay();
      } else {
        setErrorMessage('Playback protocol not supported in this browser.');
        setIsBuffering(false);
      }
    };

    const boot = async () => {
      await cleanupEngines();
      if (cancelled) return;

      let playbackUrl = sourceOverrideUrl || activeSource.url;
      if (!sourceOverrideUrl && activeSource.requiresProxy) {
        try {
          const tokenRes = await fetch('/api/platform/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channelId: channel.id, sourceId: activeSource.id }),
          });
          if (tokenRes.ok) {
            const tokenData = (await tokenRes.json()) as { playbackUrl?: string };
            if (tokenData.playbackUrl) playbackUrl = tokenData.playbackUrl;
          } else {
            playbackUrl = `/api/tv/proxy?url=${encodeURIComponent(activeSource.url)}`;
          }
        } catch {
          playbackUrl = `/api/tv/proxy?url=${encodeURIComponent(activeSource.url)}`;
        }
      }

      if (cancelled) return;

      shaka.polyfill.installAll();
      const useShaka = shaka.Player.isBrowserSupported();
      if (!useShaka) {
        startHlsFallback(playbackUrl);
        return;
      }

      try {
        setActiveEngine('Shaka Player');
        const player = new shaka.Player();
        await player.attach(video);
        if (cancelled) {
          await player.destroy();
          return;
        }
        shakaRef.current = player;

        player.configure({
          streaming: {
            rebufferingGoal: isBackgroundTile ? 1.5 : 1.2,
            bufferingGoal: isBackgroundTile ? 10 : 16,
            bufferBehind: isBackgroundTile ? 12 : 25,
            ignoreTextStreamFailures: true,
            inaccurateManifestTolerance: 2.0,
            stallEnabled: true,
            stallThreshold: 1.5,
            stallSkip: 0.35,
            retryParameters: {
              maxAttempts: 5,
              baseDelay: 400,
              backoffFactor: 1.8,
              fuzzFactor: 0.25,
              timeout: 18_000,
            },
          },
          abr: {
            enabled: true,
            defaultBandwidthEstimate: isBackgroundTile ? 900_000 : 4_200_000,
            restrictions: {
              maxHeight: isBackgroundTile ? 480 : Infinity,
            },
          },
          drm: buildDrmConfig(activeSource.drm),
        });

        // Route any external relative sub-manifest URLs through backend proxy when required
        const net = player.getNetworkingEngine();
        if (net && activeSource.requiresProxy) {
          net.registerRequestFilter((_type, request) => {
            request.uris = request.uris.map((u) => {
              if (!u || u.startsWith('/') || u.startsWith(window.location.origin) || u.includes('/api/tv/proxy')) {
                return u;
              }
              return `/api/tv/proxy?url=${encodeURIComponent(u)}`;
            });
          });
        }

        player.addEventListener('error', () => {
          if (cancelled) return;
          if (activeSource.protocol !== 'dash') {
            void cleanupEngines().then(() => startHlsFallback(playbackUrl));
          } else {
            setErrorMessage('Stream error detected — switching to healthy backup.');
            onAutoFailover?.(channel.id, 'Shaka error event');
          }
        });

        await player.load(playbackUrl);
        if (cancelled) return;
        setIsBuffering(false);

        const variants = player.getVariantTracks();
        const uniqueHeights = new Map<number, QualityTrackOption>();
        for (const v of variants) {
          const h = v.height || 720;
          if (!uniqueHeights.has(h) || (uniqueHeights.get(h)?.bandwidth || 0) < v.bandwidth) {
            uniqueHeights.set(h, {
              id: `shaka-${v.id}`,
              label: h >= 2160 ? '4K UHD' : h >= 1080 && (v.frameRate || 0) >= 50 ? '1080p60' : `${h}p`,
              height: h,
              bandwidth: v.bandwidth,
            });
          }
        }
        const qList: QualityTrackOption[] = [
          { id: 'auto', label: 'Auto (ABR)', height: 0, bandwidth: 0, isAuto: true },
          { id: 'saver', label: 'Data Saver (480p)', height: 480, bandwidth: 1200_000, isDataSaver: true },
          ...Array.from(uniqueHeights.values()).sort((a, b) => b.height - a.height),
        ];
        setQualities(qList);

        const audioList = player.getAudioTracks();
        const seenLangs = new Set<string>();
        const mappedAudio: AudioTrackOption[] = [];
        for (const a of audioList) {
          const lang = a.language || 'und';
          if (seenLangs.has(lang)) continue;
          seenLangs.add(lang);
          mappedAudio.push({
            id: String(a.id),
            language: lang,
            label: a.label || lang.toUpperCase(),
            active: Boolean(a.active),
          });
        }
        setAudioTracks(mappedAudio);

        const textTracks = player.getTextTracks();
        setSubtitles(
          textTracks.map((t) => ({
            id: String(t.id),
            language: t.language || 'und',
            label: t.label || (t.language || 'CC').toUpperCase(),
            active: t.active,
          }))
        );

        void safePlay();
      } catch {
        if (cancelled) return;
        await cleanupEngines();
        if (activeSource.protocol !== 'dash') {
          startHlsFallback(playbackUrl);
        } else {
          setIsBuffering(false);
          setErrorMessage('Unable to load primary stream — attempting automatic failover.');
          onAutoFailover?.(channel.id, 'Shaka load failed');
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      void cleanupEngines();
    };
  }, [channel?.id, activeSource?.id, sourceOverrideUrl, reloadNonce, cleanupEngines]);

  // Live video metrics & Stats for Nerds telemetry ticker (1s interval)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onWaiting = () => {
      setIsBuffering(true);
      stallCountRef.current += 1;
      if (stallCountRef.current >= 3 && shakaRef.current) {
        try {
          shakaRef.current.retryStreaming(1);
        } catch {
          // ignore
        }
      }
    };
    const onPlaying = () => {
      setIsBuffering(false);
      setIsPlaying(true);
      stallCountRef.current = 0;
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);

    const timer = window.setInterval(() => {
      const t = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      let start = 0;
      let end = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : t;
      if (video.seekable.length > 0) {
        start = video.seekable.start(0);
        end = video.seekable.end(video.seekable.length - 1);
      }
      setCurrentTime(t);
      setSeekableStart(start);
      setSeekableEnd(end);

      let bufferAhead = 0;
      for (let i = 0; i < video.buffered.length; i += 1) {
        if (video.buffered.start(i) <= t && video.buffered.end(i) >= t) {
          bufferAhead = Math.max(0, video.buffered.end(i) - t);
          break;
        }
      }

      const shakaStats = shakaRef.current?.getStats();
      const quality = typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null;
      const w = video.videoWidth || shakaStats?.width || 0;
      const h = video.videoHeight || shakaStats?.height || 0;

      setStats({
        engine: activeEngine,
        protocol: (activeSource?.protocol || 'hls').toUpperCase(),
        resolution: w > 0 && h > 0 ? `${w}x${h}` : activeSource?.health.detectedResolution || 'Auto',
        framerate: h >= 1080 ? 60 : 30,
        bitrateKbps: Math.round((shakaStats?.streamBandwidth || (activeSource?.health.bandwidthKbps || 3200) * 1000) / 1000),
        estimatedBandwidthKbps: Math.round((shakaStats?.estimatedBandwidth || 8_500_000) / 1000),
        bufferAheadSec: Number(bufferAhead.toFixed(1)),
        liveLatencySec: Number(Math.max(0, end - t).toFixed(1)),
        droppedFrames: quality?.droppedVideoFrames ?? shakaStats?.droppedFrames ?? 0,
        decodedFrames: quality?.totalVideoFrames ?? shakaStats?.decodedFrames ?? 0,
        streamUrl: activeSource?.url || '',
        activeCdn: activeSource?.cdnName || 'Edge CDN',
        drmSystem: activeSource?.drm?.widevineLicenseUrl
          ? 'Widevine L1/L3'
          : activeSource?.drm?.fairPlayLicenseUrl
          ? 'Apple FairPlay'
          : 'HMAC-SHA256 Signed',
      });
    }, 1000);

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      window.clearInterval(timer);
    };
  }, [videoRef, activeEngine, activeSource]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }, [videoRef]);

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const next = !v.muted;
    v.muted = next;
    setIsMuted(next);
  }, [videoRef]);

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      setVolumeState(clamped);
      const v = videoRef.current;
      if (v) {
        v.volume = clamped;
        v.muted = clamped === 0;
        setIsMuted(clamped === 0);
      }
    },
    [videoRef]
  );

  const seekTo = useCallback(
    (seconds: number) => {
      const v = videoRef.current;
      if (!v) return;
      const clamped = Math.max(seekableStart, Math.min(seekableEnd || seconds, seconds));
      v.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [videoRef, seekableStart, seekableEnd]
  );

  const seekBy = useCallback(
    (deltaSec: number) => {
      const v = videoRef.current;
      if (!v) return;
      seekTo(v.currentTime + deltaSec);
    },
    [videoRef, seekTo]
  );

  const jumpToLiveEdge = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (seekableEnd > 1) {
      v.currentTime = Math.max(seekableStart, seekableEnd - 1.5);
    }
    if (v.paused) void v.play().catch(() => {});
  }, [videoRef, seekableStart, seekableEnd]);

  const jumpToDvrOffset = useCallback(
    (negativeOffsetSec: number) => {
      const v = videoRef.current;
      if (!v) return;
      const target = Math.max(seekableStart, seekableEnd + negativeOffsetSec);
      v.currentTime = target;
      setCurrentTime(target);
      if (v.paused) void v.play().catch(() => {});
    },
    [videoRef, seekableStart, seekableEnd]
  );

  const selectQuality = useCallback((id: string) => {
    setSelectedQualityId(id);
    if (shakaRef.current) {
      if (id === 'auto') {
        shakaRef.current.configure({ abr: { enabled: true, restrictions: { maxHeight: Infinity } } });
      } else if (id === 'saver') {
        shakaRef.current.configure({ abr: { enabled: true, restrictions: { maxHeight: 480 } } });
      } else {
        const trackId = Number(id.replace('shaka-', ''));
        const variant = shakaRef.current.getVariantTracks().find((v) => v.id === trackId);
        if (variant) {
          shakaRef.current.configure({ abr: { enabled: false } });
          shakaRef.current.selectVariantTrack(variant, true);
        }
      }
    } else if (hlsRef.current) {
      if (id === 'auto') {
        hlsRef.current.currentLevel = -1;
        hlsRef.current.autoLevelCapping = -1;
      } else if (id === 'saver') {
        hlsRef.current.currentLevel = -1;
        const capIdx = hlsRef.current.levels.findIndex((l) => l.height > 0 && l.height <= 480);
        hlsRef.current.autoLevelCapping = capIdx >= 0 ? capIdx : 0;
      } else {
        const idx = Number(id.replace('hls-', ''));
        if (Number.isFinite(idx)) hlsRef.current.currentLevel = idx;
      }
    }
  }, []);

  const selectAudioLanguage = useCallback((language: string) => {
    const p = shakaRef.current;
    if (p) {
      const target = p.getAudioTracks().find((t) => (t.language || 'und') === language);
      if (target) {
        p.selectAudioTrack(target);
      }
      setAudioTracks((prev) => prev.map((a) => ({ ...a, active: a.language === language })));
    }
  }, []);

  const selectSubtitle = useCallback((id: string | null) => {
    const p = shakaRef.current;
    if (!p) return;
    const maybeVis = p as unknown as { setTextTrackVisibility?: (v: boolean) => void };
    if (!id) {
      maybeVis.setTextTrackVisibility?.(false);
      setSubtitlesVisible(false);
      setSubtitles((prev) => prev.map((s) => ({ ...s, active: false })));
      return;
    }
    const target = p.getTextTracks().find((t) => String(t.id) === id);
    if (target) {
      p.selectTextTrack(target);
      maybeVis.setTextTrackVisibility?.(true);
      setSubtitlesVisible(true);
      setSubtitles((prev) => prev.map((s) => ({ ...s, active: s.id === id })));
    }
  }, []);

  const reloadStream = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const behindLiveSec = Math.max(0, Math.round(seekableEnd - currentTime));
  const isLiveEdge = behindLiveSec <= 12;

  return {
    isPlaying,
    isBuffering,
    isMuted,
    volume,
    currentTime,
    seekableStart,
    seekableEnd,
    behindLiveSec,
    isLiveEdge,
    errorMessage,
    activeSource,
    activeEngine,
    qualities,
    selectedQualityId,
    audioTracks,
    subtitles,
    subtitlesVisible,
    stats,
    togglePlay,
    toggleMute,
    setVolume,
    seekTo,
    seekBy,
    jumpToLiveEdge,
    jumpToDvrOffset,
    selectQuality,
    selectAudioLanguage,
    selectSubtitle,
    reloadStream,
  };
}
