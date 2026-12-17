-- Desfaz a 016 (iFood). Apaga os pedidos do iFood guardados (só endereços; nada da loja é tocado).
select cron.unschedule('ifood-buscar');
select cron.unschedule('ifood-limpar');
drop table if exists public.ifood_pedidos;
drop table if exists public.ifood_estado;
