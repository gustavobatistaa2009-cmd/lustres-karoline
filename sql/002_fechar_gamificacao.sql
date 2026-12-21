-- M0b — rodar SOMENTE depois que o site novo estiver no ar e conferido.
-- Fecha a leitura pública das linhas fin_* que continuam na tabela antiga (não apaga nada).

-- 1) Antes, veja se já existem policies nessa tabela:
select policyname, cmd, roles, qual from pg_policies where tablename = 'gamificacao';

-- 2) Liga o RLS e libera para a chave pública só a linha do jogo antigo:
alter table public.gamificacao enable row level security;
create policy gamificacao_so_game_state on public.gamificacao
  for all to anon, authenticated
  using (chave = 'game_state') with check (chave = 'game_state');

-- REVERSÃO:
-- drop policy gamificacao_so_game_state on public.gamificacao;
-- alter table public.gamificacao disable row level security;
