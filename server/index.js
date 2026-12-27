const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const store = require('./store');
const ai = require('./ai');
const MatchSimulator = require('./simulator');

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function resolveJwtSecret() {
  const secret = process.env.JWT_SECRET;
  const weakSecrets = new Set([
    'krikbuzz-live-dev-secret-change-in-prod',
    'changeme',
    'secret',
    'dev-secret',
    'your-secret-here',
  ]);
  if (IS_PROD) {
    if (!secret || secret.length < 32 || weakSecrets.has(secret)) {
      console.error('FATAL: In production, JWT_SECRET must be set to a strong secret (>= 32 characters).');
      process.exit(1);
    }
    return secret;
  }
  return secret || 'krikbuzz-live-dev-only-secret';
}

const JWT_SECRET = resolveJwtSecret();

const app = express();
app.use(express.json());

// Basic CORS & security headers
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Serve static integrated Stitch UI from public/
app.get('/live', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'live.html'));
});
app.use(express.static(path.join(__dirname, '..', 'public')));

// --- HTTP & WebSocket Server ---
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// Map<matchId, Set<WebSocket>>
const rooms = new Map();

function broadcast(matchId, payload) {
  const clients = rooms.get(matchId);
  if (!clients || clients.size === 0) return;
  const raw = JSON.stringify(payload);
  for (const ws of clients) {
    if (ws.readyState !== 1) continue;
    if (payload.type === 'ball' && typeof payload.seq === 'number') {
      if (payload.seq <= (ws._lastSentSeq || 0)) continue;
      ws._lastSentSeq = payload.seq;
    }
    ws.send(raw);
  }
}

// Demo match simulator (runs forever, >= 1 ball every 3s)
const simulators = new Map();
const demoSim = new MatchSimulator('demo', (eventType, payload) => {
  broadcast('demo', payload);
});
simulators.set('demo', demoSim);
demoSim.start(3000);

// WebSocket connection: /ws?matchId=demo&since=<seq>
wss.on('connection', (ws, req) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceParam = url.searchParams.get('since');
    const since = sinceParam !== null && sinceParam !== '' ? Number(sinceParam) : 0;

    if (!store.getMatch(matchId)) {
      ws.send(JSON.stringify({ type: 'error', message: `Match "${matchId}" not found` }));
      ws.close();
      return;
    }

    ws._lastSentSeq = since;
    const sim = simulators.get(matchId);
    const scoreboard = sim ? sim.computeScoreboard() : null;

    // 1. Send initial snapshot
    ws.send(
      JSON.stringify({
        type: 'snapshot',
        matchId,
        scoreboard,
        leaderboard: store.getLeaderboard(matchId),
        chat: store.getChat(matchId, 30),
      })
    );

    // 2. Replay all missed balls strictly in ascending seq order
    const missed = store.getBalls(matchId, since);
    for (const ball of missed) {
      if (ws.readyState === 1 && ball.seq > ws._lastSentSeq) {
        ws._lastSentSeq = ball.seq;
        ws.send(JSON.stringify({ type: 'ball', seq: ball.seq, ball, scoreboard, replay: true }));
      }
    }

    // 3. Subscribe to live room after replay to prevent replay/live race
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(ws);

    ws.on('close', () => {
      const set = rooms.get(matchId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) rooms.delete(matchId);
      }
    });
  } catch (err) {
    ws.close();
  }
});

// --- Auth Helpers ---
function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, name: user.name }, JWT_SECRET, {
    expiresIn: '7d',
  });
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = store.findUserById(payload.sub);
    if (!user) return res.status(401).json({ error: 'User not found' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin role required' });
  }
  next();
}

// --- Rate Limiter for Chat (5 msgs / 10s per user) ---
const chatRateMap = new Map(); // userId -> number[] timestamps
function checkChatRateLimit(userId) {
  const now = Date.now();
  const windowMs = 10_000;
  const maxMsgs = 5;
  const timestamps = (chatRateMap.get(userId) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxMsgs) {
    return false;
  }
  timestamps.push(now);
  chatRateMap.set(userId, timestamps);
  return true;
}

// =========================
// REST API (Exact Contract)
// =========================

// GET /api/health
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// POST /api/auth/signup
app.post('/api/auth/signup', (req, res) => {
  const { email, password, name } = req.body || {};
  if (!email || !password || !name) {
    return res.status(400).json({ error: 'email, password, and name are required' });
  }
  if (String(password).length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters' });
  }
  if (store.findUserByEmail(email)) {
    return res.status(409).json({ error: 'Email already registered' });
  }
  const passwordHash = bcrypt.hashSync(String(password), 10);
  // Server-enforced: signup always creates role "fan"
  const user = store.createUser({ email, passwordHash, name, role: 'fan' });
  const token = signToken(user);
  res.status(201).json({ token, user: store.publicUser(user) });
});

// POST /api/auth/login
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }
  const user = store.findUserByEmail(email);
  if (!user || !bcrypt.compareSync(String(password), user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const token = signToken(user);
  res.json({ token, user: store.publicUser(user) });
});

// GET /api/matches
app.get('/api/matches', (req, res) => {
  const matches = store.getMatches().map((m) => {
    const sim = simulators.get(m.id);
    return {
      ...m,
      scoreboard: sim ? sim.computeScoreboard() : null,
    };
  });
  res.json(matches);
});

