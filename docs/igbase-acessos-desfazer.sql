-- Desfaz docs/igbase-acessos.sql: volta o IG Base a aceitar qualquer conta, sem a trava nos dados.
-- Não apaga a lista de e-mails (fica guardada); para apagar, descomente a última linha.
do $$ begin
  if to_regclass('public.configuracoes_documento') is not null then drop policy if exists igbase_so_liberados on public.configuracoes_documento; end if;
  if to_regclass('public.solar_budget_cotacoes') is not null then drop policy if exists igbase_so_liberados on public.solar_budget_cotacoes; end if;
end $$;
drop policy if exists igbase_so_liberados_fotos on storage.objects;
drop trigger if exists igbase_bloquear_cadastro on auth.users;
drop function if exists public.igbase_bloquear_cadastro();
-- drop table if exists public.igbase_acessos cascade;
