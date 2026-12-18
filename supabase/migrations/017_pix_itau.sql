-- 017: Pix automático pela API Pix do Itaú (conta PJ da loja).
-- Cada pedido pago com Pix ganha uma cobrança própria (QR code dinâmico com o valor exato). Quando o Pix cai,
-- o banco marca o pedido como pago sozinho (confirm_payment, "Pix automático"), por 3 caminhos:
--   1) o site do cliente pergunta a cada poucos segundos enquanto a tela do Pix está aberta;
--   2) o Itaú avisa (webhook) a função "pix";
--   3) uma tarefa do banco (pg_cron) confere a cada minuto as cobranças em aberto.
-- Nenhum caminho confia no aviso em si: sempre pergunta ao Itaú (GET /cob/{txid}) e confere o valor.
-- Credenciais (client_id, client_secret, certificado e chave) ficam no Vault, cifradas. Só service_role usa.
-- A conversa com o Itaú (mTLS) é feita pela extensão http (curl/OpenSSL), como na NF-e (migrations 012/013).

-- ===== tabelas (sem acesso pelo navegador: RLS ligada e nenhuma política) =====
create table if not exists public.pix_cobs (
  txid text primary key,
  n bigint not null references public.orders(n) on delete cascade,
  valor numeric(10,2) not null,
  emv text not null,                       -- "Pix Copia e Cola" (o QR code é desenhado com ele)
  status text not null default 'ativa',    -- ativa | paga | expirada | erro
  criado timestamptz not null default now(),
  expira timestamptz not null,
  checado timestamptz,
  pago_em timestamptz,
  e2e text,                                -- identificador do Pix recebido (endToEndId)
  recebido numeric(10,2)
);
create index if not exists pix_cobs_n_idx on public.pix_cobs (n);
create index if not exists pix_cobs_ativas_idx on public.pix_cobs (criado) where status = 'ativa';
alter table public.pix_cobs enable row level security;

create table if not exists public.pix_estado (
  id int primary key default 1 check (id = 1),
  token text, token_exp timestamptz,
  wh_key text not null default encode(extensions.gen_random_bytes(18), 'hex'),  -- parte secreta do endereço do webhook
  testado timestamptz, ultimo_erro text
);
insert into public.pix_estado (id) values (1) on conflict do nothing;
alter table public.pix_estado enable row level security;
revoke all on public.pix_cobs, public.pix_estado from public, anon, authenticated;

