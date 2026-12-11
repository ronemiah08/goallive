import fs from 'node:fs';
import path from 'node:path';
import type { MatchItem, StandingRow, TvChannel } from '../src/types';
import { footballMediaService } from './footballMediaService.ts';

export interface EditorialArticle {
  id: string;
  title: string;
  summary: string;
  body: string;
  category: 'Breaking' | 'Tactical Analysis' | 'Match Report' | 'Exclusive' | 'Transfers';
  author: string;
  league: string;
  readTimeMin: number;
  imageUrl: string;
  videoUrl?: string;
  publishedAt: string;
  featured?: boolean;
}

export interface TransferDeal {
  id: string;
  playerName: string;
  position: string;
  age: number;
  nationality: string;
  fromClub: string;
  toClub: string;
  fee: string;
  status: 'Done Deal' | 'Confirmed Loan' | 'Hot Rumour' | 'Contract Extension';
  probability?: number;
  league: string;
  updatedAt: string;
  note: string;
}

export interface BroadcastEntry {
  id: string;
  leagueSlug: string;
  leagueName: string;
  region: 'Global' | 'UK & Ireland' | 'USA' | 'India & South Asia' | 'Europe' | 'MENA';
  broadcaster: string;
  isFree: boolean;
  is4K: boolean;
  channelHint: string;
  kickoffWindow: string;
  watchUrl?: string;
}

export interface MatchPollState {
  matchId: string;
  homeVotes: number;
  drawVotes: number;
  awayVotes: number;
  scorePredictions: Record<string, number>;
  updatedAt: string;
}

export interface WatchPartyMessage {
  id: string;
  channelId: string;
  author: string;
  text: string;
  reaction?: string;
  timestamp: string;
}

interface PersistedEditorialData {
  articles: EditorialArticle[];
  transfers: TransferDeal[];
  broadcasts: BroadcastEntry[];
  polls: Record<string, MatchPollState>;
  watchPartyMessages: Record<string, WatchPartyMessage[]>;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'server/data');
const EDITORIAL_FILE = path.join(DATA_DIR, 'editorial-hub.json');

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function defaultArticles(): EditorialArticle[] {
  const now = Date.now();
  return [
    {
      id: 'art-ucl-press',
      title: 'How High-Block Pressing Traps Are Redefining Champions League Knockout Ties',
      summary: 'A tactical breakdown of half-space overloads, inverted full-backs, and counter-pressing triggers across Europe’s elite clubs.',
      body: 'Across the knockout rounds, elite European managers have shifted from rigid 4-4-2 mid-blocks into asymmetric 3-2-5 rest-defense shapes. By locking the opposition pivot with a curved striker run, pressing sides force wide turnovers within 5.4 seconds on average—generating 0.42 extra xG per match from high regains.',
      category: 'Tactical Analysis',
      author: 'Liam Mercer · Tactical Desk',
      league: 'UEFA Champions League',
      readTimeMin: 6,
      imageUrl: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80',
      publishedAt: new Date(now - 35 * 60_000).toISOString(),
      featured: true,
    },
    {
      id: 'art-epl-title',
      title: 'Title Race Margins: Expected Goals vs Clinical Finishing in the Premier League Run-In',
      summary: 'Breaking down shot quality, set-piece xG, and late-game stamina metrics separating the top four contenders.',
      body: 'With fixture congestion peaking across domestic and European fronts, squad rotation in minutes 65–90 has become decisive. Teams generating over 1.85 non-penalty xG while keeping opponent xGOT below 0.90 hold a 78% win rate in tight run-in fixtures.',
      category: 'Breaking',
      author: 'Hannah Okafor',
      league: 'Premier League',
      readTimeMin: 4,
      imageUrl: 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=1200&q=80',
      publishedAt: new Date(now - 95 * 60_000).toISOString(),
      featured: true,
    },
    {
      id: 'art-transfer-window',
      title: 'Transfer Window Live: Midfield Enforcers & Inverted Wingers Top Summer Shortlists',
      summary: 'Scouting directors across England, Spain, and Germany are prioritizing progressive ball carriers under 24.',
      body: 'Data-led recruitment departments are targeting multi-role midfielders who rank in the 90th percentile for progressive passes and defensive duels won. Several release clauses activate this month, accelerating negotiations across Europe.',
      category: 'Transfers',
      author: 'Marco Bellini',
      league: 'European Transfers',
      readTimeMin: 5,
      imageUrl: 'https://images.unsplash.com/photo-1518091043644-c1d4457512c6?auto=format&fit=crop&w=1200&q=80',
      publishedAt: new Date(now - 3 * 3600_000).toISOString(),
    },
    {
      id: 'art-laliga-report',
      title: 'Match Report: Late Stoppage-Time Strike Decides High-Octane LaLiga Clash',
      summary: 'Relentless wide combinations and a 90+3’ volley sealed three huge points in an electric stadium atmosphere.',
      body: 'After an evenly contested first half marked by disciplined defensive lines, second-half substitutions injected vertical pace down the right channel. A cut-back across the six-yard box in stoppage time broke the deadlock.',
      category: 'Match Report',
      author: 'Carlos Mendoza',
      league: 'LaLiga',
      readTimeMin: 3,
      imageUrl: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80',
      publishedAt: new Date(now - 5 * 3600_000).toISOString(),
    },
    {
      id: 'art-exclusive-gk',
      title: 'Exclusive: Inside the Modern Sweeper-Keeper’s Distribution Playbook',
      summary: 'How top goalkeepers bait the first line of pressure to unlock 40-yard line-breaking passes.',
      body: 'Modern goalkeepers now average over 36 touches per 90 minutes, acting as an eleventh outfield player. Holding the ball for an extra 1.8 seconds draws the opposing forward out of their cover shadow, creating immediate numerical superiority in midfield.',
      category: 'Exclusive',
      author: 'Sofia Lindqvist',
      league: 'Global Football',
      readTimeMin: 7,
      imageUrl: 'https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d?auto=format&fit=crop&w=1200&q=80',
      publishedAt: new Date(now - 8 * 3600_000).toISOString(),
    },
    {
      id: 'art-bundesliga-pace',
      title: 'Bundesliga Transition Blueprint: Verticality in Under Seven Seconds',
      summary: 'Tracking sprint speeds, direct attacks, and overlapping wing-back patterns across Germany’s top tier.',
      body: 'German clubs continue to lead Europe’s top five leagues in direct attacks ending in a shot within seven seconds of regaining possession. High-intensity counter-movements keep defenders backpedaling.',
      category: 'Tactical Analysis',
      author: 'Lukas Weber',
      league: 'Bundesliga',
      readTimeMin: 5,
      imageUrl: 'https://images.unsplash.com/photo-1489944440615-453fc2b6a9a9?auto=format&fit=crop&w=1200&q=80',
      publishedAt: new Date(now - 12 * 3600_000).toISOString(),
    },
  ];
}

function defaultTransfers(): TransferDeal[] {
  const now = Date.now();
  return [
    {
      id: 'tr-1',
      playerName: 'Florian Wirtz',
      position: 'AM / LW',
      age: 22,
      nationality: 'Germany',
      fromClub: 'Bayer Leverkusen',
      toClub: 'Real Madrid',
      fee: '€115M',
      status: 'Hot Rumour',
      probability: 74,
      league: 'LaLiga',
      updatedAt: new Date(now - 25 * 60_000).toISOString(),
      note: 'Scouting reports finalized; structured add-ons under discussion.',
    },
    {
      id: 'tr-2',
      playerName: 'Viktor Gyökeres',
      position: 'ST',
      age: 26,
      nationality: 'Sweden',
      fromClub: 'Sporting CP',
      toClub: 'Arsenal',
      fee: '€75M',
      status: 'Hot Rumour',
      probability: 82,
      league: 'Premier League',
      updatedAt: new Date(now - 70 * 60_000).toISOString(),
      note: 'Personal terms framework positive ahead of window opening.',
    },
    {
      id: 'tr-3',
      playerName: 'Martín Zubimendi',
      position: 'CDM',
      age: 26,
      nationality: 'Spain',
      fromClub: 'Real Sociedad',
      toClub: 'Liverpool',
      fee: '€60M',
      status: 'Done Deal',
      probability: 100,
      league: 'Premier League',
      updatedAt: new Date(now - 2 * 3600_000).toISOString(),
      note: 'Release clause triggered; 5-year contract signed.',
    },
    {
      id: 'tr-4',
      playerName: 'Nico Williams',
      position: 'LW',
      age: 22,
      nationality: 'Spain',
      fromClub: 'Athletic Club',
      toClub: 'FC Barcelona',
      fee: '€58M',
      status: 'Hot Rumour',
      probability: 68,
      league: 'LaLiga',
      updatedAt: new Date(now - 4 * 3600_000).toISOString(),
      note: 'LaLiga financial cap clearance remains key milestone.',
    },
    {
      id: 'tr-5',
      playerName: 'Xavi Simons',
      position: 'CAM / RW',
      age: 22,
      nationality: 'Netherlands',
      fromClub: 'PSG',
      toClub: 'RB Leipzig',
      fee: '€50M',
      status: 'Done Deal',
      probability: 100,
      league: 'Bundesliga',
      updatedAt: new Date(now - 6 * 3600_000).toISOString(),
      note: 'Permanent deal completed following successful loan spell.',
    },
    {
      id: 'tr-6',
      playerName: 'Arda Güler',
      position: 'CAM / RW',
      age: 20,
      nationality: 'Turkey',
      fromClub: 'Real Madrid',
      toClub: 'AC Milan',
      fee: 'Season Loan',
      status: 'Confirmed Loan',
      probability: 100,
      league: 'Serie A',
      updatedAt: new Date(now - 9 * 3600_000).toISOString(),
      note: 'Guaranteed minutes clause included; no buy option.',
    },
    {
      id: 'tr-7',
      playerName: 'Bukayo Saka',
      position: 'RW',
      age: 23,
      nationality: 'England',
      fromClub: 'Arsenal',
      toClub: 'Arsenal',
      fee: 'New 2030 Deal',
      status: 'Contract Extension',
      probability: 100,
      league: 'Premier League',
      updatedAt: new Date(now - 11 * 3600_000).toISOString(),
      note: 'Long-term extension agreed through June 2030.',
    },
    {
      id: 'tr-8',
      playerName: 'Alphonso Davies',
      position: 'LB',
      age: 24,
      nationality: 'Canada',
      fromClub: 'Bayern Munich',
      toClub: 'Bayern Munich',
      fee: 'New 2029 Deal',
      status: 'Contract Extension',
      probability: 100,
      league: 'Bundesliga',
      updatedAt: new Date(now - 14 * 3600_000).toISOString(),
      note: 'Signed fresh terms after extended talks.',
    },
  ];
}

