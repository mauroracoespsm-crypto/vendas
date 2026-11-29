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

