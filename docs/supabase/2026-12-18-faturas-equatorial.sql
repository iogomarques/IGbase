-- IG Base 1.10.102: pasta comum das faturas da Equatorial.
-- REGISTRO do que foi aplicado no Supabase em 18/12/2026 (migrações "faturas_equatorial_pasta_comum" e
-- "faturas_equatorial_recentes"), autorizado pelo Iogo. Não é receita para recriar o banco: já está aplicado.

-- 1) Balde privado: <usuário>/<UC só dígitos, sem zeros à esquerda>/<AAAA-MM>.pdf
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('faturas-equatorial', 'faturas-equatorial', false, 15728640, array['application/pdf'])
on conflict (id) do nothing;

create policy faturas_eq_ler on storage.objects for select to authenticated
  using (bucket_id = 'faturas-equatorial' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy faturas_eq_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'faturas-equatorial' and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9]{5,15}/[0-9]{4}-[0-9]{2}\.pdf$');
create policy faturas_eq_trocar on storage.objects for update to authenticated
  using (bucket_id = 'faturas-equatorial' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'faturas-equatorial' and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9]{5,15}/[0-9]{4}-[0-9]{2}\.pdf$');
create policy faturas_eq_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'faturas-equatorial' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy igbase_so_liberados_faturas_eq on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'faturas-equatorial' or public.igbase_acesso_ativo())
  with check (bucket_id <> 'faturas-equatorial' or public.igbase_acesso_ativo());

-- 2) Faturas com mais de N meses (padrão 36 = 3 anos, decisão do Iogo). O site apaga pela API de arquivos.
create or replace function public.igbase_faturas_antigas(meses integer default 36)
returns setof text language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'faturas-equatorial'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
    and public.igbase_acesso_ativo()
    and o.name ~ '/[0-9]{4}-[0-9]{2}\.pdf$'
    and to_date(substring(o.name from '([0-9]{4}-[0-9]{2})\.pdf$'), 'YYYY-MM')
        < (date_trunc('month', now()) - make_interval(months => greatest(meses, 12)))::date
  limit 500;
$$;

-- 3) Espaço total de arquivos do projeto (aviso a partir de 80% de 1 GB).
create or replace function public.igbase_uso_arquivos()
returns bigint language sql stable security definer set search_path = '' as $$
  select case when public.igbase_acesso_ativo()
    then coalesce((select sum((o.metadata->>'size')::bigint) from storage.objects o), 0) end;
$$;

-- 4) Revisão M1: faturas da pasta comum enviadas nos últimos N dias (o Monitoring oferece as que ainda não tem).
create or replace function public.igbase_faturas_recentes(dias integer default 120)
returns setof text language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'faturas-equatorial'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text
    and public.igbase_acesso_ativo()
    and o.created_at >= now() - make_interval(days => least(greatest(dias, 1), 400))
  order by o.created_at
  limit 300;
$$;

revoke all on function public.igbase_faturas_antigas(integer) from public, anon;
revoke all on function public.igbase_uso_arquivos() from public, anon;
revoke all on function public.igbase_faturas_recentes(integer) from public, anon;
grant execute on function public.igbase_faturas_antigas(integer) to authenticated;
grant execute on function public.igbase_uso_arquivos() to authenticated;
grant execute on function public.igbase_faturas_recentes(integer) to authenticated;
