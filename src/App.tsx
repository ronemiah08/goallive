import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { AppProvider } from './context/AppContext';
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
import { FavoritesPage, SearchPage } from './pages/SearchFavoritesPage';
import { StandingsPage } from './pages/StandingsPage';
import { PlayersPage, TeamsPage } from './pages/TeamsPlayersPage';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <TvPlayerProvider>
          <Shell>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/live" element={<MatchesPage defaultStatus="live" title="Live Matches" />} />
              <Route path="/live-match" element={<MatchesPage defaultStatus="live" title="Live Matches" />} />
              <Route path="/matches" element={<MatchesPage defaultStatus="all" title="Fixtures & Scores" />} />
              <Route path="/matches/:matchId" element={<MatchDetailPage />} />
              <Route path="/matches/:matchId/:tab" element={<MatchDetailPage />} />

              <Route path="/leagues" element={<LeaguesPage />} />
              <Route path="/leagues/:slug" element={<LeaguesPage />} />
              <Route path="/standings" element={<StandingsPage />} />

              <Route path="/teams" element={<TeamsPage />} />
              <Route path="/teams/:teamId" element={<TeamsPage />} />
              <Route path="/players" element={<PlayersPage />} />
              <Route path="/players/:playerId" element={<PlayersPage />} />

              <Route path="/tv" element={<LiveTvPage />} />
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
              <Route path="/login" element={<AccountPage mode="login" />} />
              <Route path="/register" element={<AccountPage mode="register" />} />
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
