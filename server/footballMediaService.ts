/**
 * Real-Time Football Media & Full Directory Service
 *
 * Fetches real official club crests, full club details, league rosters, and real player headshots
 * directly from live public ESPN Soccer endpoints across major world leagues.
 * Enriches teams, matches, and players across GoalLive so no club or player shows blank/placeholder data.
 */

const FETCH_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (compatible; GoalLiveMediaSync/2.0)',
  Accept: 'application/json',
};

export interface RichClubRecord {
  id: string;
  espnId?: string;
  name: string;
  short: string;
  logo: string;
  logos?: string[];
  color: string;
  alternateColor?: string;
  league_slug: string;
  league_name: string;
  country: string;
  country_flag: string;
  country_flags?: string[];
  venue?: string;
  location?: string;
  position?: number;
  points?: number;
  played?: number;
  won?: number;
  drawn?: number;
  lost?: number;
  form?: string;
}

export interface RichPlayerRecord {
  id: string;
  espnId?: string;
  name: string;
  photo: string;
  photos?: string[];
  team_id: string;
  team_name: string;
  team_logo: string;
  team_logos?: string[];
  league_name: string;
  league_slug: string;
  position: string;
  jersey?: string;
  age?: number;
  height?: string;
  weight?: string;
  nationality: string;
  nationality_flag: string;
  nationality_flags?: string[];
  goals: number;
  assists: number;
  appearances: number;
  yellow_cards?: number;
  red_cards?: number;
}

const ESPN_MEDIA_LEAGUES: Array<{
  code: string;
  slug: string;
  name: string;
  country: string;
  flagCode: string;
}> = [
  { code: 'eng.1', slug: 'premier-league', name: 'Premier League', country: 'England', flagCode: 'gb-eng' },
  { code: 'esp.1', slug: 'laliga', name: 'LaLiga', country: 'Spain', flagCode: 'es' },
  { code: 'ger.1', slug: 'bundesliga', name: 'Bundesliga', country: 'Germany', flagCode: 'de' },
  { code: 'ita.1', slug: 'serie-a', name: 'Serie A', country: 'Italy', flagCode: 'it' },
  { code: 'fra.1', slug: 'ligue-1', name: 'Ligue 1', country: 'France', flagCode: 'fr' },
  { code: 'uefa.champions', slug: 'champions-league', name: 'UEFA Champions League', country: 'Europe', flagCode: 'eu' },
  { code: 'ned.1', slug: 'eredivisie', name: 'Eredivisie', country: 'Netherlands', flagCode: 'nl' },
  { code: 'por.1', slug: 'primeira-liga', name: 'Primeira Liga', country: 'Portugal', flagCode: 'pt' },
  { code: 'usa.1', slug: 'mls', name: 'MLS', country: 'USA', flagCode: 'us' },
  { code: 'ksa.1', slug: 'saudi-pro-league', name: 'Saudi Pro League', country: 'Saudi Arabia', flagCode: 'sa' },
  { code: 'bra.1', slug: 'brasileirao', name: 'Brasileirão', country: 'Brazil', flagCode: 'br' },
  { code: 'arg.1', slug: 'liga-profesional', name: 'Liga Profesional', country: 'Argentina', flagCode: 'ar' },
  { code: 'mex.1', slug: 'liga-mx', name: 'Liga MX', country: 'Mexico', flagCode: 'mx' },
  { code: 'tur.1', slug: 'super-lig', name: 'Süper Lig', country: 'Turkey', flagCode: 'tr' },
  { code: 'sco.1', slug: 'scottish-premiership', name: 'Scottish Premiership', country: 'Scotland', flagCode: 'gb-sct' },
  { code: 'eng.2', slug: 'championship', name: 'EFL Championship', country: 'England', flagCode: 'gb-eng' },
  { code: 'afc.champions', slug: 'afc-champions-league', name: 'AFC Champions League', country: 'Asia', flagCode: '' },
  { code: 'jpn.1', slug: 'j1-league', name: 'J1 League', country: 'Japan', flagCode: 'jp' },
  { code: 'ind.1', slug: 'indian-super-league', name: 'Indian Super League', country: 'India', flagCode: 'in' },
  { code: 'aus.1', slug: 'a-league', name: 'A-League Men', country: 'Australia', flagCode: 'au' },
  { code: 'bel.1', slug: 'belgian-pro-league', name: 'Belgian Pro League', country: 'Belgium', flagCode: 'be' },
  { code: 'gre.1', slug: 'greek-super-league', name: 'Super League Greece', country: 'Greece', flagCode: 'gr' },
  { code: 'aut.1', slug: 'austrian-bundesliga', name: 'Austrian Bundesliga', country: 'Austria', flagCode: 'at' },
  { code: 'sui.1', slug: 'swiss-super-league', name: 'Swiss Super League', country: 'Switzerland', flagCode: 'ch' },
  { code: 'den.1', slug: 'danish-superliga', name: 'Danish Superliga', country: 'Denmark', flagCode: 'dk' },
];

