-- ===== auxiliares =====
create or replace function public.dev_hash(p_token text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_token is null or length(p_token) < 24 then raise exception 'aparelho_invalido'; end if;
  return encode(extensions.digest(p_token, 'sha256'), 'hex');
end $$;

create or replace function public.bf_active(cfg jsonb) returns boolean
language plpgsql stable set search_path = '' as $$
declare a timestamptz; b timestamptz;
begin
  if not coalesce((cfg->>'bfOn')::boolean, false) then return false; end if;
  begin
    a := (cfg->>'bfIni')::timestamp at time zone 'America/Sao_Paulo';
    b := (cfg->>'bfFim')::timestamp at time zone 'America/Sao_Paulo';
  exception when others then return false; end;
  return now() between a and b;
end $$;

create or replace function public.num(j jsonb, k text, d numeric default null) returns numeric
language sql immutable set search_path = '' as $$
  select case when j ? k and jsonb_typeof(j->k) = 'number' then (j->>k)::numeric else d end;
$$;

-- estoque reservado por pedidos ainda não pagos
create or replace function public.reserved_units(p_pid text, p_granel boolean, p_label text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when p_granel then (i->>'kg')::numeric else (i->>'qty')::numeric end), 0)
  from public.orders o, jsonb_array_elements(o.data->'items') i
  where o.data->>'status' <> 'cancelado'
    and not coalesce((o.data->>'stockDone')::boolean, false)
    and i->>'pid' = p_pid
    and (case when p_granel then i ? 'kg' else (not i ? 'kg') and i->>'label' = p_label end);
$$;

-- posição da variação de um item dentro do produto
create or replace function public.item_var_index(pdata jsonb, item jsonb) returns int
language plpgsql immutable set search_path = '' as $$
declare k int; v jsonb;
begin
  for k in 0 .. coalesce(jsonb_array_length(pdata->'vars'), 0) - 1 loop
    v := pdata->'vars'->k;
    if item ? 'kg' then
      if coalesce((v->>'granel')::boolean, false) then return k; end if;
    elsif not coalesce((v->>'granel')::boolean, false) and v->>'label' = item->>'label' then return k;
    end if;
  end loop;
  return null;
end $$;

create or replace function public.next_after(p_cycle text, p_freq int) returns text
language plpgsql stable set search_path = '' as $$
begin
  if p_cycle::timestamptz + make_interval(days => p_freq) < now() then return public.add_days_iso(now(), p_freq); end if;
  return public.add_days_iso(p_cycle::timestamptz, p_freq);
end $$;

create or replace function public.add_days_iso(p_base timestamptz, p_days int) returns text
language sql stable set search_path = '' as $$
  select to_char((((p_base at time zone 'America/Sao_Paulo')::date + p_days) + time '12:00') at time zone 'America/Sao_Paulo' at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

create or replace function public.iso_now() returns text
language sql stable set search_path = '' as $$ select to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); $$;

