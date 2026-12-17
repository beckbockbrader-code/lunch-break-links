// Lunch Break Links: the game page. Physics and courses live in engine.js.
import { W, H, R, CUP, MAXSP, HZ, DT, BORDER, makeCourse, seasonOf, courseNo, dayKey as keyOf, Sim, playShots, mulberry } from './engine.js';

const CFG = window.LBL_CONFIG || {};
const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const fmt = d => d === 0 ? 'E' : (d > 0 ? '+' + d : '' + d);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ================= seasons ================= */
const SEASONS = {
  winter: { label: 'Winter', emoji: '❄️', turf: '#e4eef3', stripe: '#eff6f9', tee: '#bcd4df', sand: '#fbfdff', sandEdge: '#9fbcce', sandDot: '#b3cad8', water: '#1f5f8f', wave: 'rgba(220,240,255,.55)', ball: '#ff5a3c', ballEdge: '#b83a22', arrow: 'rgba(40,90,130,.3)', wall: '#7a4a2b', wallTop: '#9a6640', aim: 'rgba(30,60,90,.8)', snowCap: true, amb: 'snow' },
  spring: { label: 'Spring', emoji: '🌷', turf: '#4fbf5a', stripe: '#5ccb66', tee: '#38a145', sand: '#f7a8c4', sandEdge: '#e98aae', sandDot: '#fff2a8', water: '#3aa0d8', wave: 'rgba(255,255,255,.45)', ball: '#ffffff', ballEdge: '#c9d1d9', arrow: 'rgba(255,255,255,.35)', wall: '#8a5a33', wallTop: '#ad7647', aim: 'rgba(255,255,255,.9)', amb: 'petals' },
  summer: { label: 'Summer', emoji: '☀️', turf: '#3da84a', stripe: '#47b554', tee: '#2d8a39', sand: '#ecd08f', sandEdge: '#dcbc72', sandDot: '#d6b46a', water: '#2b8bd6', wave: 'rgba(255,255,255,.45)', ball: '#ffffff', ballEdge: '#c9d1d9', arrow: 'rgba(255,255,255,.35)', wall: '#8a5a33', wallTop: '#ad7647', aim: 'rgba(255,255,255,.9)', amb: null },
  fall: { label: 'Fall', emoji: '🍂', turf: '#7fa346', stripe: '#89ad4f', tee: '#6a8c38', sand: '#d9822b', sandEdge: '#b8641c', sandDot: '#f2b13c', water: '#3f7fa8', wave: 'rgba(255,255,255,.4)', ball: '#ffffff', ballEdge: '#c9d1d9', arrow: 'rgba(255,255,255,.35)', wall: '#7a4a2b', wallTop: '#9a6640', aim: 'rgba(255,255,255,.9)', amb: 'leaves' },
};
const THEME_BG = { winter: '#0d3b2e', spring: '#ffb6c9', summer: '#ffd23f', fall: '#e8742a' };

/* ================= player identity ================= */
const uid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
let me = store.get('lbl-me') || {};
if (!me.id || !me.tag) me = { id: uid(), tag: uid(), name: me.name || '' };
me.leagues = Array.isArray(me.leagues) ? me.leagues : [];
store.set('lbl-me', me);
const saveMe = () => store.set('lbl-me', me);

/* ================= server ================= */
const api = {
  on: !!(CFG.supabaseUrl && CFG.supabaseKey) && /^https?:$/.test(location.protocol),
  headers() { const h = { apikey: CFG.supabaseKey, 'Content-Type': 'application/json' }; if (CFG.supabaseKey.startsWith('eyJ')) h.Authorization = 'Bearer ' + CFG.supabaseKey; return h; },
  async call(url, opts) {
    const r = await fetch(url, { ...opts, headers: this.headers() });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && (j.error || j.message)) || 'The server did not answer.');
    return j;
  },
  get(path) { return this.call(`${CFG.supabaseUrl}/rest/v1/${path}`); },
  rpc(fn, args) { return this.call(`${CFG.supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }); },
  submit(body) { return this.call(`${CFG.supabaseUrl}/functions/v1/submit-round`, { method: 'POST', body: JSON.stringify(body) }); },
};
const siteUrl = () => CFG.siteUrl || (location.protocol.startsWith('http') ? location.origin + location.pathname : '');

/* ================= day ================= */
let day, season, S, HOLES, rec;
function setDay(d) {
  day = keyOf(d); season = seasonOf(day); S = SEASONS[season]; HOLES = makeCourse(day);
  document.documentElement.dataset.season = season;
  document.querySelector('meta[name=theme-color]').content = THEME_BG[season];
  $('dayname').textContent = `${S.label} course #${courseNo(day)} · ${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
  rec = store.get('lbl-day-' + day) || {};
  if (rec.official && !(Array.isArray(rec.official.scores) && Array.isArray(rec.official.shots))) rec = {};   // saved by an older version with no replay
  amb = []; $('newday').hidden = true;
}
const saveRec = () => store.set('lbl-day-' + day, rec);

/* ================= canvas & view ================= */
const cv = $('c'), ctx = cv.getContext('2d'), stage = $('stage');
let cw = 0, ch = 0, dpr = 1, k = 1, rot = false;
function fit() {
  cw = stage.clientWidth; if (!cw) return;
  rot = cw < 640 && innerHeight > innerWidth * 1.15;   // phone held upright: turn the course
  k = cw / (rot ? H : W); ch = (rot ? W : H) * k; dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); cv.style.height = ch + 'px';
}
const ro = new ResizeObserver(fit); ro.observe(stage); addEventListener('resize', fit);
const toS = (x, y) => rot ? [k * y, k * (W - x)] : [k * x, k * y];
const fromS = (X, Y) => rot ? [W - Y / k, X / k] : [X / k, Y / k];
const shake = { x: 0, y: 0, m: 0 };
function worldTf() { if (rot) ctx.setTransform(0, -k * dpr, k * dpr, 0, shake.x * dpr, (k * W + shake.y) * dpr); else ctx.setTransform(k * dpr, 0, 0, k * dpr, shake.x * dpr, shake.y * dpr); }
function screenTf() { ctx.setTransform(dpr, 0, 0, dpr, shake.x * dpr, shake.y * dpr); }
const bump = m => { if (!calm) shake.m = Math.max(shake.m, m); };

/* ================= game state ================= */
let run, sim, phase = 'play', ghost = null, ghostData = null, ghostOn = true, watch = null;
let dots = [], banner = null, parts = [], amb = [], flash = new Map(), trail = [], wobble = 0;
let drag = null, kbAng = 0, kbPow = .5, kbOn = false, paused = false, fxq = [];

