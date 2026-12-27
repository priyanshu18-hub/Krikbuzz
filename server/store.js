const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const DEFAULT_MATCH_META = {
  id: 'demo',
  series: 'ODI 3 • MCG',
  title: 'IND vs AUS',
  format: 'ODI',
  venue: 'Melbourne Cricket Ground',
  status: 'LIVE',
  teamA: { code: 'IND', name: 'India' },
  teamB: { code: 'AUS', name: 'Australia', innings1Runs: 312, innings1Wickets: 7, innings1Overs: 50 },
  target: 313,
  totalOvers: 50,
  innings: 2,
};

function createInitialDb() {
  const isProd = process.env.NODE_ENV === 'production';
  const users = [];

  if (isProd) {
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (adminEmail && adminPassword && adminPassword.length >= 12) {
      users.push({
        id: 'u_admin',
        email: adminEmail,
        passwordHash: bcrypt.hashSync(adminPassword, 10),
        name: process.env.ADMIN_NAME || 'Match Admin',
        role: 'admin',
        createdAt: new Date().toISOString(),
      });
    }
  } else {
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@krikbuzz.live';
    const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
    const adminHash = bcrypt.hashSync(adminPassword, 10);
    const fan1Hash = bcrypt.hashSync('fan123', 10);
    users.push(
      {
        id: 'u_admin',
        email: adminEmail,
        passwordHash: adminHash,
        name: 'Match Admin',
        role: 'admin',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'u_aarav',
        email: 'aarav@krikbuzz.live',
        passwordHash: fan1Hash,
        name: 'Aarav Sharma',
        role: 'fan',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'u_maya',
        email: 'maya@krikbuzz.live',
        passwordHash: fan1Hash,
        name: 'Maya Patel',
        role: 'fan',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'u_rohan',
        email: 'rohan@krikbuzz.live',
        passwordHash: fan1Hash,
        name: 'Rohan Verma',
        role: 'fan',
        createdAt: new Date().toISOString(),
      }
    );
  }

  return {
    users,
    matches: [DEFAULT_MATCH_META],
    balls: [],
    predictions: [
      {
        id: 'p_seed_1',
        matchId: 'demo',
        userId: 'u_aarav',
        userName: 'Aarav Sharma',
        innings: 2,
        over: 1,
        bucket: '6-10',
        points: 10,
        scored: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'p_seed_2',
        matchId: 'demo',
        userId: 'u_maya',
        userName: 'Maya Patel',
        innings: 2,
        over: 1,
        bucket: '11+',
        points: 3,
        scored: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'p_seed_3',
        matchId: 'demo',
        userId: 'u_rohan',
        userName: 'Rohan Verma',
        innings: 2,
        over: 1,
        bucket: '0-5',
        points: 3,
        scored: true,
        createdAt: new Date().toISOString(),
      },
    ],
    chat: [
      {
        id: 'c_seed_1',
        matchId: 'demo',
        userId: 'u_aarav',
        userName: 'Aarav Sharma',
        text: 'What a chase brewing at the MCG! 🔥',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'c_seed_2',
        matchId: 'demo',
        userId: 'u_maya',
        userName: 'Maya Patel',
        text: 'Gill looks so composed against pace tonight.',
        createdAt: new Date().toISOString(),
      },
    ],
    seqCounter: 0,
  };
}