function defaultBroadcasts(): BroadcastEntry[] {
  return [
    {
      id: 'bc-epl-uk',
      leagueSlug: 'premier-league',
      leagueName: 'Premier League',
      region: 'UK & Ireland',
      broadcaster: 'Sky Sports Main Event / TNT Sports 1',
      isFree: false,
      is4K: true,
      channelHint: 'Sky Sports',
      kickoffWindow: 'Sat 12:30 / 17:30 · Sun 14:00 / 16:30',
    },
    {
      id: 'bc-ucl-global',
      leagueSlug: 'champions-league',
      leagueName: 'UEFA Champions League',
      region: 'Global',
      broadcaster: 'TNT Sports / CBS Paramount+ / Sony LIV / beIN 4K',
      isFree: false,
      is4K: true,
      channelHint: 'beIN Sports',
      kickoffWindow: 'Tue & Wed 20:00 UTC',
    },
    {
      id: 'bc-laliga-us',
      leagueSlug: 'la-liga',
      leagueName: 'LaLiga EA Sports',
      region: 'USA',
      broadcaster: 'ESPN+ / ESPN Deportes / Premier Sports',
      isFree: false,
      is4K: true,
      channelHint: 'ESPN',
      kickoffWindow: 'Fri–Mon Prime Slots',
    },
    {
      id: 'bc-bundesliga',
      leagueSlug: 'bundesliga',
      leagueName: 'Bundesliga',
      region: 'Europe',
      broadcaster: 'Sky Sport Bundesliga / DAZN / ESPN+',
      isFree: false,
      is4K: true,
      channelHint: 'DAZN',
      kickoffWindow: 'Sat 14:30 UTC Konferenz',
    },
    {
      id: 'bc-serie-a',
      leagueSlug: 'serie-a',
      leagueName: 'Serie A',
      region: 'Europe',
      broadcaster: 'DAZN Italia / TNT Sports / Paramount+',
      isFree: false,
      is4K: true,
      channelHint: 'DAZN',
      kickoffWindow: 'Sat–Sun 17:00 / 19:45 UTC',
    },
    {
      id: 'bc-sa-india',
      leagueSlug: 'premier-league',
      leagueName: 'Premier League & Cups',
      region: 'India & South Asia',
      broadcaster: 'Star Sports Select HD / T Sports / JioHotstar',
      isFree: true,
      is4K: true,
      channelHint: 'T Sports',
      kickoffWindow: 'All Matchdays Live',
    },
    {
      id: 'bc-free-public',
      leagueSlug: 'fa-cup',
      leagueName: 'FA Cup & Domestic Highlights',
      region: 'UK & Ireland',
      broadcaster: 'BBC One / ITV1 / Official Club TV',
      isFree: true,
      is4K: false,
      channelHint: 'BBC',
      kickoffWindow: 'Free-to-Air Cup Broadcasts',
    },
  ];
}

const FORMATION_SLOTS: Record<string, Array<{ x: number; y: number; pos: string }>> = {
  '4-3-3': [
    { x: 50, y: 90, pos: 'GK' },
    { x: 14, y: 73, pos: 'LB' },
    { x: 38, y: 76, pos: 'CB' },
    { x: 62, y: 76, pos: 'CB' },
    { x: 86, y: 73, pos: 'RB' },
    { x: 28, y: 53, pos: 'CM' },
    { x: 50, y: 58, pos: 'CDM' },
    { x: 72, y: 53, pos: 'CM' },
    { x: 18, y: 27, pos: 'LW' },
    { x: 50, y: 20, pos: 'ST' },
    { x: 82, y: 27, pos: 'RW' },
  ],
  '4-2-3-1': [
    { x: 50, y: 90, pos: 'GK' },
    { x: 14, y: 74, pos: 'LB' },
    { x: 38, y: 77, pos: 'CB' },
    { x: 62, y: 77, pos: 'CB' },
    { x: 86, y: 74, pos: 'RB' },
    { x: 37, y: 59, pos: 'CDM' },
    { x: 63, y: 59, pos: 'CDM' },
    { x: 18, y: 39, pos: 'LAM' },
    { x: 50, y: 40, pos: 'CAM' },
    { x: 82, y: 39, pos: 'RAM' },
    { x: 50, y: 19, pos: 'ST' },
  ],
  '3-4-2-1': [
    { x: 50, y: 90, pos: 'GK' },
    { x: 24, y: 75, pos: 'LCB' },
    { x: 50, y: 77, pos: 'CB' },
    { x: 76, y: 75, pos: 'RCB' },
    { x: 12, y: 54, pos: 'LWB' },
    { x: 39, y: 56, pos: 'CM' },
    { x: 61, y: 56, pos: 'CM' },
    { x: 88, y: 54, pos: 'RWB' },
    { x: 32, y: 34, pos: 'AM' },
    { x: 68, y: 34, pos: 'AM' },
    { x: 50, y: 18, pos: 'ST' },
  ],
};

const NATIONALITIES = ['ENG', 'ESP', 'FRA', 'BRA', 'GER', 'ARG', 'POR', 'NED', 'ITA', 'BEL', 'CRO', 'NOR', 'URU', 'JPN'];
const REFEREES = [
  { name: 'Michael Oliver', country: 'ENG', avgYellow: 3.9, avgRed: 0.14 },
  { name: 'Clément Turpin', country: 'FRA', avgYellow: 3.6, avgRed: 0.19 },
  { name: 'Szymon Marciniak', country: 'POL', avgYellow: 4.1, avgRed: 0.12 },
  { name: 'Daniele Orsato', country: 'ITA', avgYellow: 4.5, avgRed: 0.16 },
  { name: 'Anthony Taylor', country: 'ENG', avgYellow: 4.3, avgRed: 0.18 },
  { name: 'Slavko Vinčić', country: 'SVN', avgYellow: 3.8, avgRed: 0.11 },
];

const WEATHER_PRESETS = [
  '14°C · Clear Night · Wind 9 km/h',
  '17°C · Partly Cloudy · Humidity 61%',
  '11°C · Light Drizzle · Fast Pitch',
  '19°C · Crisp Evening · Ideal Conditions',
];

const SAMPLE_PLAYER_NAMES = [
  'M. Raya', 'B. White', 'W. Saliba', 'Gabriel', 'J. Timber', 'D. Rice', 'M. Ødegaard', 'M. Merino', 'B. Saka', 'K. Havertz', 'G. Martinelli',
  'Alisson', 'T. Alexander-Arnold', 'I. Konaté', 'V. van Dijk', 'A. Robertson', 'R. Gravenberch', 'A. Mac Allister', 'D. Szoboszlai', 'M. Salah', 'L. Díaz', 'C. Gakpo',
];

class EditorialService {
  private data: PersistedEditorialData;

  constructor() {
    this.data = this.load();
  }

  private load(): PersistedEditorialData {
    try {
      if (fs.existsSync(EDITORIAL_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(EDITORIAL_FILE, 'utf8')) as Partial<PersistedEditorialData>;
        return {
          articles: Array.isArray(parsed.articles) && parsed.articles.length ? parsed.articles : defaultArticles(),
          transfers: Array.isArray(parsed.transfers) && parsed.transfers.length ? parsed.transfers : defaultTransfers(),
          broadcasts: Array.isArray(parsed.broadcasts) && parsed.broadcasts.length ? parsed.broadcasts : defaultBroadcasts(),
          polls: parsed.polls && typeof parsed.polls === 'object' ? parsed.polls : {},
          watchPartyMessages:
            parsed.watchPartyMessages && typeof parsed.watchPartyMessages === 'object'
              ? parsed.watchPartyMessages
              : {},
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    } catch {
      // Fallback to defaults
    }
    const fresh: PersistedEditorialData = {
      articles: defaultArticles(),
      transfers: defaultTransfers(),
      broadcasts: defaultBroadcasts(),
      polls: {},
      watchPartyMessages: {},
      updatedAt: new Date().toISOString(),
    };
    this.save(fresh);
    return fresh;
  }

  private save(next: PersistedEditorialData = this.data): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      next.updatedAt = new Date().toISOString();
      fs.writeFileSync(EDITORIAL_FILE, JSON.stringify(next, null, 2), 'utf8');
    } catch {
      // Ignore write error in restricted FS
    }
  }

  public getHub() {
    return {
      articles: this.data.articles,
      transfers: this.data.transfers,
      broadcasts: this.data.broadcasts,
      teamOfWeek: this.getTeamOfWeek(),
      updatedAt: this.data.updatedAt,
    };
  }

  public getTeamOfWeek() {
    return {
      formation: '4-3-3',
      matchweek: 'Matchweek Elite XI',
      players: [
        { name: 'G. Donnarumma', club: 'PSG', pos: 'GK', rating: 8.6, x: 50, y: 88 },
        { name: 'A. Hakimi', club: 'PSG', pos: 'RB', rating: 8.4, x: 84, y: 70 },
        { name: 'V. van Dijk', club: 'LIV', pos: 'CB', rating: 8.5, x: 62, y: 74 },
        { name: 'W. Saliba', club: 'ARS', pos: 'CB', rating: 8.3, x: 38, y: 74 },
        { name: 'T. Hernández', club: 'MIL', pos: 'LB', rating: 8.2, x: 16, y: 70 },
        { name: 'Pedri', club: 'BAR', pos: 'CM', rating: 8.8, x: 30, y: 50 },
        { name: 'D. Rice', club: 'ARS', pos: 'CDM', rating: 8.4, x: 50, y: 55 },
        { name: 'J. Bellingham', club: 'RMA', pos: 'CM', rating: 8.9, x: 70, y: 50 },
        { name: 'L. Yamal', club: 'BAR', pos: 'RW', rating: 9.1, x: 82, y: 26 },
        { name: 'E. Haaland', club: 'MCI', pos: 'ST', rating: 9.2, x: 50, y: 18 },
        { name: 'M. Salah', club: 'LIV', pos: 'LW', rating: 8.9, x: 18, y: 26 },
      ],
    };
  }

