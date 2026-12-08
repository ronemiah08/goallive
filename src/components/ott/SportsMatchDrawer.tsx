import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Eye, EyeOff, MessageCircle, Radio, Send, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { MatchItem } from '../../types';

interface WatchPartyMessage {
  id: string;
  author: string;
  text: string;
  reaction?: string;
  timestamp: string;
}

interface SportsMatchDrawerProps {
  channelId: string;
  channelName: string;
}

export const SportsMatchDrawer: React.FC<SportsMatchDrawerProps> = ({ channelId, channelName }) => {
  const { account, liveMatchesById, spoilerFree, toggleSpoilerFree } = useApp();
  const [tab, setTab] = useState<'stats' | 'chat'>('chat');
  const [messages, setMessages] = useState<WatchPartyMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [floatingEmojis, setFloatingEmojis] = useState<Array<{ id: number; emoji: string; left: number }>>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  const liveMatches = Object.values(liveMatchesById);
  const featuredLive: MatchItem | null = liveMatches[0] || null;

  useEffect(() => {
    if (!channelId) return;
    fetch(`/api/tv/watch-party/${encodeURIComponent(channelId)}`)
      .then((r) => (r.ok ? r.json() : { messages: [] }))
      .then((d) => setMessages(d.messages || []))
      .catch(() => {});
  }, [channelId]);

  const spawnEmoji = (emoji: string) => {
    const id = Date.now() + Math.random();
    const left = 15 + Math.floor(Math.random() * 70);
    setFloatingEmojis((prev) => [...prev, { id, emoji, left }]);
    window.setTimeout(() => {
      setFloatingEmojis((prev) => prev.filter((x) => x.id !== id));
    }, 1400);
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    const res = await fetch(`/api/tv/watch-party/${encodeURIComponent(channelId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author: account.signedIn ? account.name : 'GoalLive Fan', text }),
    });
    if (res.ok) {
      const d = await res.json();
      if (Array.isArray(d.messages)) setMessages(d.messages);
    }
  };

  const sendReaction = async (emoji: string) => {
    spawnEmoji(emoji);
    await fetch(`/api/tv/watch-party/${encodeURIComponent(channelId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        author: account.signedIn ? account.name : 'Fan',
        text: `Reacted ${emoji}`,
        reaction: emoji,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.messages)) setMessages(d.messages);
      })
      .catch(() => {});
  };

  const copyWatchPartyLink = () => {
    const url = `${window.location.origin}/tv/channel/${encodeURIComponent(channelId)}?party=live`;
    void navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="bento-tile relative flex h-full min-h-[420px] flex-col justify-between overflow-hidden p-4">
      {/* Floating Emoji Reaction Stream */}
      <div className="pointer-events-none absolute inset-x-0 bottom-20 top-12 z-20 overflow-hidden">
        {floatingEmojis.map((em) => (
          <span
            key={em.id}
            style={{ left: `${em.left}%` }}
            className="absolute bottom-2 animate-bounce text-2xl drop-shadow-lg"
          >
            {em.emoji}
          </span>
        ))}
      </div>

      {/* Header & Tabs */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Users className="h-4 w-4 text-[#22C55E]" />
            <h3 className="font-heading text-sm font-extrabold">Live Companion &amp; Watch Party</h3>
          </div>
          <button
            type="button"
            onClick={toggleSpoilerFree}
            title="Toggle Spoiler-Free Score Masking"
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
              spoilerFree ? 'bg-[#F59E0B]/20 text-[#F59E0B]' : 'bg-surface-2 text-muted-foreground'
            }`}
          >
            {spoilerFree ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {spoilerFree ? 'Spoiler-Free' : 'Scores ON'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-1 gap-1 rounded-xl bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${
                tab === 'chat' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              <MessageCircle className="mr-1 inline h-3.5 w-3.5" />
              Watch Party
            </button>
            <button
              type="button"
              onClick={() => setTab('stats')}
              className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${
                tab === 'stats' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              <Radio className="mr-1 inline h-3.5 w-3.5" />
              Live Match
            </button>
          </div>
          <button
            type="button"
            onClick={copyWatchPartyLink}
            title="Copy Synchronized Watch Party Invite Link"
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-border bg-surface-2 px-2.5 text-[11px] font-bold hover:border-primary/50"
          >
            {copiedLink ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedLink ? 'Copied' : 'Invite'}
          </button>
        </div>
      </div>

      {/* Body */}
      {tab === 'chat' ? (
        <div className="mt-3 flex flex-1 flex-col justify-between gap-3">
          <div className="max-h-[260px] flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
            <div className="rounded-lg bg-[#3B82F6]/10 px-2.5 py-1.5 text-[10px] font-semibold text-[#3B82F6]">
              Synced Watch Party Room · {channelName}
            </div>
            {messages.map((m) => (
              <div key={m.id} className="rounded-xl bg-surface-2 px-3 py-2">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-extrabold text-primary">{m.author}</span>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="mt-0.5 leading-snug text-foreground">{m.text}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            {/* Emoji Burst Bar */}
            <div className="flex items-center justify-between gap-1 rounded-xl bg-surface-2 p-1.5">
              {['⚽', '🔥', '😱', '🏆', '👏'].map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => void sendReaction(em)}
                  className="flex-1 rounded-lg py-1 text-base transition hover:scale-110 hover:bg-background"
                >
                  {em}
                </button>
              ))}
            </div>

            <form onSubmit={sendMessage} className="flex items-center gap-1.5">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Chat with live fans..."
                className="min-h-[38px] flex-1 rounded-xl border border-border bg-surface-2 px-3 text-xs focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Send Watch Party message"
                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex-1 space-y-3 overflow-y-auto text-xs">
          {featuredLive ? (
            <>
              <div className="rounded-xl border border-border/70 bg-surface-2 p-3 text-center">
                <div className="text-[10px] font-bold uppercase text-primary">{featuredLive.league_name}</div>
                <div className="mt-1.5 flex items-center justify-between font-heading text-sm font-extrabold">
                  <span>{featuredLive.home_short}</span>
                  <span className="rounded bg-background px-3 py-1 font-mono text-base tabular-nums text-[#22C55E]">
                    {spoilerFree ? '•• : ••' : `${featuredLive.home_score ?? 0} : ${featuredLive.away_score ?? 0}`}
                  </span>
                  <span>{featuredLive.away_short}</span>
                </div>
                <Link
                  to={`/matches/${featuredLive.id}`}
                  className="mt-2 inline-block text-[11px] font-bold text-[#3B82F6] hover:underline"
                >
                  Open Full 8-Tab Tactical Center →
                </Link>
              </div>

              {liveMatches.slice(0, 5).map((m) => (
                <Link
                  key={m.id}
                  to={`/matches/${m.id}`}
                  className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 hover:border hover:border-primary/40"
                >
                  <span className="truncate font-semibold">
                    {m.home_short} vs {m.away_short}
                  </span>
                  <span className="font-mono font-extrabold text-primary tabular-nums">
                    {spoilerFree ? '••' : `${m.home_score ?? 0}-${m.away_score ?? 0}`} ({m.minute ?? 0}&apos;)
                  </span>
                </Link>
              ))}
            </>
          ) : (
            <p className="rounded-xl bg-surface-2 p-4 text-center text-muted-foreground">
              Live match telemetry syncs automatically when kick-offs are in progress.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
