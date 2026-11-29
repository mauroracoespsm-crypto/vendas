create or replace function public.claim_doses_service(p_token text, p_uid uuid) returns void
language sql security definer set search_path = '' as $$
  update public.doses set user_id = p_uid where dev = public.dev_hash(p_token) and user_id is null;
$$;
revoke all on function public.claim_doses_service(text, uuid) from public, anon, authenticated;
grant execute on function public.claim_doses_service(text, uuid) to service_role;
