-- Fecha o acesso público (chave "publishable"/anon) às tabelas. Não apaga nada.
-- RODE SOMENTE depois que o site novo, com senha, estiver no ar e conferido.
-- Supabase → SQL Editor → colar tudo → Run. O resultado final deve ser: bloqueado = true nas 3 linhas.
begin;

-- 1) Backup dentro do próprio banco, num esquema que a API não enxerga
create schema if not exists backup_seg;
revoke all on schema backup_seg from public, anon, authenticated;
create table if not exists backup_seg.gamificacao_20261223   as table public.gamificacao;
create table if not exists backup_seg.dados_diarios_20261223 as table public.dados_diarios;
create table if not exists backup_seg.metas_20261223         as table public.metas;
create table if not exists backup_seg.rls_antes              as select tablename::text, rowsecurity from pg_tables where schemaname = 'public';
create table if not exists backup_seg.permissoes_antes       as select grantee::text, table_name::text, privilege_type::text from information_schema.role_table_grants where table_schema = 'public';

-- 2) Tira a permissão da chave pública e liga a proteção por linha
revoke all on public.gamificacao, public.dados_diarios, public.metas from public, anon, authenticated;
alter table public.gamificacao   enable row level security;
alter table public.dados_diarios enable row level security;
alter table public.metas         enable row level security;

-- 3) Garante o acesso do servidor (chave secreta)
grant select, insert, update, delete on public.gamificacao, public.dados_diarios, public.metas to service_role;
grant usage, select on all sequences in schema public to service_role;

commit;

-- 4) Conferência: lista TODAS as tabelas públicas. bloqueado = false significa que ainda está aberta.
select tablename as tabela, rowsecurity as rls,
       not (has_table_privilege('anon', format('public.%I', tablename), 'select, insert, update, delete')
         or has_table_privilege('authenticated', format('public.%I', tablename), 'select, insert, update, delete')) as bloqueado
from pg_tables where schemaname = 'public' order by 1;

-- PARA DESFAZER (reabre o acesso público, só em emergência):
-- grant select, insert, update, delete on public.gamificacao, public.dados_diarios, public.metas to anon, authenticated;
-- e, para cada tabela que aparecer com rowsecurity = false em backup_seg.rls_antes:
-- alter table public.NOME disable row level security;
