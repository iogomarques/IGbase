-- IG Base 1.10.104 — REGISTRO do que foi aplicado em 18/12/2026 (migração "login_usuario_com_senha"),
-- pedido do Iogo (revisão S2). Não é receita para recriar o banco.
create table if not exists public.igbase_login_tentativas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  falhas int not null default 0,
  desde timestamptz not null default now()
);
alter table public.igbase_login_tentativas enable row level security; -- sem políticas: só as funções do banco mexem
revoke all on public.igbase_login_tentativas from anon, authenticated;

create or replace function public.email_para_login(p_username text, p_senha text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid; v_email text; v_hash text; v_falhas int; v_desde timestamptz;
  v_user text := lower(btrim(coalesce(p_username, '')));
begin
  if v_user !~ '^[a-z][a-z0-9_.]{2,29}$' or coalesce(p_senha, '') = '' or length(p_senha) > 200 then return null; end if;
  select u.id, lower(u.email), u.encrypted_password into v_uid, v_email, v_hash
    from public.perfis_usuario p join auth.users u on u.id = p.user_id where lower(p.username) = v_user limit 1;
  if v_uid is null or v_hash is null or v_hash = '' then return null; end if;
  select falhas, desde into v_falhas, v_desde from public.igbase_login_tentativas where user_id = v_uid;
  if v_desde is not null and v_desde < now() - interval '15 minutes' then v_falhas := 0; end if;
  if coalesce(v_falhas, 0) >= 8 then raise exception 'IGBASE_MUITAS_TENTATIVAS' using errcode = 'P0001'; end if;
  if extensions.crypt(p_senha, v_hash) = v_hash then
    delete from public.igbase_login_tentativas where user_id = v_uid; return v_email;
  end if;
  insert into public.igbase_login_tentativas as t (user_id, falhas, desde) values (v_uid, 1, now())
  on conflict (user_id) do update
    set falhas = case when t.desde < now() - interval '15 minutes' then 1 else t.falhas + 1 end,
        desde  = case when t.desde < now() - interval '15 minutes' then now() else t.desde end;
  return null;
end; $$;
revoke execute on function public.email_para_login(text, text) from public;
grant execute on function public.email_para_login(text, text) to anon, authenticated;

-- Migração "fechar_email_por_username" (após a 1.10.104 no ar):
-- revoke execute on function public.email_por_username(text) from public, anon, authenticated;
-- Aplicado em 18/12/2026 depois do teste do Iogo ("deu certo"):
revoke execute on function public.email_por_username(text) from public, anon, authenticated;
