# Segurança da loja Mauro Vendas

Como cada um dos 20 requisitos mínimos de segurança está coberto. Atualizado em 30/11/2026.

Legenda: ✅ já coberto · 🔧 feito neste pacote · 👤 o dono faz no painel · ➖ não se aplica

| # | Requisito | Situação | Como |
|---|---|---|---|
| 1 | HTTPS | ✅ | GitHub Pages e Supabase só funcionam em HTTPS. A CSP agora tem `upgrade-insecure-requests`. 👤 Conferir em GitHub → Settings → Pages que "Enforce HTTPS" está marcado. |
| 2 | Senhas com hash | ✅ | Senhas ficam no Supabase Auth com bcrypt. O site nunca vê nem guarda senha. Clientes sem conta usam um código de aparelho, e o banco guarda só o SHA-256 dele. |
| 3 | MFA | 🔧 👤 | Verificação em duas etapas (aplicativo autenticador, TOTP) no painel: Configurações → Segurança do painel. Depois de ativada, o **banco** (`is_admin`) recusa o painel sem o código (nível aal2). 👤 Ativar também nas contas Google, GitHub e Supabase. |
| 4 | Rate limit | 🔧 ✅ | Função `pedido`: até 8 pedidos por hora por IP, 5 por hora por aparelho e 40 cálculos de frete a cada 10 min por IP (tabela `rate_hits`, guarda só hash). Login, cadastro e e-mails já têm limite do Supabase Auth. |
| 5 | Validação de inputs | ✅ 🔧 | O servidor (`place_order`) recalcula preço, estoque, frete e desconto; limita tamanho dos campos, quantidade e itens; aceita só formas de pagamento conhecidas. Novo: limite de 50 KB por chamada da função e de tamanho no perfil do cliente. |
| 6 | Sanitização de dados | ✅ 🔧 | Todo texto vai para a tela com `esc()`. Novo: `safeUrl()` nas fotos (só aceita https/data/blob) e CSP, que impede scripts de outros sites. |
| 7 | SQL Injection | ✅ | Não existe SQL montado com texto. O site usa a API do Supabase (consultas parametrizadas) e funções `plpgsql` com parâmetros. Todas com `search_path = ''`. |
| 8 | Migrations | ✅ | `supabase/migrations/001`–`007`, em ordem, no Git. |
| 9 | Rollback | 🔧 | Site: reverter o PR no GitHub (botão "Revert"), o Pages volta em 1 minuto. Banco: cada migration nova tem o seu "desfazer" em `supabase/rollback/` (ex.: `007_desfazer.sql`). |
| 10 | Controle de acesso | ✅ 🔧 | RLS em todas as tabelas. Admin = e-mail na tabela `admins` + e-mail confirmado (+ código, se o MFA estiver ativo). Funções de admin conferem `is_admin()`; funções do servidor só rodam com a chave de serviço. Cliente só vê os próprios pedidos. |
| 11 | Expiração de sessão | 🔧 | O painel fecha sozinho após 30 min sem uso. Token de acesso do Supabase vence em 1 hora e é renovado só enquanto a sessão é válida. "Sair" encerra no servidor. |
| 12 | Secrets | ✅ | Só a chave **pública** está no site. Chave de serviço, chave SMTP do Brevo e segredo do Google ficam só no Supabase/Google. Chave do OpenRouteService fica na tabela `secrets`, sem acesso pela API. A vigia diária procura segredos no código. |
| 13 | CORS | 🔧 | Função `pedido` só aceita chamadas do navegador vindas de `mauroracoespsm-crypto.github.io` (antes aceitava qualquer site). |
| 14 | Logs | 🔧 ✅ | Nova tabela `audit_log`: quem mudou produtos, configurações, admins, pedidos (status/pagamento) e quando, com o "antes" e o "depois", o que permite desfazer erros. Guarda 1 ano. Cada pedido já tem histórico com quem confirmou. A função `pedido` registra bloqueios no log do Supabase (Edge Functions → Logs). |
| 15 | Backups | ✅ 🔧 👤 | Painel → Configurações → **Baixar backup** (produtos, configurações, pedidos, programadas, lembretes). Agora o painel lembra quando o último backup tem mais de 7 dias. 👤 Baixar **toda semana** e guardar fora do computador (Google Drive / pen drive). O plano grátis do Supabase não dá backup para baixar. |
| 16 | Criptografia | ✅ | Em trânsito: HTTPS/TLS. Em repouso: o Supabase criptografa o disco (AES-256). Senhas com bcrypt, código do aparelho com SHA-256, IPs do limitador com SHA-256. |
| 17 | Dependências | 🔧 | Só uma biblioteca no site: supabase-js **com versão fixa (2.119.2)** e agora com **integridade (SRI)**: se o arquivo for adulterado na CDN, o navegador não roda. A função `pedido` também passou a usar a versão fixa. A vigia diária confere o hash. |
| 18 | PMP (plano de manutenção e patches) | 🔧 | Ver "Manutenção mensal" abaixo. |
| 19 | Monitoramento | 🔧 👤 | GitHub Action "Vigia da loja" todo dia às 7h17: site no ar, função de pedido respondendo, nenhum segredo, biblioteca íntegra. Se falhar, o GitHub manda e-mail. 👤 Supabase → Advisors → Security uma vez por mês. |
| 20 | Plano de recuperação | 🔧 | Ver abaixo. |

