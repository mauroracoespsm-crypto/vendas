-- 012: extensão http (libcurl + OpenSSL). Usada para falar com a SEFAZ (Ambiente Nacional), que pede o
-- certificado do cliente por renegociação TLS — coisa que a Edge Function (rustls) não faz. APLICADA 2026-12-16.
create extension if not exists http with schema extensions;
