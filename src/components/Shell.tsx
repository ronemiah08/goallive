import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  BellRing,
  Calendar,
  Download,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  LayoutGrid,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Newspaper,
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
import { CommandSearchModal } from './CommandSearchModal';
import { Wordmark } from './Wordmark';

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
    matchAlerts,
    liveNotifications,
    unreadNotifications,
    dismissLiveNotification,
    oddsFormat,
    cycleOddsFormat,
    spoilerFree,
    toggleSpoilerFree,
    pinnedMatchIds,
    tvMode,
    toggleTvMode,
  } = useApp();
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [iosModalOpen, setIosModalOpen] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
    { to: '/news', label: 'News', icon: Newspaper },
    { to: '/compare', label: 'Compare', icon: ArrowLeftRight },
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

      {/* Top Header */}
      <header className="safe-pt sticky top-0 z-30 border-b border-border/60 bg-background/95 backdrop-blur-md">
        <div className="safe-px mx-auto flex h-14 max-w-[1640px] items-center justify-between gap-3 lg:h-16 lg:px-6 2xl:px-8">
          {/* Zone 1: Brand + Primary Nav */}
          <div className="flex min-w-0 items-center gap-4 xl:gap-6">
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

          {/* Zone 2: Utility & Auth Actions (Ctrl+K Search, Odds Format, Spoiler-Free, Login/Sign Up/Reset) */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Global Command Search (Ctrl+K)"
              title="Search Matches, Teams, Players, Venues, TV Channels (Ctrl+K)"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-border/70 bg-surface px-2.5 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground sm:h-10"
            >
              <Search className="h-4 w-4 text-primary" />
              <span className="hidden xl:inline">Search...</span>
              <kbd className="hidden rounded border border-border/80 bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground 2xl:inline">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={cycleOddsFormat}
              title={`Odds Format: ${oddsFormat.toUpperCase()} (click to switch Decimal / Fractional / American)`}
              className="hidden h-10 items-center rounded-lg border border-border/70 bg-surface px-2.5 font-mono text-[11px] font-bold uppercase text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary md:inline-flex"
            >
              {oddsFormat === 'decimal' ? 'DEC' : oddsFormat === 'fractional' ? 'FRAC' : 'US'}
            </button>

            <button
              type="button"
              onClick={toggleSpoilerFree}
              aria-pressed={spoilerFree}
              title={spoilerFree ? 'Spoiler-Free Mode ON (live scores masked)' : 'Enable Spoiler-Free Mode'}
              className={`hidden h-10 w-10 items-center justify-center rounded-lg border transition-colors xl:inline-flex ${
                spoilerFree
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-400'
                  : 'border-border/70 bg-surface text-muted-foreground hover:border-primary/50 hover:text-foreground'
              }`}
            >
              {spoilerFree ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>

            {pinnedMatchIds.length > 0 && (
              <Link
                to="/multi-match"
                title="Open Multi-Match Split Tracker"
                className="relative hidden h-10 items-center gap-1 rounded-lg border border-[#3B82F6]/50 bg-[#3B82F6]/15 px-2.5 text-xs font-bold text-[#3B82F6] transition hover:bg-[#3B82F6] hover:text-white lg:inline-flex"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="tabular-nums">{pinnedMatchIds.length}</span>
              </Link>
            )}

            <button
              type="button"
              onClick={toggleTvMode}
              title={tvMode ? 'Exit Smart TV 10-Foot Mode' : 'Smart TV 10-Foot Mode'}
              className={`hidden h-10 w-10 items-center justify-center rounded-lg border transition-colors 2xl:inline-flex ${
                tvMode
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border/70 bg-surface text-muted-foreground hover:border-primary/50 hover:text-foreground'
              }`}
            >
              <Tv className="h-4 w-4" />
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

            {!account.signedIn ? (
              <div className="flex items-center gap-1 sm:gap-1.5">
                <Link
                  to="/login"
                  className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border/70 bg-surface px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 hover:text-primary sm:h-10 sm:px-3"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Login</span>
                </Link>
                <Link
                  to="/register"
                  className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-primary px-2.5 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90 sm:h-10 sm:px-3.5"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Sign Up</span>
                </Link>
                <Link
                  to="/reset-password"
                  title="Reset Password"
                  className="hidden h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground xl:inline-flex"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                {isAdminUser && (
                  <Link
                    to="/admin"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90 sm:h-10"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Admin</span>
                  </Link>
                )}
                <Link
                  to="/account"
                  className="inline-flex h-9 max-w-[155px] shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-surface px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 sm:h-10 sm:px-3"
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

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="hidden h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary/40 bg-primary/10 px-3 text-xs font-bold text-primary transition hover:bg-primary hover:text-primary-foreground 2xl:inline-flex"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            )}

            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setIosModalOpen(true)}
                className="hidden h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary/40 bg-primary/10 px-3 text-xs font-bold text-primary 2xl:inline-flex"
              >
                <Download className="h-3.5 w-3.5" />
                iOS App
              </button>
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

      {/* Main Content */}
      <main className="safe-px mx-auto max-w-[1640px] pb-24 pt-4 sm:px-6 lg:pb-12 lg:pt-6 2xl:px-8">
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
              {enableLiveTv && <Link to="/tv" className="hover:text-foreground">Live TV</Link>}
              {enableLiveTv && <Link to="/iptv" className="hover:text-foreground">IPTV Playlists</Link>}
              <Link to="/app-download" className="hover:text-foreground">Apps (APK, iOS &amp; TV)</Link>
              <Link to="/notifications" className="hover:text-foreground">Match Alerts</Link>
              <Link to="/reset-password" className="hover:text-foreground">Reset Password</Link>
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

      {/* Mobile & Tablet Bottom Thumb-Zone Navigation Dock (< 1024px) */}
      <nav
        aria-label="Mobile Navigation"
        className="safe-pb fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-background/95 backdrop-blur-lg lg:hidden"
      >
        <div className="grid grid-cols-5 items-center">
          {[
            { to: '/', label: 'Matches', icon: Home },
            { to: '/live', label: 'Live', icon: Radio },
            ...(enableLiveTv
              ? [{ to: '/tv', label: 'TV Guide', icon: Tv }]
              : [{ to: '/standings', label: 'Tables', icon: Trophy }]),
            { to: '/news', label: 'News', icon: Newspaper },
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `tap-44 flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-semibold ${
                  isActive ? 'text-primary' : 'text-muted-foreground'
                }`
              }
            >
              <item.icon className="h-5 w-5" />
              <span>{item.label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="tap-44 flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <Menu className="h-5 w-5" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile More Drawer (Admin tile strictly visible ONLY to Admin) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/65 backdrop-blur-sm lg:hidden">
          <div className="safe-pb max-h-[84dvh] overflow-y-auto rounded-t-3xl border-t border-border bg-surface p-5">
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
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[
                { to: '/matches', label: 'All Fixtures', icon: Calendar },
                { to: '/multi-match', label: 'Multi-Match Pinboard', icon: LayoutGrid },
                { to: '/standings', label: 'Tables & Brackets', icon: Trophy },
                { to: '/leagues', label: 'Competitions', icon: Users },
                { to: '/transfers', label: 'Transfer Centre', icon: Newspaper },
                { to: '/compare', label: 'Player Compare', icon: ArrowLeftRight },
                { to: '/teams', label: 'Clubs', icon: Users },
                { to: '/players', label: 'Top Scorers', icon: Star },
                ...(enableLiveTv ? [{ to: '/iptv', label: 'IPTV Playlists', icon: Tv }] : []),
                { to: '/favorites', label: 'Favorites', icon: Star },
                { to: '/notifications', label: `Alerts${matchAlerts.length ? ` (${matchAlerts.length})` : ''}`, icon: Bell },
                { to: '/app-download', label: 'Apps (APK / iOS / TV)', icon: Smartphone },
                ...(!account.signedIn
                  ? [
                      { to: '/login', label: 'Login', icon: LogIn },
                      { to: '/register', label: 'Sign Up', icon: UserPlus },
                      { to: '/reset-password', label: 'Reset Password', icon: KeyRound },
                    ]
                  : [{ to: '/account', label: 'My Profile', icon: User }]),
                ...(isAdminUser ? [{ to: '/admin', label: 'Admin Dashboard', icon: ShieldCheck }] : []),
                { to: '/privacy', label: 'Privacy Policy', icon: Shield },
              ].map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setDrawerOpen(false)}
                  className="bento-tile flex min-h-[48px] items-center gap-2.5 px-3 py-2.5 text-sm font-semibold hover:border-primary/40"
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
            {appRelease?.hasDirectApk && appRelease.directApkUrl && !isIOS && (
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
            {!isInstalled && isInstallable && (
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
    </div>
  );
};
