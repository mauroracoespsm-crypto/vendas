# Requer: pip install playwright opencv-python-headless. Uso: python3 tests/pix_pdv_auto_test.py [pasta_dos_prints]
# Pix automático no PDV: Itaú de mentira (rota da função "pix").
import sys, os, json, mimetypes, cv2, numpy as np
from playwright.sync_api import sync_playwright
ROOT='/home/user/vendas'; OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/pix_pdv_auto'; os.makedirs(OUT, exist_ok=True)
def route(r):
    from urllib.parse import urlparse
    p=urlparse(r.request.url).path.lstrip('/') or 'index.html'; f=os.path.join(ROOT,p)
    if os.path.isdir(f): f=os.path.join(f,'index.html')
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
EMV='00020101021226900014br.gov.bcb.pix2568spi-qrcode.itau.com.br/pix/qr/v2/cobv/9d36b84f-c70b-478f-b95c-12729b90ca255204000053039865802BR5912MAURO RACOES6014CAMPINA GRANDE62070503***6304'
def crc(s):
    c=0xFFFF
    for ch in s.encode():
        c^=ch<<8
        for _ in range(8): c=((c<<1)^0x1021)&0xFFFF if c&0x8000 else (c<<1)&0xFFFF
    return '%04X'%c
EMV=EMV+crc(EMV)
st={'modo':'ligado','conf':0,'criar':[]}
def fn(r):
    if r.request.method=='OPTIONS': return r.fulfill(status=200, body='ok')
    b=json.loads(r.request.post_data or '{}'); a=b.get('action')
    assert r.request.headers.get('authorization')=='Bearer tok-teste'
    if st['modo']=='desligado': return r.fulfill(status=200, content_type='application/json', body=json.dumps({'error':'desligado'}))
    if a=='pdv_status': out={'ligado':True}
    elif a=='pdv_criar': st['criar'].append(b); out={'txid':'MP'+'a'*30,'emv':EMV,'valor':b['valor'],'expira':'2099-01-01T00:00:00Z'}
    elif a=='pdv_conferir':
        st['conf']+=1; out={'status':'paga','paid':True,'e2e':'E123'} if st['conf']>=st.get('pagaEm',2) else {'status':'ativa','paid':False}
    else: out={'error':'acao'}
    r.fulfill(status=200, content_type='application/json', body=json.dumps(out))
def decode(png):
    img=cv2.imdecode(np.frombuffer(png,np.uint8),cv2.IMREAD_COLOR); return cv2.QRCodeDetector().detectAndDecode(img)[0]
SIZES={'pc':dict(viewport={'width':1366,'height':768}),'tablet':dict(viewport={'width':1280,'height':800},has_touch=True),'celular':dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)}
SETUP="""()=>{window.mauroNuvemToken=async()=>'tok-teste'; localStorage.removeItem('mauro.pixqr.auto'); loadDemo(); abrirCaixa(45); showTab('pdv'); const p=products[1]; addCart(p.id,p.apres[0].id); const q=products[4]; addCart(q.id,q.apres[0].id); const f=document.getElementById('feedback'); if(f){f.textContent='';f.className=''}}"""
ok=True
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome,o in SIZES.items():
        st.update(modo='ligado',conf=0,criar=[],pagaEm=99)
        ctx=b.new_context(device_scale_factor=2 if len(sys.argv)>1 else 1, **o); ctx.route('https://loja.test/**',route); ctx.route('https://enjzzwhjvgxiihmteuyu.supabase.co/functions/v1/pix',fn)
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto('https://loja.test/app/index.html'); pg.wait_for_timeout(2500)
        fr=[f for f in pg.frames if f.url.endswith('pdv.html')][0]
        fr.evaluate(SETUP); pg.wait_for_timeout(400); fr.evaluate("()=>escolhePag('Pix')"); pg.wait_for_timeout(300)
        fr.click('#pixQrBtn'); fr.wait_for_selector('.pxauto'); pg.wait_for_timeout(300)
        code=decode(pg.screenshot(path=f'{OUT}/4-automatico-{nome}.png'))
        print(nome,'QR dinamico lido:', code==EMV, 'criar:', st['criar'][-1])
        ok&= code==EMV and abs(st['criar'][-1]['valor']-173)<1e-9
        st['pagaEm']=st['conf']+1; fr.wait_for_selector('.pxpago', timeout=8000); pg.wait_for_timeout(500)
        pg.screenshot(path=f'{OUT}/5-pix-recebido-{nome}.png')
        pg.wait_for_timeout(1500)
        s=fr.evaluate("()=>{const s=sales[sales.length-1]; return s && {pag:s.pag,total:s.total,pixAuto:s.pixAuto}}")
        print(' venda:', s); ok&= bool(s) and s['pag']=='Pix' and s['pixAuto']['txid'].startswith('MP')
        if nome=='pc':
            pg.screenshot(path=f'{OUT}/x-finalizada.png')
            # Dividido com Pix automático
            fr.evaluate("()=>{document.getElementById('dlg').close(); const p=products[1]; addCart(p.id,p.apres[0].id); escolhePag('Dividido');}")
            fr.fill('#dv0','100'); fr.fill('#dv1','65'); pg.wait_for_timeout(300); st.update(conf=0,pagaEm=1)
            fr.click('#pixQrBtn'); fr.wait_for_selector('.pxpago', timeout=8000)
            print(' dividido valor enviado:', st['criar'][-1]['valor'], 'vendas antes OK:', fr.evaluate("()=>sales.length"))
            ok&= st['criar'][-1]['valor']==65
            fr.click('.pxpago .pxok'); pg.wait_for_timeout(300); ok&= fr.evaluate("()=>document.getElementById('pixTela').hidden")
            # desligado -> QR fixo
            st['modo']='desligado'; fr.evaluate("()=>escolhePag('Pix')"); pg.wait_for_timeout(200)
            fr.click('#pixQrBtn'); fr.wait_for_selector('.pxaviso'); pg.wait_for_timeout(300)
            code=decode(pg.screenshot()); print(' desligado usa QR fixo:', '46731696000127' in code, 'cache:', fr.evaluate("()=>localStorage.getItem('mauro.pixqr.auto')"))
            ok&= '46731696000127' in code
            fr.click('.pxdados'); pg.wait_for_timeout(600); pg.screenshot(path=f'{OUT}/x-dados-desligado.png'); fr.click('.pxvolta')
        print(' erros', errs); ok&= not errs; ctx.close()
    b.close()
print('TUDO OK' if ok else 'FALHOU')
