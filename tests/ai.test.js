const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../server/ai');

const mockMatch = {
  id: 'demo',
  teamA: { code: 'IND', name: 'India' },
  teamB: { code: 'AUS', name: 'Australia', innings1Runs: 312, innings1Wickets: 7, innings1Overs: 50 },
  target: 313,
};

const mockScoreboard = {
  runs: 18,
  wickets: 1,
  overs: '1.2',
  legalBalls: 8,
  crr: '13.50',
  rrr: '6.02',
  ballsRemaining: 292,
  currentOverBalls: [],
};

test('M6: Top scorer excludes wides, byes, leg-byes from batter runs', () => {
  const balls = [
    { batsman: 'Gill', runs: 4, batterRuns: 4, extras: null },
    { batsman: 'Gill', runs: 5, batterRuns: 4, extras: 'NB' }, // 4 off bat + 1 NB
    { batsman: 'Rahul', runs: 6, batterRuns: 0, extras: 'WD' }, // 0 off bat
    { batsman: 'Rahul', runs: 4, batterRuns: 0, extras: 'B' },  // 0 off bat
    { batsman: 'Rahul', runs: 2, batterRuns: 2, extras: null },
  ];
  const ans = ai.answerMatchQuestion('Who is the top scorer?', {
    match: mockMatch,
    scoreboard: mockScoreboard,
    balls,
    leaderboard: [],
  });
  assert.match(ans, /Gill is the top scorer with 8 run\(s\)/);
});

test('M6: Tied top scorers are reported accurately', () => {
  const balls = [
    { batsman: 'Gill', runs: 4, batterRuns: 4, extras: null },
    { batsman: 'Rahul', runs: 4, batterRuns: 4, extras: null },
  ];
  const ans = ai.answerMatchQuestion('Who is the top scorer?', {
    match: mockMatch,
    scoreboard: mockScoreboard,
    balls,
    leaderboard: [],
  });
  assert.match(ans, /Gill and Rahul are tied as top scorers with 4 run\(s\) each/);
});

test('M6: Individual batter runs and unknown player refusal', () => {
  const balls = [{ batsman: 'Kohli', runs: 6, batterRuns: 6, extras: null }];
  const known = ai.answerMatchQuestion('How many runs did Kohli score?', {
    match: mockMatch,
    scoreboard: mockScoreboard,
    balls,
    leaderboard: [],
  });
  assert.match(known, /Kohli has scored 6 run\(s\)/);

  const unknown = ai.answerMatchQuestion('How many runs did Dhoni score?', {
    match: mockMatch,
    scoreboard: mockScoreboard,
    balls,
    leaderboard: [],
  });
  assert.match(unknown, /no stored batting data/i);
});

test('M6: Run rate and unavailable info refusal', () => {
  const crr = ai.answerMatchQuestion('What is the current run rate?', {
    match: mockMatch,
    scoreboard: mockScoreboard,
    balls: [],
    leaderboard: [],
  });
  assert.match(crr, /Current Run Rate \(CRR\) is 13\.50/);

  const weather = ai.answerMatchQuestion('Will it rain in Melbourne?', {
    match: mockMatch,
    scoreboard: mockScoreboard,
    balls: [],
    leaderboard: [],
  });
  assert.match(weather, /only answer questions using stored live match data/i);
});