function newRun(practice) {
  run = { practice, cur: 0, scores: Array(9).fill(null), shots: Array.from({ length: 9 }, () => []) };
  startHole(0);
}
function startHole(i, restore) {
  run.cur = i; const h = HOLES[i];
  if (restore && run.shots[i].length) { const r = playShots(h, run.shots[i], false); sim = r.sim; if (!r.ok) { run.shots[i] = []; sim = new Sim(h); } }
  else { run.shots[i] = []; sim = new Sim(h); }
  phase = 'play'; trail = []; kbAng = angTo(sim.b, h.cup);
  const r = mulberry(i * 977 + 13); dots = [];
  for (const s of h.sand) for (let n = 0; n < s[2] * s[3] / 90; n++) dots.push([s[0] + r() * s[2], s[1] + r() * s[3], r()]);
  $('end').classList.remove('show');
  setupGhost(); controls(); hud(); save();
  if (sim.state === 'done') finishHole(sim.score, null);
}
const angTo = (b, c) => Math.atan2(c[1] - b.y, c[0] - b.x);
function scoreWord(n, par) {
  const d = n - par;
  return n === 1 ? 'Hole in one!' : d <= -3 ? 'Albatross!' : d === -2 ? 'Eagle!' : d === -1 ? 'Birdie!' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : '+' + d;
}
function finishHole(score, word) {
  const h = HOLES[run.cur];
  run.scores[run.cur] = score; phase = 'sunk';
  if (score === 1) celebrate(); else { const [x, y] = h.cup; burst(x, y, null, score < h.par ? 50 : 24); }
  say(word || scoreWord(score, h.par), 1.6, score === 1); hud(); save();
  const token = run;
  setTimeout(() => { if (run !== token) return; if (run.cur < 8) startHole(run.cur + 1); else endRound(); }, 1700);
}
function onEvent(ev) {
  if (ev === 'water') { say(season === 'winter' ? 'Brrr! +1' : 'Splash! +1', 1.1); hud(); save(); }
  else if (ev === 'rest') { kbAng = angTo(sim.b, sim.h.cup); hud(); }
  else if (ev === 'sink') finishHole(sim.score);
  else if (ev === 'picked') finishHole(10, 'Picked up');
}
function shoot(ang, pow) {
  if (watch || phase !== 'play' || paused || sim.state !== 'aim') return;
  const vx = Math.round(Math.cos(ang) * pow * MAXSP), vy = Math.round(Math.sin(ang) * pow * MAXSP);
  const t = sim.t;
  if (sim.shoot(vx, vy)) { run.shots[run.cur].push([vx, vy, t]); trail = []; hud(); save(); }
}
function total(sc) { let s = 0, p = 0; sc.forEach((v, i) => { if (v != null) { s += v; p += HOLES[i].par; } }); return [s, p]; }
const coursePar = () => HOLES.reduce((a, h) => a + h.par, 0);

function endRound() {
  phase = 'done';
  if (!run.practice && !rec.official) {
    rec.official = { scores: run.scores.slice(), shots: run.shots.map(s => s.slice()) }; saveRec();
    const st = store.get('lbl-stats') || {}, y = new Date(); y.setDate(y.getDate() - 1);
    const [s, p] = total(run.scores);
    st.streak = st.last === keyOf(y) ? (st.streak || 0) + 1 : st.last === day ? st.streak : 1;
    st.last = day; st.played = (st.played || 0) + 1; st.best = st.best == null ? s - p : Math.min(st.best, s - p);
    store.set('lbl-stats', st);
  }
  save(); hud(); controls(); showEnd();
  if (api.on && !rec.posted && rec.official) { if (me.name) postScore(); }
  ghostData = ghostData || (rec.official ? { name: 'Your round', shots: rec.official.shots } : null);
}
function showEnd(msg) {
  const off = rec.official ? total(rec.official.scores) : null, [s, p] = total(run.scores);
  $('endT').textContent = run.practice ? 'Practice done' : s - p < 0 ? 'Under par!' : s - p === 0 ? 'Right on par' : 'Round complete';
  let t = run.practice ? `${s} strokes (${fmt(s - p)}) in practice.` : `${s} strokes (${fmt(s - p)}).`;
  if (off && run.practice) t += ` Today's score stays ${off[0]} (${fmt(off[0] - off[1])}).`;
  if (rec.posted) t += ` You're #${rec.posted.rank} today.`;
  else if (!run.practice) t += ' New holes after midnight.';
  if (msg) t += ' ' + msg;
  $('endP').textContent = t;
  $('post').hidden = !(api.on && rec.official && !rec.posted && !me.name);
  $('pname').value = me.name || '';
  $('watchTop').hidden = !(api.on && rec.posted);
  $('end').classList.add('show');
}
async function postScore() {
  if (rec.posting) return; rec.posting = true;
  $('postbtn').disabled = true; $('postbtn').textContent = 'Posting…';
  try {
    const r = await api.submit({ day, player: me.id, tag: me.tag, name: me.name, shots: rec.official.shots });
    rec.posted = { rank: r.rank, total: r.total }; delete rec.posting; saveRec();
    if (phase === 'done') showEnd();
    loadBoard();
  } catch (e) {
    delete rec.posting;
    if (phase === 'done') showEnd('Your score could not be posted: ' + e.message);
  }
  $('postbtn').disabled = false; $('postbtn').textContent = 'Post my score';
}
$('post').addEventListener('submit', e => {
  e.preventDefault();
  const n = $('pname').value.replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!n) { $('pname').focus(); return; }
  me.name = n; saveMe(); postScore();
});

/* ================= ghost ================= */
function setupGhost() {
  ghost = null;
  if (!run.practice || !ghostOn || !ghostData || watch) return;
  const shots = ghostData.shots[run.cur]; if (!shots) return;
  ghost = { name: ghostData.name, shots, gi: 0, sim: new Sim(HOLES[run.cur]) };
  while (ghost.sim.t < sim.t) ghostStep();
}
function ghostStep() {
  const g = ghost, s = g.sim;
  if (s.state === 'aim' && g.gi < g.shots.length && s.t === g.shots[g.gi][2]) { s.shoot(g.shots[g.gi][0], g.shots[g.gi][1]); g.gi++; }
  s.step();
}

/* ================= replays ================= */
async function startWatch(tag) {
  try {
    const d = await api.rpc('get_replay', { p_player: me.id, p_day: day, p_tag: tag });
    if (!d) { $('lbmsg').textContent = 'Post your own round first, then you can watch everyone else\'s.'; return; }
    watch = { name: d.name, shots: d.shots, scores: [], i: 0 };
    ghost = null; $('end').classList.remove('show'); watchHole(0); controls();
    $('cab').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    if (d.name) ghostData = { name: d.name, shots: d.shots };
  } catch (e) { $('lbmsg').textContent = 'Could not load that replay: ' + e.message; }
}
function watchHole(i) { Object.assign(watch, { i, sim: new Sim(HOLES[i]), gi: 0, wait: 0 }); trail = []; hud(); }
function watchTick() {
  const w = watch;
  if (w.wait > 0) { if (--w.wait === 0) { if (w.i < 8) watchHole(w.i + 1); else stopWatch(); } return; }
  const s = w.sim, sh = w.shots[w.i] || [];
  if (s.state === 'aim' && w.gi < sh.length && s.t === sh[w.gi][2]) { s.shoot(sh[w.gi][0], sh[w.gi][1]); w.gi++; }
  s.fx = fxq; const ev = s.step();
  if (ev === 'sink' || ev === 'picked') { w.scores[w.i] = s.score; say(ev === 'picked' ? 'Picked up' : scoreWord(s.score, s.h.par), 1.3, s.score === 1); if (s.score === 1) celebrate(); w.wait = Math.round(HZ * 1.5); hud(); }
  else if (ev) hud();
  if (s.state === 'aim' && w.gi >= sh.length && !w.wait) { w.wait = HZ; }   // replay ran out (should not happen)
}
function stopWatch() {
  watch = null; trail = []; controls(); hud(); setupGhost();
  if (phase === 'done') showEnd();
}

