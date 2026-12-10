import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Calendar,
  Download,
  Home,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Radio,
  Search,
  Shield,
  ShieldCheck,
  Smartphone,
  Star,
  Sun,
  Trophy,
  Tv,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isNativeApp, syncStatusBarTheme } from '../lib/nativeRuntime';
import { CommandSearchModal } from './CommandSearchModal';
import { GoalCelebrationOverlay } from './MatchLiveVisuals';
import { Wordmark } from './Wordmark';
import type { LiveMatchEventAlert } from '../types';

export const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    theme,
    toggleTheme,
    appRelease,
    siteSettings,
    brandState,
    account,
    adminToken,
    signOutUser,
    favorites,
    matchAlerts,
    liveNotifications,
    unreadNotifications,
    dismissLiveNotification,
    liveMatchesById,
  } = useApp();
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const runningInApk = isNativeApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [iosModalOpen, setIosModalOpen] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [activeGoalPopup, setActiveGoalPopup] = useState<LiveMatchEventAlert | null>(null);
  const seenGoalIdsRef = React.useRef<Set<string>>(new Set());
  const location = useLocation();
  const navigate = useNavigate();

  // Strictly show GOAL popup ONLY for matches the user explicitly marked with Bell (Alarm) or Star (Favorite)
  useEffect(() => {
    const trackedMatchIds = new Set<string>([
      ...(matchAlerts || []).map((a) => a.matchId),
      ...(favorites?.matches || []),
    ]);
    const matches = Object.values(liveMatchesById || {});
    for (const m of matches) {
      const ev = m?.last_event;
      if (!ev || ev.type !== 'goal' || !ev.id) continue;
      if (!trackedMatchIds.has(m.id)) {
        // Silently mark untracked goals as seen so global popups NEVER appear for untracked matches
        seenGoalIdsRef.current.add(ev.id);
        continue;
      }
      if (!seenGoalIdsRef.current.has(ev.id)) {
        seenGoalIdsRef.current.add(ev.id);
        const ageMs = ev.timestamp ? Date.now() - Date.parse(ev.timestamp) : 0;
        if (Number.isFinite(ageMs) && ageMs < 90_000) {
          setActiveGoalPopup(ev);
          break;
        }
      }
    }
  }, [liveMatchesById, matchAlerts, favorites?.matches]);

  useEffect(() => {
    syncStatusBarTheme(theme);
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setDrawerOpen(false);
        setIosModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-close mobile drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const isEmbed = new URLSearchParams(location.search).get('embed') === '1';
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isAdminUser = Boolean(account.isAdmin || adminToken);

  const enableLiveTv = siteSettings?.enableLiveTv ?? true;
  const brandName = siteSettings?.siteName || appRelease?.appDisplayName || 'GoalLive';
  const activeIconUrl = brandState?.activeAssets?.icon || '/icon.svg';
  const activeLogoUrl = brandState?.activeAssets?.logo || '';
  const activeConceptName = brandState?.activeConcept?.name || 'Torii Goal';
  const useUploadedLogo = Boolean(
    brandState?.slotOverrides?.logo || brandState?.activeConcept?.uploadedAssets?.logo
  );

  const primaryNav = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/live', label: 'Live', icon: Radio },
    { to: '/standings', label: 'Tables', icon: Trophy },
    ...(enableLiveTv ? [{ to: '/tv', label: 'Live TV', icon: Tv }] : []),
    { to: '/teams', label: 'Clubs', icon: Shield },
    { to: '/players', label: 'Players', icon: Users },
  ];

  const isSafeInternalLink = (url: string) => url.startsWith('/') && !url.startsWith('//');
  const isSafeExternalLink = (url: string) => /^https?:\/\//i.test(url);

  // Full-bleed dedicated workspace when Admin is authenticated inside /admin
  if (isAdminRoute && isAdminUser) {
    return <div className="min-h-dvh-screen bg-background text-foreground">{children}</div>;
  }

  return (
    <div className="min-h-dvh-screen overflow-x-clip bg-background text-foreground">
      {/* Top Mobile / Desktop Push Notification Toast Banner */}
      {liveNotifications.length > 0 && (
        <div className="safe-pt pointer-events-none fixed inset-x-0 top-2 z-50 mx-auto flex max-w-md flex-col gap-2 px-3">
          {liveNotifications.map((notif) => (
            <div
              key={notif.id}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-primary/40 bg-surface/95 p-3.5 shadow-2xl backdrop-blur-lg"
            >
              <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                <BellRing className="h-4 w-4" />
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissLiveNotification(notif.id);
                  if (notif.matchId) navigate(`/matches/${notif.matchId}`);
                  else navigate('/notifications');
                }}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-heading text-xs font-extrabold text-foreground">
                    {notif.title}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-primary tabular-nums">
                    {notif.statusLabel}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {notif.body}
                </p>
              </button>
              <button
                type="button"
                onClick={() => dismissLiveNotification(notif.id)}
                aria-label="Dismiss notification"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {!isOnline && (
        <div className="safe-pt sticky top-0 z-40 flex items-center justify-center gap-2 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-300 backdrop-blur">
          Offline Mode — Cached scores and saved channels remain active.
        </div>
      )}

      {/* Admin Announcement Bar */}
      {!isEmbed && siteSettings?.announcementEnabled && siteSettings.announcementText && !announcementDismissed && (
        <div className="safe-pt border-b border-primary/25 bg-primary/15 px-4 py-2 text-xs text-foreground">
          <div className="mx-auto flex max-w-[1640px] items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Megaphone className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate font-semibold">{siteSettings.announcementText}</span>
              {siteSettings.announcementLink &&
                (isSafeInternalLink(siteSettings.announcementLink) ? (
                  <Link
                    to={siteSettings.announcementLink}
                    className="shrink-0 font-bold text-primary underline underline-offset-2"
                  >
                    Open
                  </Link>
                ) : isSafeExternalLink(siteSettings.announcementLink) ? (
                  <a
                    href={siteSettings.announcementLink}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 font-bold text-primary underline underline-offset-2"
                  >
                    Learn more
                  </a>
                ) : null)}
            </div>
            <button
              type="button"
              onClick={() => setAnnouncementDismissed(true)}
              aria-label="Dismiss announcement"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Top Header (Responsive from 320px mobile phones & Android APK to 4K desktops) */}
      <header className="safe-pt sticky top-0 z-30 border-b border-border/60 bg-background/95 backdrop-blur-md">
        <div className="safe-px mx-auto flex h-14 max-w-[1640px] items-center justify-between gap-2 sm:gap-3 lg:h-16 lg:px-6 2xl:px-8">
          {/* Zone 1: Brand + Primary Nav */}
          <div className="flex min-w-0 items-center gap-3 xl:gap-6">
            <Link to="/" aria-label={`${brandName} Home`} className="shrink-0">
              <Wordmark
                name={brandName}
                iconUrl={activeIconUrl}
                logoUrl={activeLogoUrl}
                useUploadedLogo={useUploadedLogo}
                conceptName={activeConceptName}
              />
            </Link>

            <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
              {primaryNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-semibold transition-colors xl:px-3 ${
                      isActive
                        ? 'bg-primary/15 text-primary'
                        : 'text-muted-foreground hover:bg-surface-2 hover:text-foreground'
                    }`
                  }
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          {/* Zone 2: Clean Utility, Real-Time Search, Install App & Sign Up */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Advanced Real-Time Search (Ctrl+K)"
              title="Search Teams, Players, Live Matches, Leagues & TV (Ctrl+K)"
              className="group inline-flex h-9 items-center justify-between gap-2 rounded-xl border border-border/80 bg-surface/90 px-2.5 text-xs text-muted-foreground shadow-sm transition-all hover:border-primary/60 hover:bg-surface-2 hover:text-foreground active:scale-[0.98] sm:h-10 sm:w-44 sm:px-3 md:w-52 lg:w-56 xl:w-64"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Search className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:scale-105" />
                <span className="hidden truncate font-medium min-[390px]:inline sm:hidden">Search</span>
                <span className="hidden truncate font-medium sm:inline">Search clubs, players...</span>
              </span>
              <span className="hidden shrink-0 items-center gap-1.5 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-primary live-dot" aria-hidden="true" />
                <kbd className="hidden rounded border border-border/80 bg-background/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground lg:inline">
                  Ctrl K
                </kbd>
              </span>
            </button>

            <Link
              to="/notifications"
              aria-label="Matchday Alerts"
              title="Matchday Alerts"
              className="relative hidden h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-surface text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary sm:inline-flex"
            >
              <Bell className="h-4 w-4" />
              {(unreadNotifications > 0 || matchAlerts.length > 0) && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-[16px] place-items-center rounded-full bg-primary px-1 font-mono text-[10px] font-bold text-primary-foreground tabular-nums">
                  {unreadNotifications > 0 ? Math.min(99, unreadNotifications) : matchAlerts.length}
                </span>
              )}
            </Link>

            <Link
              to="/favorites"
              aria-label="Favorites"
              title="Favorites"
              className="hidden h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-surface text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary md:inline-flex"
            >
              <Star className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/70 bg-surface text-muted-foreground transition-colors hover:text-foreground sm:h-10 sm:w-10"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-primary" /> : <Moon className="h-4 w-4" />}
            </button>

            {!runningInApk && !isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                aria-label="Install GoalLive App"
                title="Install GoalLive App"
                className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary/40 bg-primary/10 px-2.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-primary-foreground sm:inline-flex sm:h-10 sm:px-3"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Install App</span>
              </button>
            )}

            {!runningInApk && !isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setIosModalOpen(true)}
                aria-label="Install on iOS"
                title="Install on iPhone / iPad"
                className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary/40 bg-primary/10 px-2.5 text-xs font-bold text-primary sm:inline-flex sm:h-10 sm:px-3"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Install iOS</span>
              </button>
            )}

            {!account.signedIn || isAdminUser ? (
              <Link
                to="/register"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-3 text-xs font-extrabold text-primary-foreground shadow-sm shadow-primary/25 transition-all hover:opacity-95 active:scale-[0.98] sm:h-10 sm:px-4"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Sign Up</span>
              </Link>
            ) : (
              <div className="flex items-center gap-1 sm:gap-1.5">
                <Link
                  to="/account"
                  className="inline-flex h-9 max-w-[110px] shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-surface px-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 sm:h-10 sm:max-w-[160px] sm:px-3"
                >
                  {account.avatarUrl ? (
                    <img
                      src={account.avatarUrl}
                      alt={account.name}
                      className="h-5 w-5 shrink-0 rounded-full object-cover ring-1 ring-primary/40"
                    />
                  ) : (
                    <User className="h-3.5 w-3.5 shrink-0 text-primary" />
                  )}
                  <span className="truncate">{account.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  aria-label="Sign Out"
                  title="Sign Out"
                  className="hidden h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-surface text-muted-foreground transition-colors hover:border-live hover:text-live sm:inline-flex"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Maintenance Notice Banner */}
      {siteSettings?.maintenanceMode && !isAdminRoute && (
        <div className="mx-auto max-w-[1640px] px-4 pt-4 sm:px-6 lg:px-8">
          <div className="bento-tile flex flex-wrap items-center justify-between gap-3 border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{siteSettings.maintenanceMessage}</span>
            </div>
            {isAdminUser && (
              <Link to="/admin" className="font-bold text-primary hover:underline">
                Admin Console →
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Main Content (Safe-area aware for notched iOS, Android APK & gesture bars) */}
      <main className="safe-px safe-main-pb mx-auto max-w-[1640px] pt-3 sm:pt-4 lg:pt-6 2xl:px-8">
        {children}
      </main>

      {/* Desktop / Smart TV Footer (Admin link strictly hidden from non-admins) */}
      {!isEmbed && (
        <footer className="hidden border-t border-border/60 bg-surface/40 py-8 lg:block">
          <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-4 px-6 text-xs text-muted-foreground 2xl:px-8">
            <div className="flex items-center gap-3">
              <Wordmark
                compact
                name={brandName}
                iconUrl={activeIconUrl}
                logoUrl={activeLogoUrl}
                useUploadedLogo={useUploadedLogo}
                conceptName={activeConceptName}
              />
              <span>
                {siteSettings?.tagline || 'Live Football Scores · Multi-Device TV, Web, Android & Apple'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <Link to="/leagues" className="hover:text-foreground">Competitions</Link>
              <Link to="/teams" className="hover:text-foreground">Clubs</Link>
              <Link to="/players" className="hover:text-foreground">Players</Link>
              {enableLiveTv && <Link to="/tv" className="hover:text-foreground">Live TV</Link>}
              {enableLiveTv && <Link to="/iptv" className="hover:text-foreground">IPTV Playlists</Link>}
              <Link to="/app-download" className="hover:text-foreground">Apps (APK, iOS &amp; TV)</Link>
              <Link to="/notifications" className="hover:text-foreground">Match Alerts</Link>
              {isAdminUser && (
                <Link to="/admin" className="font-semibold text-primary hover:underline">
                  Admin Dashboard
                </Link>
              )}
              <Link to="/privacy" className="hover:text-foreground">Privacy</Link>
            </div>
          </div>
        </footer>
      )}

      {/* Mobile, Tablet & Android APK Bottom Thumb-Zone Navigation Dock (< 1024px) */}
      <nav
        aria-label="Mobile Navigation"
        className="safe-pb fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-background/95 shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.45)] backdrop-blur-lg lg:hidden"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-5 items-center">
          {[
            { to: '/', label: 'Matches', icon: Home },
            { to: '/live', label: 'Live', icon: Radio },
            { to: '/standings', label: 'Tables', icon: Trophy },
            ...(enableLiveTv
              ? [{ to: '/tv', label: 'Live TV', icon: Tv }]
              : [{ to: '/teams', label: 'Clubs', icon: Shield }]),
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `tap-44 relative flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold transition-colors sm:text-[11px] ${
                  isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 h-0.5 w-9 rounded-full bg-primary shadow-[0_0_8px_rgba(34,197,94,0.75)]"
                    />
                  )}
                  <span
                    className={`grid h-7 w-11 place-items-center rounded-xl transition-colors ${
                      isActive ? 'bg-primary/15' : ''
                    }`}
                  >
                    <item.icon className={`h-[18px] w-[18px] transition-transform ${isActive ? 'scale-105' : ''}`} />
                  </span>
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open More Menu"
            className="tap-44 relative flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:text-foreground active:scale-95 sm:text-[11px]"
          >
            <span className="grid h-7 w-11 place-items-center rounded-xl">
              <Menu className="h-[18px] w-[18px]" />
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile & APK Bottom Sheet Drawer (Admin tile strictly visible ONLY to Admin) */}
      {drawerOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/65 backdrop-blur-sm lg:hidden"
        >
          <div className="safe-pb max-h-[86dvh] overflow-y-auto rounded-t-3xl border-t border-border bg-surface px-4 pb-6 pt-3 sm:px-6">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
            <div className="mb-4 flex items-center justify-between">
              <Wordmark
                name={brandName}
                iconUrl={activeIconUrl}
                logoUrl={activeLogoUrl}
                useUploadedLogo={useUploadedLogo}
                conceptName={activeConceptName}
              />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="tap-44 inline-flex items-center justify-center rounded-full bg-surface-2"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setCmdOpen(true);
              }}
              className="mb-3 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-primary/35 bg-background/90 px-3.5 text-xs font-semibold text-muted-foreground transition hover:border-primary/60 hover:text-foreground"
            >
              <span className="flex items-center gap-2">
                <Search className="h-4 w-4 text-primary" />
                <span>Search clubs, players, live matches...</span>
              </span>
              <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                LIVE
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[
                { to: '/matches', label: 'All Fixtures', icon: Calendar },
                { to: '/multi-match', label: 'Multi-Match Pinboard', icon: LayoutGrid },
                { to: '/standings', label: 'Tables & Brackets', icon: Trophy },
                { to: '/leagues', label: 'Competitions', icon: Users },
                { to: '/teams', label: 'Clubs & Squads', icon: Shield },
                { to: '/players', label: 'Players Directory', icon: Star },
                ...(enableLiveTv ? [{ to: '/iptv', label: 'IPTV Playlists', icon: Tv }] : []),
                { to: '/favorites', label: 'Favorites', icon: Star },
                { to: '/notifications', label: `Alerts${matchAlerts.length ? ` (${matchAlerts.length})` : ''}`, icon: Bell },
                { to: '/app-download', label: 'Apps (APK / iOS / TV)', icon: Smartphone },
                ...(!account.signedIn
                  ? [{ to: '/register', label: 'Sign Up', icon: UserPlus }]
                  : [{ to: '/account', label: 'My Profile', icon: User }]),
                ...(isAdminUser ? [{ to: '/admin', label: 'Admin Dashboard', icon: ShieldCheck }] : []),
                { to: '/privacy', label: 'Privacy Policy', icon: Shield },
              ].map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setDrawerOpen(false)}
                  className="bento-tile flex min-h-[48px] items-center gap-2.5 px-3 py-2.5 text-xs font-semibold hover:border-primary/40 sm:text-sm"
                >
                  <item.icon className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate">{item.label}</span>
                </Link>
              ))}
            </div>
            {account.signedIn && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  void signOutUser();
                }}
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-2 text-xs font-bold text-muted-foreground hover:text-live"
              >
                <LogOut className="h-4 w-4" />
                Sign Out ({account.email})
              </button>
            )}
            {!runningInApk && appRelease?.hasDirectApk && appRelease.directApkUrl && !isIOS && (
              <a
                href={appRelease.directApkUrl}
                download={`GoalLive-v${appRelease.version}.apk`}
                onClick={() => setDrawerOpen(false)}
                className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary font-heading text-sm font-extrabold text-primary-foreground"
              >
                <Download className="h-4 w-4" />
                Download Android APK (v{appRelease.version})
              </a>
            )}
            {!runningInApk && !isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  void install();
                }}
                className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/15 font-heading text-sm font-bold text-primary"
              >
                <Download className="h-4 w-4" />
                Install App on Device
              </button>
            )}
            {!runningInApk && !isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setIosModalOpen(true);
                }}
                className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/15 font-heading text-sm font-bold text-primary"
              >
                <Download className="h-4 w-4" />
                Install on iPhone / iPad
              </button>
            )}
          </div>
        </div>
      )}

      {/* iOS Safari Install Guide Modal (strictly click-triggered, never auto-opened) */}
      {iosModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bento-tile w-full max-w-sm bg-surface p-6">
            <h3 className="font-heading text-lg font-bold">Install {brandName} on iPhone / iPad</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.<br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setIosModalOpen(false)}
              className="mt-4 min-h-[44px] w-full rounded-xl bg-primary font-heading text-sm font-bold text-primary-foreground"
            >
              Got it
            </button>
          </div>
        </div>
      )}
      {/* Ctrl+K Global Command Search Modal */}
      <CommandSearchModal open={cmdOpen} onClose={() => setCmdOpen(false)} />
      {/* Global 3D Live GOAL Celebration Popup */}
      <GoalCelebrationOverlay
        event={activeGoalPopup}
        onDismiss={() => setActiveGoalPopup(null)}
        onOpenMatch={(id) => navigate(`/matches/${id}`)}
      />
    </div>
  );
};
