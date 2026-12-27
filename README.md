# Krikbuzz Live

Real-time cricket match centre, over-by-over predictions, AI match analyst, moderated fan chat, and live leaderboard.

## Features
- **Landing Page (`/`)**: Product overview, live backend-hydrated hero scoreboard, and Login / Sign Up modals.
- **Live Match Centre (`/live`)**: Real-time score, overs, CRR/RRR, partnership, over progress pills, and WebSocket ball-by-ball commentary with reconnect replay.
- **Live Scorecard (`/scorecard.html`)**: Innings-filtered batting, bowling, and extras calculated from actual deliveries, plus Innings 1 / Innings 2 switching.
- **Smart Predictions (`/predictions.html`)**: Over-level run-bucket predictions (`0-5`, `6-10`, `11+`) with lock enforcement and reload persistence.
- **Ask the Match (`/ask.html`)**: Grounded AI analyst answering questions strictly from stored match data.
- **Fan Zone (`/chat.html`)**: Authenticated live fan chat with AI moderation (`422`) and rate limiting (5 msgs / 10s, `429`).
- **Live Leaderboard (`/leaderboard.html`)**: Real-time fan rankings updated as predictions are scored.

## Tech Stack
- **Backend**: Node.js, Express 5, `ws` (WebSockets), `jsonwebtoken`, `bcryptjs`
- **Frontend**: Vanilla HTML, Tailwind CSS (CDN), Vanilla JavaScript, Service Worker (`/sw.js`)
- **Storage**: Local JSON store (`data/db.json`)

## Architecture
- `server/index.js` — HTTP + WebSocket server (`/ws`), REST API, auth middleware, rate limiting, and static file serving.
- `server/store.js` — JSON persistence (`data/db.json`) with environment-aware seeding.
- `server/simulator.js` — Live match simulator emitting deliveries every 3 seconds.
- `server/ai.js` — Grounded Ask the Match Q&A and chat moderation.
- `public/` — Landing page (`index.html`), Live Match Centre (`live.html`), feature pages, `app.js`, and `sw.js`.

## Local Installation
```bash
npm install
cp .env.example .env
npm start
```
Open `http://localhost:3000`.

## Environment Variables
See `.env.example`:
- `PORT` — Server port (default `3000`).
- `NODE_ENV` — `development` or `production`.
- `JWT_SECRET` — **Required in production** (>= 32 characters; server exits if missing or weak).
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` — Optional admin seed for production when `data/db.json` is first created (`ADMIN_PASSWORD` must be >= 12 chars).
- `CORS_ORIGIN` — Allowed CORS origin (defaults to `*`).

## Running Tests
Start the server, then run:
```bash
node --test tests/*.test.js
```

## API Endpoints
- `GET /api/health` — Health check (`{ status: "ok" }`)
- `POST /api/auth/signup` — Register fan account (`{ email, password, name }`)
- `POST /api/auth/login` — Authenticate (`{ email, password }`)
- `GET /api/matches` — List matches with live scoreboard
- `GET /api/matches/:id/balls?since=<seq>` — Ball-by-ball history
- `GET /api/matches/:id/predictions` — Authenticated user's predictions
- `POST /api/matches/:id/predictions` — Submit prediction (`{ innings, over, bucket }`)
- `POST /api/matches/:id/chat` — Send moderated chat message (`{ text }`)
- `POST /api/matches/:id/ask` — Ask the Match (`{ question }`)
- `GET /api/matches/:id/leaderboard` — Match leaderboard
- `POST /api/matches/:id/simulate` — Admin-only simulation control
- `WS /ws?matchId=demo&since=<seq>` — Live WebSocket stream with replay

## Deployment Instructions
1. Set `NODE_ENV=production` and a strong `JWT_SECRET` (>= 32 chars).
2. Optionally set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (>= 12 chars) for initial admin creation.
3. Run `npm start` (binds to `process.env.PORT`).
4. **Persistent storage**: Mount a persistent volume at `/app/data` (or wherever `data/db.json` resides) if deploying to a container/PaaS platform.

## Known Limitations
- `data/db.json` uses local file storage; without a persistent disk/volume on cloud hosts, data resets on redeploy/restart.
- Single-instance in-memory WebSocket rooms and chat rate-limit map.
