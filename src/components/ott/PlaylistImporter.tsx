import React, { useState } from 'react';
import { History, Link2, Lock, Play, Plus, ShieldCheck, Unlock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { TvChannel } from '../../types';

interface PlaylistImporterProps {
  onImported: () => void;
  onPlayChannel: (ch: TvChannel) => void;
}

export const PlaylistImporter: React.FC<PlaylistImporterProps> = ({ onImported, onPlayChannel }) => {
  const { parentalPin, setParentalPin, watchHistory } = useApp();
  const [m3uUrl, setM3uUrl] = useState('');
  const [m3uLabel, setM3uLabel] = useState('');
  const [singleName, setSingleName] = useState('');
  const [singleUrl, setSingleUrl] = useState('');
  const [singleGroup, setSingleGroup] = useState('Sports');
  const [pinInput, setPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const importPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!m3uUrl.trim()) return;
    setBusy(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/tv/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: m3uUrl.trim(), label: m3uLabel.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');
      setStatusMsg(`Imported ${data.addedCount || 'custom'} channels from playlist successfully.`);
      setM3uUrl('');
      setM3uLabel('');
      onImported();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to import playlist URL');
    } finally {
      setBusy(false);
    }
  };

  const addSingleStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleName.trim() || !singleUrl.trim()) return;
    setBusy(true);
    setErrMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/tv/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: singleName.trim(),
          stream_url: singleUrl.trim(),
          group: singleGroup.trim() || 'Sports',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to add stream');
      setStatusMsg(`Added live channel "${data.channel?.name || singleName}" to directory.`);
      setSingleName('');
      setSingleUrl('');
      onImported();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to add stream');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) {
      setErrMsg('Parental Control PIN must be exactly 4 digits (e.g. 1234).');
      return;
    }
    setErrMsg(null);
    setParentalPin(pinInput);
    setPinInput('');
    setStatusMsg('4-Digit Parental Control PIN activated.');
  };

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/15 px-4 py-3 text-xs font-bold text-[#22C55E]">
          {statusMsg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/15 px-4 py-3 text-xs font-bold text-[#EF4444]">
          {errMsg}
        </div>
      )}

      {/* Watch History Quick Resume */}
      {watchHistory.length > 0 && (
        <div className="bento-tile space-y-3 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary" />
            <h3 className="font-heading text-sm font-extrabold">Recently Watched Channels</h3>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {watchHistory.slice(0, 8).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onPlayChannel(ch)}
                className="flex items-center justify-between rounded-xl border border-border/70 bg-surface-2 px-3 py-2.5 text-left text-xs transition hover:border-primary/50"
              >
                <span className="truncate font-bold">{ch.name.replace(' p13', '')}</span>
                <Play className="ml-2 h-3.5 w-3.5 shrink-0 text-primary" />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Custom M3U / M3U8 Importer */}
        <form onSubmit={importPlaylist} className="bento-tile space-y-3 p-5">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#3B82F6]" />
            <h3 className="font-heading text-base font-extrabold">Import Custom M3U / M3U8 Playlist</h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Paste any public HTTP/HTTPS `.m3u` or `.m3u8` playlist URL to ingest streams directly into your Live TV guide.
          </p>
          <input
            type="url"
            required
            value={m3uUrl}
            onChange={(e) => setM3uUrl(e.target.value)}
            placeholder="https://example.com/sports-playlist.m3u"
            className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs"
          />
          <input
            type="text"
            value={m3uLabel}
            onChange={(e) => setM3uLabel(e.target.value)}
            placeholder="Playlist Label (optional, e.g. My Sports Pack)"
            className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground disabled:opacity-50"
          >
            <Plus className="h-4 w-4" /> Import Playlist
          </button>
        </form>

        {/* Single Stream URL Adder */}
        <form onSubmit={addSingleStream} className="bento-tile space-y-3 p-5">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#22C55E]" />
            <h3 className="font-heading text-base font-extrabold">Add Single Live Stream (.m3u8 / HLS / YouTube)</h3>
          </div>
          <input
            type="text"
            required
            value={singleName}
            onChange={(e) => setSingleName(e.target.value)}
            placeholder="Channel Name (e.g. Champions 4K Feed)"
            className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs"
          />
          <input
            type="url"
            required
            value={singleUrl}
            onChange={(e) => setSingleUrl(e.target.value)}
            placeholder="https://stream-host/live/master.m3u8"
            className="w-full rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-xs"
          />
          <div className="flex items-center gap-2">
            <select
              value={singleGroup}
              onChange={(e) => setSingleGroup(e.target.value)}
              className="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-xs font-semibold"
            >
              <option value="Sports">Sports</option>
              <option value="Sports 4K">Sports 4K</option>
              <option value="News">News</option>
              <option value="Entertainment">Entertainment</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#3B82F6] px-4 text-xs font-extrabold text-white disabled:opacity-50"
            >
              Add Live Channel
            </button>
          </div>
        </form>
      </div>

      {/* Parental Control PIN Lock */}
      <div className="bento-tile flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#F59E0B]" />
            <h3 className="font-heading text-base font-extrabold">Parental Control PIN Lock</h3>
          </div>
          <p className="text-xs text-muted-foreground">
            {parentalPin
              ? 'PIN lock is active for restricted entertainment & adult-flagged channels.'
              : 'Set a 4-digit PIN to restrict selected channel groups on shared Smart TVs and tablets.'}
          </p>
        </div>

        {parentalPin ? (
          <button
            type="button"
            onClick={() => {
              setParentalPin(null);
              setStatusMsg('Parental Control PIN removed.');
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#EF4444]/50 bg-[#EF4444]/15 px-4 text-xs font-extrabold text-[#EF4444]"
          >
            <Unlock className="h-4 w-4" /> Disable PIN Lock
          </button>
        ) : (
          <form onSubmit={handleSavePin} className="flex items-center gap-2">
            <input
              type="password"
              maxLength={4}
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="4-digit PIN"
              className="w-28 rounded-xl border border-border bg-surface-2 px-3 py-2 text-center font-mono text-xs tracking-widest"
            />
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F59E0B] px-4 text-xs font-extrabold text-[#1c1917]"
            >
              <Lock className="h-3.5 w-3.5" /> Set PIN
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
