import type { Channel, ChannelCategory, EPGProgram, StreamProtocol } from '../types/streaming';
import type { TvChannel } from '../types';

const MIN = 60 * 1000;

/**
 * Generates an anchored EPG schedule relative to the current clock so progress bars,
 * "Now Playing", and "Up Next" are always live and accurate regardless of launch time.
 */
function buildAnchoredSchedule(
  channelId: string,
  slots: Array<{
    title: string;
    description: string;
    category: string;
    offsetStartMin: number;
    durationMin: number;
    rating?: string;
    isLive?: boolean;
  }>
): EPGProgram[] {
  const now = Date.now();
  const base = Math.floor(now / (5 * MIN)) * (5 * MIN);
  return slots.map((slot, idx) => {
    const startTime = base + slot.offsetStartMin * MIN;
    const endTime = startTime + slot.durationMin * MIN;
    return {
      id: `${channelId}-epg-${idx}`,
      title: slot.title,
      description: slot.description,
      category: slot.category,
      startTime,
      endTime,
      rating: slot.rating || 'TV-PG',
      isLive: slot.isLive ?? true,
    };
  });
}

export function getProgramContext(channel: Channel, nowMs: number = Date.now()): {
  current: EPGProgram | null;
  next: EPGProgram | null;
  progressPct: number;
  remainingMin: number;
} {
  const schedule = channel.schedule || [];
  let currentIdx = schedule.findIndex((p) => nowMs >= p.startTime && nowMs < p.endTime);
  if (currentIdx === -1 && schedule.length > 0) {
    currentIdx = 0;
  }
  const current = currentIdx >= 0 ? schedule[currentIdx] : null;
  const next = currentIdx >= 0 && currentIdx + 1 < schedule.length ? schedule[currentIdx + 1] : null;
  if (!current) {
    return { current: null, next: null, progressPct: 0, remainingMin: 0 };
  }
  const total = Math.max(1, current.endTime - current.startTime);
  const elapsed = Math.max(0, Math.min(total, nowMs - current.startTime));
  const progressPct = Math.round((elapsed / total) * 100);
  const remainingMin = Math.max(1, Math.ceil((current.endTime - nowMs) / MIN));
  return { current, next, progressPct, remainingMin };
}

export const STREAM_CATEGORIES: ChannelCategory[] = [
  'All Channels',
  'Live Sports',
  '4K UHD',
  'Movies & Series',
  'News',
  'Entertainment',
  'Kids',
  'Favorites',
];

/**
 * Reliable, CORS-enabled public HLS (.m3u8) & MPEG-DASH (.mpd) test vectors
 * (Mux, Google Shaka Demo, Unified Streaming, Akamai/Apple BipBop) so the studio
 * plays smoothly out-of-the-box across Desktop, Mobile, and 10-Foot TV UIs.
 */
