// Leitura e gravação no Supabase pelo servidor. A chave secreta fica só na variável de ambiente.
//   GET  /api/db?chave=fin_x     -> { valor }  (null se não existe)
//   POST /api/db {chave, valor}  -> grava (cria ou atualiza)
const { env, exigeSessao, corpo } = require('./_auth');

const URL_SB = 'https://ylomogxjzrnzfvcgtoxa.supabase.co/rest/v1/gamificacao';
const CHAVE = /^fin_[A-Za-z0-9_-]{1,80}$/;   // só dados do financeiro
const BACKUP = /^fin_bkp_/;                  // backups: a página não regrava

async function sb(query, opts = {}) {
  const key = env('SUPABASE_SERVICE_KEY');
  const headers = { apikey: key, 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key; // chave service_role antiga (JWT)
  const r = await fetch(URL_SB + query, { ...opts, headers });
  if (!r.ok) throw new Error('Supabase respondeu ' + r.status);
  const txt = await r.text();
  return txt ? JSON.parse(txt) : null;
}

module.exports = async function handler(req, res) {
  if (!exigeSessao(req, res)) return;
  if (!env('SUPABASE_SERVICE_KEY')) return res.status(500).json({ error: 'SUPABASE_SERVICE_KEY não configurada na Vercel' });
  try {
    if (req.method === 'GET') {
      const { chave } = req.query || {};
      if (typeof chave !== 'string' || !CHAVE.test(chave)) return res.status(400).json({ error: 'chave inválida' });
      const r = await sb(`?chave=eq.${chave}&select=valor`);
      return res.status(200).json({ valor: r && r[0] ? r[0].valor : null });
    }
    if (req.method === 'POST') {
      let b;
      try { b = corpo(req); } catch (e) { return res.status(400).json({ error: 'corpo inválido' }); }
      const { chave, valor } = b;
      if (typeof chave !== 'string' || !CHAVE.test(chave) || BACKUP.test(chave)) return res.status(400).json({ error: 'chave inválida' });
      if (valor === undefined || valor === null) return res.status(400).json({ error: 'valor ausente' });
      await sb('?on_conflict=chave', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ chave, valor, updated_at: new Date().toISOString() }),
      });
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'método não permitido' });
  } catch (e) {
    console.error('db:', e.message);
    return res.status(502).json({ error: 'banco indisponível: ' + e.message });
  }
};
