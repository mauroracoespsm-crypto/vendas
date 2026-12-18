-- Desfaz a 018 (Pix automático no PDV). A 017 (loja) continua.
drop function if exists public.pix_pdv_conferir(uuid, text);
drop function if exists public.pix_pdv_check(text, boolean);
drop function if exists public.pix_pdv_criar(uuid, numeric, text);
drop function if exists public.pix_pdv_status(uuid);
drop function if exists public.pdv_membro(uuid);
drop table if exists public.pix_pdv_cobs;
