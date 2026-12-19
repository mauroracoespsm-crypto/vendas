-- desfaz a 019 (fila de impressão da notinha). Apaga as notinhas da fila.
drop function if exists public.pdv_impressao_pegar(text);
drop table if exists public.pdv_impressao;
