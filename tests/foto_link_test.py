# Foto do produto por link (painel): site que libera, site que bloqueia (wsrv.nl), só link cru, link ruim e troca de produto no meio.
# Prints opcionais: PRINTS=/pasta python3 tests/foto_link_test.py
import sys, os, base64, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from mock_sb import Mock, attach, ADMIN_EMAIL, ADMIN_PASS
URL = 'file://' + os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/index.html'
PRINTS = os.environ.get('PRINTS'); errs = []; fails = []; up = []; pediu = []
def ok(c, m):
    print(('  OK  ' if c else '  FALHA ') + m)
    if not c: fails.append(m)
CORS = {'Access-Control-Allow-Origin': '*'}
NAO = {'Access-Control-Allow-Origin': 'https://outro.test'}  # sem cabeçalho nenhum o Playwright libera sozinho
mock = Mock()
if os.environ.get('PRODUTOS'): mock.products = {p['id']: p for p in json.load(open(os.environ['PRODUTOS']))}
PID = os.environ.get('PID', 'p01')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    # desenha uma embalagem com margem branca grande
    d = b.new_page(viewport={'width': 800, 'height': 800})
    d.set_content('''<body style="margin:0;background:#fff"><svg width="800" height="800" viewBox="0 0 800 800"><path d="M250 170 Q400 150 550 170 L575 640 Q400 660 225 640Z" fill="#f2b705"/><path d="M237 450 Q400 410 563 450 L575 640 Q400 660 225 640Z" fill="#7a3e00"/><text x="400" y="320" text-anchor="middle" font-family="Arial" font-weight="900" font-size="60" fill="#fff">FOTO DE</text><text x="400" y="385" text-anchor="middle" font-family="Arial" font-weight="900" font-size="60" fill="#fff">EXEMPLO</text></svg>''')
    BAG = d.screenshot(); d.close()
    def rotas(ctx):
        attach(ctx, mock)
        ctx.route('https://livre.test/**', lambda r: r.fulfill(body=BAG, content_type='image/png', headers=CORS))
        ctx.route('https://bloqueia.test/**', lambda r: r.fulfill(body=BAG, content_type='image/png', headers=NAO))
        ctx.route('https://socru.test/**', lambda r: r.fulfill(body=BAG, content_type='image/png', headers=NAO))
        ctx.route('https://pagina.test/**', lambda r: r.fulfill(body='<h1>oi</h1>', content_type='text/html'))
        def wsrv(r):
            pediu.append(r.request.url)
            if 'bloqueia.test' in r.request.url: r.fulfill(body=BAG, content_type='image/png', headers=CORS)
            else: r.fulfill(status=404, body='', headers=CORS)
        ctx.route('https://wsrv.nl/**', wsrv)
        def sto(r):
            if r.request.method == 'OPTIONS': return r.fulfill(status=200, headers={**CORS, 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'})
            if r.request.method == 'GET': return r.fulfill(body=up[-1], content_type='image/webp', headers=CORS)
            corpo = r.request.post_data_buffer; k = corpo.find(b'RIFF')  # o envio vem em multipart; separa só o WebP
            up.append(corpo[k:k + 8 + int.from_bytes(corpo[k+4:k+8], 'little')]); r.fulfill(json={'Key': 'x', 'path': 'x', 'id': '1'}, headers=CORS)
        ctx.route('**/storage/v1/object/**', sto)
    for nome, opt in (('celular', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)), ('computador', dict(viewport={'width': 1366, 'height': 860}, device_scale_factor=2))):
        print(nome); mock.products[PID]['img'] = ''; up.clear()
        ctx = b.new_context(**opt); rotas(ctx); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda x: x.accept())
        pg.goto(URL + '#/loja'); pg.wait_for_timeout(1200)
        pg.fill('#lkName', ADMIN_EMAIL); pg.fill('#lkPass', ADMIN_PASS); pg.evaluate("$('lockForm').requestSubmit()"); pg.wait_for_timeout(1500)
        pg.evaluate("showTab('prods')"); pg.wait_for_timeout(300)
        abre = lambda i=PID: (pg.evaluate("id => { if ($('prodDialog').open) $('prodDialog').close(); openProd(prodById(id)); }", i), pg.wait_for_timeout(200))
        def usa(l): pg.fill('#pUrl', l); pg.click('#pUrlBtn'); pg.wait_for_function("!$('pUrlBtn').disabled"); return pg.inner_text('#pUrlMsg')
        abre()
        ok('https://' in usa('foto.jpg') and pg.evaluate("editImg") == '', 'texto que não é link é recusado')
        ok('não abriu uma foto' in usa('https://pagina.test/produto') and pg.evaluate("editImg") == '', 'link de página avisa o que fazer')
        pg.evaluate("$('prodForm').requestSubmit()")
        ok(pg.is_visible('#pErr') and 'link da foto' in pg.inner_text('#pErr'), 'não salva com link esquecido no campo')
        ok('salvar' in usa('http://livre.test/a.png') and pg.evaluate("editImg").startswith('data:image/webp'), 'site liberado (http vira https): foto copiada')
        lado = pg.evaluate("new Promise(r => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = editImg; })")
        ok(lado[0] == lado[1] <= 500, 'foto quadrada, até 500 px')
        abre(); ok('salvar' in usa('https://bloqueia.test/a.png') and pg.evaluate("editImg").startswith('data:image/webp'), 'site que bloqueia: foto copiada')
        ok(pediu and 'url=https%3A%2F%2Fbloqueia.test%2Fa.png' in pediu[-1], 'a cópia veio pelo wsrv.nl')
        abre(); ok('salvar' in usa('https://www.google.com/imgres?imgurl=https%3A%2F%2Flivre.test%2Fa.png&x=1'), 'link do Google Imagens')
        abre(); m = usa('https://socru.test/a"b.png'); ok('não deixa guardar' in m and pg.evaluate("editImg") == 'https://socru.test/a%22b.png', 'último caso: usa o link como está, sem aspas no HTML')
        abre(); pg.evaluate("$('pUrl').value = 'https://livre.test/a.png'; fotoPorLink(); $('prodDialog').close(); openProd(products.find(x => x.id !== '" + PID + "'))"); pg.wait_for_timeout(600)
        ok(pg.evaluate("editImg") == '', 'fechou no meio: a foto não vai para outro produto')
        abre(); pg.evaluate("t => { const d = new DataTransfer(); $('pUrl').focus(); $('pUrl').value = t; $('pUrl').dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true})); }", 'https://bloqueia.test/a.png'); pg.wait_for_timeout(700)
        ok(pg.evaluate("editImg").startswith('data:'), 'colar já busca a foto sozinho')
        pg.evaluate("document.querySelector('.urlrow').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200)
        ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth && $('prodForm').scrollWidth <= $('prodForm').clientWidth + 1"), 'nada passa da largura da tela')
        if PRINTS: pg.wait_for_timeout(5000); pg.screenshot(path=f'{PRINTS}/1-painel-{nome}.png')
        pg.evaluate("$('prodForm').requestSubmit()"); pg.wait_for_timeout(1200)
        ok(len(up) == 1 and '/storage/v1/object/public/produtos/' in mock.products[PID]['img'], 'salvar guarda a cópia na loja')
        # cliente
        c = b.new_context(**opt); rotas(c); q = c.new_page(); q.on('pageerror', lambda e: errs.append(str(e)))
        cat = mock.products[PID]['cat']
        q.goto(URL + '#/c/' + cat); q.wait_for_timeout(1800)
        sel = f".prod[data-id='{PID}']"; q.locator(sel).first.scroll_into_view_if_needed(); q.wait_for_timeout(900)
        r = q.evaluate("s => { const c = document.querySelector(s), m = c.querySelector('.pimg'), i = m.querySelector('img'), a = m.getBoundingClientRect(), b = i.getBoundingClientRect(); return [i.naturalWidth, a.height, b.height, b.bottom <= a.bottom + 1]; }", sel)
        ok(r[0] > 0 and r[3] and r[1] <= 200, f'foto fica dentro do cartão {r}')
        if PRINTS: q.screenshot(path=f'{PRINTS}/2-loja-{nome}.png')
        q.goto(URL + '#/p/' + PID); q.wait_for_timeout(1500)
        r = q.evaluate("() => { const m = document.querySelector('#prodDetail .pimg'), a = m.getBoundingClientRect(), b = m.querySelector('img').getBoundingClientRect(); return [a.height, b.height, b.height <= a.height + 1]; }")
        ok(r[2], f'foto fica dentro da página do produto {r}')
        if PRINTS: q.screenshot(path=f'{PRINTS}/3-produto-{nome}.png')
    b.close()
print('erros:', errs); print('FALHAS:', fails); sys.exit(bool(errs or fails))