-- ===== CRIAR PEDIDO (chamado só pelo servidor, pela função "pedido") =====
-- O servidor recalcula tudo: preço, Black Friday, estoque, desconto da programada, frete e parcelas.
create or replace function public.place_order(p_token text, p jsonb, p_km numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg jsonb; v_dev text; bf boolean; it jsonb; prow jsonb; v jsonb; vi int; qty numeric; step numeric;
  price numeric; unit numeric; items jsonb := '[]'::jsonb; sub numeric := 0; big boolean := false;
  kgl numeric; stock numeric; free numeric; need jsonb := '{}'::jsonb; key text;
  mode text := coalesce(p->>'mode', 'entrega'); fee numeric := 0; far boolean := false; reason text := null;
  disc numeric := 0; pct numeric := 0; base numeric := 0; extra numeric := 0; pg record; left_q jsonb := '{}'::jsonb;
  pq numeric; elig numeric; total numeric; parc int := 1; maxp int; troco numeric; v_n bigint; o jsonb; nowt text := public.iso_now();
  cust jsonb; prog_id text := null; cycle text := null; dup jsonb; newprog jsonb; d jsonb; pdose int;
begin
  perform pg_advisory_xact_lock(4242);   -- um pedido de cada vez (evita vender o mesmo estoque duas vezes)
  v_dev := public.dev_hash(p_token);
  select data into cfg from public.settings where id = 1;
  bf := public.bf_active(cfg);
  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 then return jsonb_build_object('error', 'Carrinho vazio.'); end if;
  if jsonb_array_length(p->'items') > 60 then return jsonb_build_object('error', 'Pedido grande demais.'); end if;
  if mode not in ('entrega', 'retirada') then return jsonb_build_object('error', 'Forma de entrega inválida.'); end if;
  if mode = 'retirada' and cfg->>'retirada' = 'false' then return jsonb_build_object('error', 'Retirada na loja desativada.'); end if;
  if coalesce(p->>'pay', '') not in ('Pix', 'Cartão na entrega', 'Dinheiro', 'Cartão na retirada', 'Cartão') then return jsonb_build_object('error', 'Forma de pagamento inválida.'); end if;
  cust := jsonb_build_object('fone', regexp_replace(coalesce(p->'cust'->>'fone', ''), '\D', '', 'g'), 'nome', left(trim(coalesce(p->'cust'->>'nome', '')), 60));
  if length(cust->>'fone') < 10 or cust->>'nome' = '' then return jsonb_build_object('error', 'Informe telefone e nome.'); end if;
  if mode = 'entrega' then
    if trim(coalesce(p->'cust'->>'end', '')) = '' or trim(coalesce(p->'cust'->>'bairro', '')) = '' then return jsonb_build_object('error', 'Informe o endereço.'); end if;
    cust := cust || jsonb_build_object('end', left(p->'cust'->>'end', 120), 'bairro', left(p->'cust'->>'bairro', 60), 'comp', left(coalesce(p->'cust'->>'comp', ''), 60), 'ref', left(coalesce(p->'cust'->>'ref', ''), 80));
  end if;

  -- compra programada (reposição): só a do próprio aparelho, ativa, um pedido por ciclo
  if p ? 'progId' and p->>'progId' is not null then
    select * into pg from public.programs where id = p->>'progId' and programs.dev = v_dev for update;
    if not found or pg.data->>'status' = 'cancelada' then return jsonb_build_object('error', 'Essa compra programada foi cancelada.'); end if;
    select o2.data into dup from public.orders o2 where o2.data->>'prog' = pg.id and o2.data->>'cycle' = pg.data->>'next'
      and o2.data->>'status' <> 'cancelado' and o2.data->>'paySt' = 'aguardando' limit 1;
    if dup is not null then return jsonb_build_object('dup', dup); end if;
    prog_id := pg.id; cycle := pg.data->>'next';
    pct := greatest(coalesce(public.num(cfg, 'progDesc', 0), 0), 0);
    for it in select * from jsonb_array_elements(pg.data->'items') loop
      key := (it->>'pid') || '|' || (it->>'vi');
      left_q := jsonb_set(left_q, array[key], to_jsonb(coalesce((left_q->>key)::numeric, 0) + (it->>'qty')::numeric));
    end loop;
  end if;

  for it in select * from jsonb_array_elements(p->'items') loop
    select data into prow from public.products where id = it->>'pid';
    if prow is null or not coalesce((prow->>'active')::boolean, true) then return jsonb_build_object('error', 'Um produto do carrinho não está mais à venda.'); end if;
    vi := (it->>'vi')::int; v := prow->'vars'->vi;
    if v is null then return jsonb_build_object('error', 'Um tamanho do carrinho não existe mais: ' || (prow->>'name')); end if;
    qty := (it->>'qty')::numeric;
    if qty is null or qty <= 0 or qty <> trunc(qty) or qty > 500 then return jsonb_build_object('error', 'Quantidade inválida.'); end if;
    step := case when coalesce((v->>'granel')::boolean, false) then coalesce(public.num(v, 'passo', 0.5), 0.5) else 1 end;
    price := case when bf and public.num(v, 'bf') > 0 and public.num(v, 'bf') < public.num(v, 'price') then public.num(v, 'bf') else public.num(v, 'price') end;
    unit := round(price * step, 2);
    -- estoque livre (físico menos reservado por pedidos ainda não pagos)
    stock := public.num(v, 'stock');
    if stock is not null then
      key := (it->>'pid') || '|' || case when coalesce((v->>'granel')::boolean, false) then 'G' else v->>'label' end;
      need := jsonb_set(need, array[key], to_jsonb(coalesce((need->>key)::numeric, 0) + qty * step));
      free := stock - public.reserved_units(it->>'pid', coalesce((v->>'granel')::boolean, false), v->>'label');
      if (need->>key)::numeric > free + 0.0001 then
        return jsonb_build_object('error', 'Estoque insuficiente: ' || (prow->>'name') || ' (' || (v->>'label') || '). Disponível: ' || greatest(free, 0)::text);
      end if;
    end if;
    -- desconto só nos itens/quantidades programados
    elig := null;
    if prog_id is not null then
      key := (it->>'pid') || '|' || vi;
      pq := coalesce((left_q->>key)::numeric, 0); elig := least(qty, pq);
      if elig > 0 then left_q := jsonb_set(left_q, array[key], to_jsonb(pq - elig)); end if;
      base := base + round(unit * elig, 2); extra := extra + round(unit * (qty - elig), 2);
    end if;
    sub := sub + round(unit * qty, 2);
    -- saco de 10 kg ou mais (frete grátis até o raio)
    if not coalesce((v->>'granel')::boolean, false) then
      kgl := nullif(replace(substring(v->>'label' from '(\d+(?:[.,]\d+)?)\s*[kK][gG]'), ',', '.'), '')::numeric;
      if prow->>'frete' = 'sim' or (coalesce(prow->>'frete', 'auto') = 'auto' and prow->>'cat' = 'racoes' and coalesce(kgl, 0) >= 10) then big := true; end if;
    end if;
    items := items || jsonb_strip_nulls(jsonb_build_object('pid', it->>'pid', 'vi', vi, 'name', prow->>'name', 'label', v->>'label', 'price', unit,
      'old', case when price < public.num(v, 'price') then public.num(v, 'price') end, 'qty', qty,
      'kg', case when coalesce((v->>'granel')::boolean, false) then round(qty * step, 3) end, 'perKg', case when coalesce((v->>'granel')::boolean, false) then price end, 'progQty', elig));
  end loop;

  sub := round(sub, 2);
  if public.num(cfg, 'min') > 0 and sub < public.num(cfg, 'min') then return jsonb_build_object('error', 'Pedido mínimo de R$ ' || to_char(public.num(cfg, 'min'), 'FM999990D00')); end if;
  if big then reason := 'saco'; elsif public.num(cfg, 'gratis') > 0 and sub >= public.num(cfg, 'gratis') then reason := 'valor'; end if;
  if prog_id is not null and pct > 0 then disc := least(round(base * pct / 100, 2), sub); end if;
  if mode = 'entrega' then
    if p_km is null then fee := null;
    else far := p_km > coalesce(public.num(cfg, 'raio'), 5);
      fee := case when far then coalesce(public.num(cfg, 'taxaLonge'), 0) when reason is not null then 0 else coalesce(public.num(cfg, 'taxa'), 0) end;
    end if;
  end if;
  total := round(sub - disc + coalesce(fee, 0), 2);
  maxp := case when coalesce(public.num(cfg, 'parcMax'), 1) > 1 and public.num(cfg, 'parcMin') is not null and total >= public.num(cfg, 'parcMin') then public.num(cfg, 'parcMax')::int else 1 end;
  parc := least(greatest(coalesce((p->>'parc')::int, 1), 1), maxp);
  if p->>'pay' = 'Dinheiro' and public.num(p, 'troco') is not null then
    troco := public.num(p, 'troco');
    if troco < total then return jsonb_build_object('error', 'O troco precisa ser maior que o total.'); end if;
  end if;

  o := jsonb_strip_nulls(jsonb_build_object('at', nowt, 'status', 'recebido', 'hist', jsonb_build_array(jsonb_build_object('s', 'recebido', 'at', nowt)),
    'mode', mode, 'pay', p->>'pay', 'parc', parc, 'troco', troco, 'obs', left(coalesce(p->>'obs', ''), 300), 'cust', cust,
    'km', case when mode = 'entrega' then p_km end, 'freeBy', case when mode = 'entrega' and fee = 0 then reason end,
    'items', items, 'sub', sub, 'disc', disc, 'total', total, 'prev', case when mode = 'entrega' then left(p->>'prev', 80) end,
    'paySt', 'aguardando', 'stockDone', false));
  o := o || jsonb_build_object('fee', case when mode = 'entrega' then to_jsonb(fee) else to_jsonb(0) end, 'prog', null);
  if prog_id is not null then
    o := o || jsonb_build_object('prog', prog_id, 'cycle', cycle,
      'progDisc', jsonb_build_object('pct', pct, 'base', round(base, 2), 'extra', round(extra, 2), 'value', disc, 'status', 'previsto'));
    o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'programa', 'at', nowt, 'note', 'Reposição programada' || case when pct > 0 then ' · desconto de ' || pct || '% sobre R$ ' || round(base, 2) else '' end));
  elsif p ? 'newProg' and (p->'newProg'->>'freq')::int in (15, 30, 45, 60) then
    newprog := jsonb_build_object('id', gen_random_uuid()::text, 'fone', cust->>'fone', 'nome', cust->>'nome',
      'items', (select jsonb_agg(jsonb_build_object('pid', x->>'pid', 'vi', (x->>'vi')::int, 'qty', (x->>'qty')::numeric)) from jsonb_array_elements(p->'items') x),
      'freq', (p->'newProg'->>'freq')::int, 'next', public.add_days_iso(now(), (p->'newProg'->>'freq')::int),
      'mode', mode, 'pay', p->>'pay', 'created', nowt, 'status', 'ativa');
    o := o || jsonb_build_object('prog', newprog->>'id', 'progStart', true);
  end if;

  insert into public.orders (dev, data) values (v_dev, o) returning orders.n, orders.data into v_n, o;
  if newprog is not null then
    insert into public.programs (id, dev, data) values (newprog->>'id', v_dev, newprog || jsonb_build_object('last', v_n));
  end if;
  -- lembretes de dose
  if jsonb_typeof(p->'doses') = 'array' then
    for d in select * from jsonb_array_elements(p->'doses') loop
      select (data->>'dose')::int, data into pdose, prow from public.products where id = d#>>'{}';
      if pdose is not null and pdose > 0 then
        delete from public.doses where doses.dev = v_dev and doses.data->>'pid' = d#>>'{}' and doses.data->>'fone' = cust->>'fone';
        insert into public.doses (id, dev, data) values (gen_random_uuid()::text, v_dev, jsonb_build_object('fone', cust->>'fone', 'pid', d#>>'{}', 'vi', 0, 'name', prow->>'name',
          'due', public.add_days_iso(now(), pdose), 'days', pdose, 'created', nowt));
      end if;
    end loop;
  end if;
  return jsonb_build_object('order', o);
