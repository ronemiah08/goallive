export type StreamProtocol = 'hls' | 'dash' | 'mp4' | 'auto';

export type ChannelCategory =
  | 'All Channels'
  | 'Live Sports'
  | 'Movies & Series'
  | 'News'
  | 'Entertainment'
  | 'Kids'
  | '4K UHD'
  | 'Favorites';

export type DRMSystem = 'widevine' | 'playready' | 'fairplay' | 'clearkey' | 'none';

export interface DRMConfig {
  system?: DRMSystem;
  servers?: Record<string, string>;
  clearKeys?: Record<string, string>;
  certificateUri?: string;
  advanced?: Record<
    string,
    {
      videoRobustness?: string;
      audioRobustness?: string;
      distinctiveIdentifierRequired?: boolean;
      persistentStateRequired?: boolean;
    }
  >;
}

export interface CustomHeaders {
  Authorization?: string;
  'User-Agent'?: string;
  Referer?: string;
  [key: string]: string | undefined;
}

export interface EPGProgram {
  id: string;
  title: string;
  description: string;
  category: string;
  startTime: number; // epoch ms
  endTime: number; // epoch ms
  rating?: string;
  isLive?: boolean;
}

export interface Channel {
  id: string;
  number: number;
  name: string;
  callSign: string;
  category: Exclude<ChannelCategory, 'All Channels' | 'Favorites'>;
  logo: string;
  streamUrl: string;
  backupUrls?: string[];
  protocol: StreamProtocol;
  isLive: boolean;
  is4K?: boolean;
  isHDR?: boolean;
  isAtmos?: boolean;
  country?: string;
  language?: string;
  useProxy?: boolean;
  drm?: DRMConfig;
  headers?: CustomHeaders;
  schedule: EPGProgram[];
  chapters?: Array<{ label: string; timeSec: number }>;
  sourceTag?: string;
}

export interface VideoTrack {
  id: number;
  width: number;
  height: number;
  bandwidth: number; // bps
  frameRate?: number;
  codecs?: string;
  active: boolean;
  label: string;
}

export interface AudioTrack {
  id: string;
  language: string;
  label: string;
  channelsCount?: number;
  codecs?: string;
  roles?: string[];
  active: boolean;
}

export interface TextTrack {
  id: number;
  language: string;
  label: string;
  kind?: string;
  active: boolean;
}

export type SubtitleFontSize = 'sm' | 'md' | 'lg' | 'xl';
export type SubtitleBgOpacity = 0 | 50 | 85;
export type SubtitleColor = '#FFFFFF' | '#FACC15' | '#22C55E' | '#38BDF8';

export interface SubtitleStyle {
  fontSize: SubtitleFontSize;
  textColor: SubtitleColor;
  backgroundOpacity: SubtitleBgOpacity;
  dropShadow: boolean;
}

export type AspectFillMode = 'fit' | 'fill' | 'stretch';
export type MultiViewLayout = '1x1' | '2x1' | '2x2';
export type SleepTimerOption = 0 | 15 | 30 | 60 | -1; // -1 = End of Program

export interface PlayerTelemetry {
  protocol: string;
  drmSystem: string;
  viewportWidth: number;
  viewportHeight: number;
  videoWidth: number;
  videoHeight: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  estimatedBandwidthKbps: number;
  streamBitrateKbps: number;
  bufferHealthSec: number;
  liveLatencySec: number;
  droppedFrames: number;
  decodedFrames: number;
  stallCount: number;
  engineMode: 'shaka' | 'native-hls' | 'idle';
  bitrateHistory: number[];
}

export interface PlaybackState {
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'error';
  isPlaying: boolean;
  isMuted: boolean;
  volume: number; // 0..1
  currentTime: number;
  duration: number;
  seekRangeStart: number;
  seekRangeEnd: number;
  isLive: boolean;
  liveOffsetSec: number; // negative when behind live, 0 when at live edge
  isAtLiveEdge: boolean;
  playbackRate: number;
  abrEnabled: boolean;
  activeResolutionLabel: string;
  errorMessage: string | null;
  retryAttempt: number;
  activeSourceIndex: number;
  activeCueText: string;
}
