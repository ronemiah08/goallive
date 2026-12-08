import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, Newspaper, Plus, RefreshCw, Trash2, Tv } from 'lucide-react';

interface EditorialArticle {
  id: string;
  title: string;
  summary: string;
  body: string;
  category: 'Breaking' | 'Tactical Analysis' | 'Match Report' | 'Exclusive' | 'Transfers';
  author: string;
  league: string;
  readTimeMin: number;
  imageUrl: string;
  videoUrl?: string;
  publishedAt: string;
  featured?: boolean;
}

interface TransferDeal {
  id: string;
  playerName: string;
  position: string;
  age: number;
  nationality: string;
  fromClub: string;
  toClub: string;
  fee: string;
  status: 'Done Deal' | 'Confirmed Loan' | 'Hot Rumour' | 'Contract Extension';
  probability?: number;
  league: string;
  updatedAt: string;
  note: string;
}

interface BroadcastEntry {
  id: string;
  leagueSlug: string;
  leagueName: string;
  region: 'Global' | 'UK & Ireland' | 'USA' | 'India & South Asia' | 'Europe' | 'MENA';
  broadcaster: string;
  isFree: boolean;
  is4K: boolean;
  channelHint: string;
  kickoffWindow: string;
}

interface HubResponse {
  articles: EditorialArticle[];
  transfers: TransferDeal[];
  broadcasts: BroadcastEntry[];
}