class Store {
  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      try {
        this.db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      } catch {
        this.db = createInitialDb();
        this.save();
      }
    } else {
      this.db = createInitialDb();
      this.save();
    }
    // Keep seqCounter strictly >= max existing ball seq
    const maxSeq = this.db.balls.reduce((m, b) => Math.max(m, b.seq || 0), 0);
    if ((this.db.seqCounter || 0) < maxSeq) {
      this.db.seqCounter = maxSeq;
    }
    this._saveTimer = null;
  }

  save() {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  }

  scheduleSave() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      try {
        this.save();
      } catch (err) {
        console.error('Failed to persist db:', err.message);
      }
    }, 300);
  }

  // --- Users ---
  findUserByEmail(email) {
    return this.db.users.find((u) => u.email.toLowerCase() === String(email).toLowerCase()) || null;
  }

  findUserById(id) {
    return this.db.users.find((u) => u.id === id) || null;
  }

  createUser({ email, passwordHash, name, role = 'fan' }) {
    const user = {
      id: 'u_' + crypto.randomUUID().slice(0, 8),
      email: String(email).toLowerCase().trim(),
      passwordHash,
      name: String(name).trim(),
      role: role === 'admin' ? 'admin' : 'fan',
      createdAt: new Date().toISOString(),
    };
    this.db.users.push(user);
    this.save();
    return user;
  }

  publicUser(u) {
    if (!u) return null;
    return { id: u.id, email: u.email, name: u.name, role: u.role };
  }

  // --- Matches ---
  getMatches() {
    return this.db.matches;
  }

  getMatch(id) {
    return this.db.matches.find((m) => m.id === id) || null;
  }

  // --- Balls ---
  nextSeq() {
    this.db.seqCounter = (this.db.seqCounter || 0) + 1;
    return this.db.seqCounter;
  }

  addBall(ball) {
    this.db.balls.push(ball);
    // Keep last 600 balls in memory/file to keep db fast forever while seq increases forever
    if (this.db.balls.length > 600) {
      this.db.balls = this.db.balls.slice(-600);
    }
    this.scheduleSave();
    return ball;
  }

  getBalls(matchId, since = 0) {
    const s = Number(since) || 0;
    return this.db.balls
      .filter((b) => b.matchId === matchId && b.seq > s)
      .sort((a, b) => a.seq - b.seq);
  }

  getCurrentInningsBalls(matchId, inningsCycle) {
    return this.db.balls.filter((b) => b.matchId === matchId && b.cycle === inningsCycle);
  }

  // --- Predictions ---
  getPredictions(matchId) {
    return this.db.predictions.filter((p) => p.matchId === matchId);
  }

  findPrediction(matchId, userId, innings, over) {
    return (
      this.db.predictions.find(
        (p) =>
          p.matchId === matchId &&
          p.userId === userId &&
          Number(p.innings) === Number(innings) &&
          Number(p.over) === Number(over)
      ) || null
    );
  }

  addPrediction({ matchId, userId, userName, innings, over, bucket }) {
    const pred = {
      id: 'p_' + crypto.randomUUID().slice(0, 8),
      matchId,
      userId,
      userName,
      innings: Number(innings),
      over: Number(over),
      bucket,
      points: null,
      scored: false,
      createdAt: new Date().toISOString(),
    };
    this.db.predictions.push(pred);
    this.scheduleSave();
    return pred;
  }

  scoreOverPredictions(matchId, innings, over, overRuns) {
    const actualBucket = overRuns <= 5 ? '0-5' : overRuns <= 10 ? '6-10' : '11+';
    const order = ['0-5', '6-10', '11+'];
    const actualIdx = order.indexOf(actualBucket);
    let updated = 0;

    for (const p of this.db.predictions) {
      if (
        p.matchId === matchId &&
        Number(p.innings) === Number(innings) &&
        Number(p.over) === Number(over) &&
        !p.scored
      ) {
        const predIdx = order.indexOf(p.bucket);
        const diff = Math.abs(predIdx - actualIdx);
        p.points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
        p.scored = true;
        p.actualRuns = overRuns;
        p.actualBucket = actualBucket;
        updated++;
      }
    }
    if (updated > 0) this.scheduleSave();
    return { actualBucket, updated };
  }

  getLeaderboard(matchId) {
    const totals = new Map();
    for (const p of this.db.predictions) {
      if (p.matchId !== matchId) continue;
      if (!totals.has(p.userId)) {
        totals.set(p.userId, {
          userId: p.userId,
          name: p.userName,
          points: 0,
          exact: 0,
          adjacent: 0,
          predictions: 0,
        });
      }
      const row = totals.get(p.userId);
      row.predictions += 1;
      if (p.scored) {
        row.points += p.points || 0;
        if (p.points === 10) row.exact += 1;
        else if (p.points === 3) row.adjacent += 1;
      }
    }
    return Array.from(totals.values())
      .sort((a, b) => b.points - a.points || b.exact - a.exact || a.name.localeCompare(b.name))
      .map((row, idx) => ({ rank: idx + 1, ...row }));
  }

  // --- Chat ---
  getChat(matchId, limit = 50) {
    return this.db.chat.filter((c) => c.matchId === matchId).slice(-limit);
  }

  addChatMessage({ matchId, userId, userName, text }) {
    const msg = {
      id: 'c_' + crypto.randomUUID().slice(0, 8),
      matchId,
      userId,
      userName,
      text,
      createdAt: new Date().toISOString(),
    };
    this.db.chat.push(msg);
    if (this.db.chat.length > 200) {
      this.db.chat = this.db.chat.slice(-200);
    }
    this.scheduleSave();
    return msg;
  }
}

module.exports = new Store();
