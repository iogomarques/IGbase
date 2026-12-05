-- Desfaz docs/igbase-acessos.sql: volta o IG Base a aceitar qualquer conta, sem a trava nos dados.
-- Não apaga a lista de e-mails (fica guardada); para apagar, descomente a última linha.
do $$
declare t text;
begin
  foreach t in array array['configuracoes_documento', 'solar_budget_cotacoes', 'clientes', 'orcamentos', 'perfis_faturamento'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists igbase_so_liberados on public.%I', t);
    end if;
  end loop;
end $$;
drop policy if exists igbase_so_liberados_fotos on storage.objects;
drop policy if exists igbase_so_liberados_faturas on storage.objects;
drop trigger if exists igbase_bloquear_cadastro on auth.users;
drop function if exists public.igbase_bloquear_cadastro();
-- drop table if exists public.igbase_acessos cascade;
