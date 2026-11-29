import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from mock_sb import Mock, attach, ADMIN_EMAIL, ADMIN_PASS
URL = 'file://'+__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/index.html'
errs = []; fails = []
def ok(c, m):
    print(('  OK  ' if c else '  FALHA ') + m)
    if not c: fails.append(m)
mock = Mock()
with sync_playwright() as p:
    b = p.chromium.launch()
    # celular do cliente
    cli = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    attach(cli, mock); pg = cli.new_page()
    pg.on('pageerror', lambda e: errs.append(('cli', str(e)))); pg.on('dialog', lambda d: d.accept())
    pg.on('console', lambda m: m.type == 'error' and errs.append(('cli-console', m.text)))
    pg.goto(URL); pg.wait_for_timeout(1500)
    ok(pg.evaluate("products.length") == 26 and not pg.is_visible('#bootErr'), 'loja carrega os 26 produtos do servidor')
    pg.evaluate("cart=[{pid:'p01',vi:3,qty:2,at:1}]; saveCart()")
    pg.evaluate("go('#/finalizar')"); pg.wait_for_timeout(400)
    pg.fill('#oFone', '(83) 99999-0001'); pg.fill('#oNome', 'Ana Cliente')
    pg.evaluate("document.querySelector('input[name=mode][value=retirada]').checked=true; document.querySelector('input[name=pay][value=Pix]').checked=true; updateCheckout()")
    for _ in range(2): pg.evaluate("$('coForm').requestSubmit()"); pg.wait_for_timeout(300)
    pg.evaluate("$('oProg').checked=true; $('oProg').dispatchEvent(new Event('change',{bubbles:true}))")
    pg.evaluate("$('coForm').requestSubmit()"); pg.wait_for_timeout(1200)
    ok(len(mock.orders) == 1 and mock.orders[0]['cust']['nome'] == 'Ana Cliente', 'pedido do celular chegou no servidor')
    calls = [c for c in mock.calls if c[1] == '/functions/v1/pedido' and c[2] and c[2].get('action') == 'order']
    ok(calls and 'price' not in str(calls[-1][2]['order']['items']) and calls[-1][2]['order'].get('newProg'), 'navegador manda só produto/quantidade (preço calculado no servidor) e o pedido de programação')
    ok(pg.is_visible('#done') or 'recebido' in pg.inner_text('#doneTitle'), 'tela de pedido recebido')
    pg.evaluate("$('done').open && $('done').close()"); pg.evaluate("go('#/')"); pg.wait_for_timeout(500)
    ok(pg.is_visible('#lastOrder') and 'nº 0001' in pg.inner_text('#lastOrder'), 'cartão "seu último pedido" aparece')
    pg.screenshot(path='/tmp/on_cli_home.png')
    # computador da loja (outro navegador)
    adm = b.new_context(viewport={'width': 1366, 'height': 900}); attach(adm, mock); pa = adm.new_page()
    pa.on('pageerror', lambda e: errs.append(('adm', str(e)))); pa.on('dialog', lambda d: d.accept())
    pa.goto(URL + '#/loja'); pa.wait_for_timeout(1500)
    ok(pa.is_visible('#admLock') and pa.inner_text('#lkTitle') == 'Área da loja', 'painel pede login')
    pa.fill('#lkName', ADMIN_EMAIL); pa.fill('#lkPass', 'errada'); pa.evaluate("$('lockForm').requestSubmit()"); pa.wait_for_timeout(800)
    ok('errados' in pa.inner_text('#lkErr'), 'senha errada recusada')
    pa.fill('#lkPass', ADMIN_PASS); pa.evaluate("$('lockForm').requestSubmit()"); pa.wait_for_timeout(1500)
    ok(pa.is_visible('.admshell'), 'login com e-mail e senha entra no painel')
    pa.evaluate("showTab('orders')"); pa.wait_for_timeout(300)
    ok('Ana Cliente' in pa.inner_text('#orderList'), 'pedido feito no celular aparece no painel do computador')
    pa.click("details[data-n='1'] summary"); pa.click("details[data-n='1'] [data-pay]"); pa.wait_for_timeout(300)
    pa.evaluate("$('payForm').requestSubmit(); $('payForm').requestSubmit()"); pa.wait_for_timeout(1200)
    o = mock.orders[0]
    ok(o['paySt'] == 'pago' and len([h for h in o['hist'] if h['s'] == 'pagamento']) == 1, 'confirmar pagamento (clique duplo) registra uma vez')
    ok(o['payment']['by'] == 'Mauro', 'quem confirmou fica registrado')
    ok(pa.evaluate("products.find(p=>p.id==='p01').vars[3].stock") == 2, 'painel recarrega o estoque depois da baixa')
    pa.click("details[data-n='1'] [data-st='preparo']"); pa.wait_for_timeout(600)
    ok(o['status'] == 'preparo', 'mudar andamento salva no servidor')
    pa.screenshot(path='/tmp/on_adm_orders.png')
    # cliente vê a mudança
    pg.evaluate("liveRefresh()"); pg.wait_for_timeout(800)
    ok('Em preparação' in pg.inner_text('#lastOrder') and 'Pago' in pg.inner_text('#lastOrder'), 'celular do cliente vê "em preparação" e "pago"')
    # outro cliente não vê
    c2 = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True); attach(c2, mock); p2 = c2.new_page()
    p2.goto(URL + '#/pedidos'); p2.wait_for_timeout(1200)
    ok('Ana Cliente' not in p2.inner_text('main') and 'Nenhum pedido' in p2.inner_text('#myList'), 'outro aparelho não vê pedidos da Ana')
    p2.type('#oFone', '83999990001') if p2.is_visible('#oFone') else None
    # configurações salvam no servidor
    pa.evaluate("showTab('cfg')"); pa.wait_for_timeout(300); pa.fill('#cTaxa', '6,00'); pa.evaluate("$('cfgForm').requestSubmit()"); pa.wait_for_timeout(800)
    ok(mock.cfg['taxa'] == 6, 'configurações salvas no servidor')
    # produto: ocultar
    pa.evaluate("showTab('prods')"); pa.wait_for_timeout(300)
    pa.click("tr[data-id='p26'] [data-act='toggle']"); pa.wait_for_timeout(600)
    ok(mock.products['p26']['active'] is False, 'ocultar produto salva no servidor')
    pa.click('#admOut'); pa.wait_for_timeout(800)
    ok(pa.evaluate("admOk") is False and pa.evaluate("route") in ('#/', ''), 'sair do painel')
    print('erros:', errs)
print('FALHAS:', fails)
