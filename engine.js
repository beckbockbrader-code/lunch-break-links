// Lunch Break Links engine: the daily course generator and the ball physics.
// The game page and the score-checking server function both run this file, so a
// round replayed on the server lands exactly where it did in the player's browser.
// To keep results identical on every device, physics uses only + - * / and
// Math.sqrt / floor / round / imul (exact in every JavaScript engine) and never
// Math.sin, cos, hypot, atan2 or random. Time is counted in whole steps.

export const W = 800, H = 500, R = 7, CUP = 12, MAXSP = 1000, HZ = 240, DT = 1 / 240;
export const BORDER = [[0, 0, W, 16], [0, H - 16, W, 16], [0, 0, 16, H], [W - 16, 0, 16, H]];
const PI = 3.141592653589793, TAU = 6.283185307179586;
const MAX_STEPS = HZ * 1800;   // 30 minutes of play per hole at most
const ROUND_BUDGET = 1500000;  // physics steps a server will run to check one round

export function dsin(x) {
  x -= Math.round(x / TAU) * TAU;
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x;
  const q = x * x;
  return x * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110)))));
}
export const dcos = x => dsin(x + PI / 2);
const len = (x, y) => Math.sqrt(x * x + y * y);

export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------------- days and seasons ---------------- */
const pad2 = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export function seasonOf(key) { const m = +key.slice(5, 7); return m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'fall'; }
export function courseNo(key) { const [y, m, d] = key.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 0, 1)) / 864e5) + 1; }

/* ---------------- course generator ---------------- */
const NAMES = {
  gates: ['Snow fence', 'Garden gate', 'Turnstiles', 'Picket fence'],
  dogleg: ['Cold shoulder', 'Primrose path', 'Boardwalk bend', 'Corn maze corner'],
  windmill: ['Frozen windmill', 'Windmill', 'The windmill', 'Harvest windmill'],
  river: ['Thin ice', 'Duck pond', 'Pool party', 'Rainy creek'],
  slope: ['Sledding hill', 'Rolling hills', 'Sand dune', 'Hayride hill'],
  bumpers: ['Ornament alley', 'Bumblebees', 'Beach balls', 'Pumpkin patch'],
  portal: ['Chimney drop', 'Rabbit hole', 'Heat wave', 'Haunted door'],
  movers: ['Snowplows', 'Spring cleaning', 'Rush hour', 'Leaf blowers'],
  zigzag: ['Mitten maze', 'Hedge maze', 'Lazy river', 'Scarecrow switchback'],
  rink: ['Ice rink', 'Ice rink', 'Ice rink', 'Ice rink'],
  fortress: ['Igloo', 'Bird house', 'Sandcastle', 'Haybale fort'],
};
const SI = { winter: 0, spring: 1, summer: 2, fall: 3 };
const blank = () => ({ walls: [], sand: [], ice: [], water: [], slopes: [], bumpers: [], spinners: [], movers: [], portals: null });

