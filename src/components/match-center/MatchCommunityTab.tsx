import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ban,
  CornerDownRight,
  Flag,
  MessageSquare,
  Send,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, apiUrl } from '../../lib/apiClient';

interface CommentNode {
  id: string;
  matchId: string;
  userId: string;
  parentId: string | null;
  body: string;
  likesCount: number;
  createdAt: string;
  author: {
    username: string;
    displayName: string;
    avatarUrl: string;
    level: number;
    favoriteClub: string;
    subscriptionTier: string;
  };
  replies?: CommentNode[];
}

export const MatchCommunityTab: React.FC<{ matchId: string }> = ({ matchId }) => {
  const { account, userToken } = useApp();
  const [comments, setComments] = useState<CommentNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; username: string } | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('Harassment or abuse');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const loadComments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/matches/${encodeURIComponent(matchId)}/comments`, {
        token: userToken,
      });
      if (res.ok) {
        const d = await res.json();
        setComments(d.comments || []);
      }
    } finally {
      setLoading(false);
    }
  }, [matchId, userToken]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setPosting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/matches/${encodeURIComponent(matchId)}/comments`, {
        method: 'POST',
        token: userToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text.trim(), parentId: replyTo?.id || null }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Unable to post comment');
      } else {
        setComments(d.comments || []);
        setText('');
        setReplyTo(null);
        setNotice('Comment posted! +20 Fan XP awarded.');
      }
    } finally {
      setPosting(false);
    }
  };

  const handleLike = async (commentId: string) => {
    if (!account.signedIn || account.isAdmin) return;
    const res = await apiFetch(`/api/comments/${encodeURIComponent(commentId)}/like`, {
      method: 'POST',
      token: userToken,
    });
    if (res.ok) {
      await loadComments();
    }
  };

  const handleDelete = async (commentId: string) => {
    const res = await apiFetch(`/api/comments/${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
      token: userToken,
    });
    if (res.ok) {
      await loadComments();
    }
  };

  const handleReportSubmit = async (commentId: string) => {
    const res = await apiFetch(`/api/comments/${encodeURIComponent(commentId)}/report`, {
      method: 'POST',
      token: userToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reportReason }),
    });
    if (res.ok) {
      setReportingId(null);
      setNotice('Comment reported to the GoalLive moderation queue.');
    }
  };

  const handleBlock = async (targetUserId: string, username: string) => {
    const res = await apiFetch('/api/users/block', {
      method: 'POST',
      token: userToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUserId, block: true }),
    });
    if (res.ok) {
      setNotice(`Blocked @${username}. Their comments are now hidden for you.`);
      await loadComments();
    }
  };

  const renderComment = (c: CommentNode, isReply = false) => {
    const isMine = account.id && account.id === c.userId;
    const initials = (c.author.displayName || c.author.username || 'F').slice(0, 2).toUpperCase();
    return (
      <div key={c.id} className={`${isReply ? 'ml-8 border-l border-border/60 pl-4 pt-3' : 'py-4'}`}>
        <div className="flex items-start gap-3">
          <Link to={`/u/${encodeURIComponent(c.author.username)}`} className="shrink-0">
            {c.author.avatarUrl ? (
              <img
                src={apiUrl(c.author.avatarUrl)}
                alt={c.author.displayName}
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-xl object-cover"
              />
            ) : (
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 font-heading text-xs font-extrabold text-primary">
                {initials}
              </div>
            )}
          </Link>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Link to={`/u/${encodeURIComponent(c.author.username)}`} className="font-heading font-bold hover:text-primary">
                {c.author.displayName}
              </Link>
              <span className="text-muted-foreground">@{c.author.username}</span>
              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <span className="text-[11px] font-semibold text-primary tabular-nums">Lv.{c.author.level}</span>
              {c.author.favoriteClub && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground">·</span>
                  <span className="text-[11px] text-muted-foreground">{c.author.favoriteClub}</span>
                </>
              )}
              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>

            <p className="text-sm text-foreground">{c.body}</p>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-muted-foreground">
              <button
                type="button"
                onClick={() => void handleLike(c.id)}
                className="inline-flex items-center gap-1 font-semibold hover:text-primary"
              >
                <ThumbsUp className="h-3 w-3" />
                <span className="tabular-nums">{c.likesCount}</span>
              </button>
              {!isReply && account.signedIn && !account.isAdmin && (
                <button
                  type="button"
                  onClick={() => setReplyTo({ id: c.id, username: c.author.username })}
                  className="inline-flex items-center gap-1 font-semibold hover:text-foreground"
                >
                  <CornerDownRight className="h-3 w-3" />
                  Reply
                </button>
              )}
              {isMine ? (
                <button
                  type="button"
                  onClick={() => void handleDelete(c.id)}
                  className="inline-flex items-center gap-1 font-semibold hover:text-live"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              ) : account.signedIn && !account.isAdmin ? (
                <>
                  <button
                    type="button"
                    onClick={() => setReportingId(reportingId === c.id ? null : c.id)}
                    className="inline-flex items-center gap-1 font-semibold hover:text-amber-400"
                  >
                    <Flag className="h-3 w-3" />
                    Report
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBlock(c.userId, c.author.username)}
                    className="inline-flex items-center gap-1 font-semibold hover:text-live"
                  >
                    <Ban className="h-3 w-3" />
                    Block
                  </button>
                </>
              ) : null}
            </div>

            {reportingId === c.id && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-2 p-2.5 text-xs">
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
                >
                  <option value="Harassment or abuse">Harassment or abuse</option>
                  <option value="Spam or scam links">Spam or scam links</option>
                  <option value="Hate speech">Hate speech</option>
                  <option value="Off-topic content">Off-topic content</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleReportSubmit(c.id)}
                  className="h-8 rounded-lg bg-amber-500 px-3 font-bold text-slate-950"
                >
                  Submit Report
                </button>
              </div>
            )}
          </div>
        </div>

        {c.replies && c.replies.length > 0 && (
          <div className="mt-2 space-y-2">{c.replies.map((r) => renderComment(r, true))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="bento-tile p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-primary" />
          <h3 className="font-heading text-sm font-extrabold">
            Live Match Discussion ({comments.length})
          </h3>
        </div>
        <span className="text-[11px] text-muted-foreground">Moderated community · Earn +20 XP per comment</span>
      </div>

      {error && <div className="rounded-lg bg-live/10 px-3 py-2 text-xs font-semibold text-live">{error}</div>}
      {notice && <div className="rounded-lg bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-400">{notice}</div>}

      {account.signedIn && !account.isAdmin ? (
        <form onSubmit={handleSubmit} className="space-y-2">
          {replyTo && (
            <div className="flex items-center justify-between text-xs text-primary">
              <span>Replying to @{replyTo.username}</span>
              <button type="button" onClick={() => setReplyTo(null)} className="underline">
                Cancel reply
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={600}
              placeholder="Share live match reactions, lineup takes, or tactical thoughts..."
              className="h-11 flex-1 rounded-xl border border-border bg-background px-3.5 text-sm focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              disabled={posting || !text.trim()}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-4 font-heading text-xs font-extrabold text-primary-foreground disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Post
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-2 p-3.5 text-xs">
          <span className="text-muted-foreground">Sign in with your GoalLive account to join the live match discussion and earn Fan XP.</span>
          <Link to="/login" className="rounded-lg bg-primary px-3.5 py-1.5 font-bold text-primary-foreground">
            Sign In to Comment
          </Link>
        </div>
      )}

      {loading ? (
        <div className="py-6 text-center text-xs text-muted-foreground">Loading discussion...</div>
      ) : comments.length === 0 ? (
        <div className="py-6 text-center text-xs text-muted-foreground">
          Be the first supporter to start the tactical discussion for this match!
        </div>
      ) : (
        <div className="divide-y divide-border/50">{comments.map((c) => renderComment(c))}</div>
      )}
    </div>
  );
};
