import React, { useEffect, useMemo, useState } from 'react';
import { Globe, Trophy } from 'lucide-react';
import { cn } from '../utils';

const COUNTRY_ISO_MAP: Record<string, string> = {
  england: 'gb-eng',
  scotland: 'gb-sct',
  wales: 'gb-wls',
  'northern ireland': 'gb-nir',
  'united kingdom': 'gb',
  spain: 'es',
  germany: 'de',
  italy: 'it',
  france: 'fr',
  portugal: 'pt',
  netherlands: 'nl',
  belgium: 'be',
  turkey: 'tr',
  brazil: 'br',
  argentina: 'ar',
  mexico: 'mx',
  usa: 'us',
  'united states': 'us',
  canada: 'ca',
  'saudi arabia': 'sa',
  japan: 'jp',
  'south korea': 'kr',
  'korea republic': 'kr',
  india: 'in',
  bangladesh: 'bd',
  pakistan: 'pk',
  nepal: 'np',
  australia: 'au',
  'new zealand': 'nz',
  china: 'cn',
  thailand: 'th',
  vietnam: 'vn',
  indonesia: 'id',
  malaysia: 'my',
  singapore: 'sg',
  myanmar: 'mm',
  philippines: 'ph',
  qatar: 'qa',
  iran: 'ir',
  iraq: 'iq',
  syria: 'sy',
  jordan: 'jo',
  kuwait: 'kw',
  oman: 'om',
  bahrain: 'bh',
  uae: 'ae',
  'united arab emirates': 'ae',
  lebanon: 'lb',
  palestine: 'ps',
  yemen: 'ye',
  egypt: 'eg',
  morocco: 'ma',
  nigeria: 'ng',
  senegal: 'sn',
  ghana: 'gh',
  cameroon: 'cm',
  algeria: 'dz',
  tunisia: 'tn',
  'south africa': 'za',
  uganda: 'ug',
  sudan: 'sd',
  libya: 'ly',
  ethiopia: 'et',
  tanzania: 'tz',
  kenya: 'ke',
  mauritania: 'mr',
  mali: 'ml',
  liberia: 'lr',
  'ivory coast': 'ci',
  "cote d'ivoire": 'ci',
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
  sweden: 'se',
  norway: 'no',
  denmark: 'dk',
  finland: 'fi',
  iceland: 'is',
  switzerland: 'ch',
  austria: 'at',
  poland: 'pl',
  greece: 'gr',
  croatia: 'hr',
  serbia: 'rs',
  slovenia: 'si',
  slovakia: 'sk',
  ukraine: 'ua',
  czechia: 'cz',
  'czech republic': 'cz',
  romania: 'ro',
  hungary: 'hu',
  ireland: 'ie',
  'republic of ireland': 'ie',
  bulgaria: 'bg',
  cyprus: 'cy',
  bosnia: 'ba',
  'bosnia and herzegovina': 'ba',
  albania: 'al',
  kosovo: 'xk',
  montenegro: 'me',
  'north macedonia': 'mk',
  macedonia: 'mk',
  georgia: 'ge',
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
  russia: 'ru',
  colombia: 'co',
  chile: 'cl',
  uruguay: 'uy',
  ecuador: 'ec',
  paraguay: 'py',
  peru: 'pe',
  bolivia: 'bo',
  venezuela: 've',
  haiti: 'ht',
  jamaica: 'jm',
  'costa rica': 'cr',
  honduras: 'hn',
  panama: 'pa',
  guatemala: 'gt',
  'el salvador': 'sv',
  nicaragua: 'ni',
  'trinidad and tobago': 'tt',
  europe: 'eu',
  // 3-letter FIFA & ISO codes for lineups, referees & player drawers
  eng: 'gb-eng',
  sco: 'gb-sct',
  wal: 'gb-wls',
  nir: 'gb-nir',
  gbr: 'gb',
  esp: 'es',
  ger: 'de',
  deu: 'de',
  fra: 'fr',
  ita: 'it',
  por: 'pt',
  prt: 'pt',
  ned: 'nl',
  nld: 'nl',
  bel: 'be',
  bra: 'br',
  arg: 'ar',
  uru: 'uy',
  ury: 'uy',
  col: 'co',
  chi: 'cl',
  chl: 'cl',
  ecu: 'ec',
  per: 'pe',
  par: 'py',
  pry: 'py',
  ven: 've',
  bol: 'bo',
  mex: 'mx',
  can: 'ca',
  crc: 'cr',
  cri: 'cr',
  hon: 'hn',
  hnd: 'hn',
  pan: 'pa',
  jam: 'jm',
  cro: 'hr',
  hrv: 'hr',
  srb: 'rs',
  svn: 'si',
  svk: 'sk',
  pol: 'pl',
  nor: 'no',
  swe: 'se',
  den: 'dk',
  dnk: 'dk',
  fin: 'fi',
  isl: 'is',
  sui: 'ch',
  che: 'ch',
  aut: 'at',
  irl: 'ie',
  tur: 'tr',
  gre: 'gr',
  grc: 'gr',
  ukr: 'ua',
  cze: 'cz',
  rou: 'ro',
  hun: 'hu',
  bul: 'bg',
  bgr: 'bg',
  cyp: 'cy',
  bih: 'ba',
  alb: 'al',
  kos: 'xk',
  mne: 'me',
  mkd: 'mk',
  geo: 'ge',
  aze: 'az',
  arm: 'am',
  kaz: 'kz',
  uzb: 'uz',
  blr: 'by',
  mda: 'md',
  rus: 'ru',
  jpn: 'jp',
  kor: 'kr',
  ind: 'in',
  ban: 'bd',
  bgd: 'bd',
  pak: 'pk',
  nep: 'np',
  npl: 'np',
  aus: 'au',
  nzl: 'nz',
  chn: 'cn',
  tha: 'th',
  vie: 'vn',
  vnm: 'vn',
  idn: 'id',
  mas: 'my',
  mys: 'my',
  sin: 'sg',
  sgp: 'sg',
  ksa: 'sa',
  sau: 'sa',
  qat: 'qa',
  are: 'ae',
  irn: 'ir',
  irq: 'iq',
  syr: 'sy',
  jor: 'jo',
  kuw: 'kw',
  kwt: 'kw',
  omn: 'om',
  bhr: 'bh',
  lbn: 'lb',
  pse: 'ps',
  yem: 'ye',
  egy: 'eg',
  mar: 'ma',
  sen: 'sn',
  nga: 'ng',
  gha: 'gh',
  cmr: 'cm',
  civ: 'ci',
  dza: 'dz',
  alg: 'dz',
  tun: 'tn',
  zaf: 'za',
  rsa: 'za',
  uga: 'ug',
  sdn: 'sd',
  lby: 'ly',
  eth: 'et',
  tan: 'tz',
  tza: 'tz',
  ken: 'ke',
  mtn: 'mr',
  mrt: 'mr',
  mli: 'ml',
  lbr: 'lr',
  ang: 'ao',
  ago: 'ao',
  zam: 'zm',
  zmb: 'zm',
  zim: 'zw',
  zwe: 'zw',
  cgo: 'cg',
  cog: 'cg',
  cod: 'cd',
  rwa: 'rw',
  cpv: 'cv',
  gam: 'gm',
  gmb: 'gm',
  sle: 'sl',
};