// GET /api/matches/:id/balls?since=<seq>
app.get('/api/matches/:id/balls', (req, res) => {
  const { id } = req.params;
  if (!store.getMatch(id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  const since = req.query.since !== undefined ? Number(req.query.since) : 0;
  const balls = store.getBalls(id, since);
  res.json({ matchId: id, since, balls });
});

// GET /api/matches/:id/predictions (authenticated user's predictions)
app.get('/api/matches/:id/predictions', requireAuth, (req, res) => {
  const { id } = req.params;
  if (!store.getMatch(id)) {
    return res.status(404).json({ error: 'Match not found' });
  }
  const preds = store.getPredictions(id).filter((p) => p.userId === req.user.id);
  res.json(preds);
});

// POST /api/matches/:id/predictions {innings, over, bucket}
app.post('/api/matches/:id/predictions', requireAuth, (req, res) => {
  const { id } = req.params;
  const match = store.getMatch(id);
  if (!match) return res.status(404).json({ error: 'Match not found' });

  const { innings, over, bucket } = req.body || {};
  const validBuckets = ['0-5', '6-10', '11+'];
  if (!validBuckets.includes(bucket)) {
    return res.status(400).json({ error: 'bucket must be one of: 0-5, 6-10, 11+' });
  }
  const overNum = Number(over);
  const inningsNum = Number(innings || match.innings);
  if (!Number.isInteger(overNum) || overNum < 1 || overNum > match.totalOvers) {
    return res.status(400).json({ error: `over must be an integer between 1 and ${match.totalOvers}` });
  }

  // Lock predictions once the over has started
  const sim = simulators.get(id);
  const sb = sim ? sim.computeScoreboard() : null;
  if (sb && inningsNum === sb.innings && overNum <= sb.completedOvers) {
    return res.status(409).json({ error: `Over ${overNum} is already locked.` });
  }

  // One prediction per fan per over
  const existing = store.findPrediction(id, req.user.id, inningsNum, overNum);
  if (existing) {
    return res.status(409).json({ error: `You already submitted a prediction for over ${overNum}.` });
  }

  const prediction = store.addPrediction({
    matchId: id,
    userId: req.user.id,
    userName: req.user.name,
    innings: inningsNum,
    over: overNum,
    bucket,
  });

  // Broadcast updated leaderboard
  broadcast(id, {
    type: 'leaderboard',
    matchId: id,
    leaderboard: store.getLeaderboard(id),
  });

  res.status(201).json({ prediction });
});

// GET /api/matches/:id/leaderboard
app.get('/api/matches/:id/leaderboard', (req, res) => {
  const { id } = req.params;
  if (!store.getMatch(id)) return res.status(404).json({ error: 'Match not found' });
  res.json({
    matchId: id,
    leaderboard: store.getLeaderboard(id),
  });
});

// GET /api/matches/:id/chat (helper for initial load)
app.get('/api/matches/:id/chat', (req, res) => {
  const { id } = req.params;
  if (!store.getMatch(id)) return res.status(404).json({ error: 'Match not found' });
  res.json({ matchId: id, messages: store.getChat(id, 50) });
});

// POST /api/matches/:id/chat {text}
app.post('/api/matches/:id/chat', requireAuth, (req, res) => {
  const { id } = req.params;
  if (!store.getMatch(id)) return res.status(404).json({ error: 'Match not found' });

  // Rate limit: 5 msgs / 10s
  if (!checkChatRateLimit(req.user.id)) {
    return res.status(429).json({ error: 'Rate limit exceeded: max 5 messages per 10 seconds.' });
  }

  const { text } = req.body || {};
  // AI moderation -> 422 on abuse
  const mod = ai.moderateChat(text);
  if (!mod.allowed) {
    return res.status(422).json({ error: mod.reason });
  }

  const message = store.addChatMessage({
    matchId: id,
    userId: req.user.id,
    userName: req.user.name,
    text: String(text).trim(),
  });

  broadcast(id, { type: 'chat', matchId: id, message });
  res.status(201).json({ message });
});

// POST /api/matches/:id/ask {question} -> {answer}
app.post('/api/matches/:id/ask', (req, res) => {
  const { id } = req.params;
  const match = store.getMatch(id);
  if (!match) return res.status(404).json({ error: 'Match not found' });

  const { question } = req.body || {};
  const sim = simulators.get(id);
  const scoreboard = sim ? sim.computeScoreboard() : null;
  const balls = sim ? store.getCurrentInningsBalls(id, sim.cycle) : [];
  const leaderboard = store.getLeaderboard(id);

  const answer = ai.answerMatchQuestion(question, { match, scoreboard, balls, leaderboard });
  res.json({ answer });
});

// POST /api/matches/:id/simulate (admin only)
app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, (req, res) => {
  const { id } = req.params;
  const sim = simulators.get(id);
  if (!sim) return res.status(404).json({ error: 'Match simulator not found' });

  const { runs, isWicket, extras } = req.body || {};
  const result = sim.emitNextBall({
    forceRuns: runs !== undefined ? Number(runs) : null,
    forceWicket: Boolean(isWicket),
    forceExtras: extras || null,
  });
  res.json({ status: 'simulated', ...result });
});

// Friendly 404 for unknown frontend routes
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.status(404).send(`<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>404 — Krikbuzz Live</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #0d1117; color: #f0f6fc; display: grid; place-items: center; min-height: 100vh; padding: 1.5rem; }
    .card { max-width: 420px; text-align: center; background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 2rem; }
    a { display: inline-block; margin-top: 1rem; padding: 0.6rem 1.2rem; background: #10b981; color: #052e16; font-weight: 600; border-radius: 8px; text-decoration: none; }
  </style>
</head>
<body>
  <div class="card">
    <h1>404 — Page Not Found</h1>
    <p>The page you requested does not exist on Krikbuzz Live.</p>
    <a href="/">Back to Live Match Centre</a>
  </div>
</body>
</html>`);
});

// Start server
server.listen(PORT, () => {
  console.log(`Krikbuzz Live server running at http://localhost:${PORT}`);
  console.log(`WebSocket endpoint ready at ws://localhost:${PORT}/ws?matchId=demo&since=0`);
});