end $$;
revoke all on function public.place_order(text, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.place_order(text, jsonb, numeric) to service_role;

-- ===== CLIENTE: dados só do próprio aparelho =====
create or replace function public.my_data(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d text := public.dev_hash(p_token);
begin
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(data order by n desc) from (select n, data from public.orders where dev = d order by n desc limit 50) x), '[]'::jsonb),
    'programs', coalesce((select jsonb_agg(data || jsonb_build_object('id', id)) from public.programs where dev = d), '[]'::jsonb),
    'doses', coalesce((select jsonb_agg(data || jsonb_build_object('id', id)) from public.doses where dev = d), '[]'::jsonb),
    'reserved', public.reserved_all());
end $$;

-- reservado por variação (para a loja não oferecer o que já foi pedido); não revela de quem
create or replace function public.reserved_all() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, q), '{}'::jsonb) from (
    select (i->>'pid') || '|' || case when i ? 'kg' then 'G' else i->>'label' end as k,
           sum(case when i ? 'kg' then (i->>'kg')::numeric else (i->>'qty')::numeric end) as q
    from public.orders o, jsonb_array_elements(o.data->'items') i
    where o.data->>'status' <> 'cancelado' and not coalesce((o.data->>'stockDone')::boolean, false)
    group by 1) t;
