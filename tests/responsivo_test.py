# Confere a loja em computador, notebook, tablet e celular (sem rolagem para o lado) e se a foto enviada pelo painel vira WebP.
import sys, os, base64; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from mock_sb import Mock, attach, ADMIN_EMAIL, ADMIN_PASS
URL = 'file://' + os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/index.html'
OUT = os.environ.get('SHOTS', '/tmp/shots')
errs = []; fails = []
def ok(c, m):
    print(('  OK  ' if c else '  FALHA ') + m)
    if not c: fails.append(m)
TELAS = [('computador', dict(viewport={'width': 1920, 'height': 1080})),
         ('notebook', dict(viewport={'width': 1366, 'height': 768})),
         ('tablet', dict(viewport={'width': 820, 'height': 1180}, is_mobile=True, has_touch=True)),
         ('celular', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)),
         ('celular-pequeno', dict(viewport={'width': 360, 'height': 740}, is_mobile=True, has_touch=True))]
PAGINAS = [('inicio', '#/'), ('produtos', '#/c/all'), ('produto', '#/p/p01'), ('carrinho', '#/carrinho'), ('finalizar', '#/finalizar')]
mock = Mock()
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, opts in TELAS:
        ctx = b.new_context(**opts); attach(ctx, mock); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append((nome, str(e))))
        pg.goto(URL); pg.wait_for_timeout(1500)
        pg.evaluate("cart=[{pid:'p01',vi:0,qty:1,at:1}]; saveCart()")
        for pn, h in PAGINAS:
            pg.evaluate("go(%r)" % h); pg.wait_for_timeout(500)
            w = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
            ok(w[0] <= w[1], '%s / %s sem rolagem para o lado (%s <= %s)' % (nome, pn, w[0], w[1]))
            if pn in ('inicio', 'produtos'): pg.screenshot(path='%s/%s-%s.png' % (OUT, nome, pn))
        ctx.close()
    # foto de produto enviada pelo painel vira WebP
    ctx = b.new_context(viewport={'width': 1366, 'height': 900}); attach(ctx, mock); pa = ctx.new_page()
    pa.on('pageerror', lambda e: errs.append(('adm', str(e)))); pa.on('dialog', lambda d: d.accept())
    pa.goto(URL + '#/loja'); pa.wait_for_timeout(1500)
    pa.fill('#lkName', ADMIN_EMAIL); pa.fill('#lkPass', ADMIN_PASS); pa.evaluate("$('lockForm').requestSubmit()"); pa.wait_for_timeout(1500)
    pa.evaluate("showTab('prods'); openProd(prodById('p01'))"); pa.wait_for_timeout(300)
    png = pa.evaluate("(()=>{const c=document.createElement('canvas');c.width=800;c.height=600;const x=c.getContext('2d');x.fillStyle='#c33';x.fillRect(0,0,800,600);x.fillStyle='#fff';x.fillRect(100,100,300,200);return c.toDataURL('image/png').split(',')[1]})()")
    pa.set_input_files('#pFoto', files=[{'name': 'foto.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(png)}]); pa.wait_for_timeout(800)
    ok(pa.evaluate("editImg.startsWith('data:image/webp')"), 'foto do produto é convertida para WebP')
    ok(pa.evaluate("(()=>{const i=new Image();i.src=editImg;return Math.max(i.naturalWidth,i.naturalHeight)})()") <= 500, 'foto reduzida para no máximo 500 px')
    ctx.close()
print('erros:', errs); print('FALHAS:', fails)
