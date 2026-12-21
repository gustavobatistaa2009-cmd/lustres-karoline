// Diagnóstico: diz apenas SE cada variável de ambiente existe neste deploy (nunca o valor).
const NOMES = ['APP_PASSWORD', 'TINY_TOKEN', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'SESSION_SECRET', 'FIN_TABLE'];

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const vars = {};
  NOMES.forEach(n => { vars[n] = !!(process.env[n] && process.env[n].trim()); });
  // nomes parecidos (erro de digitação, espaço, minúscula) — só os nomes, sem valores
  const parecidos = Object.keys(process.env).filter(k =>
    /pass|senha|tiny|supabase|session/i.test(k) && !NOMES.includes(k));
  res.status(200).json({ ambiente: process.env.VERCEL_ENV || null, vars, parecidos });
};
