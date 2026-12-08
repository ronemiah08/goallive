import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Download,
  Home,
  Megaphone,
  Menu,
  Moon,
  Radio,
  Search,
  Settings,
  Shield,
  Smartphone,
  Star,
  Sun,
  Trophy,
  Tv,
  User,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Wordmark } from './Wordmark';

export const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    theme,
    toggleTheme,
    appRelease,
    siteSettings,
    brandState,
  } = useApp();
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [iosModalOpen, setIosModalOpen] = useState(false);
  const [apkBannerDismissed, setApkBannerDismissed] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isEmbed = new URLSearchParams(location.search).get('embed') === '1';

  const enableLiveTv = siteSettings?.enableLiveTv ?? true;
  const brandName = siteSettings?.siteName || appRelease?.appDisplayName || 'GoalLive';
  const activeIconUrl = brandState?.activeAssets?.icon || '/icon.svg';
  const activeLogoUrl = brandState?.activeAssets?.logo || '';
  const activeAppIconUrl = brandState?.activeAssets?.['app-icon'] || '/pwa-192x192.png';
  const activeConceptName = brandState?.activeConcept?.name || 'Torii Goal';
  const useUploadedLogo = Boolean(
    brandState?.slotOverrides?.logo || brandState?.activeConcept?.uploadedAssets?.logo
  );

  const primaryNav = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/live', label: 'Live', icon: Radio },
    { to: '/matches', label: 'Matches', icon: Calendar },
    { to: '/standings', label: 'Tables', icon: Trophy },
    { to: '/leagues', label: 'Competitions', icon: Users },
    ...(enableLiveTv ? [{ to: '/tv', label: 'Live TV', icon: Tv }] : []),
  ];

  const isSafeInternalLink = (url: string) => url.startsWith('/') && !url.startsWith('//');
  const isSafeExternalLink = (url: string) => /^https?:\/\//i.test(url);

  return (
    <div className="min-h-dvh-screen bg-background text-foreground">
      {!isOnline && (
        <div className="safe-pt sticky top-0 z-50 flex items-center justify-center gap-2 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-300 backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-amber-400 live-dot" />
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
      <header className="safe-pt sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur-md">
        <div className="safe-px mx-auto flex h-14 max-w-[1640px] items-center justify-between gap-3 lg:h-16 lg:px-6 2xl:px-8">
          <div className="flex items-center gap-5 xl:gap-7">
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
                    `inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-2 text-sm font-semibold transition-colors xl:px-3 ${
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

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => navigate('/search')}
              aria-label="Search matches, teams, players, and TV channels"
              className="tap-44 inline-flex items-center justify-center gap-2 rounded-lg border border-border/70 bg-surface px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground sm:px-3"
            >
              <Search className="h-4 w-4" />
              <span className="hidden md:inline">Search</span>
            </button>

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground shadow-sm transition hover:opacity-90 sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            )}

            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setIosModalOpen(true)}
                className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary/40 bg-primary/10 px-3 text-xs font-bold text-primary sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5" />
                iOS App
              </button>
            )}

            <Link
              to="/favorites"
              aria-label="Favorites"
              className="tap-44 hidden items-center justify-center rounded-lg border border-border/70 bg-surface text-muted-foreground hover:text-primary sm:inline-flex"
            >
              <Star className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="tap-44 inline-flex items-center justify-center rounded-lg border border-border/70 bg-surface text-muted-foreground transition-colors hover:text-foreground"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-primary" /> : <Moon className="h-4 w-4" />}
            </button>

            <Link
              to="/admin"
              aria-label="Admin Control Center"
              title="Admin Control Center"
              className="tap-44 hidden items-center justify-center rounded-lg border border-border/70 bg-surface text-muted-foreground hover:border-primary/50 hover:text-primary lg:inline-flex"
            >
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile / iOS / Android Quick Install Banner */}
      {appRelease?.showMobileApkBanner && !apkBannerDismissed && !isEmbed && (
        <div className="border-b border-primary/20 bg-primary/10 px-4 py-2 lg:hidden">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <img src={activeAppIconUrl} alt={brandName} className="h-7 w-7 shrink-0 rounded-lg object-cover" />
              <div className="min-w-0">
                <div className="truncate font-heading text-xs font-extrabold text-foreground">
                  {brandName} App v{appRelease.version}
                </div>
                <div className="truncate text-[10px] text-muted-foreground">
                  {isIOS
                    ? 'iPhone & iPad Ready · Tap Apps to Install'
                    : appRelease.hasDirectApk
                    ? 'Direct Android APK Ready'
                    : 'Android, iOS, Tablet & Smart TV Apps'}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {appRelease.hasDirectApk && appRelease.directApkUrl && !isIOS ? (
                <a
                  href={appRelease.directApkUrl}
                  download={`GoalLive-v${appRelease.version}.apk`}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-primary px-2.5 font-heading text-[11px] font-extrabold text-primary-foreground"
                >
                  <Download className="h-3 w-3" />
                  APK
                </a>
              ) : (
                <Link
                  to="/app-download"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-primary px-2.5 font-heading text-[11px] font-extrabold text-primary-foreground"
                >
                  <Download className="h-3 w-3" />
                  Get App
                </Link>
              )}
              <button
                type="button"
                onClick={() => setApkBannerDismissed(true)}
                aria-label="Dismiss app banner"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Maintenance Notice Banner (always leaves /admin accessible) */}
      {siteSettings?.maintenanceMode && !location.pathname.startsWith('/admin') && (
        <div className="mx-auto max-w-[1640px] px-4 pt-4 sm:px-6 lg:px-8">
          <div className="bento-tile flex flex-wrap items-center justify-between gap-3 border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{siteSettings.maintenanceMessage}</span>
            </div>
            <Link to="/admin" className="font-bold text-primary hover:underline">
              Admin Console →
            </Link>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="safe-px mx-auto max-w-[1640px] pb-24 pt-4 sm:px-6 lg:pb-12 lg:pt-6 2xl:px-8">
        {children}
      </main>

      {/* Desktop / Smart TV Footer */}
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
                {brandState?.activeConcept ? ` · Theme: ${brandState.activeConcept.name}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <Link to="/leagues" className="hover:text-foreground">Competitions</Link>
              {enableLiveTv && <Link to="/tv" className="hover:text-foreground">Live TV</Link>}
              {enableLiveTv && <Link to="/iptv" className="hover:text-foreground">IPTV Playlists</Link>}
              <Link to="/app-download" className="hover:text-foreground">All Apps (TV, Android, Apple)</Link>
              <Link to="/notifications" className="hover:text-foreground">Alerts</Link>
              <Link to="/admin" className="hover:text-foreground">Admin Control</Link>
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
            { to: '/', label: 'Home', icon: Home },
            { to: '/live', label: 'Live', icon: Radio },
            ...(enableLiveTv
              ? [{ to: '/tv', label: 'Live TV', icon: Tv }]
              : [{ to: '/matches', label: 'Matches', icon: Calendar }]),
            { to: '/standings', label: 'Tables', icon: Trophy },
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

      {/* Mobile More Drawer */}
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
                { to: '/leagues', label: 'Competitions', icon: Trophy },
                { to: '/teams', label: 'Clubs', icon: Users },
                { to: '/players', label: 'Top Scorers', icon: Star },
                ...(enableLiveTv ? [{ to: '/iptv', label: 'IPTV Playlists', icon: Tv }] : []),
                { to: '/search', label: 'Search All', icon: Search },
                { to: '/favorites', label: 'Favorites', icon: Star },
                { to: '/notifications', label: 'Alerts', icon: Bell },
                { to: '/app-download', label: 'Apps (APK / iOS / TV)', icon: Smartphone },
                { to: '/account', label: 'Account', icon: User },
                { to: '/admin', label: 'Admin Console', icon: Settings },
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

      {/* iOS Safari Install Guide Modal */}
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
    </div>
  );
};
