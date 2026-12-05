-- IG Base: acesso só para e-mails liberados pela IG Solar (pedido do usuário em 29/11/2026).
-- Rodar uma vez no Supabase: projeto "IG Base" > SQL Editor > New query > colar > Run. Pode rodar de novo sem problema.
-- O e-mail do administrador não fica gravado neste arquivo porque o repositório é público. Todas as contas que já existem entram liberadas.
-- Para desfazer tudo: docs/igbase-acessos-desfazer.sql.

-- 0. ANTES DE RODAR: troque EMAIL_DO_ADMINISTRADOR, na linha abaixo, pelo e-mail da conta principal da IG Solar.
--    Se esquecer, o script para com erro e nada é alterado.
select set_config('igbase.admin', lower(btrim('EMAIL_DO_ADMINISTRADOR')), false);

-- 1. Lista de e-mails liberados
create table if not exists public.igbase_acessos (
  email text primary key check (email = lower(btrim(email)) and position('@' in email) > 1),
  nome text,
  admin boolean not null default false,
  ativo boolean not null default true,
  liberado_em timestamptz not null default now()
);
alter table public.igbase_acessos enable row level security;

-- 2. Funções de apoio (security definer: leem a lista sem depender das regras dela)
create or replace function public.igbase_email_atual() returns text
language sql stable set search_path = public as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.igbase_acesso_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.igbase_acessos a where a.email = public.igbase_email_atual() and a.ativo)
$$;

create or replace function public.igbase_eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.igbase_acessos a where a.email = public.igbase_email_atual() and a.ativo and a.admin)
$$;

-- 3. Quem vê e mexe na lista: cada um vê a própria linha; só o administrador vê todas e libera/retira.
drop policy if exists igbase_acessos_ver on public.igbase_acessos;
drop policy if exists igbase_acessos_incluir on public.igbase_acessos;
drop policy if exists igbase_acessos_alterar on public.igbase_acessos;
drop policy if exists igbase_acessos_apagar on public.igbase_acessos;
create policy igbase_acessos_ver on public.igbase_acessos for select to authenticated
  using (email = public.igbase_email_atual() or public.igbase_eh_admin());
create policy igbase_acessos_incluir on public.igbase_acessos for insert to authenticated
  with check (public.igbase_eh_admin() and admin = false);
create policy igbase_acessos_alterar on public.igbase_acessos for update to authenticated
  using (public.igbase_eh_admin() and email <> public.igbase_email_atual())
  with check (public.igbase_eh_admin() and admin = false);
create policy igbase_acessos_apagar on public.igbase_acessos for delete to authenticated
  using (public.igbase_eh_admin() and email <> public.igbase_email_atual());

-- 4. Liberar quem já tem conta; a conta principal vira administradora.
insert into public.igbase_acessos (email, admin)
select lower(btrim(u.email)), lower(btrim(u.email)) = current_setting('igbase.admin')
from auth.users u where u.email is not null and position('@' in u.email) > 1
on conflict (email) do nothing;
insert into public.igbase_acessos (email, admin, ativo) values (current_setting('igbase.admin'), true, true)
on conflict (email) do update set admin = true, ativo = true;

-- 5. Cadastro novo só com e-mail liberado (vale também fora do site).
create or replace function public.igbase_bloquear_cadastro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.igbase_acessos a where a.email = lower(btrim(new.email)) and a.ativo) then
    raise exception 'IGBASE_EMAIL_NAO_LIBERADO' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists igbase_bloquear_cadastro on auth.users;
create trigger igbase_bloquear_cadastro before insert on auth.users
  for each row execute function public.igbase_bloquear_cadastro();

-- 6. Trava nos dados: além das regras que já existem, só quem está liberado lê e grava.
--    (05/12/2026: incluídas as tabelas do Organization — clientes, orcamentos, perfis_faturamento.)
do $$
declare t text;
begin
  foreach t in array array['configuracoes_documento', 'solar_budget_cotacoes', 'clientes', 'orcamentos', 'perfis_faturamento'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists igbase_so_liberados on public.%I', t);
      execute format('create policy igbase_so_liberados on public.%I as restrictive for all to authenticated using (public.igbase_acesso_ativo()) with check (public.igbase_acesso_ativo())', t);
    end if;
  end loop;
end $$;

drop policy if exists igbase_so_liberados_fotos on storage.objects;
create policy igbase_so_liberados_fotos on storage.objects as restrictive for all to authenticated
  using (bucket_id not in ('solar-replacement', 'solar-organization') or public.igbase_acesso_ativo())
  with check (bucket_id not in ('solar-replacement', 'solar-organization') or public.igbase_acesso_ativo());

-- Conferência: deve mostrar as contas liberadas e o administrador.
select email, admin, ativo from public.igbase_acessos order by admin desc, email;
