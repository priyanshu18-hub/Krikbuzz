# Krikbuzz Live — Architecture

## Overview
Krikbuzz Live is a real-time cricket match companion built on Node.js, Express 5, and WebSockets (`ws`), with a static Tailwind CSS + Vanilla JavaScript frontend and Service Worker PWA support.

## Backend (`server/`)
- **`server/index.js`**:
  - Serves static frontend assets from `public/` and exposes `/live` → `public/live.html`.
  - Runs an HTTP + WebSocket server (`/ws?matchId=<id>&since=<seq>`).
  - Enforces JWT authentication (`requireAuth`), admin role checks (`requireAdmin`), chat rate limiting (5 messages / 10s), security headers, and fail-fast `JWT_SECRET` validation in production.
- **`server/simulator.js`**:
  - Emits live ball deliveries every 3 seconds, tracks overs, partnerships, wickets, extras (`WD`, `NB`, `B`, `LB`), and rolls over match cycles automatically.
- **`server/store.js`**:
  - Persists users, matches, balls, predictions, and chat messages in `data/db.json`.
  - In `NODE_ENV=production`, skips demo user seeding and provisions an admin only via `ADMIN_EMAIL` and `ADMIN_PASSWORD` (>= 12 chars).
- **`server/ai.js`**:
  - Handles grounded **Ask the Match** Q&A using stored match/ball data and AI chat moderation (`422` on abusive content).

## Real-Time Flow (WebSocket)
1. Client connects to `/ws?matchId=demo&since=<lastSeq>`.
2. Server sends an initial `snapshot` (`scoreboard`, `leaderboard`, `chat`).
3. Server replays any missed `ball` events strictly in ascending `seq` order, then subscribes the socket to live room broadcasts.

## Frontend (`public/`)
- **`index.html`**: Landing page with live hero scoreboard and Login / Sign Up modals.
- **`live.html`** (`/live`): Live Match Centre with real-time scoreboard, over progress, and ball-by-ball feed.
- **`scorecard.html`**: Innings-filtered batting, bowling, Fall of Wickets, and interactive per-batter Wagon Wheel SVG.
- **`predictions.html`**: Over-level run-bucket predictions (`0-5`, `6-10`, `11+`), live countdown timer, and prediction history.
- **`chat.html`**: Authenticated, moderated, rate-limited fan chat.
- **`ask.html`**: Grounded AI match analyst.
- **`leaderboard.html`**: Live fan standings.
- **`app.js` & `sw.js`**: Shared client logic, team-based dynamic theming, WebSocket client, and Service Worker caching.
