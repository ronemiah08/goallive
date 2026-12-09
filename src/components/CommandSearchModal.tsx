import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  Clock,
  Globe,
  Play,
  Radio,
  Search,
  Shield,
  Sparkles,
  Trophy,
  Tv,
  User,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTvPlayer } from '../context/TvPlayerContext';
import type { LeagueItem, MatchItem, TvChannel } from '../types';
import { formatKickoffTime, formatMatchDate, getChannelMonogram, isLiveMatch } from '../utils';
import { FootballBallIcon, FootballLoader } from './GlobalLoader';
import { HorizontalScroller } from './HorizontalScroller';
import { TeamCrest } from './TeamCrest';

interface SearchTeamItem {
  id: string;
  name: string;
  short: string;
  logo?: string;
  color?: string;
  country?: string;
  country_flag?: string;
  league_name?: string;
  league_slug?: string;
  liveCount?: number;
  matchCount?: number;
}

interface SearchPlayerItem {
  id: string;
  name: string;
  photo?: string;
  team?: string;
  team_name?: string;
  team_logo?: string;
  league?: string;
  position?: string;
  nationality?: string;
  nationality_flag?: string;
  goals?: number;
  assists?: number;
  number?: string | number;
}

interface SearchMatchItem extends MatchItem {
  league_logo?: string;
  league_flag?: string;
}

interface SearchResponse {
  query?: string;
  trending?: boolean;
  matches: SearchMatchItem[];
  teams: SearchTeamItem[];
  players: SearchPlayerItem[];
  leagues: LeagueItem[];
  channels: TvChannel[];
  totals?: {
    matches: number;
    teams: number;
    players: number;
    leagues: number;
    channels: number;
  };
  syncedAt?: string;
}

type SearchTab = 'all' | 'matches' | 'teams' | 'players' | 'leagues' | 'channels';

const QUICK_PILLS = ['A', 'Arsenal', 'Real Madrid', 'Barcelona', 'Messi', 'Premier League', 'Champions League', 'Sky Sports'];
const RECENT_KEY = 'goallive:recentSearches';

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readRecentSearches();
  const next = [clean, ...readRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota
  }
  return next;
}

