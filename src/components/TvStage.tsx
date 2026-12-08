import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Info,
  MonitorPlay,
  PictureInPicture2,
  RefreshCw,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { TvChannel } from '../types';

interface TvStageProps {
  fallbackChannels?: TvChannel[];
}

export const TvStage: React.FC<TvStageProps> = ({ fallbackChannels = [] }) => {
  const {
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
  } = useTvPlayer();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const [probeStatus, setProbeStatus] = useState<'idle' | 'checking' | 'live' | 'offline'>('idle');
  const [showAdvancedInfo, setShowAdvancedInfo] = useState(false);

  useEffect(() => {
    attachInlineContainer(hostRef.current);
    return () => attachInlineContainer(null);
  }, [attachInlineContainer]);

  useEffect(() => {
    setProbeStatus('idle');
    setShowAdvancedInfo(false);
  }, [activeChannel?.id]);

  const checkHealth = async () => {
    if (!activeChannel) return;
    setProbeStatus('checking');
    try {
      const res = await fetch(`/api/tv/check/${activeChannel.id}`, { method: 'POST' });
      const data = await res.json();
      setProbeStatus(data.channel?.status === 'live' ? 'live' : 'offline');
    } catch {
      setProbeStatus('offline');
    }
  };

  if (!activeChannel) {
    return (
      <div className="relative grid aspect-video place-items-center overflow-hidden rounded-2xl border border-white/10 bg-black px-6 text-center">
        <img
          src="/src/assets/images/tv_stage_poster_1796680164316.jpg"
          alt="GoalLive TV broadcast screen"
          className="absolute inset-0 h-full w-full object-cover opacity-40"
        />
        <div className="tv-glow" aria-hidden="true" />
        <div className="relative z-10">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-primary/40 bg-primary/15">
            <MonitorPlay className="h-6 w-6 text-primary" />
          </span>
          <p className="mt-3 font-heading text-base font-bold text-white">Your screen is ready</p>
          <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-white/75">
            Tap any sports or public TV channel below and the best verified stream starts automatically.
          </p>
        </div>
      </div>
    );
  }

  const connectionTone =
    connectionStatus === 'Excellent Connection' || connectionStatus === 'Good Connection'
      ? 'text-emerald-400'
      : connectionStatus === 'Backup Source Active'
      ? 'text-primary'
      : connectionStatus === 'All Sources Unavailable'
      ? 'text-live'
      : 'text-amber-300';

  const bitrateMbps = activeSourceInfo?.bandwidthBps
    ? `${(activeSourceInfo.bandwidthBps / 1_000_000).toFixed(2)} Mbps`
    : 'Adaptive';

  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
        {mode === 'mini' && (
          <button
            type="button"
            onClick={() => setMode('inline')}
            className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/80 px-6 text-center"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-primary">
              <PictureInPicture2 className="h-4 w-4" />
              Playing in mini-player
            </span>
            <span className="text-xs text-white/75">Tap to bring {activeChannel.name} back to main stage</span>
          </button>
        )}
      </div>

      {/* Stage Control Bar */}
      <div className="bento-tile flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded bg-live/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-live">
              <span className="h-1.5 w-1.5 rounded-full bg-live live-dot" />
              LIVE
            </span>
            <h2 className="truncate font-heading text-sm font-bold sm:text-base">{activeChannel.name}</h2>
            <span className={`text-[11px] font-semibold ${connectionTone}`}>· {connectionStatus}</span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {[activeChannel.category, activeChannel.group, activeChannel.country].filter(Boolean).join(' · ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleMute}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/50"
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            {isMuted ? 'Unmute' : 'Audio'}
          </button>
          <button
            type="button"
            onClick={() => setShowAdvancedInfo((v) => !v)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
              showAdvancedInfo
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-surface-2 hover:border-primary/50'
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            <span>Stream Info</span>
            {showAdvancedInfo ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setMode(mode === 'mini' ? 'inline' : 'mini')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/50"
          >
            <PictureInPicture2 className="h-3.5 w-3.5" />
            {mode === 'mini' ? 'Stage View' : 'Mini Player'}
          </button>
          <button
            type="button"
            onClick={stopChannel}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-destructive/15 px-3 text-xs font-semibold text-destructive hover:bg-destructive/25"
          >
            <X className="h-3.5 w-3.5" />
            Stop
          </button>
        </div>
      </div>

      {/* Optional Advanced Stream Source Information */}
      {showAdvancedInfo && (
        <div className="bento-tile space-y-3 border-border/80 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
            <div className="font-heading text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              Advanced Stream Source Information
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={retryWithProxy}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 text-[11px] font-semibold hover:border-primary/50"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                {useProxy ? 'Switch Direct' : 'Use Proxy'}
              </button>
              <button
                type="button"
                onClick={checkHealth}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-border bg-surface-2 px-2.5 text-[11px] font-semibold hover:border-primary/50"
              >
                <Activity className="h-3.5 w-3.5" />
                {probeStatus === 'checking'
                  ? 'Checking...'
                  : probeStatus === 'live'
                  ? 'Verified Online'
                  : probeStatus === 'offline'
                  ? 'Probe Failed'
                  : 'Verify Stream'}
              </button>
              {(activeSourceInfo?.totalSources || 1) > 1 && (
                <button
                  type="button"
                  onClick={switchToNextSource}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-primary/15 px-2.5 text-[11px] font-bold text-primary hover:bg-primary hover:text-primary-foreground"
                >
                  <RefreshCw className="h-3 w-3" />
                  Switch Backup Source
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <div className="text-[11px] text-muted-foreground">Active Source</div>
              <div className="mt-0.5 font-heading font-bold tabular-nums">
                {activeSourceInfo ? `${activeSourceInfo.sourceNumber} of ${activeSourceInfo.totalSources}` : '1 of 1'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Connection</div>
              <div className={`mt-0.5 font-heading font-bold ${connectionTone}`}>{connectionStatus}</div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Quality / Bitrate</div>
              <div className="mt-0.5 font-heading font-bold tabular-nums">
                {activeSourceInfo?.quality || 'Auto'} · {bitrateMbps}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Status</div>
              <div className="mt-0.5 font-heading font-bold">
                {isPlaying ? 'Playing' : errorMsg ? 'Unavailable' : 'Connecting'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Protocol</div>
              <div className="mt-0.5 font-mono text-[11px] uppercase">
                {activeSourceInfo?.protocol || activeChannel.stream_type} ({useProxy ? 'Proxy' : 'Direct'})
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Connection Latency</div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums">
                {activeSourceInfo?.latencyMs !== null && activeSourceInfo?.latencyMs !== undefined
                  ? `${activeSourceInfo.latencyMs} ms`
                  : 'Measured on play'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Source Health Score</div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums">
                {activeSourceInfo ? `${activeSourceInfo.healthScore}/100` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Last Health Check</div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums">
                {activeSourceInfo?.lastCheckedAt
                  ? new Date(activeSourceInfo.lastCheckedAt).toLocaleTimeString()
                  : 'Live verified'}
              </div>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="bento-tile flex flex-wrap items-center justify-between gap-3 border-live/40 bg-live/10 px-4 py-3 text-xs">
          <span className="text-foreground">{errorMsg}</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={retryPlaybackSession}
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 font-bold text-primary-foreground"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
            <button
              type="button"
              onClick={retryWithProxy}
              className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 font-semibold hover:text-primary"
            >
              Toggle Proxy
            </button>
            {fallbackChannels.find((c) => c.id !== activeChannel.id) && (
              <button
                type="button"
                onClick={() => {
                  const next = fallbackChannels.find((c) => c.id !== activeChannel.id);
                  if (next) playChannel(next);
                }}
                className="rounded-lg border border-border bg-surface-2 px-3 py-1.5 font-semibold hover:border-primary/50"
              >
                Switch Channel
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
