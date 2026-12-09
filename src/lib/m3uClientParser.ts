export interface ParsedM3uEntry {
  id: string;
  name: string;
  logo: string;
  group: string;
  country: string;
  streamUrl: string;
}

function readAttr(line: string, attr: string): string {
  const re = new RegExp(`${attr}="([^"]*)"`, 'i');
  const match = line.match(re);
  return match ? match[1].trim() : '';
}

export function parseM3uPlaylistClient(text: string, limit = 250): ParsedM3uEntry[] {
  const lines = text.split(/\r?\n/);
  const entries: ParsedM3uEntry[] = [];
  const seenUrls = new Set<string>();

  let currentName = '';
  let currentLogo = '';
  let currentGroup = 'Custom Playlist';
  let currentCountry = 'INT';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      currentLogo = readAttr(line, 'tvg-logo');
      currentGroup = readAttr(line, 'group-title') || 'Custom Playlist';
      currentCountry = readAttr(line, 'tvg-country') || 'INT';
      const commaIdx = line.lastIndexOf(',');
      currentName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '';
      continue;
    }

    if (line.startsWith('#')) continue;

    if (/^https?:\/\//i.test(line)) {
      if (!seenUrls.has(line)) {
        seenUrls.add(line);
        const idx = entries.length + 1;
        entries.push({
          id: `custom-m3u-${idx}`,
          name: currentName || `Custom Channel ${idx}`,
          logo: currentLogo,
          group: currentGroup,
          country: currentCountry,
          streamUrl: line,
        });
        if (entries.length >= limit) break;
      }
      currentName = '';
      currentLogo = '';
      currentGroup = 'Custom Playlist';
      currentCountry = 'INT';
    }
  }

  return entries;
}

export function looksLikeDirectHlsStream(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return lower.includes('.m3u8') || lower.includes('.mp4') || lower.includes('.ts');
}