/* ================= HUD ================= */
function hud() {
  const v = watch ? watch.sim : sim, h = v.h, i = watch ? watch.i : run.cur;
  $('hname').textContent = h.name + (watch ? ` · watching ${watch.name}` : run.practice ? ' (practice)' : '');
  $('hnum').textContent = i + 1; $('hpar').textContent = h.par; $('hstr').textContent = v.strokes;
  const [s, p] = total(watch ? watch.scores : run.scores); $('htot').textContent = fmt(s - p);
  const live = phase !== 'done' && !watch;
  let t = '<thead><tr><th>Hole</th>' + HOLES.map((_, j) => `<th>${j + 1}</th>`).join('') + '<th>Total</th></tr></thead><tbody>';
  t += '<tr><td>Par</td>' + HOLES.map(x => `<td>${x.par}</td>`).join('') + `<td>${coursePar()}</td></tr>`;
  const cls = (val, j) => val == null ? '' : val < HOLES[j].par ? 'u' : val > HOLES[j].par ? 'o' : '';
  t += `<tr><td>${run.practice ? 'Practice' : 'You'}</td>` + run.scores.map((val, j) => `<td class="${j === run.cur && live ? 'on' : cls(val, j)}">${val ?? (j === run.cur && live ? sim.strokes || '·' : '')}</td>`).join('') + `<td>${total(run.scores)[0] || ''}</td></tr>`;
  if (rec.official && run.practice) { const [os, op] = total(rec.official.scores); t += '<tr><td>Today\'s score</td>' + rec.official.scores.map((val, j) => `<td class="${cls(val, j)}">${val}</td>`).join('') + `<td>${os} (${fmt(os - op)})</td></tr>`; }
  const st = store.get('lbl-stats') || {};
  t += `<tr><td>Your record</td><td colspan="10" style="text-align:left">${st.played ? `${st.played} course${st.played > 1 ? 's' : ''} played · streak ${st.streak || 0} day${st.streak === 1 ? '' : 's'} · best ${fmt(st.best)} vs par` : 'Finish today\'s course to start a streak'}</td></tr></tbody>`;
  $('sc').innerHTML = t;
}
function controls() {
  $('restart').hidden = !(run.practice && !watch && phase === 'play');
  $('ghostBtn').hidden = !(run.practice && ghostData && !watch);
  $('ghostBtn').textContent = 'Ghost: ' + (ghostOn ? 'on' : 'off');
  $('stopWatch').hidden = !watch;
}

/* ================= sound ================= */
let AC = null, soundOn = false;
function tone(f, d, type = 'sine', v = .12, to = 0, delay = 0) {
  if (!soundOn || !AC) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + .02);
}
let lastKnock = 0;
const sfx = {
  putt: p => tone(300 + p * 200, .08, 'triangle', .2, 120),
  knock: v => { const n = performance.now(); if (n - lastKnock < 50) return; lastKnock = n; tone(180, .06, 'square', Math.min(.08, v / 4000)); },
  boing: () => tone(500, .18, 'sine', .15, 900),
  rattle: () => { for (let i = 0; i < 4; i++) tone(900 - i * 90, .03, 'square', .05, 0, i * .045); },
  cup: () => { tone(700, .1, 'sine', .2, 350); tone(523, .12, 'triangle', .15, 0, .13); tone(784, .2, 'triangle', .15, 0, .26); },
  fanfare: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i === 5 ? .5 : .14, 'triangle', .16, 0, .3 + i * .13)),
  splash: () => tone(400, .35, 'sawtooth', .06, 60),
  warp: () => tone(200, .3, 'sine', .15, 1200),
};
function toggleSound() {
  soundOn = !soundOn;
  if (soundOn && !AC) { try { AC = new AudioContext(); } catch (e) { soundOn = false; } }
  AC?.resume?.().catch(() => { });
  $('snd').textContent = 'Sound: ' + (soundOn ? 'on' : 'off');
}

/* ================= effects ================= */
function say(t, d, big) { banner = { t, d, life: d, big }; }
function burst(x, y, col, n, speed = 1) {
  const cs = ['#ffd23f', '#e23d2e', '#fff', '#4cc3ff', '#7c3aed'], [sx, sy] = toS(x, y);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = (60 + Math.random() * 220) * speed * k;
    parts.push({ x: sx, y: sy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80 * k, l: .8 + Math.random() * .6, c: col || cs[i % 5] });
  }
}
function celebrate() {
  sfx.fanfare(); bump(9);
  for (let i = 0; i < 9; i++) setTimeout(() => { burst(120 + Math.random() * 560, 80 + Math.random() * 300, ['#ffd23f', '#ff5a3c', '#4cc3ff', '#ffffff', '#a78bfa'][i % 5], 45, 1.4); bump(4); }, i * 180);
}
function handleFx() {
  for (const e of fxq) {
    if (e.type === 'putt') sfx.putt(e.v);
    else if (e.type === 'knock') { sfx.knock(e.v); if (e.v > 320) bump(Math.min(5, e.v / 160)); }
    else if (e.type === 'boing') { flash.set(e.v, .25); sfx.boing(); bump(3); }
    else if (e.type === 'warp') { sfx.warp(); burst(e.x, e.y, '#c4b5fd', 14); }
    else if (e.type === 'water') { sfx.splash(); burst(e.x, e.y, '#bfe3ff', 22); }
    else if (e.type === 'lip') { sfx.rattle(); wobble = .35; }
    else if (e.type === 'sink') sfx.cup();
  }
  fxq.length = 0;
}

