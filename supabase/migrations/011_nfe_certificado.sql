-- 011: certificado digital A1 da loja (para baixar as NF-e dos fornecedores na SEFAZ).
-- O arquivo .pfx e a senha ficam no Vault do Supabase (cifrados). Só a função "nfe" (service_role)
-- consegue gravar e ler. Navegador, chave pública e usuários logados NÃO têm acesso.
create or replace function public.nfe_cert_salvar(p_pfx text, p_senha text) returns void
language plpgsql security definer set search_path = '' as $$
declare i uuid;
begin
  select id into i from vault.secrets where name = 'nfe_cert_pfx';
  if i is null then perform vault.create_secret(p_pfx, 'nfe_cert_pfx', 'Certificado A1 da loja (.pfx em base64)');
  else perform vault.update_secret(i, p_pfx); end if;
  select id into i from vault.secrets where name = 'nfe_cert_senha';
  if i is null then perform vault.create_secret(p_senha, 'nfe_cert_senha', 'Senha do certificado A1 da loja');
  else perform vault.update_secret(i, p_senha); end if;
end $$;

create or replace function public.nfe_cert_ler() returns table (pfx text, senha text)
language sql stable security definer set search_path = '' as $$
  select (select decrypted_secret from vault.decrypted_secrets where name = 'nfe_cert_pfx'),
         (select decrypted_secret from vault.decrypted_secrets where name = 'nfe_cert_senha');
$$;

create or replace function public.nfe_cert_apagar() returns void
language sql security definer set search_path = '' as $$
  delete from vault.secrets where name in ('nfe_cert_pfx', 'nfe_cert_senha');
$$;

revoke all on function public.nfe_cert_salvar(text, text) from public, anon, authenticated;
revoke all on function public.nfe_cert_ler() from public, anon, authenticated;
revoke all on function public.nfe_cert_apagar() from public, anon, authenticated;
grant execute on function public.nfe_cert_salvar(text, text) to service_role;
grant execute on function public.nfe_cert_ler() to service_role;
grant execute on function public.nfe_cert_apagar() to service_role;
