import { assertSafePublicHttpUrl } from '../security.ts';
import { cleanDisplayChannelName, detectStreamProtocol, inferLanguage, inferResolutionHint } from './channelMatcher.ts';
import type { ChannelCategory, RawDiscoveredEntry, StreamHeaders } from './types.ts';

function extractAttr(line: string, key: string): string {
  const m = line.match(new RegExp(`${key}="([^"]*)"`, 'i'));
  return m ? m[1].trim() : '';
}

export function splitStreamUrlAndHeaders(rawInput: string): { streamUrl: string; streamHeaders?: StreamHeaders } {
  const normalized = rawInput.trim().startsWith('hls://') ? `http://${rawInput.trim().slice(6)}` : rawInput.trim();
  const pipeIdx = normalized.indexOf('|');
  if (pipeIdx < 0) {
    return { streamUrl: normalized };
  }

  const streamUrl = normalized.slice(0, pipeIdx).trim();
  const headerPart = normalized.slice(pipeIdx + 1).trim();
  const headers: StreamHeaders = {};

  for (const segment of headerPart.split('&')) {
    const eqIdx = segment.indexOf('=');
    if (eqIdx <= 0) continue;
    const rawKey = decodeURIComponent(segment.slice(0, eqIdx)).trim().toLowerCase();
    const rawVal = decodeURIComponent(segment.slice(eqIdx + 1)).trim();
    if (!rawVal) continue;
    if (rawKey === 'referer' || rawKey === 'referrer') {
      if (rawVal.startsWith('http://') || rawVal.startsWith('https://')) {
        headers.referer = rawVal.slice(0, 400);
      }
    } else if (rawKey === 'user-agent' || rawKey === 'useragent') {
      headers.userAgent = rawVal.slice(0, 240);
    }
  }

  return {
    streamUrl,
    streamHeaders: headers.referer || headers.userAgent ? headers : undefined,
  };
}

function isNoiseBannerEntry(name: string, streamUrl: string): boolean {
  const lowerName = name.trim().toLowerCase();
  const lowerUrl = streamUrl.trim().toLowerCase();
  if (!lowerName) return true;
  if (lowerName.startsWith('off |') || lowerName.includes('welcome to playz')) return true;
  if (lowerUrl.includes('/promo/master.m3u8')) return true;
  return false;
}

const ADULT_CATEGORY_SET = new Set(['xxx', 'adult', 'adults', 'nsfw', 'porn', 'erotic', 'erotica', '18+', '+18', 'sex']);

// Match explicit adult/18+/NSFW markers while protecting legitimate names like Essex, Sussex, Middlesex, La Sexta.
const ADULT_KEYWORD_REGEX =
  /(?:\b(?:xxx|nsfw|porn|porno|pornhub|xvideos|xnxx|xhamster|redtube|youporn|brazzers|bangbros|realitykings|naughty\s*america|playboy|penthouse|hustler|dorcel|marc\s*dorcel|vivid\s*(?:tv|red|touch)|private\s*(?:tv|hd|spice|gold)|redlight|red\s*light|blue\s*hustler|beate[\s-]*uhse|erox|eroxxx|erotic|erotica|erotika|adult|adults|adulto|adultos|onlyfans|chaturbate|stripchat|cam4|camsoda|livejasmin|myfreecams|bongacams|sex\s*(?:tv|hd|channel|club|view|station|world|zone|mix|plus|cinema|planet)|sexy\s*(?:tv|hd|girl|girls|channel|hot|babes)|hot\s*(?:babes|girls|club|tv\s*18|xxx)|babes\s*tv|babestation|studio\s*66|television\s*x|tv\s*x\b|extasy\s*tv|sct\s*(?:hd|tv|4|5|6|7)|centoxcento|pink[\s-]*o[\s-]*tv|pink\s*erotic|dusk\s*tv|visit[\s-]*x|jasmin\s*tv|manhandle|flirt\s*tv|naughty\s*tv|spice\s*platinum|xtasy|x[\s-]*mo|xts|superone\s*hd|nuart\s*tv|fap\s*tv|hentai|milf|fetish|bdsm|boobs|tits|pussy|cock|dick|orgasm|stripper|striptease|escort|webcam\s*girls)\b|(?:^|[\s([\-|/])(?:18\+|\+18|21\+|\+21|x{3,})(?:$|[\s)\]\-|/])|🔞)/i;

const ADULT_URL_REGEX =
  /(?:\/xxx\/|\/adult\/|\/porn\/|\/nsfw\/|\/erotic\/|brazzers|pornhub|xvideos|xnxx|xhamster|chaturbate|stripchat|dorcel|playboytv|hustlertv|redlight|babestation|livejasmin|cam4\.com|camsoda|bongacams)/i;

