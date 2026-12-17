// Anonymous class stats for leader mode. One record per device, stored in Upstash Redis.
// POST {rid, subs, path, goals, hit, found, dropped} records a finished game.
// POST {pin, op:'get'} returns counts; POST {pin, op:'reset'} clears them.
const PIN = '20251128';
const KEY = process.env.VERCEL_ENV === 'production' ? 'a11:lives' : 'a11:lives:preview';
const MIN_N = 5; // below this, return only the total so no one can be picked out

async function redis(cmd) {
  const r = await fetch(process.env.KV_REST_API_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}` },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || `redis ${r.status}`);
  return j.result;
}

const isKey = s => typeof s === 'string' && /^[a-z0-9]{1,10}$/.test(s);
const isInt = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const keys = (a, max) => Array.isArray(a) && a.length <= max && a.every(isKey);

function clean(b) {
  if (!b || typeof b.rid !== 'string' || !/^[a-z0-9]{8,32}$/.test(b.rid)) return null;
  if (!keys(b.subs, 4) || !isInt(b.path, 99) || !keys(b.goals, 3) || !keys(b.hit, 3)) return null;
  if (!isInt(b.found, 9) || typeof b.dropped !== 'boolean') return null;
  return { subs: b.subs, path: b.path, goals: b.goals, hit: b.hit.filter(k => b.goals.includes(k)), found: b.found, dropped: b.dropped };
}

function count(list, pick) {
  const c = {};
  list.forEach(x => [].concat(pick(x)).forEach(k => { c[k] = (c[k] || 0) + 1 }));
  return c;
}

function summary(vals) {
  const L = vals.map(v => { try { return JSON.parse(v) } catch { return null } }).filter(Boolean);
  const n = L.length;
  if (n < MIN_N) return { n };
  const avg = f => Math.round(L.reduce((a, x) => a + f(x), 0) / n * 10) / 10;
  return {
    n,
    subs: count(L, x => x.subs),
    paths: count(L, x => x.path),
    goals: count(L, x => x.goals),
    goalHit: count(L, x => x.hit),
    avgHit: avg(x => x.hit.length),
    avgFound: avg(x => x.found),
    dropped: L.filter(x => x.dropped).length,
  };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b) } catch { b = null } }
  if (!b || typeof b !== 'object') return res.status(400).json({ error: 'bad body' });
  try {
    if (b.op) {
      if (b.pin !== PIN) return res.status(403).json({ error: 'pin' });
      if (b.op === 'get') return res.json(summary(await redis(['HVALS', KEY])));
      if (b.op === 'reset') { await redis(['DEL', KEY]); return res.json({ n: 0 }) }
      return res.status(400).json({ error: 'op' });
    }
    const rec = clean(b);
    if (!rec) return res.status(400).json({ error: 'bad record' });
    await redis(['HSET', KEY, b.rid, JSON.stringify(rec)]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'store' });
  }
};
