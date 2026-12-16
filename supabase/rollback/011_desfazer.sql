-- Desfaz a 011 (apaga também o certificado guardado).
delete from vault.secrets where name in ('nfe_cert_pfx', 'nfe_cert_senha');
drop function if exists public.nfe_cert_salvar(text, text);
drop function if exists public.nfe_cert_ler();
drop function if exists public.nfe_cert_apagar();
-- 013 / 012
delete from vault.secrets where name in ('nfe_cert_pem', 'nfe_key_pem');
drop function if exists public.nfe_dist(text);
drop function if exists public.nfe_pem_salvar(text, text);
drop function if exists public.nfe_pem_existe();
-- drop extension if exists http;  -- só se nada mais usar
