# LK Financeiro — configuração (fase 0)

Nenhuma credencial fica no código. Tudo vem de variáveis de ambiente da Vercel.

## Variáveis de ambiente (Vercel → Project → Settings → Environment Variables)
Marque **Production** e **Preview**.

| Nome | Valor |
|---|---|
| `TINY_TOKEN` | Token da API do Olist/Tiny (Configurações → Token API). |
| `SUPABASE_URL` | URL do projeto Supabase (`https://xxxx.supabase.co`). |
| `SUPABASE_SERVICE_KEY` | Chave **secreta** do Supabase (Settings → API Keys → Secret key `sb_secret_...`, ou a `service_role` legada). Nunca a publishable/anon. |
| `APP_PASSWORD` | Senha para entrar no site. |
| `SESSION_SECRET` | Opcional. Texto aleatório longo; se omitido, deriva da senha (trocar a senha desloga todo mundo). |
| `FIN_TABLE` | Opcional. Padrão `lk_fin`. |

## Banco (Supabase → SQL Editor)
1. Rodar `sql/001_lk_fin.sql` (cria `lk_fin` fechada e copia os dados `fin_*`).
2. Depois do site novo no ar e conferido: `sql/002_fechar_gamificacao.sql`.

## Rotas
- `POST /api/login` `{senha}` · `GET /api/login` (status) · `DELETE /api/login` (sair)
- `GET /api/db?chave=fin_...` · `GET /api/db?prefixo=fin_...` · `POST /api/db {chave, valor}` — só chaves `fin_*`
- `POST /api/tiny {endpoint, ...}` — **somente leitura** (lista fixa de endpoints de consulta)

## Teste de regressão
`node test/regressao.js` (caso sintético) ou `node test/regressao.js caso.json` com um caso real guardado fora do repositório.
