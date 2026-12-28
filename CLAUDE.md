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
online/pix/index.ts    Edge function `pix` (verify_jwt=false): Pix automático do Itaú (migration 017). 'criar'/'conferir' (cliente,
                      pelo token do aparelho), webhook em /functions/v1/pix/wh/<pix_estado.wh_key>/pix, e 'status'/'salvar'/
                      'testar'/'desligar' (admin). As chamadas ao Itaú (mTLS) são feitas pelo banco (extensão http, pix_http);
                      credenciais no Vault (pix_itau_*). pg_cron 'pix-varrer' confere cobranças abertas a cada minuto.
                      Liga com settings.data.pixAuto (o painel liga em Configurações → Pix automático). QR desenhado no
                      navegador com assets/qrcode.min.js (MIT). Teste: tests/pix_test.py (Itaú de mentira no mock_sb.py).
                      PDV (migration 018): ações 'pdv_status'/'pdv_criar'/'pdv_conferir' com o login da Nuvem do PDV
                      (pdv_membros); cobranças do balcão em pix_pdv_cobs (txid "MP…"), webhook também confere essas.
app/pix.js            QR do Pix no PDV (injetado pelo app/index.html; pdv.html intocado). Sem internet/Nuvem/Pix automático:
                      QR fixo (BR Code com valor, chave em localStorage mauro.pixqr). Com tudo ligado: QR do Itaú e confirma
                      sozinho (pergunta a cada 3 s) e finaliza a venda (sale.pixAuto). Testes: tests/pix_pdv_test.py e
                      tests/pix_pdv_auto_test.py. Chaves do Itaú também pelo PDV (Configurações → Pix no caixa → Chaves do Itaú; só admin, com código do celular se ligado): usa as ações de dono da função pix. Teste: tests/pix_pdv_chaves_test.py.
                      Só com o token do Itaú: assistente "Gerar o certificado aqui" (app/itau-cert.js gera par de chaves/CSR no
                      aparelho e abre o e-mail "Credenciais Itaú"; ação 'gerar_cert' da função pix chama sts.itau.com.br
                      /seguranca/v1/certificado/solicitacao e guarda tudo no Vault). Teste: tests/itau_cert_test.py.
                      "Mostrar QR code" também imprime o QR sozinho (uma vez por venda/código; "Imprimir de novo" na tela; liga/desliga por
                      aparelho em Dados do Pix, mauro.pixqr.imprime). O código vai como texto em .qrpix no cupom e o impressao.js
                      desenha na hora de imprimir (serve para a fila). Teste: tests/pix_imprimir_test.py.
app/impressao.js      Notinha do tablet/celular saindo na impressora do computador (injetado pelo app/index.html). Configurações →
                      "Impressão da notinha" por aparelho (localStorage mauro.impressao: aqui | enviar | estacao). Fila na tabela
                      pdv_impressao (migration 019, login da Nuvem do PDV); o computador "estacao" pega com rpc pdv_impressao_pegar
                      a cada 3 s (relógio num Worker) e imprime com o papel/letra dele; HTML limpo antes de imprimir. Sem janela
                      "Imprimir" só com Chrome aberto com --kiosk-printing. Teste: tests/impressao_test.py.
app/whats-venda.js    Notinha da venda do PDV pelo WhatsApp (injetado pelo app/index.html): botão "Mandar no WhatsApp" na
                      "Venda finalizada!" e nos detalhes da venda; mostra a mensagem (itens, total, pagamento) com botão
                      "Copiar mensagem" para colar no WhatsApp (dono pediu sem "Abrir WhatsApp"). Teste: tests/whats_venda_test.py.
app/abrir-saco.js     Botão "Abrir saco de X kg" no item a granel com estoque insuficiente da Venda atual (injetado pelo app/index.html).
                      Regra do dono: sempre o saco de MAIOR kg; se estiver zerado só avisa, nunca abre um menor. Teste: tests/abrir_saco_test.py.
app/entregas.html     Google Maps nas Entregas: sugestão de endereço (Places Autocomplete New) e km (Routes computeRoutes, sem trânsito),
                      só categoria Essentials. Chave por aparelho em localStorage mauro-entregas-1.0-google (nunca no repo/backup),
                      restrita ao site; a trava de custo é a cota diária no console do Google. Falhou = OpenRouteService
                      (findDistance). "Montar rota" segue só no OpenRouteService. Teste: tests/google_maps_test.py.
online/seed.json/.sql Config padrão + 26 produtos de exemplo (p01–p26), já carregados no banco
supabase/migrations/  001–006, todas JÁ APLICADAS no projeto
tests/                Testes Playwright (Python). mock_sb.py simula o Supabase; o supabase-js UMD 2.119.2 é servido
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
- Fotos de produto: bucket público `produtos` (escrita só admin). No cadastro do produto dá para enviar arquivo ou colar um link (`fotoPorLink`):
  baixa direto do site → pelo wsrv.nl → em último caso usa o link cru. Teste: tests/foto_link_test.py.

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
- Não colocar segredos (service role, chave SMTP, client secret do Google) em arquivos do repo — o site é público.
- UPDATE/DELETE sem WHERE no banco pede confirmação do dono.
- Mudança visual grande: mostrar print antes.
