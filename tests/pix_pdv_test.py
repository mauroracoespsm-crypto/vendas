# Teste do QR code do Pix no PDV (app/pix.js): confere botão, QR lido por câmera (OpenCV), CRC e valor.
# Requer: pip install playwright opencv-python-headless. Uso: python3 tests/pix_pdv_test.py [pasta_dos_prints]
import sys, os, mimetypes, cv2, numpy as np
from playwright.sync_api import sync_playwright
ROOT='/home/user/vendas'; OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/pixtest'
def route(r):
    from urllib.parse import urlparse
    p=urlparse(r.request.url).path.lstrip('/') or 'index.html'
    f=os.path.join(ROOT,p)
    if os.path.isdir(f): f=os.path.join(f,'index.html')
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
def crc(s):
    c=0xFFFF
    for ch in s.encode():
        c^=ch<<8
        for _ in range(8): c=((c<<1)^0x1021)&0xFFFF if c&0x8000 else (c<<1)&0xFFFF
    return '%04X'%c
def decode(png):
    img=cv2.imdecode(np.frombuffer(png,np.uint8),cv2.IMREAD_COLOR)
    t,_,_=cv2.QRCodeDetector().detectAndDecode(img); return t
SIZES={'pc':dict(viewport={'width':1366,'height':768}),'tablet':dict(viewport={'width':1280,'height':800},has_touch=True),'celular':dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome,o in SIZES.items():
        ctx=b.new_context(device_scale_factor=2 if len(sys.argv)>1 else 1, **o); ctx.route('https://loja.test/**',route)
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto('https://loja.test/app/index.html'); pg.wait_for_timeout(2500)
        fr=[f for f in pg.frames if f.url.endswith('pdv.html')][0]
        fr.evaluate("()=>{loadDemo(); abrirCaixa(45); showTab('pdv'); const p=products[1]; addCart(p.id,p.apres[0].id); const q=products[4]; addCart(q.id,q.apres[0].id);}")
        pg.wait_for_timeout(500)
        fr.evaluate("()=>{const f=document.getElementById('feedback'); if(f){f.textContent='';f.className=''}}")
        fr.evaluate("()=>escolhePag('Pix')"); pg.wait_for_timeout(600)
        assert fr.evaluate("()=>{const b=document.getElementById('pixQrBtn'); return b && !b.hidden}"), 'sem botao'
        if nome=='celular': fr.evaluate("()=>document.getElementById('pixQrBtn').scrollIntoView({block:'center'})")
        pg.screenshot(path=f'{OUT}/1-botao-{nome}.png'); 
        fr.click('#pixQrBtn'); pg.wait_for_timeout(500)
        png=pg.screenshot(path=f'{OUT}/2-qrcode-{nome}.png')
        tot=fr.evaluate("()=>calc().total")
        code=decode(pg.screenshot(clip=None)) or decode(fr.locator('.pxqr').screenshot())
        print(nome,'total',tot,'QR:',code)
        assert code and crc(code[:-4])==code[-4:], 'crc'
        assert ('54%02d%.2f'%(len('%.2f'%tot),tot)) in code and '46731696000127' in code
        if nome=='pc':
            fr.click('.pxdados'); pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/x-dados.png'); fr.click('.pxvolta'); pg.wait_for_timeout(300)
            pg.keyboard.press('F9'); pg.wait_for_timeout(800)
            print('venda feita:', fr.evaluate("()=>sales.length && sales[sales.length-1].pag"), 'tela fechada', fr.evaluate("()=>document.getElementById('pixTela').hidden"))
            pg.screenshot(path=f'{OUT}/x-finalizada.png')
            # dividido
            fr.evaluate("()=>{document.getElementById('dlg').close(); const p=products[1]; addCart(p.id,p.apres[0].id); escolhePag('Dividido');}"); pg.wait_for_timeout(300)
            fr.fill('#dv0','100'); fr.fill('#dv1','65'); pg.wait_for_timeout(400)
            print('dividido botao:', fr.evaluate("()=>document.getElementById('pixQrBtn').textContent"))
            fr.evaluate("()=>escolhePag('Dinheiro')"); pg.wait_for_timeout(300)
            print('dinheiro escondido:', fr.evaluate("()=>document.getElementById('pixQrBtn').hidden"))
        print('erros', errs); ctx.close()
    b.close()