const NATIONALITY_FLAG_MAP: Record<string, string> = {
  england: 'gb-eng',
  scotland: 'gb-sct',
  wales: 'gb-wls',
  'northern ireland': 'gb-nir',
  'united kingdom': 'gb',
  spain: 'es',
  france: 'fr',
  germany: 'de',
  italy: 'it',
  portugal: 'pt',
  netherlands: 'nl',
  belgium: 'be',
  brazil: 'br',
  argentina: 'ar',
  uruguay: 'uy',
  colombia: 'co',
  chile: 'cl',
  ecuador: 'ec',
  paraguay: 'py',
  peru: 'pe',
  bolivia: 'bo',
  venezuela: 've',
  mexico: 'mx',
  'united states': 'us',
  usa: 'us',
  canada: 'ca',
  norway: 'no',
  sweden: 'se',
  denmark: 'dk',
  finland: 'fi',
  iceland: 'is',
  switzerland: 'ch',
  austria: 'at',
  poland: 'pl',
  croatia: 'hr',
  serbia: 'rs',
  slovenia: 'si',
  slovakia: 'sk',
  czechia: 'cz',
  'czech republic': 'cz',
  hungary: 'hu',
  romania: 'ro',
  ukraine: 'ua',
  turkey: 'tr',
  greece: 'gr',
  ireland: 'ie',
  'republic of ireland': 'ie',
  cyprus: 'cy',
  azerbaijan: 'az',
  armenia: 'am',
  kazakhstan: 'kz',
  uzbekistan: 'uz',
  luxembourg: 'lu',
  malta: 'mt',
  estonia: 'ee',
  latvia: 'lv',
  lithuania: 'lt',
  belarus: 'by',
  moldova: 'md',
  'north macedonia': 'mk',
  macedonia: 'mk',
  egypt: 'eg',
  morocco: 'ma',
  senegal: 'sn',
  nigeria: 'ng',
  ghana: 'gh',
  'ivory coast': 'ci',
  "cote d'ivoire": 'ci',
  cameroon: 'cm',
  algeria: 'dz',
  tunisia: 'tn',
  mali: 'ml',
  'south africa': 'za',
  uganda: 'ug',
  sudan: 'sd',
  libya: 'ly',
  ethiopia: 'et',
  tanzania: 'tz',
  kenya: 'ke',
  mauritania: 'mr',
  liberia: 'lr',
  angola: 'ao',
  zambia: 'zm',
  zimbabwe: 'zw',
  congo: 'cg',
  'dr congo': 'cd',
  rwanda: 'rw',
  botswana: 'bw',
  mozambique: 'mz',
  namibia: 'na',
  benin: 'bj',
  'burkina faso': 'bf',
  guinea: 'gn',
  togo: 'tg',
  gabon: 'ga',
  'cape verde': 'cv',
  gambia: 'gm',
  'sierra leone': 'sl',
  japan: 'jp',
  'south korea': 'kr',
  'korea republic': 'kr',
  australia: 'au',
  'new zealand': 'nz',
  'saudi arabia': 'sa',
  iran: 'ir',
  iraq: 'iq',
  syria: 'sy',
  jordan: 'jo',
  kuwait: 'kw',
  oman: 'om',
  bahrain: 'bh',
  qatar: 'qa',
  uae: 'ae',
  'united arab emirates': 'ae',
  lebanon: 'lb',
  palestine: 'ps',
  yemen: 'ye',
  india: 'in',
  bangladesh: 'bd',
  pakistan: 'pk',
  nepal: 'np',
  china: 'cn',
  thailand: 'th',
  vietnam: 'vn',
  indonesia: 'id',
  malaysia: 'my',
  singapore: 'sg',
  myanmar: 'mm',
  philippines: 'ph',
  haiti: 'ht',
  jamaica: 'jm',
  'costa rica': 'cr',
  honduras: 'hn',
  panama: 'pa',
  guatemala: 'gt',
  'el salvador': 'sv',
  nicaragua: 'ni',
  'trinidad and tobago': 'tt',
  georgia: 'ge',
  albania: 'al',
  kosovo: 'xk',
  bosnia: 'ba',
  'bosnia and herzegovina': 'ba',
  montenegro: 'me',
  bulgaria: 'bg',
  russia: 'ru',
  europe: 'eu',
};

