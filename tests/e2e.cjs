// Browser test with a pretend Supabase. Run: node tests/e2e.cjs  (needs Playwright + Chromium)
const { chromium } = require('playwright'); const { spawn } = require('child_process'); const path = require('path');
const OUT = process.env.OUT || '/tmp';
(async () => {
  const eng = await import(path.join(__dirname, '../engine.js'));
  const srv = spawn('python3', ['-m', 'http.server', '8770', '-d', path.join(__dirname, '..')], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 700));
  const today = eng.dayKey(new Date()), course = eng.makeCourse(today);
  // a rival's real round, made with the engine
  function botRound(seed) {
    let s0 = seed; const rnd = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647; const shots = [];
    for (const h of course) { const s = new eng.Sim(h), hs = []; while (s.state !== 'done') { for (let w = 30; w > 0; w--) s.step(); while (s.state === 'roll') s.step(); if (s.state === 'done') break; const a = Math.atan2(h.cup[1] - s.b.y, h.cup[0] - s.b.x) + (rnd() - .5) * .5, p = .3 + rnd() * .5; const v = [Math.round(Math.cos(a) * p * 1000), Math.round(Math.sin(a) * p * 1000), s.t]; hs.push(v); s.shoot(v[0], v[1]); while (s.state === 'roll') s.step(); } shots.push(hs); }
    return shots;
  }
  const rivalShots = botRound(99), rival = eng.replayRound(course, rivalShots);
  const db = { scores: [{ name: 'Rival <script>', total: rival.total, par: rival.par, tag: '11111111-1111-4111-8111-111111111111', shots: rivalShots }], leagues: {}, members: [] };
  const log = [];
  const b = await chromium.launch();
  async function page(opts = {}, url = 'http://localhost:8770/?test') {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 1000 }, ...opts });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.errs = errs;
    await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.LBL_CONFIG={siteUrl:'https://example.test/',supabaseUrl:'https://fake.supabase.co',supabaseKey:'sb_publishable_x'}` }));
    await ctx.route('https://fake.supabase.co/**', async route => {
      const req = route.request(), u = new URL(req.url()), body = req.postData() ? JSON.parse(req.postData()) : null;
      const ok = j => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j), headers: { 'access-control-allow-origin': '*' } });
      const bad = (s, m) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify({ error: m }), headers: { 'access-control-allow-origin': '*' } });
      log.push(u.pathname);
      if (u.pathname === '/functions/v1/submit-round') {
        const r = eng.replayRound(eng.makeCourse(body.day), body.shots);   // the real check, in Node
        if (!r.ok) return bad(422, 'replay failed: ' + r.why);
        db.scores.push({ name: body.name, total: r.total, par: r.par, tag: body.tag, shots: body.shots, player: body.player, browserHoles: null });
        db.lastSubmit = { r, body };
        db.scores.sort((a, c) => a.total - c.total);
        return ok({ total: r.total, rank: db.scores.filter(x => x.total < r.total).length + 1, tag: body.tag, holes: r.holes });
      }
      if (u.pathname === '/rest/v1/scores') return ok(db.scores.map(({ name, total, par, tag }) => ({ name, total, par, tag })));
      const fn = u.pathname.split('/').pop();
      if (fn === 'create_league') { const code = 'ABC234'; db.leagues[code] = body.p_name; db.members.push([code, body.p_tag]); return ok({ code, name: body.p_name }); }
      if (fn === 'join_league') { if (!db.leagues[body.p_code]) return bad(400, 'No league has that code'); db.members.push([body.p_code, body.p_tag]); return ok({ code: body.p_code, name: db.leagues[body.p_code] }); }
      if (fn === 'league_info') return ok(db.leagues[body.p_code] ? { code: body.p_code, name: db.leagues[body.p_code], members: db.members.filter(m => m[0] === body.p_code).length } : null);
      if (fn === 'league_board') { const tags = db.members.filter(m => m[0] === body.p_code).map(m => m[1]); return ok(db.scores.filter(s => tags.includes(s.tag)).map(({ name, total, par, tag }) => ({ name, total, par, tag }))); }
      if (fn === 'get_replay') { const s = db.scores.find(x => x.tag === body.p_tag); return ok(s ? { name: s.name, total: s.total, par: s.par, shots: s.shots } : null); }
      if (fn === 'leave_league') return ok(null);
      return bad(404, 'unknown');
    });
    await p.clock.install();
    await p.goto(url); await p.clock.runFor(1500);
    return p;
  }
  const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

  // ---- play the official round in the browser
  const p = await page();
  check(await p.isVisible('#lbsec'), 'leaderboard shows');
  let shotsTaken = 0;
  for (let guard = 0; guard < 400; guard++) {
    const st = await p.evaluate(() => ({ phase: __lbl.phase, state: __lbl.sim.state, b: __lbl.sim.b, cup: __lbl.sim.h.cup, cur: __lbl.run.cur }));
    if (st.phase === 'done') break;
    if (st.phase === 'play' && st.state === 'aim') {
      const a = Math.atan2(st.cup[1] - st.b.y, st.cup[0] - st.b.x) + (Math.random() - .5) * .3, d = Math.hypot(st.cup[0] - st.b.x, st.cup[1] - st.b.y);
      await p.evaluate(([a, pw]) => __lbl.shoot(a, pw), [a, Math.min(1, .2 + d / 900)]); shotsTaken++;
    }
    await p.clock.runFor(700);
  }
  const done = await p.evaluate(() => __lbl.phase);
  check(done === 'done', `round finished in the browser (${shotsTaken} putts)`);
  await p.clock.runFor(500);
  check(await p.isVisible('#post'), 'asks for a name the first time');
  await p.fill('#pname', 'Tester'); await p.click('#postbtn'); await p.clock.runFor(1000);
  const browserScores = await p.evaluate(() => __lbl.run.scores);
  check(db.lastSubmit && db.lastSubmit.r.ok, 'server replay of the browser round accepted');
  check(db.lastSubmit && db.lastSubmit.r.holes.join() === browserScores.join(), `server scores match browser exactly (${browserScores.join(' ')})`);
  check((await p.textContent('#endP')).includes('#'), 'end screen shows rank: ' + (await p.textContent('#endP')));
  const lbText = await p.textContent('#lb');
  check(lbText.includes('Rival <script>') && lbText.includes('Tester'), 'board lists both players, names shown as text');
  await p.screenshot({ path: OUT + '/e2e-end.png' });

  // ---- league
  await p.click('#tabs [data-tab="+"]'); await p.fill('#lgName', 'Accounting'); await p.click('#mkLeague button'); await p.clock.runFor(800);
  check((await p.textContent('#tabs')).includes('Accounting'), 'league created and selected');
  check((await p.textContent('#lgtools')).includes('ABC234'), 'league code shown');
  // ---- share text
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.click('#share'); const shared = await p.evaluate(() => navigator.clipboard.readText());
  check(shared.includes('https://example.test/?l=ABC234') && shared.includes('Accounting'), 'share text has league link:\n' + shared);
  // ---- watch rival replay
  await p.click('#tabs [data-tab="all"]'); await p.clock.runFor(800);
  await p.click('[data-watch]'); await p.clock.runFor(500);
  check(await p.evaluate(() => !!__lbl.watch), 'replay started');
  await p.clock.runFor(3000); await p.screenshot({ path: OUT + '/e2e-watch.png' });
  let wguard = 0; while (await p.evaluate(() => !!__lbl.watch) && wguard++ < 200) await p.clock.runFor(1000);
  check(await p.evaluate(() => !__lbl.watch), 'replay played through all 9 holes');
  // ---- practice with ghost
  await p.click('#again'); await p.clock.runFor(1200);
  check(await p.evaluate(() => !!__lbl.ghost), 'practice round has a ghost: ' + await p.evaluate(() => __lbl.ghost && __lbl.ghost.name));
  await p.clock.runFor(1500); await p.screenshot({ path: OUT + '/e2e-ghost.png' });
  check(p.errs.length === 0, 'no page errors ' + p.errs.join('; '));

  // ---- friend opens invite link on a phone held upright
  const q = await page({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 'http://localhost:8770/?test&l=ABC234');
  check(await q.isVisible('#invite') && (await q.textContent('#inviteT')).includes('Accounting'), 'invite banner: ' + await q.textContent('#inviteT'));
  await q.click('#inviteYes'); await q.clock.runFor(800);
  check((await q.textContent('#tabs')).includes('Accounting'), 'friend joined league');
  const box = await (await q.$('#c')).boundingBox();
  check(box.height > box.width, `course turned upright on phone (${Math.round(box.width)}x${Math.round(box.height)})`);
  // real touch-style drag: pull down from the middle → ball goes up the screen (toward larger logical x)
  const before = await q.evaluate(() => ({ ...__lbl.sim.b }));
  await q.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await q.mouse.down();
  await q.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 60, { steps: 4 }); await q.mouse.up();
  await q.clock.runFor(200);
  const after = await q.evaluate(() => ({ ...__lbl.sim.b, n: __lbl.run.shots[0].length }));
  check(after.n === 1 && after.vx > 0 && Math.abs(after.vy) < Math.abs(after.vx), 'drag works in the turned view (shot goes up the screen)');
  await q.clock.runFor(1500); await q.screenshot({ path: OUT + '/e2e-phone.png' });
  check(q.errs.length === 0, 'no page errors on phone ' + q.errs.join('; '));
  await b.close(); srv.kill();
})().catch(e => { console.error(e); process.exit(1); });
