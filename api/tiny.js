// Proxy SOMENTE LEITURA para a API do Olist/Tiny. O token vem só da variável TINY_TOKEN.
const { env, exigeSessao, corpo } = require('./_auth');

// As únicas consultas que o sistema usa, com os parâmetros aceitos. Todo o resto é recusado.
const CONSULTAS = {
  'pedidos.pesquisa.php': ['dataInicial', 'dataFinal', 'pagina'],
  'pedido.obter.php': ['id'],
  'produto.obter.php': ['id'],
};

module.exports = async function handler(req, res) {
  if (!exigeSessao(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'método não permitido' });
  const token = env('TINY_TOKEN');
  if (!token) return res.status(500).json({ error: 'TINY_TOKEN não configurado na Vercel' });

  let b;
  try { b = corpo(req); } catch (e) { return res.status(400).json({ error: 'corpo inválido' }); }
  if (typeof b.endpoint !== 'string' || !Object.hasOwn(CONSULTAS, b.endpoint)) return res.status(403).json({ error: 'consulta não permitida' });
  const form = new URLSearchParams();
  CONSULTAS[b.endpoint].forEach(p => { if (b[p] != null) form.set(p, String(b[p])); });
  form.set('formato', 'JSON');
  form.set('token', token);

  try {
    const r = await fetch('https://api.tiny.com.br/api2/' + b.endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString(),
    });
    const txt = (await r.text()).split(token).join('***'); // o token nunca volta para a página
    return res.status(200).json(JSON.parse(txt));
  } catch (e) {
    console.error('tiny:', e.name);
    return res.status(502).json({ error: 'o Olist não respondeu' });
  }
};