export const DEMO_CHANNELS: Channel[] = [
  {
    id: 'cinema-sports-uhd',
    number: 101,
    name: 'Apex Sports 4K UHD',
    callSign: 'APX4K',
    category: 'Live Sports',
    logo: '',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    backupUrls: [
      'https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8',
      'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
    ],
    protocol: 'hls',
    isLive: true,
    is4K: true,
    isHDR: true,
    isAtmos: true,
    country: 'INT',
    language: 'en',
    useProxy: false,
    sourceTag: 'Mux ABR HLS',
    chapters: [
      { label: 'Pre-Match Studio', timeSec: 0 },
      { label: 'Kickoff & First Half', timeSec: 120 },
      { label: 'Tactical Analysis', timeSec: 300 },
      { label: 'Highlights Replay', timeSec: 480 },
    ],
    schedule: buildAnchoredSchedule('cinema-sports-uhd', [
      {
        title: 'European Matchday Live: Premier & Champions Studio',
        description: 'Live multi-camera broadcast coverage with 60fps HDR tactical feed and pitchside commentary.',
        category: 'Live Sports',
        offsetStartMin: -25,
        durationMin: 90,
        rating: 'TV-G',
        isLive: true,
      },
      {
        title: 'Post-Match Tactical Breakdown & xG Lab',
        description: 'Deep-dive match metrics, player heatmaps, and press conference coverage.',
        category: 'Live Sports',
        offsetStartMin: 65,
        durationMin: 45,
        rating: 'TV-G',
        isLive: true,
      },
      {
        title: 'World Football Tonight',
        description: 'Full highlights and goals across England, Spain, Italy, Germany, and France.',
        category: 'Live Sports',
        offsetStartMin: 110,
        durationMin: 60,
        rating: 'TV-G',
        isLive: false,
      },
    ]),
  },
  {
    id: 'shaka-angel-one-dash',
    number: 102,
    name: 'Shaka Cinema DASH Atmos',
    callSign: 'SHKDA',
    category: '4K UHD',
    logo: '',
    streamUrl: 'https://storage.googleapis.com/shaka-demo-assets/angel-one/dash.mpd',
    backupUrls: [
      'https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8',
    ],
    protocol: 'dash',
    isLive: false,
    is4K: true,
    isHDR: true,
    isAtmos: true,
    country: 'US',
    language: 'en',
    useProxy: false,
    sourceTag: 'MPEG-DASH Multi-Audio & Subtitles',
    chapters: [
      { label: 'Opening Sequence', timeSec: 0 },
      { label: 'Bridge Command', timeSec: 18 },
      { label: 'Orbital Transmission', timeSec: 40 },
    ],
    schedule: buildAnchoredSchedule('shaka-angel-one-dash', [
      {
        title: 'Star Trek: Angel One — Multi-Language Master',
        description: 'Multi-track MPEG-DASH reference stream with selectable audio languages and WebVTT captions.',
        category: '4K UHD',
        offsetStartMin: -10,
        durationMin: 55,
        rating: 'TV-PG',
        isLive: false,
      },
      {
        title: 'Sci-Fi Director’s Cut Showcase',
        description: 'Remastered adaptive cinema presentations with multi-language dialogue tracks.',
        category: '4K UHD',
        offsetStartMin: 45,
        durationMin: 60,
        rating: 'TV-14',
        isLive: false,
      },
    ]),
  },
  {
    id: 'akamai-live-edge-sports',
    number: 103,
    name: 'Arena Sports Live DVR',
    callSign: 'ARENA',
    category: 'Live Sports',
    logo: '',
    streamUrl: 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
    backupUrls: ['https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'],
    protocol: 'hls',
    isLive: true,
    is4K: false,
    isHDR: false,
    isAtmos: true,
    country: 'GB',
    language: 'en',
    useProxy: false,
    sourceTag: 'Akamai Live Edge HLS',
    schedule: buildAnchoredSchedule('akamai-live-edge-sports', [
      {
        title: 'Matchday Live Edge Feed — Real-Time DVR',
        description: 'Continuous live HLS stream with real-time DVR scrub window and instant 15-second replay.',
        category: 'Live Sports',
        offsetStartMin: -35,
        durationMin: 105,
        rating: 'TV-G',
        isLive: true,
      },
      {
        title: 'Champions League Extra Time',
        description: 'Extended match analysis, tunnel interviews, and studio debate.',
        category: 'Live Sports',
        offsetStartMin: 70,
        durationMin: 60,
        rating: 'TV-G',
        isLive: true,
      },
    ]),
  },
  {
    id: 'shaka-sintel-4k-dash',
    number: 104,
    name: 'Premiere 4K Cinema',
    callSign: 'PRM4K',
    category: 'Movies & Series',
    logo: '',
    streamUrl: 'https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/dash.mpd',
    backupUrls: [
      'https://storage.googleapis.com/shaka-demo-assets/sintel-hls/hls.m3u8',
    ],
    protocol: 'dash',
    isLive: false,
    is4K: true,
    isHDR: true,
    isAtmos: false,
    country: 'US',
    language: 'en',
    useProxy: false,
    sourceTag: '4K DASH MP4',
    chapters: [
      { label: 'Snow Mountain Prologue', timeSec: 0 },
      { label: 'The City Gates', timeSec: 180 },
      { label: 'Dragon Cavern', timeSec: 460 },
      { label: 'Epilogue', timeSec: 720 },
    ],
    schedule: buildAnchoredSchedule('shaka-sintel-4k-dash', [
      {
        title: 'Sintel — 4K HDR Cinema Edition',
        description: 'Award-winning open cinema feature mastered in crisp adaptive MPEG-DASH for 4K big-screen displays.',
        category: 'Movies & Series',
        offsetStartMin: -18,
        durationMin: 75,
        rating: 'PG-13',
        isLive: false,
      },
      {
        title: 'Behind the Pixels: Blender Open Movies',
        description: 'How independent artists craft cinema-grade 4K visual effects.',
        category: 'Movies & Series',
        offsetStartMin: 57,
        durationMin: 45,
        rating: 'TV-PG',
        isLive: false,
      },
    ]),
  },
  {
    id: 'global-news-24',
    number: 105,
    name: 'Global 24 News HD',
    callSign: 'GLB24',
    category: 'News',
    logo: '',
    streamUrl: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    backupUrls: ['https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'],
    protocol: 'hls',
    isLive: true,
    is4K: false,
    isHDR: false,
    isAtmos: false,
    country: 'US',
    language: 'en',
    useProxy: false,
    sourceTag: 'Apple fMP4 LL-HLS',
    schedule: buildAnchoredSchedule('global-news-24', [
      {
        title: 'World Desk Live: Markets, Tech & Global Briefings',
        description: 'Continuous international headlines with live captions and low-latency fMP4 HLS delivery.',
        category: 'News',
        offsetStartMin: -20,
        durationMin: 60,
        rating: 'TV-G',
        isLive: true,
      },
      {
        title: 'Global Sports Business Report',
        description: 'Broadcast rights, stadium architecture, and media technology insights.',
        category: 'News',
        offsetStartMin: 40,
        durationMin: 30,
        rating: 'TV-G',
        isLive: true,
      },
    ]),
  },
  {
    id: 'unified-ent-dash',
    number: 106,
    name: 'Horizon Entertainment',
    callSign: 'HRZN',
    category: 'Entertainment',
    logo: '',
    streamUrl: 'https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd',
    backupUrls: ['https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'],
    protocol: 'dash',
    isLive: false,
    is4K: true,
    isHDR: false,
    isAtmos: false,
    country: 'GB',
    language: 'en',
    useProxy: false,
    sourceTag: 'Akamai 4K DASH',
    schedule: buildAnchoredSchedule('unified-ent-dash', [
      {
        title: 'Big Buck Bunny — High-Bitrate Showcase',
        description: 'High-frame-rate adaptive showcase scaling seamlessly up to 4K on fiber and 5G networks.',
        category: 'Entertainment',
        offsetStartMin: -12,
        durationMin: 60,
        rating: 'TV-G',
        isLive: false,
      },
      {
        title: 'Late Night Cinema & Music Sessions',
        description: 'Curated live studio performances and film retrospectives.',
        category: 'Entertainment',
        offsetStartMin: 48,
        durationMin: 60,
        rating: 'TV-14',
        isLive: false,
      },
    ]),
  },
  {
    id: 'kids-wonder-hd',
    number: 107,
    name: 'Spark Kids HD',
    callSign: 'SPRK',
    category: 'Kids',
    logo: '',
    streamUrl: 'https://test-streams.mux.dev/pts_shift/master.m3u8',
    backupUrls: ['https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'],
    protocol: 'hls',
    isLive: true,
    is4K: false,
    isHDR: false,
    isAtmos: false,
    country: 'INT',
    language: 'en',
    useProxy: false,
    sourceTag: 'Mux HLS HD',
    schedule: buildAnchoredSchedule('kids-wonder-hd', [
      {
        title: 'Animated Adventures Marathon',
        description: 'Family-friendly animation shorts, science explainers, and interactive storytelling.',
        category: 'Kids',
        offsetStartMin: -15,
        durationMin: 45,
        rating: 'TV-Y',
        isLive: false,
      },
      {
        title: 'Junior Inventors Lab',
        description: 'Creative robotics, space exploration, and backyard experiments for curious minds.',
        category: 'Kids',
        offsetStartMin: 30,
        durationMin: 45,
        rating: 'TV-Y7',
        isLive: false,
      },
    ]),
  },
  {
    id: 'shaka-heliocentrism-hls',
    number: 108,
    name: 'Discovery Cosmos 4K',
    callSign: 'CSMS',
    category: '4K UHD',
    logo: '',
    streamUrl: 'https://storage.googleapis.com/shaka-demo-assets/heliocentrism/heliocentrism.mpd',
    backupUrls: ['https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8'],
    protocol: 'dash',
    isLive: false,
    is4K: true,
    isHDR: true,
    isAtmos: true,
    country: 'INT',
    language: 'en',
    useProxy: false,
    sourceTag: 'Shaka HDR DASH',
    schedule: buildAnchoredSchedule('shaka-heliocentrism-hls', [
      {
        title: 'Heliocentrism: Deep Space in Ultra HD',
        description: 'Documentary exploration of planetary orbits, telescopes, and high-dynamic-range astrophotography.',
        category: '4K UHD',
        offsetStartMin: -5,
        durationMin: 50,
        rating: 'TV-G',
        isLive: false,
      },
      {
        title: 'Oceans of Earth: 60fps Natural History',
        description: 'Cinematic underwater cinematography captured in pristine 4K.',
        category: '4K UHD',
        offsetStartMin: 45,
        durationMin: 60,
        rating: 'TV-G',
        isLive: false,
      },
    ]),
  },
];

