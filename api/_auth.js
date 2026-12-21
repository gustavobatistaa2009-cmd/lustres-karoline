// Sessão simples por senha (APP_PASSWORD). Arquivos com "_" na pasta api/ não viram rotas na Vercel.
const crypto = require('crypto');

const COOKIE = 'lk_sess';
const MAX_AGE = 30 * 24 * 3600; // 30 dias

function secret() {
  const s = process.env.SESSION_SECRET || (process.env.APP_PASSWORD ? 'lk-sess:' + process.env.APP_PASSWORD : '');
  if (!s) throw new Error('APP_PASSWORD não configurada');
  return crypto.createHash('sha256').update(s).digest();
}

function sign(exp) {
  return crypto.createHmac('sha256', secret()).update(String(exp)).digest('hex');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function isAuthed(req) {
  try {
    const v = cookies(req)[COOKIE];
    if (!v) return false;
    const parts = v.split('.');
    if (parts.length !== 2 || !/^\d+$/.test(parts[0])) return false;
    const [exp, mac] = parts;
    return +exp > Date.now() / 1000 && safeEqual(mac, sign(exp));
  } catch (e) {
    return false;
  }
}

function sessionCookie() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${MAX_AGE}`;
}

function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

// Responde 401 e retorna false quando não autenticado.
function requireAuth(req, res) {
  if (isAuthed(req)) return true;
  res.status(401).json({ error: 'não autenticado' });
  return false;
}

async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  return raw ? JSON.parse(raw) : {};
}

module.exports = { isAuthed, requireAuth, sessionCookie, clearCookie, safeEqual, readBody };
