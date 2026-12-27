const test = require('node:test');
const assert = require('node:assert/strict');
const { WebSocket } = require('ws');

const BASE = 'http://localhost:3000';
const WS_BASE = 'ws://localhost:3000';

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('GET /api/health returns {status:"ok"}', async () => {
  const { status, data } = await req('/api/health');
  assert.equal(status, 200);
  assert.deepEqual(data, { status: 'ok' });
});

test('Auth signup, login, and role enforcement on /simulate', async () => {
  const email = `fan_${Date.now()}@krikbuzz.live`;
  const signup = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'secret', name: 'Test Fan' }),
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, 'fan');

  // Unauthenticated simulate -> 401
  const noAuth = await req('/api/matches/demo/simulate', { method: 'POST' });
  assert.equal(noAuth.status, 401);

  // Fan simulate -> 403
  const fanSim = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${signup.data.token}` },
  });
  assert.equal(fanSim.status, 403);

  // Admin login & simulate -> 200
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'admin123' }),
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');

  const adminSim = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminLogin.data.token}` },
    body: JSON.stringify({ runs: 4 }),
  });
  assert.equal(adminSim.status, 200);
  assert.equal(adminSim.data.ball.runs, 4);
});

test('Predictions: no double predictions & valid buckets', async () => {
  const login = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'aarav@krikbuzz.live', password: 'fan123' }),
  });
  const token = login.data.token;
  const over = 48; // future over

  const p1 = await req('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ innings: 2, over, bucket: '6-10' }),
  });
  // Either 201 (first time) or 409 (if already run)
  assert.ok([201, 409].includes(p1.status));

  const p2 = await req('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ innings: 2, over, bucket: '11+' }),
  });
  assert.equal(p2.status, 409);
});

test('Chat: AI moderation blocks abuse (422) and rate limit (429)', async () => {
  const email = `chat_${Date.now()}@krikbuzz.live`;
  const signup = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'secret', name: 'Chat Tester' }),
  });
  const token = signup.data.token;

  const abuse = await req('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text: 'you are an idiot' }),
  });
  assert.equal(abuse.status, 422);

  // Send 4 valid messages (5th total request including the 422), 6th should hit 429
  for (let i = 0; i < 4; i++) {
    const ok = await req('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: `Great shot ${i}` }),
    });
    assert.equal(ok.status, 201);
  }
  const limited = await req('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text: 'Too fast!' }),
  });
  assert.equal(limited.status, 429);
});

test('Ask the match: grounded stats and strict refusal on unknowns', async () => {
  const ok = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'What is the current score?' }),
  });
  assert.equal(ok.status, 200);
  assert.match(ok.data.answer, /IND are \d+\/\d+/);

  const refuse = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'What is the weather in Melbourne tomorrow?' }),
  });
  assert.equal(refuse.status, 200);
  assert.match(refuse.data.answer, /only answer questions using stored live match data/i);
});

test('WebSocket /ws?matchId=demo&since=0 replays ordered balls with top-level seq', async () => {
  const balls = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=0`);
    const received = [];
    const timer = setTimeout(() => {
      ws.close();
      resolve(received);
    }, 1500);

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        assert.equal(typeof msg.seq, 'number');
        received.push(msg.seq);
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  assert.ok(balls.length > 0, 'Expected at least 1 replayed ball');
  for (let i = 1; i < balls.length; i++) {
    assert.ok(balls[i] > balls[i - 1], `Expected strictly increasing seq: ${balls[i - 1]} -> ${balls[i]}`);
  }
});
