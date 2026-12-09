import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  Bookmark,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  Globe,
  Heart,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Palette,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Star,
  Sun,
  Trash2,
  Trophy,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { FootballBallIcon } from '../components/GlobalLoader';
import { HorizontalScroller } from '../components/HorizontalScroller';
import { MatchCard } from '../components/MatchCard';
import { useApp, type ThemePreference } from '../context/AppContext';
import { ACCENT_PRESETS, LANGUAGE_OPTIONS, apiFetch, apiUrl } from '../lib/apiClient';
import type { MatchItem } from '../types';

const TIMEZONES = [
  'UTC',
  'Asia/Dhaka',
  'Europe/London',
  'Europe/Madrid',
  'Europe/Berlin',
  'Europe/Paris',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'America/New_York',
  'America/Los_Angeles',
];

const CURATED_FOLLOW_CATALOG = {
  clubs: [
    { id: 'arsenal', name: 'Arsenal', country: 'England' },
    { id: 'manchester-city', name: 'Manchester City', country: 'England' },
    { id: 'liverpool', name: 'Liverpool', country: 'England' },
    { id: 'chelsea', name: 'Chelsea', country: 'England' },
    { id: 'manchester-united', name: 'Manchester United', country: 'England' },
    { id: 'real-madrid', name: 'Real Madrid', country: 'Spain' },
    { id: 'barcelona', name: 'FC Barcelona', country: 'Spain' },
    { id: 'bayern-munich', name: 'Bayern Munich', country: 'Germany' },
    { id: 'psg', name: 'Paris Saint-Germain', country: 'France' },
    { id: 'inter-milan', name: 'Inter Milan', country: 'Italy' },
    { id: 'ac-milan', name: 'AC Milan', country: 'Italy' },
    { id: 'al-nassr', name: 'Al-Nassr', country: 'Saudi Arabia' },
    { id: 'inter-miami', name: 'Inter Miami', country: 'USA' },
    { id: 'bashundhara-kings', name: 'Bashundhara Kings', country: 'Bangladesh' },
  ],
  nationalTeams: [
    { id: 'nt-argentina', name: 'Argentina', country: 'CONMEBOL' },
    { id: 'nt-brazil', name: 'Brazil', country: 'CONMEBOL' },
    { id: 'nt-france', name: 'France', country: 'UEFA' },
    { id: 'nt-england', name: 'England', country: 'UEFA' },
    { id: 'nt-spain', name: 'Spain', country: 'UEFA' },
    { id: 'nt-portugal', name: 'Portugal', country: 'UEFA' },
    { id: 'nt-germany', name: 'Germany', country: 'UEFA' },
    { id: 'nt-bangladesh', name: 'Bangladesh', country: 'AFC' },
    { id: 'nt-india', name: 'India', country: 'AFC' },
  ],
  players: [
    { id: 'p-mbappe', name: 'Kylian Mbappé', team: 'Real Madrid', position: 'FWD', nationality: 'France' },
    { id: 'p-haaland', name: 'Erling Haaland', team: 'Manchester City', position: 'FWD', nationality: 'Norway' },
    { id: 'p-yamal', name: 'Lamine Yamal', team: 'FC Barcelona', position: 'RW', nationality: 'Spain' },
    { id: 'p-saka', name: 'Bukayo Saka', team: 'Arsenal', position: 'RW', nationality: 'England' },
    { id: 'p-bellingham', name: 'Jude Bellingham', team: 'Real Madrid', position: 'MID', nationality: 'England' },
    { id: 'p-salah', name: 'Mohamed Salah', team: 'Liverpool', position: 'RW', nationality: 'Egypt' },
    { id: 'p-messi', name: 'Lionel Messi', team: 'Inter Miami', position: 'FWD', nationality: 'Argentina' },
    { id: 'p-ronaldo', name: 'Cristiano Ronaldo', team: 'Al-Nassr', position: 'FWD', nationality: 'Portugal' },
    { id: 'p-vinicius', name: 'Vinícius Júnior', team: 'Real Madrid', position: 'LW', nationality: 'Brazil' },
    { id: 'p-pedri', name: 'Pedri', team: 'FC Barcelona', position: 'MID', nationality: 'Spain' },
  ],
  leagues: [
    { id: 'premier-league', name: 'Premier League', country: 'England' },
    { id: 'laliga', name: 'LaLiga', country: 'Spain' },
    { id: 'bundesliga', name: 'Bundesliga', country: 'Germany' },
    { id: 'serie-a', name: 'Serie A', country: 'Italy' },
    { id: 'ligue-1', name: 'Ligue 1', country: 'France' },
    { id: 'indian-super-league', name: 'Indian Super League', country: 'India' },
    { id: 'saudi-pro-league', name: 'Saudi Pro League', country: 'Saudi Arabia' },
    { id: 'danish-superliga', name: 'Danish Superliga', country: 'Denmark' },
  ],
  competitions: [
    { id: 'champions-league', name: 'UEFA Champions League', region: 'Europe' },
    { id: 'europa-league', name: 'UEFA Europa League', region: 'Europe' },
    { id: 'fa-cup', name: 'FA Cup', region: 'England' },
    { id: 'copa-del-rey', name: 'Copa del Rey', region: 'Spain' },
    { id: 'world-cup', name: 'FIFA World Cup', region: 'International' },
    { id: 'afc-champions', name: 'AFC Champions League', region: 'Asia' },
  ],
};

interface PersonalDashboardData {
  myTeams: Array<{ team_id: string; team_name: string; team_type: string; country: string }>;
  myPlayers: Array<{ player_id: string; player_name: string; team_name: string; position: string }>;
  myLeagues: Array<{ league_slug: string; league_name: string; country: string }>;
  myCompetitions: Array<{ competition_slug: string; competition_name: string; region: string }>;
  myFavoriteMatches: MatchItem[];
  myLiveMatches: Array<MatchItem & { matchReasons?: string[] }>;
  myUpcomingMatches: Array<MatchItem & { matchReasons?: string[] }>;
  recentlyViewed: Array<{ entity_type: string; entity_id: string; title: string; created_at: string }>;
  savedNews: Array<{ id?: string; article_id?: string; title: string; category?: string; league?: string; summary?: string }>;
}

interface GamificationData {
  me: {
    xp: number;
    level: number;
    xpInLevel: number;
    xpToNextLevel: number;
    streakDays: number;
    checkedInToday: boolean;
  } | null;
  weeklyChallenges: Array<{ key: string; title: string; desc: string; progress: number; target: number; xp: number; completed: boolean }>;
  monthlyChallenges: Array<{ key: string; title: string; desc: string; progress: number; target: number; xp: number; completed: boolean }>;
  badges: Array<{ badge_key: string; badge_name: string; badge_tier: string; description: string; awarded_at: string }>;
  leaderboard: Array<{
    rank: number;
    userId: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    xp: number;
    level: number;
    streakDays: number;
    favoriteClub: string;
    badgeCount: number;
  }>;
}

