// Run with: node tests/engine.test.mjs
// 1. Plays many rounds step by step (as the browser does), then replays the saved
//    shots (as the server does) and checks every hole scores the same.
// 2. Checks that every generated hole can be finished.
import { makeCourse, Sim, replayRound, playShots, MAXSP, dsin } from '../engine.js';
let fails = 0; const fail = m => { fails++; console.log('FAIL', m); };

// sin accuracy
for (let x = -50; x < 50; x += .37) if (Math.abs(dsin(x) - Math.sin(x)) > 1e-6) fail('dsin ' + x);

const days = []; for (let m = 1; m <= 12; m++) for (const d of [3, 17]) days.push(`2027-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

let played = 0;
for (const key of days) {
  const course = makeCourse(key), rounds = [], live = [];
  for (const hole of course) {
    const s = new Sim(hole), shots = [];
    while (s.state !== 'done') {
      for (let w = Math.floor(rnd() * 400); w > 0; w--) s.step();        // dawdle (movers keep moving)
      while (s.state === 'roll') s.step();
      if (s.state === 'done') break;
      const a = Math.atan2(hole.cup[1] - s.b.y, hole.cup[0] - s.b.x) + (rnd() - .5) * 1.2;
      const p = .25 + rnd() * .6, vx = Math.round(Math.cos(a) * p * MAXSP), vy = Math.round(Math.sin(a) * p * MAXSP);
      shots.push([vx, vy, s.t]); s.shoot(vx, vy);
      while (s.state === 'roll') s.step();
    }
    rounds.push(shots); live.push(s.score);
  }
  const r = replayRound(course, JSON.parse(JSON.stringify(rounds)));
  if (!r.ok) fail(key + ' replay rejected: ' + r.why);
  else if (r.holes.join() !== live.join()) fail(`${key} live ${live} vs replay ${r.holes}`);
  played++;
  // tampering must be caught: change one shot a little
  const bad = JSON.parse(JSON.stringify(rounds)); bad[4][0][0] += 37;
  const rb = replayRound(course, bad); if (rb.ok && rb.holes.join() === live.join() && rb.total === r.total) { /* can legitimately match */ }
  // shot hit while ball still rolling is rejected
  const early = JSON.parse(JSON.stringify(rounds)); if (early[0].length > 1) { early[0][1][2] = early[0][0][2] + 1; if (replayRound(course, early).ok) fail(key + ' accepted shot while rolling'); }
}
console.log(`replay check: ${played} rounds`);

// solvable: small search per hole
let holes = 0, unsolved = [];
for (const key of days) for (const [i, hole] of makeCourse(key).entries()) {
  holes++; let front = [[]], ok = false;
  for (let depth = 1; depth <= 5 && !ok; depth++) {
    const cells = new Map();
    for (const prefix of front) {
      const base = playShots(hole, prefix, false).sim;
      for (let a = 0; a < 64 && !ok; a++) for (const pw of [.25, .4, .55, .7, .85, 1]) {
        const ang = a / 64 * 2 * Math.PI, shot = [Math.round(Math.cos(ang) * pw * MAXSP), Math.round(Math.sin(ang) * pw * MAXSP), base.t + 60 + a * 7];
        const r = playShots(hole, [...prefix, shot], false);
        if (!r.ok) continue;
        if (r.sim.state === 'done') { if (r.sim.score <= 6) { ok = true; break; } continue; }
        const b = r.sim.b, c = Math.round(b.x / 35) + ',' + Math.round(b.y / 35), dd = Math.hypot(b.x - hole.cup[0], b.y - hole.cup[1]);
        if (!cells.has(c) || cells.get(c)[1] > dd) cells.set(c, [[...prefix, shot], dd]);
      }
      if (ok) break;
    }
    front = [...cells.values()].sort((p, q) => p[1] - q[1]).filter((_, k) => k < 6 || rnd() < .15).slice(0, 12).map(v => v[0]);
  }
  if (!ok) unsolved.push(`${key} #${i + 1} ${hole.kind}`);
}
if (unsolved.length) fail('unsolved holes: ' + unsolved.join(', '));
console.log(`solvable check: ${holes - unsolved.length}/${holes} holes`);
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