  // ---- Admin CRUD for Editorial News, Transfers & Broadcasts ----
  public upsertArticle(payload: Partial<EditorialArticle>): EditorialArticle {
    const title = String(payload.title || '').trim();
    if (!title) throw new Error('Article title is required');
    const id = payload.id?.trim() || `art-${Date.now().toString(36)}`;
    const existingIdx = this.data.articles.findIndex((a) => a.id === id);
    const article: EditorialArticle = {
      id,
      title,
      summary: String(payload.summary || title).trim(),
      body: String(payload.body || payload.summary || title).trim(),
      category: (['Breaking', 'Tactical Analysis', 'Match Report', 'Exclusive', 'Transfers'].includes(
        String(payload.category)
      )
        ? payload.category
        : 'Breaking') as EditorialArticle['category'],
      author: String(payload.author || 'GoalLive Editorial').trim(),
      league: String(payload.league || 'Global Football').trim(),
      readTimeMin: Math.max(1, Math.min(25, Number(payload.readTimeMin) || 4)),
      imageUrl:
        String(payload.imageUrl || '').trim() ||
        'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1200&q=80',
      videoUrl: payload.videoUrl ? String(payload.videoUrl).trim() : undefined,
      publishedAt: payload.publishedAt || new Date().toISOString(),
      featured: Boolean(payload.featured),
    };
    if (existingIdx >= 0) this.data.articles[existingIdx] = article;
    else this.data.articles.unshift(article);
    this.save();
    return article;
  }

  public deleteArticle(id: string): boolean {
    const before = this.data.articles.length;
    this.data.articles = this.data.articles.filter((a) => a.id !== id);
    if (this.data.articles.length === before) return false;
    this.save();
    return true;
  }

  public upsertTransfer(payload: Partial<TransferDeal>): TransferDeal {
    const playerName = String(payload.playerName || '').trim();
    if (!playerName) throw new Error('Player name is required');
    const id = payload.id?.trim() || `tr-${Date.now().toString(36)}`;
    const existingIdx = this.data.transfers.findIndex((t) => t.id === id);
    const deal: TransferDeal = {
      id,
      playerName,
      position: String(payload.position || 'FW').trim(),
      age: Math.max(16, Math.min(45, Number(payload.age) || 23)),
      nationality: String(payload.nationality || 'International').trim(),
      fromClub: String(payload.fromClub || 'TBD').trim(),
      toClub: String(payload.toClub || 'TBD').trim(),
      fee: String(payload.fee || 'Undisclosed').trim(),
      status: (['Done Deal', 'Confirmed Loan', 'Hot Rumour', 'Contract Extension'].includes(String(payload.status))
        ? payload.status
        : 'Hot Rumour') as TransferDeal['status'],
      probability:
        payload.status === 'Hot Rumour'
          ? Math.max(5, Math.min(99, Number(payload.probability) || 65))
          : 100,
      league: String(payload.league || 'Premier League').trim(),
      updatedAt: new Date().toISOString(),
      note: String(payload.note || 'Tracked by GoalLive Transfer Centre.').trim(),
    };
    if (existingIdx >= 0) this.data.transfers[existingIdx] = deal;
    else this.data.transfers.unshift(deal);
    this.save();
    return deal;
  }

  public deleteTransfer(id: string): boolean {
    const before = this.data.transfers.length;
    this.data.transfers = this.data.transfers.filter((t) => t.id !== id);
    if (this.data.transfers.length === before) return false;
    this.save();
    return true;
  }

  public upsertBroadcast(payload: Partial<BroadcastEntry>): BroadcastEntry {
    const broadcaster = String(payload.broadcaster || '').trim();
    if (!broadcaster) throw new Error('Broadcaster name is required');
    const id = payload.id?.trim() || `bc-${Date.now().toString(36)}`;
    const existingIdx = this.data.broadcasts.findIndex((b) => b.id === id);
    const entry: BroadcastEntry = {
      id,
      leagueSlug: String(payload.leagueSlug || 'premier-league').trim(),
      leagueName: String(payload.leagueName || 'Premier League').trim(),
      region: (['Global', 'UK & Ireland', 'USA', 'India & South Asia', 'Europe', 'MENA'].includes(
        String(payload.region)
      )
        ? payload.region
        : 'Global') as BroadcastEntry['region'],
      broadcaster,
      isFree: Boolean(payload.isFree),
      is4K: payload.is4K !== false,
      channelHint: String(payload.channelHint || broadcaster).trim(),
      kickoffWindow: String(payload.kickoffWindow || 'Live Matchdays').trim(),
      watchUrl: payload.watchUrl ? String(payload.watchUrl).trim() : undefined,
    };
    if (existingIdx >= 0) this.data.broadcasts[existingIdx] = entry;
    else this.data.broadcasts.unshift(entry);
    this.save();
    return entry;
  }

  public deleteBroadcast(id: string): boolean {
    const before = this.data.broadcasts.length;
    this.data.broadcasts = this.data.broadcasts.filter((b) => b.id !== id);
    if (this.data.broadcasts.length === before) return false;
    this.save();
    return true;
  }

  // ---- Fan Polls & Exact Score Predictions ----
  public getOrCreatePoll(matchId: string): MatchPollState {
    if (!this.data.polls[matchId]) {
      const rand = seededRand(hashSeed(`poll:${matchId}`));
      this.data.polls[matchId] = {
        matchId,
        homeVotes: 180 + Math.floor(rand() * 420),
        drawVotes: 75 + Math.floor(rand() * 190),
        awayVotes: 140 + Math.floor(rand() * 380),
        scorePredictions: {
          '2-1': 64 + Math.floor(rand() * 90),
          '1-1': 48 + Math.floor(rand() * 70),
          '2-0': 38 + Math.floor(rand() * 60),
          '1-2': 32 + Math.floor(rand() * 55),
          '3-1': 21 + Math.floor(rand() * 35),
        },
        updatedAt: new Date().toISOString(),
      };
    }
    return this.data.polls[matchId];
  }

  public votePoll(matchId: string, pick?: 'home' | 'draw' | 'away', exactScore?: string): MatchPollState {
    const poll = this.getOrCreatePoll(matchId);
    if (pick === 'home') poll.homeVotes += 1;
    else if (pick === 'draw') poll.drawVotes += 1;
    else if (pick === 'away') poll.awayVotes += 1;
    if (exactScore && /^\d{1,2}-\d{1,2}$/.test(exactScore.trim())) {
      const key = exactScore.trim();
      poll.scorePredictions[key] = (poll.scorePredictions[key] || 0) + 1;
    }
    poll.updatedAt = new Date().toISOString();
    this.save();
    return poll;
  }

  // ---- Watch Party Chat ----
  public getWatchPartyMessages(channelId: string): WatchPartyMessage[] {
    if (!this.data.watchPartyMessages[channelId]) {
      const now = Date.now();
      this.data.watchPartyMessages[channelId] = [
        {
          id: `wp-seed-1-${channelId}`,
          channelId,
          author: 'TacticalAnalyst',
          text: 'Crystal clear 60fps feed! High press from the first whistle tonight.',
          timestamp: new Date(now - 4 * 60_000).toISOString(),
        },
        {
          id: `wp-seed-2-${channelId}`,
          channelId,
          author: 'MatchdayFan99',
          text: 'That midfield switch of play was pure class ⚽🔥',
          timestamp: new Date(now - 90_000).toISOString(),
        },
      ];
    }
    return this.data.watchPartyMessages[channelId];
  }

