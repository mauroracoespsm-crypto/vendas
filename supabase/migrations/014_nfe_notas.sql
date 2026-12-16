-- 014: notas fiscais recebidas (Distribuição de DF-e) e manifestação de ciência.
-- nfe_estado: até onde já baixou (NSU) e quando pode consultar de novo (regra da SEFAZ: 1 h depois de "nada novo",
-- senão rejeição 656 e bloqueio). nfe_notas: uma linha por nota (chave de acesso).
-- Leitura: membros do PDV (pdv_ok) e admin. Escrita: só a função "nfe" (service_role) e nfe_marcar.
create table if not exists public.nfe_estado (
  id int primary key default 1 check (id = 1),
  ult_nsu bigint not null default 0,
  max_nsu bigint,
  ultima timestamptz,
  espera_ate timestamptz,
  cstat text,
  motivo text,
  ocupado_ate timestamptz,                        -- trava: uma busca por vez
  ciencia_auto boolean not null default false     -- ciência da operação automática (dono liga no app)
);
insert into public.nfe_estado (id) values (1) on conflict do nothing;

create table if not exists public.nfe_notas (
  chave text primary key check (chave ~ '^\d{44}$'),
  nsu bigint,
  emit_cnpj text,
  emit_nome text,
  numero int,
  serie int,
  emissao timestamptz,
  valor numeric(14, 2),
  situacao text not null default 'autorizada',   -- autorizada | cancelada | denegada
  completa boolean not null default false,        -- já tem o XML completo (procNFe)
  dados jsonb,                                    -- emitente, itens, parcelas (lidos do XML)
  xml text,
  ciencia_em timestamptz,
  ciencia_cstat text,
  ciencia_motivo text,
  lancada_em timestamptz,                         -- contas a pagar lançadas no app
  entrada_em timestamptz,                         -- entrada no estoque feita no app
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists nfe_notas_emissao on public.nfe_notas (emissao desc);

alter table public.nfe_estado enable row level security;
alter table public.nfe_notas enable row level security;
drop policy if exists nfe_estado_ler on public.nfe_estado;
create policy nfe_estado_ler on public.nfe_estado for select to authenticated using (public.pdv_ok() or public.is_admin());
drop policy if exists nfe_notas_ler on public.nfe_notas;
create policy nfe_notas_ler on public.nfe_notas for select to authenticated using (public.pdv_ok() or public.is_admin());
revoke insert, update, delete, truncate on public.nfe_estado, public.nfe_notas from anon, authenticated;

-- o app marca "contas lançadas" / "entrada feita" (ou desmarca)
create or replace function public.nfe_marcar(p_chave text, p_campo text, p_valor boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.pdv_ok() or public.is_admin()) then raise exception 'acesso negado'; end if;
  if p_campo = 'lancada' then
    update public.nfe_notas set lancada_em = case when p_valor then now() end, atualizado_em = now() where chave = p_chave;
  elsif p_campo = 'entrada' then
    update public.nfe_notas set entrada_em = case when p_valor then now() end, atualizado_em = now() where chave = p_chave;
  else raise exception 'campo'; end if;
end $$;
revoke all on function public.nfe_marcar(text, text, boolean) from public, anon;
grant execute on function public.nfe_marcar(text, text, boolean) to authenticated;

-- SOAP com a SEFAZ pelo banco (troca a nfe_dist da 013): 'dist' = Distribuição DF-e, 'evento' = Recepção de Evento (ciência).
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
    url := 'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx';
    act := 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento';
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
drop function if exists public.nfe_dist(text);