function detectProtocolFromUrl(url: string): StreamProtocol {
  const lower = url.toLowerCase();
  if (lower.includes('.mpd') || lower.includes('format=mpd')) return 'dash';
  if (lower.includes('.m3u8') || lower.includes('hls')) return 'hls';
  if (lower.includes('.mp4')) return 'mp4';
  return 'auto';
}

function mapGoalLiveCategory(raw?: string, isUhd?: boolean): Channel['category'] {
  if (isUhd) return '4K UHD';
  const norm = (raw || '').toLowerCase();
  if (norm.includes('sport')) return 'Live Sports';
  if (norm.includes('news')) return 'News';
  if (norm.includes('kid') || norm.includes('cart')) return 'Kids';
  if (norm.includes('movie') || norm.includes('cine') || norm.includes('film')) return 'Movies & Series';
  return 'Entertainment';
}

/**
 * Converts a live GoalLive IPTV channel from `/api/tv/channels` into the unified
 * Shaka Cinema `Channel` shape with backup sources and proxy routing enabled.
 */
export function mapGoalLiveChannelToStreamChannel(ch: TvChannel, channelNumber: number): Channel {
  const cleanName = (ch.name || 'Live Channel').replace(/\s+p13$/i, '').trim();
  const initials = cleanName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 5)
    .toUpperCase();

  const backupUrls = ch.proxy_url && ch.proxy_url !== ch.stream_url ? [ch.proxy_url] : [];

  const cat = mapGoalLiveCategory(ch.category, Boolean(ch.is_uhd));

  return {
    id: ch.id,
    number: channelNumber,
    name: cleanName,
    callSign: initials || 'LIVE',
    category: cat,
    logo: ch.logo || '',
    streamUrl: ch.stream_url,
    backupUrls,
    protocol: detectProtocolFromUrl(ch.stream_url),
    isLive: true,
    is4K: Boolean(ch.is_uhd),
    isHDR: Boolean(ch.is_uhd),
    isAtmos: cat === 'Live Sports',
    country: ch.country || 'INT',
    language: ch.language || 'en',
    useProxy: true,
    sourceTag: `GoalLive IPTV${(ch.source_count || 1) > 1 ? ` · ${ch.source_count} Servers` : ''}`,
    schedule: buildAnchoredSchedule(ch.id, [
      {
        title: `${cleanName} — Live Broadcast`,
        description: `Real-time ${ch.category || 'Live TV'} stream with automatic multi-server failover and adaptive proxy routing.`,
        category: cat,
        offsetStartMin: -22,
        durationMin: 90,
        rating: 'TV-PG',
        isLive: true,
      },
      {
        title: `${cleanName} — Next Live Session`,
        description: 'Scheduled live coverage and match highlights.',
        category: cat,
        offsetStartMin: 68,
        durationMin: 60,
        rating: 'TV-PG',
        isLive: true,
      },
    ]),
  };
}
