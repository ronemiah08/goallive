import crypto from 'node:crypto';
import type { ChannelCategory, DuplicateCandidate, RawDiscoveredEntry, StreamProtocol } from './types.ts';

const QUALITY_TOKENS = new Set([
  'hd',
  'fhd',
  'uhd',
  '4k',
  '8k',
  'sd',
  'hevc',
  'h264',
  'h265',
  'avc',
  '1080p',
  '1080i',
  '720p',
  '576p',
  '480p',
  '360p',
  '60fps',
  '50fps',
  'raw',
  'vip',
  'backup',
  'alt',
  'mirror',
  'low',
  'high',
  'p13',
  'live',
  'tv',
]);

const EDITION_OR_SUBBRAND_TOKENS = new Set([
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '24',
  'select',
  'extra',
  'plus',
  'max',
  'gold',
  'prime',
  'ultimate',
  'main',
  'event',
  'premier',
  'league',
  'f1',
  'football',
  'cricket',
  'tennis',
  'golf',
  'arena',
  'mix',
  'news',
  'world',
  'arabic',
  'english',
  'bangla',
  'hindi',
  'urdu',
  'spanish',
  'espanol',
  'deportes',
  'action',
  'cinema',
  'movies',
  'kids',
  'music',
  'documentary',
  'bundesliga',
  'laliga',
  'laliga2',
  'campeones',
  'foot',
  'uhd1',
  'uhd2',
]);

const COUNTRY_NAME_SUFFIXES: Record<string, string> = {
  bangladesh: 'BD',
  bd: 'BD',
  india: 'IN',
  in: 'IN',
  uk: 'GB',
  gb: 'GB',
  usa: 'US',
  us: 'US',
  qatar: 'QA',
  uae: 'AE',
  saudi: 'SA',
  pakistan: 'PK',
  germany: 'DE',
  spain: 'ES',
  france: 'FR',
  italy: 'IT',
};

const COUNTRY_NAME_NOISE = new Set(Object.keys(COUNTRY_NAME_SUFFIXES));

const KNOWN_BANGLADESH_KEYS = new Set([
  'tsport',
  'tsports',
  'gazitv',
  'gtv',
  'somoy',
  'somoynews',
  'jamuna',
  'ekattor',
  'maasranga',
  'channeli',
  'atnbangla',
  'atnnews',
  'desh',
  'duronto',
  'boishakhi',
  'bijoy',
  'dbcnews',
  'ananda',
  'asian',
  'channel9',
  'my',
  'mytv',
  'n',
  'ntv',
  'btv',
  'btvworld',
  'banglavision',
  'ekushey',
  'independent',
  'channel24',
  'nagorik',
  'nexus',
  'rtv',
]);

export interface ChannelIdentitySignature {
  canonicalDisplay: string;
  baseKey: string;
  editionKey: string;
  tokens: string[];
  epgBase: string;
  country: string;
  language: string;
  logoNormalized: string;
}

export function slugId(input: string): string {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, 12);
}

export function detectStreamProtocol(url: string): StreamProtocol {
  const lower = url.toLowerCase();
  if (lower.includes('youtube.com/') || lower.includes('youtu.be/')) return 'youtube';
  if (lower.includes('twitch.tv/')) return 'twitch';
  if (lower.includes('.mpd')) return 'dash';
  if (
    lower.includes('.m3u8') ||
    lower.includes('.m3u') ||
    lower.includes('.livx') ||
    lower.includes('manifest') ||
    lower.includes('chunklist') ||
    lower.includes('/hls/') ||
    lower.includes('playlist')
  ) {
    return 'hls';
  }
  return 'direct';
}

export function inferResolutionHint(name: string): string | null {
  const lower = name.toLowerCase();
  if (/\b(4k|2160p|uhd)\b/.test(lower)) return '2160p';
  if (/\b1080[pi]?\b|\bfhd\b/.test(lower)) return '1080p';
  if (/\b720p\b|\bhd\b/.test(lower)) return '720p';
  if (/\b480p\b|\bsd\b/.test(lower)) return '480p';
  return null;
}

