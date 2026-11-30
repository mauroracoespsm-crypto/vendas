# Testes de segurança: verificação em duas etapas no painel, painel fecha sozinho, CSP/SRI e fotos com link malicioso.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from mock_sb import Mock, attach, ADMIN_EMAIL, ADMIN_PASS
ROOT = __import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
URL = 'file://' + ROOT + '/index.html'
html = open(ROOT + '/index.html', encoding='utf-8').read()
errs = []; fails = []
def ok(c, m):
    print(('  OK  ' if c else '  FALHA ') + m)
    if not c: fails.append(m)

ok('http-equiv="Content-Security-Policy"' in html and "object-src 'none'" in html, 'página tem CSP')
ok('integrity="sha384-' in html and 'crossorigin="anonymous"' in html, 'biblioteca do Supabase com integridade (SRI)')
for bad in ('service_role', 'sb_secret_', 'SUPABASE_SERVICE_ROLE_KEY'):
    ok(bad not in html, 'nenhum segredo no site: ' + bad)

mock = Mock()
def login(pa):
    pa.goto(URL + '#/loja'); pa.wait_for_timeout(1500)
    pa.fill('#lkName', ADMIN_EMAIL); pa.fill('#lkPass', ADMIN_PASS); pa.evaluate("$('lockForm').requestSubmit()"); pa.wait_for_timeout(1500)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1366, 'height': 900}); attach(ctx, mock); pa = ctx.new_page()
    pa.on('pageerror', lambda e: errs.append(str(e))); pa.on('dialog', lambda d: d.accept())
    login(pa)
    ok(pa.evaluate('admOk') is True, 'sem verificação ativada, entra só com a senha')
    pa.evaluate("showTab('cfg')"); pa.wait_for_timeout(800)
    ok('Desligada' in pa.inner_text('#mfaArea'), 'Configurações mostra verificação desligada')
    pa.click('[data-mfa=on]'); pa.wait_for_timeout(800)
    ok(pa.is_visible('#mfaArea img') and 'SEGREDOTESTE' in pa.inner_text('#mfaArea'), 'ativar mostra QR e chave')
    pa.fill('#mfaCode', '000000'); pa.click('[data-mfa=verify]'); pa.wait_for_timeout(800)
    ok(not mock.mfa and pa.is_visible('#mfaCode'), 'código errado não ativa')
    pa.fill('#mfaCode', '123456'); pa.click('[data-mfa=verify]'); pa.wait_for_timeout(1000)
    ok(mock.mfa and 'Ativada' in pa.inner_text('#mfaArea'), 'código certo ativa a verificação')
    pa.click('#admOut'); pa.wait_for_timeout(800)
    # entrar de novo: agora pede o código
    login(pa)
    ok(pa.evaluate('admOk') is False and pa.inner_text('#lkTitle') == 'Código de verificação', 'com verificação ativada, a senha sozinha não abre o painel')
    pa.fill('#lkPass', '111111'); pa.evaluate("$('lockForm').requestSubmit()"); pa.wait_for_timeout(1000)
    ok(pa.evaluate('admOk') is False and 'errado' in pa.inner_text('#lkErr'), 'código errado recusado')
    pa.fill('#lkPass', '123456'); pa.evaluate("$('lockForm').requestSubmit()"); pa.wait_for_timeout(1500)
    ok(pa.evaluate('admOk') is True and pa.is_visible('.admshell'), 'código certo abre o painel')
    # recarregar a página logo depois da senha (sem o código) continua pedindo o código
    c2 = b.new_context(viewport={'width': 1366, 'height': 900}); attach(c2, mock); p2 = c2.new_page(); p2.on('pageerror', lambda e: errs.append(str(e)))
    login(p2); p2.reload(); p2.wait_for_timeout(2000)
    ok(p2.evaluate('admOk') is False and p2.evaluate('admPendMfa') is True and p2.inner_text('#lkTitle') == 'Código de verificação', 'recarregar sem o código continua pedindo o código')
    p2.click('#lkMfaOut'); p2.wait_for_timeout(800)
    ok(p2.inner_text('#lkTitle') == 'Área da loja', 'botão sair volta para e-mail e senha')
    c2.close()
    # painel fecha sozinho depois de 30 min sem uso
    pa.evaluate("admLast = Date.now() - 31 * 60 * 1000"); pa.wait_for_timeout(31000)
    ok(pa.evaluate('admOk') is False and pa.is_visible('#admLock'), 'painel fecha sozinho após 30 min sem uso')
    # foto com link malicioso não vira código
    pa.evaluate("""products[0].img = 'javascript:alert(1)'; products[1].img = 'https://x.com/a.png" onerror="window.__xss=1'; render()""")
    pa.evaluate("go('#/')"); pa.wait_for_timeout(800)
    ok(pa.evaluate('window.__xss') is None and pa.evaluate("[...document.querySelectorAll('img')].every(i => !i.getAttribute('onerror') && !/^javascript:/i.test(i.getAttribute('src')||''))"), 'link de foto malicioso não executa código')
    ok(pa.evaluate("safeUrl('javascript:alert(1)')") == '' and pa.evaluate("safeUrl('https://a.com/x.png\"')") == 'https://a.com/x.png&quot;', 'safeUrl só aceita https/data/blob e escapa aspas')
    b.close()
print('erros:', errs); print('FALHAS:', fails)
sys.exit(1 if fails or errs else 0)
