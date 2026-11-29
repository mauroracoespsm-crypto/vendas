import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from mock_sb import Mock, attach
URL = 'file://'+__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/index.html'
errs = []; fails = []
def ok(c, m):
    print(('  OK  ' if c else '  FALHA ') + m)
    if not c: fails.append(m)
mock = Mock()
with sync_playwright() as p:
    b = p.chromium.launch()
    c1 = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); attach(c1, mock); pg = c1.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(URL); pg.wait_for_timeout(1200)
    # pedido sem conta no celular 1
    pg.evaluate("cart=[{pid:'p24',vi:0,qty:1,at:1}]; saveCart(); go('#/finalizar')"); pg.wait_for_timeout(300)
    ok('Tem conta?' in pg.inner_text('#coAcct'), 'Finalizar oferece entrar na conta (opcional)')
    pg.fill('#oFone', '(83) 99999-0005'); pg.fill('#oNome', 'Bia Conta')
    pg.evaluate("document.querySelector('input[name=mode][value=retirada]').checked=true; updateCheckout()")
    for _ in range(3): pg.evaluate("$('coForm').requestSubmit()"); pg.wait_for_timeout(500)
    pg.evaluate("$('done').open && $('done').close()")
    ok(len(mock.orders) == 1, 'comprou sem conta')
    # criar conta
    pg.evaluate("go('#/pedidos')"); pg.wait_for_timeout(400)
    pg.screenshot(path='/tmp/acct_my.png')
    pg.click('#acctBox [data-acopen]'); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/acct_dlg.png')
    pg.click('[data-am=signup]'); pg.fill('#acNome', 'Bia Conta'); pg.fill('#acEmail', 'bia@exemplo.com'); pg.fill('#acPass', 'segredo123'); pg.fill('#acConf', 'segredo123')
    pg.evaluate("$('acForm').requestSubmit()"); pg.wait_for_timeout(600)
    ok('Enviamos um e-mail' in pg.inner_text('#acErr'), 'criar conta pede confirmação por e-mail')
    pg.click('[data-am=login]'); pg.fill('#acEmail', 'bia@exemplo.com'); pg.fill('#acPass', 'segredo123'); pg.evaluate("$('acForm').requestSubmit()"); pg.wait_for_timeout(600)
    ok('Confirme seu e-mail' in pg.inner_text('#acErr'), 'sem confirmar o e-mail não entra')
    mock.custs['bia@exemplo.com']['confirmed'] = True
    pg.evaluate("$('acForm').requestSubmit()"); pg.wait_for_timeout(1200)
    ok(pg.evaluate("custUser && custUser.email") == 'bia@exemplo.com' and not pg.evaluate("$('acctDlg').open"), 'entrou com e-mail e senha')
    ok(mock.orders[0].get('_user') == 'bia@exemplo.com', 'pedido feito antes de entrar passou para a conta')
    ok('Sair da conta' in pg.inner_text('#acctBox') and 'Bia Conta' in pg.inner_text('#acctBox'), 'Meus pedidos mostra a conta')
    pg.screenshot(path='/tmp/acct_on.png')
    # novo pedido logado salva perfil
    pg.evaluate("cart=[{pid:'p24',vi:0,qty:2,at:1}]; saveCart(); go('#/finalizar')"); pg.wait_for_timeout(400)
    ok('Comprando como' in pg.inner_text('#coAcct'), 'Finalizar mostra "comprando como"')
    pg.fill('#oFone', '(83) 99999-0005'); pg.fill('#oNome', 'Bia Conta')
    pg.evaluate("document.querySelector('input[name=mode][value=retirada]').checked=true; updateCheckout()")
    for _ in range(3): pg.evaluate("$('coForm').requestSubmit()"); pg.wait_for_timeout(500)
    pg.evaluate("$('done').open && $('done').close()")
    ok(mock.orders[0].get('_user') == 'bia@exemplo.com' and mock.profiles.get('bia@exemplo.com', {}).get('nome') == 'Bia Conta', 'pedido com conta ligado à conta e dados salvos')
    # outro aparelho (computador) entra na mesma conta e vê os 2 pedidos + dados preenchidos
    c2 = b.new_context(viewport={'width': 1366, 'height': 900}); attach(c2, mock); p2 = c2.new_page(); p2.on('pageerror', lambda e: errs.append(str(e)))
    p2.goto(URL + '#/pedidos'); p2.wait_for_timeout(1200)
    ok('Nenhum pedido' in p2.inner_text('#myList'), 'computador sem conta não vê os pedidos da Bia')
    p2.click('#acctBox [data-acopen]'); p2.fill('#acEmail', 'bia@exemplo.com'); p2.fill('#acPass', 'segredo123'); p2.evaluate("$('acForm').requestSubmit()"); p2.wait_for_timeout(1200)
    ok(p2.locator('#myList details').count() == 2, 'no computador, entrando na conta, aparecem os 2 pedidos')
    p2.evaluate("cart=[{pid:'p24',vi:0,qty:1,at:1}]; saveCart(); go('#/finalizar')"); p2.wait_for_timeout(500)
    ok(p2.input_value('#oNome') == 'Bia Conta' and '99999-0005' in p2.input_value('#oFone'), 'dados da conta preenchem o Finalizar')
    # Google
    p2.evaluate("go('#/pedidos')"); p2.wait_for_timeout(300); p2.click('#acOut'); p2.wait_for_timeout(600)
    ok(p2.evaluate("custUser") is None, 'sair da conta')
    p2.click('#acctBox [data-acopen]'); p2.click('#acGoogle'); p2.wait_for_timeout(800)
    ok(any('/auth/v1/authorize' in c[1] for c in mock.calls) or 'authorize' in p2.url, 'botão Google leva para o login do Google')
    print('erros', errs)
print('FALHAS', fails)
