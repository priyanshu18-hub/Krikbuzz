// Lightweight, deterministic, zero-hallucination AI module for Krikbuzz Live
// (a) 1-line commentary strictly from ball data
// (b) Chat abuse moderation (returns 422 on abuse)
// (c) Grounded Match Q&A strictly from stored match state (never invents stats)

const ABUSE_PATTERNS = [
  /\b(idiot|stupid|dumbass|moron|bastard|asshole|fuck|fucking|shit|bitch|slut|whore|cunt|retard)\b/i,
  /\b(kill\s+yourself|kys|go\s+die|death\s+threat)\b/i,
  /\b(scam|phishing|free\s+crypto|buy\s+followers|click\s+here)\b/i,
];

function moderateChat(text) {
  const clean = String(text || '').trim();
  if (!clean) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }
  if (clean.length > 300) {
    return { allowed: false, reason: 'Message exceeds 300 characters.' };
  }
  for (const rx of ABUSE_PATTERNS) {
    if (rx.test(clean)) {
      return {
        allowed: false,
        reason: 'Message blocked by AI moderation: abusive or spam content detected.',
      };
    }
  }
  return { allowed: true };
}

function generateCommentary(ball) {
  const { batsman, bowler, runs, isWicket, wicketText, shotZone, extras } = ball;
  if (isWicket) {
    return `OUT! ${wicketText || `${batsman} dismissed off ${bowler}`}. Big breakthrough!`;
  }
  if (extras === 'WD') {
    return `Wide ball from ${bowler}, drifts down the channel for an extra run.`;
  }
  if (extras === 'NB') {
    return `No ball! ${bowler} oversteps, ${ball.batterRuns > 0 ? `${batsman} picks up ${ball.batterRuns} off it.` : 'free hit coming up.'}`;
  }
  if (extras === 'B') {
    return `Byes! Beats the keeper, ${batsman} sneaks ${ball.extraRuns} bye(s) off ${bowler}.`;
  }
  if (extras === 'LB') {
    return `Leg-bye! Off the pads of ${batsman}, ${ball.extraRuns} run(s) added.`;
  }
  if (runs === 6) {
    return `SIX! ${batsman} launches ${bowler} over ${shotZone || 'deep midwicket'} into the stands!`;
  }
  if (runs === 4) {
    return `FOUR! ${batsman} pierces ${shotZone || 'extra cover'} off ${bowler} for a crisp boundary.`;
  }
  if (runs === 2) {
    return `Good running by ${batsman}, tucked into ${shotZone || 'the gap'} off ${bowler} for two.`;
  }
  if (runs === 1) {
    return `${batsman} nudges ${bowler} to ${shotZone || 'mid-on'} for a quick single.`;
  }
  return `Dot ball. ${bowler} keeps it tight to ${batsman}, defended back solidly.`;
}

function computeBatterRuns(balls) {
  const totals = new Map();
  for (const b of balls || []) {
    if (!b.batsman) continue;
    const isNonBatExtra = b.extras === 'WD' || b.extras === 'B' || b.extras === 'LB';
    const bRuns =
      b.batterRuns !== undefined
        ? Number(b.batterRuns)
        : isNonBatExtra
          ? 0
          : Number(b.runs || 0);
    totals.set(b.batsman, (totals.get(b.batsman) || 0) + bRuns);
  }
  return totals;
}

