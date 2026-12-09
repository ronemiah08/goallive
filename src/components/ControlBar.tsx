import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Cast,
  Captions,
  FastForward,
  Gauge,
  Grid2x2,
  LayoutList,
  Lock,
  Maximize,
  Maximize2,
  Minimize,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Server,
  Settings,
  Sliders,
  Sparkles,
  Tv,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getProgramContext } from '../data/demoStreams';
import type {
  AspectFillMode,
  AudioTrack,
  Channel,
  MultiViewLayout,
  PlaybackState,
  SleepTimerOption,
  SubtitleBgOpacity,
  SubtitleColor,
  SubtitleFontSize,
  SubtitleStyle,
  TextTrack,
  VideoTrack,
} from '../types/streaming';

interface ControlBarProps {
  visible: boolean;
  channel: Channel | null;
  playback: PlaybackState;
  videoTracks: VideoTrack[];
  audioTracks: AudioTrack[];
  textTracks: TextTrack[];
  selectedTextTrackId: number | null;
  subtitleStyle: SubtitleStyle;
  aspectMode: AspectFillMode;
  ambientGlow: boolean;
  autoPip: boolean;
  orientationLocked: boolean;
  isFullscreen: boolean;
  multiViewLayout: MultiViewLayout;
  showStats: boolean;
  sleepTimerMin: SleepTimerOption;
  sleepRemainingSec: number | null;
  castAvailable: boolean;
  airPlayAvailable: boolean;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  onTogglePlay: () => void;
  onSeekTo: (timeSec: number) => void;
  onSeekRelative: (deltaSec: number) => void;
  onSeekToLiveEdge: () => void;
  onInstantReplay: () => void;
  onSetVolume: (vol: number) => void;
  onToggleMute: () => void;
  onSelectVideoTrack: (trackId: number | 'auto') => void;
  onSelectAudioTrack: (language: string, roles?: string[]) => void;
  onSelectTextTrack: (trackId: number | null) => void;
  onUpdateSubtitleStyle: (patch: Partial<SubtitleStyle>) => void;
  onSetPlaybackRate: (rate: number) => void;
  onCycleAspectMode: () => void;
  onToggleAmbientGlow: () => void;
  onToggleAutoPip: () => void;
  onToggleOrientationLock: () => void;
  onSetSleepTimer: (opt: SleepTimerOption) => void;
  onTogglePiP: () => void;
  onTriggerCast: () => void;
  onToggleFullscreen: () => void;
  onOpenEPG: () => void;
  onCycleMultiView: () => void;
  onToggleStats: () => void;
  onSwitchServer: (sourceIdx: number) => void;
  onExitStudio?: () => void;
  onLaunchFullStudio?: () => void;
}

