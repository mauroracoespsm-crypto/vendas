-- Desfaz a 011 (apaga também o certificado guardado).
delete from vault.secrets where name in ('nfe_cert_pfx', 'nfe_cert_senha');
drop function if exists public.nfe_cert_salvar(text, text);
drop function if exists public.nfe_cert_ler();
drop function if exists public.nfe_cert_apagar();