const LANG_ALIASES: Record<string, string> = {
  bengali: 'bn',
  bangla: 'bn',
  ben: 'bn',
  english: 'en',
  eng: 'en',
  hindi: 'hi',
  hin: 'hi',
  arabic: 'ar',
  ara: 'ar',
  urdu: 'ur',
  urd: 'ur',
  spanish: 'es',
  espanol: 'es',
  spa: 'es',
  french: 'fr',
  francais: 'fr',
  fre: 'fr',
  fra: 'fr',
  german: 'de',
  deutsch: 'de',
  ger: 'de',
  deu: 'de',
  turkish: 'tr',
  tur: 'tr',
};

export function inferLanguage(rawLang: string, country: string, name: string, group: string): string {
  const clean = rawLang.trim().toLowerCase().split(/[;,/]/)[0]?.trim() || '';
  if (clean) return (LANG_ALIASES[clean] || clean).slice(0, 24);
  const txt = `${name} ${group}`.toLowerCase();
  if (/\b(bangla|bengali|bd)\b/.test(txt) || country === 'BD') return 'bn';
  if (/\b(hindi)\b/.test(txt)) return 'hi';
  if (/\b(arabic|al jazeera|alarabiya|mbc|ssc)\b/.test(txt)) return 'ar';
  if (/\b(spanish|espanol|deportes|laliga|movistar)\b/.test(txt) || country === 'ES') return 'es';
  if (/\b(french|francais|canal\+)\b/.test(txt) || country === 'FR') return 'fr';
  if (/\b(german|deutsch|bundesliga)\b/.test(txt) || country === 'DE') return 'de';
  if (country === 'GB' || country === 'US' || country === 'AU' || country === 'CA') return 'en';
  return '';
}

