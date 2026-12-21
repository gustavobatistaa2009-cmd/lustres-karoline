// Acesso ao Supabase pelo servidor. A chave fica só na variável de ambiente.
//   GET  /api/db?chave=fin_x          -> { valor }  (null se não existe)
//   GET  /api/db?prefixo=fin_rev2_    -> { linhas: [{chave, valor}] }
//   POST /api/db  {chave, valor}      -> upsert
const { requireAuth, readBody } = require('./_auth');

const KEY_RE = /^fin_[A-Za-z0-9_-]{1,80}$/;
const PREFIX_RE = /^fin_[A-Za-z0-9_-]{0,80}$/;

function cfg() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_KEY não configuradas na Vercel');
  return { url: url.replace(/\/$/, ''), key, table: process.env.FIN_TABLE || 'lk_fin' };
}

function headers(key, extra = {}) {
  const h = { apikey: key, 'Content-Type': 'application/json', ...extra };
  if (key.startsWith('eyJ')) h.Authorization = 'Bearer ' + key; // chave legada (JWT)
  return h;
}

async function sb(path, opts = {}) {
  const { url, key } = cfg();
  const r = await fetch(`${url}/rest/v1/${path}`, { ...opts, headers: headers(key, opts.headers) });
  const txt = await r.text();
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${txt.slice(0, 200)}`);
  return txt ? JSON.parse(txt) : null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAuth(req, res)) return;
  try {
    const { table } = cfg();
    if (req.method === 'GET') {
      const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
      if (q.chave) {
        if (!KEY_RE.test(q.chave)) return res.status(400).json({ error: 'chave inválida' });
        const r = await sb(`${table}?chave=eq.${encodeURIComponent(q.chave)}&select=valor`);
        return res.status(200).json({ valor: r && r[0] ? r[0].valor : null });
      }
      if (q.prefixo !== undefined) {
        if (!PREFIX_RE.test(q.prefixo)) return res.status(400).json({ error: 'prefixo inválido' });
        const r = await sb(`${table}?chave=like.${encodeURIComponent(q.prefixo)}*&select=chave,valor&order=chave`);
        return res.status(200).json({ linhas: r || [] });
      }
      return res.status(400).json({ error: 'informe chave ou prefixo' });
    }
    if (req.method === 'POST') {
      const { chave, valor } = await readBody(req);
      if (!KEY_RE.test(chave || '')) return res.status(400).json({ error: 'chave inválida' });
      if (valor === undefined) return res.status(400).json({ error: 'valor ausente' });
      await sb(`${table}?on_conflict=chave`, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ chave, valor, updated_at: new Date().toISOString() }),
      });
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'método não permitido' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};
