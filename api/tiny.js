module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const TOKEN = process.env.TINY_TOKEN || '1e3b75e5c2c2e50ec8c2cde0a1e66565a6e74f030aac636616e4938b14a69894';
  const { endpoint, ...params } = req.body || {};
  if (!endpoint) return res.status(400).json({ error: 'endpoint required' });

  const body = new URLSearchParams({ token: TOKEN, formato: 'JSON', ...params });
  const response = await fetch(`https://api.tiny.com.br/api2/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await response.json();
  res.status(200).json(data);
};