export function isAdultChannelEntry(
  name: string,
  group = '',
  streamUrl = '',
  categories?: string[]
): boolean {
  if (Array.isArray(categories)) {
    for (const cat of categories) {
      const normalized = String(cat || '').trim().toLowerCase();
      if (ADULT_CATEGORY_SET.has(normalized) || normalized.includes('xxx') || normalized.includes('adult') || normalized.includes('nsfw') || normalized.includes('porn') || normalized.includes('erotic')) {
        return true;
      }
    }
  }

  // Strip known safe place/network names containing "sex" substring before keyword matching
  const sanitizeSafeWords = (value: string) =>
    value
      .replace(/\b(?:essex|sussex|middlesex|wessex|la\s*sexta|lasexta|sexta|sexto)\b/gi, ' ')
      .trim();

  const safeName = sanitizeSafeWords(String(name || ''));
  const safeGroup = sanitizeSafeWords(String(group || ''));
  const combined = `${safeName} | ${safeGroup}`;

  if (ADULT_KEYWORD_REGEX.test(combined)) return true;
  if (streamUrl && ADULT_URL_REGEX.test(streamUrl)) return true;
  return false;
}

function inferCountryFromMeta(
  explicitCountry: string,
  tvgId: string,
  group: string,
  repoId: string,
  defaultCountry?: string,
  channelName = ''
): string {
  if (explicitCountry) {
    const up = explicitCountry.trim().toUpperCase();
    return up === 'UK' ? 'GB' : up.slice(0, 2);
  }
  const idMatch = tvgId.match(/\.([a-z]{2})(?:@|$)/i);
  if (idMatch) {
    const code = idMatch[1].toUpperCase();
    return code === 'UK' ? 'GB' : code;
  }
  const upperGroup = group.trim().toUpperCase();
  if (upperGroup === 'CN') return 'CN';
  if (repoId === 'iptv-org-uk') return 'GB';

  // Never stamp BD onto international sports networks bundled inside BDIX playlists
  if (
    /\b(bein|willow|a[\s-]?sports?|ptv[\s-]?sports?|sky[\s-]?sports?|tnt[\s-]?sports?|bt[\s-]?sports?|star[\s-]?sports?|sony[\s-]?(?:ten|sports?)|eurosport|dazn|espn|hubpremier|eleven|movistar|canal\+)\b/i.test(
      channelName
    )
  ) {
    return '';
  }

  if (
    repoId === 'bdix-iptv' ||
    repoId.includes('bdix') ||
    repoId.includes('toffee') ||
    repoId.includes('mrgify') ||
    repoId.includes('playztv') ||
    /\b(bangladesh|bdix|bangla)\b/i.test(group)
  ) {
    return 'BD';
  }
  if (defaultCountry) return defaultCountry;
  return '';
}

export function extractEpgUrlsFromM3u(rawContent: string): string[] {
  const firstLines = rawContent.slice(0, 8192);
  const urls = new Set<string>();
  const matches = firstLines.matchAll(/(?:url-tvg|x-tvg-url)="([^"]+)"/gi);
  for (const m of matches) {
    for (const part of m[1].split(',')) {
      const trimmed = part.trim();
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        urls.add(trimmed);
      }
    }
  }
  return Array.from(urls);
}

export function parseM3uEntries(
  rawContent: string,
  meta: {
    repositoryId: string;
    repositoryName: string;
    repositoryUrl: string;
    playlistRef: string;
    defaultCountry?: string;
  }
): RawDiscoveredEntry[] {
  const rawLines = rawContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const lines: string[] = [];
  for (const line of rawLines) {
    if (
      lines.length > 0 &&
      lines[lines.length - 1].startsWith('#EXTINF:') &&
      !line.startsWith('#') &&
      !line.startsWith('http://') &&
      !line.startsWith('https://')
    ) {
      lines[lines.length - 1] = `${lines[lines.length - 1]} ${line}`;
    } else if (
      lines.length > 0 &&
      (lines[lines.length - 1].startsWith('http://') || lines[lines.length - 1].startsWith('https://')) &&
      !line.startsWith('#') &&
      !line.startsWith('http://') &&
      !line.startsWith('https://')
    ) {
      lines[lines.length - 1] = `${lines[lines.length - 1]}${line}`;
    } else {
      lines.push(line);
    }
  }

  const entries: RawDiscoveredEntry[] = [];
  let pendingInfo: string | null = null;

  for (const line of lines) {
    if (line.startsWith('#EXTINF:')) {
      pendingInfo = line;
      continue;
    }
    if (line.startsWith('#')) continue;

    const { streamUrl, streamHeaders } = splitStreamUrlAndHeaders(line);
    if (!streamUrl.startsWith('http://') && !streamUrl.startsWith('https://')) {
      pendingInfo = null;
      continue;
    }

    const info = pendingInfo || '#EXTINF:-1,Live Channel';
    pendingInfo = null;

    const commaIdx = info.lastIndexOf(',');
    const rawDisplay = commaIdx >= 0 ? info.slice(commaIdx + 1).trim() : '';
    const tvgName = extractAttr(info, 'tvg-name');
    const tvgId = extractAttr(info, 'tvg-id');
    let name = rawDisplay || tvgName || 'Live Channel';
    if (name.includes('like Gecko)')) {
      name = name.replace(/like Gecko\).*?group-title="[^"]*",/i, '').trim() || tvgName || 'Sports Stream';
    }
    name = cleanDisplayChannelName(name) || 'Live Channel';

    if (isNoiseBannerEntry(rawDisplay || name, streamUrl)) {
      continue;
    }

    const logo = extractAttr(info, 'tvg-logo').replace(/\s+/g, '');
    const group = (extractAttr(info, 'group-title') || 'General').split(';')[0] || 'General';
    if (isAdultChannelEntry(rawDisplay || name, group, streamUrl)) {
      continue;
    }
    const country = inferCountryFromMeta(
      extractAttr(info, 'tvg-country'),
      tvgId,
      group,
      meta.repositoryId,
      meta.defaultCountry,
      name
    );
    const language = inferLanguage(extractAttr(info, 'tvg-language'), country, name, group);

    entries.push({
      originalName: name,
      streamUrl,
      streamHeaders,
      logo,
      country,
      language,
      group,
      epgId: tvgId,
      repositoryId: meta.repositoryId,
      repositoryName: meta.repositoryName,
      repositoryUrl: meta.repositoryUrl,
      playlistRef: meta.playlistRef,
      protocolHint: detectStreamProtocol(streamUrl),
      resolutionHint: inferResolutionHint(rawDisplay || name),
    });
  }

  return entries;
}

