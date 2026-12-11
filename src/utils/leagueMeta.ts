import type { StandingRow } from '../types';

export const TOP_LEAGUE_PRIORITY: Record<string, number> = {
  'premier-league': 1,
  'champions-league': 2,
  laliga: 3,
  'serie-a': 4,
  bundesliga: 5,
  'ligue-1': 6,
  'europa-league': 7,
  'world-cup': 8,
  'conference-league': 9,
  'nations-league': 10,
  'fa-cup': 11,
  'efl-cup': 12,
  'copa-del-rey': 13,
  'dfb-pokal': 14,
  'coppa-italia': 15,
  'coupe-de-france': 16,
  'saudi-pro-league': 17,
  'afc-champions-league': 18,
  eredivisie: 19,
  'primeira-liga': 20,
  championship: 21,
  'super-lig': 22,
  mls: 23,
  brasileirao: 24,
  'copa-libertadores': 25,
  'liga-mx': 26,
  'liga-profesional': 27,
  'scottish-premiership': 28,
  'belgian-pro-league': 29,
  'j1-league': 30,
  'indian-super-league': 31,
  'bangladesh-premier-league': 32,
  'bangladesh-federation-cup': 33,
};

export function getLeagueOrderRank(slug: string, fallbackRank?: number): number {
  const key = (slug || '').toLowerCase();
  if (key in TOP_LEAGUE_PRIORITY) return TOP_LEAGUE_PRIORITY[key];
  return typeof fallbackRank === 'number' && fallbackRank > 0 ? Math.max(35, fallbackRank) : 80;
}

