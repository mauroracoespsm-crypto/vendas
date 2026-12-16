-- 013: consulta à Distribuição de DF-e feita PELO BANCO (extensão http, IP do Brasil, OpenSSL com renegociação).
-- A função "nfe" converte o .pfx para PEM (certificado + chave) e guarda no Vault; nfe_dist usa esse PEM.
-- Só service_role executa. As opções do curl são limpas antes e depois de cada chamada.
create or replace function public.nfe_pem_salvar(p_cert text, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare i uuid;
begin
  select id into i from vault.secrets where name = 'nfe_cert_pem';
  if i is null then perform vault.create_secret(p_cert, 'nfe_cert_pem', 'Certificado A1 da loja (PEM, cadeia)');
  else perform vault.update_secret(i, p_cert); end if;
  select id into i from vault.secrets where name = 'nfe_key_pem';
  if i is null then perform vault.create_secret(p_key, 'nfe_key_pem', 'Chave do certificado A1 da loja (PEM)');
  else perform vault.update_secret(i, p_key); end if;
end $$;

create or replace function public.nfe_pem_existe() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) = 2 from vault.secrets where name in ('nfe_cert_pem', 'nfe_key_pem');
$$;

create or replace function public.nfe_cert_apagar() returns void
language sql security definer set search_path = '' as $$
  delete from vault.secrets where name in ('nfe_cert_pfx', 'nfe_cert_senha', 'nfe_cert_pem', 'nfe_key_pem');
$$;

-- p_corpo: o XML distDFeInt (montado pela função nfe). Devolve status HTTP e o XML de resposta.
create or replace function public.nfe_dist(p_corpo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_cert text; v_key text; r extensions.http_response; env text;
begin
  select decrypted_secret into v_cert from vault.decrypted_secrets where name = 'nfe_cert_pem';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'nfe_key_pem';
  if v_cert is null or v_key is null then return jsonb_build_object('erro', 'sem_pem'); end if;
  if p_corpo !~ '^<distDFeInt ' or length(p_corpo) > 4000 then return jsonb_build_object('erro', 'corpo'); end if;
  env := '<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg>'
      || p_corpo || '</nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>';
  perform extensions.http_reset_curlopt();
  perform extensions.http_set_curlopt('CURLOPT_SSLCERT_BLOB', v_cert);
  perform extensions.http_set_curlopt('CURLOPT_SSLKEY_BLOB', v_key);
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '30');
  begin
    r := extensions.http_post('https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx', env,
      'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"');
  exception when others then
    perform extensions.http_reset_curlopt();
    return jsonb_build_object('erro', left(sqlerrm, 300));
  end;
  perform extensions.http_reset_curlopt();
  return jsonb_build_object('http', r.status, 'xml', r.content);
end $$;

revoke all on function public.nfe_pem_salvar(text, text) from public, anon, authenticated;
revoke all on function public.nfe_pem_existe() from public, anon, authenticated;
revoke all on function public.nfe_cert_apagar() from public, anon, authenticated;
revoke all on function public.nfe_dist(text) from public, anon, authenticated;
grant execute on function public.nfe_pem_salvar(text, text) to service_role;
grant execute on function public.nfe_pem_existe() to service_role;
grant execute on function public.nfe_cert_apagar() to service_role;
grant execute on function public.nfe_dist(text) to service_role;