$$;

create or replace function public.client_received(p_token text, p_n bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb; nowt text := public.iso_now();
begin
  select data into o from public.orders where n = p_n and dev = public.dev_hash(p_token) for update;
  if o is null then return jsonb_build_object('error', 'Pedido não encontrado.'); end if;
  if o->>'status' <> 'saiu' then return jsonb_build_object('order', o); end if;
  o := o || jsonb_build_object('status', 'entregue', 'byClient', true);
  o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'entregue', 'at', nowt, 'by', 'cliente'));
  update public.orders set data = o where n = p_n;
  return jsonb_build_object('order', o);
end $$;

-- pular / cancelar / mudar frequência (cliente pelo aparelho; loja pelo painel)
create or replace function public.prog_change(p_id text, p_action text, p_freq int, p_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pg record; pend record; pend_n bigint; nowt text := public.iso_now(); pdata jsonb; canc jsonb := '[]'::jsonb;
begin
  select * into pg from public.programs where id = p_id for update;
  if not found then return jsonb_build_object('error', 'Compra programada não encontrada.'); end if;
  pdata := pg.data;
  if pdata->>'status' = 'cancelada' then return jsonb_build_object('program', pdata || jsonb_build_object('id', pg.id)); end if;
  select o.n into pend_n from public.orders o where o.data->>'prog' = p_id and o.data->>'cycle' = pdata->>'next'
    and o.data->>'status' <> 'cancelado' and o.data->>'paySt' = 'aguardando' limit 1;
  if p_action in ('skip', 'cancel') then
    -- antes do pagamento: cancela o pedido pendente e o desconto previsto (nada saiu do estoque)
    for pend in select n, data from public.orders where data->>'prog' = p_id and data ? 'cycle'
        and data->>'status' <> 'cancelado' and data->>'paySt' = 'aguardando'
        and (p_action = 'cancel' or data->>'cycle' = pdata->>'next') for update loop
      update public.orders set data = jsonb_set(data || jsonb_build_object('status', 'cancelado', 'paySt', 'cancelado',
          'progDisc', coalesce(data->'progDisc', '{}'::jsonb) || jsonb_build_object('status', 'cancelado')), '{hist}',
          (data->'hist') || jsonb_build_object('s', 'cancelado', 'at', nowt, 'by', p_by,
            'note', case when p_action = 'skip' then 'Reposição pulada' else 'Compra programada cancelada antes do pagamento' end))
        where n = pend.n;
      canc := canc || to_jsonb(pend.n);
    end loop;
  end if;
  if p_action = 'skip' then
    pdata := pdata || jsonb_build_object('next', public.add_days_iso((pdata->>'next')::timestamptz, (pdata->>'freq')::int),
      'skips', coalesce(pdata->'skips', '[]'::jsonb) || jsonb_build_object('cycle', pdata->>'next', 'at', nowt, 'by', p_by));
  elsif p_action = 'cancel' then
    pdata := pdata || jsonb_build_object('status', 'cancelada', 'canceledAt', nowt, 'canceledBy', p_by);
  elsif p_action = 'freq' and p_freq in (15, 30, 45, 60) then
    pdata := pdata || jsonb_build_object('freq', p_freq);
    if pend_n is null then pdata := pdata || jsonb_build_object('next', public.add_days_iso(now(), p_freq)); end if;
  else return jsonb_build_object('error', 'Ação inválida.');
  end if;
  update public.programs set data = pdata where id = p_id;
  return jsonb_build_object('program', pdata || jsonb_build_object('id', p_id), 'canceled', canc);
end $$;
revoke all on function public.prog_change(text, text, int, text) from public, anon, authenticated;

create or replace function public.client_prog(p_token text, p_id text, p_action text, p_freq int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.programs where id = p_id and dev = public.dev_hash(p_token)) then return jsonb_build_object('error', 'Compra programada não encontrada.'); end if;
  return public.prog_change(p_id, p_action, p_freq, 'cliente');
end $$;

-- ===== PAINEL (só administrador) =====
create or replace function public.admin_prog(p_id text, p_action text, p_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'sem_permissao'; end if;
  return public.prog_change(p_id, p_action, null, p_by);
end $$;

-- Confirmar o recebimento: pagamento + desconto + baixa no estoque + próxima reposição, tudo numa transação.
-- Se já foi confirmado, não registra de novo.
create or replace function public.confirm_payment(p_n bigint, p_amount numeric, p_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb; it jsonb; prow record; vi int; v jsonb; units numeric; short jsonb := '[]'::jsonb; nowt text := public.iso_now();
  pg record; v_pgid text; pdata jsonb := null; payid text := gen_random_uuid()::text; need jsonb := '{}'::jsonb; key text;
begin
  if not public.is_admin() then raise exception 'sem_permissao'; end if;
  select data into o from public.orders where n = p_n for update;
  if o is null then return jsonb_build_object('ok', false, 'msg', 'Pedido não encontrado.'); end if;
  if o ? 'payment' or o->>'paySt' = 'pago' then
    return jsonb_build_object('ok', false, 'dup', true, 'o', o, 'msg', 'O pagamento do pedido nº ' || lpad(p_n::text, 4, '0') || ' já foi confirmado' ||
      coalesce(' por ' || (o->'payment'->>'by'), '') || '. Nada foi registrado de novo.');
  end if;
  if o->>'status' = 'cancelado' or o->>'paySt' <> 'aguardando' then return jsonb_build_object('ok', false, 'msg', 'Este pedido está cancelado.'); end if;
  if p_amount is null or p_amount <= 0 then return jsonb_build_object('ok', false, 'msg', 'Informe o valor recebido.'); end if;
  if not coalesce((o->>'stockDone')::boolean, false) then
    for it in select * from jsonb_array_elements(o->'items') loop
      select * into prow from public.products where id = it->>'pid' for update;
      if not found then short := short || to_jsonb((it->>'name') || ': produto não existe mais'); continue; end if;
      vi := public.item_var_index(prow.data, it);
      if vi is null then short := short || to_jsonb((it->>'name') || ' (' || (it->>'label') || '): tamanho não existe mais'); continue; end if;
      v := prow.data->'vars'->vi;
      if public.num(v, 'stock') is null then continue; end if;
      units := case when it ? 'kg' then (it->>'kg')::numeric else (it->>'qty')::numeric end;
      key := prow.id || '|' || vi;
      need := jsonb_set(need, array[key], to_jsonb(coalesce((need->>key)::numeric, 0) + units));
    end loop;
    for key in select jsonb_object_keys(need) loop
      select * into prow from public.products where id = split_part(key, '|', 1);
      vi := split_part(key, '|', 2)::int; v := prow.data->'vars'->vi;
      if public.num(v, 'stock') + 0.0001 < (need->>key)::numeric then
        short := short || to_jsonb((prow.data->>'name') || ' (' || (v->>'label') || '): o pedido precisa de ' || (need->>key) || ', o estoque tem ' || greatest(public.num(v, 'stock'), 0));
      end if;
    end loop;
    if jsonb_array_length(short) > 0 then
      o := o || jsonb_build_object('stockIssue', jsonb_build_object('at', nowt, 'list', short));
      o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'falta', 'at', nowt, 'by', p_by, 'note', (select string_agg(x#>>'{}', '; ') from jsonb_array_elements(short) x)));
      update public.orders set data = o where n = p_n;
      return jsonb_build_object('ok', false, 'short', short, 'o', o, 'msg', 'Falta estoque para concluir o pedido. O pagamento NÃO foi registrado.');
    end if;
    for key in select jsonb_object_keys(need) loop
      vi := split_part(key, '|', 2)::int;
      update public.products set data = jsonb_set(data, array['vars', vi::text, 'stock'], to_jsonb(round(((data->'vars'->vi->>'stock')::numeric - (need->>key)::numeric), 3))), updated_at = now()
        where id = split_part(key, '|', 1);
    end loop;
    o := o || jsonb_build_object('stockDone', true, 'stockAt', nowt);
  end if;
  o := (o - 'stockIssue') || jsonb_build_object('paySt', 'pago', 'payment', jsonb_build_object('id', payid, 'at', nowt, 'by', p_by, 'amount', round(p_amount, 2), 'method', o->>'pay'));
  o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'pagamento', 'at', nowt, 'by', p_by, 'amount', round(p_amount, 2), 'method', o->>'pay'));
  if o->'progDisc'->>'status' = 'previsto' then
    o := jsonb_set(o, '{progDisc}', (o->'progDisc') || jsonb_build_object('status', 'concedido', 'at', nowt));
    if public.num(o->'progDisc', 'value', 0) > 0 then
      o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'desconto', 'at', nowt, 'by', p_by, 'amount', o->'progDisc'->'value', 'note', 'Compra programada ' || (o->'progDisc'->>'pct') || '%'));
    end if;
  end if;
  if o ? 'cycle' and o->>'prog' is not null then
    select * into pg from public.programs where id = o->>'prog' for update;
    if found and pg.data->>'status' <> 'cancelada' and pg.data->>'next' = o->>'cycle' then
      pdata := pg.data || jsonb_build_object('next', public.next_after(o->>'cycle', (pg.data->>'freq')::int), 'last', p_n);
      v_pgid := pg.id;
      update public.programs set data = pdata where id = pg.id;
      o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'programa', 'at', nowt, 'by', p_by, 'note', 'Próxima reposição marcada'));
    end if;
  end if;
  update public.orders set data = o where n = p_n;
  return jsonb_build_object('ok', true, 'o', o, 'pg', case when pdata is not null then pdata || jsonb_build_object('id', v_pgid) end);
