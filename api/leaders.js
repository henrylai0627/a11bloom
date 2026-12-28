// Which leader is at which station. Entered in leader mode, shown on every student's station screen.
// GET returns {ball, fit, team, art} (ball and fit are the two playground posts); POST {pin, names} replaces them.
const PIN = '20251128';
const KEY = process.env.VERCEL_ENV === 'production' ? 'a11:leaders' : 'a11:leaders:preview';
const STATIONS = ['ball', 'fit', 'team', 'art'];
const MAX = 30;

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

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') return res.json(JSON.parse(await redis(['GET', KEY]) || '{}'));
    if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST only' });
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b) } catch { b = null } }
    if (!b || typeof b !== 'object') return res.status(400).json({ error: 'bad body' });
    if (b.pin !== PIN) return res.status(403).json({ error: 'pin' });
    const n = b.names;
    if (!n || !STATIONS.every(k => typeof n[k] === 'string' && n[k].trim().length <= MAX)) return res.status(400).json({ error: 'bad names' });
    const names = Object.fromEntries(STATIONS.map(k => [k, n[k].trim()]));
    await redis(['SET', KEY, JSON.stringify(names)]);
    res.json(names);
  } catch (e) {
    res.status(500).json({ error: 'store' });
  }
};
