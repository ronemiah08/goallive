import { useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { GlobalLoader } from './components/GlobalLoader';
import { Shell } from './components/Shell';
import { AppProvider, useApp } from './context/AppContext';
import { TvPlayerProvider } from './context/TvPlayerContext';
import {
  AccountPage,
  AdminPage,
  NotificationsPage,
  OfflinePage,
  PrivacyPage,
} from './pages/AccountAdminPages';
import { AppDownloadPage } from './pages/AppDownloadPage';
import { HomePage } from './pages/HomePage';
import { IptvManagerPage } from './pages/IptvManagerPage';
import { LeaguesPage } from './pages/LeaguesPage';
import { LiveTvPage } from './pages/LiveTvPage';
import { MatchDetailPage } from './pages/MatchDetailPage';
import { MatchesPage } from './pages/MatchesPage';
import { MultiMatchPage } from './pages/MultiMatchPage';
import { PublicProfilePage } from './pages/PublicProfilePage';
import { FavoritesPage, SearchPage } from './pages/SearchFavoritesPage';
import { StandingsPage } from './pages/StandingsPage';
import { PlayersPage, TeamsPage } from './pages/TeamsPlayersPage';

function RouteVisitTracker() {
  const location = useLocation();
  const { userToken } = useApp();
  const lastTrackedRef = useRef<{ path: string; ts: number }>({ path: '', ts: 0 });

  useEffect(() => {
    const cleanPath = location.pathname || '/';
    if (cleanPath.startsWith('/admin')) return;
    const now = Date.now();
    if (lastTrackedRef.current.path === cleanPath && now - lastTrackedRef.current.ts < 3000) {
      return;
    }
    lastTrackedRef.current = { path: cleanPath, ts: now };

    const timer = window.setTimeout(() => {
      void fetch('/api/track/visit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(userToken ? { Authorization: `Bearer ${userToken}` } : {}),
        },
        body: JSON.stringify({
          path: cleanPath,
          title: document.title,
          referrer: document.referrer || undefined,
        }),
      }).catch(() => {});
    }, 250);

    return () => window.clearTimeout(timer);
  }, [location.pathname, userToken]);

  return null;
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <GlobalLoader />
        <RouteVisitTracker />
        <TvPlayerProvider>
          <Shell>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/live" element={<MatchesPage defaultStatus="live" title="Live Matches" />} />
              <Route path="/live-match" element={<MatchesPage defaultStatus="live" title="Live Matches" />} />
              <Route path="/matches" element={<MatchesPage defaultStatus="all" title="Fixtures & Scores" />} />
              <Route path="/matches/:matchId" element={<MatchDetailPage />} />
              <Route path="/matches/:matchId/:tab" element={<MatchDetailPage />} />
              <Route path="/multi-match" element={<MultiMatchPage />} />

              <Route path="/leagues" element={<LeaguesPage />} />
              <Route path="/leagues/:slug" element={<LeaguesPage />} />
              <Route path="/standings" element={<StandingsPage />} />

              <Route path="/teams" element={<TeamsPage />} />
              <Route path="/teams/:teamId" element={<TeamsPage />} />
              <Route path="/players" element={<PlayersPage />} />
              <Route path="/players/:playerId" element={<PlayersPage />} />

              {/* Removed News, Transfers, Compare & Reset routes redirect cleanly */}
              <Route path="/compare" element={<Navigate to="/" replace />} />
              <Route path="/news" element={<Navigate to="/" replace />} />
              <Route path="/transfers" element={<Navigate to="/" replace />} />
              <Route path="/reset-password" element={<Navigate to="/login" replace />} />

              <Route path="/tv" element={<LiveTvPage />} />
              <Route path="/tv-guide" element={<LiveTvPage />} />
              <Route path="/tv/sports" element={<LiveTvPage initialCategory="sports" />} />
              <Route path="/tv/middle-east" element={<LiveTvPage initialCategory="middle-east" />} />
              <Route path="/tv/channel/:channelId" element={<LiveTvPage />} />
              <Route path="/tv/:category" element={<LiveTvPage />} />
              <Route path="/iptv" element={<IptvManagerPage />} />

              <Route path="/search" element={<SearchPage />} />
              <Route path="/favorites" element={<FavoritesPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/account" element={<AccountPage mode="account" />} />
              <Route path="/profile" element={<AccountPage mode="account" />} />
              <Route path="/u/:username" element={<PublicProfilePage />} />
              <Route path="/login" element={<AccountPage mode="login" />} />
              <Route path="/register" element={<AccountPage mode="register" />} />
              <Route path="/signup" element={<AccountPage mode="register" />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/app-download" element={<AppDownloadPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/offline" element={<OfflinePage />} />
              <Route path="*" element={<HomePage />} />
            </Routes>
          </Shell>
        </TvPlayerProvider>
      </BrowserRouter>
    </AppProvider>
  );
}