const LEAGUE_LOGO_BY_NAME: Array<{ pattern: RegExp; urls: string[] }> = [
  { pattern: /^premier league$|english premier/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/23.png'] },
  { pattern: /champions league/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/2.png'] },
  { pattern: /europa league/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/2310.png'] },
  { pattern: /conference league/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/20296.png'] },
  { pattern: /laliga|la liga/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/15.png'] },
  { pattern: /bundesliga/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/10.png'] },
  { pattern: /serie a/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/12.png'] },
  { pattern: /ligue 1/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/9.png'] },
  { pattern: /saudi pro/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/2488.png'] },
  { pattern: /eredivisie/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/11.png'] },
  { pattern: /primeira liga/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/14.png'] },
  { pattern: /mls|major league soccer/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/19.png'] },
  { pattern: /fa cup/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/40.png'] },
  { pattern: /copa del rey/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/80.png'] },
  { pattern: /dfb[\s-]?pokal/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/2061.png'] },
  { pattern: /j1 league/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/2199.png'] },
  { pattern: /indian super league/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/2341.png'] },
  { pattern: /a-league/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/1308.png'] },
  { pattern: /afc champions/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/2314.png'] },
  { pattern: /caf champions/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/2315.png'] },
  { pattern: /club world cup/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/22902.png'] },
  { pattern: /world cup/i, urls: ['https://a.espncdn.com/i/leaguelogos/soccer/500/4.png'] },
];

function buildFlagCandidates(country?: string, primary?: string, extras?: string[]): string[] {
  const out: string[] = [];
  const push = (u?: string) => {
    const clean = (u || '').trim();
    if (clean && !out.includes(clean)) out.push(clean);
  };
  const key = String(country || '').trim().toLowerCase();
  const code = COUNTRY_ISO_MAP[key];
  // Prefer exact resolved country flag first so stale/mismatched cached URLs never override the true nation flag
  if (code) {
    push(`https://flagcdn.com/w40/${code}.png`);
    push(`https://flagcdn.com/w80/${code}.png`);
    push(`https://flagcdn.com/${code}.svg`);
    push(`https://cdn.jsdelivr.net/gh/lipis/flag-icons/flags/4x3/${code}.svg`);
  }
  push(primary);
  if (Array.isArray(extras)) {
    for (const u of extras) push(u);
  }
  if (primary && primary.includes('flagcdn.com/w40/')) {
    push(primary.replace('/w40/', '/w80/'));
    push(primary.replace('/w40/', '/').replace('.png', '.svg'));
  }
  return out;
}

export const CountryFlag: React.FC<{
  country?: string;
  flag?: string;
  fallbackFlags?: string[];
  className?: string;
}> = ({ country = 'International', flag, fallbackFlags, className }) => {
  const candidates = useMemo(
    () => buildFlagCandidates(country, flag, fallbackFlags),
    [country, flag, fallbackFlags]
  );
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [flag, country]);

  const active = candidates[idx];
  if (active) {
    return (
      <img
        src={active}
        alt={country}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setIdx((i) => i + 1)}
        className={cn('h-3.5 w-5 shrink-0 rounded-[2px] border border-border/50 object-cover shadow-xs', className)}
      />
    );
  }
  return <Globe className={cn('h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-[#3B82F6]', className)} />;
};

function buildLeagueLogoCandidates(name: string, primary?: string, extras?: string[]): string[] {
  const out: string[] = [];
  const pushWithMirrors = (u?: string) => {
    const clean = (u || '').trim();
    if (!clean) return;
    if (!out.includes(clean)) out.push(clean);
    if (clean.includes('espncdn.com/i/leaguelogos/soccer/500/')) {
      const m1 = clean.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/');
      const m2 = clean.replace('https://a.espncdn.com/', 'https://a2.espncdn.com/');
      const m3 = clean.replace('/soccer/500/', '/soccer/500-dark/');
      for (const m of [m1, m2, m3]) {
        if (!out.includes(m)) out.push(m);
      }
    }
  };
  pushWithMirrors(primary);
  if (Array.isArray(extras)) {
    for (const u of extras) pushWithMirrors(u);
  }
  if (!out.length && name) {
    for (const entry of LEAGUE_LOGO_BY_NAME) {
      if (entry.pattern.test(name.trim())) {
        for (const u of entry.urls) pushWithMirrors(u);
        break;
      }
    }
  }
  return out;
}

export const LeagueLogo: React.FC<{
  name: string;
  logo?: string;
  fallbackLogos?: string[];
  className?: string;
  size?: 'xs' | 'sm' | 'md';
}> = ({ name, logo, fallbackLogos, className, size = 'sm' }) => {
  const candidates = useMemo(
    () => buildLeagueLogoCandidates(name, logo, fallbackLogos),
    [name, logo, fallbackLogos]
  );
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [logo, name]);

  const dims = size === 'xs' ? 'h-4 w-4 p-[1px] rounded' : size === 'md' ? 'h-9 w-9 p-1.5 rounded-xl' : 'h-7 w-7 p-1 rounded-xl';
  const active = candidates[idx];

  if (size === 'xs') {
    if (active) {
      return (
        <span className={cn('crest-plate inline-grid shrink-0 place-items-center', dims, className)}>
          <img
            src={active}
            alt={name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setIdx((i) => i + 1)}
            className="logo-3d h-full w-full object-contain"
          />
        </span>
      );
    }
    return <Trophy className={cn('h-3.5 w-3.5 shrink-0 text-primary', className)} />;
  }

  return (
    <span className={cn('crest-plate grid shrink-0 place-items-center', dims, className)}>
      {active ? (
        <img
          src={active}
          alt={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setIdx((i) => i + 1)}
          className="logo-3d h-full w-full object-contain"
        />
      ) : (
        <Trophy className="h-4 w-4 text-emerald-700 dark:text-emerald-600" />
      )}
    </span>
  );
};

function buildPlayerPhotoCandidates(primary?: string, extras?: string[]): string[] {
  const out: string[] = [];
  const push = (u?: string) => {
    const clean = (u || '').trim();
    if (clean && !out.includes(clean)) out.push(clean);
  };
  push(primary);
  if (Array.isArray(extras)) {
    for (const u of extras) push(u);
  }
  if (primary && primary.includes('https://a.espncdn.com/')) {
    push(primary.replace('https://a.espncdn.com/', 'https://a1.espncdn.com/'));
    push(primary.replace('https://a.espncdn.com/', 'https://a2.espncdn.com/'));
  }
  return out;
}

export const PlayerPhoto: React.FC<{
  name: string;
  photo?: string;
  fallbackPhotos?: string[];
  size?: 'sm' | 'md' | 'lg';
}> = ({ name, photo, fallbackPhotos, size = 'md' }) => {
  const candidates = useMemo(() => buildPlayerPhotoCandidates(photo, fallbackPhotos), [photo, fallbackPhotos]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [photo, name]);

  const dims =
    size === 'lg'
      ? 'h-24 w-24 sm:h-28 sm:w-28 rounded-2xl text-2xl'
      : size === 'sm'
      ? 'h-11 w-11 rounded-xl text-xs'
      : 'h-13 w-13 rounded-2xl text-sm';

  const active = candidates[idx];
  if (active) {
    return (
      <img
        src={active}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setIdx((i) => i + 1)}
        className={`${dims} logo-3d shrink-0 border border-border/70 bg-surface-2 object-cover object-top shadow-md`}
      />
    );
  }

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase();
  return (
    <div
      className={`${dims} grid shrink-0 place-items-center border border-border/70 bg-gradient-to-br from-emerald-600/20 via-surface-2 to-blue-600/20 font-heading font-extrabold text-emerald-700 dark:text-primary shadow-md`}
    >
      {initials || 'PL'}
    </div>
  );
};
