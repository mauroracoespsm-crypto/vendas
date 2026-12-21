-- 020: camada extra de proteção (aplicada em 21/12/2026 com ok do dono).
-- O RLS já tranca estas tabelas; isto garante que continuem fechadas mesmo se o RLS for desligado por engano.
-- Visitante (anon) fica só com SELECT em products e settings (a vitrine). Pedidos, programadas e lembretes
-- do cliente continuam pelas funções my_data / client_received / client_prog, que conferem o aparelho.
revoke all on public.admins, public.secrets, public.rate_hits,
              public.orders, public.programs, public.doses, public.profiles,
              public.nfe_notas, public.nfe_estado
  from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.products, public.settings from anon;
-- cliente logado não precisa ler estas tabelas internas (is_admin, set_ors_key etc. rodam como dono)
revoke all on public.admins, public.secrets, public.rate_hits from authenticated;
-- tabelas novas nascem fechadas para visitante: libere de propósito o que precisar
alter default privileges for role postgres in schema public
  revoke all on tables from anon;
