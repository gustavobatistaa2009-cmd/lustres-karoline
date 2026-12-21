-- M0 — tabela própria do financeiro, fechada para acesso público.
-- Só o servidor (/api/db, com a chave secreta) lê e grava. Não altera nem apaga nada da tabela gamificacao.
create table if not exists public.lk_fin (
  chave      text primary key,
  valor      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.lk_fin enable row level security;   -- sem policies = ninguém com chave pública acessa
revoke all on public.lk_fin from anon, authenticated;

-- Cópia dos dados atuais (pode rodar de novo: só atualiza se a origem for mais nova).
insert into public.lk_fin (chave, valor, updated_at)
select chave, valor, coalesce(updated_at, now()) from public.gamificacao where chave like 'fin_%'
on conflict (chave) do update
  set valor = excluded.valor, updated_at = excluded.updated_at
  where excluded.updated_at > public.lk_fin.updated_at;

-- Conferência: deve listar fin_custos_2026-11 e fin_rev2_2026-01..12
select chave, updated_at from public.lk_fin order by chave;

-- REVERSÃO (só se quiser desfazer):
-- drop table public.lk_fin;
