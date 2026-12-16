-- Desfaz a 014 (apaga as notas baixadas; o certificado continua guardado).
-- Depois de rodar, volte a função nfe para a versão que usa nfe_dist (migration 013).
drop function if exists public.nfe_marcar(text, text, boolean);
drop function if exists public.nfe_soap(text, text);
drop table if exists public.nfe_notas;
drop table if exists public.nfe_estado;
