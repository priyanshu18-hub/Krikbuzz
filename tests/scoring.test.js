const test = require('node:test');
const assert = require('node:assert/strict');
const MatchSimulator = require('../server/simulator');

test('M2: Wide (WD) adds extraRuns, 0 batterRuns, does not increment legalBalls', () => {
  const sim = new MatchSimulator('demo', null);
  const before = sim.computeScoreboard();
  const { ball, scoreboard: after } = sim.emitNextBall({ silent: true, forceExtras: 'WD', forceRuns: 1 });

  assert.equal(ball.extras, 'WD');
  assert.equal(ball.isLegal, false);
  assert.equal(ball.batterRuns, 0);
  assert.equal(ball.extraRuns, 1);
  assert.equal(ball.runs, 1);
  assert.equal(after.runs, before.runs + 1);
  assert.equal(after.legalBalls, before.legalBalls);
  assert.equal(after.overs, before.overs);
});

test('M2: No-ball (NB) adds 1 extra + batterRuns, does not increment legalBalls', () => {
  const sim = new MatchSimulator('demo', null);
  const before = sim.computeScoreboard();
  const { ball, scoreboard: after } = sim.emitNextBall({ silent: true, forceExtras: 'NB', forceRuns: 4 });

  assert.equal(ball.extras, 'NB');
  assert.equal(ball.isLegal, false);
  assert.equal(ball.batterRuns, 4);
  assert.equal(ball.extraRuns, 1);
  assert.equal(ball.runs, 5);
  assert.equal(after.runs, before.runs + 5);
  assert.equal(after.legalBalls, before.legalBalls);
});

test('M2: Byes (B) and Leg-byes (LB) add extraRuns, 0 batterRuns, and increment legalBalls', () => {
  const sim = new MatchSimulator('demo', null);
  const b0 = sim.computeScoreboard();

  const { ball: byeBall, scoreboard: b1 } = sim.emitNextBall({ silent: true, forceExtras: 'B', forceRuns: 2 });
  assert.equal(byeBall.extras, 'B');
  assert.equal(byeBall.isLegal, true);
  assert.equal(byeBall.batterRuns, 0);
  assert.equal(byeBall.extraRuns, 2);
  assert.equal(b1.runs, b0.runs + 2);
  assert.equal(b1.legalBalls, b0.legalBalls + 1);

  const { ball: lbBall, scoreboard: b2 } = sim.emitNextBall({ silent: true, forceExtras: 'LB', forceRuns: 1 });
  assert.equal(lbBall.extras, 'LB');
  assert.equal(lbBall.isLegal, true);
  assert.equal(lbBall.batterRuns, 0);
  assert.equal(lbBall.extraRuns, 1);
  assert.equal(b2.runs, b1.runs + 1);
  assert.equal(b2.legalBalls, b1.legalBalls + 1);
});

test('M2: Wicket + Wide (stumped) increments wickets without incrementing legalBalls', () => {
  const sim = new MatchSimulator('demo', null);
  const before = sim.computeScoreboard();
  const { ball, scoreboard: after } = sim.emitNextBall({
    silent: true,
    forceExtras: 'WD',
    forceWicket: true,
  });

  assert.equal(ball.isWicket, true);
  assert.equal(ball.extras, 'WD');
  assert.equal(after.wickets, before.wickets + 1);
  assert.equal(after.legalBalls, before.legalBalls);
});