interface SessionItem {
  id: string;
  deviceLabel: string;
  platform: string;
  ipAddress: string;
  createdAt: string;
  lastActiveAt: string;
  isCurrent: boolean;
}

type HubTab = 'dashboard' | 'follows' | 'gamification' | 'settings';
type SettingsSection = 'profile' | 'security' | 'personalization' | 'appearance' | 'privacy';

export const UserProfileHubPage: React.FC<{ mode?: 'account' | 'login' | 'register' | 'reset' }> = ({
  mode = 'account',
}) => {
  const {
    account,
    userToken,
    profileBundle,
    refreshProfileBundle,
    signupAccount,
    loginAccount,
    resetPasswordAccount,
    signOutUser,
    themePreference,
    setThemePreference,
    accentColor,
    setAccentColor,
    language,
    setLanguage,
    timezone,
    setTimezone,
    oddsFormat,
    setOddsFormat,
    spoilerFree,
    toggleSpoilerFree,
  } = useApp();

  const navigate = useNavigate();

  // Auth form state
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingVerifyCode, setPendingVerifyCode] = useState<string | null>(null);
  const [verifyCodeInput, setVerifyCodeInput] = useState('');

  // Hub state
  const [activeTab, setActiveTab] = useState<HubTab>('dashboard');
  const [settingsSec, setSettingsSec] = useState<SettingsSection>('profile');
  const [dashboard, setDashboard] = useState<PersonalDashboardData | null>(null);
  const [gamification, setGamification] = useState<GamificationData | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [followSearch, setFollowSearch] = useState('');
  const [followCat, setFollowCat] = useState<'clubs' | 'nationalTeams' | 'players' | 'leagues' | 'competitions'>('clubs');

  // Editable Profile fields
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editCountry, setEditCountry] = useState('Global');
  const [editFavClub, setEditFavClub] = useState('');
  const [editFavNational, setEditFavNational] = useState('');
  const [editIsPublic, setEditIsPublic] = useState(true);
  const [editShowActivity, setEditShowActivity] = useState(true);

  // Feed preferences
  const [feedPrioritizeLive, setFeedPrioritizeLive] = useState(true);
  const [feedShowNews, setFeedShowNews] = useState(true);
  const [feedShowTransfers, setFeedShowTransfers] = useState(true);
  const [feedShowHighlights, setFeedShowHighlights] = useState(true);

  // Security forms
  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailChangePwd, setEmailChangePwd] = useState('');
  const [deletePwd, setDeletePwd] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const activeAuthMode: 'login' | 'register' | 'reset' =
    mode === 'register' ? 'register' : mode === 'reset' ? 'reset' : 'login';

  useEffect(() => {
    apiFetch('/api/auth/providers')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setGoogleEnabled(Boolean(d.googleEnabled));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!profileBundle) return;
    setEditDisplayName(profileBundle.profile.displayName);
    setEditUsername(profileBundle.user.username);
    setEditBio(profileBundle.profile.bio);
    setEditCountry(profileBundle.profile.country);
    setEditFavClub(profileBundle.profile.favoriteClub);
    setEditFavNational(profileBundle.profile.favoriteNationalTeam);
    setEditIsPublic(profileBundle.profile.isPublic);
    setEditShowActivity(profileBundle.profile.showActivity);
    setFeedPrioritizeLive(profileBundle.preferences.feedPrioritizeLive);
    setFeedShowNews(profileBundle.preferences.feedShowNews);
    setFeedShowTransfers(profileBundle.preferences.feedShowTransfers);
    setFeedShowHighlights(profileBundle.preferences.feedShowHighlights);
  }, [profileBundle]);

  const loadDashboardAndGamification = useCallback(async () => {
    if (!account.signedIn || account.isAdmin) return;
    const [dashRes, gamRes, sessRes] = await Promise.all([
      apiFetch('/api/dashboard/personal', { token: userToken }),
      apiFetch('/api/gamification/overview', { token: userToken }),
      apiFetch('/api/auth/sessions', { token: userToken }),
    ]);
    if (dashRes.ok) setDashboard(await dashRes.json());
    if (gamRes.ok) setGamification(await gamRes.json());
    if (sessRes.ok) {
      const s = await sessRes.json();
      setSessions(s.sessions || []);
    }
  }, [account.signedIn, account.isAdmin, userToken]);

  useEffect(() => {
    void loadDashboardAndGamification();
  }, [loadDashboardAndGamification]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (activeAuthMode === 'register') {
        const res = await signupAccount(emailInput, passwordInput, nameInput);
        if (!res.ok) {
          setError(res.error || 'Could not create account');
          return;
        }
        await signOutUser();
        setPasswordInput('');
        setNameInput('');
        if (res.verificationCode) setPendingVerifyCode(res.verificationCode);
        setNotice('Account created successfully! Please sign in with your email and password.');
        navigate('/login');
        return;
      }
      if (activeAuthMode === 'reset') {
        if (passwordInput !== confirmPasswordInput) {
          setError('New password and confirmation do not match.');
          return;
        }
        const res = await resetPasswordAccount(emailInput, passwordInput);
        if (!res.ok) {
          setError(res.error || 'Could not reset password');
          return;
        }
        setPasswordInput('');
        setConfirmPasswordInput('');
        setNotice('Password updated and previous sessions cleared. You can now sign in.');
        return;
      }
      const res = await loginAccount(emailInput, passwordInput);
      if (!res.ok) {
        setError(res.error || 'Invalid email or password');
        return;
      }
      setPasswordInput('');
      navigate(res.isAdmin ? '/admin' : '/account');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Avatar must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setBusy(true);
      setError(null);
      try {
        const res = await apiFetch('/api/profile/avatar', {
          method: 'POST',
          token: userToken,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl }),
        });
        const d = await res.json();
        if (!res.ok) setError(d.error || 'Avatar upload failed');
        else {
          await refreshProfileBundle();
          setNotice('Profile avatar updated and synced across devices.');
        }
      } finally {
        setBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfileDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/profile/details', {
        method: 'PUT',
        token: userToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: editDisplayName,
          username: editUsername,
          bio: editBio,
          country: editCountry,
          preferredLanguage: language,
          favoriteClub: editFavClub,
          favoriteNationalTeam: editFavNational,
          isPublic: editIsPublic,
          showActivity: editShowActivity,
        }),
      });
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Could not update profile');
      else {
        await refreshProfileBundle();
        await loadDashboardAndGamification();
        setNotice('Profile saved and synchronized across Web & Android.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSavePreferences = async (overrides?: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch('/api/profile/preferences', {
        method: 'PUT',
        token: userToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          themeMode: themePreference,
          accentColor,
          timezone,
          oddsFormat,
          spoilerFree,
          feedPrioritizeLive,
          feedShowNews,
          feedShowTransfers,
          feedShowHighlights,
          ...overrides,
        }),
      });
      if (res.ok) {
        await refreshProfileBundle();
        setNotice('Preferences synced to your account.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFollow = async (
    entityType: 'team' | 'national_team' | 'player' | 'league' | 'competition' | 'match',
    entityId: string,
    name: string,
    extra?: Record<string, string>
  ) => {
    const res = await apiFetch('/api/preferences/follows', {
      method: 'POST',
      token: userToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entityType, entityId, name, extra }),
    });
    if (res.ok) {
      await refreshProfileBundle();
      await loadDashboardAndGamification();
    }
  };

  const handleRequestVerification = async () => {
    const res = await apiFetch('/api/auth/request-verification', { method: 'POST', token: userToken });
    const d = await res.json();
    if (res.ok && d.verificationCode) {
      setPendingVerifyCode(d.verificationCode);
      setVerifyCodeInput(d.verificationCode);
      setNotice('Verification code generated. Click Verify Email to confirm your account.');
    }
  };

  const handleConfirmVerification = async () => {
    const res = await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      token: userToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyCodeInput }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Verification failed');
    else {
      setPendingVerifyCode(null);
      setVerifyCodeInput('');
      await refreshProfileBundle();
      await loadDashboardAndGamification();
      setNotice('Email verified! You unlocked the Verified Supporter badge.');
    }
  };

  const handleDailyCheckin = async () => {
    const res = await apiFetch('/api/gamification/checkin', { method: 'POST', token: userToken });
    const d = await res.json();
    if (res.ok) {
      if (d.overview) setGamification(d.overview);
      await refreshProfileBundle();
      setNotice(
        d.alreadyClaimed
          ? 'You already checked in today! Come back tomorrow to extend your streak.'
          : `Daily Check-in claimed! +${d.xpAwarded} XP (${d.streakDays}-day streak)`
      );
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      token: userToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: currPwd, newPassword: newPwd }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Password update failed');
    else {
      setCurrPwd('');
      setNewPwd('');
      setNotice('Password changed securely.');
    }
  };

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await apiFetch('/api/auth/change-email', {
      method: 'POST',
      token: userToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newEmail, currentPassword: emailChangePwd }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Email change failed');
    else {
      setNewEmail('');
      setEmailChangePwd('');
      await refreshProfileBundle();
      setNotice('Email updated. Please verify your new address.');
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    const res = await apiFetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      token: userToken,
    });
    if (res.ok) {
      const d = await res.json();
      setSessions(d.sessions || []);
      setNotice('Device session signed out.');
    }
  };

  const handleRevokeOtherSessions = async () => {
    const res = await apiFetch('/api/auth/sessions/revoke-others', { method: 'POST', token: userToken });
    if (res.ok) {
      const d = await res.json();
      setSessions(d.sessions || []);
      setNotice(`Signed out ${d.revokedCount} other device session(s).`);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/auth/account', {
      method: 'DELETE',
      token: userToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: deletePwd }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Could not delete account');
    else {
      await signOutUser();
      navigate('/');
    }
  };

  const handleUnblockUser = async (targetUserId: string) => {
    const res = await apiFetch('/api/users/block', {
      method: 'POST',
      token: userToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUserId, block: false }),
    });
    if (res.ok) {
      await refreshProfileBundle();
      setNotice('User unblocked.');
    }
  };

  // =========================================================================
  // SIGNED OUT OR EXPLICIT /login /register VIEW (No Reset Login — Clean Login <-> Sign Up flow)
  // =========================================================================
  if (!account.signedIn || mode !== 'account') {
    const isRegister = activeAuthMode === 'register';
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/15 text-primary">
            {isRegister ? <UserPlus className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
          </div>
          <div>
            <h1 className="font-heading text-2xl font-extrabold">
              {isRegister ? 'Create Your GoalLive Account' : 'Sign In to GoalLive'}
            </h1>
            <p className="text-xs text-muted-foreground">
              Sync favorite clubs, players, personalized feeds, and notifications across Web &amp; Android APK.
            </p>
          </div>
        </div>

        <div className="bento-tile space-y-5 p-6">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
            {[
              { id: 'login', label: 'Login', to: '/login' },
              { id: 'register', label: 'Sign Up', to: '/register' },
            ].map((t) => (
              <Link
                key={t.id}
                to={t.to}
                onClick={() => {
                  setError(null);
                  setNotice(null);
                }}
                className={`flex min-h-[40px] items-center justify-center rounded-lg text-xs font-extrabold transition ${
                  (isRegister ? t.id === 'register' : t.id === 'login')
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </Link>
            ))}
          </div>

          {error && (
            <div className="rounded-xl border border-live/40 bg-live/10 px-3.5 py-2.5 text-xs font-semibold text-live">
              {error}
            </div>
          )}
          {notice && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {isRegister && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Display Name</label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g. Rony Ahmed"
                  className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm focus:border-primary focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Email / Gmail Address</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@gmail.com"
                  className="min-h-[44px] w-full rounded-xl border border-border bg-background pl-10 pr-3.5 text-sm focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Minimum 6 characters"
                className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-heading text-sm font-extrabold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {busy ? (
                <>
                  <FootballBallIcon className="h-[18px] w-[18px] gl-football-spin" />
                  <span>Please wait...</span>
                </>
              ) : isRegister ? (
                'Create Free Account'
              ) : (
                'Sign In'
              )}
            </button>
          </form>

          {/* Prominent Switch CTA between Login & Dedicated Sign Up Page */}
          <div className="rounded-xl border border-border/70 bg-surface-2/70 p-4 text-center">
            {!isRegister ? (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-muted-foreground">
                  New to GoalLive? Create your free account with Gmail &amp; password.
                </p>
                <Link
                  to="/register"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-primary/50 bg-primary/15 px-4 font-heading text-xs font-extrabold text-primary transition hover:bg-primary hover:text-primary-foreground"
                >
                  <UserPlus className="h-4 w-4" />
                  Sign Up — Create New Account
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-muted-foreground">
                  Already have a GoalLive account?
                </p>
                <Link
                  to="/login"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 font-heading text-xs font-extrabold text-foreground transition hover:border-primary hover:text-primary"
                >
                  <LogIn className="h-4 w-4" />
                  Back to Login
                </Link>
              </div>
            )}
          </div>

          {googleEnabled && (
            <div className="border-t border-border/60 pt-3 text-center text-[11px] text-muted-foreground">
              Google Sign-In Ready
            </div>
          )}
        </div>
      </div>
    );
  }

  // Admin quick redirect card
  if (account.isAdmin) {
    return (
      <div className="bento-tile mx-auto max-w-2xl space-y-4 p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary/15 text-primary">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-extrabold">Administrator Account</h1>
              <p className="text-xs text-muted-foreground">{account.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/admin"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-primary-foreground"
            >
              Open Admin Dashboard
            </Link>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-semibold hover:text-live"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const prof = profileBundle?.profile;
  const usr = profileBundle?.user;
  const xpPct = prof ? Math.min(100, Math.round((prof.xpInLevel / Math.max(1, prof.xpToNextLevel)) * 100)) : 0;
  const initials = (prof?.displayName || account.name || 'GL').slice(0, 2).toUpperCase();

  const followedTeamIds = new Set((profileBundle?.follows.teams || []).map((t) => t.team_id));
  const followedPlayerIds = new Set((profileBundle?.follows.players || []).map((p) => p.player_id));
  const followedLeagueIds = new Set((profileBundle?.follows.leagues || []).map((l) => l.league_slug));
  const followedCompIds = new Set((profileBundle?.follows.competitions || []).map((c) => c.competition_slug));

  const qLower = followSearch.trim().toLowerCase();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* PROFILE HERO HEADER */}
      <section className="bento-tile p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex items-center gap-4">
            <label className="group relative cursor-pointer">
              {prof?.avatarUrl ? (
                <img
                  src={apiUrl(prof.avatarUrl)}
                  alt={prof.displayName}
                  referrerPolicy="no-referrer"
                  className="h-20 w-20 rounded-2xl border border-border object-cover"
                />
              ) : (
                <div className="grid h-20 w-20 place-items-center rounded-2xl bg-primary/15 font-heading text-2xl font-extrabold text-primary">
                  {initials}
                </div>
              )}
              <span className="absolute -bottom-1.5 -right-1.5 grid h-7 w-7 place-items-center rounded-lg border border-border bg-surface text-foreground shadow-sm transition group-hover:bg-primary group-hover:text-primary-foreground">
                <Camera className="h-3.5 w-3.5" />
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </label>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-heading text-2xl font-extrabold">
                  {prof?.displayName || account.name}
                </h1>
                {usr?.emailVerified && <CheckCircle2 className="h-4 w-4 text-primary" />}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>@{usr?.username || account.username || 'fan'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px]">ID: {usr?.id || account.id}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{usr?.accountStatus || 'active'}</span>
                <span aria-hidden="true">·</span>
                <span className="uppercase font-semibold text-primary">{usr?.subscriptionTier || 'free'}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span>{prof?.favoriteClub ? `Club: ${prof.favoriteClub}` : 'Set your favorite club in Settings'}</span>
                {prof?.favoriteNationalTeam && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Nation: {prof.favoriteNationalTeam}</span>
                  </>
                )}
                {usr?.createdAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Joined {new Date(usr.createdAt).toLocaleDateString()}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Action Cluster + XP Progress */}
          <div className="flex flex-wrap items-center gap-2">
            {usr?.username && (
              <Link
                to={`/u/${encodeURIComponent(usr.username)}`}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface-2 px-3.5 text-xs font-semibold hover:border-primary/50"
              >
                <ExternalLink className="h-3.5 w-3.5 text-primary" />
                Public Profile
              </Link>
            )}
            <button
              type="button"
              onClick={() => void handleDailyCheckin()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-extrabold text-primary-foreground"
            >
              <Flame className="h-3.5 w-3.5" />
              {gamification?.me?.checkedInToday ? `${prof?.streakDays || 1}d Streak Active` : 'Daily Check-In'}
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold hover:border-live hover:text-live"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* XP Bar & Quick Metrics */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-border/60 pt-4 md:grid-cols-12 md:items-center">
          <div className="space-y-1.5 md:col-span-6">
            <div className="flex items-center justify-between text-xs">
              <span className="font-heading font-bold">
                Level {prof?.level || 1} Supporter
              </span>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {prof?.xp || 0} XP ({prof?.xpInLevel || 0}/{prof?.xpToNextLevel || 250} to Level {(prof?.level || 1) + 1})
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${xpPct}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4 md:col-span-6">
            <div>
              <div className="font-heading text-lg font-extrabold tabular-nums">
                {(profileBundle?.follows.teams.length || 0) + (profileBundle?.follows.players.length || 0)}
              </div>
              <div className="text-[11px] text-muted-foreground">Teams &amp; Players</div>
            </div>
            <div>
              <div className="font-heading text-lg font-extrabold tabular-nums">
                {(profileBundle?.follows.leagues.length || 0) + (profileBundle?.follows.competitions.length || 0)}
              </div>
              <div className="text-[11px] text-muted-foreground">Competitions</div>
            </div>
            <div>
              <div className="font-heading text-lg font-extrabold tabular-nums text-amber-400">
                {prof?.streakDays || 0}d
              </div>
              <div className="text-[11px] text-muted-foreground">Streak</div>
            </div>
            <div>
              <div className="font-heading text-lg font-extrabold tabular-nums text-primary">
                {profileBundle?.badges.length || 0}
              </div>
              <div className="text-[11px] text-muted-foreground">Badges</div>
            </div>
          </div>
        </div>

        {/* Email Verification Inline Prompt */}
        {usr && !usr.emailVerified && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
            <div>
              <span className="font-heading font-bold text-amber-300">Verify your email ({usr.email})</span>
              <span className="ml-2 text-muted-foreground">Unlock the Verified Supporter badge and recovery protection.</span>
            </div>
            {pendingVerifyCode ? (
              <div className="flex items-center gap-2">
                <input
                  value={verifyCodeInput}
                  onChange={(e) => setVerifyCodeInput(e.target.value)}
                  placeholder="Paste verification code"
                  className="h-8 rounded-lg border border-border bg-background px-2.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleConfirmVerification()}
                  className="h-8 rounded-lg bg-primary px-3 font-bold text-primary-foreground"
                >
                  Verify Email
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleRequestVerification()}
                className="h-8 rounded-lg bg-amber-500 px-3 font-bold text-slate-950"
              >
                Send Verification Code
              </button>
            )}
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-live/40 bg-live/10 px-4 py-3 text-xs font-semibold text-live">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-400">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* MAIN WORKSPACE TABS */}
      <HorizontalScroller ariaLabel="Profile sections" innerClassName="flex items-center gap-2 pb-1.5">
        {(
          [
            { id: 'dashboard', label: 'Personal Dashboard', icon: LayoutDashboard },
            { id: 'follows', label: 'My Follows & Preferences', icon: Heart },
            { id: 'gamification', label: 'XP, Badges & Leaderboard', icon: Trophy },
            { id: 'settings', label: 'Account Settings', icon: Settings },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 font-heading text-xs font-bold whitespace-nowrap transition ${
                activeTab === tab.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bento-tile text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
        <Link
          to="/notifications"
          className="bento-tile inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 font-heading text-xs font-bold whitespace-nowrap text-muted-foreground hover:text-foreground"
        >
          Notification Center ({profileBundle?.unreadNotifications || 0})
        </Link>
      </HorizontalScroller>

      {/* =================================================================== */}
      {/* TAB 1: PERSONAL FOOTBALL DASHBOARD                                  */}
      {/* =================================================================== */}
      {activeTab === 'dashboard' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {/* My Live Matches */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-base font-extrabold">
                  My Live Matches ({dashboard?.myLiveMatches.length || 0})
                </h2>
                <Link to="/live" className="text-xs font-semibold text-primary hover:underline">
                  All Live →
                </Link>
              </div>
              {!dashboard || dashboard.myLiveMatches.length === 0 ? (
                <div className="bento-tile p-5 text-xs text-muted-foreground">
                  None of your followed teams or leagues have a live kick-off right now. Follow more teams in{' '}
                  <button type="button" onClick={() => setActiveTab('follows')} className="font-bold text-primary underline">
                    My Follows
                  </button>{' '}
                  to personalize this feed.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {dashboard.myLiveMatches.map((m) => (
                    <MatchCard key={m.id} match={m} />
                  ))}
                </div>
              )}
            </div>

            {/* My Upcoming Matches */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-heading text-base font-extrabold">
                  My Upcoming Fixtures ({dashboard?.myUpcomingMatches.length || 0})
                </h2>
                <Link to="/matches" className="text-xs font-semibold text-primary hover:underline">
                  Full Schedule →
                </Link>
              </div>
              {!dashboard || dashboard.myUpcomingMatches.length === 0 ? (
                <div className="bento-tile p-5 text-xs text-muted-foreground">
                  No upcoming fixtures matched yet. Follow clubs or competitions to automatically surface their fixtures here.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {dashboard.myUpcomingMatches.slice(0, 6).map((m) => (
                    <MatchCard key={m.id} match={m} />
                  ))}
                </div>
              )}
            </div>

            {/* My Favorite Matches */}
            {dashboard && dashboard.myFavoriteMatches.length > 0 && (
              <div className="space-y-3">
                <h2 className="font-heading text-base font-extrabold">
                  My Favorite Matches ({dashboard.myFavoriteMatches.length})
                </h2>
                <div className="space-y-2.5">
                  {dashboard.myFavoriteMatches.map((m) => (
                    <MatchCard key={m.id} match={m} />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Personal Sidebar: My Teams, My Players, My Leagues, Recently Viewed, Saved News */}
          <div className="space-y-5 lg:col-span-4">
            <div className="bento-tile p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-sm font-bold">My Teams &amp; Players</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('follows')}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Manage
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="mb-1 text-[11px] font-semibold text-muted-foreground">
                    My Teams ({dashboard?.myTeams.length || 0})
                  </div>
                  {dashboard?.myTeams.length ? (
                    <div className="divide-y divide-border/40">
                      {dashboard.myTeams.slice(0, 5).map((t) => (
                        <div key={t.team_id} className="flex items-center justify-between py-1.5">
                          <span className="font-semibold">{t.team_name}</span>
                          <span className="text-[11px] text-muted-foreground capitalize">{t.team_type}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No teams followed yet.</p>
                  )}
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-semibold text-muted-foreground">
                    My Players ({dashboard?.myPlayers.length || 0})
                  </div>
                  {dashboard?.myPlayers.length ? (
                    <div className="divide-y divide-border/40">
                      {dashboard.myPlayers.slice(0, 5).map((p) => (
                        <div key={p.player_id} className="flex items-center justify-between py-1.5">
                          <span className="font-semibold">{p.player_name}</span>
                          <span className="text-[11px] text-muted-foreground">{p.team_name || p.position}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No players followed yet.</p>
                  )}
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-semibold text-muted-foreground">
                    My Leagues &amp; Competitions ({(dashboard?.myLeagues.length || 0) + (dashboard?.myCompetitions.length || 0)})
                  </div>
                  {(dashboard?.myLeagues.length || 0) + (dashboard?.myCompetitions.length || 0) > 0 ? (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-foreground">
                      {(dashboard?.myLeagues || []).map((l) => (
                        <Link key={l.league_slug} to={`/standings?league=${l.league_slug}`} className="hover:text-primary">
                          {l.league_name}
                        </Link>
                      ))}
                      {(dashboard?.myCompetitions || []).map((c) => (
                        <Link key={c.competition_slug} to={`/standings?league=${c.competition_slug}`} className="hover:text-primary">
                          {c.competition_name}
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No competitions followed yet.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Saved News */}
            <div className="bento-tile p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-heading text-sm font-bold">
                  <Bookmark className="h-4 w-4 text-primary" />
                  Saved News ({dashboard?.savedNews.length || 0})
                </h3>
                <Link to="/news" className="text-xs font-semibold text-primary hover:underline">
                  Newsroom
                </Link>
              </div>
              {!dashboard || dashboard.savedNews.length === 0 ? (
                <p className="text-xs text-muted-foreground">Bookmark articles in News &amp; Transfers to read them offline or on Android.</p>
              ) : (
                <div className="divide-y divide-border/50 text-xs">
                  {dashboard.savedNews.slice(0, 5).map((art, i) => (
                    <Link key={art.id || art.article_id || i} to="/news" className="block py-2 hover:text-primary">
                      <div className="font-semibold line-clamp-2">{art.title}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {art.category || 'Editorial'} · {art.league || 'Global'}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Recently Viewed */}
            <div className="bento-tile p-5 space-y-3">
              <h3 className="flex items-center gap-1.5 font-heading text-sm font-bold">
                <Clock className="h-4 w-4 text-primary" />
                Recently Viewed
              </h3>
              {!dashboard || dashboard.recentlyViewed.length === 0 ? (
                <p className="text-xs text-muted-foreground">Matches, clubs, and news you open will appear here.</p>
              ) : (
                <div className="divide-y divide-border/50 text-xs">
                  {dashboard.recentlyViewed.slice(0, 6).map((item, idx) => (
                    <div key={`${item.entity_id}-${idx}`} className="flex items-center justify-between gap-2 py-2">
                      <span className="truncate font-medium">{item.title}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground capitalize">{item.entity_type}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: FOOTBALL PREFERENCES & FOLLOW MANAGER                        */}
      {/* =================================================================== */}
      {activeTab === 'follows' && (
        <div className="bento-tile p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-base font-extrabold">Manage Football Follows</h2>
              <p className="text-xs text-muted-foreground">
                Every club, national team, player, league, and competition you follow powers your Home Feed &amp; Notifications across Web and Android.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={followSearch}
                onChange={(e) => setFollowSearch(e.target.value)}
                placeholder="Search clubs, players, leagues..."
                className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'clubs', label: 'Clubs' },
                { id: 'nationalTeams', label: 'National Teams' },
                { id: 'players', label: 'Players' },
                { id: 'leagues', label: 'Leagues' },
                { id: 'competitions', label: 'Competitions' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFollowCat(cat.id)}
                className={`h-9 rounded-lg px-3.5 text-xs font-bold transition ${
                  followCat === cat.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-surface-2 text-muted-foreground hover:text-foreground'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {followCat === 'clubs' &&
              CURATED_FOLLOW_CATALOG.clubs
                .filter((c) => !qLower || c.name.toLowerCase().includes(qLower) || c.country.toLowerCase().includes(qLower))
                .map((c) => {
                  const active = followedTeamIds.has(c.id);
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background p-3.5">
                      <div>
                        <div className="font-heading text-xs font-bold">{c.name}</div>
                        <div className="text-[11px] text-muted-foreground">{c.country}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleFollow('team', c.id, c.name, { country: c.country })}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-bold transition ${
                          active ? 'bg-primary text-primary-foreground' : 'border border-border bg-surface-2 text-foreground hover:border-primary/50'
                        }`}
                      >
                        {active ? <Star className="h-3.5 w-3.5 fill-current" /> : <Plus className="h-3.5 w-3.5" />}
                        {active ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}

            {followCat === 'nationalTeams' &&
              CURATED_FOLLOW_CATALOG.nationalTeams
                .filter((c) => !qLower || c.name.toLowerCase().includes(qLower))
                .map((c) => {
                  const active = followedTeamIds.has(c.id);
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background p-3.5">
                      <div>
                        <div className="font-heading text-xs font-bold">{c.name}</div>
                        <div className="text-[11px] text-muted-foreground">{c.country}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleFollow('national_team', c.id, c.name, { country: c.country })}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-bold transition ${
                          active ? 'bg-primary text-primary-foreground' : 'border border-border bg-surface-2 text-foreground hover:border-primary/50'
                        }`}
                      >
                        {active ? <Star className="h-3.5 w-3.5 fill-current" /> : <Plus className="h-3.5 w-3.5" />}
                        {active ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}

            {followCat === 'players' &&
              CURATED_FOLLOW_CATALOG.players
                .filter((p) => !qLower || p.name.toLowerCase().includes(qLower) || p.team.toLowerCase().includes(qLower))
                .map((p) => {
                  const active = followedPlayerIds.has(p.id);
                  return (
                    <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background p-3.5">
                      <div>
                        <div className="font-heading text-xs font-bold">{p.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {p.team} · {p.position}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleFollow('player', p.id, p.name, {
                            team: p.team,
                            position: p.position,
                            nationality: p.nationality,
                          })
                        }
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-bold transition ${
                          active ? 'bg-primary text-primary-foreground' : 'border border-border bg-surface-2 text-foreground hover:border-primary/50'
                        }`}
                      >
                        {active ? <Star className="h-3.5 w-3.5 fill-current" /> : <Plus className="h-3.5 w-3.5" />}
                        {active ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}

            {followCat === 'leagues' &&
              CURATED_FOLLOW_CATALOG.leagues
                .filter((l) => !qLower || l.name.toLowerCase().includes(qLower) || l.country.toLowerCase().includes(qLower))
                .map((l) => {
                  const active = followedLeagueIds.has(l.id);
                  return (
                    <div key={l.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background p-3.5">
                      <div>
                        <div className="font-heading text-xs font-bold">{l.name}</div>
                        <div className="text-[11px] text-muted-foreground">{l.country}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleFollow('league', l.id, l.name, { country: l.country })}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-bold transition ${
                          active ? 'bg-primary text-primary-foreground' : 'border border-border bg-surface-2 text-foreground hover:border-primary/50'
                        }`}
                      >
                        {active ? <Star className="h-3.5 w-3.5 fill-current" /> : <Plus className="h-3.5 w-3.5" />}
                        {active ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}

            {followCat === 'competitions' &&
              CURATED_FOLLOW_CATALOG.competitions
                .filter((c) => !qLower || c.name.toLowerCase().includes(qLower))
                .map((c) => {
                  const active = followedCompIds.has(c.id);
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background p-3.5">
                      <div>
                        <div className="font-heading text-xs font-bold">{c.name}</div>
                        <div className="text-[11px] text-muted-foreground">{c.region}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleFollow('competition', c.id, c.name, { region: c.region })}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-bold transition ${
                          active ? 'bg-primary text-primary-foreground' : 'border border-border bg-surface-2 text-foreground hover:border-primary/50'
                        }`}
                      >
                        {active ? <Star className="h-3.5 w-3.5 fill-current" /> : <Plus className="h-3.5 w-3.5" />}
                        {active ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: GAMIFICATION, CHALLENGES & FAN LEADERBOARD                   */}
      {/* =================================================================== */}
      {activeTab === 'gamification' && gamification && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            {/* Weekly & Monthly Challenges */}
            <div className="bento-tile p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-heading text-base font-extrabold">Weekly &amp; Monthly Challenges</h2>
                  <p className="text-xs text-muted-foreground">All XP and challenge milestones are verified server-side.</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDailyCheckin()}
                  disabled={gamification.me?.checkedInToday}
                  className="h-9 rounded-xl bg-primary px-3.5 text-xs font-extrabold text-primary-foreground disabled:opacity-50"
                >
                  {gamification.me?.checkedInToday ? 'Checked In Today' : 'Claim Daily Streak'}
                </button>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-bold text-muted-foreground">Weekly Challenges</div>
                {gamification.weeklyChallenges.map((c) => {
                  const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.target)) * 100));
                  return (
                    <div key={c.key} className="space-y-1.5 rounded-xl border border-border/60 bg-background p-3.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-heading font-bold">{c.title}</span>
                          <span className="ml-2 text-muted-foreground">{c.desc}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-primary tabular-nums">
                          +{c.xp} XP · {c.progress}/{c.target}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3 pt-2">
                <div className="text-xs font-bold text-muted-foreground">Monthly Challenges</div>
                {gamification.monthlyChallenges.map((c) => {
                  const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.target)) * 100));
                  return (
                    <div key={c.key} className="space-y-1.5 rounded-xl border border-border/60 bg-background p-3.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-heading font-bold">{c.title}</span>
                          <span className="ml-2 text-muted-foreground">{c.desc}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-amber-400 tabular-nums">
                          +{c.xp} XP · {c.progress}/{c.target}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Achievement Badges */}
            <div className="bento-tile p-5 space-y-3">
              <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
                <Award className="h-4 w-4 text-amber-400" />
                My Achievement Badges ({gamification.badges.length})
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {gamification.badges.map((b) => (
                  <div key={b.badge_key} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background p-3.5 text-xs">
                    <div>
                      <div className="font-heading font-bold">{b.badge_name}</div>
                      <div className="text-[11px] text-muted-foreground">{b.description}</div>
                    </div>
                    <Trophy
                      className={`h-5 w-5 shrink-0 ${
                        b.badge_tier === 'gold' ? 'text-amber-400' : b.badge_tier === 'silver' ? 'text-slate-300' : 'text-orange-400'
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Fan Leaderboard */}
          <div className="bento-tile p-5 space-y-4 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <h2 className="font-heading text-base font-extrabold">Global Fan Leaderboard</h2>
            </div>
            {gamification.leaderboard.length === 0 ? (
              <p className="text-xs text-muted-foreground">Leaderboard updates as public fans earn matchday XP.</p>
            ) : (
              <div className="divide-y divide-border/50">
                {gamification.leaderboard.map((row) => (
                  <Link
                    key={row.userId}
                    to={`/u/${encodeURIComponent(row.username)}`}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs transition hover:text-primary"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-6 text-center font-mono font-bold text-muted-foreground tabular-nums">
                        #{row.rank}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-heading font-bold text-foreground">{row.displayName}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          @{row.username} · Lv.{row.level} · {row.streakDays}d streak
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono font-bold text-primary tabular-nums">
                      {row.xp.toLocaleString()} XP
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: ORGANIZED ACCOUNT SETTINGS                                   */}
      {/* =================================================================== */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="bento-tile h-fit p-3 lg:col-span-3">
            <nav className="space-y-1">
              {(
                [
                  { id: 'profile', label: 'Edit Profile', icon: User },
                  { id: 'security', label: 'Email, Password & Sessions', icon: Lock },
                  { id: 'personalization', label: 'Personalization & Feed', icon: Heart },
                  { id: 'appearance', label: 'Appearance & Language', icon: Palette },
                  { id: 'privacy', label: 'Privacy & Blocked Users', icon: Shield },
                ] as const
              ).map((s) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSettingsSec(s.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition ${
                      settingsSec === s.id
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-surface-2 hover:text-foreground'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-5 lg:col-span-9">
            {/* 4A. PROFILE EDIT */}
            {settingsSec === 'profile' && (
              <form onSubmit={handleSaveProfileDetails} className="bento-tile space-y-4 p-6">
                <h2 className="font-heading text-base font-extrabold">Profile Identity</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Display Name</label>
                    <input
                      value={editDisplayName}
                      onChange={(e) => setEditDisplayName(e.target.value)}
                      required
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Username (@handle)</label>
                    <input
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value)}
                      required
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Favorite Club</label>
                    <input
                      value={editFavClub}
                      onChange={(e) => setEditFavClub(e.target.value)}
                      placeholder="e.g. Arsenal, Real Madrid"
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Favorite National Team</label>
                    <input
                      value={editFavNational}
                      onChange={(e) => setEditFavNational(e.target.value)}
                      placeholder="e.g. Argentina, Bangladesh"
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Country / Region</label>
                    <input
                      value={editCountry}
                      onChange={(e) => setEditCountry(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Preferred Language</label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                    >
                      {LANGUAGE_OPTIONS.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label} ({l.native})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Bio</label>
                  <textarea
                    rows={3}
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    placeholder="Share your football story, favorite stadium memories, or tactical takes..."
                    className="w-full rounded-xl border border-border bg-background p-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground"
                >
                  {busy ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </form>
            )}

            {/* 4B. SECURITY, EMAIL, PASSWORD, SESSIONS & DELETE */}
            {settingsSec === 'security' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <form onSubmit={handleChangeEmail} className="bento-tile space-y-3 p-5">
                    <h3 className="font-heading text-sm font-bold">Change Email Address</h3>
                    <p className="text-xs text-muted-foreground">Current: {usr?.email}</p>
                    <input
                      type="email"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="New email address"
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs"
                    />
                    <input
                      type="password"
                      required
                      value={emailChangePwd}
                      onChange={(e) => setEmailChangePwd(e.target.value)}
                      placeholder="Confirm current password"
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs"
                    />
                    <button type="submit" className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground">
                      Update Email
                    </button>
                  </form>

                  <form onSubmit={handleChangePassword} className="bento-tile space-y-3 p-5">
                    <h3 className="font-heading text-sm font-bold">Change Password</h3>
                    <p className="text-xs text-muted-foreground">Auth provider: {usr?.authProvider || 'email'}</p>
                    <input
                      type="password"
                      required
                      value={currPwd}
                      onChange={(e) => setCurrPwd(e.target.value)}
                      placeholder="Current password"
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPwd}
                      onChange={(e) => setNewPwd(e.target.value)}
                      placeholder="New password (min 6 chars)"
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs"
                    />
                    <button type="submit" className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground">
                      Update Password
                    </button>
                  </form>
                </div>

                {/* Active Login Sessions across Web & Android */}
                <div className="bento-tile p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-heading text-sm font-bold">Active Login Sessions ({sessions.length})</h3>
                      <p className="text-xs text-muted-foreground">Manage signed-in Web browsers and Android APK devices.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeOtherSessions()}
                      className="h-8 rounded-lg border border-border bg-surface-2 px-3 text-xs font-semibold hover:border-live hover:text-live"
                    >
                      Sign Out Other Devices
                    </button>
                  </div>
                  <div className="divide-y divide-border/50 text-xs">
                    {sessions.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          {s.platform === 'android' || s.platform === 'ios' ? (
                            <Smartphone className="h-4 w-4 text-primary" />
                          ) : (
                            <Monitor className="h-4 w-4 text-muted-foreground" />
                          )}
                          <div>
                            <div className="font-semibold">
                              {s.deviceLabel} {s.isCurrent && <span className="text-primary">(This device)</span>}
                            </div>
                            <div className="text-[11px] text-muted-foreground font-mono">
                              IP {s.ipAddress || 'unknown'} · Active {new Date(s.lastActiveAt).toLocaleString()}
                            </div>
                          </div>
                        </div>
                        {!s.isCurrent && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeSession(s.id)}
                            className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold hover:border-live hover:text-live"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Delete Account */}
                <div className="bento-tile border-live/30 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-heading text-sm font-bold text-live">Delete Account Permanently</h3>
                      <p className="text-xs text-muted-foreground">
                        Removes your profile, follows, saved articles, sessions, and notifications from our database.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen((v) => !v)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-live/40 bg-live/10 px-3 text-xs font-bold text-live"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Account
                    </button>
                  </div>
                  {confirmDeleteOpen && (
                    <form onSubmit={handleDeleteAccount} className="flex flex-wrap items-center gap-2 pt-2">
                      <input
                        type="password"
                        required
                        value={deletePwd}
                        onChange={(e) => setDeletePwd(e.target.value)}
                        placeholder="Enter your password to confirm deletion"
                        className="h-9 flex-1 rounded-lg border border-live/40 bg-background px-3 text-xs"
                      />
                      <button type="submit" className="h-9 rounded-lg bg-live px-4 text-xs font-bold text-white">
                        Confirm Permanent Deletion
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {/* 4C. PERSONALIZATION & FEED */}
            {settingsSec === 'personalization' && (
              <div className="bento-tile space-y-4 p-6">
                <h2 className="font-heading text-base font-extrabold">Feed &amp; Matchday Personalization</h2>
                <div className="divide-y divide-border/50 text-xs">
                  {[
                    { label: 'Prioritize Live Matches in Personal Feed', val: feedPrioritizeLive, set: setFeedPrioritizeLive },
                    { label: 'Show Personalized News Stories', val: feedShowNews, set: setFeedShowNews },
                    { label: 'Show Transfer Tracker Updates', val: feedShowTransfers, set: setFeedShowTransfers },
                    { label: 'Show Video Highlights', val: feedShowHighlights, set: setFeedShowHighlights },
                    { label: 'Spoiler-Free Score Masking', val: spoilerFree, set: () => toggleSpoilerFree() },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-4 py-3">
                      <span className="font-semibold">{item.label}</span>
                      <button
                        type="button"
                        onClick={() => item.set(!item.val)}
                        className={`h-8 min-w-[64px] rounded-lg px-3 font-bold transition ${
                          item.val ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                        }`}
                      >
                        {item.val ? 'On' : 'Off'}
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Odds Display Format</label>
                    <select
                      value={oddsFormat}
                      onChange={(e) => setOddsFormat(e.target.value as 'decimal' | 'fractional' | 'american')}
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                    >
                      <option value="decimal">Decimal (2.10)</option>
                      <option value="fractional">Fractional (11/10)</option>
                      <option value="american">American (+110)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Kick-off Timezone</label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                    >
                      {!TIMEZONES.includes(timezone) && <option value={timezone}>{timezone}</option>}
                      {TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSavePreferences()}
                  className="h-10 rounded-xl bg-primary px-5 font-heading text-xs font-extrabold text-primary-foreground"
                >
                  Save &amp; Sync Preferences
                </button>
              </div>
            )}

            {/* 4D. APPEARANCE & LANGUAGE */}
            {settingsSec === 'appearance' && (
              <div className="bento-tile space-y-5 p-6">
                <h2 className="font-heading text-base font-extrabold">Appearance, Accent Colors &amp; Language</h2>
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-muted-foreground">Theme Mode</div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'dark', label: 'Dark Mode', icon: Moon },
                        { id: 'light', label: 'Light Mode', icon: Sun },
                        { id: 'system', label: 'System Default', icon: Monitor },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setThemePreference(m.id as ThemePreference);
                            void handleSavePreferences({ themeMode: m.id });
                          }}
                          className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition ${
                            themePreference === m.id
                              ? 'bg-primary text-primary-foreground'
                              : 'border border-border bg-surface-2 text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-muted-foreground">Accent Color</div>
                  <div className="flex flex-wrap gap-2.5">
                    {Object.entries(ACCENT_PRESETS).map(([key, preset]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setAccentColor(key);
                          void handleSavePreferences({ accentColor: key });
                        }}
                        className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition ${
                          accentColor === key ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-background text-muted-foreground'
                        }`}
                      >
                        <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: preset.swatch }} />
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <Globe className="h-3.5 w-3.5" />
                    Language (English · বাংলা · Global)
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {LANGUAGE_OPTIONS.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          setLanguage(l.code);
                          void apiFetch('/api/profile/details', {
                            method: 'PUT',
                            token: userToken,
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ preferredLanguage: l.code }),
                          }).then(() => refreshProfileBundle());
                        }}
                        className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                          language === l.code
                            ? 'border-primary bg-primary/15 font-bold text-foreground'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <div>{l.native}</div>
                        <div className="text-[10px] opacity-75">{l.label}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 4E. PRIVACY & BLOCKED USERS */}
            {settingsSec === 'privacy' && (
              <div className="bento-tile space-y-5 p-6">
                <h2 className="font-heading text-base font-extrabold">Privacy &amp; Community Safety</h2>
                <div className="divide-y divide-border/50 text-xs">
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <div className="font-bold">Public Fan Profile</div>
                      <div className="text-muted-foreground">Allow other fans to view your badges, favorite clubs, and leaderboard rank at /u/{usr?.username}.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !editIsPublic;
                        setEditIsPublic(next);
                        void apiFetch('/api/profile/details', {
                          method: 'PUT',
                          token: userToken,
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ isPublic: next }),
                        }).then(() => refreshProfileBundle());
                      }}
                      className={`h-8 min-w-[74px] rounded-lg px-3 font-bold ${
                        editIsPublic ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                      }`}
                    >
                      {editIsPublic ? 'Public' : 'Private'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <div className="font-bold">Show Recent Match Comments on Profile</div>
                      <div className="text-muted-foreground">Display your matchday discussion activity on your public profile.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !editShowActivity;
                        setEditShowActivity(next);
                        void apiFetch('/api/profile/details', {
                          method: 'PUT',
                          token: userToken,
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ showActivity: next }),
                        }).then(() => refreshProfileBundle());
                      }}
                      className={`h-8 min-w-[74px] rounded-lg px-3 font-bold ${
                        editShowActivity ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground'
                      }`}
                    >
                      {editShowActivity ? 'Visible' : 'Hidden'}
                    </button>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border/60 pt-4">
                  <h3 className="font-heading text-sm font-bold">
                    Blocked Users ({profileBundle?.blockedUsers.length || 0})
                  </h3>
                  {!profileBundle?.blockedUsers.length ? (
                    <p className="text-xs text-muted-foreground">You haven&apos;t blocked any users.</p>
                  ) : (
                    <div className="divide-y divide-border/50 text-xs">
                      {profileBundle.blockedUsers.map((b) => (
                        <div key={b.blocked_user_id} className="flex items-center justify-between py-2.5">
                          <div>
                            <span className="font-bold">{b.display_name}</span>
                            <span className="ml-2 text-muted-foreground">@{b.username}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleUnblockUser(b.blocked_user_id)}
                            className="rounded-lg border border-border px-3 py-1 font-semibold hover:border-primary"
                          >
                            Unblock
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
