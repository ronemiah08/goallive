import { useCallback, useEffect, useRef, useState } from 'react';
import shaka from 'shaka-player';
import type {
  AudioTrack,
  Channel,
  PlaybackState,
  PlayerTelemetry,
  TextTrack,
  VideoTrack,
} from '../types/streaming';

// Support both ESM default export and CommonJS namespace wrapping under Vite
const shakaLib = ((shaka as unknown as { default?: typeof shaka }).default || shaka) as typeof shaka;

let polyfillsInstalled = false;
function ensureShakaPolyfills() {
  if (!polyfillsInstalled && typeof window !== 'undefined' && shakaLib?.polyfill?.installAll) {
    shakaLib.polyfill.installAll();
    polyfillsInstalled = true;
  }
}

export interface UseShakaEngineOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  channel: Channel | null;
  autoPlay?: boolean;
  muted?: boolean;
  maxResolutionHeight?: number; // e.g., 480 for unfocused Multi-View tiles
  lightweight?: boolean; // reduces telemetry overhead for secondary Multi-View tiles
}

const INITIAL_PLAYBACK: PlaybackState = {
  status: 'idle',
  isPlaying: false,
  isMuted: false,
  volume: 0.85,
  currentTime: 0,
  duration: 0,
  seekRangeStart: 0,
  seekRangeEnd: 0,
  isLive: true,
  liveOffsetSec: 0,
  isAtLiveEdge: true,
  playbackRate: 1,
  abrEnabled: true,
  activeResolutionLabel: 'Auto',
  errorMessage: null,
  retryAttempt: 0,
  activeSourceIndex: 0,
  activeCueText: '',
};

const INITIAL_TELEMETRY: PlayerTelemetry = {
  protocol: 'HLS',
  drmSystem: 'Clear (Unencrypted)',
  viewportWidth: 0,
  viewportHeight: 0,
  videoWidth: 0,
  videoHeight: 0,
  fps: 0,
  videoCodec: '—',
  audioCodec: '—',
  estimatedBandwidthKbps: 0,
  streamBitrateKbps: 0,
  bufferHealthSec: 0,
  liveLatencySec: 0,
  droppedFrames: 0,
  decodedFrames: 0,
  stallCount: 0,
  engineMode: 'idle',
  bitrateHistory: [],
};

function formatResolutionLabel(height: number, fps?: number): string {
  if (!height) return 'Auto';
  const base =
    height >= 2100 ? '4K UHD' : height >= 1400 ? '1440p' : height >= 1000 ? '1080p' : `${height}p`;
  if (fps && fps >= 50) return `${base}${Math.round(fps)}`;
  return base;
}

function getLanguageDisplayName(code: string): string {
  if (!code || code === 'und') return 'Original';
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'language' });
    return dn.of(code) || code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

function wrapWithProxy(url: string): string {
  if (!url || url.startsWith('/') || url.includes('/api/tv/proxy') || url.includes('/api/proxy')) {
    return url;
  }
  return `/api/tv/proxy?url=${encodeURIComponent(url)}`;
}

function isSameOriginOrLocal(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/')) return true;
  try {
    return new URL(url).origin === window.location.origin;
  } catch {
    return false;
  }
}