interface Props {
  adminToken: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export const AdminContentHubPanel: React.FC<Props> = ({ adminToken, onNotice, onError }) => {
  const [subTab, setSubTab] = useState<'news' | 'transfers' | 'broadcasts'>('news');
  const [hub, setHub] = useState<HubResponse>({ articles: [], transfers: [], broadcasts: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // News form
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<EditorialArticle['category']>('Breaking');
  const [author, setAuthor] = useState('GoalLive Desk');
  const [league, setLeague] = useState('Premier League');
  const [videoUrl, setVideoUrl] = useState('');
  const [featured, setFeatured] = useState(false);

  // Transfer form
  const [playerName, setPlayerName] = useState('');
  const [position, setPosition] = useState('FWD');
  const [age, setAge] = useState('23');
  const [nationality, setNationality] = useState('England');
  const [fromClub, setFromClub] = useState('');
  const [toClub, setToClub] = useState('');
  const [fee, setFee] = useState('€45M');
  const [status, setStatus] = useState<TransferDeal['status']>('Hot Rumour');
  const [probability, setProbability] = useState('75');
  const [transferLeague, setTransferLeague] = useState('Premier League');
  const [note, setNote] = useState('');

  // Broadcast form
  const [leagueSlug, setLeagueSlug] = useState('premier-league');
  const [leagueName, setLeagueName] = useState('Premier League');
  const [region, setRegion] = useState<BroadcastEntry['region']>('Global');
  const [broadcaster, setBroadcaster] = useState('');
  const [channelHint, setChannelHint] = useState('');
  const [kickoffWindow, setKickoffWindow] = useState('Live & Matchdays');
  const [isFree, setIsFree] = useState(false);
  const [is4K, setIs4K] = useState(true);

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/editorial/overview', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const d = await res.json();
        setHub({
          articles: d.articles || [],
          transfers: d.transfers || [],
          broadcasts: d.broadcasts || [],
        });
      }
    } catch {
      onError('Failed to load Editorial & Broadcast Hub.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onError]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const handleAddNews = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !summary.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/editorial/news', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          summary: summary.trim(),
          body: body.trim() || summary.trim(),
          category,
          author: author.trim() || 'GoalLive Desk',
          league: league.trim() || 'Global Football',
          videoUrl: videoUrl.trim() || undefined,
          featured,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        onError(d.error || 'Could not publish article.');
      } else {
        setHub(d.hub);
        setTitle('');
        setSummary('');
        setBody('');
        setVideoUrl('');
        setFeatured(false);
        onNotice('Editorial article published live to Home & Newsroom.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNews = async (id: string) => {
    const res = await fetch(`/api/admin/editorial/news/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const d = await res.json();
      setHub(d.hub);
      onNotice('Article removed.');
    }
  };

  const handleAddTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim() || !fromClub.trim() || !toClub.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/editorial/transfers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          playerName: playerName.trim(),
          position: position.trim() || 'MID',
          age: Number(age) || 23,
          nationality: nationality.trim() || 'Intl',
          fromClub: fromClub.trim(),
          toClub: toClub.trim(),
          fee: fee.trim() || 'Undisclosed',
          status,
          probability: status === 'Hot Rumour' ? Number(probability) || 65 : 100,
          league: transferLeague.trim() || 'Premier League',
          note: note.trim() || `${playerName.trim()} linked with a move from ${fromClub.trim()} to ${toClub.trim()}.`,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        onError(d.error || 'Could not save transfer.');
      } else {
        setHub(d.hub);
        setPlayerName('');
        setFromClub('');
        setToClub('');
        setNote('');
        onNotice('Transfer deal published to Transfer Centre & Sidebar.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTransfer = async (id: string) => {
    const res = await fetch(`/api/admin/editorial/transfers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const d = await res.json();
      setHub(d.hub);
      onNotice('Transfer entry removed.');
    }
  };

  const handleAddBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcaster.trim() || !leagueName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/editorial/broadcasts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          leagueSlug: leagueSlug.trim() || 'premier-league',
          leagueName: leagueName.trim(),
          region,
          broadcaster: broadcaster.trim(),
          channelHint: channelHint.trim() || broadcaster.trim(),
          kickoffWindow: kickoffWindow.trim() || 'Matchdays',
          isFree,
          is4K,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        onError(d.error || 'Could not save broadcast listing.');
      } else {
        setHub(d.hub);
        setBroadcaster('');
        setChannelHint('');
        onNotice('Regional Broadcast TV listing published to Live TV & Match Center.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBroadcast = async (id: string) => {
    const res = await fetch(`/api/admin/editorial/broadcasts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.ok) {
      const d = await res.json();
      setHub(d.hub);
      onNotice('Broadcast listing removed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface p-4">
        <div>
          <h2 className="font-heading text-sm font-bold">Editorial News, Transfer Centre &amp; TV Broadcast Guide</h2>
          <p className="text-xs text-muted-foreground">
            Publish breaking news, transfer deals/rumours, and regional Where-to-Watch broadcaster rows directly to the live platform.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHub()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('news')}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
            subTab === 'news'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-surface text-muted-foreground hover:text-foreground'
          }`}
        >
          <Newspaper className="h-3.5 w-3.5" />
          Editorial News ({hub.articles.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('transfers')}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
            subTab === 'transfers'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-surface text-muted-foreground hover:text-foreground'
          }`}
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          Transfer Tracker ({hub.transfers.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('broadcasts')}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
            subTab === 'broadcasts'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-surface text-muted-foreground hover:text-foreground'
          }`}
        >
          <Tv className="h-3.5 w-3.5" />
          Broadcast TV Guide ({hub.broadcasts.length})
        </button>
      </div>

      {/* NEWS MANAGER */}
      {subTab === 'news' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form onSubmit={handleAddNews} className="space-y-3 rounded-xl border border-border/80 bg-surface p-4 lg:col-span-5">
            <h3 className="flex items-center gap-1.5 font-heading text-xs font-bold uppercase tracking-wider text-primary">
              <Plus className="h-3.5 w-3.5" />
              Publish Article / Video Highlight
            </h3>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="Headline (e.g. Arsenal clinch dramatic late winner...)"
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
            />
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              required
              rows={2}
              placeholder="Short lead summary shown on cards..."
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs focus:border-primary focus:outline-none"
            />
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              placeholder="Full article body (optional)..."
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs focus:border-primary focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EditorialArticle['category'])}
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              >
                <option value="Breaking">Breaking</option>
                <option value="Tactical Analysis">Tactical Analysis</option>
                <option value="Match Report">Match Report</option>
                <option value="Exclusive">Exclusive</option>
                <option value="Transfers">Transfers</option>
              </select>
              <input
                value={league}
                onChange={(e) => setLeague(e.target.value)}
                placeholder="League (e.g. Champions League)"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Author"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <input
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="Optional Highlight Video URL"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
              Pin as Featured Top Story
            </label>
            <button
              type="submit"
              disabled={saving}
              className="h-9 w-full rounded-lg bg-primary font-heading text-xs font-bold text-primary-foreground"
            >
              {saving ? 'Publishing...' : 'Publish Article'}
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {hub.articles.map((a) => (
              <div
                key={a.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border/80 bg-surface p-3.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-primary">
                      {a.category}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{a.league}</span>
                    {a.featured && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
                        Featured
                      </span>
                    )}
                  </div>
                  <p className="font-heading text-xs font-bold text-foreground">{a.title}</p>
                  <p className="line-clamp-2 text-[11px] text-muted-foreground">{a.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteNews(a.id)}
                  className="shrink-0 rounded-lg bg-destructive/10 p-2 text-destructive hover:bg-destructive hover:text-white"
                  title="Delete article"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TRANSFERS MANAGER */}
      {subTab === 'transfers' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form onSubmit={handleAddTransfer} className="space-y-3 rounded-xl border border-border/80 bg-surface p-4 lg:col-span-5">
            <h3 className="flex items-center gap-1.5 font-heading text-xs font-bold uppercase tracking-wider text-primary">
              <Plus className="h-3.5 w-3.5" />
              Add Transfer Deal / Rumour
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                required
                placeholder="Player Name"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <input
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                placeholder="Fee (e.g. €65M / Free)"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={fromClub}
                onChange={(e) => setFromClub(e.target.value)}
                required
                placeholder="From Club"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <input
                value={toClub}
                onChange={(e) => setToClub(e.target.value)}
                required
                placeholder="To Club"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Pos (FWD)"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <input
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="Age"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <input
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                placeholder="Nation"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TransferDeal['status'])}
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              >
                <option value="Done Deal">Done Deal</option>
                <option value="Confirmed Loan">Confirmed Loan</option>
                <option value="Hot Rumour">Hot Rumour</option>
                <option value="Contract Extension">Contract Extension</option>
              </select>
              <input
                value={transferLeague}
                onChange={(e) => setTransferLeague(e.target.value)}
                placeholder="League"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            {status === 'Hot Rumour' && (
              <input
                type="number"
                min={5}
                max={99}
                value={probability}
                onChange={(e) => setProbability(e.target.value)}
                placeholder="Probability %"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            )}
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Insider note / contract details..."
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={saving}
              className="h-9 w-full rounded-lg bg-primary font-heading text-xs font-bold text-primary-foreground"
            >
              {saving ? 'Saving...' : 'Save Transfer Deal'}
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {hub.transfers.map((t) => (
              <div
                key={t.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border/80 bg-surface p-3.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading text-xs font-bold">{t.playerName}</span>
                    <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                      {t.status}
                    </span>
                    <span className="text-xs font-bold text-emerald-400 tabular-nums">{t.fee}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t.fromClub} → <strong className="text-foreground">{t.toClub}</strong> · {t.league}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{t.note}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteTransfer(t.id)}
                  className="shrink-0 rounded-lg bg-destructive/10 p-2 text-destructive hover:bg-destructive hover:text-white"
                  title="Delete transfer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BROADCAST GUIDE MANAGER */}
      {subTab === 'broadcasts' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form onSubmit={handleAddBroadcast} className="space-y-3 rounded-xl border border-border/80 bg-surface p-4 lg:col-span-5">
            <h3 className="flex items-center gap-1.5 font-heading text-xs font-bold uppercase tracking-wider text-primary">
              <Plus className="h-3.5 w-3.5" />
              Add Regional TV Broadcast Listing
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={leagueName}
                onChange={(e) => setLeagueName(e.target.value)}
                required
                placeholder="League Name"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <input
                value={leagueSlug}
                onChange={(e) => setLeagueSlug(e.target.value)}
                placeholder="Slug (premier-league)"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value as BroadcastEntry['region'])}
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              >
                <option value="Global">Global</option>
                <option value="UK & Ireland">UK &amp; Ireland</option>
                <option value="USA">USA</option>
                <option value="India & South Asia">India &amp; South Asia</option>
                <option value="Europe">Europe</option>
                <option value="MENA">MENA</option>
              </select>
              <input
                value={broadcaster}
                onChange={(e) => setBroadcaster(e.target.value)}
                required
                placeholder="Broadcaster (Sky Sports / TNT)"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={channelHint}
                onChange={(e) => setChannelHint(e.target.value)}
                placeholder="Channel hint (beIN / Sky)"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <input
                value={kickoffWindow}
                onChange={(e) => setKickoffWindow(e.target.value)}
                placeholder="Window (Sat/Sun)"
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
              />
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={isFree} onChange={(e) => setIsFree(e.target.checked)} />
                Free-to-Air Stream
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={is4K} onChange={(e) => setIs4K(e.target.checked)} />
                4K HDR Ready
              </label>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="h-9 w-full rounded-lg bg-primary font-heading text-xs font-bold text-primary-foreground"
            >
              {saving ? 'Saving...' : 'Save Broadcast Listing'}
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {hub.broadcasts.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface p-3.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-heading text-xs font-bold">{b.broadcaster}</span>
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                      {b.region}
                    </span>
                    {b.isFree && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                        FREE
                      </span>
                    )}
                    {b.is4K && (
                      <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-bold text-blue-400">
                        4K
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {b.leagueName} · {b.kickoffWindow} · Hint: {b.channelHint}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteBroadcast(b.id)}
                  className="shrink-0 rounded-lg bg-destructive/10 p-2 text-destructive hover:bg-destructive hover:text-white"
                  title="Delete broadcast listing"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