type SettingsTab = 'quality' | 'audio' | 'subtitles' | 'playback' | 'display';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatLiveOffset(offsetSec: number): string {
  const abs = Math.max(0, Math.round(Math.abs(offsetSec)));
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  return `-${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const TV_BTN =
  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition focus-visible:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]';

export const ControlBar: React.FC<ControlBarProps> = ({
  visible,
  channel,
  playback,
  videoTracks,
  audioTracks,
  textTracks,
  selectedTextTrackId,
  subtitleStyle,
  aspectMode,
  ambientGlow,
  autoPip,
  orientationLocked,
  isFullscreen,
  multiViewLayout,
  showStats,
  sleepTimerMin,
  sleepRemainingSec,
  castAvailable,
  airPlayAvailable,
  settingsOpen,
  onSettingsOpenChange,
  onTogglePlay,
  onSeekTo,
  onSeekRelative,
  onSeekToLiveEdge,
  onInstantReplay,
  onSetVolume,
  onToggleMute,
  onSelectVideoTrack,
  onSelectAudioTrack,
  onSelectTextTrack,
  onUpdateSubtitleStyle,
  onSetPlaybackRate,
  onCycleAspectMode,
  onToggleAmbientGlow,
  onToggleAutoPip,
  onToggleOrientationLock,
  onSetSleepTimer,
  onTogglePiP,
  onTriggerCast,
  onToggleFullscreen,
  onOpenEPG,
  onCycleMultiView,
  onToggleStats,
  onSwitchServer,
  onExitStudio,
  onLaunchFullStudio,
}) => {
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('quality');
  const [hoverInfo, setHoverInfo] = useState<{ pct: number; label: string; chapter?: string } | null>(
    null
  );

  const programCtx = useMemo(() => (channel ? getProgramContext(channel) : null), [channel]);
  const allSources = useMemo(
    () => (channel ? [channel.streamUrl, ...(channel.backupUrls || [])].filter(Boolean) : []),
    [channel]
  );

  const rangeStart = playback.seekRangeStart;
  const rangeEnd = Math.max(rangeStart + 1, playback.seekRangeEnd || playback.duration || 1);
  const rangeSpan = Math.max(1, rangeEnd - rangeStart);
  const progressPct = Math.max(
    0,
    Math.min(100, ((playback.currentTime - rangeStart) / rangeSpan) * 100)
  );

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const targetSec = rangeStart + pct * rangeSpan;
    const label = playback.isLive
      ? targetSec >= rangeEnd - 5
        ? 'LIVE'
        : formatLiveOffset(targetSec - rangeEnd)
      : formatTime(targetSec);

    let chapter: string | undefined;
    if (channel?.chapters?.length) {
      for (const c of channel.chapters) {
        if (targetSec >= c.timeSec) chapter = c.label;
      }
    }
    setHoverInfo({ pct: pct * 100, label, chapter });
  };

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeekTo(rangeStart + pct * rangeSpan);
  };

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-30 flex flex-col justify-between transition-opacity duration-300 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* TOP BAR HUD */}
      <div
        className={`flex items-center justify-between gap-3 bg-gradient-to-b from-[#0B1220]/95 via-[#0B1220]/60 to-transparent px-4 pb-8 pt-3.5 md:px-6 ${
          visible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          {onExitStudio && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onExitStudio}
              aria-label="Back to GoalLive"
              className={`${TV_BTN} border border-white/10 bg-[#111B2E]/85 px-3 text-xs font-semibold text-white backdrop-blur-xl hover:bg-[#172338]`}
            >
              <ArrowLeft className="h-4 w-4 md:mr-1.5" />
              <span className="hidden md:inline">GoalLive</span>
            </button>
          )}

          {channel && (
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-extrabold text-[#3B82F6] tabular-nums">
                  {channel.number}
                </span>
                <h2 className="truncate text-sm font-bold text-white md:text-base">{channel.name}</h2>
                <span className="hidden text-xs font-medium text-slate-300 sm:inline">
                  {[
                    playback.activeResolutionLabel,
                    channel.isHDR ? 'HDR' : null,
                    channel.isAtmos ? 'Atmos' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              {programCtx?.current && (
                <p className="truncate text-xs text-slate-300/90">
                  {programCtx.current.title}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Studio Controls */}
        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          {sleepRemainingSec !== null && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                setSettingsTab('playback');
                onSettingsOpenChange(true);
              }}
              className={`${TV_BTN} border border-white/10 bg-[#111B2E]/85 px-2.5 text-xs font-semibold tabular-nums text-[#FACC15] backdrop-blur-xl`}
            >
              <Moon className="mr-1.5 h-3.5 w-3.5" />
              {formatTime(sleepRemainingSec)}
            </button>
          )}

          <button
            type="button"
            data-tv-focusable="true"
            onClick={onOpenEPG}
            className={`${TV_BTN} border border-white/10 bg-[#111B2E]/85 px-3 text-xs font-bold text-white backdrop-blur-xl hover:bg-[#172338]`}
            title="Channel Guide & EPG (C)"
          >
            <LayoutList className="h-4 w-4 sm:mr-1.5 text-[#3B82F6]" />
            <span className="hidden sm:inline">Guide</span>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={onCycleMultiView}
            className={`${TV_BTN} border border-white/10 px-3 text-xs font-bold backdrop-blur-xl ${
              multiViewLayout !== '1x1'
                ? 'bg-[#22C55E] text-[#052E16]'
                : 'bg-[#111B2E]/85 text-white hover:bg-[#172338]'
            }`}
            title="Multi-View Grid (G)"
          >
            <Grid2x2 className="h-4 w-4 sm:mr-1.5" />
            <span className="hidden sm:inline">
              {multiViewLayout === '1x1' ? 'Multi-View' : multiViewLayout}
            </span>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={onToggleStats}
            aria-label="Toggle Stats for Nerds"
            title="Stats for Nerds (S)"
            className={`${TV_BTN} border border-white/10 backdrop-blur-xl ${
              showStats
                ? 'bg-[#3B82F6] text-white'
                : 'bg-[#111B2E]/85 text-slate-200 hover:bg-[#172338]'
            }`}
          >
            <Activity className="h-4 w-4" />
          </button>

          {onLaunchFullStudio && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onLaunchFullStudio}
              className={`${TV_BTN} hidden border border-[#3B82F6]/40 bg-[#3B82F6]/20 px-3 text-xs font-bold text-white backdrop-blur-xl hover:bg-[#3B82F6]/35 md:inline-flex`}
              title="Open 100vw Full-Viewport Cinema Studio"
            >
              <Maximize2 className="mr-1.5 h-3.5 w-3.5" />
              Theater Mode
            </button>
          )}
        </div>
      </div>

      {/* BOTTOM CONTROL BAR + DVR TIMELINE */}
      <div
        className={`relative bg-gradient-to-t from-[#0B1220]/96 via-[#0B1220]/80 to-transparent px-3 pb-3 pt-10 md:px-6 md:pb-4 ${
          visible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {/* Comprehensive Settings Popover */}
        {settingsOpen && (
          <div className="absolute bottom-24 right-3 z-40 w-[340px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-white/12 bg-[#111B2E]/95 shadow-2xl backdrop-blur-2xl md:right-6">
            {/* Settings Tabs */}
            <div className="grid grid-cols-5 border-b border-white/10 bg-[#0B1220]/60 p-1">
              {(
                [
                  { id: 'quality', label: 'Quality', icon: Sliders },
                  { id: 'audio', label: 'Audio', icon: Volume2 },
                  { id: 'subtitles', label: 'CC', icon: Captions },
                  { id: 'playback', label: 'Speed', icon: Gauge },
                  { id: 'display', label: 'View', icon: Sparkles },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => setSettingsTab(tab.id)}
                  className={`flex min-h-[40px] flex-col items-center justify-center rounded-xl text-[10px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    settingsTab === tab.id
                      ? 'bg-[#3B82F6] text-white'
                      : 'text-slate-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <tab.icon className="mb-0.5 h-3.5 w-3.5" />
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Settings Content */}
            <div className="max-h-72 overflow-y-auto p-3 text-xs">
              {/* QUALITY & ABR */}
              {settingsTab === 'quality' && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => onSelectVideoTrack('auto')}
                    className={`flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                      playback.abrEnabled
                        ? 'bg-[#22C55E]/15 text-[#22C55E] ring-1 ring-[#22C55E]/40'
                        : 'bg-[#172338] text-slate-200 hover:bg-[#1E2E49]'
                    }`}
                  >
                    <span>Auto ABR</span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {playback.activeResolutionLabel}
                    </span>
                  </button>
                  {videoTracks.map((vt) => {
                    const isSelected = !playback.abrEnabled && vt.active;
                    return (
                      <button
                        key={vt.id}
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => onSelectVideoTrack(vt.id)}
                        className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                          isSelected
                            ? 'bg-[#3B82F6] text-white'
                            : 'bg-[#172338]/70 text-slate-200 hover:bg-[#172338]'
                        }`}
                      >
                        <span className="font-semibold">{vt.label}</span>
                        <span className="font-mono text-[11px] opacity-80 tabular-nums">
                          {(vt.bandwidth / 1_000_000).toFixed(1)} Mbps
                        </span>
                      </button>
                    );
                  })}
                  {videoTracks.length === 0 && (
                    <p className="py-3 text-center text-slate-400">
                      Single adaptive rendition active.
                    </p>
                  )}
                </div>
              )}

              {/* MULTI-LANGUAGE AUDIO */}
              {settingsTab === 'audio' && (
                <div className="space-y-1.5">
                  {audioTracks.length > 0 ? (
                    audioTracks.map((at) => (
                      <button
                        key={at.id}
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => onSelectAudioTrack(at.language, at.roles)}
                        className={`flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                          at.active
                            ? 'bg-[#3B82F6] text-white'
                            : 'bg-[#172338]/70 text-slate-200 hover:bg-[#172338]'
                        }`}
                      >
                        <span>{at.label}</span>
                        <span className="font-mono text-[10px] uppercase opacity-75">
                          {at.language}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="py-3 text-center text-slate-400">Default stereo broadcast audio active.</p>
                  )}
                </div>
              )}

              {/* SUBTITLES & LIVE CUSTOMIZER */}
              {settingsTab === 'subtitles' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => onSelectTextTrack(null)}
                      className={`flex min-h-[38px] w-full items-center justify-between rounded-xl px-3 font-semibold ${
                        selectedTextTrackId === null
                          ? 'bg-[#3B82F6] text-white'
                          : 'bg-[#172338]/70 text-slate-200 hover:bg-[#172338]'
                      }`}
                    >
                      <span>Off</span>
                    </button>
                    {textTracks.map((tt) => (
                      <button
                        key={tt.id}
                        type="button"
                        data-tv-focusable="true"
                        onClick={() => onSelectTextTrack(tt.id)}
                        className={`flex min-h-[38px] w-full items-center justify-between rounded-xl px-3 font-medium ${
                          selectedTextTrackId === tt.id
                            ? 'bg-[#3B82F6] text-white'
                            : 'bg-[#172338]/70 text-slate-200 hover:bg-[#172338]'
                        }`}
                      >
                        <span>{tt.label}</span>
                        <span className="font-mono text-[10px] uppercase opacity-75">{tt.language}</span>
                      </button>
                    ))}
                  </div>

                  {/* Live Subtitle Styling Customizer */}
                  <div className="space-y-2.5 border-t border-white/10 pt-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Font Size</span>
                      <div className="flex gap-1">
                        {(['sm', 'md', 'lg', 'xl'] as SubtitleFontSize[]).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            data-tv-focusable="true"
                            onClick={() => onUpdateSubtitleStyle({ fontSize: sz })}
                            className={`h-7 rounded-lg px-2 text-[11px] font-bold uppercase ${
                              subtitleStyle.fontSize === sz
                                ? 'bg-[#3B82F6] text-white'
                                : 'bg-[#172338] text-slate-300'
                            }`}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Text Color</span>
                      <div className="flex gap-1.5">
                        {(['#FFFFFF', '#FACC15', '#22C55E', '#38BDF8'] as SubtitleColor[]).map((c) => (
                          <button
                            key={c}
                            type="button"
                            data-tv-focusable="true"
                            onClick={() => onUpdateSubtitleStyle({ textColor: c })}
                            aria-label={`Subtitle color ${c}`}
                            className={`h-6 w-6 rounded-full border-2 ${
                              subtitleStyle.textColor === c ? 'border-[#3B82F6] scale-110' : 'border-white/20'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Background</span>
                      <div className="flex gap-1">
                        {([0, 50, 85] as SubtitleBgOpacity[]).map((op) => (
                          <button
                            key={op}
                            type="button"
                            data-tv-focusable="true"
                            onClick={() => onUpdateSubtitleStyle({ backgroundOpacity: op })}
                            className={`h-7 rounded-lg px-2 text-[11px] font-bold tabular-nums ${
                              subtitleStyle.backgroundOpacity === op
                                ? 'bg-[#3B82F6] text-white'
                                : 'bg-[#172338] text-slate-300'
                            }`}
                          >
                            {op}%
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => onUpdateSubtitleStyle({ dropShadow: !subtitleStyle.dropShadow })}
                      className="flex min-h-[36px] w-full items-center justify-between rounded-xl bg-[#172338] px-3 font-medium text-slate-200"
                    >
                      <span>Drop Shadow</span>
                      <span className={subtitleStyle.dropShadow ? 'font-bold text-[#22C55E]' : 'text-slate-400'}>
                        {subtitleStyle.dropShadow ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* PLAYBACK SPEED & SLEEP TIMER */}
              {settingsTab === 'playback' && (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Playback Speed</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => onSetPlaybackRate(rate)}
                          className={`min-h-[36px] rounded-xl font-mono font-bold tabular-nums ${
                            playback.playbackRate === rate
                              ? 'bg-[#3B82F6] text-white'
                              : 'bg-[#172338] text-slate-200 hover:bg-[#1E2E49]'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-white/10 pt-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                      <Moon className="h-3.5 w-3.5 text-[#FACC15]" />
                      Sleep Timer
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { val: 0, label: 'Off' },
                          { val: 15, label: '15 min' },
                          { val: 30, label: '30 min' },
                          { val: 60, label: '60 min' },
                          { val: -1, label: 'End Show' },
                        ] as Array<{ val: SleepTimerOption; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => onSetSleepTimer(opt.val)}
                          className={`min-h-[36px] rounded-xl font-semibold ${
                            sleepTimerMin === opt.val
                              ? 'bg-[#22C55E] text-[#052E16]'
                              : 'bg-[#172338] text-slate-200 hover:bg-[#1E2E49]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* DISPLAY & CINEMA PREFERENCES */}
              {settingsTab === 'display' && (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={onToggleAmbientGlow}
                    className="flex min-h-[42px] w-full items-center justify-between rounded-xl bg-[#172338] px-3 font-medium text-white"
                  >
                    <span>Ambient Cinema Glow</span>
                    <span className={ambientGlow ? 'font-bold text-[#22C55E]' : 'text-slate-400'}>
                      {ambientGlow ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={onCycleAspectMode}
                    className="flex min-h-[42px] w-full items-center justify-between rounded-xl bg-[#172338] px-3 font-medium text-white"
                  >
                    <span>Video Aspect Mode</span>
                    <span className="font-bold uppercase text-[#3B82F6]">{aspectMode}</span>
                  </button>
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={onToggleAutoPip}
                    className="flex min-h-[42px] w-full items-center justify-between rounded-xl bg-[#172338] px-3 font-medium text-white"
                  >
                    <span>Auto-PiP on Tab Switch</span>
                    <span className={autoPip ? 'font-bold text-[#22C55E]' : 'text-slate-400'}>
                      {autoPip ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={onToggleOrientationLock}
                    className="flex min-h-[42px] w-full items-center justify-between rounded-xl bg-[#172338] px-3 font-medium text-white"
                  >
                    <span>Landscape Orientation Lock</span>
                    <span className={orientationLocked ? 'font-bold text-[#22C55E]' : 'text-slate-400'}>
                      {orientationLocked ? 'LOCKED' : 'AUTO'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* DVR CIRCULAR SCRUBBER + CHAPTER MARKERS + HOVER PREVIEW */}
        <div className="mb-2.5 flex items-center gap-3">
          {playback.isLive ? (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onSeekToLiveEdge}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-extrabold tracking-wide transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                playback.isAtLiveEdge
                  ? 'bg-[#22C55E]/20 text-[#22C55E] ring-1 ring-[#22C55E]/50'
                  : 'bg-slate-700/80 text-slate-200 hover:bg-slate-600'
              }`}
              title="Jump to Live Edge"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  playback.isAtLiveEdge ? 'animate-pulse bg-[#22C55E]' : 'bg-slate-400'
                }`}
              />
              <span className="tabular-nums">
                {playback.isAtLiveEdge ? 'LIVE' : formatLiveOffset(playback.liveOffsetSec)}
              </span>
            </button>
          ) : (
            <span className="shrink-0 font-mono text-xs font-semibold text-slate-200 tabular-nums">
              {formatTime(playback.currentTime)}
            </span>
          )}

          {/* Timeline Track */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Seek timeline"
            aria-valuemin={Math.floor(rangeStart)}
            aria-valuemax={Math.floor(rangeEnd)}
            aria-valuenow={Math.floor(playback.currentTime)}
            onPointerMove={handleTimelinePointerMove}
            onPointerLeave={() => setHoverInfo(null)}
            onClick={handleTimelineClick}
            className="group relative flex h-8 flex-1 cursor-pointer items-center"
          >
            {/* Hover Scrubbing Tooltip */}
            {hoverInfo && (
              <div
                style={{ left: `${Math.max(6, Math.min(94, hoverInfo.pct))}%` }}
                className="pointer-events-none absolute -top-11 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/12 bg-[#111B2E]/95 px-2.5 py-1 text-center shadow-xl backdrop-blur-xl"
              >
                <div className="font-mono text-[11px] font-bold text-white tabular-nums">
                  {hoverInfo.label}
                </div>
                {hoverInfo.chapter && (
                  <div className="text-[10px] text-slate-300">{hoverInfo.chapter}</div>
                )}
              </div>
            )}

            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/20 transition-all group-hover:h-2">
              <div
                className="h-full rounded-full bg-[#22C55E]"
                style={{ width: `${progressPct}%` }}
              />
              {/* Chapter Markers */}
              {channel?.chapters?.map((ch) => {
                const markerPct = ((ch.timeSec - rangeStart) / rangeSpan) * 100;
                if (markerPct < 0 || markerPct > 100) return null;
                return (
                  <span
                    key={ch.label}
                    style={{ left: `${markerPct}%` }}
                    className="absolute top-0 h-full w-0.5 bg-white/80"
                  />
                );
              })}
            </div>
            {/* Scrubber Thumb */}
            <div
              style={{ left: `${progressPct}%` }}
              className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white bg-[#22C55E] shadow-lg transition-transform group-hover:scale-125"
            />
          </div>

          {!playback.isLive && (
            <span className="shrink-0 font-mono text-xs font-semibold text-slate-400 tabular-nums">
              {formatTime(rangeEnd)}
            </span>
          )}
        </div>

        {/* TRANSPORT & STUDIO CONTROLS ROW */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#111B2E]/85 px-2 py-1.5 backdrop-blur-xl">
          {/* Left Transport Cluster */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onTogglePlay}
              aria-label={playback.isPlaying ? 'Pause' : 'Play'}
              title="Play / Pause (Space)"
              className={`${TV_BTN} bg-[#22C55E] text-[#052E16] hover:brightness-110`}
            >
              {playback.isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="h-5 w-5 fill-current" />
              )}
            </button>

            <button
              type="button"
              data-tv-focusable="true"
              onClick={onInstantReplay}
              aria-label="Instant Replay 15 seconds"
              title="Instant Replay -15s (R)"
              className={`${TV_BTN} px-2.5 text-xs font-bold text-slate-100 hover:bg-white/10`}
            >
              <RotateCcw className="h-4 w-4" />
              <span className="ml-1 hidden font-mono text-[11px] sm:inline">15s</span>
            </button>

            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => onSeekRelative(10)}
              aria-label="Fast forward 10 seconds"
              title="Forward +10s (ArrowRight)"
              className={`${TV_BTN} text-slate-100 hover:bg-white/10`}
            >
              <FastForward className="h-4 w-4" />
            </button>

            {/* Volume + Mute */}
            <div className="flex items-center gap-1.5 pl-1">
              <button
                type="button"
                data-tv-focusable="true"
                onClick={onToggleMute}
                aria-label={playback.isMuted ? 'Unmute' : 'Mute'}
                title="Mute / Unmute (M)"
                className={`${TV_BTN} text-slate-100 hover:bg-white/10`}
              >
                {playback.isMuted || playback.volume === 0 ? (
                  <VolumeX className="h-5 w-5 text-[#EF4444]" />
                ) : (
                  <Volume2 className="h-5 w-5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={playback.isMuted ? 0 : playback.volume}
                onChange={(e) => onSetVolume(Number(e.target.value))}
                aria-label="Volume"
                className="hidden h-1.5 w-20 cursor-pointer accent-[#3B82F6] sm:block"
              />
            </div>

            {/* Multi-Server Source Quick Switcher */}
            {allSources.length > 1 && (
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => onSwitchServer((playback.activeSourceIndex + 1) % allSources.length)}
                title="Switch Stream Server"
                className={`${TV_BTN} hidden border border-white/10 bg-[#172338] px-2.5 text-xs font-bold text-slate-200 hover:bg-[#1E2E49] lg:inline-flex`}
              >
                <Server className="mr-1.5 h-3.5 w-3.5 text-[#3B82F6]" />
                <span className="tabular-nums">
                  S{playback.activeSourceIndex + 1}/{allSources.length}
                </span>
              </button>
            )}
          </div>

          {/* Right Utilities Cluster */}
          <div className="flex items-center gap-1">
            {/* Orientation Lock (Mobile/Tablet) */}
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onToggleOrientationLock}
              aria-label="Toggle Landscape Orientation Lock"
              title="Landscape Orientation Lock"
              className={`${TV_BTN} text-slate-200 hover:bg-white/10 md:hidden ${
                orientationLocked ? 'text-[#22C55E]' : ''
              }`}
            >
              {orientationLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            </button>

            {/* Cast / AirPlay */}
            {(castAvailable || airPlayAvailable) && (
              <button
                type="button"
                data-tv-focusable="true"
                onClick={onTriggerCast}
                aria-label="Cast to TV"
                title="Cast / AirPlay"
                className={`${TV_BTN} text-slate-200 hover:bg-white/10`}
              >
                <Cast className="h-4 w-4" />
              </button>
            )}

            {/* Picture-in-Picture */}
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onTogglePiP}
              aria-label="Picture in Picture"
              title="Picture-in-Picture (P)"
              className={`${TV_BTN} text-slate-200 hover:bg-white/10`}
            >
              <PictureInPicture2 className="h-4 w-4" />
            </button>

            {/* Aspect Ratio Toggle */}
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onCycleAspectMode}
              title={`Aspect Ratio: ${aspectMode}`}
              className={`${TV_BTN} hidden px-2.5 text-xs font-bold uppercase text-slate-200 hover:bg-white/10 sm:inline-flex`}
            >
              <Tv className="mr-1 h-3.5 w-3.5 text-[#3B82F6]" />
              {aspectMode}
            </button>

            {/* Settings Gear */}
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => onSettingsOpenChange(!settingsOpen)}
              aria-label="Player Settings"
              title="Quality, Audio, Subtitles & Sleep Timer"
              className={`${TV_BTN} ${
                settingsOpen
                  ? 'bg-[#3B82F6] text-white'
                  : 'text-slate-100 hover:bg-white/10'
              }`}
            >
              <Settings className="h-5 w-5" />
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title="Fullscreen (F)"
              className={`${TV_BTN} text-slate-100 hover:bg-white/10`}
            >
              {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
