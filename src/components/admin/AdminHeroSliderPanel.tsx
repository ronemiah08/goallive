import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Radio,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  Trophy,
} from 'lucide-react';
import type { AdminMatchSummary, LeagueItem } from '../../types';

interface AdminHeroSliderPanelProps {
  adminToken: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

type HeroMode = 'auto' | 'selected_leagues' | 'manual_matches';

export const AdminHeroSliderPanel: React.FC<AdminHeroSliderPanelProps> = ({
  adminToken,
  onNotice,
  onError,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [heroMode, setHeroMode] = useState<HeroMode>('auto');
  const [heroPrioritizeLive, setHeroPrioritizeLive] = useState(true);
  const [heroLeagueSlugs, setHeroLeagueSlugs] = useState<string[]>([]);
  const [heroMatchIds, setHeroMatchIds] = useState<string[]>([]);
  const [heroIntervalSec, setHeroIntervalSec] = useState(5);
  const [heroMaxSlides, setHeroMaxSlides] = useState(8);

  const [availableLeagues, setAvailableLeagues] = useState<LeagueItem[]>([]);
  const [matches, setMatches] = useState<AdminMatchSummary[]>([]);
  const [matchSearch, setMatchSearch] = useState('');

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/hero-config', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to load hero slider settings');
      setHeroMode(d.heroMode || 'auto');
      setHeroPrioritizeLive(d.heroPrioritizeLive !== false);
      setHeroLeagueSlugs(Array.isArray(d.heroLeagueSlugs) ? d.heroLeagueSlugs : []);
      setHeroMatchIds(Array.isArray(d.heroMatchIds) ? d.heroMatchIds : []);
      setHeroIntervalSec(Number(d.heroIntervalSec) || 5);
      setHeroMaxSlides(Number(d.heroMaxSlides) || 8);
      setAvailableLeagues(Array.isArray(d.availableLeagues) ? d.availableLeagues : []);
      setMatches(Array.isArray(d.matches) ? d.matches : []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load hero slider configuration');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, [adminToken]);

  const toggleLeague = (slug: string) => {
    setHeroLeagueSlugs((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const toggleMatch = (id: string) => {
    setHeroMatchIds((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  };

  const moveMatch = (index: number, delta: -1 | 1) => {
    setHeroMatchIds((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/hero-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          heroMode,
          heroPrioritizeLive,
          heroLeagueSlugs,
          heroMatchIds,
          heroIntervalSec,
          heroMaxSlides,
          featuredMatchId: heroMatchIds[0] || null,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not save Hero Slider settings');
      onNotice('Hero Featured Slider configuration saved and applied live!');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save Hero Slider settings');
    } finally {
      setSaving(false);
    }
  };

  const selectedMatches = useMemo(() => {
    const byId = new Map(matches.map((m) => [m.id, m]));
    return heroMatchIds.map((id) => byId.get(id)).filter(Boolean) as AdminMatchSummary[];
  }, [heroMatchIds, matches]);

  const filteredMatches = useMemo(() => {
    const q = matchSearch.trim().toLowerCase();
    const list = q
      ? matches.filter(
          (m) =>
            m.home_name.toLowerCase().includes(q) ||
            m.away_name.toLowerCase().includes(q) ||
            m.league_name.toLowerCase().includes(q) ||
            (m.kickoff || '').slice(0, 10).includes(q)
        )
      : matches;
    return list.slice(0, 60);
  }, [matches, matchSearch]);

  if (loading) {
    return (
      <div className="rounded-xl border border-border/80 bg-surface p-8 text-center text-xs text-muted-foreground">
        Loading Hero Slider controls...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-heading text-base font-extrabold">Hero Featured Slider Controls</h2>
            <p className="text-xs text-muted-foreground">
              Choose which leagues or specific matches appear in the HomePage auto-cycling Hero Slider.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadConfig()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-primary/50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-extrabold text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Hero Slider'}
          </button>
        </div>
      </div>

      {/* Mode, Live Priority & Timing Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-border/80 bg-surface p-4 sm:p-5 lg:col-span-7">
          <h3 className="font-heading text-sm font-extrabold">Display Mode &amp; Priority</h3>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {(
              [
                {
                  id: 'auto',
                  title: 'Auto (Smart Live)',
                  desc: 'Live top leagues → other live leagues → top upcoming matches.',
                },
                {
                  id: 'selected_leagues',
                  title: 'Selected Leagues',
                  desc: 'Prioritize live & upcoming fixtures from your chosen leagues.',
                },
                {
                  id: 'manual_matches',
                  title: 'Manual Override',
                  desc: 'Highlight your specific pinned matches in exact slide order.',
                },
              ] as Array<{ id: HeroMode; title: string; desc: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setHeroMode(opt.id)}
                className={`rounded-xl border p-3 text-left transition ${
                  heroMode === opt.id
                    ? 'border-primary bg-primary/10'
                    : 'border-border/70 bg-surface-2 hover:border-primary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-heading text-xs font-extrabold">{opt.title}</span>
                  {heroMode === opt.id && <Check className="h-4 w-4 text-primary" />}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{opt.desc}</p>
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/70 bg-surface-2 px-3.5 py-3">
            <div>
              <div className="flex items-center gap-1.5 font-heading text-xs font-extrabold">
                <Radio className="h-3.5 w-3.5 text-[#EF4444]" />
                Always Prioritize Live Matches First
              </div>
              <p className="text-[11px] text-muted-foreground">
                When ON, live matches always take the front slides before upcoming fixtures.
              </p>
            </div>
            <input
              type="checkbox"
              checked={heroPrioritizeLive}
              onChange={(e) => setHeroPrioritizeLive(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
          </label>
        </div>

        <div className="space-y-4 rounded-xl border border-border/80 bg-surface p-4 sm:p-5 lg:col-span-5">
          <h3 className="font-heading text-sm font-extrabold">Slider Auto-Cycle Timing</h3>
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                <span>Slide Interval (Seconds)</span>
                <span className="font-mono font-extrabold text-primary tabular-nums">{heroIntervalSec}s</span>
              </div>
              <input
                type="range"
                min={3}
                max={15}
                value={heroIntervalSec}
                onChange={(e) => setHeroIntervalSec(Number(e.target.value))}
                className="w-full accent-primary"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                <span>Maximum Slides in Hero</span>
                <span className="font-mono font-extrabold text-primary tabular-nums">{heroMaxSlides} slides</span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                value={heroMaxSlides}
                onChange={(e) => setHeroMaxSlides(Number(e.target.value))}
                className="w-full accent-primary"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Select Featured Leagues */}
      <div className="space-y-3 rounded-xl border border-border/80 bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-sm font-extrabold">Featured Leagues ({heroLeagueSlugs.length} selected)</h3>
            <p className="text-xs text-muted-foreground">
              Click leagues like Premier League, LaLiga, Champions League, Bundesliga or Serie A to prioritize them in the Hero Slider.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                setHeroLeagueSlugs(['premier-league', 'laliga', 'champions-league', 'bundesliga', 'serie-a', 'ligue-1'])
              }
              className="rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-[11px] font-bold hover:border-primary"
            >
              Top 6 Preset
            </button>
            <button
              type="button"
              onClick={() => setHeroLeagueSlugs([])}
              className="rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {availableLeagues.slice(0, 24).map((lg) => {
            const active = heroLeagueSlugs.includes(lg.slug);
            return (
              <button
                key={lg.slug}
                type="button"
                onClick={() => toggleLeague(lg.slug)}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                  active
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border/70 bg-surface-2 text-muted-foreground hover:text-foreground'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {lg.logo ? (
                    <img src={lg.logo} alt={lg.name} className="h-4 w-4 shrink-0 object-contain" />
                  ) : (
                    <Trophy className="h-3.5 w-3.5 shrink-0 text-primary" />
                  )}
                  <span className="truncate">{lg.name}</span>
                </span>
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Manually Highlight Specific Matches */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Pinned Order */}
        <div className="space-y-3 rounded-xl border border-border/80 bg-surface p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="font-heading text-sm font-extrabold">
              Highlighted Matches ({selectedMatches.length})
            </h3>
            {heroMatchIds.length > 0 && (
              <button
                type="button"
                onClick={() => setHeroMatchIds([])}
                className="text-[11px] font-bold text-live hover:underline"
              >
                Clear All
              </button>
            )}
          </div>

          {selectedMatches.length === 0 ? (
            <p className="rounded-xl bg-surface-2 p-4 text-xs text-muted-foreground">
              No specific matches pinned yet. Click any match on the right to manually highlight it in the Hero Slider.
            </p>
          ) : (
            <div className="space-y-2">
              {selectedMatches.map((m, idx) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-heading font-extrabold">
                      <span className="rounded bg-primary px-1.5 py-0.5 font-mono text-[10px] text-primary-foreground">
                        #{idx + 1}
                      </span>
                      <span className="truncate">
                        {m.home_name} vs {m.away_name}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                      {m.league_name} · {(m.kickoff || '').slice(0, 10)} · {m.status_short}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveMatch(idx, -1)}
                      disabled={idx === 0}
                      className="rounded border border-border bg-surface p-1 hover:border-primary disabled:opacity-40"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveMatch(idx, 1)}
                      disabled={idx === selectedMatches.length - 1}
                      className="rounded border border-border bg-surface p-1 hover:border-primary disabled:opacity-40"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleMatch(m.id)}
                      className="rounded border border-live/40 bg-live/10 p-1 text-live hover:bg-live hover:text-white"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Searchable Match Picker */}
        <div className="space-y-3 rounded-xl border border-border/80 bg-surface p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading text-sm font-extrabold">Pick Specific Matches to Feature</h3>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={matchSearch}
                onChange={(e) => setMatchSearch(e.target.value)}
                placeholder="Search team, league or date..."
                className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
            {filteredMatches.map((m) => {
              const picked = heroMatchIds.includes(m.id);
              const isLive = ['LIVE', '1H', '2H', 'HT', 'ET'].includes((m.status_short || '').toUpperCase());
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMatch(m.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                    picked
                      ? 'border-primary bg-primary/15'
                      : 'border-border/60 bg-surface-2 hover:border-primary/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-heading font-bold">
                      {isLive && <span className="h-2 w-2 rounded-full bg-[#EF4444]" />}
                      <span className="truncate">
                        {m.home_name} vs {m.away_name}
                      </span>
                    </div>
                    <div className="truncate text-[10px] text-muted-foreground">
                      {m.league_name} · {(m.kickoff || '').slice(0, 10)} · {m.status_short}
                    </div>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                      picked ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'
                    }`}
                  >
                    <Star className="h-3 w-3" />
                    {picked ? 'Highlighted' : 'Highlight'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
