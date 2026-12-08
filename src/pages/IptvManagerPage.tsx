import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Link2, Play, Plus, RefreshCw, Trash2, Tv } from 'lucide-react';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { PlaylistPack, TvChannel } from '../types';

export const IptvManagerPage: React.FC = () => {
  const navigate = useNavigate();
  const { playChannel } = useTvPlayer();

  const [packs, setPacks] = useState<PlaylistPack[]>([]);
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [playlistLabel, setPlaylistLabel] = useState('');
  const [chName, setChName] = useState('');
  const [chUrl, setChUrl] = useState('');
  const [chGroup, setChGroup] = useState('Sports');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await fetch('/api/tv/channels?limit=80');
    if (res.ok) {
      const d = await res.json();
      setPacks(d.packs || []);
      setChannels(d.channels || []);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const syncAllFeeds = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/tv/sync-all', { method: 'POST' });
      const d = await res.json();
      const readyCount = (d.packs || []).filter((p: PlaylistPack) => p.status === 'ready').length;
      setMessage(`Synchronized remote playlists (${readyCount} packs active).`);
      await load();
    } catch {
      setError('Failed to sync remote playlists');
    } finally {
      setBusy(false);
    }
  };

  const syncPack = async (packId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/tv/sync/${encodeURIComponent(packId)}`, { method: 'POST' });
      const d = await res.json();
      setMessage(d.pack?.note || 'Playlist sync completed');
      await load();
    } catch {
      setError('Failed to contact playlist sync route');
    } finally {
      setBusy(false);
    }
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/tv/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: playlistUrl, label: playlistLabel }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Import failed');
      setMessage(`Imported ${d.added} new channels (${d.totalParsed} parsed).`);
      setPlaylistUrl('');
      setPlaylistLabel('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import playlist');
    } finally {
      setBusy(false);
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/tv/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: chName, stream_url: chUrl, group: chGroup }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to add channel');
      setMessage(`Added ${d.channel.name} to Live TV.`);
      setChName('');
      setChUrl('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add channel');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/tv/channels/${id}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold">IPTV Playlist &amp; Channel Manager</h1>
          <p className="text-xs text-muted-foreground">
            Manage Sports UHD, IPTV-Org UK &amp; Sports, BDIX IPTV, CODECS Sports, Free-TV, JioTV API &amp; custom M3U8 playlists.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void syncAllFeeds()}
            disabled={busy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface px-4 text-xs font-bold hover:border-primary/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin text-primary' : ''}`} />
            Sync All Feeds
          </button>
          <Link
            to="/admin"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface px-4 text-xs font-bold hover:border-primary/50"
          >
            Admin Engine
          </Link>
          <Link
            to="/tv"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground"
          >
            <Tv className="h-4 w-4" />
            Open TV Player
          </Link>
        </div>
      </div>

      {message && (
        <div className="bento-tile flex items-center gap-2 border-primary/40 bg-primary/10 px-4 py-3 text-xs font-semibold text-primary">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="bento-tile border-live/40 bg-live/10 px-4 py-3 text-xs font-semibold text-live">{error}</div>
      )}

      {/* Source Packs */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {packs.map((p) => (
          <div key={p.id} className="bento-tile flex flex-col justify-between gap-3 p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-heading text-sm font-extrabold">{p.name}</h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                    p.status === 'ready'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : p.status === 'syncing'
                      ? 'bg-primary/15 text-primary'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {p.status.replace('_', ' ')}
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">{p.source}</p>
              {p.note && <p className="mt-1.5 text-xs text-muted-foreground">{p.note}</p>}
            </div>
            <div className="flex items-center justify-between border-t border-border/50 pt-2.5 text-xs">
              <span className="font-heading font-bold tabular-nums">{p.channelCount} channels</span>
              {p.type === 'remote' && (
                <button
                  type="button"
                  onClick={() => void syncPack(p.id)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 rounded-lg bg-surface-2 px-3 py-1.5 font-semibold hover:text-primary"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sync Now
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Import M3U Playlist + Add Single Stream */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <form onSubmit={handleImportUrl} className="bento-tile space-y-3 p-5">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-base font-extrabold">Import M3U / M3U8 Playlist URL</h2>
          </div>
          <input
            type="text"
            value={playlistLabel}
            onChange={(e) => setPlaylistLabel(e.target.value)}
            placeholder="Playlist name (e.g. Nexonic Sports)"
            className="min-h-[42px] w-full rounded-xl border border-border bg-background px-3.5 text-xs focus:border-primary focus:outline-none"
          />
          <input
            type="url"
            required
            value={playlistUrl}
            onChange={(e) => setPlaylistUrl(e.target.value)}
            placeholder="https://example.com/playlist.m3u8"
            className="min-h-[42px] w-full rounded-xl border border-border bg-background px-3.5 text-xs focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] w-full rounded-xl bg-primary font-heading text-xs font-extrabold text-primary-foreground"
          >
            Fetch &amp; Merge Playlist
          </button>
        </form>

        <form onSubmit={handleAddChannel} className="bento-tile space-y-3 p-5">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-base font-extrabold">Add Single Live Channel</h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={chName}
              onChange={(e) => setChName(e.target.value)}
              placeholder="Channel name"
              className="min-h-[42px] rounded-xl border border-border bg-background px-3.5 text-xs focus:border-primary focus:outline-none"
            />
            <input
              type="text"
              value={chGroup}
              onChange={(e) => setChGroup(e.target.value)}
              placeholder="Group (Sports, News...)"
              className="min-h-[42px] rounded-xl border border-border bg-background px-3.5 text-xs focus:border-primary focus:outline-none"
            />
          </div>
          <input
            type="url"
            required
            value={chUrl}
            onChange={(e) => setChUrl(e.target.value)}
            placeholder="https://.../playlist.m3u8"
            className="min-h-[42px] w-full rounded-xl border border-border bg-background px-3.5 text-xs focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] w-full rounded-xl border border-primary/50 bg-primary/15 font-heading text-xs font-extrabold text-primary hover:bg-primary hover:text-primary-foreground"
          >
            Add Channel to Directory
          </button>
        </form>
      </div>

      {/* Quick Channel Table */}
      <div className="bento-tile overflow-x-auto p-4">
        <h3 className="mb-3 font-heading text-sm font-extrabold">Featured Active Channels (Top 80)</h3>
        <div className="space-y-1.5">
          {channels.map((ch) => (
            <div
              key={ch.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-heading font-bold">{ch.name}</span>
                  {(ch.source_count ?? 1) > 1 && (
                    <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary tabular-nums">
                      {ch.source_count} sources
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {ch.category} · {ch.group} · {ch.source_pack}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    playChannel(ch);
                    navigate(`/tv/channel/${ch.id}`);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-primary px-3 font-bold text-primary-foreground"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Play
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(ch.id)}
                  aria-label={`Remove ${ch.name}`}
                  className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg bg-destructive/15 text-destructive hover:bg-destructive hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