export function parseJsonChannelEntries(
  rawJson: string,
  meta: {
    repositoryId: string;
    repositoryName: string;
    repositoryUrl: string;
    playlistRef: string;
    defaultCountry?: string;
  }
): RawDiscoveredEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }

  const list = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null
    ? (parsed as Record<string, unknown>).channels ||
      (parsed as Record<string, unknown>).streams ||
      (parsed as Record<string, unknown>).items ||
      (parsed as Record<string, unknown>).data ||
      []
    : [];

  if (!Array.isArray(list)) return [];

  const entries: RawDiscoveredEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawUrlCandidate = String(
      rec.url || rec.stream_url || rec.streamUrl || rec.hls_url || rec.link || rec.m3u8 || ''
    ).trim();
    if (!rawUrlCandidate || rawUrlCandidate.toUpperCase() === 'N/A') continue;

    const { streamUrl, streamHeaders } = splitStreamUrlAndHeaders(rawUrlCandidate);
    if (!streamUrl.startsWith('http://') && !streamUrl.startsWith('https://')) continue;

    const rawName = String(
      rec.name || rec.channel_name || rec.channel || rec.title || rec.tvg_name || 'Live Channel'
    ).trim();
    const cleanedName = cleanDisplayChannelName(rawName) || rawName;
    if (isNoiseBannerEntry(rawName, streamUrl)) continue;

    const country = String(rec.country || meta.defaultCountry || '').trim().toUpperCase().slice(0, 2);
    const group = String(rec.group || rec.category || rec.genre || 'General').trim();
    if (rec.is_nsfw === true || isAdultChannelEntry(rawName, group, streamUrl)) continue;
    const language = String(rec.language || rec.lang || '').trim();
    const epgId = String(rec.epg_id || rec.tvg_id || rec.channel_id || rec.id || '').trim();
    const logo = String(rec.logo || rec.logo_url || rec.tvg_logo || rec.icon || '').trim();
    const explicitCategory = validateOptionalCategory(rec.category);

    entries.push({
      originalName: cleanedName,
      streamUrl,
      streamHeaders,
      logo,
      country,
      language: inferLanguage(language, country, cleanedName, group),
      group,
      epgId,
      repositoryId: meta.repositoryId,
      repositoryName: meta.repositoryName,
      repositoryUrl: meta.repositoryUrl,
      playlistRef: meta.playlistRef,
      protocolHint: detectStreamProtocol(streamUrl),
      resolutionHint: inferResolutionHint(rawName) || (typeof rec.quality === 'string' ? rec.quality : null),
      explicitCategory,
    });
  }
  return entries;
}

function validateOptionalCategory(val: unknown): ChannelCategory | undefined {
  const valid: ChannelCategory[] = [
    'Sports 4K',
    'Sports',
    'Movies',
    'News',
    'Entertainment',
    'Kids',
    'Documentary',
    'Music',
    'Bangladesh',
    'Middle East',
    'India / JioTV',
    'Public TV',
  ];
  if (typeof val !== 'string') return undefined;
  return valid.find((v) => v.toLowerCase() === val.trim().toLowerCase());
}

export interface XmlTvChannelMeta {
  epgId: string;
  displayName: string;
  logo: string;
  language: string;
}

export function parseXmlTvChannelMetadata(rawXml: string): Map<string, XmlTvChannelMeta> {
  const map = new Map<string, XmlTvChannelMeta>();
  const channelBlocks = rawXml.matchAll(/<channel\s+[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/channel>/gi);
  for (const match of channelBlocks) {
    const id = match[1].trim();
    const body = match[2];
    const nameMatch = body.match(/<display-name(?:\s+lang="([^"]+)")?[^>]*>([^<]+)<\/display-name>/i);
    const iconMatch = body.match(/<icon\s+[^>]*src="([^"]+)"/i);
    if (id) {
      map.set(id.toLowerCase(), {
        epgId: id,
        displayName: (nameMatch?.[2] || '').trim(),
        logo: (iconMatch?.[1] || '').trim(),
        language: (nameMatch?.[1] || '').trim(),
      });
    }
    if (map.size > 15000) break;
  }
  return map;
}

