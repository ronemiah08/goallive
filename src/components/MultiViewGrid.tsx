import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Columns2,
  Grid2x2,
  Loader2,
  Maximize2,
  RefreshCw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useShakaEngine } from '../hooks/useShakaEngine';
import type { Channel, MultiViewLayout } from '../types/streaming';

interface MultiViewTileProps {
  tileIndex: number;
  channel: Channel;
  allChannels: Channel[];
  isAudioFocused: boolean;
  onFocusAudio: () => void;
  onChangeChannel: (ch: Channel) => void;
  onSwapToMain: (ch: Channel) => void;
}

const MultiViewTile: React.FC<MultiViewTileProps> = ({
  tileIndex,
  channel,
  allChannels,
  isAudioFocused,
  onFocusAudio,
  onChangeChannel,
  onSwapToMain,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Smart Bandwidth Scaling: cap unfocused tiles at 480p, allow full 1080p/4K on audio-focused tile
  const { playback, retryPlayback } = useShakaEngine({
    videoRef,
    channel,
    autoPlay: true,
    muted: !isAudioFocused,
    maxResolutionHeight: isAudioFocused ? undefined : 480,
    lightweight: !isAudioFocused,
  });

  return (
    <div
      data-tv-focusable="true"
      tabIndex={0}
      onClick={onFocusAudio}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onFocusAudio();
        }
      }}
      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border-2 bg-[#0B1220] transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
        isAudioFocused
          ? 'border-[#22C55E] shadow-[0_0_28px_rgba(34,197,94,0.22)]'
          : 'border-white/10 hover:border-white/25'
      }`}
    >
      <video
        ref={videoRef}
        playsInline
        crossOrigin="anonymous"
        className="h-full w-full bg-black object-contain"
      />

      {/* Buffering / Error indicator */}
      {(playback.status === 'loading' || playback.status === 'buffering') && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
          <Loader2 className="h-6 w-6 animate-spin text-[#3B82F6]" />
        </div>
      )}

      {playback.status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0B1220]/85 p-3 text-center">
          <p className="text-xs font-semibold text-slate-300">Feed interrupted</p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              retryPlayback();
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-3 text-xs font-bold text-[#052E16]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Top Tile Overlay: Channel Identity + Audio Focus */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-[#0B1220]/90 to-transparent p-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex h-2 w-2 shrink-0 rounded-full ${
              isAudioFocused ? 'animate-pulse bg-[#22C55E]' : 'bg-slate-400'
            }`}
          />
          <span className="font-mono text-[11px] font-bold text-[#3B82F6] tabular-nums">
            {channel.number}
          </span>
          <span className="truncate text-xs font-bold text-white">{channel.name}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="hidden rounded-md bg-[#111B2E]/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300 sm:inline">
            {isAudioFocused ? playback.activeResolutionLabel : '≤480p Eco'}
          </span>
          <span
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${
              isAudioFocused
                ? 'bg-[#22C55E] text-[#052E16]'
                : 'bg-[#111B2E]/85 text-slate-400'
            }`}
            title={isAudioFocused ? 'Audio Active' : 'Click tile to route audio'}
          >
            {isAudioFocused ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </span>
        </div>
      </div>

      {/* Bottom Tile Action Bar: Channel Picker + Swap to Main */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-[#0B1220]/95 to-transparent p-2.5 opacity-100 transition md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
      >
        <select
          aria-label={`Select channel for screen ${tileIndex + 1}`}
          value={channel.id}
          onChange={(e) => {
            const next = allChannels.find((c) => c.id === e.target.value);
            if (next) onChangeChannel(next);
          }}
          className="min-h-[36px] max-w-[65%] truncate rounded-xl border border-white/12 bg-[#111B2E]/95 px-2.5 text-xs font-semibold text-white focus:border-[#3B82F6] focus:outline-none"
        >
          {allChannels.slice(0, 60).map((c) => (
            <option key={c.id} value={c.id}>
              {c.number} · {c.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          data-tv-focusable="true"
          onClick={() => onSwapToMain(channel)}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-[#3B82F6] px-3 text-xs font-bold text-white transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>Swap to Main</span>
        </button>
      </div>
    </div>
  );
};

interface MultiViewGridProps {
  layout: MultiViewLayout;
  channels: Channel[];
  tileChannelIds: string[];
  focusedTileIndex: number;
  onLayoutChange: (layout: MultiViewLayout) => void;
  onTileChannelChange: (tileIdx: number, channel: Channel) => void;
  onFocusTile: (tileIdx: number) => void;
  onSwapToMain: (channel: Channel) => void;
}

export const MultiViewGrid: React.FC<MultiViewGridProps> = ({
  layout,
  channels,
  tileChannelIds,
  focusedTileIndex,
  onLayoutChange,
  onTileChannelChange,
  onFocusTile,
  onSwapToMain,
}) => {
  const tileCount = layout === '2x2' ? 4 : 2;

  const resolvedTiles = Array.from({ length: tileCount }, (_, idx) => {
    const id = tileChannelIds[idx];
    return channels.find((c) => c.id === id) || channels[idx % Math.max(1, channels.length)];
  }).filter(Boolean);

  // Ensure focused index stays in bounds when switching 2x2 -> 2x1
  useEffect(() => {
    if (focusedTileIndex >= tileCount) {
      onFocusTile(0);
    }
  }, [focusedTileIndex, onFocusTile, tileCount]);

  return (
    <div className="flex h-full w-full flex-col bg-[#0B1220] p-2.5 md:p-4">
      {/* Multi-View Header Bar */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#111B2E]/90 px-3.5 py-2 backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => onLayoutChange('1x1')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#172338] px-3 text-xs font-bold text-white hover:bg-[#1E2E49] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
          >
            <ArrowLeft className="h-4 w-4 text-[#3B82F6]" />
            Single View
          </button>
          <div>
            <h2 className="text-sm font-bold text-white">Multi-View Broadcast Wall</h2>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Tap any screen to route full HD/4K audio · Unfocused tiles auto-cap at 480p
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: '1x1', label: '1×1', icon: Square },
              { id: '2x1', label: '2×1', icon: Columns2 },
              { id: '2x2', label: '2×2', icon: Grid2x2 },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-tv-focusable="true"
              onClick={() => onLayoutChange(opt.id)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6] ${
                layout === opt.id
                  ? 'bg-[#22C55E] text-[#052E16]'
                  : 'bg-[#172338] text-slate-300 hover:text-white'
              }`}
            >
              <opt.icon className="h-4 w-4" />
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Multi-Screen Tile Grid */}
      <div
        className={`grid min-h-0 flex-1 gap-2.5 md:gap-3 ${
          layout === '2x2'
            ? 'grid-cols-1 sm:grid-cols-2 grid-rows-4 sm:grid-rows-2'
            : 'grid-cols-1 md:grid-cols-2'
        }`}
      >
        {resolvedTiles.map((ch, idx) => (
          <MultiViewTile
            key={`${idx}-${ch.id}`}
            tileIndex={idx}
            channel={ch}
            allChannels={channels}
            isAudioFocused={focusedTileIndex === idx}
            onFocusAudio={() => onFocusTile(idx)}
            onChangeChannel={(next) => onTileChannelChange(idx, next)}
            onSwapToMain={onSwapToMain}
          />
        ))}
      </div>
    </div>
  );
};
