// GET: situação da sessão · POST {senha}: entra · DELETE: sai
const { env, problemasConfig, autenticado, cookieSessao, cookieSair, iguais, corpo } = require('./_auth');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const falta = problemasConfig();
  if (req.method === 'GET') return res.status(200).json({ ok: autenticado(req), falta });
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', cookieSair());
    return res.status(200).json({ ok: true });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'método não permitido' });
  if (falta.length) return res.status(500).json({ error: 'Falta configurar na Vercel: ' + falta.join(', ') });
  let senha;
  try { senha = corpo(req).senha; } catch (e) { return res.status(400).json({ error: 'corpo inválido' }); }
  if (typeof senha !== 'string' || !iguais(senha.trim(), env('APP_PASSWORD'))) {
    await new Promise(ok => setTimeout(ok, 1000)); // freia tentativa e erro
    return res.status(401).json({ error: 'Senha incorreta' });
  }
  res.setHeader('Set-Cookie', cookieSessao());
  return res.status(200).json({ ok: true });
};