const EXACT_SERVER_LEAGUE_COUNTRY: Record<string, string> = {
  'premier-league': 'England',
  championship: 'England',
  'efl-championship': 'England',
  'fa-cup': 'England',
  'efl-cup': 'England',
  'league-one': 'England',
  'league-two': 'England',
  laliga: 'Spain',
  'la-liga': 'Spain',
  'copa-del-rey': 'Spain',
  'segunda-division': 'Spain',
  bundesliga: 'Germany',
  '2-bundesliga': 'Germany',
  'dfb-pokal': 'Germany',
  regionalliga: 'Germany',
  'serie-a': 'Italy',
  'serie-b': 'Italy',
  'coppa-italia': 'Italy',
  'primavera-1': 'Italy',
  'ligue-1': 'France',
  'ligue-2': 'France',
  'france-ligue-2': 'France',
  'coupe-de-france': 'France',
  'national-1': 'France',
  eredivisie: 'Netherlands',
  'eerste-divisie': 'Netherlands',
  'primeira-liga': 'Portugal',
  'scottish-premiership': 'Scotland',
  'scottish-womens-premier-league': 'Scotland',
  'swpl-1': 'Scotland',
  'nifl-championship': 'Northern Ireland',
  'super-lig': 'Turkey',
  'belgian-pro-league': 'Belgium',
  'greek-super-league': 'Greece',
  'austrian-bundesliga': 'Austria',
  'swiss-super-league': 'Switzerland',
  'danish-superliga': 'Denmark',
  'poland-ii-liga': 'Poland',
  'serbia-prva-liga': 'Serbia',
  'saudi-pro-league': 'Saudi Arabia',
  'saudi-arabia-first-division': 'Saudi Arabia',
  'saudi-arabia-women-s-premier-league': 'Saudi Arabia',
  'egypt-premier-league': 'Egypt',
  'egypt-second-division': 'Egypt',
  'sudan-premier-league': 'Sudan',
  'uganda-premier-league': 'Uganda',
  'libya-premier-league': 'Libya',
  'syrian-premier-league': 'Syria',
  'iraqi-league': 'Iraq',
  'algeria-ligue-2': 'Algeria',
  'bahrain-premier-league': 'Bahrain',
  'ethiopia-premier-league': 'Ethiopia',
  'ligi-kuu-bara': 'Tanzania',
  'sportpesa-premier-league': 'Kenya',
  'south-africa-championship': 'South Africa',
  'ligue-haitienne': 'Haiti',
  mls: 'USA',
  'liga-mx': 'Mexico',
  brasileirao: 'Brazil',
  'liga-profesional': 'Argentina',
  'j1-league': 'Japan',
  'indian-super-league': 'India',
  'a-league': 'Australia',
  'champions-league': 'Europe',
  'europa-league': 'Europe',
  'conference-league': 'Europe',
  'nations-league': 'Europe',
  'copa-libertadores': 'South America',
  'copa-sudamericana': 'South America',
  'afc-champions-league': 'Asia',
  'caf-champions-league': 'Africa',
  'world-cup': 'International',
  'club-world-cup': 'International',
};