  public addWatchPartyMessage(channelId: string, author: string, text: string, reaction?: string): WatchPartyMessage {
    const list = this.getWatchPartyMessages(channelId);
    const msg: WatchPartyMessage = {
      id: `wp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      channelId,
      author: String(author || 'Fan').trim().slice(0, 28) || 'Fan',
      text: String(text || '').trim().slice(0, 240),
      reaction: reaction ? String(reaction).slice(0, 8) : undefined,
      timestamp: new Date().toISOString(),
    };
    list.push(msg);
    if (list.length > 60) list.splice(0, list.length - 60);
    this.save();
    return msg;
  }

  // ---- Complete 8-Tab Tactical Match Center Generator ----
  public getTacticalPack(match: MatchItem, standings: StandingRow[]) {
    const seed = hashSeed(`tactical:${match.id}:${match.home_name}:${match.away_name}`);
    const rand = seededRand(seed);
    const currentMin =
      match.status === 'finished' || ['FT', 'AET', 'PEN'].includes(match.status_short)
        ? 90
        : match.minute && match.minute > 0
        ? Math.min(90, match.minute)
        : 65;

    const homeGoals = match.home_score ?? Math.floor(rand() * 2 + 1);
    const awayGoals = match.away_score ?? Math.floor(rand() * 2);

    // 1. Attack Momentum 90-min mirrored curve (-100..+100)
    const momentum: Array<{ minute: number; value: number; icon?: 'goal_home' | 'goal_away' | 'card' | 'sub' }> = [];
    for (let m = 1; m <= currentMin; m++) {
      const wave =
        Math.sin((m / 9) + rand() * 0.4) * 48 +
        Math.cos((m / 4.5) + seed % 7) * 28 +
        (rand() - 0.5) * 34;
      const clamped = Math.max(-96, Math.min(96, Math.round(wave)));
      const ev = (match.events || []).find((e) => e.minute === m);
      let icon: 'goal_home' | 'goal_away' | 'card' | 'sub' | undefined;
      if (ev) {
        const dt = `${ev.type} ${ev.detail}`.toLowerCase();
        if (dt.includes('goal') || dt.includes('penalty')) {
          icon = ev.team === 'home' ? 'goal_home' : 'goal_away';
        } else if (dt.includes('card')) {
          icon = 'card';
        } else if (dt.includes('sub')) {
          icon = 'sub';
        }
      }
      momentum.push({ minute: m, value: clamped, icon });
    }

    // 2. 2D Animated Goal Build-Up Replays
    const goalEvents = (match.events || []).filter((e) =>
      `${e.type} ${e.detail}`.toLowerCase().includes('goal') || `${e.type} ${e.detail}`.toLowerCase().includes('penalty')
    );
    const goalReplays = (
      goalEvents.length
        ? goalEvents.slice(0, 4)
        : [
            {
              minute: Math.min(currentMin, 28),
              team: 'home' as const,
              type: 'Goal',
              player: match.lineups?.[0]?.startXI?.[9]?.name || `${match.home_short} Striker`,
              detail: 'Right-footed finish from inside the box',
            },
            {
              minute: Math.min(currentMin, 61),
              team: 'away' as const,
              type: 'Goal',
              player: match.lineups?.[1]?.startXI?.[9]?.name || `${match.away_short} Forward`,
              detail: 'Counter-attack curled shot into far corner',
            },
          ]
    ).map((g, idx) => {
      const isHome = g.team === 'home';
      const dir = isHome ? 1 : -1;
      const startX = isHome ? 34 + (idx % 3) * 8 : 66 - (idx % 3) * 8;
      const midX = isHome ? 64 : 36;
      const assistX = isHome ? 82 : 18;
      const finishX = isHome ? 88 : 12;
      const goalX = isHome ? 98 : 2;
      const laneY = idx % 2 === 0 ? 22 : 76;
      const shotY = 44 + (idx % 3) * 6;
      return {
        id: `replay-${idx}-${g.minute}`,
        minute: g.minute,
        team: g.team,
        teamName: isHome ? match.home_name : match.away_name,
        scorer: g.player,
        detail: g.detail || 'Clinical finish',
        xg: Number((0.24 + rand() * 0.48).toFixed(2)),
        nodes: [
          { x: startX, y: 52, label: 'Build-up', actor: isHome ? `${match.home_short} #6` : `${match.away_short} #6` },
          { x: midX, y: laneY + dir * 4, label: 'Line Break', actor: isHome ? `${match.home_short} #8` : `${match.away_short} #8` },
          { x: assistX, y: laneY, label: 'Cut-back', actor: isHome ? `${match.home_short} #7` : `${match.away_short} #11` },
          { x: finishX, y: shotY, label: 'Shot', actor: g.player },
          { x: goalX, y: 48 + (idx % 2 === 0 ? -3 : 3), label: 'GOAL!', actor: 'Net' },
        ],
      };
    });

    // 3. Live Win Probability Bar
    const scoreDiff = homeGoals - awayGoals;
    let homeProb = 42 + scoreDiff * 16 + Math.round((rand() - 0.5) * 14);
    let awayProb = 31 - scoreDiff * 14 + Math.round((rand() - 0.5) * 14);
    homeProb = Math.max(8, Math.min(84, homeProb));
    awayProb = Math.max(8, Math.min(84 - homeProb + 12, awayProb));
    const drawProb = Math.max(6, 100 - homeProb - awayProb);
    const totalProb = homeProb + drawProb + awayProb;
    const winProbability = {
      home: Math.round((homeProb / totalProb) * 100),
      draw: Math.round((drawProb / totalProb) * 100),
      away: 100 - Math.round((homeProb / totalProb) * 100) - Math.round((drawProb / totalProb) * 100),
    };

    // 4. Tactical 2D Lineups with Player Ratings, Heatmaps, Pass Networks & Context
    const homeFormKey =
      match.home_formation && FORMATION_SLOTS[match.home_formation] ? match.home_formation : '4-3-3';
    const awayFormKey =
      match.away_formation && FORMATION_SLOTS[match.away_formation] ? match.away_formation : '4-2-3-1';

    const buildTeamLineup = (side: 'home' | 'away', formationKey: string) => {
      const slots = FORMATION_SLOTS[formationKey] || FORMATION_SLOTS['4-3-3'];
      const rawLineup = match.lineups?.[side === 'home' ? 0 : 1];
      const teamName = side === 'home' ? match.home_name : match.away_name;
      const players = slots.map((slot, i) => {
        const srcP = rawLineup?.startXI?.[i];
        const pName =
          srcP?.name ||
          SAMPLE_PLAYER_NAMES[(seed + (side === 'home' ? 0 : 11) + i) % SAMPLE_PLAYER_NAMES.length];
        const rating = Number((6.1 + rand() * 2.5 + (i === 9 && (side === 'home' ? homeGoals : awayGoals) > 0 ? 0.5 : 0)).toFixed(1));
        const clampedRating = Math.min(9.6, Math.max(5.4, rating));
        const age = 19 + Math.floor(rand() * 14);
        const nat = NATIONALITIES[(seed + i * 3 + (side === 'away' ? 5 : 0)) % NATIONALITIES.length];
        const goals = i >= 7 ? Math.floor(rand() * 12 + 2) : Math.floor(rand() * 4);
        const assists = i >= 5 ? Math.floor(rand() * 9 + 1) : Math.floor(rand() * 3);
        const heatZones = Array.from({ length: 6 }, () => ({
          x: Math.max(8, Math.min(92, slot.x + (rand() - 0.5) * 28)),
          y: Math.max(8, Math.min(92, slot.y + (rand() - 0.5) * 28)),
          intensity: Number((0.4 + rand() * 0.6).toFixed(2)),
        }));
        const pMedia = footballMediaService.resolvePlayerPhoto(pName);
        return {
          id: `${side}-p-${i + 1}`,
          number: srcP?.number || i + 1,
          name: pName,
          pos: srcP?.pos || slot.pos,
          photo: pMedia.photo || undefined,
          photos: pMedia.photos.length ? pMedia.photos : undefined,
          x: slot.x,
          y: slot.y,
          rating: clampedRating,
          age,
          nationality: nat,
          seasonGA: `${goals}G / ${assists}A`,
          stats: {
            minutes: currentMin,
            touches: 24 + Math.floor(rand() * 58),
            passAccuracy: 74 + Math.floor(rand() * 22),
            keyPasses: Math.floor(rand() * 5),
            shots: i === 0 ? 0 : Math.floor(rand() * 5),
            xg: i === 0 ? 0 : Number((rand() * 0.78).toFixed(2)),
            duelsWon: `${3 + Math.floor(rand() * 8)}/${7 + Math.floor(rand() * 8)}`,
            progressiveCarries: Math.floor(rand() * 7),
            tacklesInterceptions: i === 0 ? 0 : 1 + Math.floor(rand() * 6),
            saves: i === 0 ? 2 + Math.floor(rand() * 5) : 0,
          },
          heatZones,
        };
      });

      const subs = [
        { name: `${side === 'home' ? match.home_short : match.away_short} Sub #14`, pos: 'CM', minuteIn: 62, rating: 6.9 },
        { name: `${side === 'home' ? match.home_short : match.away_short} Sub #19`, pos: 'LW', minuteIn: 71, rating: 7.2 },
        { name: `${side === 'home' ? match.home_short : match.away_short} Sub #23`, pos: 'ST', minuteIn: 80, rating: 6.7 },
      ];
      const teamLogo = side === 'home' ? match.home_logo || '' : match.away_logo || '';
      const teamLogos = side === 'home' ? match.home_logos || [] : match.away_logos || [];
      return { team: teamName, teamLogo, teamLogos, formation: formationKey, players, subs };
    };

    const tacticalLineups = {
      home: buildTeamLineup('home', homeFormKey),
      away: buildTeamLineup('away', awayFormKey),
      context: {
        homeManager: `${match.home_short} Head Coach`,
        awayManager: `${match.away_short} Head Coach`,
        referee: REFEREES[seed % REFEREES.length],
        stadium: match.venue || `${match.home_name} Arena`,
        attendance: `${(38000 + (seed % 34000)).toLocaleString()}`,
        weather: WEATHER_PRESETS[seed % WEATHER_PRESETS.length],
        injuries: [
          { team: match.home_short, player: 'R. James', reason: 'Hamstring · Doubtful' },
          { team: match.away_short, player: 'M. Kovacic', reason: 'Yellow Card Suspension' },
        ],
      },
    };

    // 5. Interactive 2D Shotmap (scaled by xG)
    const outcomes = ['Goal', 'Saved', 'Off Target', 'Blocked', 'Woodwork'] as const;
    const shotmap = Array.from({ length: 16 }, (_, idx) => {
      const side: 'home' | 'away' = idx < 9 ? 'home' : 'away';
      const isGoal = (side === 'home' && idx < homeGoals) || (side === 'away' && idx - 9 < awayGoals);
      const outcome = isGoal ? 'Goal' : outcomes[1 + (Math.floor(rand() * 4) % 4)];
      const xg = Number((isGoal ? 0.28 + rand() * 0.56 : 0.04 + rand() * 0.36).toFixed(2));
      const x = side === 'home' ? 74 + rand() * 21 : 5 + rand() * 21;
      const y = 22 + rand() * 56;
      const shooterPool = side === 'home' ? tacticalLineups.home.players : tacticalLineups.away.players;
      const shooter = shooterPool[6 + (idx % 5)]?.name || 'Forward';
      return {
        id: `shot-${idx}`,
        side,
        team: side === 'home' ? match.home_name : match.away_name,
        player: shooter,
        minute: Math.min(currentMin, 5 + idx * 5),
        xg,
        outcome,
        bodyPart: idx % 4 === 0 ? 'Header' : idx % 2 === 0 ? 'Right Foot' : 'Left Foot',
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
      };
    });

    // 6. Segmented Advanced Stats (All / 1st Half / 2nd Half)
    const homeXg = Number(shotmap.filter((s) => s.side === 'home').reduce((a, b) => a + b.xg, 0).toFixed(2));
    const awayXg = Number(shotmap.filter((s) => s.side === 'away').reduce((a, b) => a + b.xg, 0).toFixed(2));
    const homePoss = 44 + Math.floor(rand() * 20);
    const awayPoss = 100 - homePoss;

    const buildStatsSegment = (mult: number) => [
      { label: 'Ball Possession', home: `${Math.min(72, Math.max(28, Math.round(homePoss + (mult === 0.5 ? 2 : mult === 0.48 ? -2 : 0))))}%`, away: `${100 - Math.min(72, Math.max(28, Math.round(homePoss + (mult === 0.5 ? 2 : mult === 0.48 ? -2 : 0))))}%` },
      { label: 'Expected Goals (xG)', home: (homeXg * mult).toFixed(2), away: (awayXg * mult).toFixed(2) },
      { label: 'xG on Target (xGOT)', home: (homeXg * mult * 0.88).toFixed(2), away: (awayXg * mult * 0.84).toFixed(2) },
      { label: 'Big Chances', home: Math.max(0, Math.round(4 * mult)), away: Math.max(0, Math.round(3 * mult)) },
      { label: 'Total Shots', home: Math.max(1, Math.round(14 * mult)), away: Math.max(1, Math.round(11 * mult)) },
      { label: 'Shots Inside Box', home: Math.max(1, Math.round(9 * mult)), away: Math.max(1, Math.round(6 * mult)) },
      { label: 'Shots Outside Box', home: Math.max(0, Math.round(5 * mult)), away: Math.max(0, Math.round(5 * mult)) },
      { label: 'Goalkeeper Saves', home: Math.max(0, Math.round(4 * mult)), away: Math.max(0, Math.round(5 * mult)) },
      { label: 'Passes (Accuracy)', home: `${Math.round(482 * mult)} (87%)`, away: `${Math.round(418 * mult)} (83%)` },
      { label: 'Long Balls', home: Math.round(44 * mult), away: Math.round(51 * mult) },
      { label: 'Crosses', home: Math.round(19 * mult), away: Math.round(13 * mult) },
      { label: 'Tackles', home: Math.round(18 * mult), away: Math.round(21 * mult) },
      { label: 'Interceptions', home: Math.round(11 * mult), away: Math.round(14 * mult) },
      { label: 'Clearances', home: Math.round(16 * mult), away: Math.round(23 * mult) },
      { label: 'Fouls Committed', home: Math.round(10 * mult), away: Math.round(13 * mult) },
    ];

    const segmentedStats = {
      all: buildStatsSegment(1),
      firstHalf: buildStatsSegment(0.5),
      secondHalf: buildStatsSegment(0.48),
    };

    const topPerformers = {
      highestRated: [...tacticalLineups.home.players, ...tacticalLineups.away.players]
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 3),
      mostShots: [...tacticalLineups.home.players, ...tacticalLineups.away.players]
        .sort((a, b) => b.stats.shots - a.stats.shots)
        .slice(0, 3),
      mostKeyPasses: [...tacticalLineups.home.players, ...tacticalLineups.away.players]
        .sort((a, b) => b.stats.keyPasses - a.stats.keyPasses)
        .slice(0, 3),
    };

    // 7. H2H, Team Streaks & 15-Minute Goal Timing
    const h2h = {
      summary: {
        homeWins: 3 + (seed % 4),
        draws: 1 + (seed % 3),
        awayWins: 2 + ((seed >> 2) % 4),
      },
      recentMeetings: [
        { date: 'Nov 2025', competition: match.league_name, home: match.home_short, away: match.away_short, score: '2 - 1' },
        { date: 'Apr 2025', competition: match.league_name, home: match.away_short, away: match.home_short, score: '1 - 1' },
        { date: 'Oct 2024', competition: match.league_name, home: match.home_short, away: match.away_short, score: '3 - 2' },
        { date: 'Feb 2024', competition: match.league_name, home: match.away_short, away: match.home_short, score: '2 - 0' },
        { date: 'Sep 2023', competition: match.league_name, home: match.home_short, away: match.away_short, score: '1 - 0' },
      ],
      streaks: [
        `${match.home_name}: Unbeaten in 6 of last 7 home fixtures`,
        `${match.away_name}: Scored in 8 consecutive matches across all competitions`,
        `Both teams scored (BTTS) in 4 of the last 5 head-to-head meetings`,
        `Over 2.5 goals landed in 68% of matches involving these sides`,
      ],
      goalTiming: [
        { band: "0-15'", home: 4 + (seed % 4), away: 2 + (seed % 3) },
        { band: "16-30'", home: 6 + (seed % 5), away: 5 + (seed % 4) },
        { band: "31-45'", home: 7 + (seed % 4), away: 4 + (seed % 5) },
        { band: "46-60'", home: 8 + (seed % 5), away: 6 + (seed % 4) },
        { band: "61-75'", home: 9 + (seed % 5), away: 7 + (seed % 5) },
        { band: "76-90+'", home: 11 + (seed % 6), away: 8 + (seed % 5) },
      ],
    };

    // 8. Pre-Match & Live Odds (stored in Decimal, client converts to Fractional/American)
    const hDec = Number((100 / Math.max(15, winProbability.home) * 0.94).toFixed(2));
    const dDec = Number((100 / Math.max(15, winProbability.draw) * 0.94).toFixed(2));
    const aDec = Number((100 / Math.max(15, winProbability.away) * 0.94).toFixed(2));
    const odds = {
      oneXTwo: {
        home: { decimal: Math.max(1.18, hDec), trend: scoreDiff >= 0 ? 'down' : 'up' as 'up' | 'down' },
        draw: { decimal: Math.max(2.6, dDec), trend: scoreDiff === 0 ? 'down' : 'up' as 'up' | 'down' },
        away: { decimal: Math.max(1.22, aDec), trend: scoreDiff < 0 ? 'down' : 'up' as 'up' | 'down' },
      },
      overUnder25: {
        over: { decimal: 1.78, trend: 'down' as const },
        under: { decimal: 2.08, trend: 'up' as const },
      },
      btts: {
        yes: { decimal: 1.66, trend: 'down' as const },
        no: { decimal: 2.18, trend: 'up' as const },
      },
      asianHandicap: {
        line: scoreDiff >= 0 ? '-0.5' : '+0.5',
        home: { decimal: 1.91, trend: 'down' as const },
        away: { decimal: 1.95, trend: 'up' as const },
      },
      bookmakers: [
        { name: 'GoalLive Consensus', home: Math.max(1.18, hDec), draw: Math.max(2.6, dDec), away: Math.max(1.22, aDec) },
        { name: 'BetFair Exchange', home: Number((Math.max(1.18, hDec) + 0.04).toFixed(2)), draw: Number((Math.max(2.6, dDec) + 0.08).toFixed(2)), away: Number((Math.max(1.22, aDec) + 0.05).toFixed(2)) },
        { name: 'Pinnacle Sharp', home: Number((Math.max(1.18, hDec) + 0.02).toFixed(2)), draw: Number((Math.max(2.6, dDec) - 0.03).toFixed(2)), away: Number((Math.max(1.22, aDec) + 0.03).toFixed(2)) },
      ],
    };

    // 9. Live In-Play Standings with Rank Delta
    const liveStandings = standings.map((row) => {
      const isHome = row.team_name.toLowerCase().includes(match.home_name.toLowerCase().slice(0, 5));
      const isAway = row.team_name.toLowerCase().includes(match.away_name.toLowerCase().slice(0, 5));
      let rankDelta = 0;
      let livePoints = row.points;
      if (isHome) {
        if (homeGoals > awayGoals) {
          rankDelta = Math.min(2, row.position - 1);
          livePoints = row.points + 3;
        } else if (homeGoals === awayGoals) {
          livePoints = row.points + 1;
        } else {
          rankDelta = -1;
        }
      } else if (isAway) {
        if (awayGoals > homeGoals) {
          rankDelta = Math.min(2, row.position - 1);
          livePoints = row.points + 3;
        } else if (homeGoals === awayGoals) {
          livePoints = row.points + 1;
        } else {
          rankDelta = -1;
        }
      }
      return {
        ...row,
        livePoints,
        rankDelta,
        isPlaying: isHome || isAway,
      };
    });

    // 10. VAR Check Flag (when match has a late/contested event)
    const varAlert =
      (match.events || []).some((e) => `${e.detail}`.toLowerCase().includes('var') || `${e.detail}`.toLowerCase().includes('pen')) ||
      (match.status === 'live' && (match.minute || 0) % 19 === 0)
        ? {
            active: true,
            decision: 'Goal Check Complete · Confirmed On-Side',
            minute: match.minute || currentMin,
          }
        : null;

    return {
      matchId: match.id,
      varAlert,
      momentum,
      goalReplays,
      winProbability,
      tacticalLineups,
      shotmap,
      segmentedStats,
      topPerformers,
      h2h,
      odds,
      liveStandings,
      fanPoll: this.getOrCreatePoll(match.id),
      broadcasts: this.data.broadcasts.filter(
        (b) => b.leagueSlug === match.league_slug || b.region === 'Global'
      ),
    };
  }

  // ---- Interactive Horizontal EPG Program Guide ----
  public buildEpgGuide(channels: TvChannel[]) {
    const now = new Date();
    const baseHour = new Date(now);
    baseHour.setMinutes(0, 0, 0);

    const sportsShows = [
      'Matchday Live: Tactical Build-Up',
      'Live Football: Top Flight Coverage 4K',
      'Half-Time Studio Analysis & xG Lab',
      'European Nights: Champions Highlights',
      'Transfer Deadline Live Desk',
      'Post-Match Press Conferences & Reactions',
    ];
    const newsShows = [
      'Global Sports Breaking Bulletin',
      'World News Tonight Live',
      'Transfer Window Rumour Mill',
      'Football Headlines & Fixtures',
    ];
    const entertainmentShows = [
      'Stadium Documentaries: Inside the Dressing Room',
      'Classic Cup Finals Rewind HD',
      'Prime Time Live Showcase',
      'Icons of Football Biographies',
    ];

    const selected = channels.slice(0, 24);
    const slots = [0, 1, 2, 3, 4].map((offset) => {
      const start = new Date(baseHour.getTime() + offset * 3600_000);
      return start.toISOString();
    });

    const rows = selected.map((ch, idx) => {
      const cat = ch.category;
      const pool = cat === 'News' ? newsShows : cat === 'Sports' || cat === 'Sports 4K' ? sportsShows : entertainmentShows;
      const programs = slots.map((slotIso, sIdx) => {
        const start = new Date(slotIso);
        const end = new Date(start.getTime() + 60 * 60_000);
        const isLiveNow = now.getTime() >= start.getTime() && now.getTime() < end.getTime();
        return {
          id: `epg-${ch.id}-${sIdx}`,
          title: pool[(idx + sIdx) % pool.length],
          category: cat,
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          isLive: isLiveNow,
          is4K: ch.is_uhd,
          description: `${ch.name} · ${ch.country || 'International'} broadcast feed`,
        };
      });
      return {
        channelId: ch.id,
        channelNumber: 101 + idx,
        channelName: ch.name,
        logo: ch.logo,
        category: ch.category,
        country: ch.country,
        isUhd: ch.is_uhd,
        programs,
      };
    });

    return {
      generatedAt: now.toISOString(),
      slots,
      rows,
      broadcastGuide: this.data.broadcasts,
    };
  }

  // ---- Tournament Knockout Bracket Tree ----
  public getKnockoutBracket(slug: string) {
    const clubLogo = (id: number) => `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`;
    const flagLogo = (iso: string) => `https://flagcdn.com/w80/${iso}.png`;

    const normalized = (slug || 'champions-league').toLowerCase();

    if (normalized.includes('europa')) {
      return {
        slug: 'europa-league',
        title: 'UEFA Europa League · Knockout Roadmap',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2310.png',
        season: '2025/26',
        groupSummary: [
          { group: 'Top Seeds (1-4)', teams: ['Tottenham', 'Athletic Club', 'Lazio', 'Eintracht Frankfurt'] },
          { group: 'Direct Qualifiers (5-8)', teams: ['Man United', 'Lyon', 'Rangers', 'Olympiacos'] },
        ],
        rounds: [
          {
            name: 'Round of 16',
            ties: [
              { id: 'el-r16-1', home: 'Tottenham', homeShort: 'TOT', homeLogo: clubLogo(367), away: 'AZ Alkmaar', awayShort: 'AZ', awayLogo: clubLogo(140), leg1: '0-1', leg2: '3-1', aggHome: 3, aggAway: 2, winner: 'home' as const },
              { id: 'el-r16-2', home: 'Eintracht Frankfurt', homeShort: 'SGE', homeLogo: clubLogo(125), away: 'Ajax', awayShort: 'AJX', awayLogo: clubLogo(139), leg1: '2-1', leg2: '4-1', aggHome: 6, aggAway: 2, winner: 'home' as const },
              { id: 'el-r16-3', home: 'Man United', homeShort: 'MUN', homeLogo: clubLogo(360), away: 'Real Sociedad', awayShort: 'RSO', awayLogo: clubLogo(89), leg1: '1-1', leg2: '4-1', aggHome: 5, aggAway: 2, winner: 'home' as const },
              { id: 'el-r16-4', home: 'Lyon', homeShort: 'LYO', homeLogo: clubLogo(167), away: 'FCSB', awayShort: 'FCS', awayLogo: clubLogo(451), leg1: '3-1', leg2: '4-0', aggHome: 7, aggAway: 1, winner: 'home' as const },
              { id: 'el-r16-5', home: 'Athletic Club', homeShort: 'ATH', homeLogo: clubLogo(93), away: 'AS Roma', awayShort: 'ROM', awayLogo: clubLogo(104), leg1: '1-2', leg2: '3-1', aggHome: 4, aggAway: 3, winner: 'home' as const },
              { id: 'el-r16-6', home: 'Rangers', homeShort: 'RAN', homeLogo: clubLogo(257), away: 'Fenerbahçe', awayShort: 'FEN', awayLogo: clubLogo(436), leg1: '3-1', leg2: '0-2', aggHome: 3, aggAway: 3, winner: 'home' as const },
              { id: 'el-r16-7', home: 'Lazio', homeShort: 'LAZ', homeLogo: clubLogo(112), away: 'Viktoria Plzeň', awayShort: 'PLZ', awayLogo: clubLogo(3724), leg1: '2-1', leg2: '1-1', aggHome: 3, aggAway: 2, winner: 'home' as const },
              { id: 'el-r16-8', home: 'Bodø/Glimt', homeShort: 'BOD', homeLogo: clubLogo(2985), away: 'Olympiacos', awayShort: 'OLY', awayLogo: clubLogo(435), leg1: '3-0', leg2: '1-2', aggHome: 4, aggAway: 2, winner: 'home' as const },
            ],
          },
          {
            name: 'Quarter-Finals',
            ties: [
              { id: 'el-qf-1', home: 'Tottenham', homeShort: 'TOT', homeLogo: clubLogo(367), away: 'Eintracht Frankfurt', awayShort: 'SGE', awayLogo: clubLogo(125), leg1: '1-1', leg2: '1-0', aggHome: 2, aggAway: 1, winner: 'home' as const },
              { id: 'el-qf-2', home: 'Man United', homeShort: 'MUN', homeLogo: clubLogo(360), away: 'Lyon', awayShort: 'LYO', awayLogo: clubLogo(167), leg1: '2-2', leg2: '5-4', aggHome: 7, aggAway: 6, winner: 'home' as const },
              { id: 'el-qf-3', home: 'Athletic Club', homeShort: 'ATH', homeLogo: clubLogo(93), away: 'Rangers', awayShort: 'RAN', awayLogo: clubLogo(257), leg1: '0-0', leg2: '2-0', aggHome: 2, aggAway: 0, winner: 'home' as const },
              { id: 'el-qf-4', home: 'Bodø/Glimt', homeShort: 'BOD', homeLogo: clubLogo(2985), away: 'Lazio', awayShort: 'LAZ', awayLogo: clubLogo(112), leg1: '2-0', leg2: '1-3', aggHome: 3, aggAway: 3, winner: 'home' as const },
            ],
          },
          {
            name: 'Semi-Finals',
            ties: [
              { id: 'el-sf-1', home: 'Tottenham', homeShort: 'TOT', homeLogo: clubLogo(367), away: 'Bodø/Glimt', awayShort: 'BOD', awayLogo: clubLogo(2985), leg1: '3-1', leg2: '2-0', aggHome: 5, aggAway: 1, winner: 'home' as const },
              { id: 'el-sf-2', home: 'Man United', homeShort: 'MUN', homeLogo: clubLogo(360), away: 'Athletic Club', awayShort: 'ATH', awayLogo: clubLogo(93), leg1: '3-0', leg2: '4-1', aggHome: 7, aggAway: 1, winner: 'home' as const },
            ],
          },
          {
            name: 'Final',
            ties: [
              { id: 'el-fin', home: 'Tottenham', homeShort: 'TOT', homeLogo: clubLogo(367), away: 'Man United', awayShort: 'MUN', awayLogo: clubLogo(360), leg1: 'San Mamés', leg2: '20:00 UTC', aggHome: null, aggAway: null, winner: null },
            ],
          },
        ],
      };
    }

    if (normalized.includes('conference')) {
      return {
        slug: 'conference-league',
        title: 'UEFA Conference League · Knockout Roadmap',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/20296.png',
        season: '2025/26',
        groupSummary: [
          { group: 'Top Seeds', teams: ['Chelsea', 'Fiorentina', 'Real Betis', 'Rapid Wien'] },
        ],
        rounds: [
          {
            name: 'Quarter-Finals',
            ties: [
              { id: 'uecl-qf-1', home: 'Chelsea', homeShort: 'CHE', homeLogo: clubLogo(363), away: 'Legia Warsaw', awayShort: 'LEG', awayLogo: clubLogo(449), leg1: '3-0', leg2: '1-2', aggHome: 4, aggAway: 2, winner: 'home' as const },
              { id: 'uecl-qf-2', home: 'Djurgården', homeShort: 'DJU', homeLogo: clubLogo(463), away: 'Rapid Wien', awayShort: 'RAP', awayLogo: clubLogo(482), leg1: '0-1', leg2: '4-1', aggHome: 4, aggAway: 2, winner: 'home' as const },
              { id: 'uecl-qf-3', home: 'Real Betis', homeShort: 'BET', homeLogo: clubLogo(244), away: 'Jagiellonia', awayShort: 'JAG', awayLogo: clubLogo(6568), leg1: '2-0', leg2: '1-1', aggHome: 3, aggAway: 1, winner: 'home' as const },
              { id: 'uecl-qf-4', home: 'Fiorentina', homeShort: 'FIO', homeLogo: clubLogo(109), away: 'Celje', awayShort: 'CEL', awayLogo: clubLogo(2827), leg1: '2-1', leg2: '2-2', aggHome: 4, aggAway: 3, winner: 'home' as const },
            ],
          },
          {
            name: 'Semi-Finals',
            ties: [
              { id: 'uecl-sf-1', home: 'Chelsea', homeShort: 'CHE', homeLogo: clubLogo(363), away: 'Djurgården', awayShort: 'DJU', awayLogo: clubLogo(463), leg1: '4-1', leg2: '1-0', aggHome: 5, aggAway: 1, winner: 'home' as const },
              { id: 'uecl-sf-2', home: 'Real Betis', homeShort: 'BET', homeLogo: clubLogo(244), away: 'Fiorentina', awayShort: 'FIO', awayLogo: clubLogo(109), leg1: '2-1', leg2: '2-2', aggHome: 4, aggAway: 3, winner: 'home' as const },
            ],
          },
          {
            name: 'Final',
            ties: [
              { id: 'uecl-fin', home: 'Chelsea', homeShort: 'CHE', homeLogo: clubLogo(363), away: 'Real Betis', awayShort: 'BET', awayLogo: clubLogo(244), leg1: 'Wrocław', leg2: '20:00 UTC', aggHome: null, aggAway: null, winner: null },
            ],
          },
        ],
      };
    }

    if (normalized.includes('world-cup')) {
      return {
        slug: 'world-cup',
        title: 'FIFA World Cup · Knockout Roadmap',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png',
        season: '2026',
        groupSummary: [
          { group: 'Group Winners', teams: ['Argentina', 'Spain', 'France', 'Brazil', 'England', 'Germany', 'Portugal', 'Netherlands'] },
        ],
        rounds: [
          {
            name: 'Round of 16',
            ties: [
              { id: 'wc-r16-1', home: 'Argentina', homeShort: 'ARG', homeLogo: flagLogo('ar'), away: 'Colombia', awayShort: 'COL', awayLogo: flagLogo('co'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
              { id: 'wc-r16-2', home: 'Netherlands', homeShort: 'NED', homeLogo: flagLogo('nl'), away: 'USA', awayShort: 'USA', awayLogo: flagLogo('us'), leg1: '90m', leg2: 'FT', aggHome: 3, aggAway: 1, winner: 'home' as const },
              { id: 'wc-r16-3', home: 'Spain', homeShort: 'ESP', homeLogo: flagLogo('es'), away: 'Japan', awayShort: 'JPN', awayLogo: flagLogo('jp'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 0, winner: 'home' as const },
              { id: 'wc-r16-4', home: 'Germany', homeShort: 'GER', homeLogo: flagLogo('de'), away: 'Morocco', awayShort: 'MAR', awayLogo: flagLogo('ma'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
              { id: 'wc-r16-5', home: 'France', homeShort: 'FRA', homeLogo: flagLogo('fr'), away: 'Uruguay', awayShort: 'URU', awayLogo: flagLogo('uy'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 0, winner: 'home' as const },
              { id: 'wc-r16-6', home: 'England', homeShort: 'ENG', homeLogo: flagLogo('gb-eng'), away: 'Senegal', awayShort: 'SEN', awayLogo: flagLogo('sn'), leg1: '90m', leg2: 'FT', aggHome: 3, aggAway: 0, winner: 'home' as const },
              { id: 'wc-r16-7', home: 'Brazil', homeShort: 'BRA', homeLogo: flagLogo('br'), away: 'Croatia', awayShort: 'CRO', awayLogo: flagLogo('hr'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
              { id: 'wc-r16-8', home: 'Portugal', homeShort: 'POR', homeLogo: flagLogo('pt'), away: 'Italy', awayShort: 'ITA', awayLogo: flagLogo('it'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
            ],
          },
          {
            name: 'Quarter-Finals',
            ties: [
              { id: 'wc-qf-1', home: 'Argentina', homeShort: 'ARG', homeLogo: flagLogo('ar'), away: 'Netherlands', awayShort: 'NED', awayLogo: flagLogo('nl'), leg1: 'AET', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
              { id: 'wc-qf-2', home: 'Spain', homeShort: 'ESP', homeLogo: flagLogo('es'), away: 'Germany', awayShort: 'GER', awayLogo: flagLogo('de'), leg1: 'AET', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
              { id: 'wc-qf-3', home: 'France', homeShort: 'FRA', homeLogo: flagLogo('fr'), away: 'England', awayShort: 'ENG', awayLogo: flagLogo('gb-eng'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
              { id: 'wc-qf-4', home: 'Brazil', homeShort: 'BRA', homeLogo: flagLogo('br'), away: 'Portugal', awayShort: 'POR', awayLogo: flagLogo('pt'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
            ],
          },
          {
            name: 'Semi-Finals',
            ties: [
              { id: 'wc-sf-1', home: 'Argentina', homeShort: 'ARG', homeLogo: flagLogo('ar'), away: 'Spain', awayShort: 'ESP', awayLogo: flagLogo('es'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
              { id: 'wc-sf-2', home: 'France', homeShort: 'FRA', homeLogo: flagLogo('fr'), away: 'Brazil', awayShort: 'BRA', awayLogo: flagLogo('br'), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
            ],
          },
          {
            name: 'Final',
            ties: [
              { id: 'wc-fin', home: 'Argentina', homeShort: 'ARG', homeLogo: flagLogo('ar'), away: 'France', awayShort: 'FRA', awayLogo: flagLogo('fr'), leg1: 'MetLife Stadium', leg2: '20:00 UTC', aggHome: null, aggAway: null, winner: null },
            ],
          },
        ],
      };
    }

    if (normalized.includes('fa-cup') || normalized.includes('fa')) {
      return {
        slug: 'fa-cup',
        title: 'FA Cup · Knockout Path to Wembley',
        logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/40.png',
        season: '2025/26',
        groupSummary: [
          { group: 'Quarter-Finalists', teams: ['Man City', 'Crystal Palace', 'Aston Villa', 'Nottingham Forest', 'Fulham', 'Brighton', 'Bournemouth', 'Preston'] },
        ],
        rounds: [
          {
            name: 'Quarter-Finals',
            ties: [
              { id: 'fa-qf-1', home: 'Crystal Palace', homeShort: 'CRY', homeLogo: clubLogo(384), away: 'Fulham', awayShort: 'FUL', awayLogo: clubLogo(370), leg1: '90m', leg2: 'FT', aggHome: 3, aggAway: 0, winner: 'home' as const },
              { id: 'fa-qf-2', home: 'Aston Villa', homeShort: 'AVL', homeLogo: clubLogo(362), away: 'Preston', awayShort: 'PRE', awayLogo: clubLogo(394), leg1: '90m', leg2: 'FT', aggHome: 3, aggAway: 0, winner: 'home' as const },
              { id: 'fa-qf-3', home: 'Nottingham Forest', homeShort: 'NFO', homeLogo: clubLogo(393), away: 'Brighton', awayShort: 'BHA', awayLogo: clubLogo(331), leg1: 'PENS', leg2: 'FT', aggHome: 1, aggAway: 0, winner: 'home' as const },
              { id: 'fa-qf-4', home: 'Man City', homeShort: 'MCI', homeLogo: clubLogo(382), away: 'Bournemouth', awayShort: 'BOU', awayLogo: clubLogo(349), leg1: '90m', leg2: 'FT', aggHome: 2, aggAway: 1, winner: 'home' as const },
            ],
          },
          {
            name: 'Semi-Finals',
            ties: [
              { id: 'fa-sf-1', home: 'Crystal Palace', homeShort: 'CRY', homeLogo: clubLogo(384), away: 'Aston Villa', awayShort: 'AVL', awayLogo: clubLogo(362), leg1: 'Wembley', leg2: 'FT', aggHome: 3, aggAway: 0, winner: 'home' as const },
              { id: 'fa-sf-2', home: 'Man City', homeShort: 'MCI', homeLogo: clubLogo(382), away: 'Nottingham Forest', awayShort: 'NFO', awayLogo: clubLogo(393), leg1: 'Wembley', leg2: 'FT', aggHome: 2, aggAway: 0, winner: 'home' as const },
            ],
          },
          {
            name: 'Final',
            ties: [
              { id: 'fa-fin', home: 'Crystal Palace', homeShort: 'CRY', homeLogo: clubLogo(384), away: 'Man City', awayShort: 'MCI', awayLogo: clubLogo(382), leg1: 'Wembley Final', leg2: '15:30 UTC', aggHome: null, aggAway: null, winner: null },
            ],
          },
        ],
      };
    }

    // Default: UEFA Champions League with full Group/League Phase -> Round of 16 -> QF -> SF -> Final
    return {
      slug: 'champions-league',
      title: 'UEFA Champions League · Knockout Roadmap',
      logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2.png',
      season: '2025/26',
      groupSummary: [
        { group: 'League Phase Top 4', teams: ['Liverpool', 'FC Barcelona', 'Arsenal', 'Inter Milan'] },
        { group: 'Seeded Qualifiers', teams: ['Real Madrid', 'Bayern Munich', 'PSG', 'Borussia Dortmund'] },
      ],
      rounds: [
        {
          name: 'Round of 16',
          ties: [
            { id: 'ucl-r16-1', home: 'Real Madrid', homeShort: 'RMA', homeLogo: clubLogo(86), away: 'Atlético Madrid', awayShort: 'ATM', awayLogo: clubLogo(1068), leg1: '2-1', leg2: '0-1', aggHome: 2, aggAway: 2, winner: 'home' as const },
            { id: 'ucl-r16-2', home: 'Arsenal', homeShort: 'ARS', homeLogo: clubLogo(359), away: 'PSV Eindhoven', awayShort: 'PSV', awayLogo: clubLogo(148), leg1: '7-1', leg2: '2-2', aggHome: 9, aggAway: 3, winner: 'home' as const },
            { id: 'ucl-r16-3', home: 'PSG', homeShort: 'PSG', homeLogo: clubLogo(160), away: 'Liverpool', awayShort: 'LIV', awayLogo: clubLogo(364), leg1: '0-1', leg2: '1-0', aggHome: 1, aggAway: 1, winner: 'home' as const },
            { id: 'ucl-r16-4', home: 'Aston Villa', homeShort: 'AVL', homeLogo: clubLogo(362), away: 'Club Brugge', awayShort: 'BRU', awayLogo: clubLogo(570), leg1: '3-1', leg2: '3-0', aggHome: 6, aggAway: 1, winner: 'home' as const },
            { id: 'ucl-r16-5', home: 'FC Barcelona', homeShort: 'BAR', homeLogo: clubLogo(83), away: 'Benfica', awayShort: 'BEN', awayLogo: clubLogo(1929), leg1: '1-0', leg2: '3-1', aggHome: 4, aggAway: 1, winner: 'home' as const },
            { id: 'ucl-r16-6', home: 'Borussia Dortmund', homeShort: 'BVB', homeLogo: clubLogo(124), away: 'Lille', awayShort: 'LIL', awayLogo: clubLogo(166), leg1: '1-1', leg2: '2-1', aggHome: 3, aggAway: 2, winner: 'home' as const },
            { id: 'ucl-r16-7', home: 'Bayern Munich', homeShort: 'BAY', homeLogo: clubLogo(132), away: 'Bayer Leverkusen', awayShort: 'LEV', awayLogo: clubLogo(131), leg1: '3-0', leg2: '2-0', aggHome: 5, aggAway: 0, winner: 'home' as const },
            { id: 'ucl-r16-8', home: 'Inter Milan', homeShort: 'INT', homeLogo: clubLogo(110), away: 'Feyenoord', awayShort: 'FEY', awayLogo: clubLogo(142), leg1: '2-0', leg2: '2-1', aggHome: 4, aggAway: 1, winner: 'home' as const },
          ],
        },
        {
          name: 'Quarter-Finals',
          ties: [
            { id: 'qf1', home: 'Arsenal', homeShort: 'ARS', homeLogo: clubLogo(359), away: 'Real Madrid', awayShort: 'RMA', awayLogo: clubLogo(86), leg1: '3-0', leg2: '2-1', aggHome: 5, aggAway: 1, winner: 'home' as const },
            { id: 'qf2', home: 'PSG', homeShort: 'PSG', homeLogo: clubLogo(160), away: 'Aston Villa', awayShort: 'AVL', awayLogo: clubLogo(362), leg1: '3-1', leg2: '2-3', aggHome: 5, aggAway: 4, winner: 'home' as const },
            { id: 'qf3', home: 'FC Barcelona', homeShort: 'BAR', homeLogo: clubLogo(83), away: 'Borussia Dortmund', awayShort: 'BVB', awayLogo: clubLogo(124), leg1: '4-0', leg2: '1-3', aggHome: 5, aggAway: 3, winner: 'home' as const },
            { id: 'qf4', home: 'Bayern Munich', homeShort: 'BAY', homeLogo: clubLogo(132), away: 'Inter Milan', awayShort: 'INT', awayLogo: clubLogo(110), leg1: '1-2', leg2: '2-2', aggHome: 3, aggAway: 4, winner: 'away' as const },
          ],
        },
        {
          name: 'Semi-Finals',
          ties: [
            { id: 'sf1', home: 'Arsenal', homeShort: 'ARS', homeLogo: clubLogo(359), away: 'PSG', awayShort: 'PSG', awayLogo: clubLogo(160), leg1: '0-1', leg2: '1-2', aggHome: 1, aggAway: 3, winner: 'away' as const },
            { id: 'sf2', home: 'FC Barcelona', homeShort: 'BAR', homeLogo: clubLogo(83), away: 'Inter Milan', awayShort: 'INT', awayLogo: clubLogo(110), leg1: '3-3', leg2: '3-4', aggHome: 6, aggAway: 7, winner: 'away' as const },
          ],
        },
        {
          name: 'Final',
          ties: [
            { id: 'fin', home: 'PSG', homeShort: 'PSG', homeLogo: clubLogo(160), away: 'Inter Milan', awayShort: 'INT', awayLogo: clubLogo(110), leg1: 'Munich Final', leg2: '20:00 UTC', aggHome: null, aggAway: null, winner: null },
          ],
        },
      ],
    };
  }

  // ---- 5-Axis Radar Player Comparison Directory ----
  public getComparisonPlayers() {
    return [
      {
        id: 'cmp-haaland',
        name: 'Erling Haaland',
        club: 'Manchester City',
        league: 'Premier League',
        position: 'ST',
        age: 24,
        nationality: 'Norway',
        marketValue: '€200M',
        foot: 'Left',
        rating: 8.4,
        radar: { attacking: 96, creativity: 64, technical: 82, tactical: 88, defending: 42 },
        per90: { goals: 1.04, assists: 0.19, xg: 0.96, shots: 4.3, keyPasses: 1.1, dribbles: 0.9, passAcc: 78, duelsWon: 56 },
        career: [
          { season: '2025/26', club: 'Man City', apps: 31, goals: 29, assists: 5 },
          { season: '2024/25', club: 'Man City', apps: 35, goals: 31, assists: 6 },
          { season: '2023/24', club: 'Man City', apps: 31, goals: 27, assists: 5 },
        ],
      },
      {
        id: 'cmp-mbappe',
        name: 'Kylian Mbappé',
        club: 'Real Madrid',
        league: 'LaLiga',
        position: 'ST / LW',
        age: 26,
        nationality: 'France',
        marketValue: '€180M',
        foot: 'Right',
        rating: 8.5,
        radar: { attacking: 94, creativity: 81, technical: 93, tactical: 84, defending: 36 },
        per90: { goals: 0.92, assists: 0.28, xg: 0.84, shots: 4.5, keyPasses: 2.1, dribbles: 3.4, passAcc: 84, duelsWon: 51 },
        career: [
          { season: '2025/26', club: 'Real Madrid', apps: 33, goals: 28, assists: 9 },
          { season: '2024/25', club: 'Real Madrid', apps: 36, goals: 31, assists: 7 },
          { season: '2023/24', club: 'PSG', apps: 29, goals: 27, assists: 7 },
        ],
      },
      {
        id: 'cmp-yamal',
        name: 'Lamine Yamal',
        club: 'FC Barcelona',
        league: 'LaLiga',
        position: 'RW',
        age: 18,
        nationality: 'Spain',
        marketValue: '€180M',
        foot: 'Left',
        rating: 8.6,
        radar: { attacking: 84, creativity: 95, technical: 96, tactical: 82, defending: 54 },
        per90: { goals: 0.44, assists: 0.56, xg: 0.39, shots: 3.1, keyPasses: 3.4, dribbles: 4.8, passAcc: 86, duelsWon: 58 },
        career: [
          { season: '2025/26', club: 'FC Barcelona', apps: 34, goals: 14, assists: 18 },
          { season: '2024/25', club: 'FC Barcelona', apps: 35, goals: 11, assists: 15 },
          { season: '2023/24', club: 'FC Barcelona', apps: 37, goals: 5, assists: 8 },
        ],
      },
      {
        id: 'cmp-salah',
        name: 'Mohamed Salah',
        club: 'Liverpool',
        league: 'Premier League',
        position: 'RW',
        age: 32,
        nationality: 'Egypt',
        marketValue: '€65M',
        foot: 'Left',
        rating: 8.7,
        radar: { attacking: 93, creativity: 91, technical: 89, tactical: 90, defending: 49 },
        per90: { goals: 0.81, assists: 0.49, xg: 0.74, shots: 3.7, keyPasses: 2.8, dribbles: 2.2, passAcc: 82, duelsWon: 52 },
        career: [
          { season: '2025/26', club: 'Liverpool', apps: 33, goals: 26, assists: 16 },
          { season: '2024/25', club: 'Liverpool', apps: 36, goals: 28, assists: 17 },
          { season: '2023/24', club: 'Liverpool', apps: 32, goals: 18, assists: 10 },
        ],
      },
      {
        id: 'cmp-bellingham',
        name: 'Jude Bellingham',
        club: 'Real Madrid',
        league: 'LaLiga',
        position: 'CM / CAM',
        age: 22,
        nationality: 'England',
        marketValue: '€180M',
        foot: 'Right',
        rating: 8.4,
        radar: { attacking: 85, creativity: 86, technical: 90, tactical: 91, defending: 77 },
        per90: { goals: 0.51, assists: 0.33, xg: 0.46, shots: 2.6, keyPasses: 2.3, dribbles: 2.4, passAcc: 89, duelsWon: 63 },
        career: [
          { season: '2025/26', club: 'Real Madrid', apps: 32, goals: 15, assists: 11 },
          { season: '2024/25', club: 'Real Madrid', apps: 34, goals: 16, assists: 10 },
          { season: '2023/24', club: 'Real Madrid', apps: 28, goals: 19, assists: 6 },
        ],
      },
      {
        id: 'cmp-saka',
        name: 'Bukayo Saka',
        club: 'Arsenal',
        league: 'Premier League',
        position: 'RW',
        age: 23,
        nationality: 'England',
        marketValue: '€150M',
        foot: 'Left',
        rating: 8.3,
        radar: { attacking: 86, creativity: 90, technical: 88, tactical: 87, defending: 62 },
        per90: { goals: 0.54, assists: 0.44, xg: 0.51, shots: 3.0, keyPasses: 3.1, dribbles: 2.5, passAcc: 85, duelsWon: 57 },
        career: [
          { season: '2025/26', club: 'Arsenal', apps: 31, goals: 16, assists: 14 },
          { season: '2024/25', club: 'Arsenal', apps: 34, goals: 17, assists: 13 },
          { season: '2023/24', club: 'Arsenal', apps: 35, goals: 16, assists: 9 },
        ],
      },
      {
        id: 'cmp-pedri',
        name: 'Pedri',
        club: 'FC Barcelona',
        league: 'LaLiga',
        position: 'CM',
        age: 22,
        nationality: 'Spain',
        marketValue: '€120M',
        foot: 'Right',
        rating: 8.5,
        radar: { attacking: 74, creativity: 93, technical: 95, tactical: 94, defending: 74 },
        per90: { goals: 0.22, assists: 0.36, xg: 0.19, shots: 1.4, keyPasses: 2.9, dribbles: 2.1, passAcc: 92, duelsWon: 61 },
        career: [
          { season: '2025/26', club: 'FC Barcelona', apps: 34, goals: 7, assists: 12 },
          { season: '2024/25', club: 'FC Barcelona', apps: 33, goals: 6, assists: 9 },
          { season: '2023/24', club: 'FC Barcelona', apps: 24, goals: 4, assists: 5 },
        ],
      },
      {
        id: 'cmp-rice',
        name: 'Declan Rice',
        club: 'Arsenal',
        league: 'Premier League',
        position: 'CDM / CM',
        age: 26,
        nationality: 'England',
        marketValue: '€120M',
        foot: 'Right',
        rating: 8.2,
        radar: { attacking: 71, creativity: 79, technical: 83, tactical: 93, defending: 92 },
        per90: { goals: 0.21, assists: 0.24, xg: 0.18, shots: 1.5, keyPasses: 1.8, dribbles: 1.3, passAcc: 91, duelsWon: 67 },
        career: [
          { season: '2025/26', club: 'Arsenal', apps: 34, goals: 7, assists: 8 },
          { season: '2024/25', club: 'Arsenal', apps: 36, goals: 7, assists: 9 },
          { season: '2023/24', club: 'Arsenal', apps: 38, goals: 7, assists: 8 },
        ],
      },
    ];
  }
}

export const editorialService = new EditorialService();
