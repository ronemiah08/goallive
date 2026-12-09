import React, { useMemo, useState } from 'react';
import {
  FileText,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Search,
  Star,
  Tv,
  X,
} from 'lucide-react';
import { getProgramContext, STREAM_CATEGORIES } from '../data/demoStreams';
import { parseM3uPlaylistClient } from '../lib/m3uClientParser';
import type { Channel, ChannelCategory, DRMSystem, StreamProtocol } from '../types/streaming';

interface EPGDrawerProps {
  open: boolean;
  channels: Channel[];
  activeChannelId: string | null;
  favorites: string[];
  onClose: () => void;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
  onImportChannels: (imported: Channel[], autoPlayFirst: boolean) => void;
}

function formatShortTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function detectProto(url: string): StreamProtocol {
  const lower = url.toLowerCase();
  if (lower.includes('.mpd')) return 'dash';
  if (lower.includes('.m3u8')) return 'hls';
  if (lower.includes('.mp4')) return 'mp4';
  return 'auto';
}

export const EPGDrawer: React.FC<EPGDrawerProps> = ({
  open,
  channels,
  activeChannelId,
  favorites,
  onClose,
  onSelectChannel,
  onToggleFavorite,
  onImportChannels,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<ChannelCategory>('All Channels');
  const [searchQuery, setSearchQuery] = useState('');
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  // Custom Stream / DRM / M3U Importer Modal State
  const [importerOpen, setImporterOpen] = useState(false);
  const [importMode, setImportMode] = useState<'single' | 'm3u'>('single');
  const [streamName, setStreamName] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [useProxy, setUseProxy] = useState(false);
  const [drmSystem, setDrmSystem] = useState<DRMSystem>('none');
  const [licenseUrl, setLicenseUrl] = useState('');
  const [clearKeyId, setClearKeyId] = useState('');
  const [clearKeyHex, setClearKeyHex] = useState('');
  const [authHeader, setAuthHeader] = useState('');
  const [m3uInput, setM3uInput] = useState('');
  const [m3uRemoteUrl, setM3uRemoteUrl] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState('');

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      if (selectedCategory === 'Favorites' && !favorites.includes(ch.id)) return false;
      if (
        selectedCategory !== 'All Channels' &&
        selectedCategory !== 'Favorites' &&
        ch.category !== selectedCategory
      ) {
        if (!(selectedCategory === '4K UHD' && ch.is4K)) {
          return false;
        }
      }
      if (!q) return true;
      const prog = getProgramContext(ch).current?.title.toLowerCase() || '';
      return (
        ch.name.toLowerCase().includes(q) ||
        String(ch.number).includes(q) ||
        ch.category.toLowerCase().includes(q) ||
        prog.includes(q)
      );
    });
  }, [channels, favorites, searchQuery, selectedCategory]);

  const handleImportSingle = (e: React.FormEvent) => {
    e.preventDefault();
    setImportError('');
    const url = streamUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      setImportError('Please enter a valid http:// or https:// stream URL (.m3u8, .mpd, or .mp4).');
      return;
    }

    const servers: Record<string, string> = {};
    const clearKeys: Record<string, string> = {};
    if (drmSystem === 'widevine' && licenseUrl.trim()) {
      servers['com.widevine.alpha'] = licenseUrl.trim();
    } else if (drmSystem === 'playready' && licenseUrl.trim()) {
      servers['com.microsoft.playready'] = licenseUrl.trim();
    } else if (drmSystem === 'fairplay' && licenseUrl.trim()) {
      servers['com.apple.fps.1_0'] = licenseUrl.trim();
    } else if (drmSystem === 'clearkey' && clearKeyId.trim() && clearKeyHex.trim()) {
      clearKeys[clearKeyId.trim()] = clearKeyHex.trim();
    }

    const nextNumber = Math.max(200, ...channels.map((c) => c.number)) + 1;
    const label = streamName.trim() || `Custom Stream ${nextNumber}`;
    const now = Date.now();
    const newChannel: Channel = {
      id: `custom-${now}`,
      number: nextNumber,
      name: label,
      callSign: label.slice(0, 4).toUpperCase(),
      category: 'Live Sports',
      logo: '',
      streamUrl: url,
      protocol: detectProto(url),
      isLive: true,
      is4K: url.toLowerCase().includes('4k') || url.toLowerCase().includes('uhd'),
      useProxy,
      drm:
        drmSystem !== 'none'
          ? {
              system: drmSystem,
              servers: Object.keys(servers).length ? servers : undefined,
              clearKeys: Object.keys(clearKeys).length ? clearKeys : undefined,
            }
          : undefined,
      headers: authHeader.trim() ? { Authorization: authHeader.trim() } : undefined,
      sourceTag: drmSystem !== 'none' ? `Custom · ${drmSystem.toUpperCase()}` : 'Custom Stream',
      schedule: [
        {
          id: `custom-epg-${now}`,
          title: `${label} — Live Custom Feed`,
          description: 'User-imported stream loaded into the Shaka Cinema engine.',
          category: 'Live Sports',
          startTime: now - 10 * 60 * 1000,
          endTime: now + 90 * 60 * 1000,
          isLive: true,
        },
      ],
    };

    onImportChannels([newChannel], true);
    setImporterOpen(false);
    setStreamName('');
    setStreamUrl('');
    setLicenseUrl('');
    setClearKeyId('');
    setClearKeyHex('');
    setAuthHeader('');
  };

  const handleImportM3U = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError('');
    let rawText = m3uInput.trim();

    if (!rawText && m3uRemoteUrl.trim()) {
      if (!/^https?:\/\//i.test(m3uRemoteUrl.trim())) {
        setImportError('Enter a valid http:// or https:// .m3u playlist URL.');
        return;
      }
      setImportLoading(true);
      try {
        const res = await fetch(`/api/proxy?url=${encodeURIComponent(m3uRemoteUrl.trim())}`);
        if (!res.ok) throw new Error(`Playlist request returned HTTP ${res.status}`);
        rawText = await res.text();
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Unable to fetch remote M3U playlist.');
        setImportLoading(false);
        return;
      } finally {
        setImportLoading(false);
      }
    }

    if (!rawText) {
      setImportError('Paste raw #EXTM3U content or enter an M3U playlist URL.');
      return;
    }

    const parsed = parseM3uPlaylistClient(rawText, 120);
    if (parsed.length === 0) {
      setImportError('No playable stream URLs were found in that M3U playlist.');
      return;
    }

    const startNum = Math.max(300, ...channels.map((c) => c.number)) + 1;
    const now = Date.now();
    const mapped: Channel[] = parsed.map((entry, idx) => ({
      id: `m3u-${now}-${idx}`,
      number: startNum + idx,
      name: entry.name,
      callSign: entry.name.slice(0, 4).toUpperCase(),
      category: entry.group.toLowerCase().includes('sport')
        ? 'Live Sports'
        : entry.group.toLowerCase().includes('news')
          ? 'News'
          : entry.group.toLowerCase().includes('kid')
            ? 'Kids'
            : entry.group.toLowerCase().includes('movie')
              ? 'Movies & Series'
              : 'Entertainment',
      logo: entry.logo || '',
      streamUrl: entry.streamUrl,
      protocol: detectProto(entry.streamUrl),
      isLive: true,
      useProxy: true,
      sourceTag: 'Imported M3U',
      schedule: [
        {
          id: `m3u-epg-${now}-${idx}`,
          title: `${entry.name} — Live Broadcast`,
          description: `Imported from ${entry.group || 'M3U Playlist'}`,
          category: entry.group || 'Live TV',
          startTime: now - 15 * 60 * 1000,
          endTime: now + 75 * 60 * 1000,
          isLive: true,
        },
      ],
    }));

    onImportChannels(mapped, true);
    setImporterOpen(false);
    setM3uInput('');
    setM3uRemoteUrl('');
  };

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-40 flex justify-start bg-[#0B1220]/45 backdrop-blur-[2px]">
      {/* Slide-Over Glassmorphic EPG Drawer */}
      <aside
        aria-label="Live TV Channel Guide & EPG"
        className="flex h-full w-full max-w-md flex-col border-r border-white/10 bg-[#111B2E]/92 shadow-2xl backdrop-blur-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Tv className="h-5 w-5 text-[#22C55E]" />
            <div>
              <h2 className="text-sm font-bold text-white">Channel Guide &amp; EPG</h2>
              <p className="text-[11px] text-slate-400 tabular-nums">
                {filteredChannels.length} channels available · Playback continues live
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => setImporterOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#3B82F6] px-3 text-xs font-bold text-white transition hover:brightness-110 focus-visible:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
            >
              <Plus className="h-4 w-4" />
              Import
            </button>
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onClose}
              aria-label="Close Channel Guide"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-white/10 bg-[#172338] text-slate-300 hover:text-white focus-visible:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="border-b border-white/8 px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search channels, numbers (101), or live shows..."
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#0B1220]/80 pl-10 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          {/* Category Filter Rail */}
          <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1">
            {STREAM_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                data-tv-focusable="true"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                  selectedCategory === cat
                    ? 'bg-[#22C55E] text-[#052E16]'
                    : 'bg-[#172338] text-slate-300 hover:bg-[#1E2E49] hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Channel & Live EPG Rows */}
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {filteredChannels.map((ch) => {
            const isActive = ch.id === activeChannelId;
            const isFav = favorites.includes(ch.id);
            const prog = getProgramContext(ch);

            return (
              <div
                key={ch.id}
                className={`group flex items-stretch gap-2 rounded-2xl border p-2.5 transition ${
                  isActive
                    ? 'border-[#22C55E]/70 bg-[#172338]'
                    : 'border-white/[0.06] bg-[#172338]/55 hover:border-white/15 hover:bg-[#172338]'
                }`}
              >
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => onSelectChannel(ch)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]"
                >
                  {/* Channel Number & Logo */}
                  <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0B1220]">
                    {ch.logo && !failedLogos[ch.id] ? (
                      <img
                        src={ch.logo}
                        alt={ch.name}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedLogos((prev) => ({ ...prev, [ch.id]: true }))}
                        className="h-8 w-8 object-contain"
                      />
                    ) : (
                      <span className="font-mono text-[11px] font-extrabold text-[#3B82F6]">
                        {ch.callSign}
                      </span>
                    )}
                  </div>

                  {/* Metadata + Live EPG Progress */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-[#3B82F6] tabular-nums">
                        {ch.number}
                      </span>
                      <span className="truncate text-xs font-bold text-white">{ch.name}</span>
                      {ch.isLive && (
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            isActive ? 'animate-pulse bg-[#22C55E]' : 'bg-[#22C55E]/80'
                          }`}
                        />
                      )}
                      {ch.is4K && (
                        <span className="text-[10px] font-extrabold text-[#22C55E]">4K</span>
                      )}
                    </div>

                    {prog.current && (
                      <>
                        <p className="mt-0.5 truncate text-xs font-medium text-slate-200">
                          {prog.current.title}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400 tabular-nums">
                          <span>
                            {formatShortTime(prog.current.startTime)}–{formatShortTime(prog.current.endTime)}
                          </span>
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#22C55E]"
                              style={{ width: `${prog.progressPct}%` }}
                            />
                          </div>
                        </div>
                        {prog.next && (
                          <p className="mt-0.5 truncate text-[10px] text-slate-400">
                            Next: {prog.next.title}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </button>

                {/* Favorite Star Toggle */}
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => onToggleFavorite(ch.id)}
                  aria-label={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                  className="inline-flex min-h-[44px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-white/5 hover:text-[#FACC15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
                >
                  <Star className={`h-4 w-4 ${isFav ? 'fill-[#FACC15] text-[#FACC15]' : ''}`} />
                </button>
              </div>
            );
          })}

          {filteredChannels.length === 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#172338]/50 p-6 text-center text-xs text-slate-400">
              No channels matched your search or category filter.
            </div>
          )}
        </div>
      </aside>

      {/* Click-outside backdrop */}
      <div className="flex-1" onClick={onClose} />

      {/* CUSTOM STREAM / MULTI-DRM / M3U IMPORTER MODAL */}
      {importerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/80 p-4 backdrop-blur-md"
          onClick={() => setImporterOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/12 bg-[#111B2E] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#3B82F6]" />
                <h3 className="text-sm font-bold text-white">Custom Stream, DRM &amp; M3U Importer</h3>
              </div>
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => setImporterOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 border-b border-white/10 bg-[#0B1220]/60 p-2">
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => setImportMode('single')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold ${
                  importMode === 'single' ? 'bg-[#3B82F6] text-white' : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <Link2 className="h-4 w-4" />
                Single HLS / DASH / DRM
              </button>
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => setImportMode('m3u')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold ${
                  importMode === 'm3u' ? 'bg-[#3B82F6] text-white' : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <FileText className="h-4 w-4" />
                M3U Playlist URL / Paste
              </button>
            </div>

            {importMode === 'single' ? (
              <form onSubmit={handleImportSingle} className="space-y-3 p-5 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-300">Channel Label</span>
                    <input
                      type="text"
                      value={streamName}
                      onChange={(e) => setStreamName(e.target.value)}
                      placeholder="e.g., Champions 4K Feed"
                      className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-white focus:border-[#3B82F6] focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-300">DRM Protection (EME)</span>
                    <select
                      value={drmSystem}
                      onChange={(e) => setDrmSystem(e.target.value as DRMSystem)}
                      className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-white focus:border-[#3B82F6] focus:outline-none"
                    >
                      <option value="none">None (Clear Stream)</option>
                      <option value="widevine">Google Widevine</option>
                      <option value="playready">Microsoft PlayReady</option>
                      <option value="fairplay">Apple FairPlay</option>
                      <option value="clearkey">W3C ClearKey</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-300">Stream Manifest URL (.m3u8 / .mpd)</span>
                  <input
                    type="url"
                    required
                    value={streamUrl}
                    onChange={(e) => setStreamUrl(e.target.value)}
                    placeholder="https://example.com/live/master.m3u8 or manifest.mpd"
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                {(drmSystem === 'widevine' || drmSystem === 'playready' || drmSystem === 'fairplay') && (
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-300">DRM License Server URL</span>
                    <input
                      type="url"
                      value={licenseUrl}
                      onChange={(e) => setLicenseUrl(e.target.value)}
                      placeholder="https://license.example.com/widevine"
                      className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-white focus:border-[#3B82F6] focus:outline-none"
                    />
                  </label>
                )}

                {drmSystem === 'clearkey' && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="font-semibold text-slate-300">Key ID (Hex)</span>
                      <input
                        type="text"
                        value={clearKeyId}
                        onChange={(e) => setClearKeyId(e.target.value)}
                        placeholder="32-char hex KID"
                        className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 font-mono text-white focus:border-[#3B82F6] focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold text-slate-300">Key Value (Hex)</span>
                      <input
                        type="text"
                        value={clearKeyHex}
                        onChange={(e) => setClearKeyHex(e.target.value)}
                        placeholder="32-char hex Key"
                        className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 font-mono text-white focus:border-[#3B82F6] focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-300">Authorization Header (Optional)</span>
                  <input
                    type="text"
                    value={authHeader}
                    onChange={(e) => setAuthHeader(e.target.value)}
                    placeholder="Bearer eyJhbGc..."
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-slate-300">
                  <input
                    type="checkbox"
                    checked={useProxy}
                    onChange={(e) => setUseProxy(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#22C55E]"
                  />
                  <span>Route manifest &amp; segments through CORS edge proxy (`/api/tv/proxy`)</span>
                </label>

                {importError && <p className="font-semibold text-[#EF4444]">{importError}</p>}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setImporterOpen(false)}
                    className="min-h-[42px] rounded-xl border border-white/10 bg-[#172338] px-4 font-bold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[42px] rounded-xl bg-[#22C55E] px-5 font-bold text-[#052E16] hover:brightness-110"
                  >
                    Load &amp; Play Stream
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleImportM3U(e)} className="space-y-3 p-5 text-xs">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-300">Remote M3U / M3U8 Playlist URL</span>
                  <input
                    type="url"
                    value={m3uRemoteUrl}
                    onChange={(e) => setM3uRemoteUrl(e.target.value)}
                    placeholder="https://iptv-org.github.io/iptv/categories/sports.m3u"
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-300">Or Paste Raw #EXTM3U Playlist Text</span>
                  <textarea
                    rows={5}
                    value={m3uInput}
                    onChange={(e) => setM3uInput(e.target.value)}
                    placeholder={'#EXTM3U\n#EXTINF:-1 group-title="Sports",My Live Channel\nhttps://example.com/stream.m3u8'}
                    className="w-full rounded-xl border border-white/10 bg-[#0B1220] p-3 font-mono text-[11px] text-white focus:border-[#3B82F6] focus:outline-none"
                  />
                </label>

                {importError && <p className="font-semibold text-[#EF4444]">{importError}</p>}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setImporterOpen(false)}
                    className="min-h-[42px] rounded-xl border border-white/10 bg-[#172338] px-4 font-bold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={importLoading}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#22C55E] px-5 font-bold text-[#052E16] hover:brightness-110 disabled:opacity-50"
                  >
                    {importLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    Import Playlist Channels
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
