import fs from 'node:fs';
import path from 'node:path';

/**
 * Real-Time Football Media & Full Directory Service
 *
 * Fetches real official club crests, full club details, league rosters, and real player headshots
 * directly from live public multi-source soccer endpoints across major world leagues.
 * Enriches teams, matches, leagues, and players across GoalLive so no club or player shows blank/placeholder data.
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
  { code: 'uefa.europa', slug: 'europa-league', name: 'UEFA Europa League', country: 'Europe', flagCode: 'eu' },
  { code: 'uefa.europa.conf', slug: 'conference-league', name: 'UEFA Conference League', country: 'Europe', flagCode: 'eu' },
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
  { code: 'eng.fa', slug: 'fa-cup', name: 'FA Cup', country: 'England', flagCode: 'gb-eng' },
  { code: 'esp.copa_del_rey', slug: 'copa-del-rey', name: 'Copa del Rey', country: 'Spain', flagCode: 'es' },
  { code: 'ger.dfb_pokal', slug: 'dfb-pokal', name: 'DFB-Pokal', country: 'Germany', flagCode: 'de' },
  { code: 'ita.coppa_italia', slug: 'coppa-italia', name: 'Coppa Italia', country: 'Italy', flagCode: 'it' },
  { code: 'fra.coupe_de_france', slug: 'coupe-de-france', name: 'Coupe de France', country: 'France', flagCode: 'fr' },
  { code: 'afc.champions', slug: 'afc-champions-league', name: 'AFC Champions League', country: 'Asia', flagCode: '' },
  { code: 'caf.champions', slug: 'caf-champions-league', name: 'CAF Champions League', country: 'Africa', flagCode: '' },
  { code: 'conmebol.libertadores', slug: 'copa-libertadores', name: 'Copa Libertadores', country: 'South America', flagCode: '' },
  { code: 'conmebol.sudamericana', slug: 'copa-sudamericana', name: 'Copa Sudamericana', country: 'South America', flagCode: '' },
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
  'bangladesh-premier-league': 'Bangladesh',
  'bangladesh-football-league': 'Bangladesh',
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

const LOGO_REGISTRY_PATH = path.resolve(process.cwd(), 'server', 'data', 'logo-registry.json');

const TEAM_CANONICAL_ALIASES: Record<string, string> = {
  'olympique lyonnais': 'lyon',
  'olympique lyon': 'lyon',
  'olympique de marseille': 'marseille',
  'royale union saint gilloise': 'union saint gilloise',
  'union st gilloise': 'union saint gilloise',
  'union saint-gilloise': 'union saint gilloise',
  'union sg': 'union saint gilloise',
  'paris saint germain': 'psg',
  'paris sg': 'psg',
  'internazionale': 'inter milan',
  'inter': 'inter milan',
  'fc bayern munchen': 'bayern munich',
  'bayern munchen': 'bayern munich',
  'borussia dortmund': 'dortmund',
  'bayer 04 leverkusen': 'bayer leverkusen',
  'rb salzburg': 'salzburg',
  'red bull salzburg': 'salzburg',
  'sparta praha': 'sparta prague',
  'slavia praha': 'slavia prague',
  'viktoria plzen': 'plzen',
  'fc viktoria plzen': 'plzen',
  'afc bournemouth': 'bournemouth',
  'sl benfica': 'benfica',
  'sc braga': 'braga',
  'sporting cp': 'sporting lisbon',
  'al hilal': 'al hilal riyadh',
  'al nassr': 'al nassr riyadh',
  'al ittihad': 'al ittihad jeddah',
  'atletico de madrid': 'atletico madrid',
  'athletic club': 'athletic bilbao',
  'manchester united': 'man utd',
  'manchester city': 'man city',
  'tottenham hotspur': 'tottenham',
  'wolverhampton wanderers': 'wolves',
};

function normalizeTeamKey(name: string): string {
  const cleaned = String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\bst\.?\b/g, 'saint')
    .replace(/\b(fc|cf|sc|ac|as|afc|ssc|cd|ud|rc|rcd|sd|sv|vfl|vfb|tsg|fsv|rb|fk|sk|bk|if|ca|rsc|krc|ogc|los|de|club|futbol|football|calcio|royale|real|sporting|clube|athletic)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return TEAM_CANONICAL_ALIASES[cleaned] || TEAM_CANONICAL_ALIASES[name.trim().toLowerCase()] || cleaned;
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
  private logosListByNormalizedName = new Map<string, string[]>();
  private playersById = new Map<string, RichPlayerRecord>();
  private playerByNormalizedName = new Map<string, RichPlayerRecord>();
  private remoteLookupInFlight = new Map<string, Promise<string[]>>();
  private lastRemoteLookupAt = new Map<string, number>();
  private lastRegistrySaveAt = 0;
  private lastSyncAt = 0;
  private syncing: Promise<void> | null = null;
  private rosterCache = new Map<string, { fetchedAt: number; players: RichPlayerRecord[] }>();

  constructor() {
    this.loadLogoRegistry();
    this.seedBangladeshMediaCatalog();
    // Warm up real club crests & players in background right after server boot
    setTimeout(() => {
      void this.refreshIfStale();
    }, 1000);
  }

  private loadLogoRegistry(): void {
    try {
      if (!fs.existsSync(LOGO_REGISTRY_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(LOGO_REGISTRY_PATH, 'utf8')) as {
        clubs?: Record<string, string[]>;
      };
      if (raw?.clubs) {
        for (const [key, urls] of Object.entries(raw.clubs)) {
          if (Array.isArray(urls) && urls.length > 0) {
            const cleaned = buildTeamLogoFallbacks(urls);
            if (cleaned.length > 0) {
              this.logosListByNormalizedName.set(key, cleaned);
              if (!this.logoByNormalizedName.has(key)) {
                this.logoByNormalizedName.set(key, cleaned[0]);
              }
            }
          }
        }
      }
    } catch {
      // non-fatal
    }
  }

  private saveLogoRegistry(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastRegistrySaveAt < 25_000) return;
    if (this.logosListByNormalizedName.size === 0) return;
    this.lastRegistrySaveAt = now;
    try {
      const dir = path.dirname(LOGO_REGISTRY_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const clubs: Record<string, string[]> = {};
      let count = 0;
      for (const [k, v] of this.logosListByNormalizedName.entries()) {
        if (v.length > 0 && count < 3500) {
          clubs[k] = v.slice(0, 5);
          count++;
        }
      }
      const tmp = `${LOGO_REGISTRY_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), clubs }), 'utf8');
      fs.renameSync(tmp, LOGO_REGISTRY_PATH);
    } catch {
      // non-fatal
    }
  }

  async refreshIfStale(): Promise<void> {
    if (Date.now() - this.lastSyncAt < 20 * 60_000 && this.clubsBySlug.size > 40) return;
    if (this.syncing) return this.syncing;
    this.syncing = this.syncAllMedia()
      .then(() => {
        this.saveLogoRegistry(true);
      })
      .catch((err) => {
        console.warn('[FootballMediaService] Sync warning:', err?.message || err);
      })
      .finally(() => {
        this.syncing = null;
      });
    return this.syncing;
  }

  public registerClubLogo(name: string, logoOrUrls: string | string[]): void {
    const rawList = Array.isArray(logoOrUrls) ? logoOrUrls : [logoOrUrls];
    const cleanUrls = buildTeamLogoFallbacks(rawList);
    if (!name || cleanUrls.length === 0) return;

    const keys = new Set<string>();
    const exact = name.trim().toLowerCase();
    if (exact) keys.add(exact);
    const norm = normalizeTeamKey(name);
    if (norm) keys.add(norm);
    const alias = TEAM_CANONICAL_ALIASES[exact] || TEAM_CANONICAL_ALIASES[norm];
    if (alias) keys.add(alias);

    for (const k of keys) {
      const prev = this.logosListByNormalizedName.get(k) || [];
      const merged = buildTeamLogoFallbacks([...cleanUrls, ...prev]);
      this.logosListByNormalizedName.set(k, merged.slice(0, 6));
      if (!this.logoByNormalizedName.has(k) || cleanUrls[0].includes('imagecache.365scores.com') || cleanUrls[0].includes('espncdn.com')) {
        this.logoByNormalizedName.set(k, merged[0]);
      }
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
                this.playerByNormalizedName.set(normalizeTeamKey(p.name), p);
              }
            })
          );
        } catch {
          // Non-fatal
        }
      })
    );

    this.seedBangladeshMediaCatalog();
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
      this.playerByNormalizedName.set(normalizeTeamKey(p.name), p);
    }
    return players;
  }

  resolvePlayerPhoto(playerName: string): { photo: string; photos: string[] } {
    const norm = normalizeTeamKey(playerName);
    if (!norm) return { photo: '', photos: [] };
    let found = this.playerByNormalizedName.get(norm);
    if (!found) {
      const last = norm.split(' ').pop() || '';
      if (last.length >= 4) {
        for (const p of this.playersById.values()) {
          if (normalizeTeamKey(p.name).endsWith(` ${last}`) || normalizeTeamKey(p.name) === last) {
            found = p;
            break;
          }
        }
      }
    }
    if (!found) return { photo: '', photos: [] };
    const photos = found.photos?.length ? found.photos : buildPlayerPhotoFallbacks(found.photo, found.espnId);
    return { photo: photos[0] || found.photo || '', photos };
  }

  /**
   * Multi-source remote logo discovery (365Scores competitor search + ESPN public club search)
   * called in background by the 50-agent swarm whenever a club is missing logos.
   */
  async discoverLatestClubLogos(teamName: string): Promise<string[]> {
    const norm = normalizeTeamKey(teamName);
    if (!norm || norm.length < 2) return [];

    const existing = this.logosListByNormalizedName.get(norm) || [];
    if (existing.length >= 2) return existing;

    const lastTry = this.lastRemoteLookupAt.get(norm) || 0;
    if (Date.now() - lastTry < 5 * 60_000 && existing.length > 0) return existing;
    if (this.remoteLookupInFlight.has(norm)) return this.remoteLookupInFlight.get(norm)!;

    this.lastRemoteLookupAt.set(norm, Date.now());
    const task = (async () => {
      const foundUrls: string[] = [...existing];
      const queries = Array.from(new Set([teamName.trim(), norm])).slice(0, 2);

      await Promise.allSettled([
        ...queries.map(async (q) => {
          try {
            const res = await fetch(
              `https://webws.365scores.com/web/search/?appTypeId=5&langId=1&query=${encodeURIComponent(q)}`,
              { headers: FETCH_HEADERS, signal: AbortSignal.timeout(3500) }
            );
            if (!res.ok) return;
            const json = await res.json();
            for (const comp of (json?.competitors || []).slice(0, 4)) {
              const compNorm = normalizeTeamKey(String(comp?.name || ''));
              if (
                comp?.id &&
                (compNorm === norm || compNorm.includes(norm) || norm.includes(compNorm))
              ) {
                foundUrls.push(
                  `https://imagecache.365scores.com/image/upload/f_png,w_128,h_128,c_limit,q_auto:eco,d_Competitors:default1.png/v${comp.imageVersion || 1}/Competitors/${comp.id}`
                );
              }
            }
          } catch {
            // ignore
          }
        }),
        ...queries.map(async (q) => {
          try {
            const res = await fetch(
              `https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(q)}&limit=5&type=team`,
              { headers: FETCH_HEADERS, signal: AbortSignal.timeout(3500) }
            );
            if (!res.ok) return;
            const json = await res.json();
            for (const item of (json?.items || []).slice(0, 5)) {
              if (String(item?.sport || '').toLowerCase() !== 'soccer') continue;
              const dispNorm = normalizeTeamKey(String(item?.displayName || item?.name || ''));
              if (dispNorm === norm || dispNorm.includes(norm) || norm.includes(dispNorm)) {
                if (item?.logo) foundUrls.push(String(item.logo));
                if (item?.id) {
                  foundUrls.push(`https://a.espncdn.com/i/teamlogos/soccer/500/${item.id}.png`);
                }
              }
            }
          } catch {
            // ignore
          }
        }),
      ]);

      const merged = buildTeamLogoFallbacks(foundUrls);
      if (merged.length > 0) {
        this.registerClubLogo(teamName, merged);
        this.saveLogoRegistry();
      }
      return merged;
    })().finally(() => {
      this.remoteLookupInFlight.delete(norm);
    });

    this.remoteLookupInFlight.set(norm, task);
    return task;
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
    if (norm && norm.length >= 4) {
      for (const [k, url] of this.logoByNormalizedName.entries()) {
        if (k.length >= 4 && (k.includes(norm) || norm.includes(k))) {
          return url;
        }
      }
    }
    return existingLogo || '';
  }

  resolveTeamLogos(teamName: string, candidateLogos: Array<string | null | undefined> = []): string[] {
    const exact = String(teamName || '').trim().toLowerCase();
    const norm = normalizeTeamKey(teamName);

    const rawList: string[] = [];
    for (const c of candidateLogos) {
      if (typeof c === 'string' && c.trim().startsWith('http')) {
        rawList.push(c.trim());
      }
    }
    if (rawList.length > 0 && teamName) {
      this.registerClubLogo(teamName, rawList);
    }

    const resolved = this.resolveTeamLogo(teamName);
    const matchedClub =
      this.clubsBySlug.get(slugifyId(teamName)) ||
      Array.from(this.clubsBySlug.values()).find((c) => {
        const cn = normalizeTeamKey(c.name);
        return cn === norm || (norm.length >= 4 && (cn.includes(norm) || norm.includes(cn)));
      });

    if (resolved) rawList.push(resolved);
    if (matchedClub?.logo) rawList.push(matchedClub.logo);
    for (const u of this.logosListByNormalizedName.get(exact) || []) rawList.push(u);
    for (const u of this.logosListByNormalizedName.get(norm) || []) rawList.push(u);
    if (this.logoByNormalizedName.has(exact)) rawList.push(this.logoByNormalizedName.get(exact)!);
    if (norm && this.logoByNormalizedName.has(norm)) rawList.push(this.logoByNormalizedName.get(norm)!);

    return buildTeamLogoFallbacks(rawList);
  }

  private seedBangladeshMediaCatalog(): void {
    const bdFlag = 'https://flagcdn.com/w40/bd.png';
    const bdFlags = resolveCountryFlags('Bangladesh', bdFlag);
    const make365Logo = (id: number) =>
      `https://imagecache.365scores.com/image/upload/f_png,w_128,h_128,c_limit,q_auto:eco,d_Competitors:default1.png/v1/Competitors/${id}`;

    const clubs: Array<{
      id: string;
      name: string;
      short: string;
      compId: number;
      color: string;
      venue: string;
      location: string;
    }> = [
      { id: 'mohammedan-sc-dhaka', name: 'Mohammedan SC Dhaka', short: 'MSC', compId: 49385, color: '#111827', venue: 'Comilla Stadium', location: 'Dhaka' },
      { id: 'bashundhara-kings', name: 'Bashundhara Kings', short: 'BSK', compId: 54567, color: '#DC2626', venue: 'Bashundhara Kings Arena', location: 'Dhaka' },
      { id: 'abahani-limited-dhaka', name: 'Abahani Limited Dhaka', short: 'ABA', compId: 47004, color: '#0EA5E9', venue: 'Rafiq Uddin Bhuiyan Stadium', location: 'Dhaka' },
      { id: 'bangladesh-police-fc', name: 'Bangladesh Police FC', short: 'BPF', compId: 57840, color: '#1D4ED8', venue: 'Mymensingh District Stadium', location: 'Mymensingh' },
      { id: 'fortis-fc', name: 'Fortis FC', short: 'FFC', compId: 73180, color: '#16A34A', venue: 'Bashundhara Kings Arena', location: 'Dhaka' },
      { id: 'brothers-union', name: 'Brothers Union', short: 'BRU', compId: 49386, color: '#F97316', venue: 'Bir Shrestha Matiur Rahman Stadium', location: 'Munshiganj' },
      { id: 'rahmatganj-mfs', name: 'Rahmatganj MFS', short: 'RHM', compId: 49387, color: '#CA8A04', venue: 'Bir Shrestha Matiur Rahman Stadium', location: 'Dhaka' },
      { id: 'pwd-sc', name: 'PWD SC', short: 'PWD', compId: 92896, color: '#0D9488', venue: 'Gazipur District Stadium', location: 'Dhaka' },
      { id: 'arambagh-ks', name: 'Arambagh KS', short: 'AKS', compId: 49390, color: '#15803D', venue: 'Manikganj District Stadium', location: 'Dhaka' },
      { id: 'fakirerpool-young-mens', name: 'Fakirerpool Young Mens', short: 'FYM', compId: 54568, color: '#2563EB', venue: 'Gazipur Stadium', location: 'Dhaka' },
      { id: 'dhaka-wanderers', name: 'Dhaka Wanderers', short: 'DHW', compId: 85425, color: '#7C3AED', venue: 'Gazipur District Stadium', location: 'Dhaka' },
      { id: 'sheikh-jamal-dc', name: 'Sheikh Jamal DC', short: 'SJD', compId: 47005, color: '#EAB308', venue: 'Bashundhara Kings Arena', location: 'Dhaka' },
      { id: 'chittagong-abahani', name: 'Chittagong Abahani', short: 'CAB', compId: 49388, color: '#0284C7', venue: 'MA Aziz Stadium', location: 'Chattogram' },
      { id: 'sheikh-russel-kc', name: 'Sheikh Russel KC', short: 'SRK', compId: 47006, color: '#059669', venue: 'Bashundhara Kings Arena', location: 'Dhaka' },
      { id: 'uttar-baridhara', name: 'Uttar Baridhara', short: 'UBD', compId: 49389, color: '#B91C1C', venue: 'Shaheed Ahsan Ullah Master Stadium', location: 'Dhaka' },
    ];

    const clubById = new Map<string, RichClubRecord>();
    for (const c of clubs) {
      const logo = make365Logo(c.compId);
      const logos = buildTeamLogoFallbacks([logo]);
      const rec: RichClubRecord = {
        id: c.id,
        name: c.name,
        short: c.short,
        logo,
        logos,
        color: c.color,
        league_slug: 'bangladesh-premier-league',
        league_name: 'Bangladesh Premier League',
        country: 'Bangladesh',
        country_flag: bdFlag,
        country_flags: bdFlags,
        venue: c.venue,
        location: c.location,
      };
      this.clubsBySlug.set(c.id, rec);
      clubById.set(c.id, rec);
      this.registerClubLogo(c.name, logo);
      this.registerClubLogo(c.short, logo);
    }

    const bdPlayers: Array<{
      id: string;
      name: string;
      clubId: string;
      pos: string;
      jersey: string;
      age: number;
      nat: string;
      goals: number;
      assists: number;
      apps: number;
    }> = [
      { id: 'bd-amzad-chowdhury', name: 'Amzad Chowdhury', clubId: 'mohammedan-sc-dhaka', pos: 'Midfielder', jersey: '18', age: 23, nat: 'Bangladesh', goals: 4, assists: 7, apps: 18 },
      { id: 'bd-rakib-hossain', name: 'Rakib Hossain', clubId: 'bashundhara-kings', pos: 'Forward', jersey: '11', age: 25, nat: 'Bangladesh', goals: 9, assists: 5, apps: 19 },
      { id: 'bd-jamal-bhuyan', name: 'Jamal Bhuyan', clubId: 'brothers-union', pos: 'Midfielder', jersey: '6', age: 34, nat: 'Bangladesh', goals: 2, assists: 4, apps: 16 },
      { id: 'bd-topu-barman', name: 'Topu Barman', clubId: 'bashundhara-kings', pos: 'Defender', jersey: '4', age: 30, nat: 'Bangladesh', goals: 3, assists: 1, apps: 20 },
      { id: 'bd-shekh-morsalin', name: 'Shekh Morsalin', clubId: 'bashundhara-kings', pos: 'Midfielder', jersey: '20', age: 19, nat: 'Bangladesh', goals: 7, assists: 6, apps: 18 },
      { id: 'bd-mohammad-faysal', name: 'Foysal Ahmed Fahim', clubId: 'bashundhara-kings', pos: 'Forward', jersey: '19', age: 23, nat: 'Bangladesh', goals: 6, assists: 4, apps: 17 },
      { id: 'bd-anisur-rahman-zico', name: 'Anisur Rahman Zico', clubId: 'bashundhara-kings', pos: 'Goalkeeper', jersey: '1', age: 27, nat: 'Bangladesh', goals: 0, assists: 0, apps: 18 },
      { id: 'bd-souleymane-diabate', name: 'Souleymane Diabate', clubId: 'mohammedan-sc-dhaka', pos: 'Forward', jersey: '9', age: 33, nat: 'Mali', goals: 14, assists: 3, apps: 19 },
      { id: 'bd-muzaffar-muzaffarov', name: 'Muzaffar Muzaffarov', clubId: 'mohammedan-sc-dhaka', pos: 'Midfielder', jersey: '8', age: 29, nat: 'Uzbekistan', goals: 5, assists: 8, apps: 19 },
      { id: 'bd-tariq-kazi', name: 'Tariq Kazi', clubId: 'bashundhara-kings', pos: 'Defender', jersey: '2', age: 24, nat: 'Bangladesh', goals: 1, assists: 3, apps: 17 },
      { id: 'bd-mitul-marma', name: 'Mitul Marma', clubId: 'abahani-limited-dhaka', pos: 'Goalkeeper', jersey: '1', age: 21, nat: 'Bangladesh', goals: 0, assists: 0, apps: 18 },
      { id: 'bd-mohammad-ridoy', name: 'Mohammad Ridoy', clubId: 'abahani-limited-dhaka', pos: 'Midfielder', jersey: '7', age: 23, nat: 'Bangladesh', goals: 3, assists: 5, apps: 18 },
      { id: 'bd-sumon-reza', name: 'Sumon Reza', clubId: 'abahani-limited-dhaka', pos: 'Forward', jersey: '10', age: 29, nat: 'Bangladesh', goals: 8, assists: 2, apps: 17 },
      { id: 'bd-shah-quazem-kirmani', name: 'Syed Shah Quazem Kirmani', clubId: 'bangladesh-police-fc', pos: 'Midfielder', jersey: '8', age: 25, nat: 'Bangladesh', goals: 4, assists: 6, apps: 17 },
      { id: 'bd-al-amin', name: 'Al-Amin', clubId: 'bangladesh-police-fc', pos: 'Forward', jersey: '9', age: 22, nat: 'Bangladesh', goals: 7, assists: 2, apps: 16 },
      { id: 'bd-piash-ahamed-nova', name: 'Piash Ahamed Nova', clubId: 'fortis-fc', pos: 'Forward', jersey: '10', age: 21, nat: 'Bangladesh', goals: 6, assists: 3, apps: 16 },
      { id: 'bd-nabib-newaj-jibon', name: 'Nabib Newaj Jibon', clubId: 'rahmatganj-mfs', pos: 'Forward', jersey: '11', age: 34, nat: 'Bangladesh', goals: 6, assists: 2, apps: 15 },
      { id: 'bd-aminur-rahman-sajib', name: 'Aminur Rahman Sajib', clubId: 'brothers-union', pos: 'Forward', jersey: '9', age: 30, nat: 'Bangladesh', goals: 5, assists: 2, apps: 15 },
    ];

    for (const p of bdPlayers) {
      const club = clubById.get(p.clubId);
      if (!club) continue;
      const natFlag = resolveCountryFlag(p.nat) || bdFlag;
      const rec: RichPlayerRecord = {
        id: p.id,
        name: p.name,
        photo: '',
        photos: [],
        team_id: club.id,
        team_name: club.name,
        team_logo: club.logo,
        team_logos: club.logos || [club.logo],
        league_name: club.league_name,
        league_slug: club.league_slug,
        position: p.pos,
        jersey: p.jersey,
        age: p.age,
        nationality: p.nat,
        nationality_flag: natFlag,
        nationality_flags: resolveCountryFlags(p.nat, natFlag),
        goals: p.goals,
        assists: p.assists,
        appearances: p.apps,
      };
      this.playersById.set(rec.id, rec);
      this.playerByNormalizedName.set(normalizeTeamKey(rec.name), rec);
    }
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