## Configurações que só o dono faz (painéis)

1. **Contas com verificação em duas etapas**: Google (mauroracoespsm@gmail.com), GitHub e Supabase (Account → Security). É o mais importante: quem entra nessas contas manda em tudo.
2. **Supabase → Authentication → Providers → Email**: senha mínima de 8 caracteres, exigir letras e números; "Secure password change" e "Secure email change" ligados.
3. **GitHub → Settings → Pages**: "Enforce HTTPS" marcado.
4. **Backup semanal** pelo painel, guardado fora do computador.

## Manutenção mensal (PMP)

- Supabase → Advisors (Security e Performance): resolver avisos novos.
- Ver se saiu versão nova do supabase-js com correção de segurança. Para atualizar: trocar a versão e o `SB_JS_SRI` no `online/build.py`, rodar os testes e publicar.
- Conferir quem está na tabela `admins` e as contas com acesso ao GitHub/Supabase.
- Olhar o `audit_log` e a Vigia da loja (aba Actions do GitHub).
- Baixar um backup e testar abrir o arquivo.

## Plano de recuperação

| Problema | O que fazer |
|---|---|
| Site quebrou depois de uma mudança | GitHub → Pull requests → o último publicado → **Revert**. Em 1–2 minutos volta a versão anterior. |
| Produto/configuração apagado ou alterado por engano | Ver o "antes" no `audit_log` e restaurar, ou Painel → **Restaurar backup** com o arquivo mais recente. |
| Senha do painel vazou / suspeita de invasão | 1) Trocar a senha (Esqueci a senha). 2) Ativar/refazer a verificação em duas etapas. 3) Supabase → Authentication → Users → o usuário → "Sign out" de todas as sessões. 4) Conferir `audit_log` e a tabela `admins`. |
| Chave de serviço do Supabase vazou | Supabase → Settings → API Keys → gerar nova chave secreta e desativar a antiga (a função `pedido` pega a nova sozinha). |
| Chave do OpenRouteService vazou | Gerar outra no site do OpenRouteService e colar no painel (Configurações). |
| Migration nova deu problema | Rodar o arquivo de `supabase/rollback/` correspondente no SQL Editor do Supabase. |
| Projeto Supabase perdido | Criar projeto novo, rodar `supabase/migrations/` em ordem, publicar a função `online/pedido`, trocar URL/chave pública no `online/build.py` e restaurar o backup pelo painel. |
| Muitos pedidos falsos | O limitador já segura. Se passar, cancelar pelo painel (o estoque reservado volta) e baixar os limites em `online/pedido/index.ts`. |
