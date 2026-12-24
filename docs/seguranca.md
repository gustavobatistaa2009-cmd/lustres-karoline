# Segurança do LK Financeiro

A página não tem chave nenhuma. Ela fala com `/api/*`, e só o servidor fala com o Supabase e o Olist.

## Variáveis (Vercel → projeto `lustres-karoline` → Settings → Environment Variables → Production)

| Nome | Valor |
|---|---|
| `APP_PASSWORD` | Senha para entrar no site. Mínimo de 12 caracteres. |
| `SESSION_SECRET` | Texto aleatório, mínimo de 32 caracteres. Assina a sessão. |
| `TINY_TOKEN` | Token da API do Olist/Tiny. |
| `SUPABASE_SERVICE_KEY` | Chave secreta do Supabase (`sb_secret_...`). Nunca a publishable. |

Variável nova só vale depois de um novo deploy. Se faltar alguma, a tela de senha diz qual. A sessão dura 7 dias; trocar `APP_PASSWORD` ou `SESSION_SECRET` derruba todas.

## Rotas
- `/api/login`: `GET` situação, `POST {senha}` entra, `DELETE` sai.
- `/api/db`: lê e grava só chaves `fin_*`; não regrava `fin_bkp_*`.
- `/api/tiny`: só as três consultas que o sistema usa. Sem sessão, 401.

## Banco
`sql/bloquear_acesso_publico.sql` fecha o acesso público. Rodar depois que o site novo estiver no ar.

## Testes
`node test/seguranca.js` · `node test/importadores.js` · `node test/regressao.js`
