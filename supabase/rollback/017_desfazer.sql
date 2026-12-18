-- Desfaz a migration 017 (Pix automático do Itaú). Os pedidos continuam; só some a cobrança Pix guardada.
select cron.unschedule('pix-varrer') where exists (select 1 from cron.job where jobname = 'pix-varrer');
drop function if exists public.pix_varrer();
drop function if exists public.pix_conferir_pedido(bigint, text, uuid);
drop function if exists public.pix_conferir(text, boolean);
drop function if exists public.pix_criar(bigint, text, uuid);
drop function if exists public.pix_api(text, text, jsonb);
drop function if exists public.pix_token();
drop function if exists public.pix_http(text, text, text, text, text);
drop function if exists public.pix_cfg_apagar();
drop function if exists public.pix_cfg_status();
drop function if exists public.pix_cfg(text);
drop function if exists public.pix_cfg_salvar(jsonb);
delete from vault.secrets where name like 'pix\_itau\_%';
drop table if exists public.pix_cobs;
drop table if exists public.pix_estado;
update public.settings set data = data - 'pixAuto' where id = 1;
-- volta confirm_payment a aceitar só admin
do $$
declare d text;
begin
  d := pg_get_functiondef('public.confirm_payment(bigint, numeric, text)'::regprocedure);
  d := replace(d, 'if not (public.is_admin() or coalesce(auth.jwt()->>''role'', '''') = ''service_role'') then raise exception ''sem_permissao''; end if;',
    'if not public.is_admin() then raise exception ''sem_permissao''; end if;');
  execute d;
end $$;
