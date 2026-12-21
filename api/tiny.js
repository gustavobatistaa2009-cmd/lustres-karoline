// Proxy SOMENTE LEITURA para a API do Olist/Tiny. O token vem da variável TINY_TOKEN.
const { requireAuth, readBody } = require('./_auth');

// Apenas consultas. Qualquer endpoint de inclusão/alteração é recusado.
const READ_ONLY = new Set([
  'info.php',
  'pedidos.pesquisa.php',
  'pedido.obter.php',
  'produtos.pesquisa.php',
  'produto.obter.php',
  'produto.obter.estoque.php',
  'notas.fiscais.pesquisa.php',
  'nota.fiscal.obter.php',
  'contas.pagar.pesquisa.php',
  'conta.pagar.obter.php',
  'contas.receber.pesquisa.php',
  'conta.receber.obter.php',
  'vendedores.pesquisa.php',
]);

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'método não permitido' });
  if (!requireAuth(req, res)) return;

  const TOKEN = process.env.TINY_TOKEN;
  if (!TOKEN) return res.status(500).json({ error: 'TINY_TOKEN não configurado na Vercel' });

  let body;
  try { body = await readBody(req); } catch (e) { return res.status(400).json({ error: 'corpo inválido' }); }
  const { endpoint, ...params } = body || {};
  if (!READ_ONLY.has(endpoint)) return res.status(403).json({ error: 'endpoint não permitido (somente leitura)' });
  delete params.token;

  const response = await fetch(`https://api.tiny.com.br/api2/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, token: TOKEN, formato: 'JSON' }).toString(),
  });
  const data = await response.json();
  res.status(200).json(data);
};
