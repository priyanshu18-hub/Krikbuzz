const test = require('node:test');
const assert = require('node:assert/strict');
const { WebSocket } = require('ws');

const BASE = 'http://localhost:3000';
const WS_BASE = 'ws://localhost:3000';

async function getAdminToken() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'admin123' }),
  });
  const data = await res.json();
  return data.token;
}

async function simulateBall(token) {
  const res = await fetch(`${BASE}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ runs: 1 }),
  });
  return res.json();
}

test('M3: 50 concurrent WebSocket clients receive live balls < 1s with 0 loss and 0 duplicates', async () => {
  const token = await getAdminToken();
  const ballsRes = await fetch(`${BASE}/api/matches/demo/balls?since=0`).then((r) => r.json());
  const startSeq = ballsRes.balls.length ? ballsRes.balls[ballsRes.balls.length - 1].seq : 0;

  const CLIENT_COUNT = 50;
  const clients = [];
  const receivedByClient = Array.from({ length: CLIENT_COUNT }, () => []);
  const latencies = [];
  const sentAt = new Map(); // seq -> timestamp

  // Connect 50 clients
  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, idx) => {
      return new Promise((resolve, reject) => {
        const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${startSeq}`);
        clients.push(ws);
        ws.on('open', resolve);
        ws.on('error', reject);
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'ball') {
            receivedByClient[idx].push(msg.seq);
            if (sentAt.has(msg.seq)) {
              latencies.push(performance.now() - sentAt.get(msg.seq));
            }
          }
        });
      });
    })
  );

  // Trigger 3 live balls
  const targetSeqs = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    const sim = await simulateBall(token);
    sentAt.set(sim.ball.seq, t0);
    targetSeqs.push(sim.ball.seq);
  }

  // Wait briefly for all 50 clients to receive
  await new Promise((r) => setTimeout(r, 400));
  clients.forEach((ws) => ws.close());

  let missing = 0;
  let duplicates = 0;
  for (let idx = 0; idx < CLIENT_COUNT; idx++) {
    const seqs = receivedByClient[idx];
    const unique = new Set(seqs);
    duplicates += seqs.length - unique.size;
    for (const s of targetSeqs) {
      if (!unique.has(s)) missing++;
    }
    for (let j = 1; j < seqs.length; j++) {
      assert.ok(seqs[j] > seqs[j - 1], `Client ${idx} out-of-order seq`);
    }
  }

  const sorted = [...latencies].sort((a, b) => a - b);
  const maxLat = sorted.length ? sorted[sorted.length - 1] : 0;
  const p95Lat = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
  const avgLat = sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
  console.log(
    `50-client benchmark: avg=${avgLat.toFixed(2)}ms, p95=${p95Lat.toFixed(2)}ms, max=${maxLat.toFixed(2)}ms, missing=${missing}, duplicates=${duplicates}`
  );

  assert.equal(missing, 0, 'Expected 0 missing messages across 50 clients');
  assert.equal(duplicates, 0, 'Expected 0 duplicate messages across 50 clients');
  assert.ok(maxLat < 1000, `Expected max latency < 1000ms, got ${maxLat}ms`);
});

test('M3: Reconnect replay delivers all missed balls in order with 0 gaps or duplicates', async () => {
  const token = await getAdminToken();
  const ballsRes = await fetch(`${BASE}/api/matches/demo/balls?since=0`).then((r) => r.json());
  const lastSeq = ballsRes.balls[ballsRes.balls.length - 1].seq;

  // Simulate 3 balls while client is disconnected
  const missedSeqs = [];
  for (let i = 0; i < 3; i++) {
    const sim = await simulateBall(token);
    missedSeqs.push(sim.ball.seq);
  }

  // Reconnect with since=lastSeq
  const replayed = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=${lastSeq}`);
    const seqs = [];
    const timer = setTimeout(() => {
      ws.close();
      resolve(seqs);
    }, 600);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') seqs.push(msg.seq);
    });
    ws.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });

  for (const s of missedSeqs) {
    assert.ok(replayed.includes(s), `Missed seq ${s} was not replayed`);
  }
  const unique = new Set(replayed);
  assert.equal(replayed.length, unique.size, 'Expected 0 duplicate replayed balls');
  for (let i = 1; i < replayed.length; i++) {
    assert.ok(replayed[i] > replayed[i - 1], 'Expected strictly increasing seq on replay');
  }
});
