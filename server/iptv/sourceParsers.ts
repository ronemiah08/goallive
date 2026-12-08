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
    'Bangladesh',
    'Middle East',
    'India / JioTV',
    'News',
    'Entertainment',
    'Documentary',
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

  // Direct URL (M3U / JSON / XMLTV)
  const res = await fetch(safeUrl.toString(), {
    headers: { 'User-Agent': 'GoalLive-Aggregator/1.0' },
    signal: AbortSignal.timeout(12_000),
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

  const parsed = parseM3uEntries(text, {
    repositoryId: params.repositoryId,
    repositoryName: params.name,
    repositoryUrl: safeUrl.toString(),
    playlistRef: safeUrl.toString(),
    defaultCountry: params.defaultCountry,
  });
  return {
    repoType: 'm3u-url',
    discoveredFiles: [safeUrl.pathname.split('/').pop() || 'playlist.m3u8'],
    epgUrls: extractEpgUrlsFromM3u(text),
    entries: parsed,
    xmlTvMetadata,
  };
}
