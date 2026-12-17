// Checks the submit-round server logic with a stand-in database. Run: node tests/submit.test.mjs
import { handle } from '../supabase/functions/_shared/submit.js';
import { makeCourse, Sim, replayRound, dayKey } from '../engine.js';
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const day = dayKey(new Date()), course = makeCourse(day);
function round(seed) {
  let s0 = seed; const rnd = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
  return course.map(h => { const s = new Sim(h), hs = []; while (s.state !== 'done') { const a = Math.atan2(h.cup[1] - s.b.y, h.cup[0] - s.b.x) + (rnd() - .5) * .4, p = .3 + rnd() * .5; const v = [Math.round(Math.cos(a) * p * 1000), Math.round(Math.sin(a) * p * 1000), s.t]; hs.push(v); s.shoot(...v.slice(0, 2)); while (s.state === 'roll') s.step(); } return hs; });
}
const saved = [], calls = [];
const fakeFetch = async (url, opts = {}) => {
  calls.push(url);
  if (url.includes('/rest/v1/scores')) { const total = +new URL(url).searchParams.get('total').slice(3); return new Response(JSON.stringify(saved.filter(x => x.total === total))); }
  if (url.includes('/rpc/record_round')) { const b = JSON.parse(opts.body); saved.push({ total: b.p_holes.reduce((a, c) => a + c), shots: b.p_shots }); return new Response(JSON.stringify({ total: b.p_holes.reduce((a, c) => a + c), rank: 1, tag: b.p_tag })); }
  return new Response('{}', { status: 404 });
};
const env = k => ({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' })[k];
const req = body => new Request('https://x/functions/v1/submit-round', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': '1.2.3.4' } });
const id = n => `aaaaaaaa-0000-4000-8000-00000000000${n}`;

const shots = round(5), truth = replayRound(course, shots);
let r = await handle(req({ day, player: id(1), tag: id(2), name: 'Ann', shots }), env, fakeFetch); let j = await r.json();
check(r.status === 200 && j.total === truth.total, `real round accepted, total ${j.total}`);
const fake = JSON.parse(JSON.stringify(shots)); fake[0] = fake[0].slice(0, 1);
r = await handle(req({ day, player: id(3), tag: id(4), name: 'Cheat', shots: fake }), env, fakeFetch); j = await r.json();
check(r.status === 422, 'round with shots removed rejected: ' + j.error);
const copy = JSON.parse(JSON.stringify(shots)); copy[2][0][0] += 3;
r = await handle(req({ day, player: id(5), tag: id(6), name: 'Copier', shots: copy }), env, fakeFetch); j = await r.json();
const copyTruth = replayRound(course, copy);
check(!copyTruth.ok || copyTruth.total !== truth.total || r.status === 409, 'copied round rejected or scored differently: ' + (j.error || j.total));
r = await handle(req({ day: '2020-01-01', player: id(7), tag: id(8), name: 'Old', shots: round(7) }), env, fakeFetch);
check(r.status !== 200, 'bad day refused (course mismatch or day check)');
r = await handle(new Request('https://x', { method: 'OPTIONS' }), env, fakeFetch);
check(r.status === 200 && r.headers.get('access-control-allow-origin') === '*', 'CORS preflight answered');
r = await handle(req({ day, player: 'nope', tag: id(2), name: 'x', shots }), env, fakeFetch);
check(r.status === 400, 'bad player id refused');
const t0 = performance.now(); for (let i = 0; i < 5; i++) replayRound(course, round(100 + i)); 
console.log(`replay check takes ${((performance.now() - t0) / 5).toFixed(1)} ms per round`);
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