/* ================= drawing ================= */
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function wallDraw(r, col, top) {
  ctx.fillStyle = col; ctx.fillRect(r[0], r[1], r[2], r[3]);
  ctx.fillStyle = top; ctx.fillRect(r[0], r[1], r[2], Math.min(5, r[3]));
  ctx.strokeStyle = '#4a2c15'; ctx.lineWidth = 1.5; ctx.strokeRect(r[0] + .75, r[1] + .75, r[2] - 1.5, r[3] - 1.5);
  if (S.snowCap) {
    ctx.fillStyle = '#fff'; rrect(r[0] - 1, r[1] - 2, r[2] + 2, Math.min(8, r[3]), 4); ctx.fill();
    if (r[2] > 30) { ctx.beginPath(); for (let x = r[0] + 8; x < r[0] + r[2] - 6; x += 22) { ctx.moveTo(x, r[1] + 5); ctx.arc(x, r[1] + 5, 3.5, 0, Math.PI); } ctx.fill(); }
  }
}
function bumperDraw(u, f) {
  const x = u[0], y = u[1], r = u[2] + f * 14;
  if (season === 'winter') {
    const cols = ['#d62b2b', '#1f8a4c', '#e0b630', '#2f6fd6'], c = cols[Math.abs(Math.round(x * 7 + y)) % 4];
    ctx.fillStyle = f > 0 ? '#fff' : c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(x, y, r, r * .35, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(x - r * .35, y - r * .4, r * .22, 0, 7); ctx.fill();
    ctx.fillStyle = '#c0c6cc'; ctx.fillRect(x - 5, y - r - 5, 10, 7); ctx.strokeStyle = '#8a9096'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y - r - 7, 3, 0, 7); ctx.stroke();
  } else if (season === 'spring') {
    ctx.fillStyle = '#ffffff'; for (let n = 0; n < 6; n++) { const a = n * Math.PI / 3; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * .6, y + Math.sin(a) * r * .6, r * .5, 0, 7); ctx.fill(); }
    ctx.fillStyle = f > 0 ? '#fff' : '#ffcf1f'; ctx.beginPath(); ctx.arc(x, y, r * .45, 0, 7); ctx.fill();
  } else if (season === 'fall') {
    ctx.fillStyle = f > 0 ? '#ffb36b' : '#e8742a'; ctx.beginPath(); ctx.ellipse(x, y, r * 1.08, r * .92, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#b8541a'; ctx.lineWidth = 2; for (const q of [-.45, 0, .45]) { ctx.beginPath(); ctx.ellipse(x + q * r, y, r * .35, r * .9, 0, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#4f6b1f'; ctx.fillRect(x - 2.5, y - r - 5, 5, 8);
  } else {
    const cs = ['#e23d2e', '#ffffff', '#2f8fd8', '#ffd23f'];
    for (let n = 0; n < 4; n++) { ctx.fillStyle = f > 0 ? '#fff' : cs[n]; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, n * Math.PI / 2, (n + 1) * Math.PI / 2); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r * .22, 0, 7); ctx.fill();
  }
}
function ballDraw(x, y, scale, col, edge, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 3, R * scale, R * scale * .8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, R * scale, 0, 7); ctx.fill(); ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(x - 2 * scale, y - 2 * scale, R * scale * .4, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;
}
function ambient(dt) {
  if (!S.amb || calm) { amb = []; return; }
  const n = S.amb === 'snow' ? 70 : 18;
  while (amb.length < n) amb.push({ x: Math.random(), y: amb.length < n / 2 ? Math.random() : -Math.random() * .1, s: .6 + Math.random(), p: Math.random() * 6 });
  for (const a of amb) { a.y += dt * (S.amb === 'snow' ? .045 : .06) * a.s; a.x += Math.sin(now / 1000 * .8 + a.p) * dt * .02; if (a.y > 1.05) { a.y = -.03; a.x = Math.random(); } }
}
let now = 0;
function draw() {
  const v = watch ? watch.sim : sim, h = v.h, b = v.b, t = v.t * DT, real = now / 1000;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#3b2416'; ctx.fillRect(0, 0, cv.width, cv.height);
  worldTf();
  ctx.fillStyle = S.turf; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = S.stripe; for (let x = 16; x < W; x += 64) ctx.fillRect(x, 0, 32, H);
  for (const s of h.ice) {
    ctx.fillStyle = '#a9def0'; rrect(s[0], s[1], s[2], s[3], 18); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
    for (let n = 0; n < s[2] / 40; n++) { const x = s[0] + 20 + n * 40, y = s[1] + 15 + (n * 37) % Math.max(20, s[3] - 40); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 22, y + 14); ctx.stroke(); }
    ctx.strokeStyle = '#7fc3dc'; ctx.lineWidth = 2; rrect(s[0], s[1], s[2], s[3], 18); ctx.stroke();
  }
  for (const s of h.sand) { ctx.fillStyle = S.sand; rrect(s[0], s[1], s[2], s[3], 16); ctx.fill(); ctx.strokeStyle = S.sandEdge; ctx.lineWidth = 2.5; ctx.stroke(); }
  if (!watch) { ctx.fillStyle = S.sandDot; for (const d of dots) ctx.fillRect(d[0], d[1], 1.6 + d[2] * 2, 1.6 + d[2] * 2); }
  for (const w of h.water) {
    ctx.fillStyle = S.water; ctx.fillRect(w[0], w[1], w[2], w[3]); ctx.save(); ctx.beginPath(); ctx.rect(w[0], w[1], w[2], w[3]); ctx.clip(); ctx.strokeStyle = S.wave; ctx.lineWidth = 2;
    for (let y = w[1] + 10; y < w[1] + w[3]; y += 20) for (let x = w[0] - 30 + ((real * 18 + y * 1.7) % 40); x < w[0] + w[2]; x += 40) { ctx.beginPath(); ctx.arc(x, y, 8, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    if (season === 'winter') { ctx.fillStyle = 'rgba(230,245,255,.85)'; for (let n = 0; n < w[3] / 70; n++) { const fy = (n * 70 + real * 6) % w[3], fx = w[0] + 15 + (n * 53) % Math.max(20, w[2] - 40); rrect(fx, w[1] + fy, 26, 14, 5); ctx.fill(); } }
    ctx.restore();
  }
  for (const s of h.slopes) {
    ctx.save(); ctx.beginPath(); ctx.rect(s[0], s[1], s[2], s[3]); ctx.clip(); ctx.fillStyle = 'rgba(0,40,0,.06)'; ctx.fill();
    const a = Math.atan2(s[5], s[4]), L = Math.hypot(s[2], s[3]) / 2 + 50; ctx.translate(s[0] + s[2] / 2, s[1] + s[3] / 2); ctx.rotate(a);
    ctx.strokeStyle = S.arrow; ctx.lineWidth = 4; ctx.lineCap = 'round';
    const off = (real * 40) % 60; for (let u = -L; u < L; u += 60) for (let q = -L; q < L; q += 70) { ctx.beginPath(); ctx.moveTo(u + off - 10, q - 12); ctx.lineTo(u + off, q); ctx.lineTo(u + off - 10, q + 12); ctx.stroke(); }
    ctx.restore();
  }
  ctx.fillStyle = S.tee; rrect(h.start[0] - 18, h.start[1] - 18, 36, 36, 6); ctx.fill();
  if (h.portals) for (const p of h.portals) {
    for (let n = 0; n < 3; n++) { ctx.strokeStyle = n % 2 ? '#c4b5fd' : '#7c3aed'; ctx.lineWidth = 4; ctx.beginPath(); const a = real * (3 - n) * (n % 2 ? -1 : 1); ctx.arc(p[0], p[1], 18 - n * 5, a, a + 4.4); ctx.stroke(); }
    ctx.fillStyle = '#2e1065'; ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, 7); ctx.fill();
  }
  const [cx, cy] = h.cup, wob = wobble > 0 ? Math.sin(real * 60) * wobble * 4 : 0;
  ctx.fillStyle = season === 'winter' ? '#ffffff' : '#d8f0c8'; ctx.beginPath(); ctx.arc(cx, cy, CUP + 3 + Math.abs(wob) * .4, 0, 7); ctx.fill();
  ctx.fillStyle = '#10240f'; ctx.beginPath(); ctx.arc(cx, cy, CUP, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.2)';
  const mv = h.movers.map(m => v.moverRect(m).r);
  for (const r of [...BORDER, ...h.walls, ...mv]) ctx.fillRect(r[0] + 4, r[1] + 5, r[2], r[3]);
  for (const u of h.bumpers) { ctx.beginPath(); ctx.arc(u[0] + 3, u[1] + 4, u[2], 0, 7); ctx.fill(); }
  for (const r of h.walls) wallDraw(r, S.wall, S.wallTop);
  for (const r of BORDER) wallDraw(r, '#6e4426', '#8a5a33');
  for (const r of mv) {
    ctx.save(); rrect(r[0], r[1], r[2], r[3], 5); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.clip(); ctx.strokeStyle = '#22190c'; ctx.lineWidth = 7;
    for (let n = -r[2]; n < r[3] + r[2]; n += 20) { ctx.beginPath(); ctx.moveTo(r[0], r[1] + n); ctx.lineTo(r[0] + r[2], r[1] + n + r[2]); ctx.stroke(); }
    ctx.restore(); ctx.strokeStyle = '#8a6d10'; ctx.lineWidth = 2; rrect(r[0], r[1], r[2], r[3], 5); ctx.stroke();
    if (S.snowCap) { ctx.fillStyle = '#fff'; rrect(r[0] - 2, r[1] - 3, r[2] + 4, 8, 4); ctx.fill(); }
  }
  h.bumpers.forEach((u, i) => bumperDraw(u, watch ? 0 : flash.get(i) || 0));
  // trail
  if (trail.length > 1) { ctx.lineCap = 'round'; for (let i = 1; i < trail.length; i++) { ctx.strokeStyle = `rgba(255,255,255,${i / trail.length * .45})`; ctx.lineWidth = R * 1.4 * i / trail.length; ctx.beginPath(); ctx.moveTo(trail[i - 1][0], trail[i - 1][1]); ctx.lineTo(trail[i][0], trail[i][1]); ctx.stroke(); } }
  // ghost
  if (ghost && !watch && ghost.sim.state !== 'done') ballDraw(ghost.sim.b.x, ghost.sim.b.y, 1, '#a78bfa', '#6d28d9', .55);
  // ball
  const sinking = (watch ? watch.wait > 0 : phase !== 'play') && v.state === 'done';
  if (sinking) { v.sinkA = Math.min(1, (v.sinkA || 0) + 1 / 15); }
  const sa = sinking ? v.sinkA : 0;
  if (sa < 1 && !(phase === 'done' && !watch)) ballDraw(b.x + (cx - b.x) * sa, b.y + (cy - b.y) * sa, 1 - sa * .8, S.ball, S.ballEdge);
  for (const s of h.spinners) {
    const a = v.spinnerAngle(s);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; for (let n = 0; n < 4; n++) { ctx.save(); ctx.translate(s[0] + 4, s[1] + 5); ctx.rotate(a + n * Math.PI / 2); rrect(0, -6, s[2] + 6, 12, 4); ctx.fill(); ctx.restore(); }
    for (let n = 0; n < 4; n++) {
      ctx.save(); ctx.translate(s[0], s[1]); ctx.rotate(a + n * Math.PI / 2); rrect(0, -6, s[2] + 6, 12, 4); ctx.fillStyle = n % 2 ? '#e23d2e' : '#fff6e0'; ctx.fill(); ctx.strokeStyle = '#5a3519'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.strokeStyle = n % 2 ? '#a92a1f' : '#d9c9a3'; for (let x = 16; x < s[2]; x += 12) { ctx.beginPath(); ctx.moveTo(x, -5); ctx.lineTo(x, 5); ctx.stroke(); } ctx.restore();
    }
    ctx.fillStyle = '#5a3519'; ctx.beginPath(); ctx.arc(s[0], s[1], 11, 0, 7); ctx.fill(); ctx.fillStyle = S.snowCap ? '#fff' : '#ffd23f'; ctx.beginPath(); ctx.arc(s[0], s[1], 5, 0, 7); ctx.fill();
  }
  // aim
  let aimLabel = null;
  if (!watch && phase === 'play' && sim.state === 'aim' && !paused) {
    let ang = null, pow = 0;
    if (drag && drag.cur) { const dx = drag.sx - drag.cur[0], dy = drag.sy - drag.cur[1]; pow = Math.min(1, Math.hypot(dx, dy) / 170); ang = Math.atan2(dy, dx); }
    else if (kbOn) { ang = kbAng; pow = kbPow; }
    if (ang != null && pow > .03) {
      const n = Math.round(4 + pow * 16), col = `hsl(${110 - pow * 110} 90% 50%)`;
      for (let i = 0; i < n; i++) { const d = 14 + i * 11; ctx.fillStyle = i === n - 1 ? col : S.aim; ctx.beginPath(); ctx.arc(b.x + Math.cos(ang) * d, b.y + Math.sin(ang) * d, i === n - 1 ? 4.5 : 2.6, 0, 7); ctx.fill(); }
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(b.x, b.y, 20, -Math.PI / 2, -Math.PI / 2 + 6.283 * pow); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.stroke();
      aimLabel = Math.round(pow * 100) + '%';
    }
  }
  /* ---- screen space: flag, labels, weather, confetti, banner ---- */
  screenTf();
  const [fx, fy] = toS(cx, cy), fk = Math.max(.7, k);
  ctx.globalAlpha = Math.hypot(b.x - cx, b.y - cy) < 60 ? .45 : 1;
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 3 * fk; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + 16 * fk, fy - 30 * fk); ctx.stroke();
  ctx.strokeStyle = season === 'winter' ? '#9aa8b2' : '#f4f4f4'; ctx.beginPath(); ctx.moveTo(fx + wob, fy); ctx.lineTo(fx + wob, fy - 50 * fk); ctx.stroke();
  const wv = Math.sin(real * 5) * 3 * fk, px = fx + wob;
  ctx.fillStyle = '#e23d2e'; ctx.beginPath(); ctx.moveTo(px + 1, fy - 50 * fk); ctx.quadraticCurveTo(px + 14 * fk, fy - 46 * fk + wv, px + 28 * fk, fy - 43 * fk + wv); ctx.quadraticCurveTo(px + 14 * fk, fy - 38 * fk - wv, px + 1, fy - 35 * fk); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(9 * fk)}px Nunito,sans-serif`; ctx.fillText((watch ? watch.i : run.cur) + 1, px + 6 * fk, fy - 40 * fk); ctx.globalAlpha = 1;
  const label = (txt, x, y, size = 13) => { ctx.font = `800 ${size}px Nunito,sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeText(txt, x, y); ctx.fillStyle = '#fff'; ctx.fillText(txt, x, y); ctx.textAlign = 'start'; };
  if (aimLabel) { const [lx, ly] = toS(b.x, b.y); label(aimLabel, lx, ly + 34); }
  if (ghost && !watch && ghost.sim.state !== 'done') { const [gx, gy] = toS(ghost.sim.b.x, ghost.sim.b.y); label(ghost.name, gx, gy - 14, 12); }
  for (const a of amb) {
    const x = a.x * cw, y = a.y * ch;
    if (S.amb === 'snow') { ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(x, y, (1.4 + a.s * 1.4) * Math.max(.6, k), 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(120,160,190,.35)'; ctx.lineWidth = .8; ctx.stroke(); }
    else { ctx.save(); ctx.translate(x, y); ctx.rotate(real * a.s + a.p); ctx.fillStyle = S.amb === 'petals' ? '#ffd0de' : ['#e8742a', '#c8461c', '#f2b13c'][Math.floor(a.p) % 3]; ctx.beginPath(); ctx.ellipse(0, 0, 6 * a.s * fk, 3 * a.s * fk, 0, 0, 7); ctx.fill(); ctx.restore(); }
  }
  if (!watch && phase === 'play' && sim.state === 'aim' && !drag && !kbOn && sim.strokes === 0 && run.cur === 0 && !run.practice) {
    const msg = 'Drag back from anywhere, release to putt'; ctx.font = '800 15px Nunito,sans-serif'; const tw = ctx.measureText(msg).width;
    ctx.fillStyle = 'rgba(0,0,0,.5)'; rrect(cw / 2 - tw / 2 - 16, ch - 56, tw + 32, 34, 17); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(msg, cw / 2, ch - 34); ctx.textAlign = 'start';
  }
  for (const p of parts) { ctx.globalAlpha = Math.max(0, Math.min(1, p.l * 1.5)); ctx.fillStyle = p.c; ctx.fillRect(p.x - 3, p.y - 2, 6, 4); } ctx.globalAlpha = 1;
  if (banner) {
    const q = banner.life / banner.d, a = Math.min(1, banner.life * 4), s = 1 + Math.max(0, q - .85) * 2;
    const size = Math.min(banner.big ? 64 : 46, cw / (banner.big ? 9 : 11));
    ctx.save(); ctx.globalAlpha = a; ctx.translate(cw / 2, ch / 2); ctx.scale(s, s);
    ctx.font = `400 ${size}px Bungee,Impact,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const tw = ctx.measureText(banner.t).width;
    ctx.fillStyle = banner.big ? 'rgba(124,58,237,.92)' : 'rgba(34,25,12,.82)'; rrect(-tw / 2 - size * .6, -size * .9, tw + size * 1.2, size * 1.8, size * .4); ctx.fill();
    ctx.fillStyle = '#ffd23f'; ctx.fillText(banner.t, 0, size * .06); ctx.restore();
  }
}

/* ================= main loop ================= */
let last = performance.now(), acc = 0;
function frame(ts) {
  const dt = Math.min(.1, (ts - last) / 1000); last = ts; now = ts;
  if (!paused && sim) {
    const fast = watch && watch.sim.state === 'aim' && !watch.wait ? 6 : 1;
    acc += dt * fast; let n = 0;
    while (acc >= DT && n < 60 * fast) {
      acc -= DT; n++;
      if (watch) watchTick();
      else { sim.fx = fxq; const ev = sim.step(); if (ghost) ghostStep(); if (ev && phase === 'play') onEvent(ev); }
      const v = watch ? watch.sim : sim;
      if (v.state === 'roll' && v.t % 3 === 0) { trail.push([v.b.x, v.b.y]); if (trail.length > 14) trail.shift(); }
      else if (v.state !== 'roll' && trail.length) trail.shift();
    }
    if (n >= 60 * fast) acc = 0;
    handleFx();
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * k * dt; p.l -= dt; }
    parts = parts.filter(p => p.l > 0);
    for (const [key, val] of flash) val - dt <= 0 ? flash.delete(key) : flash.set(key, val - dt);
    if (banner) { banner.life -= dt; if (banner.life <= 0) banner = null; }
    wobble = Math.max(0, wobble - dt);
    shake.m *= Math.pow(.02, dt); if (shake.m < .2) shake.m = 0;
    shake.x = (Math.random() - .5) * 2 * shake.m; shake.y = (Math.random() - .5) * 2 * shake.m;
    ambient(dt);
    if (kbOn && sim.state === 'aim') { if (keys.ArrowLeft) kbAng -= 1.6 * dt; if (keys.ArrowRight) kbAng += 1.6 * dt; if (keys.ArrowUp) kbPow = Math.min(1, kbPow + .7 * dt); if (keys.ArrowDown) kbPow = Math.max(.05, kbPow - .7 * dt); }
  }
  if (sim && cw) draw();
  requestAnimationFrame(frame);
}

/* ================= input ================= */
function pt(e) { const r = cv.getBoundingClientRect(); return fromS((e.clientX - r.left) / r.width * cw, (e.clientY - r.top) / r.height * ch); }
cv.addEventListener('pointerdown', e => { if (watch || phase !== 'play' || sim.state !== 'aim' || paused) return; const p = pt(e); drag = { sx: p[0], sy: p[1], cur: null }; kbOn = false; cv.setPointerCapture(e.pointerId); e.preventDefault(); });
cv.addEventListener('pointermove', e => { if (drag) drag.cur = pt(e); });
cv.addEventListener('pointerup', () => {
  if (!drag) return; const d = drag; drag = null; if (!d.cur) return;
  const dx = d.sx - d.cur[0], dy = d.sy - d.cur[1], pow = Math.min(1, Math.hypot(dx, dy) / 170);
  if (pow > .03) shoot(Math.atan2(dy, dx), pow);
});
cv.addEventListener('pointercancel', () => drag = null);
const keys = {};
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'b' || e.key === 'B' || (e.key === 'Escape' && paused)) { toggleBoss(); e.preventDefault(); return; }
  if (paused || watch) return;
  const onBtn = document.activeElement.tagName === 'BUTTON';
  if (e.key.startsWith('Arrow')) { keys[e.key] = true; kbOn = true; e.preventDefault(); }
  else if ((e.key === ' ' || e.key === 'Enter') && kbOn && !onBtn) { shoot(kbAng, kbPow); e.preventDefault(); }
  else if (e.key === ' ' && !onBtn) { kbOn = true; e.preventDefault(); }
  else if (e.key === 'r' || e.key === 'R') restartHole();
  else if (e.key === 'm' || e.key === 'M') toggleSound();
});
addEventListener('keyup', e => { keys[e.key] = false; });
function restartHole() { if (!run.practice || phase !== 'play' || watch) return; startHole(run.cur); }
$('restart').onclick = restartHole; $('snd').onclick = toggleSound; $('hide').onclick = toggleBoss;
$('again').onclick = () => { newRun(true); };
$('ghostBtn').onclick = () => { ghostOn = !ghostOn; setupGhost(); controls(); };
$('stopWatch').onclick = stopWatch;
$('watchTop').onclick = () => { const top = board.find(r => r.tag !== me.tag) || board[0]; if (top) startWatch(top.tag); };
$('share').onclick = async () => {
  const off = rec.official, sc = off ? off.scores : run.scores, [s, p] = total(sc);
  const em = sc.map((val, i) => val == null ? '⬛' : val === 1 ? '🟪' : val < HOLES[i].par ? '🟩' : val === HOLES[i].par ? '⬜' : val === HOLES[i].par + 1 ? '🟨' : '🟥').join('');
  const lg = me.leagues.find(l => l.code === tab) || me.leagues[0];
  let url = siteUrl(); if (url && lg) url += (url.includes('?') ? '&' : '?') + 'l=' + lg.code;
  const text = `Lunch Break Links #${courseNo(day)} ${S.emoji}\n${s} strokes (${fmt(s - p)})${rec.posted ? ` · #${rec.posted.rank} today` : ''}\n${em}` + (lg ? `\nBeat me in ${lg.name}:` : '\nPlay today\'s course:');
  const full = url ? `${text}\n${url}` : text;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share(url ? { text, url } : { text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(full); $('share').textContent = 'Copied! Paste it anywhere'; } catch (e) { $('share').textContent = 'Could not copy'; }
  setTimeout(() => $('share').textContent = 'Share my score', 2200);
};

/* ================= leaderboard & leagues ================= */
let tab = 'all', board = [], boardFor = null;
function renderTabs() {
  const tabs = [['all', 'Everyone'], ...me.leagues.map(l => [l.code, l.name])];
  $('tabs').innerHTML = tabs.map(([c, n]) => `<button role="tab" data-tab="${esc(c)}" aria-selected="${c === tab}">${esc(n)}</button>`).join('') + `<button data-tab="+" aria-expanded="${!$('lgpanel').hidden}">+ League</button>`;
  const lg = me.leagues.find(l => l.code === tab);
  $('lgtools').innerHTML = lg ? `<span>Code <code>${esc(lg.code)}</code></span><button id="copyInvite">Copy invite link</button><button id="leave" class="alt">Leave league</button>` : '';
  if (lg) {
    $('copyInvite').onclick = async () => {
      const url = siteUrl() ? siteUrl() + '?l=' + lg.code : '';
      const txt = url ? `Join my mini golf league "${lg.name}" on Lunch Break Links: ${url}` : `Join my Lunch Break Links league "${lg.name}" with code ${lg.code}`;
      try { await navigator.clipboard.writeText(txt); $('copyInvite').textContent = 'Copied!'; } catch (e) { $('copyInvite').textContent = 'Could not copy'; }
      setTimeout(() => { if ($('copyInvite')) $('copyInvite').textContent = 'Copy invite link'; }, 1800);
    };
    $('leave').onclick = async () => {
      if ($('leave').dataset.sure !== '1') { $('leave').dataset.sure = '1'; $('leave').textContent = 'Tap again to leave'; return; }
      try { await api.rpc('leave_league', { p_player: me.id, p_code: lg.code }); } catch (e) { }
      me.leagues = me.leagues.filter(l => l.code !== lg.code); saveMe(); tab = 'all'; loadBoard();
    };
  }
}
$('tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab === '+') { $('lgpanel').hidden = !$('lgpanel').hidden; renderTabs(); if (!$('lgpanel').hidden) $('lgName').focus(); return; }
  tab = b.dataset.tab; board = []; renderTabs(); loadBoard();
});
async function loadBoard() {
  if (!api.on) return;
  $('lbsec').hidden = false; renderTabs();
  const want = tab + day;
  try {
    const rows = tab === 'all'
      ? await api.get(`scores?select=name,total,par,tag&day=eq.${day}&order=total.asc,created_at.asc&limit=100`)
      : await api.rpc('league_board', { p_code: tab, p_day: day });
    if (want !== tab + day) return;
    board = rows; boardFor = want; renderBoard();
  } catch (e) { $('lbmsg').textContent = 'Could not reach the leaderboard right now. It will try again in a minute.'; }
}
function renderBoard() {
  const canWatch = !!rec.posted;
  $('lbsub').textContent = board.length ? `${board.length}${board.length >= 100 ? '+' : ''} player${board.length === 1 ? '' : 's'} today` : '';
  if (!board.length) {
    $('lb').innerHTML = `<table><tbody><tr><td style="text-align:left;padding:14px">${tab === 'all' ? 'No scores yet today. Finish the course to be first on the board.' : 'Nobody in this league has played today\'s course yet. Copy the invite link and send it round.'}</td></tr></tbody></table>`;
  } else {
    let rank = 0, prev = null;
    const rows = board.map((x, i) => {
      if (x.total !== prev) { rank = i + 1; prev = x.total; }
      const btn = canWatch && x.tag !== me.tag ? `<button data-watch="${esc(x.tag)}" aria-label="Watch ${esc(x.name)}'s round">▶ Watch</button>` : '';
      return `<tr class="${x.tag === me.tag ? 'me' : ''}"><td>${rank}</td><td>${esc(x.name)}</td><td>${esc(x.total)} (${esc(fmt(x.total - x.par))})</td><td>${btn}</td></tr>`;
    });
    $('lb').innerHTML = `<table><thead><tr><th>#</th><th>Player</th><th>Score</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }
  $('lbmsg').textContent = !rec.official ? 'Play today\'s course to get on the board. Replays open once you have posted.' : !rec.posted ? '' : canWatch && board.length > 1 ? 'Watch anyone\'s round, or play a practice round against the leader\'s ghost.' : '';
  // ghost for practice: the best round on this board that isn't yours, else your own
  if (canWatch && board.length) {
    const top = board.find(r => r.tag !== me.tag);
    if (top && (!ghostData || ghostData.tag !== top.tag)) api.rpc('get_replay', { p_player: me.id, p_day: day, p_tag: top.tag }).then(d => { if (d) { ghostData = { name: d.name, shots: d.shots, tag: top.tag }; controls(); } }).catch(() => { });
  }
}
$('lb').addEventListener('click', e => { const b = e.target.closest('[data-watch]'); if (b) startWatch(b.dataset.watch); });
$('mkLeague').addEventListener('submit', async e => {
  e.preventDefault(); const name = $('lgName').value.trim(); if (!name) return $('lgName').focus();
  try { const r = await api.rpc('create_league', { p_player: me.id, p_tag: me.tag, p_name: name }); addLeague(r); $('lgName').value = ''; $('lbmsg').textContent = `League made. Copy the invite link and send it to your team.`; }
  catch (err) { $('lbmsg').textContent = err.message; }
});
$('joinLeague').addEventListener('submit', async e => {
  e.preventDefault(); const code = $('lgCode').value.trim().toUpperCase(); if (!code) return $('lgCode').focus();
  try { const r = await api.rpc('join_league', { p_player: me.id, p_tag: me.tag, p_code: code }); addLeague(r); $('lgCode').value = ''; }
  catch (err) { $('lbmsg').textContent = err.message; }
});
function addLeague(r) {
  if (!me.leagues.some(l => l.code === r.code)) me.leagues.push({ code: r.code, name: r.name });
  saveMe(); tab = r.code; $('lgpanel').hidden = true; loadBoard();
}
async function checkInvite() {
  const code = (new URLSearchParams(location.search).get('l') || '').toUpperCase();
  if (!api.on || !/^[A-Z2-9]{6}$/.test(code)) return;
  if (me.leagues.some(l => l.code === code)) { tab = code; loadBoard(); return; }
  try {
    const info = await api.rpc('league_info', { p_code: code }); if (!info) return;
    $('inviteT').textContent = `You're invited to the league "${info.name}" (${info.members} player${info.members === 1 ? '' : 's'}).`;
    $('invite').hidden = false;
    $('inviteYes').onclick = async () => { try { addLeague(await api.rpc('join_league', { p_player: me.id, p_tag: me.tag, p_code: code })); $('invite').hidden = true; } catch (e) { $('inviteT').textContent = e.message; } };
    $('inviteNo').onclick = () => { $('invite').hidden = true; };
  } catch (e) { }
}

/* ================= boss key ================= */
const boss = $('boss');
function buildBoss() {
  const cats = ['Travel', 'Software licences', 'Contractors', 'Office supplies', 'Training', 'Hardware', 'Events', 'Catering', 'Facilities', 'Subscriptions', 'Printing', 'Shipping', 'Recruiting', 'Consulting', 'Utilities', 'Insurance', 'Maintenance', 'Telecom'];
  const r = mulberry(42), mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Total', 'Variance'];
  let h = '<div class="tb"><strong>Ops budget – draft v3</strong><span>File</span><span>Edit</span><span>View</span><span>Insert</span><span>Format</span><span>Data</span></div><div class="fx">fx&nbsp;&nbsp;=SUM(C4:H4)</div><table><tr><th></th>' + 'ABCDEFGHI'.split('').map(c => `<th>${c}</th>`).join('') + '</tr>';
  h += `<tr class="h"><td>1</td><td>Cost centre 4410</td>${'<td></td>'.repeat(8)}</tr><tr><td>2</td>${'<td></td>'.repeat(9)}</tr><tr class="h"><td>3</td><td>Line item</td>${mo.map(m => `<td>${m}</td>`).join('')}</tr>`;
  const tot = Array(6).fill(0);
  cats.forEach((c, i) => {
    const v = Array.from({ length: 6 }, () => Math.round(800 + r() * 9000)); v.forEach((x, j) => tot[j] += x);
    const s = v.reduce((a, x) => a + x, 0), va = Math.round((r() - .5) * 2400);
    h += `<tr><td>${i + 4}</td><td>${c}</td>${v.map(x => `<td>${x.toLocaleString()}</td>`).join('')}<td>${s.toLocaleString()}</td><td>${va < 0 ? '(' + (-va).toLocaleString() + ')' : va.toLocaleString()}</td></tr>`;
  });
  const n = cats.length + 4;
  h += `<tr class="h"><td>${n}</td><td>Total</td>${tot.map(x => `<td>${x.toLocaleString()}</td>`).join('')}<td>${tot.reduce((a, x) => a + x, 0).toLocaleString()}</td><td></td></tr>`;
  for (let i = n + 1; i < n + 16; i++) h += `<tr><td>${i}</td>${'<td></td>'.repeat(9)}</tr>`;
  boss.innerHTML = h + '</table>';
}
function toggleBoss() {
  paused = !paused; if (paused && !boss.firstChild) buildBoss();
  boss.classList.toggle('show', paused); drag = null;
  document.title = paused ? 'Ops budget – draft v3' : 'Lunch Break Links'; last = performance.now();
}
boss.addEventListener('click', toggleBoss);

/* ================= install as an app ================= */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('install').hidden = false; });
$('install').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => { }); installEvt = null; $('install').hidden = true; };
if ('serviceWorker' in navigator && location.protocol === 'https:' && window.top === window) navigator.serviceWorker.register('sw.js').catch(() => { });

