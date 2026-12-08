import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  Clock,
  ExternalLink,
  Film,
  Newspaper,
  Play,
  TrendingUp,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { MatchHighlightVideo } from '../types';

interface Article {
  id: string;
  title: string;
  summary: string;
  body: string;
  category: string;
  author: string;
  league: string;
  readTimeMin: number;
  imageUrl: string;
  publishedAt: string;
  featured?: boolean;
}

interface TransferItem {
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

export const NewsTransfersPage: React.FC = () => {
  const location = useLocation();
  const isTransfersDefault = location.pathname.startsWith('/transfers');
  const { bookmarkedNewsIds, toggleBookmarkNews } = useApp();

  const [section, setSection] = useState<'news' | 'transfers' | 'highlights'>(
    isTransfersDefault ? 'transfers' : 'news'
  );
  const [newsCategory, setNewsCategory] = useState<string>('All');
  const [transferFilter, setTransferFilter] = useState<string>('All');
  const [articles, setArticles] = useState<Article[]>([]);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [highlights, setHighlights] = useState<MatchHighlightVideo[]>([]);
  const [readingArticle, setReadingArticle] = useState<Article | null>(null);
  const [theaterClip, setTheaterClip] = useState<MatchHighlightVideo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSection(location.pathname.startsWith('/transfers') ? 'transfers' : 'news');
  }, [location.pathname]);

  useEffect(() => {
    fetch('/api/editorial/hub')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setArticles(d.articles || []);
          setTransfers(d.transfers || []);
          setHighlights(d.highlights || []);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredArticles = articles.filter((a) => {
    if (newsCategory === 'All') return true;
    if (newsCategory === 'Bookmarked') return bookmarkedNewsIds.includes(a.id);
    return a.category === newsCategory;
  });

  const filteredTransfers = transfers.filter(
    (t) => transferFilter === 'All' || t.status === transferFilter
  );

  const statusTone = (status: TransferItem['status']) => {
    if (status === 'Done Deal') return 'bg-[#22C55E]/20 text-[#22C55E] border-[#22C55E]/40';
    if (status === 'Confirmed Loan') return 'bg-[#3B82F6]/20 text-[#3B82F6] border-[#3B82F6]/40';
    if (status === 'Contract Extension') return 'bg-purple-500/20 text-purple-300 border-purple-400/40';
    return 'bg-[#F59E0B]/20 text-[#F59E0B] border-[#F59E0B]/40';
  };

  return (
    <div className="space-y-6">
      {/* Header & Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Newspaper className="h-5 w-5 text-primary" />
            <h1 className="font-heading text-2xl font-extrabold">Editorial News, Transfer Centre &amp; Video Hub</h1>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Breaking football journalism, tactical analysis, live transfer deals &amp; official match highlights.
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl bg-surface p-1">
          {(
            [
              { id: 'news', label: `Editorial (${articles.length})` },
              { id: 'transfers', label: `Transfer Centre (${transfers.length})` },
              { id: 'highlights', label: `Video Highlights (${highlights.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
                section === tab.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading && <div className="bento-tile h-64 animate-pulse" />}

      {/* EDITORIAL NEWS */}
      {!loading && section === 'news' && (
        <div className="space-y-5">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {['All', 'Breaking', 'Tactical Analysis', 'Match Report', 'Exclusive', 'Transfers', 'Bookmarked'].map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setNewsCategory(cat)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold ${
                    newsCategory === cat ? 'bg-primary text-primary-foreground' : 'bg-surface text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {cat}
                </button>
              )
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredArticles.map((art) => {
              const saved = bookmarkedNewsIds.includes(art.id);
              return (
                <article
                  key={art.id}
                  className="bento-tile flex flex-col justify-between overflow-hidden transition hover:border-primary/50"
                >
                  <div>
                    <div className="relative aspect-[16/9] w-full overflow-hidden bg-surface-2">
                      <img
                        src={art.imageUrl}
                        alt={art.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-3 top-3 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#22C55E] backdrop-blur">
                        {art.category}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleBookmarkNews(art.id)}
                        aria-label="Bookmark article"
                        className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg bg-black/70 text-white backdrop-blur hover:text-primary"
                      >
                        <Bookmark className={`h-4 w-4 ${saved ? 'fill-primary text-primary' : ''}`} />
                      </button>
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="font-semibold text-primary">{art.league}</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3 w-3" /> {art.readTimeMin} min read
                        </span>
                      </div>
                      <h2 className="mt-1.5 font-heading text-base font-extrabold leading-snug">{art.title}</h2>
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{art.summary}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-border/60 px-4 py-3 text-xs">
                    <span className="text-[11px] text-muted-foreground">{art.author}</span>
                    <button
                      type="button"
                      onClick={() => setReadingArticle(art)}
                      className="font-bold text-primary hover:underline"
                    >
                      Read Full Story →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* LIVE TRANSFER WINDOW TRACKER */}
      {!loading && section === 'transfers' && (
        <div className="space-y-4">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {['All', 'Done Deal', 'Confirmed Loan', 'Hot Rumour', 'Contract Extension'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setTransferFilter(st)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  transferFilter === st ? 'bg-primary text-primary-foreground' : 'bg-surface text-muted-foreground'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredTransfers.map((tr) => (
              <div key={tr.id} className="bento-tile space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-heading text-base font-extrabold">{tr.playerName}</h3>
                      <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] font-bold text-muted-foreground">
                        {tr.position} · {tr.age}y
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {tr.nationality} · {tr.league}
                    </p>
                  </div>
                  <span className={`rounded-lg border px-2.5 py-1 text-[10px] font-extrabold uppercase ${statusTone(tr.status)}`}>
                    {tr.status}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-2.5 text-xs">
                  <span className="font-bold">{tr.fromClub}</span>
                  <ArrowRight className="h-4 w-4 text-primary" />
                  <span className="font-bold text-primary">{tr.toClub}</span>
                  <span className="rounded-md bg-background px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums">
                    {tr.fee}
                  </span>
                </div>

                {tr.status === 'Hot Rumour' && tr.probability && (
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between font-bold">
                      <span className="inline-flex items-center gap-1 text-[#F59E0B]">
                        <TrendingUp className="h-3.5 w-3.5" /> Deal Probability
                      </span>
                      <span className="font-mono tabular-nums">{tr.probability}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full bg-[#F59E0B]" style={{ width: `${tr.probability}%` }} />
                    </div>
                  </div>
                )}

                <p className="text-xs text-muted-foreground">{tr.note}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIDEO HIGHLIGHTS THEATER */}
      {!loading && section === 'highlights' && (
        <div className="bento-tile space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-primary" />
              <h2 className="font-heading text-base font-extrabold">Match Highlights Theater</h2>
            </div>
            <span className="text-xs text-muted-foreground">Click any clip to launch Theater View</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {highlights.map((hl, idx) => (
              <div
                key={`${hl.title}-${idx}`}
                className="group overflow-hidden rounded-xl border border-border/70 bg-surface-2 transition hover:border-primary/50"
              >
                <button
                  type="button"
                  onClick={() => setTheaterClip(hl)}
                  className="relative block aspect-video w-full overflow-hidden bg-black/50 text-left"
                >
                  {hl.thumbnail && (
                    <img
                      src={hl.thumbnail}
                      alt={hl.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  <span className="absolute inset-0 grid place-items-center bg-black/35">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg">
                      <Play className="h-5 w-5 fill-current" />
                    </span>
                  </span>
                </button>
                <div className="flex items-center justify-between p-3">
                  <div className="min-w-0">
                    <div className="truncate font-heading text-xs font-extrabold">{hl.title}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{hl.competition}</div>
                  </div>
                  <a
                    href={hl.matchviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-2 shrink-0 text-primary hover:underline"
                    aria-label="Open source video"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full Article Reader Modal */}
      {readingArticle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setReadingArticle(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#111827] text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/8] w-full bg-black">
              <img
                src={readingArticle.imageUrl}
                alt={readingArticle.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setReadingArticle(null)}
                className="absolute right-3 top-3 rounded-lg bg-black/75 p-2 text-white hover:bg-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-6">
              <div className="flex items-center gap-2 text-xs font-bold text-[#22C55E]">
                <span>{readingArticle.category}</span>
                <span>·</span>
                <span>{readingArticle.league}</span>
                <span>·</span>
                <span>{readingArticle.readTimeMin} min read</span>
              </div>
              <h2 className="font-heading text-2xl font-extrabold leading-tight">{readingArticle.title}</h2>
              <p className="text-xs text-slate-400">By {readingArticle.author}</p>
              <p className="text-sm font-semibold leading-relaxed text-slate-200">{readingArticle.summary}</p>
              <p className="text-sm leading-relaxed text-slate-300">{readingArticle.body}</p>
            </div>
          </div>
        </div>
      )}

      {/* Video Highlights Theater Modal */}
      {theaterClip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setTheaterClip(null)}
        >
          <div
            className="w-full max-w-3xl overflow-hidden rounded-2xl border border-white/15 bg-[#0B1220] text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="min-w-0">
                <h3 className="truncate font-heading text-sm font-extrabold">{theaterClip.title}</h3>
                <p className="text-[11px] text-slate-400">{theaterClip.competition}</p>
              </div>
              <button
                type="button"
                onClick={() => setTheaterClip(null)}
                className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="relative aspect-video w-full bg-black">
              {theaterClip.thumbnail && (
                <img
                  src={theaterClip.thumbnail}
                  alt={theaterClip.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover opacity-50"
                />
              )}
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="max-w-md text-xs text-slate-200">
                  Official match highlight feed provided via ScoreBat Video API.
                </p>
                <a
                  href={theaterClip.matchviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#22C55E] px-5 text-xs font-extrabold text-[#052e16]"
                >
                  <Play className="h-4 w-4 fill-current" /> Watch Official Highlight Clip
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
