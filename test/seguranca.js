// Testes das rotas do servidor, sem rede: node test/seguranca.js
const fs = require('fs'), path = require('path');
const R = n => require('../api/' + n + '.js');
const BOAS = { APP_PASSWORD: 'senha-de-teste-123', SESSION_SECRET: 's'.repeat(40), TINY_TOKEN: 'TOKEN-FALSO', SUPABASE_SERVICE_KEY: 'sb_secret_falsa' };
const usar = o => { Object.keys(BOAS).forEach(k => delete process.env[k]); Object.assign(process.env, o); };
let falhas = 0, chamadas = [], resposta = () => ({ status: 200, txt: '{}' });
global.fetch = async (url, o = {}) => { chamadas.push({ url: String(url), o }); const r = resposta(url, o); return { ok: r.status < 400, status: r.status, text: async () => r.txt }; };
const ok = (nome, c) => { if (!c) falhas++; console.log((c ? 'OK    ' : 'FALHA ') + nome); };
async function chama(rota, method, { body, query, cookie, origin } = {}) {
  const out = { headers: {} }, req = { method, body, query: query || {}, headers: { cookie, origin } };
  const res = { setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; }, status(c) { out.status = c; return this; }, json(o) { out.body = o; return this; }, end() { return this; } };
  chamadas = []; await R(rota)(req, res); return out;
}
(async () => {
  usar(BOAS);
  const errada = await chama('login', 'POST', { body: { senha: 'errada' } });
  ok('login: senha errada dá 401 e não cria sessão', errada.status === 401 && !errada.headers['set-cookie']);
  ok('login: senha que não é texto é recusada', (await chama('login', 'POST', { body: { senha: { a: 1 } } })).status === 401);
  const certa = await chama('login', 'POST', { body: { senha: BOAS.APP_PASSWORD } }), sc = certa.headers['set-cookie'] || '', cookie = sc.split(';')[0];
  ok('login: senha certa cria sessão', certa.status === 200 && /^__Host-lk_sess=\d+\.[0-9a-f]{64}$/.test(cookie));
  ok('login: cookie HttpOnly, Secure e SameSite=Strict', /HttpOnly/.test(sc) && /Secure/.test(sc) && /SameSite=Strict/.test(sc));
  ok('login: GET reconhece a sessão', (await chama('login', 'GET', { cookie })).body.ok === true && (await chama('login', 'GET')).body.ok === false);

  const [, exp, mac] = cookie.match(/=(\d+)\.(\w+)/), forjados = {
    'sem sessão': undefined, 'assinatura trocada': `__Host-lk_sess=${exp}.${'0'.repeat(64)}`, 'validade esticada': `__Host-lk_sess=${+exp + 999}.${mac}`,
    'lixo': '__Host-lk_sess=%E0%A4%A; a', 'vazio': '__Host-lk_sess=',
  };
  for (const [n, c] of Object.entries(forjados)) for (const [rota, m, x] of [['tiny', 'POST', { body: { endpoint: 'pedido.obter.php', id: 1 } }], ['tiny', 'GET', {}], ['tiny', 'OPTIONS', {}], ['db', 'GET', { query: { chave: 'fin_config' } }], ['db', 'POST', { body: { chave: 'fin_config', valor: {} } }]]) {
    const r = await chama(rota, m, { ...x, cookie: c });
    ok(`${rota} ${m}: ${n} dá 401 e não chama ninguém`, r.status === 401 && chamadas.length === 0);
  }
  const agora = Date.now; Date.now = () => agora() + 8 * 864e5;
  ok('sessão vence', (await chama('db', 'GET', { query: { chave: 'fin_config' }, cookie })).status === 401); Date.now = agora;
  usar({ ...BOAS, APP_PASSWORD: 'outra-senha-nova-1' }); ok('trocar a senha derruba a sessão', (await chama('login', 'GET', { cookie })).body.ok === false); usar(BOAS);

  // Tiny
  resposta = () => ({ status: 200, txt: '{"retorno":{"status":"OK","eco":"TOKEN-FALSO"}}' });
  const t = await chama('tiny', 'POST', { cookie, origin: 'https://outro.site', body: { endpoint: 'pedidos.pesquisa.php', pagina: 2, token: 'x', formato: 'XML', extra: 'y' } });
  const env = new URLSearchParams(chamadas[0].o.body);
  ok('tiny: consulta permitida passa', t.status === 200 && chamadas[0].url === 'https://api.tiny.com.br/api2/pedidos.pesquisa.php');
  ok('tiny: página não troca o token nem manda parâmetro extra', env.getAll('token').join() === 'TOKEN-FALSO' && env.get('formato') === 'JSON' && !env.has('extra') && env.get('pagina') === '2');
  ok('tiny: token nunca volta na resposta', !JSON.stringify(t.body).includes('TOKEN-FALSO'));
  ok('tiny: sem Access-Control-Allow-Origin', !Object.keys(t.headers).some(h => h.startsWith('access-control')));
  for (const e of ['pedido.incluir.php', 'produto.alterar.php', 'info.php', '../x', 'constructor', '__proto__', ['pedido.obter.php'], undefined])
    ok('tiny: recusa ' + JSON.stringify(e), (await chama('tiny', 'POST', { cookie, body: { endpoint: e } })).status === 403 && chamadas.length === 0);

  // Banco
  resposta = () => ({ status: 200, txt: '[{"valor":{"a":1}}]' });
  const d = await chama('db', 'GET', { cookie, query: { chave: 'fin_config' } });
  ok('db: lê', d.body.valor.a === 1 && chamadas[0].o.headers.apikey === BOAS.SUPABASE_SERVICE_KEY && !chamadas[0].o.headers.Authorization);
  resposta = () => ({ status: 201, txt: '' });
  ok('db: grava', (await chama('db', 'POST', { cookie, body: { chave: 'fin_config', valor: { b: 2 } } })).status === 200 && JSON.parse(chamadas[0].o.body).valor.b === 2);
  for (const c of ['game_state', 'fin_x&select=*', 'fin_', '', ['fin_a', 'fin_b'], 'fin_a,b']) ok('db: não lê ' + JSON.stringify(c), (await chama('db', 'GET', { cookie, query: { chave: c } })).status === 400 && !chamadas.length);
  for (const c of ['game_state', 'fin_bkp_x', undefined]) ok('db: não grava ' + c, (await chama('db', 'POST', { cookie, body: { chave: c, valor: 1 } })).status === 400 && !chamadas.length);
  ok('db: não grava valor vazio', (await chama('db', 'POST', { cookie, body: { chave: 'fin_a' } })).status === 400);
  ok('db: não apaga', (await chama('db', 'DELETE', { cookie })).status === 405);
  resposta = () => ({ status: 401, txt: 'segredo interno' });
  const f = await chama('db', 'GET', { cookie, query: { chave: 'fin_config' } }); ok('db: erro do banco vira erro, não "vazio"', f.status === 502 && !JSON.stringify(f.body).includes('segredo'));

  // Variáveis faltando
  usar({ ...BOAS, TINY_TOKEN: '' }); const s = await chama('tiny', 'POST', { cookie, body: { endpoint: 'pedido.obter.php' } });
  ok('sem TINY_TOKEN: erro claro', s.status === 500 && /TINY_TOKEN/.test(s.body.error) && !chamadas.length);
  usar({}); const v = await chama('login', 'POST', { body: { senha: '' } });
  ok('sem variáveis: ninguém entra e diz o que falta', v.status === 500 && Object.keys(BOAS).every(k => v.body.error.includes(k)));
  ok('sem variáveis: rotas dão 401', (await chama('db', 'GET', { cookie, query: { chave: 'fin_a' } })).status === 401);
  usar({ ...BOAS, APP_PASSWORD: 'curta', SESSION_SECRET: 'curto' }); ok('senha ou segredo curtos são recusados', (await chama('login', 'POST', { body: { senha: 'curta' } })).status === 500);

  // Chave do Supabase errada: a tela de senha avisa, sem mostrar a chave
  usar(BOAS); resposta = () => ({ status: 200, txt: '[]' }); ok('chave do banco boa: nada a avisar', (await chama('login', 'GET')).body.falta.length === 0);
  resposta = () => ({ status: 401, txt: '' }); ok('chave do banco recusada: avisa', /recusou/.test((await chama('login', 'GET')).body.falta.join()));
  resposta = () => ({ status: 503, txt: '' }); ok('banco fora do ar: não culpa a chave', (await chama('login', 'GET')).body.falta.length === 0);
  const jwt = role => 'eyJhbGciOi.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.x'; resposta = () => ({ status: 200, txt: '[]' });
  for (const [k, ruim] of [['sb_publishable_' + 'x', true], [jwt('anon'), true], [jwt('service_role'), false]]) { usar({ ...BOAS, SUPABASE_SERVICE_KEY: k }); const g = await chama('login', 'GET'); ok('chave ' + k.slice(0, 6) + ': ' + (ruim ? 'pública é apontada' : 'secreta passa'), (g.body.falta.length === 1) === ruim && !JSON.stringify(g.body).includes(k)); }

  // Nada de segredo ou salário no que vai para o navegador e para o repositório
  const raiz = path.join(__dirname, '..'), txt = ['index.html', 'dre.js', 'api/_auth.js', 'api/db.js', 'api/login.js', 'api/tiny.js'].map(a => fs.readFileSync(path.join(raiz, a), 'utf8')).join('\n');
  ok('código sem chave nem token', !/[a-f0-9]{40,}|sb_publishable_\w|sb_secret_\w|eyJ[\w-]{20}/.test(txt));
  ok('página sem salário e sem endereço do Supabase', !/salario:\s*[1-9]/.test(txt) && !/supabase\.co/.test(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8')));
  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo'); process.exit(falhas ? 1 : 0);
})();
