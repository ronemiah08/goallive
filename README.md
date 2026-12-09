# GoalLive — Real-Time Football Live Score, Analytics, Live TV & Android APK Platform

A full-stack real-time football platform with live scores, advanced 1-letter real-time search, tactical match centers, 4,690+ Live TV & Sports channels, user accounts/profiles, an admin console, PWA support, and a signed universal Android APK (`com.goallive.app`).

## Live Links
- **Live Web App:** https://ais-pre-dsjihhyfhedjiiecfkzxgc-24950273781.asia-southeast1.run.app
- **Direct Android APK Download:** https://ais-pre-dsjihhyfhedjiiecfkzxgc-24950273781.asia-southeast1.run.app/api/app/download/goallive.apk

## Quick Start
```bash
npm install
cp .env.example .env
npm run dev
```
Production build & start:
```bash
npm run build
npm start
```

## Core API Endpoints
- `GET /api/health` — Service health & sync status
- `GET /api/home` — Hero slider, live/upcoming/finished matches, leagues, countries & standings
- `GET /api/matches` — Filterable matchday & full-month fixtures (`?status=&league=&date=&q=`)
- `GET /api/matches/:id` — Full match center (events, lineups, stats, shotmap, H2H, TV channels)
- `GET /api/stream/live` — Real-time Server-Sent Events (SSE) live score stream
- `GET /api/search?q=` — Instant real-time search across clubs, players, live matches, leagues & TV
- `GET /api/leagues`, `GET /api/leagues/:slug`, `GET /api/standings` — Competitions & tables
- `GET /api/teams`, `GET /api/teams/:id`, `GET /api/players`, `GET /api/players/:id` — Clubs & players with official logos/photos
- `GET /api/countries/:country` — Country football hub
- `GET /api/tv/channels`, `GET /api/iptv/*` — Live TV & IPTV directory/playlists
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/profile/*` — User authentication & profile hub
- `GET /api/app/release`, `GET /api/app/download/goallive.apk` — Android APK release & direct download
- `/api/admin/*` — Protected Admin Console endpoints

## Android APK Source
Full universal Android project (API 21–35) is included under `android/`, with a pre-compiled signed APK at `server/uploads/GoalLive.apk` and automated CI build workflow in `.github/workflows/build-android-apk.yml`.
