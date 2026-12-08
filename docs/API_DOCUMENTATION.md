# GoalLive User Profile & Account Management API Documentation

Shared REST API consumed by the **GoalLive Web App (React/Vite)**, **PWA**, and **Android APK (Capacitor)** backed by the normalized 18-table SQLite database (`server/data/goallive-accounts.db`, migration `server/db/migrations/001_user_profile_system.sql`).

## Authentication & Session Security
- Passwords hashed with `scrypt` + per-user 16-byte random salt and verified via constant-time `timingSafeEqual`.
- Persistent login uses an `HttpOnly; Secure; SameSite=None; Partitioned` cookie (`goallive_sid`) paired with an in-memory `Authorization: Bearer <token>` header (never persisted in `localStorage`).
- Session tokens are stored only as HMAC-SHA256 hashes in `user_sessions` alongside device, platform (`web`/`android`/`ios`), IP, and expiry metadata.
- Rate limiting protects auth, comment, report, and avatar upload endpoints.

## Database Schema (18 Normalized Tables)
`users`, `user_profiles`, `user_preferences`, `favorite_teams`, `favorite_players`, `favorite_leagues`, `favorite_matches`, `followed_competitions`, `notification_preferences`, `notifications`, `saved_articles`, `user_activity`, `user_achievements`, `user_badges`, `comments`, `comment_reports`, `blocked_users`, `user_sessions`.

## Endpoints

### Authentication & Account Security
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/auth/providers` | Returns enabled auth methods (`emailPassword`, `googleEnabled`, `googleClientId`). |
| `POST` | `/api/auth/signup` | Registers a user, seeds profile/preferences/badges, issues persistent session. |
| `POST` | `/api/auth/login` | Authenticates user or exclusive admin; rejects suspended/banned users. |
| `POST` | `/api/auth/google` | Verifies Google ID token (`idToken`) against `GOOGLE_CLIENT_ID` and signs in/registers user. |
| `GET` | `/api/auth/me` | Hydrates active session from Bearer header or HttpOnly cookie. |
| `POST` | `/api/auth/logout` | Revokes current session in `user_sessions` and clears cookie. |
| `POST` | `/api/auth/request-verification` | Generates a 24-hour email verification token. |
| `POST` | `/api/auth/verify-email` | Confirms verification token and awards `Verified Supporter` badge. |
| `POST` | `/api/auth/forgot-password` | Issues a 30-minute password reset token. |
| `POST` | `/api/auth/reset-password` | Updates password and revokes all prior sessions. |
| `POST` | `/api/auth/change-password` | Changes password after verifying current password. |
| `POST` | `/api/auth/change-email` | Changes email after verifying password and marks email for re-verification. |
| `GET` | `/api/auth/sessions` | Lists active login sessions across Web & Android devices. |
| `DELETE` | `/api/auth/sessions/:sessionId` | Revokes a specific device session. |
| `POST` | `/api/auth/sessions/revoke-others` | Signs out all other devices while keeping the current session active. |
| `DELETE` | `/api/auth/account` | Permanently deletes user account and cascades all personal records. |

### User Profile, Follows & Personalization Engine
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/profile/bundle` | Complete synced profile, preferences, 13 notification flags, follows, badges, blocked users & unread count. |
| `PUT` | `/api/profile/details` | Updates display name, `@username`, bio, country, language, favorite club/national team, and privacy. |
| `POST` | `/api/profile/avatar` | Validates PNG/JPG/WEBP base64 (≤2MB), writes safely to `server/uploads/avatars/`, returns URL. |
| `PUT` | `/api/profile/preferences` | Updates theme (`dark`/`light`/`system`), accent color, timezone, odds format, spoiler-free, and feed toggles. |
| `GET` | `/api/users/:username/public` | Public fan profile (respects `is_public` privacy gate and block status). |
| `POST` | `/api/preferences/follows` | Follow/unfollow `team`, `national_team`, `player`, `league`, `competition`, or `match`. |
| `POST` | `/api/saved-articles` | Bookmark/unbookmark news articles (synced across Web & Android). |
| `POST` | `/api/activity/view` | Logs recently viewed match/team/player/article for Personal Dashboard. |
| `GET` | `/api/dashboard/personal` | Full Personal Football Dashboard (`myLiveMatches`, `myUpcomingMatches`, `myTeams`, `myPlayers`, `myLeagues`, `myCompetitions`, `myFavoriteMatches`, `recentlyViewed`, `savedNews`, `personalizedFeed`). |
| `GET` | `/api/feed/personalized` | Ranked home feed prioritized by followed teams, players, leagues, and competitions. |

### Notification Center
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/notifications/inbox` | Lists user notifications (`?filter=all|unread|goal|community|system`) + unread count. |
| `PUT` | `/api/notifications/preferences` | Updates all 13 event switches, sound profile, push/in-app toggles, and quiet-hours schedule. |
| `POST` | `/api/notifications/:id/read` | Marks a single notification read. |
| `POST` | `/api/notifications/mark-all-read` | Marks all notifications read. |
| `POST` | `/api/notifications/test` | Dispatches a test notification to the user's inbox. |

### Community & Server-Authoritative Gamification
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/matches/:matchId/comments` | Threaded live match comments & replies (auto-filters blocked users). |
| `POST` | `/api/matches/:matchId/comments` | Posts a comment or reply with safety moderation + automatic server XP award. |
| `POST` | `/api/comments/:commentId/like` | Increments likes on a comment. |
| `DELETE` | `/api/comments/:commentId` | Soft-deletes the caller's own comment. |
| `POST` | `/api/comments/:commentId/report` | Submits a comment report to the Admin Moderation Queue. |
| `POST` | `/api/users/block` | Blocks or unblocks another user. |
| `GET` | `/api/gamification/overview` | Returns user XP, Level, Daily Streak, Badges, Weekly/Monthly Challenges, and Fan Leaderboard. |
| `POST` | `/api/gamification/checkin` | Claims daily streak check-in once per UTC calendar day (server-validated). |

### Admin User Management (Requires Admin Bearer Token — Zero Secrets Exposed)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/admin/users/overview` | User statistics, searchable/filterable user table, open reports queue, and activity logs. |
| `GET` | `/api/admin/users/:userId` | Safe inspection of a user's profile, follows, badges, and preferences (no password/tokens). |
| `PUT` | `/api/admin/users/:userId/status` | Sets account status (`active`, `suspended`, `banned`) and revokes active sessions on suspension. |
| `PUT` | `/api/admin/users/:userId/subscription` | Updates membership tier (`free`, `pro`, `vip`). |
| `POST` | `/api/admin/reports/:reportId/moderate` | Resolves reports (`resolve_hide`, `resolve_delete`, `dismiss`). |