/* ================= clock, saving, start ================= */
function tick() {
  const n = new Date(), mid = new Date(n); mid.setHours(24, 0, 0, 0);
  const m = Math.ceil((mid - n) / 60000), hh = Math.floor(m / 60);
  $('countdown').textContent = `new holes in ${hh ? hh + 'h ' : ''}${m % 60}m`;
  if (keyOf(n) !== day) { if (phase === 'done' || (run.cur === 0 && !run.shots[0].length)) startDay(); else $('newday').hidden = false; }
}
function showOfficial() { run = { practice: false, cur: 8, scores: rec.official.scores.slice(), shots: rec.official.shots }; sim = new Sim(HOLES[8]); endRound(); }
function startDay() {
  setDay(new Date()); watch = null; board = [];
  ghostData = rec.official ? { name: 'Your round', shots: rec.official.shots } : null;
  if (rec.official) showOfficial(); else newRun(false);
  loadBoard();
}
$('newdayBtn').onclick = startDay;
setInterval(() => { tick(); if (api.on && !document.hidden && !watch) loadBoard(); }, 60000);
function snap() { return { day, run, done: phase === 'done' }; }
function save() { rec.progress = snap(); saveRec(); }
addEventListener('pagehide', () => { if (run) save(); });

function start(hot) {
  setDay(new Date());
  const p = (hot && hot.day === day && hot) || rec.progress;
  const ok = p && p.run && Array.isArray(p.run.scores) && p.run.scores.length === 9 && Array.isArray(p.run.shots);
  if (ok && !(p.run.practice === false && rec.official && !p.done)) {
    run = p.run;
    if (p.done) { run.cur = 8; sim = new Sim(HOLES[8]); endRound(); }
    else startHole(Math.min(8, run.cur | 0), true);
  } else if (rec.official) showOfficial();
  else newRun(false);
  ghostData = rec.official ? { name: 'Your round', shots: rec.official.shots } : null;
  controls(); tick(); fit(); loadBoard(); checkInvite();
  requestAnimationFrame(frame);
}
window.claude?.hot?.snapshot?.(snap);
fit();
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? null);

// Test hook for the automated browser tests (tests/e2e.cjs). Scores are checked on the server, so this gives no advantage.
if (new URLSearchParams(location.search).has('test')) window.__lbl = { get sim() { return sim; }, get phase() { return phase; }, get run() { return run; }, get watch() { return watch; }, get ghost() { return ghost; }, shoot, HOLES: () => HOLES };
