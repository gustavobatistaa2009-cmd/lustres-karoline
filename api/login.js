const { isAuthed, sessionCookie, clearCookie, safeEqual, readBody } = require('./_auth');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ ok: isAuthed(req) });
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', clearCookie());
    return res.status(200).json({ ok: true });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'método não permitido' });

  const pass = process.env.APP_PASSWORD;
  if (!pass) return res.status(500).json({ error: 'APP_PASSWORD não configurada na Vercel' });
  let body;
  try { body = await readBody(req); } catch (e) { return res.status(400).json({ error: 'corpo inválido' }); }
  if (!safeEqual(body.senha || '', pass)) {
    await new Promise(ok => setTimeout(ok, 1000)); // freia tentativas de força bruta
    return res.status(401).json({ error: 'senha incorreta' });
  }
  res.setHeader('Set-Cookie', sessionCookie());
  return res.status(200).json({ ok: true });
};