end $$;

create or replace function public.cancel_order(p_n bigint, p_restock boolean, p_by text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb; it jsonb; prow record; vi int; units numeric; nowt text := public.iso_now(); amt numeric;
begin
  if not public.is_admin() then raise exception 'sem_permissao'; end if;
  select data into o from public.orders where n = p_n for update;
  if o is null then return jsonb_build_object('error', 'Pedido não encontrado.'); end if;
  if o->>'status' = 'cancelado' then return jsonb_build_object('order', o); end if;
  if o->>'paySt' = 'pago' then
    amt := coalesce(public.num(o->'payment', 'amount'), public.num(o, 'total'));
    o := o || jsonb_build_object('paySt', 'estornado', 'refund', jsonb_build_object('id', gen_random_uuid()::text, 'at', nowt, 'by', p_by, 'amount', amt, 'of', o->'payment'->>'id'));
    o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'estorno', 'at', nowt, 'by', p_by, 'amount', amt));
    if o->'progDisc'->>'status' = 'concedido' then o := jsonb_set(o, '{progDisc,status}', '"estornado"'); end if;
  else
    o := o || jsonb_build_object('paySt', 'cancelado');
    if o->'progDisc'->>'status' = 'previsto' then o := jsonb_set(o, '{progDisc,status}', '"cancelado"'); end if;
  end if;
  if coalesce((o->>'stockDone')::boolean, false) and coalesce(p_restock, true) then
    for it in select * from jsonb_array_elements(o->'items') loop
      select * into prow from public.products where id = it->>'pid' for update;
      if not found then continue; end if;
      vi := public.item_var_index(prow.data, it);
      if vi is null or public.num(prow.data->'vars'->vi, 'stock') is null then continue; end if;
      units := case when it ? 'kg' then (it->>'kg')::numeric else (it->>'qty')::numeric end;
      update public.products set data = jsonb_set(data, array['vars', vi::text, 'stock'], to_jsonb(round((data->'vars'->vi->>'stock')::numeric + units, 3))), updated_at = now() where id = prow.id;
    end loop;
    o := o || jsonb_build_object('stockBack', nowt);
    o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'estoque', 'at', nowt, 'by', p_by, 'note', 'Produtos devolvidos ao estoque'));
  end if;
  o := (o - 'stockIssue') || jsonb_build_object('status', 'cancelado');
  o := jsonb_set(o, '{hist}', (o->'hist') || jsonb_build_object('s', 'cancelado', 'at', nowt, 'by', p_by, 'note', coalesce(p_note, '')));
  update public.orders set data = o where n = p_n;
  return jsonb_build_object('order', o);
