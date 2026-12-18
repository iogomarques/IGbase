-- IG Base 1.10.103 — REGISTRO do que foi aplicado em 18/12/2026 (migração "logos_documento_e_ajustes_revisao"),
-- autorizado pelo Iogo. Não é receita para recriar o banco.
create table if not exists public.logos_documento (
  user_id uuid not null references auth.users(id) on delete cascade,
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  data text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, hash)
);
alter table public.logos_documento enable row level security;
create policy select_proprias_logos on public.logos_documento for select to authenticated using ((select auth.uid()) = user_id);
create policy insert_proprias_logos on public.logos_documento for insert to authenticated with check ((select auth.uid()) = user_id);
create policy igbase_so_liberados on public.logos_documento as restrictive for all to authenticated
  using (public.igbase_acesso_ativo()) with check (public.igbase_acesso_ativo());
revoke all on public.logos_documento from anon;

-- Revisão S3
revoke execute on function public.igbase_bloquear_cadastro() from public, anon;
revoke execute on function public.igbase_acesso_ativo() from public, anon;
revoke execute on function public.igbase_eh_admin() from public, anon;
grant execute on function public.igbase_acesso_ativo() to authenticated;
grant execute on function public.igbase_eh_admin() to authenticated;

-- Revisão M1: as 19 políticas de clientes, configuracoes_documento, orcamentos, perfis_faturamento e perfis_usuario
-- passaram de "auth.uid() = user_id" para "(select auth.uid()) = user_id" (alter policy, mesma regra).
