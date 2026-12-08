import React, { useState } from 'react';
import { Eye, EyeOff, Pin, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { AdminMatchSummary, LeagueItem, PublicSiteSettings } from '../../types';

interface AdminMatchControlPanelProps {
  adminToken: string;
  settings: PublicSiteSettings;
  allLeagues: Array<LeagueItem & { hidden?: boolean }>;
  matches: AdminMatchSummary[];
  onUpdated: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const AdminMatchControlPanel: React.FC<AdminMatchControlPanelProps> = ({
  adminToken,
  settings,
  allLeagues,
  matches,
  onUpdated,
  onNotice,
  onError,
}) => {
  const [syncIntervalSec, setSyncIntervalSec] = useState(settings.footballSyncIntervalSec || 45);
  const [busy, setBusy] = useState(false);
  const [searchQ, setSearchQ] = useState('');

  // Custom match creator state
  const [leagueName, setLeagueName] = useState('Premier League');
  const [leagueSlug, setLeagueSlug] = useState('premier-league');
  const [homeName, setHomeName] = useState('');
  const [awayName, setAwayName] = useState('');
  const [status, setStatus] = useState<'live' | 'upcoming' | 'finished' | 'postponed'>('live');
  const [minute, setMinute] = useState('45');
  const [homeScore, setHomeScore] = useState('1');
  const [awayScore, setAwayScore] = useState('0');
  const [venue, setVenue] = useState('National Stadium');
  const [streamNote, setStreamNote] = useState('HD Live Broadcast');

  // Inline score/status edit buffer
  const [drafts, setDrafts] = useState<
    Record<string, { home_score: string; away_score: string; minute: string; status_short: string }>
  >({});

  const saveSyncInterval = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/site-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ footballSyncIntervalSec: Number(syncIntervalSec) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to update sync interval');
      await onUpdated();
      onNotice(`Football background sync interval updated to ${syncIntervalSec}s.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const toggleLeagueVisibility = async (slug: string) => {
    setBusy(true);
    try {
      const hidden = new Set(settings.hiddenLeagueSlugs || []);
      if (hidden.has(slug)) hidden.delete(slug);
      else hidden.add(slug);

      const res = await fetch('/api/admin/site-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ hiddenLeagueSlugs: Array.from(hidden) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to toggle league');
      await onUpdated();
      onNotice('Competition visibility updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const pinFeaturedMatch = async (matchId: string | null) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/site-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ featuredMatchId: matchId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to pin match');
      await onUpdated();
      onNotice(matchId ? 'Pinned featured match to Home Hero.' : 'Cleared featured match pin (auto-select active).');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to pin');
    } finally {
      setBusy(false);
    }
  };

  const createCustomMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/admin/matches/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          league_name: leagueName,
          league_slug: leagueSlug,
          home_name: homeName,
          away_name: awayName,
          status,
          minute: status === 'live' && minute !== '' ? Number(minute) : null,
          home_score: status === 'upcoming' ? null : Number(homeScore),
          away_score: status === 'upcoming' ? null : Number(awayScore),
          venue,
          stream_note: streamNote,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to publish custom match');
      setHomeName('');
      setAwayName('');
      await onUpdated();
      onNotice('Custom match published live across website and mobile apps.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  };

  const deleteCustomMatch = async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/matches/custom/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Delete failed');
      await onUpdated();
      onNotice('Custom match removed.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const applyMatchOverride = async (m: AdminMatchSummary, extra?: { hidden?: boolean; clear?: boolean }) => {
    setBusy(true);
    try {
      const draft = drafts[m.id];
      const payload = extra?.clear
        ? { clear: true }
        : {
            home_score: draft ? (draft.home_score === '' ? null : Number(draft.home_score)) : m.home_score,
            away_score: draft ? (draft.away_score === '' ? null : Number(draft.away_score)) : m.away_score,
            minute: draft ? (draft.minute === '' ? null : Number(draft.minute)) : m.minute,
            status_short: draft ? draft.status_short : m.status_short,
            status:
              draft?.status_short && ['1H', '2H', 'HT', 'ET', 'P', 'LIVE'].includes(draft.status_short.toUpperCase())
                ? 'live'
                : draft?.status_short && ['FT', 'AET', 'PEN'].includes(draft.status_short.toUpperCase())
                ? 'finished'
                : m.status,
            hidden: extra?.hidden !== undefined ? extra.hidden : m.isHidden,
          };

      const res = await fetch(`/api/admin/matches/${encodeURIComponent(m.id)}/override`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Override failed');
      await onUpdated();
      onNotice(extra?.clear ? 'Match restored to live feed values.' : `Updated ${m.home_short} vs ${m.away_short}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const filteredMatches = matches.filter((m) => {
    if (!searchQ.trim()) return true;
    const q = searchQ.toLowerCase();
    return (
      m.home_name.toLowerCase().includes(q) ||
      m.away_name.toLowerCase().includes(q) ||
      m.league_name.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Sync Interval + Competition Visibility */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="bento-tile space-y-3 p-4 lg:col-span-4">
          <h3 className="font-heading text-sm font-extrabold">Background Sync Cadence</h3>
          <p className="text-xs text-muted-foreground">
            Control how often GoalLive refreshes live scores and tables (15s to 600s).
          </p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={15}
              max={600}
              value={syncIntervalSec}
              onChange={(e) => setSyncIntervalSec(Number(e.target.value))}
              className="min-h-[38px] w-24 rounded-lg border border-border bg-background px-3 font-mono text-xs tabular-nums focus:border-primary focus:outline-none"
            />
            <span className="text-xs text-muted-foreground">seconds</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveSyncInterval()}
              className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-primary px-3 font-heading text-xs font-extrabold text-primary-foreground"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
          </div>
        </div>

        <div className="bento-tile space-y-3 p-4 lg:col-span-8">
          <h3 className="font-heading text-sm font-extrabold">Competition Visibility Control ({allLeagues.length})</h3>
          <div className="flex flex-wrap gap-2">
            {allLeagues.map((lg) => {
              const isHidden = Boolean(lg.hidden || settings.hiddenLeagueSlugs.includes(lg.slug));
              return (
                <button
                  key={lg.slug}
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleLeagueVisibility(lg.slug)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
                    isHidden
                      ? 'border-border/50 bg-background text-muted-foreground opacity-60'
                      : 'border-primary/40 bg-primary/10 text-foreground hover:border-primary'
                  }`}
                >
                  {isHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3 text-primary" />}
                  <span>{lg.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Create Custom / Manual Match */}
      <form onSubmit={createCustomMatch} className="bento-tile space-y-3 p-4">
        <div className="flex items-center gap-2">
          <Plus className="h-4 w-4 text-primary" />
          <h3 className="font-heading text-sm font-extrabold">Publish Custom / Special Match</h3>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            value={homeName}
            onChange={(e) => setHomeName(e.target.value)}
            required
            placeholder="Home Team (e.g. Bangladesh)"
            className="min-h-[38px] rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
          />
          <input
            type="text"
            value={awayName}
            onChange={(e) => setAwayName(e.target.value)}
            required
            placeholder="Away Team (e.g. India)"
            className="min-h-[38px] rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
          />
          <input
            type="text"
            value={leagueName}
            onChange={(e) => {
              setLeagueName(e.target.value);
              setLeagueSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom-cup');
            }}
            placeholder="Competition Name"
            className="min-h-[38px] rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'live' | 'upcoming' | 'finished' | 'postponed')}
            className="min-h-[38px] rounded-lg border border-border bg-background px-3 text-xs font-semibold focus:border-primary focus:outline-none"
          >
            <option value="live">Live Now</option>
            <option value="upcoming">Upcoming</option>
            <option value="finished">Finished</option>
            <option value="postponed">Postponed</option>
          </select>
          <input
            type="number"
            min={0}
            value={homeScore}
            onChange={(e) => setHomeScore(e.target.value)}
            placeholder="Home Score"
            className="min-h-[38px] rounded-lg border border-border bg-background px-3 font-mono text-xs tabular-nums focus:border-primary focus:outline-none"
          />
          <input
            type="number"
            min={0}
            value={awayScore}
            onChange={(e) => setAwayScore(e.target.value)}
            placeholder="Away Score"
            className="min-h-[38px] rounded-lg border border-border bg-background px-3 font-mono text-xs tabular-nums focus:border-primary focus:outline-none"
          />
          <input
            type="number"
            min={0}
            max={130}
            value={minute}
            onChange={(e) => setMinute(e.target.value)}
            placeholder="Minute (e.g. 62)"
            className="min-h-[38px] rounded-lg border border-border bg-background px-3 font-mono text-xs tabular-nums focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
            Publish Match
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            type="text"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="Stadium / Venue"
            className="min-h-[36px] rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
          />
          <input
            type="text"
            value={streamNote}
            onChange={(e) => setStreamNote(e.target.value)}
            placeholder="Broadcast note (e.g. T-Sports HD)"
            className="min-h-[36px] rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
          />
        </div>
      </form>

      {/* Live Match Override & Hero Pinning Table */}
      <div className="bento-tile space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-sm font-extrabold">Matchday Override, Hero Pin &amp; Visibility</h3>
            <p className="text-xs text-muted-foreground">
              Pin any match to the Home Hero, adjust scores/minutes manually, or hide specific fixtures.
            </p>
          </div>
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Filter matches..."
            className="min-h-[36px] w-full rounded-lg border border-border bg-background px-3 text-xs sm:w-56 focus:border-primary focus:outline-none"
          />
        </div>

        <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
          {filteredMatches.slice(0, 40).map((m) => {
            const draft = drafts[m.id] || {
              home_score: m.home_score !== null ? String(m.home_score) : '',
              away_score: m.away_score !== null ? String(m.away_score) : '',
              minute: m.minute !== null ? String(m.minute) : '',
              status_short: m.status_short || 'NS',
            };
            return (
              <div
                key={m.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-2 p-2.5 text-xs ${
                  m.isHidden ? 'opacity-55' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-heading font-bold">
                    <span className="truncate">
                      {m.home_name} vs {m.away_name}
                    </span>
                    {m.isFeatured && <span className="text-[10px] text-primary">· Hero Pinned</span>}
                    {m.isCustom && <span className="text-[10px] text-emerald-400">· Custom</span>}
                    {m.hasOverride && <span className="text-[10px] text-amber-300">· Overridden</span>}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {m.league_name} · {m.source_id}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={draft.status_short}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [m.id]: { ...draft, status_short: e.target.value } }))
                    }
                    aria-label="Status code"
                    className="h-8 w-14 rounded border border-border bg-background px-1.5 text-center font-mono text-[11px]"
                  />
                  <input
                    type="number"
                    value={draft.home_score}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [m.id]: { ...draft, home_score: e.target.value } }))
                    }
                    aria-label="Home score"
                    placeholder="H"
                    className="h-8 w-12 rounded border border-border bg-background px-1.5 text-center font-mono text-[11px] tabular-nums"
                  />
                  <span className="font-bold">:</span>
                  <input
                    type="number"
                    value={draft.away_score}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [m.id]: { ...draft, away_score: e.target.value } }))
                    }
                    aria-label="Away score"
                    placeholder="A"
                    className="h-8 w-12 rounded border border-border bg-background px-1.5 text-center font-mono text-[11px] tabular-nums"
                  />
                  <input
                    type="number"
                    value={draft.minute}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [m.id]: { ...draft, minute: e.target.value } }))
                    }
                    aria-label="Match minute"
                    placeholder="Min"
                    className="h-8 w-14 rounded border border-border bg-background px-1.5 text-center font-mono text-[11px] tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void applyMatchOverride(m)}
                    title="Save score/status override"
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-extrabold text-primary-foreground"
                  >
                    <Save className="h-3 w-3" />
                    Apply
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void pinFeaturedMatch(m.isFeatured ? null : m.id)}
                    title={m.isFeatured ? 'Unpin from Home Hero' : 'Pin to Home Hero'}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold ${
                      m.isFeatured
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Pin className="h-3 w-3" />
                    {m.isFeatured ? 'Pinned' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void applyMatchOverride(m, { hidden: !m.isHidden })}
                    title={m.isHidden ? 'Show match' : 'Hide match'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
                  >
                    {m.isHidden ? <Eye className="h-3.5 w-3.5 text-primary" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                  {m.hasOverride && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void applyMatchOverride(m, { clear: true })}
                      title="Reset override back to live feed"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-primary"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {m.isCustom && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void deleteCustomMatch(m.id)}
                      title="Delete custom match"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-destructive/15 text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
