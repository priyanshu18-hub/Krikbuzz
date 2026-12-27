const store = require('./store');
const ai = require('./ai');

const BATSMEN = ['Gill', 'Rahul', 'Kohli', 'Iyer', 'Pandya', 'Jadeja', 'Axar', 'Shami', 'Bumrah', 'Kuldeep', 'Siraj'];
const BOWLERS = ['Starc', 'Hazlewood', 'Cummins', 'Zampa', 'Maxwell', 'Stoinis'];
const ZONES = ['extra cover', 'deep square leg', 'midwicket', 'third man', 'long on', 'point', 'fine leg', 'mid-off'];
const DISMISSALS = ['c Carey b', 'lbw b', 'b', 'c Maxwell b', 'c Head b'];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

class MatchSimulator {
  constructor(matchId, onEvent) {
    this.matchId = matchId;
    this.onEvent = onEvent; // (eventType, payload) => void
    this.timer = null;

    // Determine current cycle from existing balls
    const existing = store.getBalls(matchId, 0);
    if (existing.length > 0) {
      this.cycle = existing[existing.length - 1].cycle || 1;
    } else {
      this.cycle = 1;
      // Seed 6 initial balls so the UI looks immediately alive on first load
      for (let i = 0; i < 6; i++) {
        this.emitNextBall({ silent: true });
      }
    }
  }

  computeScoreboard() {
    const match = store.getMatch(this.matchId);
    const balls = store.getCurrentInningsBalls(this.matchId, this.cycle);
    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;

    for (const b of balls) {
      runs += Number(b.runs || 0);
      if (b.isWicket) wickets += 1;
      if (b.extras !== 'WD' && b.extras !== 'NB') legalBalls += 1;
    }

    const completedOvers = Math.floor(legalBalls / 6);
    const ballsInCurrentOver = legalBalls % 6;
    const overs = `${completedOvers}.${ballsInCurrentOver}`;
    const oversFloat = legalBalls / 6;
    const crr = oversFloat > 0 ? (runs / oversFloat).toFixed(2) : '0.00';

    const maxBalls = (match.totalOvers || 50) * 6;
    const ballsRemaining = Math.max(0, maxBalls - legalBalls);
    const runsNeeded = Math.max(0, (match.target || 313) - runs);
    const rrr = ballsRemaining > 0 ? ((runsNeeded * 6) / ballsRemaining).toFixed(2) : '0.00';

    // Current over balls (for the over progress bar)
    const activeOverNumber = completedOvers + 1; // 1-indexed over currently being bowled or next
    const currentOverBalls =
      ballsInCurrentOver === 0 && balls.length > 0
        ? balls.slice(-6)
        : balls.filter((b) => b.over === completedOvers);

    // Current batsmen & partnership from last wicket
    let lastWicketIdx = -1;
    for (let i = balls.length - 1; i >= 0; i--) {
      if (balls[i].isWicket) {
        lastWicketIdx = i;
        break;
      }
    }
    const pBalls = balls.slice(lastWicketIdx + 1);
    const pRuns = pBalls.reduce((s, b) => s + Number(b.runs || 0), 0);
    const pLegal = pBalls.filter((b) => b.extras !== 'WD' && b.extras !== 'NB').length;

    const striker = BATSMEN[Math.min(wickets, BATSMEN.length - 1)];
    const nonStriker = BATSMEN[Math.min(wickets + 1, BATSMEN.length - 1)];
    const currentBowler = BOWLERS[completedOvers % BOWLERS.length];

    return {
      matchId: this.matchId,
      innings: match.innings,
      cycle: this.cycle,
      runs,
      wickets,
      legalBalls,
      completedOvers,
      ballsInCurrentOver,
      activeOverNumber,
      overs,
      crr,
      rrr,
      target: match.target,
      runsNeeded,
      ballsRemaining,
      partnershipRuns: pRuns,
      partnershipBalls: pLegal,
      striker,
      nonStriker,
      currentBowler,
      currentOverBalls: currentOverBalls.slice(-6),
    };
  }