export function makeCourse(key) {
  const season = seasonOf(key);
  const r = mulberry(hashStr('lbl:' + key));
  const rf = (a, b) => a + r() * (b - a), coin = p => r() < p;
  const T = {
    gates() {
      const h = blank(), n = coin(.5) ? 1 : 2, xs = n === 1 ? [rf(340, 420)] : [rf(240, 300), rf(470, 530)];
      for (const x of xs) { const c = rf(110, 390), g = rf(92, 115); h.walls.push([x, 16, 36, c - g / 2 - 16], [x, c + g / 2, 36, 484 - c - g / 2]); }
      return Object.assign(h, { par: n + 1, start: [90, rf(100, 400)], cup: [710, rf(100, 400)], diff: n });
    },
    dogleg() {
      const h = blank(), x0 = rf(170, 230), y0 = rf(140, 190); h.walls.push([x0, y0, 784 - x0, 484 - y0]);
      if (coin(.5)) h.sand.push([16, 16, rf(90, 130), rf(80, 110)]);
      return Object.assign(h, { par: 3, start: [x0 / 2 + 8, 420], cup: [rf(620, 720), y0 / 2 + 8], diff: 2 });
    },
    windmill() {
      const h = blank(), x = rf(340, 460), y = rf(200, 300); h.walls.push([x - 30, 16, 60, y - 84 - 16], [x - 30, y + 84, 60, 484 - y - 84]);
      h.spinners.push([x, y, 78, rf(1, 1.7) * (coin(.5) ? 1 : -1)]);
      return Object.assign(h, { par: 3, start: [100, rf(150, 350)], cup: [700, rf(150, 350)], diff: 3 });
    },
    river() {
      const h = blank(), x = rf(290, 410), w = rf(100, 150), c = rf(110, 390), g = rf(72, 96);
      h.water.push([x, 16, w, c - g / 2 - 16], [x, c + g / 2, w, 484 - c - g / 2]);
      if (coin(.6)) h.bumpers.push([rf(x + w + 70, 720), rf(120, 380), 20]);
      return Object.assign(h, { par: 3, start: [100, rf(100, 400)], cup: [705, rf(100, 400)], diff: 3 });
    },
    slope() {
      const h = blank();
      if (coin(.6)) { const f = rf(200, 300); h.slopes.push([220, 16, 360, 468, 0, f]); h.sand.push([220, 414, 360, 70]); const y = rf(90, 150); return Object.assign(h, { par: 3, start: [100, y], cup: [700, rf(90, 180)], diff: 3 }); }
      const f = rf(110, 170); h.slopes.push([200, 16, 400, 468, -f, 0]); return Object.assign(h, { par: 3, start: [90, rf(150, 350)], cup: [705, rf(150, 350)], diff: 3 });
    },
    bumpers() {
      const h = blank(), cy = rf(170, 330), rows = [130, 250, 370];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { if (i === 1 && coin(.5)) continue; const y = rows[j] + (i === 1 ? 60 : 0); if (y > 420) continue; h.bumpers.push([300 + i * 110 + rf(-12, 12), y + rf(-12, 12), rf(18, 24)]); }
      h.walls.push([640, cy - 80, 144, 14], [640, cy + 66, 144, 14]);
      return Object.assign(h, { par: 3, start: [100, rf(150, 350)], cup: [715, cy], diff: 3 });
    },
    portal() {
      const h = blank(), x = rf(360, 420); h.walls.push([x, 16, 40, 468]);
      h.portals = [[rf(200, 300), rf(130, 370)], [rf(x + 120, x + 220), rf(130, 370)]];
      if (coin(.6)) h.sand.push([rf(x + 60, 620), coin(.5) ? 16 : 394, rf(100, 150), 90]);
      return Object.assign(h, { par: 3, start: [100, rf(100, 400)], cup: [rf(680, 720), rf(100, 400)], diff: 3 });
    },
    movers() {
      const h = blank(), n = coin(.5) ? 2 : 3, xs = n === 2 ? [300, 500] : [250, 420, 590];
      for (const x of xs) h.movers.push([x + rf(-20, 20), 40, rf(120, 150), 250, rf(130, 150), rf(1, 1.6), rf(0, 6.28)]);
      return Object.assign(h, { par: n + 1, start: [90, 250], cup: [720, rf(150, 350)], diff: n + 1 });
    },
    zigzag() {
      const h = blank(), n = coin(.5) ? 2 : 3, xs = n === 2 ? [280, 520] : [230, 400, 570], L = rf(310, 340);
      xs.forEach((x, i) => { x += rf(-15, 15); h.walls.push(i % 2 === 0 ? [x, 16, 30, L] : [x, 484 - L, 30, L]); });
      return Object.assign(h, { par: n + 1, start: [90, 400], cup: [715, n % 2 ? 400 : 100], diff: n + 1 });
    },
    rink() {
      const h = blank(); h.ice.push([180, 60, rf(420, 480), 380]); const cy = rf(150, 350);
      h.walls.push([735, cy - 60, 14, 120]); if (coin(.6)) h.bumpers.push([rf(380, 480), rf(140, 360), 20]);
      return Object.assign(h, { par: 2, start: [100, rf(150, 350)], cup: [705, cy], diff: 1 });
    },
    fortress() {
      const h = blank(), cx = rf(600, 660), cy = 250;
      h.walls.push([cx - 80, cy - 70, 14, 160], [cx + 66, cy - 70, 14, 160], [cx - 80, cy + 76, 160, 14]);
      if (coin(.5)) h.sand.push([200, 330, rf(120, 200), 110]);
      return Object.assign(h, { par: 3, start: [100, rf(300, 400)], cup: [cx, cy + 30], diff: 4 });
    },
  };
  let pool = Object.keys(T).filter(k => k !== 'rink' || season === 'winter');
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  pool = pool.slice(0, 9);
  const holes = pool.map(k => {
    let h = T[k](); h.kind = k; h.name = NAMES[k][SI[season]];
    if (coin(.5)) h = mirror(h, true, false); if (coin(.5)) h = mirror(h, false, true);
    sprinkle(h, r, season); return h;
  });
  holes.sort((a, b) => a.diff - b.diff);
  return holes;
}
function mirror(h, fx, fy) {
  const X = x => fx ? W - x : x, Y = y => fy ? H - y : y, RX = r => fx ? W - r[0] - r[2] : r[0], RY = r => fy ? H - r[1] - r[3] : r[1];
  const rc = r => [RX(r), RY(r), r[2], r[3]];
  return {
    ...h, walls: h.walls.map(rc), sand: h.sand.map(rc), ice: h.ice.map(rc), water: h.water.map(rc),
    slopes: h.slopes.map(s => [RX(s), RY(s), s[2], s[3], fx ? -s[4] : s[4], fy ? -s[5] : s[5]]),
    bumpers: h.bumpers.map(b => [X(b[0]), Y(b[1]), b[2]]), spinners: h.spinners.map(s => [X(s[0]), Y(s[1]), s[2], (fx !== fy) ? -s[3] : s[3]]),
    movers: h.movers.map(m => [fx ? W - m[0] - m[1] : m[0], m[1], m[2], Y(m[3]), m[4], m[5], fy ? m[6] + PI : m[6]]),
    portals: h.portals && h.portals.map(p => [X(p[0]), Y(p[1])]), start: [X(h.start[0]), Y(h.start[1])], cup: [X(h.cup[0]), Y(h.cup[1])],
  };
}
function sprinkle(h, r, season) {
  const rf = (a, b) => a + r() * (b - a);
  const block = [...h.walls, ...h.water, ...h.sand, ...h.ice, ...h.slopes.map(s => s.slice(0, 4)),
    ...h.movers.map(m => [m[0], m[3] - m[4] - m[2] / 2, m[1], 2 * m[4] + m[2]]), ...h.spinners.map(s => [s[0] - s[2], s[1] - s[2], 2 * s[2], 2 * s[2]]),
    ...h.bumpers.map(b => [b[0] - b[2], b[1] - b[2], 2 * b[2], 2 * b[2]]), ...(h.portals || []).map(p => [p[0] - 25, p[1] - 25, 50, 50]),
    [h.start[0] - 35, h.start[1] - 35, 70, 70], [h.cup[0] - 40, h.cup[1] - 40, 80, 80]];
  const free = (x, y, w, hh, pad) => x > 16 + pad * .3 && y > 16 + pad * .3 && x + w < 784 - pad * .3 && y + hh < 484 - pad * .3 && block.every(b => x + w + pad <= b[0] || b[0] + b[2] + pad <= x || y + hh + pad <= b[1] || b[1] + b[3] + pad <= y);
  const n = Math.floor(rf(0, 2.6));
  for (let k = 0; k < n; k++) for (let t = 0; t < 40; t++) {
    const w = rf(70, 140), hh = rf(60, 110), x = rf(20, 780 - w), y = rf(20, 480 - hh);
    if (free(x, y, w, hh, 6)) { const rr = [x, y, w, hh]; (season === 'winter' && r() < .5 ? h.ice : h.sand).push(rr); block.push(rr); break; }
  }
  if (h.kind !== 'bumpers' && r() < .35) for (let t = 0; t < 40; t++) {
    const x = rf(60, 740), y = rf(60, 440), rad = 18;
    if (free(x - rad, y - rad, 2 * rad, 2 * rad, 62)) { h.bumpers.push([x, y, rad]); break; }
  }
}

