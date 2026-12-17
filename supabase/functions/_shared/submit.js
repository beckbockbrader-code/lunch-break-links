// Checks a posted round by replaying its shots on that day's course, then saves it.
// Used by submit-round/index.ts. engine.js here is a copy of the site's engine.js
// (the deploy workflow copies it before each deploy).
import { makeCourse, replayRound } from './engine.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, DAY = /^\d{4}-\d{2}-\d{2}$/;

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// Same shots as someone else's round, give or take 3%: treat as copied.
function isCopy(a, b) {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  return a.every((hole, i) => Array.isArray(hole) && hole.length === b[i].length && hole.every((s, j) => {
    const [vx, vy] = b[i][j], d = Math.sqrt((s[0] - vx) ** 2 + (s[1] - vy) ** 2);
    return d <= Math.max(15, .03 * Math.sqrt(vx * vx + vy * vy));
  }));
}

export async function handle(req, env, fetchFn = fetch) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const raw = await req.text();
  if (raw.length > 30000) return json({ error: 'Round too large' }, 413);
  let b; try { b = JSON.parse(raw); } catch { return json({ error: 'Bad request' }, 400); }
  const { day, player, tag, name, shots } = b || {};
  if (!DAY.test(day || '') || !UUID.test(player || '') || !UUID.test(tag || '') || typeof name !== 'string') return json({ error: 'Bad request' }, 400);

  const r = replayRound(makeCourse(day), shots);
  if (!r.ok) return json({ error: 'That round could not be checked (' + r.why + ').' }, 422);

  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  const H = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) H.Authorization = 'Bearer ' + key;

  const same = await fetchFn(`${url}/rest/v1/scores?select=shots&day=eq.${day}&total=eq.${r.total}&player=neq.${player}&limit=1000`, { headers: H });
  if (same.ok && (await same.json()).some(x => isCopy(x.shots, shots))) return json({ error: 'This round matches another player\'s shot for shot.' }, 409);

  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const ipHash = await sha256(`${ip}|${day}|${env('IP_SALT') || url}`);
  const res = await fetchFn(`${url}/rest/v1/rpc/record_round`, {
    method: 'POST', headers: H,
    body: JSON.stringify({ p_day: day, p_player: player, p_tag: tag, p_name: name, p_holes: r.holes, p_par: r.par, p_shots: shots, p_ip_hash: ipHash }),
  });
  if (!res.ok) {
    let msg = 'Could not save the round.'; try { const e = await res.json(); if (e.message && !/violat|syntax|relation/.test(e.message)) msg = e.message; } catch { }
    return json({ error: msg }, 400);
  }
  return json({ ...(await res.json()), holes: r.holes, par: r.par });
}