  emitNextBall({ silent = false, forceRuns = null, forceWicket = false, forceExtras = null } = {}) {
    const sb = this.computeScoreboard();

    // Loop forever: if innings ended (50 overs, 10 wickets, or target chased), start a fresh cycle
    if (sb.completedOvers >= 50 || sb.wickets >= 10 || sb.runs >= sb.target) {
      this.cycle += 1;
    }

    const cur = this.computeScoreboard();
    const over = cur.completedOvers;
    const ballInOver = cur.ballsInCurrentOver + 1;
    const bowler = BOWLERS[over % BOWLERS.length];
    const batsman = BATSMEN[Math.min(cur.wickets, BATSMEN.length - 1)];

    let batterRuns = 0;
    let extraRuns = 0;
    let isWicket = false;
    let extras = forceExtras || null;
    let wicketText = null;

    if (extras === 'WD') {
      extraRuns = forceRuns !== null && Number.isFinite(Number(forceRuns)) ? Math.max(1, Number(forceRuns)) : 1;
      batterRuns = 0;
      if (forceWicket) {
        isWicket = true;
        wicketText = `${batsman} st Carey b ${bowler}`;
      }
    } else if (extras === 'NB') {
      extraRuns = 1;
      batterRuns = forceRuns !== null && Number.isFinite(Number(forceRuns)) ? Math.max(0, Number(forceRuns)) : 0;
      if (forceWicket) {
        isWicket = true;
        wicketText = `${batsman} run out (${bowler})`;
      }
    } else if (extras === 'B' || extras === 'LB') {
      extraRuns = forceRuns !== null && Number.isFinite(Number(forceRuns)) ? Math.max(1, Number(forceRuns)) : 1;
      batterRuns = 0;
      if (forceWicket) {
        isWicket = true;
        wicketText = `${batsman} run out (${bowler})`;
      }
    } else if (forceWicket) {
      isWicket = true;
      batterRuns = 0;
      wicketText = `${batsman} ${pick(DISMISSALS)} ${bowler}`;
    } else if (forceRuns !== null && Number.isFinite(Number(forceRuns))) {
      batterRuns = Number(forceRuns);
    } else {
      const r = Math.random();
      if (r < 0.05) {
        isWicket = true;
        wicketText = `${batsman} ${pick(DISMISSALS)} ${bowler}`;
      } else if (r < 0.09) {
        extras = 'WD';
        extraRuns = 1;
      } else if (r < 0.12) {
        extras = 'NB';
        extraRuns = 1;
        batterRuns = Math.random() < 0.3 ? 4 : 0;
      } else if (r < 0.15) {
        extras = 'LB';
        extraRuns = 1;
      } else if (r < 0.17) {
        extras = 'B';
        extraRuns = 1;
      } else if (r < 0.35) {
        batterRuns = 0;
      } else if (r < 0.65) {
        batterRuns = 1;
      } else if (r < 0.77) {
        batterRuns = 2;
      } else if (r < 0.90) {
        batterRuns = 4;
      } else {
        batterRuns = 6;
      }
    }

    const runs = batterRuns + extraRuns;
    const isLegal = extras !== 'WD' && extras !== 'NB';
    const shotZone = pick(ZONES);
    const seq = store.nextSeq();

    const ball = {
      seq,
      matchId: this.matchId,
      cycle: this.cycle,
      innings: cur.innings,
      over,
      ballInOver,
      overLabel: `${over}.${ballInOver}`,
      runs,
      batterRuns,
      extraRuns,
      extras,
      isLegal,
      isWicket,
      wicketText,
      batsman,
      bowler,
      shotZone,
      timestamp: new Date().toISOString(),
    };

    // AI commentary strictly from ball data (synchronous, never blocks feed)
    ball.commentary = ai.generateCommentary(ball);

    store.addBall(ball);
    const updatedScoreboard = this.computeScoreboard();

    // If over just completed (6th legal ball), score predictions for that over!
    let leaderboardUpdate = null;
    if (ballInOver === 6 && isLegal) {
      const overBalls = store
        .getCurrentInningsBalls(this.matchId, this.cycle)
        .filter((b) => b.over === over);
      const overRuns = overBalls.reduce((s, b) => s + Number(b.runs || 0), 0);
      const scored = store.scoreOverPredictions(this.matchId, cur.innings, over + 1, overRuns);
      if (scored.updated > 0) {
        leaderboardUpdate = store.getLeaderboard(this.matchId);
      }
    }

    if (!silent && this.onEvent) {
      this.onEvent('ball', {
        type: 'ball',
        seq: ball.seq,
        ball,
        scoreboard: updatedScoreboard,
      });
      if (leaderboardUpdate) {
        this.onEvent('leaderboard', {
          type: 'leaderboard',
          matchId: this.matchId,
          leaderboard: leaderboardUpdate,
        });
      }
    }

    return { ball, scoreboard: updatedScoreboard };
  }

  start(intervalMs = 3000) {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.emitNextBall();
    }, intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

module.exports = MatchSimulator;
