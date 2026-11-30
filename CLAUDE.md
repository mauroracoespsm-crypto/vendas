# Mauro Vendas — loja online da Mauro Rações

Loja virtual + painel admin do pet shop **Mauro Rações** (Rua Augusto Borborema, 162 – Liberdade, Campina Grande/PB).
Dono: Vitorio. Fala português, manda prints. Quer explicação simples e foto/print antes de mudanças grandes.
Usa mais o computador (Chrome/Edge); o celular é usado para ver o site como cliente.

**Responda sempre em português do Brasil.**

## No ar
- Site: https://mauroracoespsm-crypto.github.io/vendas/ (GitHub Pages, repo `mauroracoespsm-crypto/vendas`, arquivo `index.html` na raiz)
- Banco: Supabase projeto **Mauro Vendas** — id `enjzzwhjvgxiihmteuyu`, região sa-east-1, plano free, org `mauroracoes`
  - **Não mexer** no outro projeto "Mauro entregas" (`litrqxyrcjyweywggwof`), que é de outro sistema.
- Chave pública (publishable) já está no index.html: `sb_publishable_nfrKVSYJD-rK8gltOxMVDA_wS-Nh5-Y`
- Admin: mauroracoespsm@gmail.com (tabela `public.admins`). Senha temporária foi passada ao dono no chat; ele deve trocar no primeiro login.

## Estrutura
```
src.html              Fonte única (HTML+CSS+JS puro, sem framework). Versão offline "Vendas 1.5" (localStorage, prefixo "vendas.")
Vendas.html           Build offline (src.html com logos em base64)
online/build.py       Gera index.html (na raiz) a partir de src.html com patches de texto (funções rep()/cut()).
                      Troca localStorage por Supabase. Logos vêm de assets/Entregas.html.
index.html            Build online (raiz do repo) — é este arquivo que o GitHub Pages publica
og.png                Imagem da prévia de link (WhatsApp/redes), 1200x630, referenciada nas meta tags do build
online/pedido/index.ts Edge function `pedido` (verify_jwt=false, CORS): action 'quote' (distância via OpenRouteService
                      em api.heigit.org) e 'order' (chama place_order com service role; se vier Bearer de usuário,
                      liga pedido/programa/doses ao user_id)
online/seed.json/.sql Config padrão + 26 produtos de exemplo (p01–p26), já carregados no banco
supabase/migrations/  001–006 JÁ APLICADAS; 007_seguranca (rate limit, audit_log, MFA no is_admin) — ver SEGURANCA.md
supabase/rollback/    "desfazer" de cada migration nova (ex.: 007_desfazer.sql)
SEGURANCA.md          Os 20 requisitos de segurança, manutenção mensal e plano de recuperação
.github/workflows/vigia.yml  Vigia diária (site no ar, função pedido, segredos, hash SRI do supabase-js)
tests/                Testes Playwright (Python; seguranca_test.py cobre MFA/CSP/XSS). mock_sb.py simula o Supabase; o supabase-js UMD 2.119.2 é servido
                      de /tmp/sbjs (npm i @supabase/supabase-js@2.119.2 em /tmp/sbjs antes de rodar)
assets/Entregas.html  Fonte das logos (base64) usadas no build
```

No topo do build.py ficam códigos opcionais (vazios = desligado): `GOOGLE_VERIFY` (Search Console, tag HTML) e
`GA4_ID`/`GADS_ID`/`META_PIXEL_ID`/`CLARITY_ID` (só carregam após a 1ª interação do cliente). O build tira os comentários
de código do index.html publicado (eles continuam no src.html). `sitemap.xml` e `robots.txt` ficam na raiz.

Para gerar: `python3 online/build.py` → escreve `index.html` na raiz (o build tem asserts; se um patch não casar, falha).
Sempre edite `src.html` e/ou `build.py`, nunca o `index.html` direto. Publicar = merge na branch main (GitHub Pages).

## Como o online funciona
- Tabelas guardam o JSON do cliente numa coluna `data jsonb`: products, settings(id=1), secrets(chave ORS + coordenadas da loja),
  orders(n via sequence `order_n` + trigger), programs (compra programada), doses (lembretes de remédio), admins, profiles.
- RLS: produtos ativos e settings são públicos; o resto só admin (`is_admin()` = e-mail em admins + e-mail confirmado).
- Cliente sem conta: token aleatório em localStorage `vendas.dev`; servidor guarda só sha256 (`dev`). `my_data(p_token)` devolve
  pedidos/programas/doses do aparelho OU da conta logada + mapa de estoque reservado.
- RPCs: place_order (só service_role; recalcula preço, Black Friday, estoque reservado, desconto de reposição só na quantidade
  elegível, taxa, parcelas), confirm_payment (idempotente, baixa estoque no pagamento), cancel_order (estorno), set_status,
  admin_prog, client_prog, client_received, set_ors_key, ors_configured, import_backup, reserved_all, claim_device.
- Pagamento é separado do status do pedido (paySt: aguardando/pago/cancelado/estornado). Confirmação manual pelo admin.
- Admin: realtime em orders/products/programs. Cliente: atualiza a cada 20 s.
- Fotos de produto: bucket público `produtos` (escrita só admin).

## Contas de cliente (último trabalho)
- Google + e-mail/senha, supabase-js com flowType 'pkce'. Comprar sem conta continua funcionando.
- Ao entrar: `claim_device` passa os pedidos feitos no aparelho para a conta; perfil (nome/fone/endereço) preenche o checkout.
- O index.html com contas foi entregue ao dono para subir manualmente (push pelo Claude falhava: GitHub App do Claude não instalado).

## Pendências (onde paramos)
1. Brevo (SMTP para e-mails de confirmação/recuperação): dono criou a conta. Falta: verificar remetente
   mauroracoespsm@gmail.com, gerar chave SMTP, e preencher no Supabase → Authentication → Emails → SMTP Settings
   (host smtp-relay.brevo.com, porta 587, login do Brevo, chave SMTP, remetente "Mauro Rações").
2. Confirmar que o index.html novo (com contas) está no GitHub.
3. Supabase → Authentication → URL Configuration → **Redirect URLs** deve ter `https://mauroracoespsm-crypto.github.io/vendas/**`
   (ele já errou colocando no Site URL uma vez).
4. Google Cloud (projeto `mauro-racoes`): cliente OAuth "Site Vendas" criado e colado no Supabase. Falta conferir se o app foi
   **publicado** (Público-alvo → Publicar app). Callback: `https://enjzzwhjvgxiihmteuyu.supabase.co/auth/v1/callback`.
5. Testar login Google e cadastro por e-mail no site real.
6. Antigas: primeiro login do admin e troca de senha; cadastrar chave do OpenRouteService no painel; importar produtos reais
   (backup do offline → import_backup); opcional: página de Política de Privacidade (hoje o Google aponta para a home).

## Cuidados
- Trocar a versão do supabase-js exige atualizar `SB_JS_SRI` no build.py (senão o site não carrega). A CSP fica no build.py: endereço novo (API, CDN) precisa entrar nela.
- Não colocar segredos (service role, chave SMTP, client secret do Google) em arquivos do repo — o site é público.
- UPDATE/DELETE sem WHERE no banco pede confirmação do dono.
- Mudança visual grande: mostrar print antes.
