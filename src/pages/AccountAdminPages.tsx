import React from 'react';
import { Link } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { AdminConsolePage } from './AdminConsolePage';
import { NotificationCenterPage } from './NotificationCenterPage';
import { UserProfileHubPage } from './UserProfileHubPage';

export const NotificationsPage: React.FC = () => <NotificationCenterPage />;

export const AccountPage: React.FC<{ mode?: 'account' | 'login' | 'register' | 'reset' }> = ({
  mode = 'account',
}) => <UserProfileHubPage mode={mode} />;

export const AdminPage: React.FC = () => <AdminConsolePage />;

export const PrivacyPage: React.FC = () => (
  <div className="bento-tile mx-auto max-w-3xl space-y-4 p-6 text-sm leading-relaxed text-muted-foreground">
    <div className="flex items-center gap-2 text-foreground">
      <Shield className="h-5 w-5 text-primary" />
      <h1 className="font-heading text-2xl font-extrabold">GoalLive Privacy &amp; Data Security Policy</h1>
    </div>
    <p>
      <strong>App Identifier:</strong> com.goallive.app · Effective Date: December 2026
    </p>
    <p>
      GoalLive supports both open guest browsing and full synchronized user accounts across Web, PWA, and the Android APK. Your password is hashed on our server using salted scrypt, session cookies are HttpOnly and revocable per device, and administrators never have access to your password or session tokens.
    </p>
    <p>
      You control whether your fan profile is public or private, can block other users at any time, and can permanently delete your account and all associated profile records inside Account Settings.
    </p>
  </div>
);

export const OfflinePage: React.FC = () => (
  <div className="bento-tile mx-auto max-w-md space-y-3 p-8 text-center">
    <h1 className="font-heading text-xl font-extrabold">You are Offline</h1>
    <p className="text-xs text-muted-foreground">
      Previously cached fixtures, league tables, and your saved favorite channels remain accessible once connectivity resumes.
    </p>
    <Link to="/" className="inline-block rounded-xl bg-primary px-4 py-2 text-xs font-extrabold text-primary-foreground">
      Retry Home
    </Link>
  </div>
);
