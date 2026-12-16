-- 010: nuvem do PDV passa a guardar fornecedores (kind 'fo'), usados na leitura de boletos (app/boletos.js).
-- Só libera um tipo novo na tabela pdv_rec; não muda nenhum dado.
-- Desfazer: mesma coisa sem 'fo' (só depois de apagar as linhas kind='fo').
alter table public.pdv_rec drop constraint if exists pdv_rec_kind_check;
alter table public.pdv_rec add constraint pdv_rec_kind_check
  check (kind in ('p','s','m','c','f','pl','cat','cfg','cont','fo'));
