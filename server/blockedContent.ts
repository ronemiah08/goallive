/**
 * Permanent site-wide exclusion policy.
 * Ensures zero Israel leagues, teams, matches, countries, standings, or TV channels
 * are ever ingested, cached, or displayed anywhere on the platform.
 */

const BLOCKED_COUNTRY_RE = /\b(israel|israeli)\b/i;

const BLOCKED_LEAGUE_RE =
  /\b(israel|israeli|ligat\s*ha'?al|liga\s*leumit|liga\s*alef|liga\s*bet|liga\s*gimel|toto\s*cup|gvia\s*hamedina|state\s*cup\s*israel)\b/i;

const BLOCKED_TEAM_RE =
  /\b(israel|israeli|maccabi|hapoel|beitar|bnei\s+sakhnin|bnei\s+yehuda|bnei\s+eilat|bnei\s+rein|bnei\s+abu\s+snan|ironi\b|sekzia\s+nes\s+ziona|nes\s+ziona|ashdod|kiryat\s+shmona|kiryat\s+gat|kiryat\s+ata|kiryat\s+yam|netanya|petah\s+tikva|kfar\s+saba|ramat\s+hasharon|ramat\s+gan|nordia\s+jerusalem|tzeiri\s+tira|akhva\s+sha'?ab|m\.?\s*s\.?\s*ramla|herzliya|hadera|yarka|ein\s+mahil|yavne|hapoel\s+lod|netivot|mahne[- ]?yehuda|haifa|tel\s+aviv|be'?er\s*sheva|hapoel\s+be'?er|jerusalem|rishon\s+lezion|ra'?anana|kfar\s+qasim|umm\s+al[- ]?fahm|nof\s+hagalil|tiberias|sakhnin|afula|holon|bat\s+yam|eilat|dimona|sha'?arayim|shimshon\s+tel\s+aviv|ashkelon|rehovot)\b/i;

export function isBlockedCountry(country?: string | null, isoCode?: string | null): boolean {
  const code = String(isoCode || '').trim().toUpperCase();
  if (code === 'IL' || code === 'ISR') return true;
  const name = String(country || '').trim();
  return Boolean(name) && BLOCKED_COUNTRY_RE.test(name);
}

export function isBlockedLeague(
  slug?: string | null,
  name?: string | null,
  country?: string | null
): boolean {
  if (isBlockedCountry(country)) return true;
  const sig = `${slug || ''} ${name || ''} ${country || ''}`.trim();
  return Boolean(sig) && (BLOCKED_LEAGUE_RE.test(sig) || BLOCKED_COUNTRY_RE.test(sig));
}

export function isBlockedTeam(teamName?: string | null): boolean {
  const clean = String(teamName || '').trim();
  if (!clean) return false;
  return BLOCKED_TEAM_RE.test(clean);
}

const UEFA_COMPETITION_RE =
  /\b(champions[- ]?league|europa[- ]?league|conference[- ]?league|uefa)\b/i;

let allowIsraelInUefaCompetitions = false;

export function setAllowIsraelInUefaCompetitions(allow: boolean): void {
  allowIsraelInUefaCompetitions = Boolean(allow);
}

export function getAllowIsraelInUefaCompetitions(): boolean {
  return allowIsraelInUefaCompetitions;
}

export function isBlockedMatch(m: {
  league_slug?: string | null;
  league_name?: string | null;
  home_name?: string | null;
  away_name?: string | null;
  venue?: string | null;
  round?: string | null;
  country?: string | null;
}): boolean {
  if (!m) return false;
  if (isBlockedCountry(m.country)) return true;
  if (isBlockedLeague(m.league_slug, m.league_name, m.country)) return true;
  const homeBlocked = isBlockedTeam(m.home_name);
  const awayBlocked = isBlockedTeam(m.away_name);
  if (homeBlocked || awayBlocked) {
    // Allow UEFA European club matches involving a major non-Israeli opponent ONLY when explicitly enabled by Admin
    const isUefa = UEFA_COMPETITION_RE.test(`${m.league_slug || ''} ${m.league_name || ''}`);
    if (allowIsraelInUefaCompetitions && isUefa && !(homeBlocked && awayBlocked)) {
      return false;
    }
    return true;
  }
  if (m.venue && BLOCKED_COUNTRY_RE.test(m.venue)) return true;
  if (m.round && (BLOCKED_LEAGUE_RE.test(m.round) || BLOCKED_COUNTRY_RE.test(m.round))) return true;
  return false;
}

export function isBlockedTvChannel(ch: {
  name?: string | null;
  country?: string | null;
  country_code?: string | null;
  group?: string | null;
}): boolean {
  if (!ch) return false;
  if (isBlockedCountry(ch.country, ch.country_code)) return true;
  if (ch.name && BLOCKED_COUNTRY_RE.test(ch.name)) return true;
  if (ch.group && BLOCKED_COUNTRY_RE.test(ch.group)) return true;
  return false;
}