const SERVER_COUNTRY_PATTERNS: Array<{ pattern: RegExp; country: string }> = [
  // Specific countries FIRST (never let generic "Premier League" or "Ligue 2" hijack another nation!)
  { pattern: /\b(egypt|egyptian)\b/i, country: 'Egypt' },
  { pattern: /\b(uganda|ugandan)\b/i, country: 'Uganda' },
  { pattern: /\b(sudan|sudanese)\b/i, country: 'Sudan' },
  { pattern: /\b(libya|libyan)\b/i, country: 'Libya' },
  { pattern: /\b(syria|syrian)\b/i, country: 'Syria' },
  { pattern: /\b(iraq|iraqi)\b/i, country: 'Iraq' },
  { pattern: /\b(saudi|roshn)\b/i, country: 'Saudi Arabia' },
  { pattern: /\b(algeria|algerian)\b/i, country: 'Algeria' },
  { pattern: /\b(morocco|moroccan|botola)\b/i, country: 'Morocco' },
  { pattern: /\b(tunisia|tunisian)\b/i, country: 'Tunisia' },
  { pattern: /\b(ethiopia|ethiopian)\b/i, country: 'Ethiopia' },
  { pattern: /\b(tanzania|tanzanian|ligi kuu bara)\b/i, country: 'Tanzania' },
  { pattern: /\b(kenya|kenyan|sportpesa)\b/i, country: 'Kenya' },
  { pattern: /\b(nigeria|nigerian)\b/i, country: 'Nigeria' },
  { pattern: /\b(ghana|ghanaian)\b/i, country: 'Ghana' },
  { pattern: /\b(senegal|senegalese)\b/i, country: 'Senegal' },
  { pattern: /\b(cameroon|cameroonian)\b/i, country: 'Cameroon' },
  { pattern: /\b(mauritania|mauritanian)\b/i, country: 'Mauritania' },
  { pattern: /\b(mali|malian)\b/i, country: 'Mali' },
  { pattern: /\b(liberia|liberian|lfa first)\b/i, country: 'Liberia' },
  { pattern: /\b(south africa|psl)\b/i, country: 'South Africa' },
  { pattern: /\b(angola|angolan)\b/i, country: 'Angola' },
  { pattern: /\b(bahrain|bahraini)\b/i, country: 'Bahrain' },
  { pattern: /\b(qatar|qatari)\b/i, country: 'Qatar' },
  { pattern: /\b(iran|iranian|persian gulf)\b/i, country: 'Iran' },
  { pattern: /\b(uae|emirates|united arab emirates)\b/i, country: 'United Arab Emirates' },
  { pattern: /\b(jordan|jordanian)\b/i, country: 'Jordan' },
  { pattern: /\b(kuwait|kuwaiti)\b/i, country: 'Kuwait' },
  { pattern: /\b(oman|omani)\b/i, country: 'Oman' },
  { pattern: /\b(lebanon|lebanese)\b/i, country: 'Lebanon' },
  { pattern: /\b(palestine|palestinian)\b/i, country: 'Palestine' },
  { pattern: /\b(northern ireland|nifl)\b/i, country: 'Northern Ireland' },
  { pattern: /\b(scotland|scottish|swpl)\b/i, country: 'Scotland' },
  { pattern: /\b(wales|welsh|cymru)\b/i, country: 'Wales' },
  { pattern: /\b(ireland|irish|league of ireland)\b/i, country: 'Ireland' },
  { pattern: /\b(austria|austrian)\b/i, country: 'Austria' },
  { pattern: /\b(switzerland|swiss)\b/i, country: 'Switzerland' },
  { pattern: /\b(poland|polish|ekstraklasa|betclic 2\.? liga|ii liga)\b/i, country: 'Poland' },
  { pattern: /\b(serbia|serbian|prva liga)\b/i, country: 'Serbia' },
  { pattern: /\b(croatia|croatian|hnl)\b/i, country: 'Croatia' },
  { pattern: /\b(ukraine|ukrainian)\b/i, country: 'Ukraine' },
  { pattern: /\b(azerbaijan|azeri)\b/i, country: 'Azerbaijan' },
  { pattern: /\b(belgium|belgian|jupiler)\b/i, country: 'Belgium' },
  { pattern: /\b(netherlands|dutch|eredivisie|eerste divisie|knvb)\b/i, country: 'Netherlands' },
  { pattern: /\b(portugal|portuguese|primeira liga|liga portugal|ta[çc]a de portugal)\b/i, country: 'Portugal' },
  { pattern: /\b(turkey|turkish|s[üu]per lig)\b/i, country: 'Turkey' },
  { pattern: /\b(greece|greek)\b/i, country: 'Greece' },
  { pattern: /\b(denmark|danish|superliga)\b/i, country: 'Denmark' },
  { pattern: /\b(sweden|swedish|allsvenskan)\b/i, country: 'Sweden' },
  { pattern: /\b(norway|norwegian|eliteserien)\b/i, country: 'Norway' },
  { pattern: /\b(finland|finnish|veikkausliiga)\b/i, country: 'Finland' },
  { pattern: /\b(iceland|icelandic)\b/i, country: 'Iceland' },
  { pattern: /\b(romania|romanian|liga 1)\b/i, country: 'Romania' },
  { pattern: /\b(hungary|hungarian|nb i)\b/i, country: 'Hungary' },
  { pattern: /\b(czech|czechia)\b/i, country: 'Czechia' },
  { pattern: /\b(slovakia|slovak)\b/i, country: 'Slovakia' },
  { pattern: /\b(slovenia|slovenian)\b/i, country: 'Slovenia' },
  { pattern: /\b(bulgaria|bulgarian)\b/i, country: 'Bulgaria' },
  { pattern: /\b(cyprus|cypriot)\b/i, country: 'Cyprus' },
  { pattern: /\b(bosnia)\b/i, country: 'Bosnia' },
  { pattern: /\b(albania|albanian)\b/i, country: 'Albania' },
  { pattern: /\b(georgia|georgian)\b/i, country: 'Georgia' },
  { pattern: /\b(kazakhstan|kazakh)\b/i, country: 'Kazakhstan' },
  { pattern: /\b(uzbekistan|uzbek)\b/i, country: 'Uzbekistan' },
  { pattern: /\b(spain|spanish|laliga|la liga|copa del rey)\b/i, country: 'Spain' },
  { pattern: /\b(germany|german|dfb[\s-]?pokal|regionalliga|2\.?\s*bundesliga)\b/i, country: 'Germany' },
  { pattern: /\b(italy|italian|serie [ab]|coppa italia|primavera 1)\b/i, country: 'Italy' },
  { pattern: /\b(france|french|coupe de france|national 1)\b/i, country: 'France' },
  { pattern: /\b(china|chinese|guangdong|beijing|shanghai)\b/i, country: 'China' },
  { pattern: /\b(india|indian|mumbai|calcutta|kolkata|kerala|goa|i-league|ind dsd|isl)\b/i, country: 'India' },
  { pattern: /\b(bangladesh|dhaka)\b/i, country: 'Bangladesh' },
  { pattern: /\b(japan|japanese|j1 league|j2 league)\b/i, country: 'Japan' },
  { pattern: /\b(south korea|korean|k league)\b/i, country: 'South Korea' },
  { pattern: /\b(australia|australian|a-league)\b/i, country: 'Australia' },
  { pattern: /\b(new zealand)\b/i, country: 'New Zealand' },
  { pattern: /\b(thailand|thai)\b/i, country: 'Thailand' },
  { pattern: /\b(vietnam|vietnamese)\b/i, country: 'Vietnam' },
  { pattern: /\b(indonesia|indonesian)\b/i, country: 'Indonesia' },
  { pattern: /\b(malaysia|malaysian)\b/i, country: 'Malaysia' },
  { pattern: /\b(singapore)\b/i, country: 'Singapore' },
  { pattern: /\b(myanmar)\b/i, country: 'Myanmar' },
  { pattern: /\b(haiti|haitian|haitienne)\b/i, country: 'Haiti' },
  { pattern: /\b(usa|united states|mls|nwsl|usl|major league soccer)\b/i, country: 'USA' },
  { pattern: /\b(canada|canadian)\b/i, country: 'Canada' },
  { pattern: /\b(mexico|mexican|liga mx)\b/i, country: 'Mexico' },
  { pattern: /\b(brazil|brazilian|brasileir[ãa]o|copa do brasil)\b/i, country: 'Brazil' },
  { pattern: /\b(argentina|argentine|liga profesional)\b/i, country: 'Argentina' },
  { pattern: /\b(colombia|colombian|categor[íi]a primera)\b/i, country: 'Colombia' },
  { pattern: /\b(chile|chilean)\b/i, country: 'Chile' },
  { pattern: /\b(uruguay|uruguayan)\b/i, country: 'Uruguay' },
  { pattern: /\b(ecuador|ecuadorian)\b/i, country: 'Ecuador' },
  { pattern: /\b(peru|peruvian)\b/i, country: 'Peru' },
  { pattern: /\b(paraguay|paraguayan)\b/i, country: 'Paraguay' },
  { pattern: /\b(bolivia|bolivian)\b/i, country: 'Bolivia' },
  { pattern: /\b(venezuela|venezuelan)\b/i, country: 'Venezuela' },
  { pattern: /\b(costa rica)\b/i, country: 'Costa Rica' },
  { pattern: /\b(honduras|honduran)\b/i, country: 'Honduras' },
  { pattern: /\b(panama|panamanian)\b/i, country: 'Panama' },
  { pattern: /\b(guatemala|guatemalan)\b/i, country: 'Guatemala' },
  { pattern: /\b(jamaica|jamaican)\b/i, country: 'Jamaica' },
  // Generic league patterns LAST (only when no specific country above matched!)
  { pattern: /\b(england|english|epl|fa cup|efl|carabao|vanarama)\b/i, country: 'England' },
  { pattern: /\b(uefa|champions league|europa league|conference league|nations league)\b/i, country: 'Europe' },
  { pattern: /\b(conmebol|libertadores|sudamericana|copa am[ée]rica)\b/i, country: 'South America' },
  { pattern: /\b(afc|asian cup)\b/i, country: 'Asia' },
  { pattern: /\b(caf|afcon)\b/i, country: 'Africa' },
  { pattern: /\b(bundesliga)\b/i, country: 'Germany' },
  { pattern: /\b(ligue [12])\b/i, country: 'France' },
];

