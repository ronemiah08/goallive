import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns3,
  GitBranch,
  Info,
  List,
  MapPin,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { HorizontalScroller } from './HorizontalScroller';
import { CountryFlag, LeagueLogo } from './MediaBadges';
import { TeamCrest } from './TeamCrest';

interface BracketLegDetail {
  label: string;
  date: string;
  kickoffIso: string;
  venue: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  status: 'live' | 'finished' | 'upcoming';
  statusDetail: string;
  matchId?: string;
}

interface BracketTie {
  id: string;
  matchId?: string;
  home: string;
  homeShort: string;
  homeLogo?: string;
  homeLogos?: string[];
  away: string;
  awayShort: string;
  awayLogo?: string;
  awayLogos?: string[];
  leg1: string;
  leg2: string;
  aggHome: number | null;
  aggAway: number | null;
  winner: 'home' | 'away' | null;
  status?: 'live' | 'finished' | 'upcoming';
  venue?: string;
  note?: string;
  legs?: BracketLegDetail[];
}

interface QualifierTeamDetail {
  name: string;
  short: string;
  logo: string;
  logos: string[];
  position: number;
  points: number;
  gd: number;
  played: number;
}

interface OverviewMatchBrief {
  id: string;
  matchId?: string;
  round: string;
  date: string;
  kickoffIso: string;
  venue: string;
  home: string;
  homeShort: string;
  homeLogo: string;
  homeLogos: string[];
  away: string;
  awayShort: string;
  awayLogo: string;
  awayLogos: string[];
  status: 'live' | 'upcoming' | 'finished';
  homeScore: number | null;
  awayScore: number | null;
}

interface CompetitionCatalogItem {
  slug: string;
  title: string;
  category: 'Europe' | 'Domestic Cups' | 'World & International' | 'Americas, Asia & Africa';
  country: string;
  logo: string;
}

interface BracketData {
  slug: string;
  title: string;
  country?: string;
  category?: string;
  logo?: string;
  season: string;
  seasonYear?: number;
  availableSeasons?: Array<{ year: number; label: string }>;
  competitions?: CompetitionCatalogItem[];
  stageNote?: string;
  champion?: {
    name: string;
    short: string;
    logo: string;
    logos: string[];
    runnerUp: string;
    finalScore: string;
    venue?: string;
    date?: string;
  } | null;
  stats?: {
    totalTies: number;
    totalGoals: number;
    completedTies: number;
    liveTies: number;
    upcomingTies: number;
  };
  groupSummary?: Array<{
    group: string;
    teams: string[];
    teamDetails?: QualifierTeamDetail[];
  }>;
  currentOverview?: {
    seasonLabel: string;
    upcomingMatches: OverviewMatchBrief[];
    recentResults: OverviewMatchBrief[];
    liveQualifiers: Array<{
      group: string;
      teamDetails: QualifierTeamDetail[];
    }>;
  };
  rounds: Array<{
    name: string;
    ties: BracketTie[];
  }>;
}

