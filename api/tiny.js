// Proxy SOMENTE LEITURA para a API do Olist/Tiny.
// As únicas consultas que o sistema usa, com os parâmetros aceitos. Todo o resto é recusado.
const CONSULTAS = {
  'pedidos.pesquisa.php': ['dataInicial', 'dataFinal', 'pagina'],
  'pedido.obter.php': ['id'],
  'produto.obter.php': ['id'],
};

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'método não permitido' });

  const TOKEN = process.env.TINY_TOKEN || '1e3b75e5c2c2e50ec8c2cde0a1e66565a6e74f030aac636616e4938b14a69894';
  const b = req.body || {};
  if (typeof b.endpoint !== 'string' || !Object.hasOwn(CONSULTAS, b.endpoint)) return res.status(403).json({ error: 'consulta não permitida' });
  const form = new URLSearchParams();
  CONSULTAS[b.endpoint].forEach(p => { if (b[p] != null) form.set(p, String(b[p])); });
  form.set('formato', 'JSON');
  form.set('token', TOKEN);

  try {
    const r = await fetch('https://api.tiny.com.br/api2/' + b.endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString(),
    });
    const txt = (await r.text()).split(TOKEN).join('***');
    return res.status(200).json(JSON.parse(txt));
  } catch (e) {
    return res.status(502).json({ error: 'o Olist não respondeu' });
  }
};
