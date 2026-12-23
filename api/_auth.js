// Sessão por senha. Arquivos com "_" na pasta api/ não viram rotas na Vercel.
// Falha sempre fechada: sem APP_PASSWORD ou SESSION_SECRET ninguém entra.
const crypto = require('crypto');

const COOKIE = '__Host-lk_sess';
const DIAS = 7, MAX_AGE = DIAS * 24 * 3600;
const env = n => (process.env[n] || '').trim();
const OBRIGATORIAS = { APP_PASSWORD: 12, SESSION_SECRET: 32, TINY_TOKEN: 1, SUPABASE_SERVICE_KEY: 1 };

// Nomes (nunca valores) do que falta ou está curto demais.
function problemasConfig() {
  return Object.entries(OBRIGATORIAS).filter(([n, min]) => env(n).length < min)
    .map(([n, min]) => (env(n) ? `${n} (mínimo de ${min} caracteres)` : n));
}
function configOk(n) { return env(n).length >= OBRIGATORIAS[n]; }

// A senha entra na assinatura: trocar a senha derruba todas as sessões abertas.
function assina(exp) {
  return crypto.createHmac('sha256', env('SESSION_SECRET')).update(`${exp}|${env('APP_PASSWORD')}`).digest('hex');
}
const sha = v => crypto.createHash('sha256').update(String(v)).digest();
const iguais = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

function lerCookie(req) {
  for (const p of String((req.headers || {}).cookie || '').split(';')) {
    const i = p.indexOf('=');
    if (i > 0 && p.slice(0, i).trim() === COOKIE) return p.slice(i + 1).trim();
  }
  return '';
}

function autenticado(req) {
  if (!configOk('APP_PASSWORD') || !configOk('SESSION_SECRET')) return false;
  const m = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(lerCookie(req));
  return !!m && +m[1] > Date.now() / 1000 && iguais(m[2], assina(m[1]));
}

const cookie = (v, idade) => `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${idade}`;
function cookieSessao() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return cookie(`${exp}.${assina(exp)}`, MAX_AGE);
}
const cookieSair = () => cookie('', 0);

// Responde 401 e devolve false quando não há sessão válida.
function exigeSessao(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (autenticado(req)) return true;
  res.status(401).json({ error: 'não autenticado' });
  return false;
}

function corpo(req) {
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  return b && typeof b === 'object' && !Array.isArray(b) ? b : {};
}

module.exports = { env, problemasConfig, autenticado, cookieSessao, cookieSair, exigeSessao, iguais, corpo };