/* ---------------- physics ---------------- */
const inR = (x, y, r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];

// One ball on one hole. step() advances one 1/240 s tick and returns an event or null:
// 'water' (penalty, ball back where it was hit from), 'sink', 'picked' (10 strokes), 'rest'.
export class Sim {
  constructor(hole) {
    this.h = hole; this.t = 0; this.n = 0; this.state = 'aim'; this.strokes = 0; this.score = null;
    this.b = { x: hole.start[0], y: hole.start[1], vx: 0, vy: 0 };
    this.shotPos = [this.b.x, this.b.y]; this.slowN = 0; this.portUntil = 0; this.inCup = false; this.fx = null;
    const m = R + 4;
    this.zones = [...hole.movers.map(v => [v[0] - m, v[3] - v[4] - v[2] / 2 - m, v[1] + 2 * m, 2 * v[4] + v[2] + 2 * m]),
      ...hole.spinners.map(s => [s[0] - s[2] - 6 - m, s[1] - s[2] - 6 - m, 2 * (s[2] + 6 + m), 2 * (s[2] + 6 + m)])];
  }
  emit(type, x, y, v) { if (this.fx) this.fx.push({ type, x, y, v }); }
  moverRect(m) { const a = this.t * DT * m[5] + m[6]; return { r: [m[0], m[3] + m[4] * dsin(a) - m[2] / 2, m[1], m[2]], vy: m[4] * m[5] * dcos(a) }; }
  spinnerAngle(s) { return this.t * DT * s[3]; }
  shoot(vx, vy) {
    if (this.state !== 'aim') return false;
    this.b.vx = vx; this.b.vy = vy; this.shotPos = [this.b.x, this.b.y];
    this.strokes++; this.state = 'roll'; this.slowN = 0; this.emit('putt', this.b.x, this.b.y, len(vx, vy) / MAXSP);
    return true;
  }
  nearMoving() { return this.zones.some(z => inR(this.b.x, this.b.y, z)); }
  bounce(nx, ny, mvx, mvy, e) {
    const b = this.b; let rx = b.vx - mvx, ry = b.vy - mvy; const vn = rx * nx + ry * ny;
    if (vn < 0) { rx -= (1 + e) * vn * nx; ry -= (1 + e) * vn * ny; b.vx = rx + mvx; b.vy = ry + mvy; if (vn < -80) this.emit('knock', b.x, b.y, -vn); }
  }
  hitRect(r, mvy = 0) {
    const b = this.b, cx = Math.max(r[0], Math.min(b.x, r[0] + r[2])), cy = Math.max(r[1], Math.min(b.y, r[1] + r[3]));
    const dx = b.x - cx, dy = b.y - cy, d = len(dx, dy); if (d >= R) return false;
    let nx, ny, pen;
    if (d === 0) {
      const o = [[b.x - r[0], -1, 0], [r[0] + r[2] - b.x, 1, 0], [b.y - r[1], 0, -1], [r[1] + r[3] - b.y, 0, 1]].sort((p, q) => p[0] - q[0])[0];
      nx = o[1]; ny = o[2]; pen = R + o[0];
    } else { nx = dx / d; ny = dy / d; pen = R - d; }
    b.x += nx * pen; b.y += ny * pen; this.bounce(nx, ny, 0, mvy, .7); return true;
  }
  hitSeg(ax, ay, bx, by, th, cx, cy, w) {
    const b = this.b, ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((b.x - ax) * ex + (b.y - ay) * ey) / (ex * ex + ey * ey)));
    const px = ax + ex * t, py = ay + ey * t, dx = b.x - px, dy = b.y - py, d = len(dx, dy) || .001;
    if (d >= R + th) return false;
    const nx = dx / d, ny = dy / d; b.x += nx * (R + th - d); b.y += ny * (R + th - d);
    this.bounce(nx, ny, -w * (py - cy), w * (px - cx), .6); return true;
  }
  hitMoving() {
    let hit = false;
    for (const m of this.h.movers) { const { r, vy } = this.moverRect(m); if (this.hitRect(r, vy)) hit = true; }
    for (const s of this.h.spinners) {
      const a = this.spinnerAngle(s);
      for (const k of [0, PI / 2]) { const c = dcos(a + k) * s[2], sn = dsin(a + k) * s[2]; if (this.hitSeg(s[0] - c, s[1] - sn, s[0] + c, s[1] + sn, 6, s[0], s[1], s[3])) hit = true; }
    }
    return hit;
  }
  step() {
    this.t++; this.n++;
    if (this.state === 'aim') {
      // A resting ball only moves if something moving knocks it.
      if (this.zones.length && this.hitMoving()) { this.state = 'roll'; this.slowN = 0; for (const w of this.h.walls) this.hitRect(w); for (const w of BORDER) this.hitRect(w); }
      return null;
    }
    if (this.state !== 'roll') return null;
    const h = this.h, b = this.b; let ax = 0, ay = 0, fr = 1;
    for (const s of h.slopes) if (inR(b.x, b.y, s)) { ax += s[4]; ay += s[5]; }
    for (const s of h.sand) if (inR(b.x, b.y, s)) fr = 4.5;
    for (const s of h.ice) if (inR(b.x, b.y, s)) fr = .12;
    b.vx += ax * DT; b.vy += ay * DT;
    let sp = len(b.vx, b.vy);
    if (sp > 0) { const n = Math.max(0, sp - (55 * fr + .7 * fr * sp) * DT); b.vx *= n / sp; b.vy *= n / sp; sp = n; }
    b.x += b.vx * DT; b.y += b.vy * DT;
    this.hitMoving();
    for (const w of h.walls) this.hitRect(w);
    for (const w of BORDER) this.hitRect(w);
    h.bumpers.forEach((u, i) => {
      const dx = b.x - u[0], dy = b.y - u[1], d = len(dx, dy);
      if (d < R + u[2] && d > 0) {
        const nx = dx / d, ny = dy / d; b.x = u[0] + nx * (R + u[2]); b.y = u[1] + ny * (R + u[2]);
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; b.vx += nx * 120; b.vy += ny * 120; this.emit('boing', u[0], u[1], i); }
      }
    });
    if (h.portals && this.t >= this.portUntil) {
      for (let k = 0; k < 2; k++) {
        const p = h.portals[k], q = h.portals[1 - k];
        if (len(b.x - p[0], b.y - p[1]) < 14) { const s2 = len(b.vx, b.vy) || 1; b.x = q[0] + b.vx / s2 * 20; b.y = q[1] + b.vy / s2 * 20; this.portUntil = this.t + 120; this.emit('warp', q[0], q[1]); break; }
      }
    }
    for (const w of h.water) if (inR(b.x, b.y, w)) {
      this.emit('water', b.x, b.y); this.strokes++; b.x = this.shotPos[0]; b.y = this.shotPos[1]; b.vx = b.vy = 0;
      if (this.strokes >= 10) { this.state = 'done'; this.score = 10; return 'picked'; }
      this.state = 'aim'; return 'water';
    }
    sp = len(b.vx, b.vy);
    const dx = h.cup[0] - b.x, dy = h.cup[1] - b.y, d = len(dx, dy);
    if (d < CUP) {
      if (sp < 430 && d < CUP - 2) { this.state = 'done'; this.score = this.strokes; this.emit('sink', h.cup[0], h.cup[1]); return 'sink'; }
      if (!this.inCup) { this.inCup = true; this.emit('lip', h.cup[0], h.cup[1], sp); }
      b.vx += dx * 30 * DT; b.vy += dy * 30 * DT;
    } else this.inCup = false;
    if (sp === 0 && !ax && !ay) return this.rest();
    if (sp < 14) { if (++this.slowN > 216) return this.rest(); } else this.slowN = 0;
    return null;
  }
  rest() {
    this.b.vx = this.b.vy = 0; this.slowN = 0;
    if (this.strokes >= 10) { this.state = 'done'; this.score = 10; return 'picked'; }
    this.state = 'aim'; return 'rest';
  }
  // Move time forward to step t without hitting anything. A resting ball away from
  // anything that moves cannot change, so whole stretches are skipped at once.
  waitUntil(t) {
    while (this.t < t && this.state !== 'done') {
      if (this.state === 'aim' && !this.nearMoving()) this.t = t; else this.step();
    }
  }
}

