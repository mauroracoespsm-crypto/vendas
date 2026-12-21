-- desfaz a 020_permissoes (volta as permissões padrão do Supabase)
grant all on public.admins, public.secrets, public.rate_hits,
  public.orders, public.programs, public.doses, public.profiles,
  public.nfe_notas, public.nfe_estado, public.products, public.settings to anon;
grant all on public.admins, public.secrets, public.rate_hits to authenticated;
alter default privileges for role postgres in schema public grant all on tables to anon;