-- ===== credenciais no Vault =====
-- p: {client_id, client_secret, cert (PEM), key (PEM), chave (chave Pix da loja), token_url, api_url}
-- campos vazios/ausentes mantêm o que já estava guardado
create or replace function public.pix_cfg_salvar(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare k text; i uuid; v text;
begin
  foreach k in array array['client_id', 'client_secret', 'cert', 'key', 'chave', 'token_url', 'api_url'] loop
    v := nullif(trim(coalesce(p->>k, '')), '');
    if v is null then continue; end if;
    if length(v) > 20000 then raise exception 'grande_demais'; end if;
    select id into i from vault.secrets where name = 'pix_itau_' || k;
    if i is null then perform vault.create_secret(v, 'pix_itau_' || k, 'Pix Itaú: ' || k);
    else perform vault.update_secret(i, v); end if;
  end loop;
  update public.pix_estado set token = null, token_exp = null, testado = null where id = 1;
end $$;

create or replace function public.pix_cfg(k text) returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'pix_itau_' || k;
$$;

-- o que o painel pode ver: o que está guardado (sem mostrar segredos) e a chave Pix
create or replace function public.pix_cfg_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e record;
begin
  select * into e from public.pix_estado where id = 1;
  return jsonb_build_object(
    'client_id', public.pix_cfg('client_id') is not null,
    'client_secret', public.pix_cfg('client_secret') is not null,
    'cert', public.pix_cfg('cert') is not null,
    'key', public.pix_cfg('key') is not null,
    'chave', public.pix_cfg('chave'),
    'api_url', coalesce(public.pix_cfg('api_url'), 'https://secure.api.itau/pix_recebimentos/v2'),
    'testado', e.testado, 'ultimo_erro', e.ultimo_erro, 'wh_key', e.wh_key);
end $$;

create or replace function public.pix_cfg_apagar() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where name like 'pix\_itau\_%';
  update public.pix_estado set token = null, token_exp = null, testado = null where id = 1;
  update public.settings set data = data || '{"pixAuto": false}'::jsonb where id = 1;
end $$;

-- ===== chamada ao Itaú com o certificado (mTLS) =====
-- devolve {http, body (jsonb ou texto)} ou {erro}
create or replace function public.pix_http(p_method text, p_url text, p_body text, p_ctype text, p_bearer text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_cert text := public.pix_cfg('cert'); v_key text := public.pix_cfg('key'); r extensions.http_response; h extensions.http_header[] := '{}';
begin
  if v_cert is null or v_key is null then return jsonb_build_object('erro', 'sem_certificado'); end if;
  if p_url !~ '^https://[a-z0-9.-]+\.(itau|itau\.com\.br)(/|$)' then return jsonb_build_object('erro', 'url'); end if;
  if p_bearer is not null then h := array[extensions.http_header('Authorization', 'Bearer ' || p_bearer)]; end if;
  perform extensions.http_reset_curlopt();
  perform extensions.http_set_curlopt('CURLOPT_SSLCERT_BLOB', v_cert);
  perform extensions.http_set_curlopt('CURLOPT_SSLKEY_BLOB', v_key);
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '20');
  begin
    r := extensions.http((p_method, p_url, h, p_ctype, p_body)::extensions.http_request);
  exception when others then
    perform extensions.http_reset_curlopt();
    return jsonb_build_object('erro', left(sqlerrm, 300));
  end;
  perform extensions.http_reset_curlopt();
  begin
    return jsonb_build_object('http', r.status, 'body', r.content::jsonb);
  exception when others then
    return jsonb_build_object('http', r.status, 'body', to_jsonb(left(coalesce(r.content, ''), 500)));
  end;
end $$;

-- token de acesso (vale poucos minutos; fica guardado até perto de vencer). null = falhou (motivo em pix_estado.ultimo_erro)
create or replace function public.pix_token() returns text
language plpgsql security definer set search_path = '' as $$
declare e record; r jsonb; tok text;
begin
  select * into e from public.pix_estado where id = 1 for update;
  if e.token is not null and e.token_exp > now() + interval '30 seconds' then return e.token; end if;
  if public.pix_cfg('client_id') is null or public.pix_cfg('client_secret') is null then return null; end if;
  r := public.pix_http('POST', coalesce(public.pix_cfg('token_url'), 'https://sts.itau.com.br/api/oauth/token'),
    'grant_type=client_credentials&client_id=' || extensions.urlencode(public.pix_cfg('client_id')) ||
    '&client_secret=' || extensions.urlencode(public.pix_cfg('client_secret')),
    'application/x-www-form-urlencoded', null);
  tok := r->'body'->>'access_token';
  if tok is null then
    update public.pix_estado set ultimo_erro = left('token: ' || coalesce(r->>'erro', (r->>'http') || ' ' || (r->>'body')), 300) where id = 1;
    return null;
  end if;
  update public.pix_estado set token = tok,
    token_exp = now() + make_interval(secs => greatest(coalesce((r->'body'->>'expires_in')::int, 300), 60)), ultimo_erro = null where id = 1;
  return tok;
end $$;

create or replace function public.pix_api(p_method text, p_path text, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if public.pix_token() is null then return jsonb_build_object('erro', 'token'); end if;
  r := public.pix_http(p_method, rtrim(coalesce(public.pix_cfg('api_url'), 'https://secure.api.itau/pix_recebimentos/v2'), '/') || p_path,
    case when p_body is null then null else p_body::text end, 'application/json', public.pix_token());
  if (r->>'http')::int = 401 then  -- token vencido antes da hora: pega outro e tenta uma vez
    update public.pix_estado set token = null where id = 1;
    r := public.pix_http(p_method, rtrim(coalesce(public.pix_cfg('api_url'), 'https://secure.api.itau/pix_recebimentos/v2'), '/') || p_path,
      case when p_body is null then null else p_body::text end, 'application/json', public.pix_token());
  end if;
  return r;
end $$;

-- ===== confirm_payment também aceita a própria loja (service_role) =====
-- Antes só admin logado confirmava. O Pix automático confirma pelo servidor, com o nome "Pix automático".
do $$
declare d text;
begin
  d := pg_get_functiondef('public.confirm_payment(bigint, numeric, text)'::regprocedure);
  if position('if not public.is_admin() then raise exception ''sem_permissao''; end if;' in d) = 0 then
    if position('service_role' in d) > 0 then return; end if;  -- já trocado
    raise exception 'confirm_payment mudou: revise a migration 017';
  end if;
  d := replace(d, 'if not public.is_admin() then raise exception ''sem_permissao''; end if;',
    'if not (public.is_admin() or coalesce(auth.jwt()->>''role'', '''') = ''service_role'') then raise exception ''sem_permissao''; end if;');
  execute d;
end $$;

-- ===== cobrança de um pedido =====
-- p_token: código do aparelho do cliente; p_uid: conta logada (opcional). Devolve a cobrança aberta (reusa se ainda vale).
create or replace function public.pix_criar(p_n bigint, p_token text, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o record; c record; tx text; r jsonb; emv text; total numeric; chave text := public.pix_cfg('chave');
begin
  select n, dev, user_id, data into o from public.orders where n = p_n for update;
  if o.n is null or not ((case when length(coalesce(p_token, '')) >= 24 then o.dev = public.dev_hash(p_token) else false end) or (p_uid is not null and o.user_id = p_uid)) then
    return jsonb_build_object('error', 'Pedido não encontrado.');
  end if;
  if coalesce((select data->>'pixAuto' from public.settings where id = 1), 'false') <> 'true' or chave is null then
    return jsonb_build_object('error', 'O Pix pelo site está desligado. Pague na entrega ou chame a loja no WhatsApp.');
  end if;
  if o.data->>'paySt' = 'pago' then return jsonb_build_object('paid', true); end if;
  if o.data->>'status' = 'cancelado' or o.data->>'paySt' <> 'aguardando' then return jsonb_build_object('error', 'Este pedido está cancelado.'); end if;
  if o.data->>'pay' <> 'Pix' then return jsonb_build_object('error', 'Este pedido não é para pagar com Pix.'); end if;
  total := round((o.data->>'total')::numeric, 2);
  if total is null or total <= 0 then return jsonb_build_object('error', 'Pedido sem valor.'); end if;
  select * into c from public.pix_cobs where n = p_n and status = 'ativa' and valor = total and expira > now() + interval '2 minutes' order by criado desc limit 1;
  if found then return jsonb_build_object('txid', c.txid, 'emv', c.emv, 'valor', c.valor, 'expira', c.expira); end if;
  if (select count(*) from public.pix_cobs where n = p_n) >= 10 then return jsonb_build_object('error', 'Muitas tentativas. Chame a loja no WhatsApp.'); end if;
  tx := 'MR' || lpad(p_n::text, 8, '0') || substr(md5(extensions.gen_random_uuid()::text), 1, 20);
  r := public.pix_api('PUT', '/cob/' || tx, jsonb_build_object(
    'calendario', jsonb_build_object('expiracao', 3600),
    'valor', jsonb_build_object('original', to_char(total, 'FM9999990.00')),
    'chave', chave,
    'solicitacaoPagador', 'Pedido nº ' || lpad(p_n::text, 4, '0') || ' - Mauro Rações'));
  emv := coalesce(r->'body'->>'pixCopiaECola', r->'body'->>'emv');
  if coalesce((r->>'http')::int, 0) not between 200 and 299 or emv is null then
    update public.pix_estado set ultimo_erro = left('cob: ' || coalesce(r->>'erro', (r->>'http') || ' ' || (r->>'body')), 300) where id = 1;
    return jsonb_build_object('error', 'Não foi possível gerar o Pix agora. Tente de novo em instantes.');
  end if;
  insert into public.pix_cobs (txid, n, valor, emv, expira) values (tx, p_n, total, emv, now() + interval '3600 seconds');
  update public.orders set data = data || jsonb_build_object('pixTx', tx) where n = p_n;
  return jsonb_build_object('txid', tx, 'emv', emv, 'valor', total, 'expira', now() + interval '3600 seconds');
end $$;

-- pergunta ao Itaú se a cobrança foi paga; se foi, marca o pedido. Devolve {status, paid}.
create or replace function public.pix_conferir(p_txid text, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c record; r jsonb; st text; soma numeric; v_e2e text; res jsonb; o jsonb; nowt text := public.iso_now();
begin
  select * into c from public.pix_cobs where txid = p_txid for update;
  if not found then return jsonb_build_object('status', 'nao_existe'); end if;
  if c.status <> 'ativa' then return jsonb_build_object('status', c.status, 'paid', c.status = 'paga'); end if;
  if not p_force and c.checado > now() - interval '4 seconds' then return jsonb_build_object('status', 'ativa', 'paid', false); end if;
  update public.pix_cobs set checado = now() where txid = p_txid;
  r := public.pix_api('GET', '/cob/' || p_txid, null);
  if coalesce((r->>'http')::int, 0) <> 200 then return jsonb_build_object('status', 'ativa', 'paid', false, 'falha', true); end if;
  st := r->'body'->>'status';
  if st = 'CONCLUIDA' then
    select coalesce(sum((x->>'valor')::numeric), 0), min(x->>'endToEndId') into soma, v_e2e from jsonb_array_elements(coalesce(r->'body'->'pix', '[]'::jsonb)) x;
    if soma + 0.001 < c.valor then return jsonb_build_object('status', 'ativa', 'paid', false); end if;
    update public.pix_cobs set status = 'paga', pago_em = now(), e2e = v_e2e, recebido = soma where txid = p_txid;
    -- registra o Pix no pedido mesmo se a baixa de estoque falhar (o dinheiro já entrou)
    update public.orders set data = jsonb_set(data || jsonb_build_object('pixPago', jsonb_build_object('at', nowt, 'valor', soma, 'e2e', v_e2e, 'txid', p_txid)),
      '{hist}', coalesce(data->'hist', '[]'::jsonb) || jsonb_build_object('s', 'pix', 'at', nowt, 'by', 'Pix automático', 'amount', soma, 'note', 'Pix recebido no Itaú'))
      where n = c.n returning data into o;
    if o->>'paySt' = 'aguardando' and o->>'status' <> 'cancelado' then
      perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
      res := public.confirm_payment(c.n, soma, 'Pix automático');
    end if;
    return jsonb_build_object('status', 'paga', 'paid', true, 'n', c.n, 'confirm', res);
  elsif st like 'REMOVIDA%' then
    update public.pix_cobs set status = 'expirada' where txid = p_txid;
    return jsonb_build_object('status', 'expirada', 'paid', false);
  end if;
  return jsonb_build_object('status', 'ativa', 'paid', false);
end $$;

-- o site do cliente pergunta pelo número do pedido (só o dono do pedido)
create or replace function public.pix_conferir_pedido(p_n bigint, p_token text, p_uid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o record; c record; r jsonb;
begin
  select n, dev, user_id, data into o from public.orders where n = p_n;
  if o.n is null or not ((case when length(coalesce(p_token, '')) >= 24 then o.dev = public.dev_hash(p_token) else false end) or (p_uid is not null and o.user_id = p_uid)) then
    return jsonb_build_object('error', 'Pedido não encontrado.');
  end if;
  if o.data->>'paySt' = 'pago' then return jsonb_build_object('paid', true, 'order', o.data); end if;
  for c in select txid from public.pix_cobs where n = p_n and status = 'ativa' order by criado desc limit 3 loop
    r := public.pix_conferir(c.txid);
    if (r->>'paid')::boolean then return jsonb_build_object('paid', true, 'order', (select data from public.orders where n = p_n)); end if;
  end loop;
  return jsonb_build_object('paid', false);
end $$;

-- tarefa de cada minuto: confere as cobranças em aberto (até 3 h) e dá como vencidas as antigas
create or replace function public.pix_varrer() returns int
language plpgsql security definer set search_path = '' as $$
declare c record; k int := 0;
begin
  if not exists (select 1 from public.pix_cobs where status = 'ativa') then return 0; end if;
  for c in select txid from public.pix_cobs where status = 'ativa' and criado > now() - interval '3 hours'
           and (checado is null or checado < now() - interval '50 seconds') order by criado desc limit 20 loop
    begin perform public.pix_conferir(c.txid); k := k + 1;
    exception when others then update public.pix_estado set ultimo_erro = left('varrer: ' || sqlerrm, 300) where id = 1; end;
  end loop;
  update public.pix_cobs set status = 'expirada' where status = 'ativa' and criado <= now() - interval '3 hours';
  return k;
end $$;

-- permissões: nada disso é chamado pelo navegador; só a função "pix" (service_role) e o pg_cron
do $$
declare f text;
begin
  foreach f in array array['public.pix_cfg_salvar(jsonb)', 'public.pix_cfg(text)', 'public.pix_cfg_status()', 'public.pix_cfg_apagar()',
    'public.pix_http(text, text, text, text, text)', 'public.pix_token()', 'public.pix_api(text, text, jsonb)',
    'public.pix_criar(bigint, text, uuid)', 'public.pix_conferir(text, boolean)', 'public.pix_conferir_pedido(bigint, text, uuid)', 'public.pix_varrer()'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
    execute 'grant execute on function ' || f || ' to service_role';
  end loop;
end $$;

-- tarefa de cada minuto
create extension if not exists pg_cron;
select cron.schedule('pix-varrer', '* * * * *', 'select public.pix_varrer()');
