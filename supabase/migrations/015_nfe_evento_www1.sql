-- 015: ciência pelo endereço www1 do Ambiente Nacional. O www.nfe.fazenda.gov.br usa certificado de servidor
-- da cadeia ICP-Brasil, que o banco não reconhece ("unable to get local issuer certificate"); o www1 tem o mesmo
-- serviço (conferido pelo WSDL) com certificado que o banco confere. A ação SOAP certa é nfeRecepcaoEventoNF.
create or replace function public.nfe_soap(p_servico text, p_corpo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_cert text; v_key text; r extensions.http_response; env text; url text; act text;
begin
  select decrypted_secret into v_cert from vault.decrypted_secrets where name = 'nfe_cert_pem';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'nfe_key_pem';
  if v_cert is null or v_key is null then return jsonb_build_object('erro', 'sem_pem'); end if;
  if p_servico = 'dist' then
    if p_corpo !~ '^<distDFeInt ' or length(p_corpo) > 4000 then return jsonb_build_object('erro', 'corpo'); end if;
    url := 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx';
    act := 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse';
    env := '<nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg>' || p_corpo || '</nfeDadosMsg></nfeDistDFeInteresse>';
  elsif p_servico = 'evento' then
    if p_corpo !~ '^<envEvento ' or length(p_corpo) > 200000 then return jsonb_build_object('erro', 'corpo'); end if;
    url := 'https://www1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx';
    act := 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEventoNF';
    env := '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">' || p_corpo || '</nfeDadosMsg>';
  else
    return jsonb_build_object('erro', 'servico');
  end if;
  env := '<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>' || env || '</soap12:Body></soap12:Envelope>';
  perform extensions.http_reset_curlopt();
  perform extensions.http_set_curlopt('CURLOPT_SSLCERT_BLOB', v_cert);
  perform extensions.http_set_curlopt('CURLOPT_SSLKEY_BLOB', v_key);
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '40');
  begin
    r := extensions.http_post(url, env, 'application/soap+xml; charset=utf-8; action="' || act || '"');
  exception when others then
    perform extensions.http_reset_curlopt();
    return jsonb_build_object('erro', left(sqlerrm, 300));
  end;
  perform extensions.http_reset_curlopt();
  return jsonb_build_object('http', r.status, 'xml', r.content);
end $$;
revoke all on function public.nfe_soap(text, text) from public, anon, authenticated;
grant execute on function public.nfe_soap(text, text) to service_role;
