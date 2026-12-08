import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Newspaper,
  Search,
  Trophy,
  Tv,
  Users,
  X,
} from 'lucide-react';
import type { LeagueItem, MatchItem, TvChannel } from '../types';
import { useTvPlayer } from '../context/TvPlayerContext';

interface SearchResponse {
  matches: MatchItem[];
  teams: Array<{ id: string; name: string; short: string; league_name?: string }>;
  players: Array<{ id: string; name: string; team_name?: string; position?: string }>;
  leagues: LeagueItem[];
  articles?: Array<{ id: string; title: string; category: string; league: string }>;
  channels?: TvChannel[];
}

interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({ open, onClose }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();
  const { playChannel } = useTvPlayer();

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`, {
          signal: ctrl.signal,
        });
        if (res.ok) {
          setResults(await res.json());
        }
      } catch {
        // Abort or network error
      } finally {
        setLoading(false);
      }
    }, 140);
    return () => {
      window.clearTimeout(timer);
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

  if (!open) return null;

  const go = (path: string) => {
    onClose();
    navigate(path);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-3 pt-16 backdrop-blur-sm sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#111827] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
          <Search className="h-5 w-5 shrink-0 text-[#22C55E]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Matches, Teams, Players, Venues, TV Channels, News..."
            className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="hidden rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 sm:inline">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command search"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto p-4 text-xs">
          {loading && !results && (
            <div className="py-8 text-center text-slate-400">Searching live football &amp; TV index...</div>
          )}

          {results && (
            <>
              {results.matches?.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Calendar className="h-3.5 w-3.5 text-[#22C55E]" />
                    Matches &amp; Venues ({results.matches.length})
                  </div>
                  <div className="space-y-1">
                    {results.matches.slice(0, 5).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => go(`/matches/${m.id}`)}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-[#1E293B]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-heading font-bold text-white">
                            {m.home_name} vs {m.away_name}
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {m.league_name} {m.venue ? `· ${m.venue}` : ''} {m.referee ? `· Ref: ${m.referee}` : ''}
                          </div>
                        </div>
                        <span className="ml-3 shrink-0 rounded-md bg-white/10 px-2 py-0.5 font-mono font-bold tabular-nums text-[#22C55E]">
                          {m.home_score !== null ? `${m.home_score}-${m.away_score}` : m.status_short}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.channels && results.channels.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Tv className="h-3.5 w-3.5 text-[#3B82F6]" />
                    Live TV Channels ({results.channels.length})
                  </div>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {results.channels.slice(0, 6).map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          playChannel(ch);
                          go(`/tv/channel/${ch.id}`);
                        }}
                        className="flex items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-[#1E293B]"
                      >
                        <span className="truncate font-semibold text-white">{ch.name}</span>
                        <span className="ml-2 shrink-0 text-[10px] font-bold text-[#3B82F6]">
                          {ch.is_uhd ? '4K' : ch.category}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(results.teams?.length > 0 || results.players?.length > 0) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {results.teams?.length > 0 && (
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Users className="h-3.5 w-3.5 text-[#F59E0B]" />
                        Clubs
                      </div>
                      <div className="space-y-1">
                        {results.teams.slice(0, 4).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => go(`/teams/${encodeURIComponent(t.id)}`)}
                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-[#1E293B]"
                          >
                            <span className="truncate font-semibold text-white">{t.name}</span>
                            <span className="text-[10px] text-slate-400">{t.short}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {results.players?.length > 0 && (
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <Trophy className="h-3.5 w-3.5 text-[#22C55E]" />
                        Players
                      </div>
                      <div className="space-y-1">
                        {results.players.slice(0, 4).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => go(`/players/${encodeURIComponent(p.id)}`)}
                            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-[#1E293B]"
                          >
                            <span className="truncate font-semibold text-white">{p.name}</span>
                            <span className="text-[10px] text-slate-400">{p.team_name || p.position}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {results.articles && results.articles.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Newspaper className="h-3.5 w-3.5 text-[#22C55E]" />
                    Editorial &amp; Transfers
                  </div>
                  <div className="space-y-1">
                    {results.articles.slice(0, 3).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => go('/news')}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-[#1E293B]"
                      >
                        <span className="truncate font-semibold text-white">{a.title}</span>
                        <span className="ml-2 shrink-0 text-[10px] font-bold text-slate-400">{a.category}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0B1220] px-4 py-2.5 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => go('/multi-match')} className="hover:text-[#22C55E]">
              Multi-Match Tracker
            </button>
            <span>·</span>
            <button type="button" onClick={() => go('/compare')} className="hover:text-[#22C55E]">
              Player Compare Radar
            </button>
            <span>·</span>
            <button type="button" onClick={() => go('/transfers')} className="hover:text-[#22C55E]">
              Transfer Centre
            </button>
            <span>·</span>
            <button type="button" onClick={() => go('/tv')} className="hover:text-[#22C55E]">
              Live TV &amp; EPG
            </button>
          </div>
          <button type="button" onClick={() => go(`/search?q=${encodeURIComponent(query)}`)} className="font-semibold text-[#3B82F6] hover:underline">
            Full Search Page →
          </button>
        </div>
      </div>
    </div>
  );
};
