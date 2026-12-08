import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Columns2, LayoutGrid, Maximize2, Volume2, VolumeX } from 'lucide-react';
import type { TvChannel } from '../../types';

interface MultiViewSlotProps {
  channel: TvChannel | null;
  allChannels: TvChannel[];
  isAudioFocused: boolean;
  onFocusAudio: () => void;
  onSelectChannel: (ch: TvChannel) => void;
  onPromoteMain: (ch: TvChannel) => void;
}

const MultiViewSlot: React.FC<MultiViewSlotProps> = ({
  channel,
  allChannels,
  isAudioFocused,
  onFocusAudio,
  onSelectChannel,
  onPromoteMain,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel) return;
    setErr(false);
    const src = channel.stream_url.startsWith('http://') ? channel.proxy_url : channel.stream_url;
    let hls: Hls | null = null;
    if (Hls.isSupported() && channel.stream_type !== 'youtube' && channel.stream_type !== 'twitch') {
      hls = new Hls({ maxBufferLength: 18, lowLatencyMode: false });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        void video.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          if (src !== channel.proxy_url) {
            hls?.loadSource(channel.proxy_url);
          } else {
            setErr(true);
          }
        }
      });
    } else {
      video.src = src;
      void video.play().catch(() => {});
    }
    return () => {
      hls?.destroy();
    };
  }, [channel]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = !isAudioFocused;
    }
  }, [isAudioFocused]);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border bg-black transition ${
        isAudioFocused ? 'border-[#22C55E] ring-2 ring-[#22C55E]/30' : 'border-white/10'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#111827] px-2.5 py-1.5 text-xs">
        <select
          value={channel?.id || ''}
          onChange={(e) => {
            const found = allChannels.find((c) => c.id === e.target.value);
            if (found) onSelectChannel(found);
          }}
          className="max-w-[180px] truncate rounded bg-[#1E293B] px-2 py-1 text-[11px] font-bold text-white"
        >
          {allChannels.slice(0, 40).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onFocusAudio}
            title="Switch Audio Focus to this Screen"
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-bold ${
              isAudioFocused ? 'bg-[#22C55E] text-[#052e16]' : 'bg-[#1E293B] text-slate-300 hover:text-white'
            }`}
          >
            {isAudioFocused ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
            {isAudioFocused ? 'Audio ON' : 'Focus'}
          </button>
          {channel && (
            <button
              type="button"
              onClick={() => onPromoteMain(channel)}
              title="Open on Main Stage"
              className="rounded bg-[#1E293B] p-1 text-slate-300 hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="relative aspect-video w-full bg-black" onClick={onFocusAudio}>
        <video ref={videoRef} playsInline muted={!isAudioFocused} className="h-full w-full object-contain" />
        {err && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-4 text-center text-xs text-slate-300">
            Stream source unavailable for simultaneous Multi-View. Choose another channel above.
          </div>
        )}
      </div>
    </div>
  );
};

interface MultiViewGridProps {
  channels: TvChannel[];
  onPromoteMain: (ch: TvChannel) => void;
}

export const MultiViewGrid: React.FC<MultiViewGridProps> = ({ channels, onPromoteMain }) => {
  const [layout, setLayout] = useState<'2x2' | 'pbp'>('2x2');
  const [audioSlot, setAudioSlot] = useState(0);
  const [slots, setSlots] = useState<Array<TvChannel | null>>([]);

  useEffect(() => {
    if (channels.length > 0 && slots.length === 0) {
      setSlots([channels[0] || null, channels[1] || channels[0] || null, channels[2] || channels[0] || null, channels[3] || channels[0] || null]);
    }
  }, [channels, slots.length]);

  const activeSlots = layout === 'pbp' ? slots.slice(0, 2) : slots.slice(0, 4);

  return (
    <div className="bento-tile space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-base font-extrabold">Multi-View Broadcast Wall (2×2 &amp; Picture-by-Picture)</h2>
          <p className="text-xs text-muted-foreground">
            Watch up to 4 live matches simultaneously — click any feed to switch Audio Focus instantly.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLayout('pbp')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
              layout === 'pbp' ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" /> 2-Screen PBP
          </button>
          <button
            type="button"
            onClick={() => setLayout('2x2')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
              layout === '2x2' ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" /> 4-Screen 2×2
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {activeSlots.map((ch, idx) => (
          <MultiViewSlot
            key={idx}
            channel={ch}
            allChannels={channels}
            isAudioFocused={audioSlot === idx}
            onFocusAudio={() => setAudioSlot(idx)}
            onSelectChannel={(next) =>
              setSlots((prev) => {
                const copy = [...prev];
                copy[idx] = next;
                return copy;
              })
            }
            onPromoteMain={onPromoteMain}
          />
        ))}
      </div>
    </div>
  );
};
