import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Award,
  Ban,
  Calendar,
  CheckCircle2,
  Flame,
  Lock,
  MapPin,
  MessageSquare,
  Shield,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, apiUrl } from '../lib/apiClient';

interface PublicProfilePayload {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  emailVerified: boolean;
  subscriptionTier: string;
  createdAt: string;
  isPublic: boolean;
  isSelf: boolean;
  isBlockedByViewer: boolean;
  privateLocked: boolean;
  level: number;
  xp: number;
  streakDays: number;
  bio?: string;
  country?: string;
  favoriteClub?: string;
  favoriteNationalTeam?: string;
  badges: Array<{ badge_key: string; badge_name: string; badge_tier: string; description: string; awarded_at: string }>;
  teams: Array<{ team_id: string; team_name: string; team_type: string; country: string }>;
  recentComments: Array<{ id: string; match_id: string; body: string; likes_count: number; created_at: string }>;
}

export const PublicProfilePage: React.FC = () => {
  const { username = '' } = useParams();
  const { account, userToken } = useApp();
  const [profile, setProfile] = useState<PublicProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    apiFetch(`/api/users/${encodeURIComponent(username)}/public`, { token: userToken })
      .then(async (r) => {
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error(d.error || 'Fan profile not found');
        }
        return r.json();
      })
      .then((d) => setProfile(d))
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load profile'))
      .finally(() => setLoading(false));
  }, [username, userToken]);

  const handleToggleBlock = async () => {
    if (!profile || !account.signedIn) return;
    setBlocking(true);
    try {
      const nextBlock = !profile.isBlockedByViewer;
      const res = await apiFetch('/api/users/block', {
        method: 'POST',
        token: userToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: profile.id, block: nextBlock }),
      });
      if (res.ok) {
        setProfile((prev) => (prev ? { ...prev, isBlockedByViewer: nextBlock } : prev));
      }
    } finally {
      setBlocking(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="bento-tile h-44 animate-pulse" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="bento-tile h-48 animate-pulse" />
          <div className="bento-tile h-48 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="bento-tile mx-auto max-w-xl p-8 text-center space-y-3">
        <h1 className="font-heading text-xl font-extrabold">Profile Unavailable</h1>
        <p className="text-xs text-muted-foreground">{error || 'This user profile does not exist.'}</p>
        <Link to="/" className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground">
          Back to Matches
        </Link>
      </div>
    );
  }

  const initials = (profile.displayName || profile.username || 'F').slice(0, 2).toUpperCase();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Profile Hero */}
      <div className="bento-tile p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            {profile.avatarUrl ? (
              <img
                src={apiUrl(profile.avatarUrl)}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="h-20 w-20 rounded-2xl border border-border object-cover"
              />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-2xl bg-primary/15 font-heading text-2xl font-extrabold text-primary">
                {initials}
              </div>
            )}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-heading text-2xl font-extrabold">{profile.displayName}</h1>
                {profile.emailVerified && <CheckCircle2 className="h-4 w-4 text-primary" />}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>@{profile.username}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-foreground tabular-nums">Level {profile.level}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{profile.xp.toLocaleString()} XP</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums text-amber-400">
                  <Flame className="h-3.5 w-3.5" />
                  {profile.streakDays}d streak
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                {profile.country && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {profile.country}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  Joined {new Date(profile.createdAt).toLocaleDateString()}
                </span>
                {profile.subscriptionTier !== 'free' && (
                  <span className="font-semibold uppercase text-primary">{profile.subscriptionTier} Member</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {profile.isSelf ? (
              <Link
                to="/account"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
              >
                Edit My Profile
              </Link>
            ) : account.signedIn && !account.isAdmin ? (
              <button
                type="button"
                disabled={blocking}
                onClick={() => void handleToggleBlock()}
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition ${
                  profile.isBlockedByViewer
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                    : 'border-border bg-surface-2 text-muted-foreground hover:border-live hover:text-live'
                }`}
              >
                {profile.isBlockedByViewer ? <UserCheck className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                {profile.isBlockedByViewer ? 'Unblock User' : 'Block User'}
              </button>
            ) : null}
          </div>
        </div>

        {!profile.privateLocked && profile.bio && (
          <p className="mt-4 border-t border-border/60 pt-4 text-sm text-muted-foreground">{profile.bio}</p>
        )}
      </div>

      {profile.privateLocked ? (
        <div className="bento-tile p-8 text-center space-y-2">
          <Lock className="mx-auto h-6 w-6 text-muted-foreground" />
          <h2 className="font-heading text-base font-bold">This Profile is Private</h2>
          <p className="text-xs text-muted-foreground">
            @{profile.username} keeps their followed clubs, badges, and match discussions private.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Clubs & Achievements */}
          <div className="space-y-6">
            <div className="bento-tile p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                <h2 className="font-heading text-sm font-bold">Football Allegiance</h2>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-surface-2 p-3">
                  <div className="text-muted-foreground">Favorite Club</div>
                  <div className="mt-0.5 font-heading font-bold">{profile.favoriteClub || 'Not set'}</div>
                </div>
                <div className="rounded-xl bg-surface-2 p-3">
                  <div className="text-muted-foreground">National Team</div>
                  <div className="mt-0.5 font-heading font-bold">{profile.favoriteNationalTeam || 'Not set'}</div>
                </div>
              </div>
              {profile.teams.length > 0 && (
                <div className="pt-1">
                  <div className="mb-2 text-xs font-semibold text-muted-foreground">Followed Teams ({profile.teams.length})</div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-foreground">
                    {profile.teams.map((t) => (
                      <span key={t.team_id}>{t.team_name}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="bento-tile p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-400" />
                <h2 className="font-heading text-sm font-bold">Achievement Badges ({profile.badges.length})</h2>
              </div>
              {profile.badges.length === 0 ? (
                <p className="text-xs text-muted-foreground">No badges earned yet.</p>
              ) : (
                <div className="divide-y divide-border/50">
                  {profile.badges.map((b) => (
                    <div key={b.badge_key} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div>
                        <div className="font-heading font-bold text-foreground">{b.badge_name}</div>
                        <div className="text-muted-foreground">{b.description}</div>
                      </div>
                      <Trophy
                        className={`h-4 w-4 shrink-0 ${
                          b.badge_tier === 'gold'
                            ? 'text-amber-400'
                            : b.badge_tier === 'silver'
                            ? 'text-slate-300'
                            : 'text-orange-400'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent Match Discussions */}
          <div className="bento-tile p-5 space-y-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" />
              <h2 className="font-heading text-sm font-bold">Recent Match Discussions</h2>
            </div>
            {profile.recentComments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No recent public comments.</p>
            ) : (
              <div className="divide-y divide-border/50">
                {profile.recentComments.map((c) => (
                  <Link
                    key={c.id}
                    to={`/matches/${c.match_id}`}
                    className="block py-3 transition hover:text-primary"
                  >
                    <p className="text-xs text-foreground">{c.body}</p>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
                      <span>{new Date(c.created_at).toLocaleDateString()}</span>
                      <span aria-hidden="true">·</span>
                      <span>{c.likes_count} likes</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