function answerMatchQuestion(question, context) {
  const q = String(question || '').trim().toLowerCase();
  if (!q) {
    return 'Please ask a question about the current match score, top scorer, overs, run rate, wickets, boundaries, or leaderboard.';
  }

  const { scoreboard, balls = [], leaderboard = [], match } = context;

  // Top scorer
  if (/\b(top scorer|highest scorer|most runs|leading scorer)\b/.test(q)) {
    const totals = computeBatterRuns(balls);
    if (totals.size === 0) {
      return 'No batter runs are recorded yet in the stored deliveries.';
    }
    let maxRuns = -1;
    let leaders = [];
    for (const [name, runs] of totals.entries()) {
      if (runs > maxRuns) {
        maxRuns = runs;
        leaders = [name];
      } else if (runs === maxRuns) {
        leaders.push(name);
      }
    }
    if (leaders.length > 1) {
      return `${leaders.join(' and ')} are tied as top scorers with ${maxRuns} run(s) each.`;
    }
    return `${leaders[0]} is the top scorer with ${maxRuns} run(s).`;
  }

  // Individual batter runs (e.g. "How many runs did Gill score?" or "Dhoni runs")
  const batterTotals = computeBatterRuns(balls);
  for (const [name, runs] of batterTotals.entries()) {
    if (new RegExp(`\\b${name.toLowerCase()}\\b`).test(q)) {
      return `${name} has scored ${runs} run(s) from the stored deliveries this innings.`;
    }
  }
  if (/\b(how many runs did|runs did|score of)\b/.test(q)) {
    return 'I have no stored batting data for that player in the current match.';
  }

  // Score / total / runs
  if (/\b(score|total|how many runs|current score|batting)\b/.test(q) && !/last over|this over/.test(q)) {
    return `${match.teamA.code} are ${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} overs (CRR ${scoreboard.crr}, chasing ${match.target}, RRR ${scoreboard.rrr}).`;
  }

  // Wickets
  if (/\b(wicket|wickets|out|dismiss)\b/.test(q)) {
    const wBalls = balls.filter((b) => b.isWicket);
    if (wBalls.length === 0) {
      return `No wickets have fallen in the stored balls for the current innings (${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} ov).`;
    }
    const lastW = wBalls[wBalls.length - 1];
    return `${scoreboard.wickets} wicket(s) down in ${scoreboard.overs} overs. Most recent: ${lastW.wicketText || lastW.batsman} at ${lastW.over}.${lastW.ballInOver} off ${lastW.bowler}.`;
  }

  // Run rate / CRR / RRR
  if (/\b(run rate|crr|rrr|required|need)\b/.test(q)) {
    const runsNeeded = Math.max(0, match.target - scoreboard.runs);
    return `Current Run Rate (CRR) is ${scoreboard.crr}. Required Run Rate (RRR) is ${scoreboard.rrr}. ${match.teamA.code} need ${runsNeeded} run(s) from the remaining ${scoreboard.ballsRemaining} ball(s).`;
  }

  // Overs / balls
  if (/\b(over|overs|ball)\b/.test(q) && !/who will|predict/.test(q)) {
    const curOverRuns = scoreboard.currentOverBalls.reduce((s, b) => s + (b.runs || 0), 0);
    return `Currently at ${scoreboard.overs} overs (${scoreboard.legalBalls} legal balls). This over has yielded ${curOverRuns} run(s) so far from ${scoreboard.currentOverBalls.length} ball(s).`;
  }

  // Boundaries / fours / sixes
  if (/\b(six|sixes|6s|four|fours|4s|boundar)\b/.test(q)) {
    const fours = balls.filter((b) => b.runs === 4 && !b.isWicket).length;
    const sixes = balls.filter((b) => b.runs === 6 && !b.isWicket).length;
    return `From the ${balls.length} stored ball(s) this innings, there have been ${fours} four(s) and ${sixes} six(es).`;
  }

  // Leaderboard / top predictor
  if (/\b(leader|leaderboard|top|rank|points|winner)\b/.test(q)) {
    if (!leaderboard || leaderboard.length === 0) {
      return 'The prediction leaderboard has no entries yet.';
    }
    const top = leaderboard[0];
    return `${top.name} leads the leaderboard with ${top.points} pts (${top.exact} exact prediction(s)).`;
  }

  // Target / AUS score
  if (/\b(target|aus|australia|first innings|chase)\b/.test(q)) {
    const runsNeeded = Math.max(0, match.target - scoreboard.runs);
    return `${match.teamB.code} scored ${match.teamB.innings1Runs}/${match.teamB.innings1Wickets} (${match.teamB.innings1Overs}). ${match.teamA.code} need ${runsNeeded} run(s) to reach the target of ${match.target}.`;
  }

  // Strict refusal for unknowns (weather, history, future predictions, unstored data)
  return "I can only answer questions using stored live match data (score, wickets, overs, run rate, boundaries, target, and leaderboard). I don't have data for that question.";
}

module.exports = {
  moderateChat,
  generateCommentary,
  answerMatchQuestion,
};