export interface RepositoryScanResult {
  repoType: 'github-repo' | 'm3u-url' | 'json-url' | 'xmltv-url';
  discoveredFiles: string[];
  epgUrls: string[];
  entries: RawDiscoveredEntry[];
  xmlTvMetadata: Map<string, XmlTvChannelMeta>;
}

export function cleanTrackedSourceUrl(raw: string): string {
  const trimmed = raw.trim();
  try {
    const u = new URL(trimmed);
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid']) {
      u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    return trimmed;
  }
}

function parseGitHubRepoUrl(
  urlObj: URL
): { owner: string; repo: string; branch?: string; subPath?: string; directRawUrl?: string } | null {
  if (urlObj.hostname !== 'github.com' && urlObj.hostname !== 'www.github.com') return null;
  const parts = urlObj.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');

  // Support https://github.com/owner/repo/raw/branch/file.m3u or .../blob/branch/file.m3u
  if ((parts[2] === 'raw' || parts[2] === 'blob') && parts.length >= 5) {
    const rest = parts.slice(3);
    const branchAndPath = rest[0] === 'refs' && rest[1] === 'heads' ? rest.slice(2) : rest;
    if (branchAndPath.length >= 2) {
      const br = branchAndPath[0];
      const filePath = branchAndPath.slice(1).join('/');
      return {
        owner,
        repo,
        branch: br,
        subPath: filePath,
        directRawUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${br}/${filePath}`,
      };
    }
  }

  if (parts[2] === 'tree' && parts[3]) {
    return { owner, repo, branch: parts[3], subPath: parts.slice(4).join('/') };
  }
  return { owner, repo };
}

function isNonPlaylistRepoJson(lowerPath: string): boolean {
  if (
    lowerPath.includes('package.json') ||
    lowerPath.includes('package-lock.json') ||
    lowerPath.includes('tsconfig') ||
    lowerPath.includes('eslint') ||
    lowerPath.includes('vercel.json') ||
    lowerPath.includes('manifest.json') ||
    lowerPath.includes('policy.json') ||
    lowerPath.includes('schema.json') ||
    lowerPath.includes('workflow_registry.json') ||
    lowerPath.includes('baseline-') ||
    lowerPath.includes('meta.json') ||
    lowerPath.includes('approved-logo') ||
    lowerPath.includes('retired-endpoints') ||
    lowerPath.includes('group-order') ||
    lowerPath.includes('.github/') ||
    lowerPath.includes('.vscode/') ||
    lowerPath.includes('automation/') ||
    lowerPath.includes('docs/')
  ) {
    return true;
  }
  return false;
}

function rankRepoCandidateFile(lowerPath: string): number {
  let score = 50;
  if (lowerPath.endsWith('.m3u') || lowerPath.endsWith('.m3u8')) score -= 30;
  else if (lowerPath.endsWith('.json')) score -= 12;
  else if (lowerPath.endsWith('.xml')) score -= 2;

  const base = lowerPath.split('/').pop() || lowerPath;
  if (/^(playlist|channels|iptv|toffee_playlist|ip.?tv-playlist)\.(m3u8?|json)$/i.test(base)) score -= 20;
  if (/(sport|fifa|bd|bdix|toffee|international|reviewed|official|uk|us|in|free)/i.test(lowerPath)) score -= 8;
  if (!lowerPath.includes('/')) score -= 6;
  return score;
}

export async function scanAndImportRepository(params: {
  repositoryId: string;
  name: string;
  url: string;
  defaultCountry?: string;
}): Promise<RepositoryScanResult> {
  const cleanedInput = cleanTrackedSourceUrl(params.url);
  const safeUrl = await assertSafePublicHttpUrl(cleanedInput);
  const gh = parseGitHubRepoUrl(safeUrl);

  const discoveredFiles: string[] = [];
  const epgUrls = new Set<string>();
  const entries: RawDiscoveredEntry[] = [];
  const xmlTvMetadata = new Map<string, XmlTvChannelMeta>();

  if (gh?.directRawUrl) {
    const safeRaw = await assertSafePublicHttpUrl(gh.directRawUrl);
    const res = await fetch(safeRaw.toString(), {
      headers: { 'User-Agent': 'GoalLive-Aggregator/1.0' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`GitHub raw source returned HTTP ${res.status}`);
    const text = await res.text();
    const parsed = safeRaw.pathname.toLowerCase().endsWith('.json')
      ? parseJsonChannelEntries(text, {
          repositoryId: params.repositoryId,
          repositoryName: params.name,
          repositoryUrl: safeUrl.toString(),
          playlistRef: safeRaw.toString(),
          defaultCountry: params.defaultCountry,
        })
      : parseM3uEntries(text, {
          repositoryId: params.repositoryId,
          repositoryName: params.name,
          repositoryUrl: safeUrl.toString(),
          playlistRef: safeRaw.toString(),
          defaultCountry: params.defaultCountry,
        });
    return {
      repoType: 'github-repo',
      discoveredFiles: [gh.subPath || safeRaw.pathname.split('/').pop() || 'playlist.m3u'],
      epgUrls: extractEpgUrlsFromM3u(text),
      entries: parsed,
      xmlTvMetadata,
    };
  }

  if (gh) {
    const branchCandidates = gh.branch ? [gh.branch] : ['HEAD', 'main', 'master'];
    let treeItems: Array<{ path: string; type: string }> = [];
    let resolvedBranch = gh.branch || 'HEAD';

    for (const br of branchCandidates) {
      const treeUrl = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(
        gh.repo
      )}/git/trees/${encodeURIComponent(br)}?recursive=1`;
      const res = await fetch(treeUrl, {
        headers: {
          'User-Agent': 'GoalLive-Aggregator/1.0',
          Accept: 'application/vnd.github+json',
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        const data = (await res.json()) as { tree?: Array<{ path: string; type: string }> };
        if (Array.isArray(data.tree)) {
          treeItems = data.tree;
          resolvedBranch = br;
          break;
        }
      }
    }

    if (!treeItems.length) {
      // Fallback A: Parse public GitHub HTML directory listing (avoids api.github.com 60 req/hr rate limits)
      try {
        const htmlRes = await fetch(`https://github.com/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}`, {
          headers: { 'User-Agent': 'GoalLive-Aggregator/1.0', Accept: 'text/html' },
          signal: AbortSignal.timeout(10_000),
        });
        if (htmlRes.ok) {
          const html = await htmlRes.text();
          const escOwner = gh.owner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const escRepo = gh.repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const blobRegex = new RegExp(`href="/${escOwner}/${escRepo}/blob/([^/"]+)/([^"]+)"`, 'gi');
          const seen = new Set<string>();
          for (const m of html.matchAll(blobRegex)) {
            const br = decodeURIComponent(m[1]);
            const filePath = decodeURIComponent(m[2]);
            const lower = filePath.toLowerCase();
            if (
              !seen.has(filePath) &&
              !isNonPlaylistRepoJson(lower) &&
              (lower.endsWith('.m3u') || lower.endsWith('.m3u8') || lower.endsWith('.json') || lower.endsWith('.xml'))
            ) {
              seen.add(filePath);
              resolvedBranch = br;
              treeItems.push({ path: filePath, type: 'blob' });
            }
          }
        }
      } catch {
        // Proceed to common filename probe fallback
      }
    }

    if (!treeItems.length) {
      // Fallback B: probe common root playlist filenames directly on raw.githubusercontent.com
      const commonFiles = [
        'playlist.m3u',
        'playlist.m3u8',
        'channels.m3u8',
        'channels.m3u',
        'toffee_playlist.m3u',
        'IPTV-Playlist.m3u',
        'International-Playlist.m3u',
        'index.m3u',
        'iptv.m3u',
        'Channels_data.json',
        'channels.json',
      ];
      for (const file of commonFiles) {
        for (const br of ['HEAD', 'main', 'master']) {
          const rawFileUrl = `https://raw.githubusercontent.com/${gh.owner}/${gh.repo}/${br}/${file}`;
          try {
            const safeRaw = await assertSafePublicHttpUrl(rawFileUrl);
            const r = await fetch(safeRaw.toString(), {
              headers: { 'User-Agent': 'GoalLive-Aggregator/1.0' },
              signal: AbortSignal.timeout(8000),
            });
            if (!r.ok) continue;
            const text = await r.text();
            if (file.endsWith('.json')) {
              const parsed = parseJsonChannelEntries(text, {
                repositoryId: params.repositoryId,
                repositoryName: params.name,
                repositoryUrl: safeUrl.toString(),
                playlistRef: rawFileUrl,
                defaultCountry: params.defaultCountry,
              });
              if (parsed.length) {
                discoveredFiles.push(file);
                entries.push(...parsed);
                break;
              }
            } else if (text.includes('#EXTINF')) {
              discoveredFiles.push(file);
              extractEpgUrlsFromM3u(text).forEach((u) => epgUrls.add(u));
              entries.push(
                ...parseM3uEntries(text, {
                  repositoryId: params.repositoryId,
                  repositoryName: params.name,
                  repositoryUrl: safeUrl.toString(),
                  playlistRef: rawFileUrl,
                  defaultCountry: params.defaultCountry,
                })
              );
              break;
            }
          } catch {
            // Try next mirror
          }
        }
      }
      return {
        repoType: 'github-repo',
        discoveredFiles,
        epgUrls: Array.from(epgUrls),
        entries,
        xmlTvMetadata,
      };
    }

    const prefix = gh.subPath ? `${gh.subPath}/` : '';
    const allM3uPaths = new Set(
      treeItems.filter((t) => t.type === 'blob').map((t) => t.path.toLowerCase())
    );
    const hasRootCombinedPlaylist = allM3uPaths.has('playlist.m3u8') && allM3uPaths.has('playlists/playlist_uk.m3u8');

    const candidateFiles = treeItems
      .filter((t) => {
        if (t.type !== 'blob') return false;
        if (prefix && !t.path.startsWith(prefix)) return false;
        const lower = t.path.toLowerCase();
        if (isNonPlaylistRepoJson(lower)) return false;
        // Free-TV/IPTV ships a complete combined root playlist.m3u8; skip redundant per-country subfiles if root exists
        if (hasRootCombinedPlaylist && lower.startsWith('playlists/playlist_')) return false;
        return (
          lower.endsWith('.m3u') ||
          lower.endsWith('.m3u8') ||
          lower.endsWith('.json') ||
          lower.endsWith('.xml')
        );
      })
      .sort((a, b) => rankRepoCandidateFile(a.path.toLowerCase()) - rankRepoCandidateFile(b.path.toLowerCase()))
      .slice(0, 32);

    for (const file of candidateFiles) {
      const encodedPath = file.path.split('/').map(encodeURIComponent).join('/');
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(gh.owner)}/${encodeURIComponent(
        gh.repo
      )}/${encodeURIComponent(resolvedBranch)}/${encodedPath}`;
      try {
        const safeRaw = await assertSafePublicHttpUrl(rawUrl);
        const res = await fetch(safeRaw.toString(), {
          headers: { 'User-Agent': 'GoalLive-Aggregator/1.0' },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) continue;
        const text = await res.text();
        const lower = file.path.toLowerCase();
        if (lower.endsWith('.m3u') || lower.endsWith('.m3u8') || text.includes('#EXTINF')) {
          const parsed = parseM3uEntries(text, {
            repositoryId: params.repositoryId,
            repositoryName: params.name,
            repositoryUrl: safeUrl.toString(),
            playlistRef: rawUrl,
            defaultCountry: params.defaultCountry,
          });
          if (parsed.length) {
            discoveredFiles.push(file.path);
            extractEpgUrlsFromM3u(text).forEach((u) => epgUrls.add(u));
            entries.push(...parsed);
          }
        } else if (lower.endsWith('.json')) {
          const parsed = parseJsonChannelEntries(text, {
            repositoryId: params.repositoryId,
            repositoryName: params.name,
            repositoryUrl: safeUrl.toString(),
            playlistRef: rawUrl,
            defaultCountry: params.defaultCountry,
          });
          if (parsed.length) {
            discoveredFiles.push(file.path);
            entries.push(...parsed);
          }
        } else if (lower.endsWith('.xml') && text.includes('<tv')) {
          const xmlMap = parseXmlTvChannelMetadata(text);
          if (xmlMap.size) {
            discoveredFiles.push(file.path);
            epgUrls.add(rawUrl);
            for (const [k, v] of xmlMap.entries()) xmlTvMetadata.set(k, v);
          }
        }
      } catch {
        // Continue scanning remaining repository files
      }
    }

    return {
      repoType: 'github-repo',
      discoveredFiles,
      epgUrls: Array.from(epgUrls),
      entries,
      xmlTvMetadata,
    };
  }

  // Direct URL (IPTV-org Official JSON API joiner: channels.json + streams.json + logos.json + categories.json + countries.json)
  if (safeUrl.toString() === 'https://iptv-org.github.io/api/channels.json') {
    const joined = await fetchIptvOrgApiEntries(params);
    return {
      repoType: 'json-url',
      discoveredFiles: ['channels.json', 'streams.json', 'logos.json', 'categories.json', 'countries.json'],
      epgUrls: [],
      entries: joined,
      xmlTvMetadata,
    };
  }

  // Direct URL (M3U / JSON / XMLTV)
  const res = await fetch(safeUrl.toString(), {
    headers: { 'User-Agent': 'GoalLive-Aggregator/1.0' },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) {
    throw new Error(`Source returned HTTP ${res.status}`);
  }
  const text = await res.text();
  const trimmed = text.trimStart();
  const lowerUrl = safeUrl.pathname.toLowerCase();

  if (trimmed.startsWith('{') || trimmed.startsWith('[') || lowerUrl.endsWith('.json')) {
    const parsed = parseJsonChannelEntries(text, {
      repositoryId: params.repositoryId,
      repositoryName: params.name,
      repositoryUrl: safeUrl.toString(),
      playlistRef: safeUrl.toString(),
      defaultCountry: params.defaultCountry,
    });
    return {
      repoType: 'json-url',
      discoveredFiles: [safeUrl.pathname.split('/').pop() || 'channels.json'],
      epgUrls: [],
      entries: parsed,
      xmlTvMetadata,
    };
  }

  if (trimmed.startsWith('<') && (text.includes('<tv') || lowerUrl.endsWith('.xml'))) {
    const xmlMap = parseXmlTvChannelMetadata(text);
    return {
      repoType: 'xmltv-url',
      discoveredFiles: [safeUrl.pathname.split('/').pop() || 'guide.xml'],
      epgUrls: [safeUrl.toString()],
      entries: [],
      xmlTvMetadata: xmlMap,
    };
  }

  let parsed = parseM3uEntries(text, {
    repositoryId: params.repositoryId,
    repositoryName: params.name,
    repositoryUrl: safeUrl.toString(),
    playlistRef: safeUrl.toString(),
    defaultCountry: params.defaultCountry,
  });
  // For massive global playlists (10,000+ entries), prioritize ALL sports + Movies/News/Kids/Music + global A-Z channels
  if (parsed.length > 6000) {
    const sportsEntries: RawDiscoveredEntry[] = [];
    const featuredEntries: RawDiscoveredEntry[] = [];
    const otherEntries: RawDiscoveredEntry[] = [];
    for (const item of parsed) {
      const textBlob = `${item.originalName} ${item.group}`;
      if (/\b(sport|espn|bein|sky|tnt|dazn|star sports|sony|t sports|euro ?sport|cricket|football|soccer|ten|willow|ptv|gazi|toffee|super ?sport|premier|liga|champions|fox sports)\b/i.test(textBlob)) {
        sportsEntries.push(item);
      } else if (/\b(movie|cinema|film|hbo|news|cnn|bbc|al jazeera|kids|cartoon|music|mtv|documentary|discovery|nat geo)\b/i.test(textBlob)) {
        featuredEntries.push(item);
      } else {
        otherEntries.push(item);
      }
    }
    otherEntries.sort((a, b) => a.originalName.localeCompare(b.originalName));
    parsed = [...sportsEntries, ...featuredEntries, ...otherEntries].slice(0, 6000);
  }
  return {
    repoType: 'm3u-url',
    discoveredFiles: [safeUrl.pathname.split('/').pop() || 'playlist.m3u8'],
    epgUrls: extractEpgUrlsFromM3u(text),
    entries: parsed,
    xmlTvMetadata,
  };
}

export interface IptvOrgMetadata {
  categories: Array<{ id: string; name: string }>;
  countries: Array<{ name: string; code: string; flag: string }>;
  syncedAt: string | null;
}

let cachedIptvOrgMetadata: IptvOrgMetadata = {
  categories: [],
  countries: [],
  syncedAt: null,
};

export function getIptvOrgMetadata(): IptvOrgMetadata {
  return cachedIptvOrgMetadata;
}

export async function ensureIptvOrgCountriesLoaded(): Promise<IptvOrgMetadata['countries']> {
  if (cachedIptvOrgMetadata.countries.length > 0) {
    return cachedIptvOrgMetadata.countries;
  }
  try {
    const res = await fetch('https://iptv-org.github.io/api/countries.json', {
      headers: { 'User-Agent': 'GoalLive-Aggregator/2.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    });
    if (res.ok) {
      const countriesRaw = await res.json().catch(() => []);
      if (Array.isArray(countriesRaw) && countriesRaw.length > 0) {
        cachedIptvOrgMetadata = {
          ...cachedIptvOrgMetadata,
          countries: countriesRaw
            .filter((c: any) => c?.code && c?.name)
            .map((c: any) => ({
              name: String(c.name),
              code: String(c.code).toUpperCase() === 'UK' ? 'GB' : String(c.code).toUpperCase(),
              flag: String(c.flag || ''),
            })),
          syncedAt: cachedIptvOrgMetadata.syncedAt || new Date().toISOString(),
        };
      }
    }
  } catch {
    // Fallback list handled in channelAggregator
  }
  return cachedIptvOrgMetadata.countries;
}

async function fetchIptvOrgApiEntries(params: {
  repositoryId: string;
  name: string;
  url: string;
  defaultCountry?: string;
}): Promise<RawDiscoveredEntry[]> {
  const headers = { 'User-Agent': 'GoalLive-Aggregator/2.0', Accept: 'application/json' };
  const [chRes, stRes, lgRes, catRes, ctryRes] = await Promise.all([
    fetch('https://iptv-org.github.io/api/channels.json', { headers, signal: AbortSignal.timeout(25_000) }),
    fetch('https://iptv-org.github.io/api/streams.json', { headers, signal: AbortSignal.timeout(25_000) }),
    fetch('https://iptv-org.github.io/api/logos.json', { headers, signal: AbortSignal.timeout(25_000) }).catch(() => null),
    fetch('https://iptv-org.github.io/api/categories.json', { headers, signal: AbortSignal.timeout(15_000) }).catch(() => null),
    fetch('https://iptv-org.github.io/api/countries.json', { headers, signal: AbortSignal.timeout(15_000) }).catch(() => null),
  ]);

  if (!chRes.ok || !stRes.ok) {
    throw new Error(`IPTV-org API unavailable (channels=${chRes.status}, streams=${stRes.status})`);
  }

  const [channelsRaw, streamsRaw, logosRaw, categoriesRaw, countriesRaw] = await Promise.all([
    chRes.json(),
    stRes.json(),
    lgRes && lgRes.ok ? lgRes.json().catch(() => []) : Promise.resolve([]),
    catRes && catRes.ok ? catRes.json().catch(() => []) : Promise.resolve([]),
    ctryRes && ctryRes.ok ? ctryRes.json().catch(() => []) : Promise.resolve([]),
  ]);

  if (Array.isArray(categoriesRaw) || Array.isArray(countriesRaw)) {
    cachedIptvOrgMetadata = {
      categories: Array.isArray(categoriesRaw)
        ? categoriesRaw
            .filter((c: any) => c?.id && c?.name)
            .map((c: any) => ({ id: String(c.id), name: String(c.name) }))
        : [],
      countries: Array.isArray(countriesRaw)
        ? countriesRaw
            .filter((c: any) => c?.code && c?.name)
            .map((c: any) => ({
              name: String(c.name),
              code: String(c.code).toUpperCase() === 'UK' ? 'GB' : String(c.code).toUpperCase(),
              flag: String(c.flag || ''),
            }))
        : [],
      syncedAt: new Date().toISOString(),
    };
  }

  const channelMap = new Map<string, any>();
  if (Array.isArray(channelsRaw)) {
    for (const ch of channelsRaw) {
      if (ch?.id && !ch.is_nsfw && !ch.closed) {
        channelMap.set(String(ch.id), ch);
      }
    }
  }

  const logoMap = new Map<string, string>();
  if (Array.isArray(logosRaw)) {
    for (const lg of logosRaw) {
      const cid = String(lg?.channel || '');
      const url = typeof lg?.url === 'string' ? lg.url.trim() : '';
      if (!cid || !url || !url.startsWith('http')) continue;
      // Prefer PNG/SVG/WebP standard logos
      if (!logoMap.has(cid) || (lg?.format === 'PNG' && !logoMap.get(cid)?.endsWith('.png'))) {
        logoMap.set(cid, url);
      }
    }
  }

  const entries: RawDiscoveredEntry[] = [];
  if (Array.isArray(streamsRaw)) {
    for (const st of streamsRaw) {
      const streamUrl = typeof st?.url === 'string' ? st.url.trim() : '';
      if (!streamUrl.startsWith('http://') && !streamUrl.startsWith('https://')) continue;
      const cid = String(st?.channel || '');
      const meta = cid ? channelMap.get(cid) : null;
      const categories: string[] = Array.isArray(meta?.categories) ? meta.categories.map((c: any) => String(c).toLowerCase()) : [];
      const isSports =
        categories.includes('sports') ||
        /\b(sport|espn|bein|sky|tnt|dazn|star sports|sony ten|t sports|euro ?sport|fox sports)\b/i.test(
          String(meta?.name || st?.title || '')
        );
      const rawCountry = String(meta?.country || '').trim().toUpperCase();
      const country = rawCountry === 'UK' ? 'GB' : rawCountry.slice(0, 2);

      const rawName = String(meta?.name || st?.title || '').trim();
      const cleanedName = cleanDisplayChannelName(rawName);
      if (!cleanedName || isNoiseBannerEntry(cleanedName, streamUrl)) continue;
      if (meta?.is_nsfw === true || isAdultChannelEntry(rawName, categories.join(' '), streamUrl, categories)) {
        continue;
      }

      const streamHeaders: StreamHeaders = {};
      if (typeof st?.referrer === 'string' && (st.referrer.startsWith('http://') || st.referrer.startsWith('https://'))) {
        streamHeaders.referer = st.referrer.slice(0, 400);
      }
      if (typeof st?.user_agent === 'string' && st.user_agent.trim()) {
        streamHeaders.userAgent = st.user_agent.trim().slice(0, 240);
      }

      let primaryCategory = 'General';
      if (isSports) primaryCategory = 'Sports';
      else if (categories.includes('movies')) primaryCategory = 'Movies';
      else if (categories.includes('news')) primaryCategory = 'News';
      else if (categories.includes('kids') || categories.includes('animation')) primaryCategory = 'Kids';
      else if (categories.includes('music')) primaryCategory = 'Music';
      else if (categories.includes('documentary') || categories.includes('science')) primaryCategory = 'Documentary';
      else if (categories.includes('entertainment') || categories.includes('series') || categories.includes('comedy')) {
        primaryCategory = 'Entertainment';
      } else if (categories[0]) {
        primaryCategory = categories[0].charAt(0).toUpperCase() + categories[0].slice(1);
      }

      entries.push({
        originalName: cleanedName,
        streamUrl,
        streamHeaders: streamHeaders.referer || streamHeaders.userAgent ? streamHeaders : undefined,
        logo: logoMap.get(cid) || (typeof meta?.logo === 'string' ? meta.logo : ''),
        country,
        language: inferLanguage('', country, cleanedName, primaryCategory),
        group: primaryCategory,
        epgId: cid,
        repositoryId: params.repositoryId,
        repositoryName: params.name,
        repositoryUrl: 'https://iptv-org.github.io/api/channels.json',
        playlistRef: 'iptv-org-json-api',
        resolutionHint: typeof st?.quality === 'string' ? st.quality : inferResolutionHint(`${cleanedName} ${streamUrl}`),
      });
    }
  }

  // Keep ALL sports channels worldwide first, followed by worldwide Movies, News, Entertainment, Kids, Music & Public TV A-Z (up to 12,000 streams)
  const sportsList = entries.filter((e) => e.group === 'Sports');
  const otherList = entries
    .filter((e) => e.group !== 'Sports')
    .sort((a, b) => a.originalName.localeCompare(b.originalName));
  return [...sportsList, ...otherList].slice(0, 12_000);
}