export function inferServerLeagueCountry(leagueName: string, leagueSlug?: string, explicitCountry?: string): string {
  const slugKey = String(leagueSlug || '').trim().toLowerCase();
  if (slugKey && EXACT_SERVER_LEAGUE_COUNTRY[slugKey]) {
    return EXACT_SERVER_LEAGUE_COUNTRY[slugKey];
  }
  const cleanExplicit = String(explicitCountry || '').trim();
  const haystack = `${leagueName || ''} ${slugKey.replace(/[-_]+/g, ' ')}`;
  for (const entry of SERVER_COUNTRY_PATTERNS) {
    if (entry.pattern.test(haystack)) {
      return entry.country;
    }
  }
  if (cleanExplicit && cleanExplicit.toLowerCase() !== 'international' && cleanExplicit.toLowerCase() !== 'world') {
    return cleanExplicit;
  }
  return cleanExplicit || 'International';
}

export function resolveCountryFlag(country?: string): string {
  const key = String(country || '').trim().toLowerCase();
  if (!key) return '';
  const code = NATIONALITY_FLAG_MAP[key];
  return code ? `https://flagcdn.com/w40/${code}.png` : '';
}

function normalizeTeamKey(name: string): string {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|sc|ac|as|afc|ssc|cd|ud|rc|rcd|sd|sv|vfl|vfb|tsg|fsv|rb|fk|sk|bk|if|ca|club|de|futbol|football|calcio)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slugifyId(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

class FootballMediaService {
  private clubsBySlug = new Map<string, RichClubRecord>();
  private logoByNormalizedName = new Map<string, string>();
  private playersById = new Map<string, RichPlayerRecord>();
  private lastSyncAt = 0;
  private syncing: Promise<void> | null = null;
  private rosterCache = new Map<string, { fetchedAt: number; players: RichPlayerRecord[] }>();

  constructor() {
    // Warm up real club crests & players in background right after server boot
    setTimeout(() => {
      void this.refreshIfStale();
    }, 1200);
  }

  async refreshIfStale(): Promise<void> {
    if (Date.now() - this.lastSyncAt < 20 * 60_000 && this.clubsBySlug.size > 40) return;
    if (this.syncing) return this.syncing;
    this.syncing = this.syncAllMedia()
      .catch((err) => {
        console.warn('[FootballMediaService] Sync warning:', err?.message || err);
      })
      .finally(() => {
        this.syncing = null;
      });
    return this.syncing;
  }

  private registerClubLogo(name: string, logo: string): void {
    if (!name || !logo) return;
    const exact = name.trim().toLowerCase();
    if (!this.logoByNormalizedName.has(exact)) {
      this.logoByNormalizedName.set(exact, logo);
    }
    const norm = normalizeTeamKey(name);
    if (norm && !this.logoByNormalizedName.has(norm)) {
      this.logoByNormalizedName.set(norm, logo);
    }
  }

  private async syncAllMedia(): Promise<void> {
    // 1. Fetch real clubs & official logos across all major global leagues in parallel
    await Promise.allSettled(
      ESPN_MEDIA_LEAGUES.map(async (lg) => {
        try {
          const res = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.code}/teams?limit=50`,
            { headers: FETCH_HEADERS, signal: AbortSignal.timeout(8000) }
          );
          if (!res.ok) return;
          const data = await res.json();
          const teams = data?.sports?.[0]?.leagues?.[0]?.teams || [];
          const flagUrl = lg.flagCode ? `https://flagcdn.com/w40/${lg.flagCode}.png` : '';

          for (const entry of teams) {
            const t = entry?.team;
            if (!t?.displayName) continue;
            const espnId = String(t.id || '');
            const logo =
              t.logos?.[0]?.href ||
              (espnId ? `https://a.espncdn.com/i/teamlogos/soccer/500/${espnId}.png` : '');
            const slug = slugifyId(t.displayName);
            const record: RichClubRecord = {
              id: slug,
              espnId,
              name: String(t.displayName),
              short: String(t.abbreviation || t.shortDisplayName || t.displayName.slice(0, 3)).toUpperCase().slice(0, 4),
              logo,
              color: t.color ? `#${String(t.color).replace(/^#/, '')}` : '#22C55E',
              alternateColor: t.alternateColor ? `#${String(t.alternateColor).replace(/^#/, '')}` : undefined,
              league_slug: lg.slug,
              league_name: lg.name,
              country: lg.country,
              country_flag: flagUrl,
              venue: t.venue?.fullName || undefined,
              location: t.location || lg.country,
            };

            if (!this.clubsBySlug.has(slug) || (lg.slug !== 'champions-league' && this.clubsBySlug.get(slug)?.league_slug === 'champions-league')) {
              this.clubsBySlug.set(slug, record);
            }
            this.registerClubLogo(record.name, logo);
            if (t.shortDisplayName) this.registerClubLogo(String(t.shortDisplayName), logo);
            if (t.name) this.registerClubLogo(String(t.name), logo);
          }
        } catch {
          // Non-fatal
        }
      })
    );

    // 2. Fetch real player leaders (top scorers & assisters) + rosters from top 6 leagues for real player headshots & full profiles
    const leaderLeagues = ESPN_MEDIA_LEAGUES.slice(0, 8);
    await Promise.allSettled(
      leaderLeagues.map(async (lg) => {
        try {
          // Fetch real top scorers & assisters via ESPN scoreboard/leaders or top club rosters
          const clubsInLeague = Array.from(this.clubsBySlug.values())
            .filter((c) => c.league_slug === lg.slug && c.espnId)
            .slice(0, 10);

          await Promise.allSettled(
            clubsInLeague.map(async (club) => {
              if (!club.espnId) return;
              const roster = await this.fetchClubRoster(lg.code, lg.slug, lg.name, club);
              for (const p of roster) {
                this.playersById.set(p.id, p);
              }
            })
          );
        } catch {
          // Non-fatal
        }
      })
    );

    this.lastSyncAt = Date.now();
  }

  private async fetchClubRoster(
    espnLeagueCode: string,
    leagueSlug: string,
    leagueName: string,
    club: RichClubRecord
  ): Promise<RichPlayerRecord[]> {
    const cacheKey = `${espnLeagueCode}:${club.espnId}`;
    const cached = this.rosterCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < 30 * 60_000) {
      return cached.players;
    }

    try {
      const res = await fetch(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnLeagueCode}/teams/${club.espnId}/roster`,
        { headers: FETCH_HEADERS, signal: AbortSignal.timeout(7500) }
      );
      if (!res.ok) return [];
      const data = await res.json();
      const athletes: any[] = Array.isArray(data?.athletes) ? data.athletes : [];
      const out: RichPlayerRecord[] = [];

      for (const a of athletes) {
        if (!a?.displayName) continue;
        const espnId = String(a.id || '');
        const headshot =
          a.headshot?.href ||
          (espnId ? `https://a.espncdn.com/i/headshots/soccer/players/full/${espnId}.png` : '');
        const nationality = String(a.citizenship || a.flag?.alt || club.country || 'International');
        const natFlag = a.flag?.href || resolveCountryFlag(nationality) || club.country_flag;

        // Parse real season stats from ESPN statistics splits when available
        let goals = 0;
        let assists = 0;
        let appearances = 0;
        let yellowCards = 0;
        let redCards = 0;
        const cats = a.statistics?.splits?.categories || [];
        for (const cat of cats) {
          for (const st of cat?.stats || []) {
            const k = String(st.name || '').toLowerCase();
            const v = Number(st.value || 0);
            if (k === 'totalgoals' || k === 'goals') goals = Math.max(goals, v);
            else if (k === 'goalassists' || k === 'assists') assists = Math.max(assists, v);
            else if (k === 'appearances' || k === 'gamesplayed') appearances = Math.max(appearances, v);
            else if (k === 'yellowcards') yellowCards = Math.max(yellowCards, v);
            else if (k === 'redcards') redCards = Math.max(redCards, v);
          }
        }

        const player: RichPlayerRecord = {
          id: espnId ? `espn-p-${espnId}` : `p-${slugifyId(`${a.displayName}-${club.short}`)}`,
          espnId: espnId || undefined,
          name: String(a.displayName),
          photo: headshot,
          photos: buildPlayerPhotoFallbacks(headshot, espnId),
          team_id: club.id,
          team_name: club.name,
          team_logo: club.logo,
          team_logos: buildTeamLogoFallbacks([club.logo]),
          league_name: leagueName,
          league_slug: leagueSlug,
          position: String(a.position?.displayName || a.position?.name || a.position?.abbreviation || 'Player'),
          jersey: a.jersey ? String(a.jersey) : undefined,
          age: typeof a.age === 'number' ? a.age : undefined,
          height: a.displayHeight ? String(a.displayHeight) : undefined,
          weight: a.displayWeight ? String(a.displayWeight) : undefined,
          nationality,
          nationality_flag: natFlag,
          nationality_flags: resolveCountryFlags(nationality, natFlag),
          goals,
          assists,
          appearances,
          yellow_cards: yellowCards,
          red_cards: redCards,
        };
        out.push(player);
      }

      this.rosterCache.set(cacheKey, { fetchedAt: Date.now(), players: out });
      return out;
    } catch {
      return [];
    }
  }

  /**
   * On-demand roster fetch for any club detail page so opening ANY club shows its full real squad & headshots!
   */
  async getClubRosterByName(teamName: string): Promise<RichPlayerRecord[]> {
    const slug = slugifyId(teamName);
    const club =
      this.clubsBySlug.get(slug) ||
      Array.from(this.clubsBySlug.values()).find(
        (c) => normalizeTeamKey(c.name) === normalizeTeamKey(teamName)
      );
    if (!club || !club.espnId) return [];

    const lgCfg = ESPN_MEDIA_LEAGUES.find((l) => l.slug === club.league_slug);
    if (!lgCfg) return [];
    const players = await this.fetchClubRoster(lgCfg.code, lgCfg.slug, lgCfg.name, club);
    for (const p of players) {
      this.playersById.set(p.id, p);
    }
    return players;
  }

  resolveTeamLogo(teamName: string, existingLogo?: string | null): string {
    if (existingLogo && existingLogo.trim().startsWith('http')) {
      this.registerClubLogo(teamName, existingLogo.trim());
      return existingLogo.trim();
    }
    const exact = String(teamName || '').trim().toLowerCase();
    if (this.logoByNormalizedName.has(exact)) {
      return this.logoByNormalizedName.get(exact)!;
    }
    const norm = normalizeTeamKey(teamName);
    if (norm && this.logoByNormalizedName.has(norm)) {
      return this.logoByNormalizedName.get(norm)!;
    }
    return existingLogo || '';
  }

  resolveTeamLogos(teamName: string, candidateLogos: Array<string | null | undefined> = []): string[] {
    const resolved = this.resolveTeamLogo(teamName);
    const exact = String(teamName || '').trim().toLowerCase();
    const norm = normalizeTeamKey(teamName);
    const matchedClub =
      this.clubsBySlug.get(slugifyId(teamName)) ||
      Array.from(this.clubsBySlug.values()).find((c) => normalizeTeamKey(c.name) === norm);

    const rawList: string[] = [];
    for (const c of candidateLogos) {
      if (typeof c === 'string' && c.trim().startsWith('http')) rawList.push(c.trim());
    }
    if (resolved) rawList.push(resolved);
    if (matchedClub?.logo) rawList.push(matchedClub.logo);
    if (this.logoByNormalizedName.has(exact)) rawList.push(this.logoByNormalizedName.get(exact)!);
    if (norm && this.logoByNormalizedName.has(norm)) rawList.push(this.logoByNormalizedName.get(norm)!);
    return buildTeamLogoFallbacks(rawList);
  }

  getAllClubs(): RichClubRecord[] {
    return Array.from(this.clubsBySlug.values()).map((c) => ({
      ...c,
      logos: buildTeamLogoFallbacks([c.logo]),
      country_flags: resolveCountryFlags(c.country, c.country_flag),
    }));
  }

  getAllPlayers(): RichPlayerRecord[] {
    return Array.from(this.playersById.values()).map((p) => ({
      ...p,
      photos: p.photos && p.photos.length ? p.photos : buildPlayerPhotoFallbacks(p.photo, p.espnId),
      team_logos: p.team_logos && p.team_logos.length ? p.team_logos : buildTeamLogoFallbacks([p.team_logo]),
      nationality_flags:
        p.nationality_flags && p.nationality_flags.length
          ? p.nationality_flags
          : resolveCountryFlags(p.nationality, p.nationality_flag),
    }));
  }
}