export function useShakaEngine({
  videoRef,
  channel,
  autoPlay = true,
  muted = false,
  maxResolutionHeight,
  lightweight = false,
}: UseShakaEngineOptions) {
  const playerRef = useRef<shaka.Player | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const stallCounterRef = useRef<{ lastTime: number; stagnantTicks: number; totalStalls: number }>({
    lastTime: -1,
    stagnantTicks: 0,
    totalStalls: 0,
  });
  const loadGenRef = useRef(0);
  const activeSourceIndexRef = useRef(0);
  const forceProxyRef = useRef(false);
  const channelRef = useRef<Channel | null>(channel);
  channelRef.current = channel;

  const [playback, setPlayback] = useState<PlaybackState>(() => ({
    ...INITIAL_PLAYBACK,
    isMuted: muted,
  }));
  const [telemetry, setTelemetry] = useState<PlayerTelemetry>(INITIAL_TELEMETRY);
  const [videoTracks, setVideoTracks] = useState<VideoTrack[]>([]);
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [textTracks, setTextTracks] = useState<TextTrack[]>([]);
  const [selectedTextTrackId, setSelectedTextTrackId] = useState<number | null>(null);

  const syncTracksFromPlayer = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;

    const variants = player.getVariantTracks();
    const abrEnabled = Boolean(player.getConfiguration()?.abr?.enabled);

    // Deduplicate video qualities by height + nearest bandwidth
    const videoByHeight = new Map<number, VideoTrack>();
    for (const v of variants) {
      if (!v.height) continue;
      const existing = videoByHeight.get(v.height);
      const candidate: VideoTrack = {
        id: v.id,
        width: v.width || 0,
        height: v.height,
        bandwidth: v.bandwidth || v.videoBandwidth || 0,
        frameRate: v.frameRate || undefined,
        codecs: v.videoCodec || v.codecs || undefined,
        active: Boolean(v.active),
        label: formatResolutionLabel(v.height, v.frameRate || undefined),
      };
      if (!existing || v.active || candidate.bandwidth > existing.bandwidth) {
        videoByHeight.set(v.height, candidate);
      }
    }
    const sortedVideo = Array.from(videoByHeight.values()).sort((a, b) => b.height - a.height);
    setVideoTracks(sortedVideo);

    // Deduplicate audio languages
    const audioMap = new Map<string, AudioTrack>();
    for (const v of variants) {
      const lang = v.language || 'und';
      const roleKey = (v.roles || []).join(',');
      const key = `${lang}|${roleKey}|${v.channelsCount || 2}`;
      const existing = audioMap.get(key);
      const chLabel =
        v.channelsCount && v.channelsCount >= 6
          ? '5.1'
          : v.channelsCount === 2
            ? 'Stereo'
            : undefined;
      const baseName = v.label || getLanguageDisplayName(lang);
      const label = chLabel ? `${baseName} (${chLabel})` : baseName;
      if (!existing || v.active) {
        audioMap.set(key, {
          id: key,
          language: lang,
          label,
          channelsCount: v.channelsCount || undefined,
          codecs: v.audioCodec || undefined,
          roles: v.roles || [],
          active: Boolean(v.active),
        });
      }
    }
    setAudioTracks(Array.from(audioMap.values()));

    // Text tracks (CC / Subtitles)
    const texts = player.getTextTracks();
    const mappedTexts: TextTrack[] = texts.map((t) => ({
      id: t.id,
      language: t.language || 'und',
      label: t.label || getLanguageDisplayName(t.language || 'und'),
      kind: t.kind || 'subtitles',
      active: Boolean(t.active),
    }));
    setTextTracks(mappedTexts);

    const activeVar = variants.find((v) => v.active);
    const activeRes = activeVar?.height
      ? formatResolutionLabel(activeVar.height, activeVar.frameRate || undefined)
      : 'Auto';

    setPlayback((prev) => ({
      ...prev,
      abrEnabled,
      activeResolutionLabel: abrEnabled ? `Auto · ${activeRes}` : activeRes,
    }));
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  // Load a specific source index for the current channel
  const loadChannelSource = useCallback(
    async (
      ch: Channel,
      sourceIdx: number,
      useProxyOverride: boolean,
      retryAttempt: number,
      generation: number
    ) => {
      const video = videoRef.current;
      if (!video) return;

      ensureShakaPolyfills();
      clearRetryTimer();

      const allSources = [ch.streamUrl, ...(ch.backupUrls || [])].filter(Boolean);
      const targetUrl = allSources[sourceIdx] || ch.streamUrl;
      if (!targetUrl) return;

      activeSourceIndexRef.current = sourceIdx;
      forceProxyRef.current = useProxyOverride;
      stallCounterRef.current = { lastTime: -1, stagnantTicks: 0, totalStalls: 0 };

      setPlayback((prev) => ({
        ...prev,
        status: 'loading',
        errorMessage: null,
        retryAttempt,
        activeSourceIndex: sourceIdx,
        isLive: ch.isLive,
        activeCueText: '',
      }));

      const detectedProto =
        ch.protocol === 'dash' || targetUrl.toLowerCase().includes('.mpd')
          ? 'MPEG-DASH'
          : ch.protocol === 'hls' || targetUrl.toLowerCase().includes('.m3u8')
            ? 'HLS'
            : 'Progressive';

      const drmLabel =
        ch.drm?.system && ch.drm.system !== 'none'
          ? ch.drm.system.toUpperCase()
          : ch.drm?.servers && Object.keys(ch.drm.servers).length > 0
            ? Object.keys(ch.drm.servers)[0]
            : ch.drm?.clearKeys && Object.keys(ch.drm.clearKeys).length > 0
              ? 'ClearKey'
              : 'Clear (Unencrypted)';

      setTelemetry((prev) => ({
        ...prev,
        protocol: detectedProto,
        drmSystem: drmLabel,
        bitrateHistory: [],
      }));

      // Native Safari HLS fallback if browser lacks MSE / Shaka support
      const canUseShaka = Boolean(shakaLib?.Player?.isBrowserSupported?.());
      const canNativeHls = Boolean(video.canPlayType('application/vnd.apple.mpegurl'));

      if (!canUseShaka && canNativeHls) {
        try {
          if (playerRef.current) {
            await playerRef.current.destroy();
            playerRef.current = null;
          }
          const finalUrl = useProxyOverride ? wrapWithProxy(targetUrl) : targetUrl;
          video.src = finalUrl;
          video.muted = muted;
          if (autoPlay) {
            await video.play().catch(() => {
              video.muted = true;
              return video.play().catch(() => {});
            });
          }
          if (generation !== loadGenRef.current) return;
          setTelemetry((prev) => ({ ...prev, engineMode: 'native-hls' }));
          setPlayback((prev) => ({
            ...prev,
            status: video.paused ? 'paused' : 'playing',
            isPlaying: !video.paused,
            isMuted: video.muted,
          }));
        } catch (err) {
          if (generation !== loadGenRef.current) return;
          setPlayback((prev) => ({
            ...prev,
            status: 'error',
            errorMessage: err instanceof Error ? err.message : 'Native HLS playback failed.',
          }));
        }
        return;
      }

      // Shaka Player v5/v4 engine initialization
      try {
        let player = playerRef.current;
        if (!player) {
          player = new shakaLib.Player();
          await player.attach(video);
          playerRef.current = player;

          player.addEventListener('error', (event: Event) => {
            const detail = (event as CustomEvent)?.detail;
            if (!detail) return;
            const code = detail.code as number | undefined;
            const severity = detail.severity as number | undefined;
            // Only handle critical errors (severity 2)
            if (severity === 2 && channelRef.current && generation === loadGenRef.current) {
              // First try Shaka's built-in non-destructive live streaming retry before tearing down!
              if (player && player.retryStreaming(1)) {
                return;
              }
              const currentCh = channelRef.current;
              const sources = [currentCh.streamUrl, ...(currentCh.backupUrls || [])].filter(Boolean);
              const nextProxy = !forceProxyRef.current && !isSameOriginOrLocal(targetUrl);
              if (nextProxy && retryAttempt === 0) {
                void loadChannelSource(currentCh, activeSourceIndexRef.current, true, 1, generation);
                return;
              }
              if (activeSourceIndexRef.current + 1 < sources.length) {
                void loadChannelSource(
                  currentCh,
                  activeSourceIndexRef.current + 1,
                  Boolean(currentCh.useProxy),
                  retryAttempt + 1,
                  generation
                );
                return;
              }
              if (retryAttempt < 3) {
                const backoffMs = Math.min(8000, 900 * Math.pow(2, retryAttempt));
                retryTimerRef.current = window.setTimeout(() => {
                  if (generation === loadGenRef.current && channelRef.current) {
                    void loadChannelSource(
                      channelRef.current,
                      0,
                      forceProxyRef.current,
                      retryAttempt + 1,
                      generation
                    );
                  }
                }, backoffMs);
              } else {
                setPlayback((prev) => ({
                  ...prev,
                  status: 'error',
                  errorMessage: `Stream interrupted (Shaka code ${code ?? 'NETWORK'}). Click Retry or switch server.`,
                }));
              }
            }
          });

          player.addEventListener('adaptation', () => syncTracksFromPlayer());
          player.addEventListener('variantchanged', () => syncTracksFromPlayer());
          player.addEventListener('trackschanged', () => syncTracksFromPlayer());
          player.addEventListener('buffering', (ev: Event) => {
            const buffering = Boolean((ev as CustomEvent & { buffering?: boolean }).buffering);
            setPlayback((prev) => ({
              ...prev,
              status: buffering ? 'buffering' : video.paused ? 'paused' : 'playing',
            }));
          });
        } else {
          await player.unload();
        }

        if (generation !== loadGenRef.current) return;

        // Build Multi-DRM configuration (Widevine, PlayReady, FairPlay, ClearKey)
        const drmServers: Record<string, string> = { ...(ch.drm?.servers || {}) };
        const drmAdvanced: Record<string, Record<string, unknown>> = {};

        if (ch.drm?.advanced) {
          for (const [k, v] of Object.entries(ch.drm.advanced)) {
            drmAdvanced[k] = { ...v };
          }
        }
        if (drmServers['com.widevine.alpha'] && !drmAdvanced['com.widevine.alpha']) {
          drmAdvanced['com.widevine.alpha'] = {
            videoRobustness: 'SW_SECURE_CRYPTO',
            audioRobustness: 'SW_SECURE_CRYPTO',
          };
        }
        if (drmServers['com.microsoft.playready'] && !drmAdvanced['com.microsoft.playready']) {
          drmAdvanced['com.microsoft.playready'] = {
            videoRobustness: 'SW_SECURE_CRYPTO',
            audioRobustness: 'SW_SECURE_CRYPTO',
          };
        }

        // Load FairPlay server certificate if provided
        if (ch.drm?.certificateUri && drmServers['com.apple.fps.1_0']) {
          try {
            const certRes = await fetch(ch.drm.certificateUri);
            if (certRes.ok) {
              const certBuf = await certRes.arrayBuffer();
              drmAdvanced['com.apple.fps.1_0'] = {
                ...(drmAdvanced['com.apple.fps.1_0'] || {}),
                serverCertificate: new Uint8Array(certBuf),
              };
            }
          } catch {
            // Certificate fetch optional
          }
        }

        player.configure({
          streaming: {
            rebufferingGoal: lightweight ? 1.5 : 1.2,
            bufferingGoal: lightweight ? 12 : 16,
            bufferBehind: lightweight ? 15 : 25,
            lowLatencyMode: false,
            ignoreTextStreamFailures: true,
            inaccurateManifestTolerance: 2.0,
            gapDetectionThreshold: 0.8,
            stallEnabled: true,
            stallThreshold: 1.5,
            stallSkip: 0.35,
            safeSeekOffset: 3,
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
            defaultBandwidthEstimate: lightweight ? 1_200_000 : 3_500_000,
            switchInterval: 4,
            restrictions: {
              maxHeight: maxResolutionHeight || Infinity,
            },
          },
          drm: {
            servers: drmServers,
            clearKeys: ch.drm?.clearKeys || {},
            advanced: drmAdvanced,
            retryParameters: {
              maxAttempts: 3,
              baseDelay: 600,
              backoffFactor: 2,
              fuzzFactor: 0.2,
              timeout: 12000,
            },
          },
        });

        // Register Networking Engine Request Filter (Custom Auth Headers + CORS Proxy routing)
        const netEngine = player.getNetworkingEngine();
        if (netEngine) {
          netEngine.clearAllRequestFilters();
          netEngine.registerRequestFilter((_type, request) => {
            if (ch.headers) {
              for (const [headerName, headerVal] of Object.entries(ch.headers)) {
                if (!headerVal) continue;
                const lower = headerName.toLowerCase();
                // Browsers block forbidden headers like User-Agent / Referer on direct XHR
                if (lower !== 'user-agent' && lower !== 'referer') {
                  request.headers[headerName] = headerVal;
                }
              }
            }

            if (useProxyOverride && request.uris?.length) {
              request.uris = request.uris.map((u) => {
                if (!u || isSameOriginOrLocal(u)) return u;
                return wrapWithProxy(u);
              });
            }
          });
        }

        // Clear default text track so user opts in cleanly with our custom-styled caption layer
        player.selectTextTrack(null);

        const manifestUrl = useProxyOverride ? wrapWithProxy(targetUrl) : targetUrl;
        await player.load(manifestUrl);

        if (generation !== loadGenRef.current) return;

        syncTracksFromPlayer();
        setTelemetry((prev) => ({ ...prev, engineMode: 'shaka' }));

        video.muted = muted;
        if (autoPlay) {
          try {
            await video.play();
          } catch {
            // Autoplay blocked with audio — retry muted so video immediately starts playing
            video.muted = true;
            setPlayback((prev) => ({ ...prev, isMuted: true }));
            await video.play().catch(() => {});
          }
        }

        setPlayback((prev) => ({
          ...prev,
          status: video.paused ? 'paused' : 'playing',
          isPlaying: !video.paused,
          isMuted: video.muted,
          isLive: player!.isLive() || ch.isLive,
          errorMessage: null,
        }));
      } catch (err) {
        if (generation !== loadGenRef.current) return;

        const sources = [ch.streamUrl, ...(ch.backupUrls || [])].filter(Boolean);
        // 1. If direct CORS failed, automatically retry same source via `/api/tv/proxy`
        if (!useProxyOverride && !isSameOriginOrLocal(targetUrl)) {
          void loadChannelSource(ch, sourceIdx, true, retryAttempt + 1, generation);
          return;
        }
        // 2. Try next backup server URL
        if (sourceIdx + 1 < sources.length) {
          void loadChannelSource(ch, sourceIdx + 1, Boolean(ch.useProxy), retryAttempt + 1, generation);
          return;
        }
        // 3. Safari native HLS fallback if supported
        if (canNativeHls && targetUrl.toLowerCase().includes('.m3u8')) {
          try {
            video.src = useProxyOverride ? wrapWithProxy(targetUrl) : targetUrl;
            video.muted = muted;
            await video.play().catch(() => {});
            setTelemetry((prev) => ({ ...prev, engineMode: 'native-hls' }));
            setPlayback((prev) => ({
              ...prev,
              status: video.paused ? 'paused' : 'playing',
              isPlaying: !video.paused,
              errorMessage: null,
            }));
            return;
          } catch {
            // Fall through to retry/error
          }
        }
        // 4. Exponential backoff retry
        if (retryAttempt < 2) {
          const delay = 1000 * Math.pow(2, retryAttempt);
          retryTimerRef.current = window.setTimeout(() => {
            if (generation === loadGenRef.current && channelRef.current) {
              void loadChannelSource(channelRef.current, 0, true, retryAttempt + 1, generation);
            }
          }, delay);
          return;
        }

        const msg =
          err && typeof err === 'object' && 'code' in err
            ? `Stream failed to load (Code ${(err as { code: number }).code}). Try switching server or channel.`
            : err instanceof Error
              ? err.message
              : 'Unable to load stream.';
        setPlayback((prev) => ({
          ...prev,
          status: 'error',
          isPlaying: false,
          errorMessage: msg,
        }));
      }
    },
    [autoPlay, clearRetryTimer, lightweight, maxResolutionHeight, muted, syncTracksFromPlayer, videoRef]
  );

  // Trigger channel load when channel changes
  useEffect(() => {
    if (!channel) return;
    loadGenRef.current += 1;
    const gen = loadGenRef.current;
    void loadChannelSource(channel, 0, Boolean(channel.useProxy), 0, gen);
    return () => {
      clearRetryTimer();
    };
  }, [channel?.id, channel?.streamUrl, loadChannelSource, clearRetryTimer]);

  // Dynamically update maxResolutionHeight (critical for Multi-View focus bandwidth scaling)
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    player.configure({
      abr: {
        restrictions: {
          maxHeight: maxResolutionHeight || Infinity,
        },
      },
    });
  }, [maxResolutionHeight]);

  // Sync muted prop for Multi-View audio focus
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    setPlayback((prev) => ({ ...prev, isMuted: muted }));
  }, [muted, videoRef]);

  // Video element events + WebVTT cue tracking
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => setPlayback((p) => ({ ...p, isPlaying: true, status: 'playing' }));
    const onPause = () =>
      setPlayback((p) => ({ ...p, isPlaying: false, status: p.status === 'error' ? 'error' : 'paused' }));
    const onWaiting = () => setPlayback((p) => ({ ...p, status: 'buffering' }));
    const onPlaying = () => setPlayback((p) => ({ ...p, isPlaying: true, status: 'playing', errorMessage: null }));
    const onVolumeChange = () =>
      setPlayback((p) => ({ ...p, volume: video.volume, isMuted: video.muted }));
    const onRateChange = () => setPlayback((p) => ({ ...p, playbackRate: video.playbackRate }));

    const handleCueChange = () => {
      if (selectedTextTrackId === null) {
        setPlayback((p) => (p.activeCueText ? { ...p, activeCueText: '' } : p));
        return;
      }
      let cueText = '';
      for (let i = 0; i < video.textTracks.length; i += 1) {
        const tt = video.textTracks[i];
        if (tt.mode === 'hidden' || tt.mode === 'showing') {
          const active = tt.activeCues;
          if (active && active.length > 0) {
            const parts: string[] = [];
            for (let j = 0; j < active.length; j += 1) {
              const cue = active[j] as VTTCue;
              if (cue?.text) parts.push(cue.text);
            }
            cueText = parts.join('\n');
            break;
          }
        }
      }
      setPlayback((p) => (p.activeCueText === cueText ? p : { ...p, activeCueText: cueText }));
    };

    const bindTextTrackListeners = () => {
      for (let i = 0; i < video.textTracks.length; i += 1) {
        const tt = video.textTracks[i];
        tt.oncuechange = handleCueChange;
      }
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('volumechange', onVolumeChange);
    video.addEventListener('ratechange', onRateChange);
    video.textTracks.addEventListener('addtrack', bindTextTrackListeners);
    bindTextTrackListeners();

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('volumechange', onVolumeChange);
      video.removeEventListener('ratechange', onRateChange);
      video.textTracks.removeEventListener('addtrack', bindTextTrackListeners);
    };
  }, [videoRef, selectedTextTrackId]);

  // 1-second DVR timeline, stall watchdog (>4s freeze recovery), and Engineering Telemetry loop
  useEffect(() => {
    const intervalMs = lightweight ? 1500 : 1000;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const player = playerRef.current;
      if (!video) return;

      const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;

      let seekStart = 0;
      let seekEnd = duration;
      let isLive = Boolean(channelRef.current?.isLive);

      if (player) {
        try {
          const range = player.seekRange();
          seekStart = Number.isFinite(range.start) ? range.start : 0;
          seekEnd = Number.isFinite(range.end) ? range.end : duration;
          isLive = player.isLive();
        } catch {
          // ignore if unloading
        }
      }

      const liveOffsetSec = isLive && seekEnd > 0 ? Math.min(0, currentTime - seekEnd) : 0;
      const isAtLiveEdge = !isLive || Math.abs(liveOffsetSec) <= 8;

      // Stall Watchdog: detect >4s frozen playhead while supposedly playing
      if (!video.paused && !video.ended && video.readyState >= 2) {
        if (Math.abs(currentTime - stallCounterRef.current.lastTime) < 0.05) {
          stallCounterRef.current.stagnantTicks += 1;
          if (stallCounterRef.current.stagnantTicks >= 4) {
            stallCounterRef.current.stagnantTicks = 0;
            stallCounterRef.current.totalStalls += 1;
            // Self-heal: nudge past gap or snap near live edge
            try {
              if (isLive && seekEnd > 2) {
                video.currentTime = Math.max(seekStart, seekEnd - 2);
              } else if (seekEnd > currentTime + 0.5) {
                video.currentTime = currentTime + 0.35;
              }
            } catch {
              // ignore seek exceptions
            }
          }
        } else {
          stallCounterRef.current.stagnantTicks = 0;
          stallCounterRef.current.lastTime = currentTime;
        }
      }

      setPlayback((prev) => ({
        ...prev,
        currentTime,
        duration: seekEnd > 0 ? seekEnd : duration,
        seekRangeStart: seekStart,
        seekRangeEnd: seekEnd,
        isLive,
        liveOffsetSec,
        isAtLiveEdge,
      }));

      // Telemetry collection (Stats for Nerds)
      if (!lightweight) {
        let bufferAhead = 0;
        try {
          for (let i = 0; i < video.buffered.length; i += 1) {
            if (video.buffered.start(i) <= currentTime + 0.5 && video.buffered.end(i) >= currentTime) {
              bufferAhead = Math.max(0, video.buffered.end(i) - currentTime);
              break;
            }
          }
        } catch {
          bufferAhead = 0;
        }

        const stats = player ? player.getStats() : null;
        const activeVariant = player ? player.getVariantTracks().find((v) => v.active) : null;
        const estKbps = Math.round(((stats?.estimatedBandwidth || 0) as number) / 1000);
        const streamKbps = Math.round(((stats?.streamBandwidth || activeVariant?.bandwidth || 0) as number) / 1000);
        const qMetrics =
          typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null;

        setTelemetry((prev) => {
          const nextHistory = [...prev.bitrateHistory, streamKbps || estKbps].slice(-30);
          return {
            ...prev,
            viewportWidth: Math.round(video.clientWidth),
            viewportHeight: Math.round(video.clientHeight),
            videoWidth: stats?.width || video.videoWidth || 0,
            videoHeight: stats?.height || video.videoHeight || 0,
            fps: Math.round(activeVariant?.frameRate || 30),
            videoCodec: activeVariant?.videoCodec || prev.videoCodec,
            audioCodec: activeVariant?.audioCodec || prev.audioCodec,
            estimatedBandwidthKbps: estKbps,
            streamBitrateKbps: streamKbps,
            bufferHealthSec: Number(bufferAhead.toFixed(1)),
            liveLatencySec: Number(((stats?.liveLatency || Math.abs(liveOffsetSec)) as number).toFixed(1)),
            droppedFrames: stats?.droppedFrames ?? qMetrics?.droppedVideoFrames ?? 0,
            decodedFrames: stats?.decodedFrames ?? qMetrics?.totalVideoFrames ?? 0,
            stallCount: stallCounterRef.current.totalStalls,
            bitrateHistory: nextHistory,
          };
        });
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [lightweight, videoRef]);

  // Destroy Shaka instance cleanly on unmount
  useEffect(() => {
    return () => {
      clearRetryTimer();
      const player = playerRef.current;
      playerRef.current = null;
      if (player) {
        void player.destroy().catch(() => {});
      }
    };
  }, [clearRetryTimer]);

  // Imperative Player Controls
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [videoRef]);

  const setVolume = useCallback(
    (vol: number) => {
      const video = videoRef.current;
      if (!video) return;
      const clamped = Math.max(0, Math.min(1, vol));
      video.volume = clamped;
      if (clamped > 0 && video.muted) {
        video.muted = false;
      }
      setPlayback((p) => ({ ...p, volume: clamped, isMuted: video.muted }));
    },
    [videoRef]
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setPlayback((p) => ({ ...p, isMuted: video.muted }));
  }, [videoRef]);

  const seekTo = useCallback(
    (timeSec: number) => {
      const video = videoRef.current;
      if (!video) return;
      const clamped = Math.max(
        playback.seekRangeStart,
        Math.min(playback.seekRangeEnd || video.duration || timeSec, timeSec)
      );
      if (Number.isFinite(clamped)) {
        video.currentTime = clamped;
      }
    },
    [playback.seekRangeEnd, playback.seekRangeStart, videoRef]
  );

  const seekRelative = useCallback(
    (deltaSec: number) => {
      const video = videoRef.current;
      if (!video) return;
      seekTo(video.currentTime + deltaSec);
    },
    [seekTo, videoRef]
  );

  const seekToLiveEdge = useCallback(() => {
    const video = videoRef.current;
    const player = playerRef.current;
    if (!video) return;
    if (player) {
      const range = player.seekRange();
      if (Number.isFinite(range.end) && range.end > 0) {
        video.currentTime = Math.max(range.start, range.end - 1.5);
        void video.play().catch(() => {});
        return;
      }
    }
    if (Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = Math.max(0, video.duration - 1.5);
    }
  }, [videoRef]);

  const instantReplay15s = useCallback(() => {
    seekRelative(-15);
  }, [seekRelative]);

  const selectVideoTrack = useCallback(
    (trackId: number | 'auto') => {
      const player = playerRef.current;
      if (!player) return;
      if (trackId === 'auto') {
        player.configure({ abr: { enabled: true } });
        syncTracksFromPlayer();
        return;
      }
      const target = player.getVariantTracks().find((v) => v.id === trackId);
      if (target) {
        player.configure({ abr: { enabled: false } });
        player.selectVariantTrack(target, true);
        syncTracksFromPlayer();
      }
    },
    [syncTracksFromPlayer]
  );

  const selectAudioTrack = useCallback(
    (language: string, roles?: string[]) => {
      const player = playerRef.current;
      if (!player) return;
      const role = roles && roles.length > 0 ? roles[0] : undefined;
      const audioCandidates = player.getAudioTracks();
      const matched =
        audioCandidates.find(
          (a) =>
            a.language === language &&
            (!role || (a.roles && a.roles.includes(role)))
        ) || audioCandidates.find((a) => a.language === language);

      if (matched) {
        player.selectAudioTrack(matched);
      } else {
        player.configure({ preferredAudio: [{ language, role: role || '' }] });
      }
      syncTracksFromPlayer();
    },
    [syncTracksFromPlayer]
  );

  const selectTextTrack = useCallback(
    (trackId: number | null) => {
      const player = playerRef.current;
      const video = videoRef.current;
      setSelectedTextTrackId(trackId);
      if (!player || !video) return;
      if (trackId === null) {
        player.selectTextTrack(null);
        for (let i = 0; i < video.textTracks.length; i += 1) {
          video.textTracks[i].mode = 'disabled';
        }
        setPlayback((p) => ({ ...p, activeCueText: '' }));
        syncTracksFromPlayer();
        return;
      }
      const target = player.getTextTracks().find((t) => t.id === trackId);
      if (target) {
        player.selectTextTrack(target);
        // Expose cues via 'hidden' mode so our custom-styled caption layer renders without duplicate native captions
        for (let i = 0; i < video.textTracks.length; i += 1) {
          const tt = video.textTracks[i];
          tt.mode = tt.language === target.language ? 'hidden' : 'disabled';
        }
        syncTracksFromPlayer();
      }
    },
    [syncTracksFromPlayer, videoRef]
  );

  const setPlaybackRate = useCallback(
    (rate: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.playbackRate = rate;
      setPlayback((p) => ({ ...p, playbackRate: rate }));
    },
    [videoRef]
  );

  const retryPlayback = useCallback(() => {
    const ch = channelRef.current;
    if (!ch) return;
    loadGenRef.current += 1;
    void loadChannelSource(ch, activeSourceIndexRef.current, forceProxyRef.current, 0, loadGenRef.current);
  }, [loadChannelSource]);

  const switchServerSource = useCallback(
    (sourceIdx: number, useProxyOverride?: boolean) => {
      const ch = channelRef.current;
      if (!ch) return;
      loadGenRef.current += 1;
      void loadChannelSource(
        ch,
        sourceIdx,
        useProxyOverride ?? forceProxyRef.current,
        0,
        loadGenRef.current
      );
    },
    [loadChannelSource]
  );

  return {
    playback,
    telemetry,
    videoTracks,
    audioTracks,
    textTracks,
    selectedTextTrackId,
    togglePlay,
    setVolume,
    toggleMute,
    seekTo,
    seekRelative,
    seekToLiveEdge,
    instantReplay15s,
    selectVideoTrack,
    selectAudioTrack,
    selectTextTrack,
    setPlaybackRate,
    retryPlayback,
    switchServerSource,
  };
}