/* ---------------- replays ---------------- */
// A hole's shots: [[vx, vy, t], ...], whole numbers; t is the step the putt was hit on.
export function playShots(hole, shots, finish = true) {
  const s = new Sim(hole);
  for (const shot of shots) {
    if (!Array.isArray(shot) || shot.length !== 3 || !shot.every(Number.isInteger)) return { ok: false, why: 'bad shot', sim: s };
    const [vx, vy, t] = shot;
    if (t < s.t || t > MAX_STEPS || len(vx, vy) > MAXSP + 2) return { ok: false, why: 'bad shot', sim: s };
    s.waitUntil(t);
    if (s.t !== t || s.state !== 'aim') return { ok: false, why: 'ball not ready', sim: s };
    s.shoot(vx, vy);
    while (s.state === 'roll' && s.t < MAX_STEPS) s.step();
    if (s.n > ROUND_BUDGET) return { ok: false, why: 'too long', sim: s };
  }
  if (finish && s.state !== 'done') return { ok: false, why: 'hole not finished', sim: s };
  return { ok: true, score: s.score, sim: s };
}
export function replayRound(course, rounds) {
  if (!Array.isArray(rounds) || rounds.length !== 9) return { ok: false, why: 'need 9 holes' };
  const holes = []; let steps = 0;
  for (let i = 0; i < 9; i++) {
    if (!Array.isArray(rounds[i]) || rounds[i].length > 10) return { ok: false, why: 'bad hole ' + (i + 1) };
    const r = playShots(course[i], rounds[i]);
    if (!r.ok) return { ok: false, why: `hole ${i + 1}: ${r.why}` };
    if ((steps += r.sim.n) > ROUND_BUDGET) return { ok: false, why: 'too long' };
    holes.push(r.score);
  }
  return { ok: true, holes, total: holes.reduce((a, b) => a + b, 0), par: course.reduce((a, h) => a + h.par, 0) };
}