end $$;

create or replace function public.set_status(p_n bigint, p_status text, p_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o jsonb; flow text[] := array['recebido', 'preparo', 'saiu', 'entregue'];
begin
  if not public.is_admin() then raise exception 'sem_permissao'; end if;
  select data into o from public.orders where n = p_n for update;
  if o is null then return jsonb_build_object('error', 'Pedido não encontrado.'); end if;
  if o->>'status' = 'cancelado' or array_position(flow, p_status) is null or array_position(flow, p_status) <= array_position(flow, o->>'status') then
    return jsonb_build_object('order', o);
  end if;
  o := jsonb_set(o || jsonb_build_object('status', p_status), '{hist}', (o->'hist') || jsonb_build_object('s', p_status, 'at', public.iso_now(), 'by', p_by));
  update public.orders set data = o where n = p_n;
  return jsonb_build_object('order', o);
end $$;

-- chave da distância: guardada no servidor, nunca vai para o navegador
create or replace function public.set_ors_key(p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'sem_permissao'; end if;
  update public.secrets set ors_key = nullif(trim(p_key), ''), store_lon = null, store_lat = null, store_addr = null where id = 1;
  return true;
end $$;
create or replace function public.ors_configured() returns boolean
language sql stable security definer set search_path = '' as $$ select ors_key is not null from public.secrets where id = 1; $$;

-- importar o backup do modelo offline (mantém os números dos pedidos)
create or replace function public.import_backup(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x jsonb; np int := 0; no int := 0; ng int := 0;
begin
  if not public.is_admin() then raise exception 'sem_permissao'; end if;
  if jsonb_typeof(p->'products') = 'array' then
    for x in select * from jsonb_array_elements(p->'products') loop
      insert into public.products (id, data) values (x->>'id', x - 'id' || jsonb_build_object('id', x->>'id'))
        on conflict (id) do update set data = excluded.data, updated_at = now();
      np := np + 1;
    end loop;
  end if;
  if jsonb_typeof(p->'orders') = 'array' then
    for x in select * from jsonb_array_elements(p->'orders') loop
      insert into public.orders (n, dev, data, created_at) values ((x->>'n')::bigint, null, x, coalesce((x->>'at')::timestamptz, now())) on conflict (n) do nothing;
      no := no + 1;
    end loop;
    perform setval('public.order_n', greatest((select coalesce(max(n), 0) from public.orders), 1));
  end if;
  if jsonb_typeof(p->'programs') = 'array' then
    for x in select * from jsonb_array_elements(p->'programs') loop
      insert into public.programs (id, dev, data) values (x->>'id', null, x) on conflict (id) do nothing;
      ng := ng + 1;
    end loop;
  end if;
  if jsonb_typeof(p->'cfg') = 'object' then
    update public.settings set data = (p->'cfg') - 'orsKey', updated_at = now() where id = 1;
  end if;
  return jsonb_build_object('products', np, 'orders', no, 'programs', ng);
end $$;

-- quem pode chamar o quê
revoke all on function public.confirm_payment(bigint, numeric, text) from public, anon;
revoke all on function public.cancel_order(bigint, boolean, text, text) from public, anon;
revoke all on function public.set_status(bigint, text, text) from public, anon;
revoke all on function public.admin_prog(text, text, text) from public, anon;
revoke all on function public.set_ors_key(text) from public, anon;
revoke all on function public.import_backup(jsonb) from public, anon;
revoke all on function public.reserved_units(text, boolean, text) from public, anon, authenticated;
grant execute on function public.confirm_payment(bigint, numeric, text), public.cancel_order(bigint, boolean, text, text), public.set_status(bigint, text, text),
  public.admin_prog(text, text, text), public.set_ors_key(text), public.import_backup(jsonb) to authenticated;
grant execute on function public.my_data(text), public.client_received(text, bigint), public.client_prog(text, text, text, int), public.reserved_all(), public.ors_configured() to anon, authenticated;
revoke all on function public.reserved_units(text, boolean, text) from public, anon, authenticated;