const FALLBACK_COMPETITIONS: CompetitionCatalogItem[] = [
  { slug: 'champions-league', title: 'UEFA Champions League', category: 'Europe', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2.png' },
  { slug: 'europa-league', title: 'UEFA Europa League', category: 'Europe', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2310.png' },
  { slug: 'conference-league', title: 'UEFA Conference League', category: 'Europe', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/20296.png' },
  { slug: 'nations-league', title: 'UEFA Nations League', category: 'Europe', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2395.png' },
  { slug: 'uefa-euro', title: 'UEFA European Championship', category: 'Europe', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/74.png' },
  { slug: 'fa-cup', title: 'FA Cup', category: 'Domestic Cups', country: 'England', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/40.png' },
  { slug: 'efl-cup', title: 'EFL Cup (Carabao Cup)', category: 'Domestic Cups', country: 'England', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/41.png' },
  { slug: 'copa-del-rey', title: 'Copa del Rey', category: 'Domestic Cups', country: 'Spain', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/80.png' },
  { slug: 'dfb-pokal', title: 'DFB-Pokal', category: 'Domestic Cups', country: 'Germany', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2061.png' },
  { slug: 'coppa-italia', title: 'Coppa Italia', category: 'Domestic Cups', country: 'Italy', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2192.png' },
  { slug: 'coupe-de-france', title: 'Coupe de France', category: 'Domestic Cups', country: 'France', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/182.png' },
  { slug: 'knvb-beker', title: 'KNVB Cup', category: 'Domestic Cups', country: 'Netherlands', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/186.png' },
  { slug: 'taca-de-portugal', title: 'Taça de Portugal', category: 'Domestic Cups', country: 'Portugal', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/633.png' },
  { slug: 'world-cup', title: 'FIFA World Cup', category: 'World & International', country: 'International', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png' },
  { slug: 'club-world-cup', title: 'FIFA Club World Cup', category: 'World & International', country: 'International', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/20334.png' },
  { slug: 'copa-america', title: 'Copa América', category: 'World & International', country: 'South America', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/83.png' },
  { slug: 'afcon', title: 'Africa Cup of Nations', category: 'World & International', country: 'Africa', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/1414.png' },
  { slug: 'asian-cup', title: 'AFC Asian Cup', category: 'World & International', country: 'Asia', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2484.png' },
  { slug: 'copa-libertadores', title: 'Copa Libertadores', category: 'Americas, Asia & Africa', country: 'South America', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/13.png' },
  { slug: 'copa-sudamericana', title: 'Copa Sudamericana', category: 'Americas, Asia & Africa', country: 'South America', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/493.png' },
  { slug: 'concacaf-champions', title: 'CONCACAF Champions Cup', category: 'Americas, Asia & Africa', country: 'North America', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2064.png' },
  { slug: 'afc-champions-league', title: 'AFC Champions League Elite', category: 'Americas, Asia & Africa', country: 'Asia', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2328.png' },
  { slug: 'caf-champions-league', title: 'CAF Champions League', category: 'Americas, Asia & Africa', country: 'Africa', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2049.png' },
];

const CATEGORIES = [
  'All',
  'Europe',
  'Domestic Cups',
  'World & International',
  'Americas, Asia & Africa',
] as const;

type CategoryFilter = (typeof CATEGORIES)[number];
type WorkspaceTab = 'roadmap' | 'current' | 'qualifiers';
type LayoutMode = 'tree' | 'round';

const toTeamSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

export const KnockoutBracket: React.FC<{ slug?: string }> = ({ slug = 'champions-league' }) => {
  const navigate = useNavigate();
  const [data, setData] = useState<BracketData | null>(null);
  const [activeSlug, setActiveSlug] = useState(slug);
  const [selectedSeason, setSelectedSeason] = useState<string>('');
  const [loading, setLoading] = useState(false);

  // Interactive UI controls
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [compSearch, setCompSearch] = useState('');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('roadmap');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('tree');
  const [activeRoundIdx, setActiveRoundIdx] = useState<number>(0);
  const [highlightedTeam, setHighlightedTeam] = useState<string>('');
  const [expandedTieId, setExpandedTieId] = useState<string | null>(null);
  const roundColumnRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    setActiveSlug(slug);
    setSelectedSeason('');
    setHighlightedTeam('');
    setExpandedTieId(null);
  }, [slug]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const seasonQuery = selectedSeason ? `?season=${encodeURIComponent(selectedSeason)}` : '';
    fetch(`/api/competitions/${encodeURIComponent(activeSlug)}/bracket${seasonQuery}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: BracketData | null) => {
        if (active && d) {
          setData(d);
          setActiveRoundIdx(Math.max(0, (d.rounds?.length || 1) - 1));
          setHighlightedTeam('');
          setExpandedTieId(null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeSlug, selectedSeason]);

  const competitions = useMemo(
    () => (data?.competitions && data.competitions.length > 0 ? data.competitions : FALLBACK_COMPETITIONS),
    [data?.competitions]
  );

  const filteredCompetitions = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    return competitions.filter((c) => {
      const catOk = categoryFilter === 'All' || c.category === categoryFilter;
      const qOk = !q || c.title.toLowerCase().includes(q) || c.country.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [competitions, categoryFilter, compSearch]);

  // Collect all unique clubs appearing in the bracket for quick Road-to-Final path highlight
  const participatingTeams = useMemo(() => {
    const map = new Map<string, { name: string; short: string; logo?: string; logos?: string[]; roundsReached: number }>();
    for (const round of data?.rounds || []) {
      for (const tie of round.ties) {
        for (const side of [
          { name: tie.home, short: tie.homeShort, logo: tie.homeLogo, logos: tie.homeLogos },
          { name: tie.away, short: tie.awayShort, logo: tie.awayLogo, logos: tie.awayLogos },
        ]) {
          if (!side.name || side.name === 'TBD') continue;
          const prev = map.get(side.name);
          map.set(side.name, {
            ...side,
            roundsReached: (prev?.roundsReached || 0) + 1,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.roundsReached - a.roundsReached || a.name.localeCompare(b.name));
  }, [data?.rounds]);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="bento-tile h-28 animate-pulse" />
        <div className="bento-tile h-80 animate-pulse" />
      </div>
    );
  }

  const colCount = Math.max(1, data.rounds.length);
  const seasonOptions =
    data.availableSeasons && data.availableSeasons.length > 0
      ? data.availableSeasons
      : [
          { year: 2026, label: '2026/27' },
          { year: 2025, label: '2025/26' },
          { year: 2024, label: '2024/25' },
          { year: 2023, label: '2023/24' },
        ];
  const currentSelectYear = selectedSeason || String(data.seasonYear || seasonOptions[0]?.year || '2025');
  const upcomingCount = data.currentOverview?.upcomingMatches?.length || 0;
  const recentCount = data.currentOverview?.recentResults?.length || 0;
  const qualifierGroups =
    data.currentOverview?.liveQualifiers && data.currentOverview.liveQualifiers.length > 0
      ? data.currentOverview.liveQualifiers
      : (data.groupSummary || []).map((g) => ({
          group: g.group,
          teamDetails:
            g.teamDetails ||
            g.teams.map((tm, i) => ({
              name: tm,
              short: tm.slice(0, 3).toUpperCase(),
              logo: '',
              logos: [],
              position: i + 1,
              points: 0,
              gd: 0,
              played: 0,
            })),
        }));

  const handleSelectCompetition = (nextSlug: string) => {
    setActiveSlug(nextSlug);
    setSelectedSeason('');
    setWorkspaceTab('roadmap');
  };

  const renderTieCard = (tie: BracketTie, rIdx: number, isFinal: boolean, showConnector: boolean) => {
    const isExpanded = expandedTieId === tie.id;
    const isHighlighted =
      !highlightedTeam ||
      tie.home.toLowerCase() === highlightedTeam.toLowerCase() ||
      tie.away.toLowerCase() === highlightedTeam.toLowerCase();
    const isPathMatch = Boolean(highlightedTeam) && isHighlighted;

    return (
      <div
        key={tie.id}
        className={`relative rounded-2xl border p-3 text-xs transition-all duration-200 ${
          !isHighlighted ? 'opacity-35' : 'opacity-100'
        } ${
          isPathMatch
            ? 'border-primary bg-surface-2 shadow-md ring-2 ring-primary/30'
            : isFinal
            ? 'border-amber-500/50 bg-gradient-to-br from-surface via-surface-2/90 to-amber-500/10 shadow-md'
            : 'border-border/80 bg-surface-2/85 hover:border-primary/45'
        }`}
      >
        {showConnector && rIdx < data.rounds.length - 1 && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute -right-5 top-1/2 hidden h-[2px] w-5 -translate-y-1/2 sm:block ${
              isPathMatch ? 'bg-primary' : 'bg-border'
            }`}
          />
        )}

        {/* Unboxed Tie Metadata Header */}
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
          <div className="flex min-w-0 items-center gap-1.5 truncate">
            <span className="truncate tabular-nums">{tie.leg1}</span>
            {tie.leg2 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate tabular-nums">{tie.leg2}</span>
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {tie.status === 'live' && (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-extrabold text-live">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-live" />
                LIVE
              </span>
            )}
            <button
              type="button"
              onClick={() => setExpandedTieId(isExpanded ? null : tie.id)}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? 'Collapse tie details' : 'Expand tie details'}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-surface hover:text-foreground"
            >
              {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Home Club Row */}
        <div
          className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition ${
            tie.winner === 'home'
              ? 'border border-emerald-600/35 bg-emerald-500/12 font-extrabold text-emerald-800 dark:border-[#22C55E]/40 dark:text-[#22C55E]'
              : 'bg-surface/85 font-semibold text-foreground'
          }`}
        >
          <button
            type="button"
            onClick={() =>
              setHighlightedTeam((prev) => (prev === tie.home ? '' : tie.home !== 'TBD' ? tie.home : ''))
            }
            title={`Highlight ${tie.home}'s roadmap path`}
            className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-primary"
          >
            <TeamCrest
              name={tie.home}
              short={tie.homeShort}
              logo={tie.homeLogo}
              fallbackLogos={tie.homeLogos}
              size="xs"
            />
            <span className="truncate">{tie.home}</span>
          </button>
          <span className="shrink-0 font-mono text-xs font-extrabold tabular-nums">
            {tie.aggHome ?? '–'}
          </span>
        </div>

        {/* Away Club Row */}
        <div
          className={`mt-1.5 flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition ${
            tie.winner === 'away'
              ? 'border border-emerald-600/35 bg-emerald-500/12 font-extrabold text-emerald-800 dark:border-[#22C55E]/40 dark:text-[#22C55E]'
              : 'bg-surface/85 font-semibold text-foreground'
          }`}
        >
          <button
            type="button"
            onClick={() =>
              setHighlightedTeam((prev) => (prev === tie.away ? '' : tie.away !== 'TBD' ? tie.away : ''))
            }
            title={`Highlight ${tie.away}'s roadmap path`}
            className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-primary"
          >
            <TeamCrest
              name={tie.away}
              short={tie.awayShort}
              logo={tie.awayLogo}
              fallbackLogos={tie.awayLogos}
              size="xs"
            />
            <span className="truncate">{tie.away}</span>
          </button>
          <span className="shrink-0 font-mono text-xs font-extrabold tabular-nums">
            {tie.aggAway ?? '–'}
          </span>
        </div>

        {/* Tie Note (Penalties / Extra Time) */}
        {tie.note && (
          <p className="mt-1.5 truncate px-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
            {tie.note}
          </p>
        )}

        {/* Expandable Leg-by-Leg Inspector */}
        {isExpanded && (
          <div className="mt-2.5 space-y-2 border-t border-border/60 pt-2.5">
            {tie.legs && tie.legs.length > 0 && (
              <div className="space-y-1.5">
                {tie.legs.map((leg, lIdx) => (
                  <div
                    key={`${tie.id}-leg-${lIdx}`}
                    className="rounded-lg bg-surface/90 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                      <span className="font-bold text-foreground">{leg.label}</span>
                      <span className="tabular-nums">
                        {leg.date} · {leg.statusDetail}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 font-semibold text-foreground">
                      <span className="truncate">
                        {leg.homeTeam} vs {leg.awayTeam}
                      </span>
                      <span className="shrink-0 font-mono font-extrabold tabular-nums">
                        {leg.homeScore !== null && leg.awayScore !== null
                          ? `${leg.homeScore}–${leg.awayScore}`
                          : 'TBD'}
                      </span>
                    </div>
                    {leg.venue && (
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">{leg.venue}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2 text-[11px]">
                {tie.home !== 'TBD' && (
                  <Link
                    to={`/teams/${encodeURIComponent(toTeamSlug(tie.home))}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {tie.homeShort} Profile
                  </Link>
                )}
                {tie.away !== 'TBD' && (
                  <>
                    <span className="text-muted-foreground">·</span>
                    <Link
                      to={`/teams/${encodeURIComponent(toTeamSlug(tie.away))}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {tie.awayShort} Profile
                    </Link>
                  </>
                )}
              </div>
              {tie.matchId && (
                <button
                  type="button"
                  onClick={() => navigate(`/matches/${encodeURIComponent(tie.matchId!)}`)}
                  className="inline-flex items-center gap-1 font-heading text-[11px] font-bold text-primary hover:underline"
                >
                  Match Center
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Interactive Global Competition Selector (All 23 Tournaments by Category) */}
      <div className="bento-tile space-y-3 p-3.5 sm:p-5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading text-sm font-extrabold text-foreground sm:text-base">
              All Tournament Roadmaps ({competitions.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Browse European, Domestic Cup, World &amp; Continental knockout brackets across previous, current &amp; upcoming seasons.
            </p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={compSearch}
              onChange={(e) => setCompSearch(e.target.value)}
              placeholder="Find cup or tournament..."
              aria-label="Search knockout tournaments"
              className="min-h-[38px] w-full rounded-xl border border-border bg-background pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        {/* Category Segmented Tabs */}
        <HorizontalScroller ariaLabel="Competition regions" innerClassName="flex items-center gap-1.5 pb-0.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-bold transition ${
                categoryFilter === cat
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-surface-2 text-muted-foreground hover:text-foreground'
              }`}
            >
              {cat}
            </button>
          ))}
        </HorizontalScroller>

        {/* Visual Tournament Strip with Real Competition Crests */}
        <HorizontalScroller ariaLabel="Knockout competitions" innerClassName="flex items-center gap-2 pb-1">
          {filteredCompetitions.map((comp) => {
            const isSelected = comp.slug === activeSlug;
            return (
              <button
                key={comp.slug}
                type="button"
                onClick={() => handleSelectCompetition(comp.slug)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-left transition ${
                  isSelected
                    ? 'border-primary bg-primary/12 text-foreground shadow-sm ring-1 ring-primary/40'
                    : 'border-border/70 bg-surface-2/70 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                }`}
              >
                <LeagueLogo name={comp.title} logo={comp.logo} size="sm" />
                <span className="flex flex-col">
                  <span className="font-heading text-xs font-bold text-foreground">{comp.title}</span>
                  <span className="text-[10px] text-muted-foreground">{comp.country}</span>
                </span>
              </button>
            );
          })}
        </HorizontalScroller>
      </div>

      {/* 2. Active Competition Roadmap Workspace */}
      <div className="bento-tile space-y-5 p-4 sm:p-6">
        {/* Competition Title + Direct Season Switcher Buttons */}
        <div className="flex flex-col gap-4 border-b border-border/60 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5">
            <LeagueLogo name={data.title} logo={data.logo} size="md" className="h-11 w-11" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-lg font-extrabold text-foreground sm:text-xl">
                  {data.title}
                </h2>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {data.country && (
                  <span className="inline-flex items-center gap-1.5">
                    <CountryFlag country={data.country} className="h-3 w-4" />
                    <span>{data.country}</span>
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span>Season {data.season}</span>
                {data.stats && data.stats.totalTies > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{data.stats.totalTies} knockout ties</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{data.stats.totalGoals} goals</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Direct Tappable Season Switcher (Previous, Current & Upcoming Seasons!) */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
              <Calendar className="h-3.5 w-3.5 text-primary" />
              <span>Season Archive &amp; Live Schedule</span>
            </div>
            <HorizontalScroller ariaLabel="Select season" innerClassName="flex items-center gap-1.5">
              {seasonOptions.map((s, idx) => {
                const isActive = String(s.year) === currentSelectYear;
                return (
                  <button
                    key={s.year}
                    type="button"
                    onClick={() => setSelectedSeason(String(s.year))}
                    className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-xl px-3 font-heading text-xs font-bold tabular-nums transition ${
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'border border-border/70 bg-surface-2 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                    }`}
                  >
                    {s.label}
                    {idx === 0 ? ' · Current' : ''}
                  </button>
                );
              })}
            </HorizontalScroller>
          </div>
        </div>

        {/* Champion Spotlight Strip (when Final is finished) */}
        {data.champion && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-500/12 via-surface-2 to-surface-2 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-600 dark:text-[#F59E0B]">
                <Award className="h-6 w-6" />
              </div>
              <TeamCrest
                name={data.champion.name}
                short={data.champion.short}
                logo={data.champion.logo}
                fallbackLogos={data.champion.logos}
                size="sm"
              />
              <div>
                <div className="text-[11px] font-bold text-amber-700 dark:text-[#F59E0B]">
                  {data.season} Champion
                </div>
                <div className="font-heading text-base font-extrabold text-foreground">
                  {data.champion.name}
                </div>
                <div className="text-xs text-muted-foreground">
                  Defeated {data.champion.runnerUp} ({data.champion.finalScore})
                  {data.champion.venue ? ` · ${data.champion.venue}` : ''}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setHighlightedTeam((prev) =>
                  prev === data.champion!.name ? '' : data.champion!.name
                )
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-surface px-3.5 font-heading text-xs font-bold text-foreground transition hover:border-amber-500 hover:text-amber-700 dark:hover:text-[#F59E0B]"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-[#F59E0B]" />
              {highlightedTeam === data.champion.name ? 'Clear Path' : 'Trace Champion Road'}
            </button>
          </div>
        )}

        {/* Stage Context Note */}
        {data.stageNote && (
          <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface-2/70 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>{data.stageNote}</span>
          </div>
        )}

        {/* Workspace Mode Tabs (Knockout Roadmap | Current & Upcoming | Qualifiers & Seeding) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-border bg-surface-2/70 p-1">
            <button
              type="button"
              onClick={() => setWorkspaceTab('roadmap')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                workspaceTab === 'roadmap'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Knockout Tree ({data.rounds.length})
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('current')}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                workspaceTab === 'current'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Current &amp; Upcoming ({upcomingCount + recentCount})
            </button>
            {qualifierGroups.length > 0 && (
              <button
                type="button"
                onClick={() => setWorkspaceTab('qualifiers')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  workspaceTab === 'qualifiers'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                Qualifiers ({qualifierGroups.length})
              </button>
            )}
          </div>

          {workspaceTab === 'roadmap' && data.rounds.length > 0 && (
            <div className="inline-flex rounded-xl border border-border bg-surface-2/70 p-1">
              <button
                type="button"
                onClick={() => setLayoutMode('tree')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition ${
                  layoutMode === 'tree'
                    ? 'bg-surface text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" />
                Tree
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('round')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition ${
                  layoutMode === 'round'
                    ? 'bg-surface text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                By Round
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: INTERACTIVE KNOCKOUT ROADMAP */}
        {workspaceTab === 'roadmap' && (
          <div className={`space-y-4 transition-opacity ${loading ? 'opacity-50' : 'opacity-100'}`}>
            {/* Interactive Team Path Filter Bar */}
            {participatingTeams.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-muted-foreground">
                  <span>Tap any club to highlight its full Road to the Final:</span>
                  {highlightedTeam && (
                    <button
                      type="button"
                      onClick={() => setHighlightedTeam('')}
                      className="inline-flex items-center gap-1 font-bold text-primary hover:underline"
                    >
                      <X className="h-3 w-3" />
                      Clear ({highlightedTeam})
                    </button>
                  )}
                </div>
                <HorizontalScroller ariaLabel="Highlight team path" innerClassName="flex items-center gap-1.5 pb-0.5">
                  {participatingTeams.slice(0, 16).map((tm) => {
                    const active = highlightedTeam === tm.name;
                    return (
                      <button
                        key={tm.name}
                        type="button"
                        onClick={() => setHighlightedTeam(active ? '' : tm.name)}
                        className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                          active
                            ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                            : 'border-border/70 bg-surface-2/60 text-foreground hover:border-primary/45'
                        }`}
                      >
                        <TeamCrest
                          name={tm.name}
                          short={tm.short}
                          logo={tm.logo}
                          fallbackLogos={tm.logos}
                          size="xs"
                        />
                        <span>{tm.name}</span>
                      </button>
                    );
                  })}
                </HorizontalScroller>
              </div>
            )}

            {/* Round Stepper (Works for both Tree scroll-jump & Round Focus mode!) */}
            {data.rounds.length > 0 && (
              <HorizontalScroller ariaLabel="Knockout rounds" innerClassName="flex items-center gap-1.5 pb-0.5">
                {data.rounds.map((r, idx) => {
                  const isActiveRound = layoutMode === 'round' && activeRoundIdx === idx;
                  return (
                    <button
                      key={r.name}
                      type="button"
                      onClick={() => {
                        setActiveRoundIdx(idx);
                        if (layoutMode === 'tree' && roundColumnRefs.current[idx]) {
                          roundColumnRefs.current[idx]?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'nearest',
                            inline: 'center',
                          });
                        }
                      }}
                      className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition ${
                        isActiveRound
                          ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                          : 'border-border/70 bg-surface-2 text-muted-foreground hover:border-primary/45 hover:text-foreground'
                      }`}
                    >
                      <span>{r.name}</span>
                      <span className="font-mono text-[10px] opacity-80 tabular-nums">({r.ties.length})</span>
                    </button>
                  );
                })}
              </HorizontalScroller>
            )}

            {data.rounds.length === 0 ? (
              <div className="rounded-2xl border border-border/70 bg-surface-2/50 px-5 py-10 text-center">
                <Trophy className="mx-auto mb-2.5 h-8 w-8 text-amber-600 dark:text-[#F59E0B]" />
                <p className="font-heading text-sm font-extrabold text-foreground">
                  Knockout ties for {data.title} ({data.season}) are upcoming.
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                  Switch to a completed previous season above to inspect the full knockout tree, or open Current &amp; Upcoming to see live standings and scheduled matches.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {seasonOptions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSelectedSeason(String(seasonOptions[1].year))}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground shadow-sm transition hover:opacity-90"
                    >
                      View {seasonOptions[1].label} Knockout Tree
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setWorkspaceTab('current')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border bg-surface px-4 font-heading text-xs font-bold text-foreground transition hover:border-primary/50"
                  >
                    Open Current &amp; Upcoming
                  </button>
                </div>
              </div>
            ) : layoutMode === 'round' ? (
              /* Mobile-Friendly Focused Round View (Zero Horizontal Scrolling!) */
              <div className="space-y-3">
                {(() => {
                  const round = data.rounds[Math.min(activeRoundIdx, data.rounds.length - 1)] || data.rounds[0];
                  const isFinal =
                    /final/i.test(round.name) && !/semi|quarter/i.test(round.name);
                  return (
                    <>
                      <div className="flex items-center justify-between px-1">
                        <h3 className="font-heading text-sm font-extrabold text-foreground">
                          {round.name}
                        </h3>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {round.ties.length} {round.ties.length === 1 ? 'tie' : 'ties'} · Tap expand for leg details
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {round.ties.map((tie) =>
                          renderTieCard(tie, activeRoundIdx, isFinal, false)
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : (
              /* Full Horizontal Interactive Tree Roadmap */
              <HorizontalScroller ariaLabel="Tournament knockout tree">
                <div
                  className="grid gap-5 pb-3 pt-1"
                  style={{
                    minWidth: `${Math.max(300, colCount * 260)}px`,
                    gridTemplateColumns: `repeat(${colCount}, minmax(240px, 1fr))`,
                  }}
                >
                  {data.rounds.map((round, rIdx) => {
                    const isFinal =
                      rIdx === data.rounds.length - 1 &&
                      /final/i.test(round.name) &&
                      !/semi|quarter/i.test(round.name);
                    return (
                      <div
                        key={round.name}
                        ref={(el) => {
                          roundColumnRefs.current[rIdx] = el;
                        }}
                        className="relative flex flex-col"
                      >
                        <div
                          className={`mb-3 rounded-xl border px-3 py-2 text-center font-heading text-xs font-extrabold tracking-wide ${
                            isFinal
                              ? 'border-amber-500/45 bg-amber-500/12 text-amber-700 dark:text-[#F59E0B]'
                              : 'border-border/80 bg-surface-2/80 text-foreground'
                          }`}
                        >
                          {isFinal && <Trophy className="mr-1.5 inline h-3.5 w-3.5" />}
                          {round.name}
                          <span className="ml-1.5 font-mono text-[10px] font-semibold text-muted-foreground tabular-nums">
                            ({round.ties.length})
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col justify-around gap-3.5">
                          {round.ties.map((tie) => renderTieCard(tie, rIdx, isFinal, true))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </HorizontalScroller>
            )}
          </div>
        )}

        {/* TAB 2: CURRENT & UPCOMING SCHEDULE + RECENT RESULTS */}
        {workspaceTab === 'current' && (
          <div className="space-y-5">
            {/* Upcoming / Live Tournament Matches */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="font-heading text-sm font-extrabold text-foreground">
                  Upcoming &amp; Live Fixtures ({data.currentOverview?.seasonLabel || data.season})
                </h3>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {upcomingCount} scheduled
                </span>
              </div>

              {upcomingCount === 0 ? (
                <div className="rounded-xl border border-border/70 bg-surface-2/45 p-5 text-center text-xs text-muted-foreground">
                  No upcoming matches are currently scheduled for {data.title} ({data.currentOverview?.seasonLabel || data.season}). Check recent results below or explore previous seasons above.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {data.currentOverview!.upcomingMatches.map((m) => (
                    <div
                      key={m.id}
                      onClick={m.matchId ? () => navigate(`/matches/${encodeURIComponent(m.matchId!)}`) : undefined}
                      role={m.matchId ? 'button' : undefined}
                      tabIndex={m.matchId ? 0 : undefined}
                      className={`rounded-xl border border-border/75 bg-surface-2/70 p-3 transition hover:border-primary/45 ${
                        m.matchId ? 'cursor-pointer' : ''
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="truncate font-semibold text-foreground">{m.round}</span>
                        <span className="shrink-0 font-mono tabular-nums">
                          {m.status === 'live' ? 'LIVE' : m.date}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-foreground">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <TeamCrest name={m.home} short={m.homeShort} logo={m.homeLogo} fallbackLogos={m.homeLogos} size="xs" />
                          <span className="truncate">{m.home}</span>
                        </div>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                          {m.homeScore !== null && m.awayScore !== null ? `${m.homeScore} – ${m.awayScore}` : 'vs'}
                        </span>
                        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                          <span className="truncate text-right">{m.away}</span>
                          <TeamCrest name={m.away} short={m.awayShort} logo={m.awayLogo} fallbackLogos={m.awayLogos} size="xs" />
                        </div>
                      </div>
                      {m.venue && (
                        <div className="mt-1.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate">{m.venue}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Completed Results */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="font-heading text-sm font-extrabold text-foreground">
                  Recent Completed Results ({data.currentOverview?.seasonLabel || data.season})
                </h3>
                <span className="text-xs text-muted-foreground tabular-nums">{recentCount} results</span>
              </div>

              {recentCount === 0 ? (
                <div className="rounded-xl border border-border/70 bg-surface-2/45 p-5 text-center text-xs text-muted-foreground">
                  No completed results yet for this season. Switch to a previous season above to inspect verified archives.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {data.currentOverview!.recentResults.map((m) => (
                    <div
                      key={m.id}
                      onClick={m.matchId ? () => navigate(`/matches/${encodeURIComponent(m.matchId!)}`) : undefined}
                      role={m.matchId ? 'button' : undefined}
                      tabIndex={m.matchId ? 0 : undefined}
                      className={`rounded-xl border border-border/75 bg-surface-2/60 p-3 transition hover:border-primary/45 ${
                        m.matchId ? 'cursor-pointer' : ''
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="truncate font-semibold">{m.round}</span>
                        <span className="shrink-0 font-mono tabular-nums">{m.date} · FT</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-foreground">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <TeamCrest name={m.home} short={m.homeShort} logo={m.homeLogo} fallbackLogos={m.homeLogos} size="xs" />
                          <span className="truncate">{m.home}</span>
                        </div>
                        <span className="shrink-0 rounded-md bg-surface px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums">
                          {m.homeScore ?? '-'} – {m.awayScore ?? '-'}
                        </span>
                        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                          <span className="truncate text-right">{m.away}</span>
                          <TeamCrest name={m.away} short={m.awayShort} logo={m.awayLogo} fallbackLogos={m.awayLogos} size="xs" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: QUALIFIERS & SEEDING PICTURE (WITH REAL CLUB CRESTS & POINTS) */}
        {workspaceTab === 'qualifiers' && (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {qualifierGroups.map((gs) => (
              <div
                key={gs.group}
                className="rounded-2xl border border-border/70 bg-surface-2/50 p-3.5"
              >
                <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                  <span className="font-heading text-xs font-extrabold text-foreground">
                    {gs.group}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {gs.teamDetails.length} clubs
                  </span>
                </div>
                <div className="divide-y divide-border/40">
                  {gs.teamDetails.map((tm) => (
                    <button
                      key={`${gs.group}-${tm.name}`}
                      type="button"
                      onClick={() => navigate(`/teams/${encodeURIComponent(toTeamSlug(tm.name))}`)}
                      className="flex w-full items-center justify-between gap-2 py-2 text-left text-xs transition hover:text-primary"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-5 text-center font-mono text-[11px] font-bold text-muted-foreground tabular-nums">
                          {tm.position}
                        </span>
                        <TeamCrest
                          name={tm.name}
                          short={tm.short}
                          logo={tm.logo}
                          fallbackLogos={tm.logos}
                          size="xs"
                        />
                        <span className="truncate font-semibold text-foreground">{tm.name}</span>
                      </div>
                      {tm.played > 0 && (
                        <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                          <span>GD {tm.gd > 0 ? `+${tm.gd}` : tm.gd}</span>
                          <span className="font-extrabold text-foreground">{tm.points} pts</span>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