function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q || !text) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-primary/25 px-0.5 text-primary">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({ open, onClose }) => {
  const { timezone, liveMatchesById } = useApp();
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('all');
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();
  const { playChannel } = useTvPlayer();

  useEffect(() => {
    if (!open) return;
    setActiveTab('all');
    const t = window.setTimeout(() => inputRef.current?.focus(), 45);
    return () => window.clearTimeout(t);
  }, [open]);

  // Real-time search from 1st character + auto-refresh every 12s while open
  useEffect(() => {
    if (!open) return;
    let active = true;
    const ctrl = new AbortController();

    const runSearch = async (showSpinner: boolean) => {
      if (showSpinner) setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`, {
          signal: ctrl.signal,
        });
        if (res.ok && active) {
          setResults(await res.json());
        }
      } catch {
        // Ignore abort / transient error
      } finally {
        if (active && showSpinner) setLoading(false);
      }
    };

    const debounce = window.setTimeout(() => void runSearch(true), query.trim() ? 105 : 20);
    const liveRefresh = window.setInterval(() => void runSearch(false), 12_000);

    return () => {
      active = false;
      window.clearTimeout(debounce);
      window.clearInterval(liveRefresh);
      ctrl.abort();
    };
  }, [open, query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const mergedMatches = useMemo(() => {
    return (results?.matches || []).map((m) =>
      liveMatchesById[m.id] ? { ...m, ...liveMatchesById[m.id] } : m
    );
  }, [results?.matches, liveMatchesById]);

  if (!open) return null;

  const trimmed = query.trim();
  const teams = results?.teams || [];
  const players = results?.players || [];
  const leagues = results?.leagues || [];
  const channels = results?.channels || [];
  const totalCount = mergedMatches.length + teams.length + players.length + leagues.length + channels.length;

  const go = (path: string, recordTerm?: string) => {
    if (recordTerm || trimmed) {
      setRecentSearches(saveRecentSearch(recordTerm || trimmed));
    }
    onClose();
    navigate(path);
  };

  const tabs: Array<{ id: SearchTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'all', label: 'All', count: totalCount, icon: Sparkles },
    { id: 'teams', label: 'Clubs', count: teams.length, icon: Shield },
    { id: 'players', label: 'Players', count: players.length, icon: Users },
    { id: 'matches', label: 'Matches', count: mergedMatches.length, icon: Calendar },
    { id: 'leagues', label: 'Leagues', count: leagues.length, icon: Trophy },
    { id: 'channels', label: 'Live TV', count: channels.length, icon: Tv },
  ];

  const showTeams = activeTab === 'all' || activeTab === 'teams';
  const showPlayers = activeTab === 'all' || activeTab === 'players';
  const showMatches = activeTab === 'all' || activeTab === 'matches';
  const showLeagues = activeTab === 'all' || activeTab === 'leagues';
  const showChannels = activeTab === 'all' || activeTab === 'channels';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-md sm:items-start sm:px-4 sm:pt-12 md:pt-16"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Advanced Real-Time Football Search"
    >
      <div
        className="safe-pb flex h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#0F172A] text-white shadow-2xl sm:h-auto sm:max-h-[84dvh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Handle */}
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden="true" />

        {/* Advanced Real-Time Search Header */}
        <div className="border-b border-white/10 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2.5">
            {loading ? (
              <FootballBallIcon className="h-5 w-5 shrink-0" />
            ) : (
              <Search className="h-5 w-5 shrink-0 text-[#22C55E]" />
            )}
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type even 1 letter (e.g. A, Messi, Arsenal, LaLiga, Sky)..."
              className="w-full bg-transparent text-sm font-medium text-white placeholder:text-slate-400 focus:outline-none sm:text-base"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search query"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-slate-300 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <kbd className="hidden rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 sm:inline">
              ESC
            </kbd>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:border-white/25 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Category Tabs with Live Result Counters */}
          <div className="mt-3">
            <HorizontalScroller ariaLabel="Search categories" showArrows={false} innerClassName="flex items-center gap-1.5 pb-0.5">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-bold transition ${
                      active
                        ? 'bg-[#22C55E] text-[#05100A]'
                        : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                    <span
                      className={`rounded px-1 py-0.5 font-mono text-[10px] tabular-nums ${
                        active ? 'bg-black/20 text-[#05100A]' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </HorizontalScroller>
          </div>
        </div>

        {/* Real-Time Results Stream */}
        <div className="scroll-touch flex-1 space-y-5 overflow-y-auto px-4 py-4 text-xs sm:px-5">
          {/* Quick Chips & Recent Searches when empty */}
          {!trimmed && (
            <div className="space-y-2.5">
              {recentSearches.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Clock className="h-3 w-3" />
                    Recent:
                  </span>
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => setQuery(term)}
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-[#22C55E]/60 hover:text-[#22C55E]"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Quick try:</span>
                {QUICK_PILLS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setQuery(chip)}
                    className="rounded-lg border border-[#22C55E]/25 bg-[#22C55E]/10 px-2.5 py-1 text-[11px] font-bold text-[#22C55E] transition hover:bg-[#22C55E] hover:text-[#05100A]"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading && !results ? (
            <div className="py-10">
              <FootballLoader size="md" label="Searching live clubs, players & matches..." />
            </div>
          ) : totalCount === 0 && trimmed ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
              <p className="font-heading text-sm font-bold text-white">No live matches, clubs or players found for &ldquo;{trimmed}&rdquo;</p>
              <p className="mt-1 text-xs text-slate-400">
                Try another letter, club name, player surname, country, or TV broadcaster.
              </p>
            </div>
          ) : (
            <>
              {/* Header indicator for Trending vs Live Query */}
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Radio className="h-3.5 w-3.5 text-[#22C55E]" />
                  {trimmed
                    ? `Real-time results for "${trimmed}" (${totalCount} found)`
                    : 'Trending Live Now — Clubs, Players, Matches & TV'}
                </span>
                {loading && (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#22C55E]">
                    <FootballBallIcon className="h-3.5 w-3.5" />
                    Updating...
                  </span>
                )}
              </div>

              {/* 1. CLUBS / TEAMS WITH REAL OFFICIAL LOGOS & FLAGS */}
              {showTeams && teams.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                      <Shield className="h-3.5 w-3.5 text-[#22C55E]" />
                      Clubs &amp; Teams ({teams.length})
                    </div>
                    {activeTab === 'all' && teams.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('teams')}
                        className="text-[11px] font-bold text-[#22C55E] hover:underline"
                      >
                        See all {teams.length} →
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {(activeTab === 'all' ? teams.slice(0, 6) : teams).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => go(`/teams/${encodeURIComponent(t.id)}`, t.name)}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-white/5 bg-white/[0.04] px-3 py-2.5 text-left transition hover:border-[#22C55E]/50 hover:bg-[#1E293B]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <TeamCrest name={t.name} short={t.short} logo={t.logo} color={t.color} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate font-heading text-xs font-extrabold text-white">
                              {highlightMatch(t.name, trimmed)}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                              {t.country_flag && (
                                <img
                                  src={t.country_flag}
                                  alt={t.country || ''}
                                  referrerPolicy="no-referrer"
                                  className="h-2.5 w-3.5 shrink-0 rounded-[2px] object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              )}
                              <span className="truncate">{t.league_name || t.country || 'Football Club'}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {(t.liveCount || 0) > 0 && (
                            <span className="rounded bg-[#EF4444]/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#EF4444]">
                              LIVE
                            </span>
                          )}
                          <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* 2. PLAYERS WITH REAL HEADSHOT PHOTOS + CLUB LOGO + NATIONALITY FLAG */}
              {showPlayers && players.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                      <Users className="h-3.5 w-3.5 text-[#3B82F6]" />
                      Players ({players.length})
                    </div>
                    {activeTab === 'all' && players.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('players')}
                        className="text-[11px] font-bold text-[#3B82F6] hover:underline"
                      >
                        See all {players.length} →
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {(activeTab === 'all' ? players.slice(0, 6) : players).map((p) => {
                      const clubName = p.team_name || p.team || '';
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => go(`/players/${encodeURIComponent(p.id)}`, p.name)}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-white/5 bg-white/[0.04] px-3 py-2 text-left transition hover:border-[#3B82F6]/50 hover:bg-[#1E293B]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-white/15 bg-slate-800">
                              {p.photo ? (
                                <img
                                  src={p.photo}
                                  alt={p.name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover object-top"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              ) : (
                                <div className="grid h-full w-full place-items-center text-slate-400">
                                  <User className="h-4 w-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-heading text-xs font-extrabold text-white">
                                  {highlightMatch(p.name, trimmed)}
                                </span>
                                {p.nationality_flag && (
                                  <img
                                    src={p.nationality_flag}
                                    alt={p.nationality || ''}
                                    referrerPolicy="no-referrer"
                                    className="h-2.5 w-3.5 shrink-0 rounded-[2px] object-cover"
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                    }}
                                  />
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                                {p.team_logo && (
                                  <img
                                    src={p.team_logo}
                                    alt={clubName}
                                    referrerPolicy="no-referrer"
                                    className="h-3.5 w-3.5 shrink-0 object-contain"
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                    }}
                                  />
                                )}
                                <span className="truncate">
                                  {clubName || p.league || 'Pro Player'}
                                  {p.position ? ` · ${p.position}` : ''}
                                </span>
                              </div>
                            </div>
                          </div>
                          {(p.goals || 0) > 0 ? (
                            <span className="shrink-0 rounded-md bg-[#22C55E]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#22C55E] tabular-nums">
                              {p.goals}G
                            </span>
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 3. REAL-TIME LIVE & UPCOMING MATCHES WITH CLUB CRESTS */}
              {showMatches && mergedMatches.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                      <Calendar className="h-3.5 w-3.5 text-[#22C55E]" />
                      Real-Time Matches ({mergedMatches.length})
                    </div>
                    {activeTab === 'all' && mergedMatches.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('matches')}
                        className="text-[11px] font-bold text-[#22C55E] hover:underline"
                      >
                        See all {mergedMatches.length} →
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {(activeTab === 'all' ? mergedMatches.slice(0, 5) : mergedMatches).map((m) => {
                      const live = isLiveMatch(m.status_short, m.status);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => go(`/matches/${m.id}`, `${m.home_name} vs ${m.away_name}`)}
                          className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition hover:bg-[#1E293B] ${
                            live ? 'border-[#EF4444]/40 bg-[#EF4444]/[0.06]' : 'border-white/5 bg-white/[0.04]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                              {m.league_logo && (
                                <img
                                  src={m.league_logo}
                                  alt={m.league_name}
                                  referrerPolicy="no-referrer"
                                  className="h-3.5 w-3.5 shrink-0 object-contain"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              )}
                              <span className="truncate font-semibold">{m.league_name}</span>
                              {m.venue && <span className="hidden truncate sm:inline">· {m.venue}</span>}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 font-heading text-xs font-extrabold text-white">
                              <span className="inline-flex items-center gap-1.5">
                                <TeamCrest name={m.home_name} short={m.home_short} logo={m.home_logo} color={m.home_color} size="xs" />
                                <span className="truncate">{highlightMatch(m.home_name, trimmed)}</span>
                              </span>
                              <span className="text-[10px] font-semibold text-slate-500">vs</span>
                              <span className="inline-flex items-center gap-1.5">
                                <TeamCrest name={m.away_name} short={m.away_short} logo={m.away_logo} color={m.away_color} size="xs" />
                                <span className="truncate">{highlightMatch(m.away_name, trimmed)}</span>
                              </span>
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            {live ? (
                              <div className="flex flex-col items-end">
                                <span className="rounded-md bg-[#EF4444]/20 px-2 py-0.5 font-mono text-xs font-extrabold text-[#EF4444] tabular-nums">
                                  {m.home_score ?? 0} - {m.away_score ?? 0}
                                </span>
                                <span className="mt-0.5 font-mono text-[10px] font-bold text-[#EF4444] tabular-nums">
                                  {m.minute ? `${m.minute}' LIVE` : m.status_short || 'LIVE'}
                                </span>
                              </div>
                            ) : m.home_score !== null && m.away_score !== null ? (
                              <div className="flex flex-col items-end">
                                <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-xs font-extrabold text-white tabular-nums">
                                  {m.home_score} - {m.away_score}
                                </span>
                                <span className="mt-0.5 text-[10px] font-semibold text-slate-400">
                                  {m.status_short || 'FT'}
                                </span>
                              </div>
                            ) : (
                              <div className="flex flex-col items-end">
                                <span className="font-mono text-xs font-extrabold text-[#22C55E] tabular-nums">
                                  {formatKickoffTime(m.kickoff, timezone)}
                                </span>
                                <span className="text-[10px] text-slate-400">{formatMatchDate(m.kickoff, timezone)}</span>
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 4. LEAGUES & COMPETITIONS WITH REAL LOGOS & COUNTRY FLAGS */}
              {showLeagues && leagues.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                      <Trophy className="h-3.5 w-3.5 text-amber-400" />
                      Leagues &amp; Competitions ({leagues.length})
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {(activeTab === 'all' ? leagues.slice(0, 6) : leagues).map((lg) => (
                      <button
                        key={lg.slug}
                        type="button"
                        onClick={() => go(`/leagues/${lg.slug}`, lg.name)}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-white/5 bg-white/[0.04] px-3 py-2 text-left transition hover:border-amber-400/50 hover:bg-[#1E293B]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/5 p-1">
                            {lg.logo ? (
                              <img
                                src={lg.logo}
                                alt={lg.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-contain"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                              />
                            ) : (
                              <Globe className="h-4 w-4 text-amber-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-heading text-xs font-extrabold text-white">
                              {highlightMatch(lg.name, trimmed)}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                              {lg.flag && (
                                <img
                                  src={lg.flag}
                                  alt={lg.country}
                                  referrerPolicy="no-referrer"
                                  className="h-2.5 w-3.5 shrink-0 rounded-[2px] object-cover"
                                />
                              )}
                              <span className="truncate">{lg.country}</span>
                            </div>
                          </div>
                        </div>
                        {(lg.liveCount || 0) > 0 ? (
                          <span className="rounded bg-[#EF4444]/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#EF4444] tabular-nums">
                            {lg.liveCount} LIVE
                          </span>
                        ) : (
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">{lg.matchCount || 0}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* 5. LIVE TV CHANNELS WITH LOGOS */}
              {showChannels && channels.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                      <Tv className="h-3.5 w-3.5 text-[#3B82F6]" />
                      Live TV Channels ({channels.length})
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {(activeTab === 'all' ? channels.slice(0, 6) : channels).map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          playChannel(ch);
                          go(`/tv/channel/${ch.id}`, ch.name);
                        }}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-white/5 bg-white/[0.04] px-3 py-2 text-left transition hover:border-[#3B82F6]/50 hover:bg-[#1E293B]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/10 p-1">
                            {ch.logo ? (
                              <img
                                src={ch.logo}
                                alt={ch.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-contain"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                }}
                              />
                            ) : (
                              <span className="font-heading text-[10px] font-extrabold text-[#3B82F6]">
                                {getChannelMonogram(ch.name)}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-white">
                              {highlightMatch(ch.name.replace(' p13', ''), trimmed)}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">
                              {ch.category} {ch.is_uhd ? '· 4K UHD' : ''}
                            </div>
                          </div>
                        </div>
                        <Play className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer Quick Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0B1220] px-4 py-2.5 text-[11px] text-slate-400 sm:px-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={() => go('/teams')} className="font-semibold hover:text-[#22C55E]">
              All Clubs
            </button>
            <span>·</span>
            <button type="button" onClick={() => go('/players')} className="font-semibold hover:text-[#22C55E]">
              All Players
            </button>
            <span>·</span>
            <button type="button" onClick={() => go('/tv')} className="font-semibold hover:text-[#22C55E]">
              Live TV
            </button>
          </div>
          <button
            type="button"
            onClick={() => go(`/search?q=${encodeURIComponent(trimmed)}`)}
            className="inline-flex items-center gap-1 font-bold text-[#22C55E] hover:underline"
          >
            Open Full Search
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