export function classifyCategory(
  name: string,
  group: string,
  country: string,
  sourcePack: string
): ChannelCategory {
  const lowerName = name.toLowerCase();
  const lowerGroup = group.toLowerCase();
  const cUp = country.toUpperCase();

  if (sourcePack === 'uk-sports-uhd' || /\b(4k|uhd)\b/.test(lowerName)) {
    if (
      lowerGroup.includes('sport') ||
      /\b(sport|sky|tnt|bt |laliga|bundesliga|canal|eleven|hubpremier|campeones|t[\s-]?sports?)\b/.test(lowerName) ||
      lowerName.includes('欧冠') ||
      lowerName.includes('体育')
    ) {
      return 'Sports 4K';
    }
  }

  if (
    sourcePack === 'iptv-org-sports' ||
    lowerGroup.includes('sport') ||
    /\b(sport|sports|football|soccer|bein|espn|dazn|racing|golf|nba|arena|tnt|roland garros|t[\s-]?sports?|a[\s-]?sports?|asports|gtv|gazi[\s_]?tv|ptv[\s-]?sports?|star sports|sony sports|sony ten|eurosport|willow|cricket)\b/.test(
      lowerName
    ) ||
    lowerName.includes('体育') ||
    lowerName.includes('欧冠') ||
    lowerName.includes('随机明天')
  ) {
    return 'Sports';
  }

  if (
    lowerGroup.includes('documentary') ||
    lowerGroup.includes('science') ||
    lowerGroup.includes('nature') ||
    /\b(discovery|national geographic|nat geo|animal planet|history channel|smithsonian|curiosity)\b/.test(lowerName)
  ) {
    return 'Documentary';
  }

  if (
    lowerGroup.includes('kids') ||
    lowerGroup.includes('cartoon') ||
    lowerGroup.includes('animation') ||
    /\b(cartoon network|nickelodeon|nick jr|disney channel|disney jr|boomerang|duronto|pogo|baby tv|cbeebies|cbbc|gulli|spacetoon|mbc 3|mbc3|hungama|sonic nick)\b/.test(
      lowerName
    )
  ) {
    return 'Kids';
  }

  if (
    lowerGroup.includes('movie') ||
    lowerGroup.includes('cinema') ||
    lowerGroup.includes('film') ||
    /\b(movies|movie|cinema|cinemax|hbo|star movies|star gold|sony max|zee cinema|zee action|rotana cinema|rotana aflam|mbc 2|mbc2|mbc max|mbc action|fox movies|b4u movies|colors cineplex|filmy|hollywood|bollywood|movistar cine|canal\+ cine|sky cinema|paramount network|tcm)\b/.test(
      lowerName
    )
  ) {
    return 'Movies';
  }

  if (
    lowerGroup.includes('music') ||
    /\b(mtv|vh1|trace urban|trace hits|9xm|b4u music|mezzo|stingray|m2o|deluxe music|kiss tv|capital tv|clubbing tv|music box|gaan bangla)\b/.test(
      lowerName
    )
  ) {
    return 'Music';
  }

  if (
    lowerGroup.includes('news') ||
    /\b(bbc news|bbc world|cnn|al jazeera|sky news|euronews|france 24|dw news|cnbc|bloomberg|fox news|msnbc|ndtv|aaj tak|republic|somoy|jamuna|ekattor|independent tv|channel 24|atn news|dbc news|news 24|alarabiya|al hadath|asharq|trtworld|trt world|nhk world|cgtn|wion)\b/.test(
      lowerName
    )
  ) {
    return 'News';
  }

  if (
    lowerGroup === 'cn' ||
    lowerGroup.includes('entertain') ||
    lowerGroup.includes('vod') ||
    lowerGroup.includes('drama') ||
    lowerGroup.includes('comedy') ||
    lowerGroup.includes('series') ||
    lowerName.includes('爱奇艺') ||
    /\b(zee tv|zee bangla|star jalsha|sony entertainment|colors tv|star plus|mbc 1|mbc 4|mbc drama|rotana drama|comedy central|tlc|bravo|syfy)\b/.test(
      lowerName
    )
  ) {
    return 'Entertainment';
  }

  if (
    cUp === 'BD' ||
    sourcePack === 'bdix-iptv' ||
    lowerGroup.includes('bangladesh') ||
    lowerGroup.includes('bdix') ||
    /\b(maasranga|atn bangla|rtv|ntv|channel i|channel 9|my tv|ananda|asian tv|bijoy|dbc|banglavision|boishakhi|desh tv|btv|ekushey|iscreen)\b/.test(
      lowerName
    )
  ) {
    return 'Bangladesh';
  }

  if (sourcePack === 'jiotv' || cUp === 'IN' || lowerGroup.includes('india') || lowerName.includes('jio')) {
    return 'India / JioTV';
  }

  if (
    ['AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'EG', 'JO', 'LB', 'IQ', 'MA', 'TN', 'DZ', 'SY', 'YE', 'PS'].includes(cUp) ||
    lowerGroup.includes('arab') ||
    lowerGroup.includes('uae') ||
    lowerGroup.includes('saudi') ||
    lowerGroup.includes('qatar') ||
    lowerGroup.includes('egypt') ||
    /\b(al jazeera|alarabiya|mbc|dubai|abu dhabi|ssc|alkass)\b/.test(lowerName)
  ) {
    return 'Middle East';
  }

  return 'Public TV';
}

export function inferLeagues(name: string, group: string): string[] {
  const txt = `${name} ${group}`.toLowerCase();
  const leagues: string[] = [];
  if (
    txt.includes('sky sport') ||
    txt.includes('tnt') ||
    txt.includes('bt sport') ||
    txt.includes('hubpremier') ||
    txt.includes('premier') ||
    txt.includes('astro')
  ) {
    leagues.push('premier-league', 'champions-league');
  }
  if (txt.includes('欧冠') || txt.includes('champions')) leagues.push('champions-league');
  if (txt.includes('laliga') || txt.includes('movistar') || txt.includes('campeones') || txt.includes('m+')) {
    leagues.push('la-liga', 'champions-league');
  }
  if (txt.includes('bundesliga') || txt.includes('sky sport uhd')) leagues.push('bundesliga');
  if (txt.includes('canal') || txt.includes('ligue 1') || txt.includes('roland garros')) {
    leagues.push('ligue-1', 'champions-league');
  }
  if (txt.includes('eleven') || txt.includes('serie') || txt.includes('rai sport') || txt.includes('sportitalia')) {
    leagues.push('serie-a');
  }
  if (txt.includes('bein') || txt.includes('ssc') || txt.includes('iraqia') || txt.includes('dubai sport') || txt.includes('alkass')) {
    leagues.push('saudi-pro-league', 'champions-league', 'afc-champions-league');
  }
  if (txt.includes('t sports') || txt.includes('t-sports') || txt.includes('tsports') || txt.includes('gtv') || txt.includes('gazi') || txt.includes('willow') || txt.includes('a sports') || txt.includes('ptv sport')) {
    leagues.push('international', 'premier-league');
  }
  if (txt.includes('f1')) leagues.push('motorsport');
  if (!leagues.length && (txt.includes('sport') || txt.includes('体育') || txt.includes('cricket'))) {
    leagues.push('international');
  }
  return Array.from(new Set(leagues));
}

export function cleanDisplayChannelName(raw: string): string {
  return raw
    .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '')
    .replace(/[ⓈⓉⓎⒼ]/g, '')
    .replace(/\s*\((?:1080p|720p|480p|360p|4k|uhd|hd|sd|fhd|hevc|geo-blocked|not 24\/7|backup)[^)]*\)/gi, '')
    .replace(/(\s*\(\d{1,2}\))+/g, '')
    .replace(/\s*\[(?:bd|in|uk|us|hd|fhd|4k|uhd|geo|backup|vip|not 24\/7)[^\]]*\]/gi, '')
    .replace(/\s+p13\b/gi, '')
    .replace(/\s*\|\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeEpgBase(epgId: string): string {
  if (!epgId) return '';
  const trimmed = epgId.trim();
  // Ignore UUIDs (e.g. AynaOTT ca3fc4a9-af30-...) and opaque provider hashes without XMLTV dots
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(trimmed)) return '';
  if (!trimmed.includes('.') && /[a-z0-9_-]{12,}/i.test(trimmed) && /[A-Z]/.test(trimmed) && /\d/.test(trimmed)) {
    return '';
  }
  return trimmed
    .toLowerCase()
    .replace(/@(?:sd|hd|fhd|uhd|4k)$/i, '')
    .replace(/[^a-z0-9.]/g, '')
    .trim();
}