const EXACT_LEAGUE_COUNTRY: Record<string, string> = {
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
  'bangladesh-federation-cup': 'Bangladesh',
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

const COUNTRY_NAME_PATTERNS: Array<{ pattern: RegExp; country: string }> = [
  // Always check explicit nation names FIRST so "Egypt Premier League" or "Uganda Premier League" NEVER matches England!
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
  { pattern: /\b(ireland|irish)\b/i, country: 'Ireland' },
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
  { pattern: /\b(finland|finnish)\b/i, country: 'Finland' },
  { pattern: /\b(iceland|icelandic)\b/i, country: 'Iceland' },
  { pattern: /\b(romania|romanian)\b/i, country: 'Romania' },
  { pattern: /\b(hungary|hungarian)\b/i, country: 'Hungary' },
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
  { pattern: /\b(india|indian|mumbai|mumbay|calcutta|kolkata|kerala|goa|i-league|ind dsd|isl)\b/i, country: 'India' },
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
  { pattern: /\b(bangladesh|dhaka)\b/i, country: 'Bangladesh' },
  { pattern: /\b(haiti|haitian|haitienne)\b/i, country: 'Haiti' },
  { pattern: /\b(usa|united states|mls|nwsl|usl|national premier soccer|major league soccer)\b/i, country: 'USA' },
  { pattern: /\b(canada|canadian)\b/i, country: 'Canada' },
  { pattern: /\b(mexico|mexican|liga mx|mex u\d+)\b/i, country: 'Mexico' },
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
  // Generic league names LAST
  { pattern: /\b(england|english|epl|fa cup|efl|carabao|vanarama)\b/i, country: 'England' },
  { pattern: /\b(uefa|champions league|europa league|conference league|nations league)\b/i, country: 'Europe' },
  { pattern: /\b(conmebol|libertadores|sudamericana|copa am[ée]rica)\b/i, country: 'South America' },
  { pattern: /\b(afc|asian cup)\b/i, country: 'Asia' },
  { pattern: /\b(caf|afcon)\b/i, country: 'Africa' },
  { pattern: /\b(bundesliga)\b/i, country: 'Germany' },
  { pattern: /\b(ligue [12])\b/i, country: 'France' },
];

export function inferLeagueCountry(leagueName: string, leagueSlug?: string, explicitCountry?: string): string {
  const slugKey = (leagueSlug || '').trim().toLowerCase();
  if (slugKey && EXACT_LEAGUE_COUNTRY[slugKey]) {
    return EXACT_LEAGUE_COUNTRY[slugKey];
  }
  const haystack = `${leagueName || ''} ${slugKey.replace(/[-_]+/g, ' ')}`;
  for (const entry of COUNTRY_NAME_PATTERNS) {
    if (entry.pattern.test(haystack)) {
      return entry.country;
    }
  }
  const cleanExplicit = (explicitCountry || '').trim();
  if (cleanExplicit && cleanExplicit.toLowerCase() !== 'international' && cleanExplicit.toLowerCase() !== 'world') {
    return cleanExplicit;
  }
  return cleanExplicit || 'International';
}

export type ZoneTone = 'green' | 'blue' | 'amber' | 'violet' | 'red';

export interface TableZoneRule {
  tone: ZoneTone;
  label: string;
  short: string;
  from: number;
  to: number;
}

export interface ZoneVisualStyle {
  label: string;
  short: string;
  tone: ZoneTone;
  badgeClass: string;
  dotClass: string;
  swatchClass: string;
}

const ZONE_TONE_STYLES: Record<ZoneTone, { badgeClass: string; dotClass: string; swatchClass: string }> = {
  green: {
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-[#22C55E] ring-1 ring-emerald-500/40',
    dotClass: 'bg-emerald-600 dark:bg-[#22C55E]',
    swatchClass: 'bg-emerald-600 dark:bg-[#22C55E]',
  },
  blue: {
    badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-[#3B82F6] ring-1 ring-blue-500/40',
    dotClass: 'bg-blue-600 dark:bg-[#3B82F6]',
    swatchClass: 'bg-blue-600 dark:bg-[#3B82F6]',
  },
  amber: {
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-[#F59E0B] ring-1 ring-amber-500/40',
    dotClass: 'bg-amber-600 dark:bg-[#F59E0B]',
    swatchClass: 'bg-amber-600 dark:bg-[#F59E0B]',
  },
  violet: {
    badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-400 ring-1 ring-violet-500/40',
    dotClass: 'bg-violet-600 dark:bg-violet-400',
    swatchClass: 'bg-violet-600 dark:bg-violet-400',
  },
  red: {
    badgeClass: 'bg-red-500/15 text-red-700 dark:text-[#EF4444] ring-1 ring-red-500/40',
    dotClass: 'bg-red-600 dark:bg-[#EF4444]',
    swatchClass: 'bg-red-600 dark:bg-[#EF4444]',
  },
};

function classifyDescriptionTone(desc: string): { tone: ZoneTone; short: string; label: string } {
  const clean = desc.trim();
  const d = clean.toLowerCase();

  if (d.includes('relegation play') || d.includes('relegation-play')) {
    return { tone: 'amber', short: 'RPO', label: clean };
  }
  if (d.includes('relegation') || d.includes('eliminated')) {
    return { tone: 'red', short: 'REL', label: clean };
  }
  if (
    d.includes('champions league qual') ||
    d.includes('ucl qual') ||
    d.includes('uefa  qualifying') ||
    d.includes('uefa qualifying') ||
    d.includes('libertadores qual')
  ) {
    return { tone: 'blue', short: 'CLQ', label: clean.replace(/\s+/g, ' ') };
  }
  if (
    d.includes('champions league') ||
    d.includes('round of 16') ||
    d.includes('automatic') ||
    d.includes('next round') ||
    d.includes('libertadores') ||
    d.includes('round one') ||
    d.includes('championship group') ||
    d.includes('quarter-final') ||
    d.includes('quarterfinal') ||
    (d.includes('promotion') && !d.includes('play')) ||
    d === 'qualifies for playoffs'
  ) {
    return { tone: 'green', short: 'Q', label: clean };
  }
  if (
    d.includes('europa league') ||
    d.includes('seeded') ||
    d.includes('sudamericana') ||
    d.includes('promotion play') ||
    d.includes('wild card') ||
    d.includes('play-in') ||
    d.includes('afc champions league two')
  ) {
    return { tone: 'blue', short: 'PO', label: clean };
  }
  if (
    d.includes('conference') ||
    d.includes('ecl') ||
    d.includes('unseeded') ||
    d.includes('playoff') ||
    d.includes('play-off')
  ) {
    return { tone: 'amber', short: 'PO', label: clean };
  }
  return { tone: 'violet', short: 'ZN', label: clean };
}

function getLeagueFallbackRules(leagueSlug: string, totalRows: number): TableZoneRule[] {
  const slug = (leagueSlug || '').toLowerCase();

  if (slug === 'champions-league' || slug === 'europa-league' || slug === 'conference-league') {
    if (totalRows >= 24) {
      return [
        { from: 1, to: 8, tone: 'green', short: 'R16', label: 'Round of 16 (Automatic)' },
        { from: 9, to: 16, tone: 'blue', short: 'SED', label: 'Knockout Play-offs (Seeded)' },
        { from: 17, to: 24, tone: 'amber', short: 'UNS', label: 'Knockout Play-offs (Unseeded)' },
        { from: 25, to: totalRows, tone: 'red', short: 'ELM', label: 'Eliminated' },
      ];
    }
    return [{ from: 1, to: Math.min(2, totalRows), tone: 'green', short: 'KO', label: 'Knockout Stage' }];
  }

  if (slug === 'premier-league' || slug === 'laliga' || slug === 'la-liga' || slug === 'serie-a') {
    const rules: TableZoneRule[] = [
      { from: 1, to: 4, tone: 'green', short: 'UCL', label: 'UEFA Champions League' },
      { from: 5, to: 5, tone: 'blue', short: 'UEL', label: 'UEFA Europa League' },
      { from: 6, to: 6, tone: 'amber', short: 'UECL', label: 'UEFA Conference League' },
    ];
    if (totalRows >= 16) {
      rules.push({ from: totalRows - 2, to: totalRows, tone: 'red', short: 'REL', label: 'Relegation Zone' });
    }
    return rules;
  }

  if (slug === 'bundesliga') {
    return [
      { from: 1, to: 4, tone: 'green', short: 'UCL', label: 'UEFA Champions League' },
      { from: 5, to: 5, tone: 'blue', short: 'UEL', label: 'UEFA Europa League' },
      { from: 6, to: 6, tone: 'amber', short: 'UECL', label: 'UEFA Conference League' },
      ...(totalRows >= 16 ? [{ from: totalRows - 2, to: totalRows - 2, tone: 'violet' as ZoneTone, short: 'RPO', label: 'Relegation Play-off' }] : []),
      ...(totalRows >= 16 ? [{ from: totalRows - 1, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation Zone' }] : []),
    ];
  }

  if (slug === 'ligue-1') {
    return [
      { from: 1, to: 3, tone: 'green', short: 'UCL', label: 'UEFA Champions League' },
      { from: 4, to: 4, tone: 'blue', short: 'CLQ', label: 'UEFA Champions League Qualifiers' },
      { from: 5, to: 5, tone: 'blue', short: 'UEL', label: 'UEFA Europa League' },
      { from: 6, to: 6, tone: 'amber', short: 'UECL', label: 'UEFA Conference League' },
      ...(totalRows >= 16 ? [{ from: totalRows - 2, to: totalRows - 2, tone: 'violet' as ZoneTone, short: 'RPO', label: 'Relegation Play-off' }] : []),
      ...(totalRows >= 16 ? [{ from: totalRows - 1, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation Zone' }] : []),
    ];
  }

  if (slug === 'eredivisie') {
    return [
      { from: 1, to: 2, tone: 'green', short: 'UCL', label: 'UEFA Champions League' },
      { from: 3, to: 3, tone: 'blue', short: 'CLQ', label: 'Champions League Qualifiers' },
      { from: 4, to: 4, tone: 'blue', short: 'UEL', label: 'Europa League Qualifiers' },
      { from: 5, to: 8, tone: 'amber', short: 'EPO', label: 'European Competition Play-offs' },
      ...(totalRows >= 16 ? [{ from: totalRows - 2, to: totalRows - 2, tone: 'violet' as ZoneTone, short: 'RPO', label: 'Relegation Play-off' }] : []),
      ...(totalRows >= 16 ? [{ from: totalRows - 1, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation Zone' }] : []),
    ];
  }

  if (slug === 'primeira-liga' || slug === 'super-lig') {
    return [
      { from: 1, to: 1, tone: 'green', short: 'UCL', label: 'UEFA Champions League' },
      { from: 2, to: 2, tone: 'blue', short: 'CLQ', label: 'Champions League Qualifiers' },
      { from: 3, to: 3, tone: 'blue', short: 'UEL', label: 'UEFA Europa League' },
      { from: 4, to: 4, tone: 'amber', short: 'UECL', label: 'UEFA Conference League' },
      ...(totalRows >= 16 ? [{ from: totalRows - 2, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation Zone' }] : []),
    ];
  }

  if (slug === 'championship' || slug === '2-bundesliga') {
    return [
      { from: 1, to: 2, tone: 'green', short: 'PRO', label: 'Automatic Promotion' },
      { from: 3, to: slug === '2-bundesliga' ? 3 : 6, tone: 'blue', short: 'PO', label: 'Promotion Play-offs' },
      ...(totalRows >= 16 ? [{ from: totalRows - 2, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation Zone' }] : []),
    ];
  }

  if (slug === 'saudi-pro-league') {
    return [
      { from: 1, to: 3, tone: 'green', short: 'ACLE', label: 'AFC Champions League Elite' },
      ...(totalRows >= 14 ? [{ from: totalRows - 2, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation Zone' }] : []),
    ];
  }

  if (slug === 'j1-league') {
    return [
      { from: 1, to: 2, tone: 'green', short: 'ACLE', label: 'AFC Champions League Elite' },
      { from: 3, to: 3, tone: 'blue', short: 'ACL2', label: 'AFC Champions League Two' },
      ...(totalRows >= 16 ? [{ from: totalRows - 2, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation Zone' }] : []),
    ];
  }

  if (slug === 'indian-super-league') {
    return [
      { from: 1, to: 2, tone: 'green', short: 'SF', label: 'ISL Play-offs Semi-Finals' },
      { from: 3, to: 6, tone: 'blue', short: 'PO', label: 'ISL Play-offs Knockout' },
    ];
  }

  if (slug === 'a-league') {
    return [
      { from: 1, to: 2, tone: 'green', short: 'SF', label: 'A-League Finals Semi-Finals' },
      { from: 3, to: 6, tone: 'blue', short: 'EF', label: 'Elimination Finals' },
    ];
  }

  if (slug === 'afc-champions-league') {
    return [
      { from: 1, to: Math.min(8, totalRows), tone: 'green', short: 'R16', label: 'AFC Round of 16' },
    ];
  }

  if (slug === 'mls') {
    return [
      { from: 1, to: 7, tone: 'green', short: 'PO', label: 'MLS Cup Playoffs · Round One' },
      { from: 8, to: 9, tone: 'blue', short: 'WC', label: 'MLS Wild Card Play-offs' },
    ];
  }

  if (slug === 'brasileirao') {
    return [
      { from: 1, to: 4, tone: 'green', short: 'LIB', label: 'Copa Libertadores Group Stage' },
      { from: 5, to: 6, tone: 'blue', short: 'LBQ', label: 'Copa Libertadores Qualifiers' },
      { from: 7, to: 12, tone: 'amber', short: 'SUD', label: 'Copa Sudamericana' },
      ...(totalRows >= 16 ? [{ from: totalRows - 3, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation to Série B' }] : []),
    ];
  }

  if (slug === 'liga-profesional') {
    return [
      { from: 1, to: 3, tone: 'green', short: 'LIB', label: 'Copa Libertadores' },
      { from: 4, to: 9, tone: 'blue', short: 'SUD', label: 'Copa Sudamericana' },
    ];
  }

  if (slug === 'liga-mx') {
    return [
      { from: 1, to: 6, tone: 'green', short: 'QF', label: 'Liguilla Quarter-Finals' },
      { from: 7, to: 10, tone: 'blue', short: 'PI', label: 'Play-In Tournament' },
    ];
  }

  if (slug === 'scottish-premiership') {
    const scRules: TableZoneRule[] = [
      { from: 1, to: 1, tone: 'green', short: 'UCL', label: 'Champions League Play-offs' },
      { from: 2, to: 2, tone: 'blue', short: 'CLQ', label: 'Champions League Qualifiers' },
      { from: 3, to: 4, tone: 'amber', short: 'UECL', label: 'European Qualifiers' },
      ...(totalRows >= 11 ? [{ from: totalRows - 1, to: totalRows - 1, tone: 'violet' as ZoneTone, short: 'RPO', label: 'Relegation Play-off' }] : []),
      ...(totalRows >= 11 ? [{ from: totalRows, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation' }] : []),
    ];
    return scRules;
  }

  if (slug === 'belgian-pro-league' || slug === 'austrian-bundesliga' || slug === 'swiss-super-league' || slug === 'danish-superliga' || slug === 'greek-super-league') {
    return [
      { from: 1, to: Math.min(6, Math.max(2, Math.floor(totalRows / 2))), tone: 'green', short: 'CH', label: 'Championship Play-offs' },
      ...(totalRows >= 12 ? [{ from: totalRows - 1, to: totalRows, tone: 'red' as ZoneTone, short: 'REL', label: 'Relegation Group / Zone' }] : []),
    ];
  }

  if (slug === 'world-cup' || slug === 'nations-league' || slug === 'copa-libertadores' || slug === 'caf-champions-league') {
    return [
      { from: 1, to: Math.min(2, totalRows), tone: 'green', short: 'KO', label: 'Advances to Knockout Stage' },
    ];
  }

  // Generic safe fallback (never falsely claims UEFA Champions League for non-European leagues!)
  const generic: TableZoneRule[] = [
    { from: 1, to: Math.min(2, totalRows), tone: 'green', short: 'TOP', label: 'Top Qualification Zone' },
  ];
  if (totalRows >= 14) {
    generic.push({ from: totalRows - 2, to: totalRows, tone: 'red', short: 'REL', label: 'Relegation Zone' });
  }
  return generic;
}

export interface LeagueZonesResolution {
  getRowZone: (row: StandingRow) => ZoneVisualStyle | null;
  legend: Array<{ range: string; label: string; swatchClass: string }>;
}

/**
 * Resolves 100% dynamic, league-accurate qualification/relegation zones and bottom legend.
 * Prefers official per-row qualification notes from live standings APIs, and falls back to
 * authentic competition-specific rules when a feed omits notes.
 */
export function resolveLeagueZones(rows: StandingRow[], leagueSlug?: string): LeagueZonesResolution {
  const effectiveSlug = leagueSlug || rows[0]?.league_slug || '';
  const totalRows = rows.length;

  // Check if live rows already carry official API qualification descriptions
  const rowsWithDesc = rows.filter((r) => typeof r.description === 'string' && r.description.trim().length > 0);

  if (rowsWithDesc.length > 0) {
    const byPos = new Map<number, ZoneVisualStyle>();
    const legendGroups = new Map<string, { positions: number[]; tone: ZoneTone; label: string }>();

    for (const r of rows) {
      if (!r.description || !r.description.trim()) continue;
      const cls = classifyDescriptionTone(r.description);
      const st = ZONE_TONE_STYLES[cls.tone];
      byPos.set(r.position, {
        label: cls.label,
        short: cls.short,
        tone: cls.tone,
        ...st,
      });
      const existing = legendGroups.get(cls.label) || { positions: [], tone: cls.tone, label: cls.label };
      existing.positions.push(r.position);
      legendGroups.set(cls.label, existing);
    }

    // If API provided top zones (e.g. UCL/UEL) but omitted bottom relegation on an 18-24 team domestic league, append relegation cleanly
    const hasRel = Array.from(legendGroups.keys()).some((k) => /relegat|eliminat/i.test(k));
    if (!hasRel && totalRows >= 16) {
      const fallbackRel = getLeagueFallbackRules(effectiveSlug, totalRows).filter((rule) => rule.tone === 'red' || rule.short === 'RPO');
      for (const rel of fallbackRel) {
        const st = ZONE_TONE_STYLES[rel.tone];
        const posList: number[] = [];
        for (let p = rel.from; p <= rel.to; p++) {
          if (!byPos.has(p)) {
            byPos.set(p, { label: rel.label, short: rel.short, tone: rel.tone, ...st });
            posList.push(p);
          }
        }
        if (posList.length) {
          legendGroups.set(rel.label, { positions: posList, tone: rel.tone, label: rel.label });
        }
      }
    }

    const legend = Array.from(legendGroups.values())
      .map((g) => {
        const sorted = [...g.positions].sort((a, b) => a - b);
        const range = sorted.length === 1 ? `${sorted[0]}` : `${sorted[0]}–${sorted[sorted.length - 1]}`;
        return {
          min: sorted[0],
          range,
          label: g.label,
          swatchClass: ZONE_TONE_STYLES[g.tone].swatchClass,
        };
      })
      .sort((a, b) => a.min - b.min)
      .map(({ range, label, swatchClass }) => ({ range, label, swatchClass }));

    return {
      getRowZone: (row) => byPos.get(row.position) || null,
      legend,
    };
  }

  // Fallback to authentic league-specific rules
  const rules = getLeagueFallbackRules(effectiveSlug, totalRows);
  const getRowZone = (row: StandingRow): ZoneVisualStyle | null => {
    const matched = rules.find((r) => row.position >= r.from && row.position <= r.to);
    if (!matched) return null;
    return {
      label: matched.label,
      short: matched.short,
      tone: matched.tone,
      ...ZONE_TONE_STYLES[matched.tone],
    };
  };

  const legend = rules.map((r) => ({
    range: r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`,
    label: r.label,
    swatchClass: ZONE_TONE_STYLES[r.tone].swatchClass,
  }));

  return { getRowZone, legend };
}
