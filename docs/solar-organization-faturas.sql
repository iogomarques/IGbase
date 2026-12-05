-- Solar Organization: espaço privado para o PDF da fatura da Equatorial (autorizado pelo usuário em 04/12/2026).
-- O PDF importado fica guardado com a fatura do histórico e vai anexado no e-mail do cliente, também ao reenviar.
-- Rodar uma vez no Supabase: painel do projeto "IG Base" > SQL Editor > New query > colar > Run.
-- Pode rodar de novo sem problema (não duplica nada). Não mexe nas tabelas nem nos outros sistemas.
-- Regras: pasta privada; cada conta só lê, envia e apaga arquivos dentro da própria pasta (o nome da pasta é o id do usuário);
-- só PDF de até 20 MB (o mesmo limite da importação).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('solar-organization', 'solar-organization', false, 20971520, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "solar_organization_ler_proprio" on storage.objects;
drop policy if exists "solar_organization_enviar_proprio" on storage.objects;
drop policy if exists "solar_organization_alterar_proprio" on storage.objects;
drop policy if exists "solar_organization_apagar_proprio" on storage.objects;

create policy "solar_organization_ler_proprio" on storage.objects
  for select to authenticated
  using (bucket_id = 'solar-organization' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "solar_organization_enviar_proprio" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'solar-organization' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "solar_organization_alterar_proprio" on storage.objects
  for update to authenticated
  using (bucket_id = 'solar-organization' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'solar-organization' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "solar_organization_apagar_proprio" on storage.objects
  for delete to authenticated
  using (bucket_id = 'solar-organization' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Trava restritiva alinhada a docs/igbase-acessos.sql: conta desativada em igbase_acessos não acessa este bucket.
do $$
begin
  if to_regprocedure('public.igbase_acesso_ativo()') is not null then
    drop policy if exists "igbase_so_liberados_faturas" on storage.objects;
    create policy "igbase_so_liberados_faturas" on storage.objects as restrictive for all to authenticated
      using (bucket_id <> 'solar-organization' or public.igbase_acesso_ativo())
      with check (bucket_id <> 'solar-organization' or public.igbase_acesso_ativo());
  end if;
end $$;