export function buildTeamLogoFallbacks(urls: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  const push = (u?: string | null) => {
    const clean = String(u || '').trim();
    if (clean && /^https?:\/\//i.test(clean) && !out.includes(clean)) {
      out.push(clean);
    }
  };
  for (const raw of urls) {
    const u = String(raw || '').trim();
    if (!u) continue;
    push(u);
    if (u.includes('espncdn.com/i/teamlogos/soccer/500/')) {
      push(u.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/'));
      push(u.replace('https://a.espncdn.com/', 'https://a2.espncdn.com/'));
      push(u.replace('/soccer/500/', '/soccer/500-dark/'));
      push(u.replace('https://a.espncdn.com/i/teamlogos/soccer/500/', 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/') + '&h=160&w=160');
    } else if (u.includes('espncdn.com/i/teamlogos/soccer/500-dark/')) {
      push(u.replace('/soccer/500-dark/', '/soccer/500/'));
      push(u.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/'));
      push(u.replace('https://a.espncdn.com/', 'https://a2.espncdn.com/'));
    } else if (u.includes('espncdn.com/i/leaguelogos/soccer/500/')) {
      push(u.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/'));
      push(u.replace('https://a.espncdn.com/', 'https://a2.espncdn.com/'));
      push(u.replace('/soccer/500/', '/soccer/500-dark/'));
    } else if (u.includes('imagecache.365scores.com')) {
      push(u.replace('/w_48,h_48', '/w_96,h_96'));
    } else if (u.includes('lsm-static-prod.livescore.com/medium/')) {
      push(u.replace('/medium/', '/high/'));
    }
  }
  return out;
}

export function buildPlayerPhotoFallbacks(primary?: string | null, espnId?: string): string[] {
  const out: string[] = [];
  const push = (u?: string | null) => {
    const clean = String(u || '').trim();
    if (clean && /^https?:\/\//i.test(clean) && !out.includes(clean)) out.push(clean);
  };
  push(primary);
  if (primary && primary.includes('https://a.espncdn.com/')) {
    push(primary.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/'));
    push(primary.replace('https://a.espncdn.com/', 'https://a2.espncdn.com/'));
  }
  if (espnId) {
    push(`https://a.espncdn.com/combiner/i?img=/i/headshots/soccer/players/full/${espnId}.png&w=350&h=254`);
    push(`https://a1.espncdn.com/i/headshots/soccer/players/full/${espnId}.png`);
  }
  return out;
}

export function resolveCountryFlags(country?: string, primary?: string | null): string[] {
  const out: string[] = [];
  const push = (u?: string | null) => {
    const clean = String(u || '').trim();
    if (clean && /^https?:\/\//i.test(clean) && !out.includes(clean)) out.push(clean);
  };
  push(primary);
  const resolved = resolveCountryFlag(country);
  push(resolved);
  const key = String(country || '').trim().toLowerCase();
  const code = NATIONALITY_FLAG_MAP[key];
  if (code) {
    push(`https://flagcdn.com/w40/${code}.png`);
    push(`https://flagcdn.com/w80/${code}.png`);
    push(`https://flagcdn.com/${code}.svg`);
  }
  return out;
}

export const footballMediaService = new FootballMediaService();