function normalizeLogo(logo: string): string {
  if (!logo) return '';
  return logo.trim().replace(/^https?:\/\//i, '').replace(/\?.*$/, '').toLowerCase();
}

export function buildIdentitySignature(entry: {
  originalName: string;
  country?: string;
  language?: string;
  epgId?: string;
  logo?: string;
  group?: string;
}): ChannelIdentitySignature {
  const cleaned = cleanDisplayChannelName(entry.originalName);
  const rawNormalized = cleaned
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[_\-:|/\\.,+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const rawTokens = rawNormalized.split(' ').filter(Boolean);
  let inferredCountry = (entry.country || '').trim().toUpperCase();
  if (inferredCountry === 'UK') inferredCountry = 'GB';

  const coreTokens: string[] = [];
  const editionTokens: string[] = [];

  for (const tok of rawTokens) {
    if (QUALITY_TOKENS.has(tok)) continue;
    if (COUNTRY_NAME_NOISE.has(tok)) {
      if (!inferredCountry && COUNTRY_NAME_SUFFIXES[tok]) {
        inferredCountry = COUNTRY_NAME_SUFFIXES[tok];
      }
      if (rawTokens.length <= 2) {
        coreTokens.push(tok);
      }
      continue;
    }
    if (EDITION_OR_SUBBRAND_TOKENS.has(tok) || /^\d+$/.test(tok)) {
      editionTokens.push(tok);
    }
    coreTokens.push(tok);
  }

  let baseKey = coreTokens.join('').replace(/[^a-z0-9\u4e00-\u9fff]/g, '') || rawNormalized.replace(/\s+/g, '');

  // Safe canonical brand aliases across BD / Sports playlists
  if (baseKey === 'gazitv' || baseKey === 'gazi') {
    baseKey = 'gazitv';
    if (!inferredCountry) inferredCountry = 'BD';
  } else if (baseKey === 'gtv' && (inferredCountry === 'BD' || /sport|cricket|bd|bangla/i.test(`${entry.group || ''} ${entry.originalName}`))) {
    baseKey = 'gazitv';
    if (!inferredCountry) inferredCountry = 'BD';
  } else if (baseKey === 'tsport' || baseKey === 'tsports') {
    baseKey = 'tsports';
    if (!inferredCountry) inferredCountry = 'BD';
  } else if (baseKey === 'asport' || baseKey === 'asports') {
    baseKey = 'asports';
  } else if (baseKey === 'btvsport' || baseKey === 'btvworld') {
    if (!inferredCountry) inferredCountry = 'BD';
  }

  if (!inferredCountry && KNOWN_BANGLADESH_KEYS.has(baseKey)) {
    inferredCountry = 'BD';
  }

  const editionKey = editionTokens.sort().join(':');

  const canonicalDisplay =
    cleaned
      .replace(/\b(?:HD|FHD|UHD|4K|SD)\b$/i, '')
      .replace(/\b(?:Bangladesh|BD)\b$/i, (m) =>
        cleaned.toLowerCase().includes('t-sports') || cleaned.toLowerCase().includes('t sports') ? '' : m
      )
      .replace(/\s+/g, ' ')
      .trim() ||
    cleaned ||
    entry.originalName;

  return {
    canonicalDisplay,
    baseKey,
    editionKey,
    tokens: coreTokens,
    epgBase: normalizeEpgBase(entry.epgId || ''),
    country: inferredCountry,
    language: inferLanguage(entry.language || '', inferredCountry, entry.originalName, entry.group || ''),
    logoNormalized: normalizeLogo(entry.logo || ''),
  };
}

function tokenJaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersect = 0;
  for (const t of setA) {
    if (setB.has(t)) intersect++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersect / union;
}

export interface MatchScoreResult {
  confidence: number;
  shouldMerge: boolean;
  reasons: string[];
}

export function scoreChannelMatch(a: ChannelIdentitySignature, b: ChannelIdentitySignature): MatchScoreResult {
  const reasons: string[] = [];
  let score = 0;

  // 1. Hard guard: Different edition/number tokens MUST NOT merge (e.g. "Star Sports 1" vs "Star Sports 2")
  if (a.editionKey !== b.editionKey) {
    return {
      confidence: 0,
      shouldMerge: false,
      reasons: [`Different edition/channel numbers (${a.editionKey || 'base'} vs ${b.editionKey || 'base'})`],
    };
  }

  // 2. Conflicting explicit EPG IDs
  if (a.epgBase && b.epgBase) {
    if (a.epgBase === b.epgBase) {
      score += 45;
      reasons.push('Exact EPG ID match');
    } else {
      const epgPrefixA = a.epgBase.split('.')[0];
      const epgPrefixB = b.epgBase.split('.')[0];
      if (epgPrefixA !== epgPrefixB) {
        score -= 15;
        reasons.push('Different EPG IDs');
      } else {
        score += 20;
        reasons.push('Matching EPG network prefix');
      }
    }
  }

  // 3. Name similarity
  const shortGenericName = a.tokens.length <= 1 && a.baseKey.length <= 4;
  if (a.baseKey && b.baseKey && a.baseKey === b.baseKey) {
    score += shortGenericName ? 56 : 70;
    reasons.push('Normalized name exact match');
  } else {
    const singularA = a.baseKey.replace(/sports/g, 'sport');
    const singularB = b.baseKey.replace(/sports/g, 'sport');
    if (singularA === singularB && singularA.length >= 4) {
      score += 65;
      reasons.push('Canonical alias match');
    } else {
      const sim = tokenJaccard(a.tokens, b.tokens);
      if (sim >= 0.8) {
        score += 42;
        reasons.push(`High token similarity (${Math.round(sim * 100)}%)`);
      } else if (sim >= 0.6) {
        score += 24;
        reasons.push(`Moderate token similarity (${Math.round(sim * 100)}%)`);
      } else {
        return { confidence: 0, shouldMerge: false, reasons: ['Names do not match'] };
      }
    }
  }

  // 4. Country check
  if (a.country && b.country) {
    if (a.country === b.country) {
      score += 18;
      reasons.push(`Country match (${a.country})`);
    } else {
      const isGlobalSports = /(sport|willow|bein|espn|dazn|eurosport)/i.test(`${a.canonicalDisplay} ${b.canonicalDisplay}`);
      score -= isGlobalSports && a.baseKey === b.baseKey ? 0 : 42;
      if (!isGlobalSports || a.baseKey !== b.baseKey) {
        reasons.push(`Country mismatch (${a.country} vs ${b.country})`);
      }
    }
  }

  // 5. Language check
  if (a.language && b.language) {
    if (a.language === b.language) {
      score += 12;
      reasons.push(`Language match (${a.language})`);
    } else if (!(a.baseKey === b.baseKey && a.country && a.country === b.country)) {
      score -= 35;
      reasons.push(`Language mismatch (${a.language} vs ${b.language})`);
    }
  }

  // 6. Logo check
  if (a.logoNormalized && b.logoNormalized && a.logoNormalized === b.logoNormalized) {
    score += 18;
    reasons.push('Identical broadcaster logo');
  }

  const confidence = Math.max(0, Math.min(100, score));
  return {
    confidence,
    shouldMerge: confidence >= 65,
    reasons,
  };
}

export function chooseBetterCanonicalName(current: string, candidate: string): string {
  const cleanCurrent = cleanDisplayChannelName(current);
  const cleanCandidate = cleanDisplayChannelName(candidate);
  if (!cleanCurrent) return cleanCandidate;
  if (!cleanCandidate) return cleanCurrent;
  const score = (s: string) => {
    let pts = 0;
    if (!/\b(hd|fhd|uhd|4k|sd|backup|mirror)\b/i.test(s)) pts += 10;
    if (!/\bbangladesh\b/i.test(s)) pts += 4;
    if (/[A-Z]/.test(s)) pts += 2;
    if (/[\s-]/.test(s)) pts += 2;
    pts -= s.length * 0.05;
    return pts;
  };
  return score(cleanCandidate) > score(cleanCurrent) ? cleanCandidate : cleanCurrent;
}

export function findCandidateDuplicates(
  channels: Array<{ id: string; canonicalName: string; signature: ChannelIdentitySignature }>,
  maxCandidates = 40
): DuplicateCandidate[] {
  const candidates: DuplicateCandidate[] = [];
  const buckets = new Map<string, typeof channels>();
  for (const ch of channels) {
    const prefix = ch.signature.baseKey.slice(0, 3);
    const list = buckets.get(prefix) || [];
    list.push(ch);
    buckets.set(prefix, list);
  }

  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const res = scoreChannelMatch(list[i].signature, list[j].signature);
        if (!res.shouldMerge && res.confidence >= 40) {
          candidates.push({
            channelAId: list[i].id,
            channelAName: list[i].canonicalName,
            channelBId: list[j].id,
            channelBName: list[j].canonicalName,
            confidence: res.confidence,
            reasons: res.reasons,
          });
          if (candidates.length >= maxCandidates) {
            return candidates.sort((a, b) => b.confidence - a.confidence);
          }
        }
      }
    }
  }
  return candidates.sort((a, b) => b.confidence - a.confidence);
}

export function inferEntryCategory(entry: RawDiscoveredEntry): ChannelCategory {
  if (entry.explicitCategory) return entry.explicitCategory;
  return classifyCategory(entry.originalName, entry.group, entry.country, entry.repositoryId);
}
