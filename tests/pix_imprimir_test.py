# Notinha com o QR code que sai sozinha ao apertar "Mostrar QR code" na tela do Pix no PDV (app/pix.js + app/impressao.js): QR fixo e do Itaú, em 58 e 80 mm,
# neste aparelho e pela fila do computador da loja. O QR é lido de volta da notinha como sai no papel (PDF a 203 dpi).
# Requer: pip install playwright opencv-python-headless pymupdf. Uso: python3 tests/pix_imprimir_test.py [pasta_dos_prints]
import sys, os, json, mimetypes, datetime, cv2, pymupdf, numpy as np
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/pix-imprimir'; os.makedirs(OUT, exist_ok=True)
SB='https://enjzzwhjvgxiihmteuyu.supabase.co'; FILA=[]; st={'auto':False}
def now(m=0): return (datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(minutes=m)).isoformat()
def crc(s):
    c=0xFFFF
    for ch in s.encode():
        c^=ch<<8
        for _ in range(8): c=((c<<1)^0x1021)&0xFFFF if c&0x8000 else (c<<1)&0xFFFF
    return '%04X'%c
F=lambda i,v:'%s%02d%s'%(i,len(v),v)
def emv(v):   # cobrança dinâmica: código bem mais comprido que o fixo
    s=F('00','01')+F('01','12')+F('26',F('00','br.gov.bcb.pix')+F('25','qrcodepix.itau.com.br/qr/v2/cobv/0f3a9c1e-7b52-4d18-9a60-5c2e8b7d4f11'))+F('52','0000')+F('53','986')+F('54','%.2f'%v)+F('58','BR')+F('59','MAURO RACOES')+F('60','CAMPINA GRANDE')+F('62',F('05','***'))+'6304'
    return s+crc(s)
def J(r,d,s=200): r.fulfill(status=s, content_type='application/json', headers={'Access-Control-Allow-Origin':'*'}, body=json.dumps(d))
def route(r):
    p=urlparse(r.request.url).path.lstrip('/'); f=os.path.join(ROOT,p)
    if not os.path.isfile(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
def sb(r):
    path=urlparse(r.request.url).path; m=r.request.method
    if m=='OPTIONS': return r.fulfill(status=200, headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}, body='')
    b=json.loads(r.request.post_data or 'null') if m!='GET' else None
    if path=='/functions/v1/pix':
        if not st['auto']: return J(r,{'error':'desligado'})
        if b['action']=='pdv_criar': st['emv']=emv(b['valor']); return J(r,{'txid':'MP1','emv':st['emv'],'expira':now(30),'paid':False})
        return J(r,{'paid':False,'status':'aberta'})
    if path=='/rest/v1/pdv_impressao' and m=='POST':
        FILA.append({'id':len(FILA)+1,**b,'criado':now(),'impresso_em':None,'impresso_por':None}); return J(r,[FILA[-1]],201)
    if path=='/rest/v1/pdv_impressao': q=parse_qs(urlparse(r.request.url).query).get('id'); return J(r,[x for x in FILA if not q or 'eq.%d'%x['id']==q[0]])
    if path=='/rest/v1/rpc/pdv_impressao_pegar':
        out=[x for x in FILA if not x['impresso_em']]
        for x in out: x.update(impresso_em=now(), impresso_por=b['p_estacao'])
        return J(r,out)
    if path=='/rest/v1/rpc/pdv_ok': return J(r,True)
    if path=='/rest/v1/pdv_rec' and b:
        st['rev']=st.get('rev',0)+1; return J(r,[{**x,'rev':st['rev'],'deleted':False} for x in (b if isinstance(b,list) else [b])])
    return J(r,[] if path.startswith('/rest/') else {})
SESS=json.dumps({'access_token':'tok','refresh_token':'r','expires_at':4102444800,'email':'dono@x.com'})
INIT="""localStorage.setItem('mauro.nuvem.sessao',%s); window.print=function(){const c=document.getElementById('cupom'); window.top.__out=(window.top.__out||[]).concat({html:c.innerHTML,cls:c.className})};"""%json.dumps(SESS)
UA='Mozilla/5.0 (Linux; Android 13; SM-%s) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 %sSafari/537.36'
SIZES={'pc':dict(viewport={'width':1366,'height':768}),'tablet':dict(viewport={'width':1280,'height':800},has_touch=True,user_agent=UA%('X200','')),
       'celular':dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,user_agent=UA%('A145M','Mobile '))}
def papel(ctx, out, nome):
    """imprime a notinha com o CSS de verdade do pdv.html e lê o QR no papel, em preto e branco a 203 dpi"""
    mm=58 if 'p58' in out['cls'] else 80
    css=open(ROOT+'/app/pdv.html',encoding='utf8').read().split('<style>')[1].split('</style>')[0]
    pg=ctx.new_page(); pg.set_content('<style>'+css+'</style><div id="cupom" class="'+out['cls']+'">'+out['html']+'</div>')
    pdf=pg.pdf(width=f'{mm}mm', height='130mm', print_background=True); pg.close()
    d=pymupdf.open(stream=pdf); assert len(d)==1, 'mais de uma página'
    x=d[0].get_pixmap(dpi=203, colorspace='gray'); im=np.frombuffer(x.samples,np.uint8).reshape(x.h,x.stride)[:,:x.w]
    bw=((im>127)*255).astype('uint8'); cols=np.where((bw==0).any(0))[0]; rows=np.where((bw==0).any(1))[0]
    a,z=cols[0]/8,cols[-1]/8; util=48 if mm==58 else 72
    assert a>=(mm-util)/2-.3 and z<=mm-(mm-util)/2+.3, ('fora da área útil',a,z)
    cv2.imwrite(f'{OUT}/{nome}.png', cv2.resize(bw[:rows[-1]+24],None,fx=2,fy=2,interpolation=0))
    big=cv2.resize(bw,None,fx=3,fy=3,interpolation=0)
    return cv2.QRCodeDetector().detectAndDecode(big)[0], (round(a,1),round(z,1))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    def abre(nome, modo, largura):
        ctx=b.new_context(device_scale_factor=2 if len(sys.argv)>1 else 1, timezone_id='America/Fortaleza', locale='pt-BR', **SIZES[nome])
        ctx.route('https://loja.test/**',route); ctx.route(SB+'/**',sb); ctx.add_init_script(INIT)
        ctx.add_init_script("localStorage.setItem('mauro.impressao',JSON.stringify({modo:'%s',nome:''}))"%modo)
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.goto('https://loja.test/app/index.html'); pg.wait_for_timeout(2500)
        fr=[f for f in pg.frames if f.url.endswith('pdv.html')][0]
        fr.evaluate("l=>{loadDemo(); cfg.papel=l; abrirCaixa(45); showTab('pdv')}",largura); return ctx,pg,fr,errs
    def tela(pg,fr):
        fr.evaluate("()=>{for(const i of [1,4]){const p=products[i]; addCart(p.id,p.apres[0].id)} escolhePag('Pix'); const f=document.getElementById('feedback'); f.textContent=''; f.className=''}")
        pg.wait_for_timeout(400); fr.click('#pixQrBtn'); fr.wait_for_selector('.pxprint'); pg.wait_for_timeout(700); return fr.evaluate("()=>calc().total")
    # 1) direto neste aparelho: fixo e Itaú, 58 e 80 mm
    for auto in (False,True):
        for l in ('58','80'):
            st['auto']=auto; ctx,pg,fr,errs=abre('pc','aqui',l); tot=tela(pg,fr); tipo='itau' if auto else 'fixo'
            if l=='58': pg.screenshot(path=f'{OUT}/tela-{tipo}-pc.png')
            out=pg.evaluate("()=>window.__out"); assert len(out)==1
            code,larg=papel(ctx,out[0],f'notinha-{tipo}-{l}mm')
            assert code and code[-4:]==crc(code[:-4]) and '54%02d%.2f'%(len('%.2f'%tot),tot) in code, ('QR',code)
            assert (code==st['emv']) if auto else '46731696000127' in code
            assert ('Pague até as' in out[0]['html'])==auto
            assert not fr.evaluate("()=>document.getElementById('pixTela').hidden") and fr.evaluate("()=>sales.length===0||!sales.at(-1).pixAuto")
            n=lambda: len(pg.evaluate("()=>window.__out"))
            fr.click('.pxvolta'); fr.click('#pixQrBtn'); pg.wait_for_timeout(600); assert n()==1, 'reabrir gastou papel'
            assert fr.inner_text('.pxprint')=='Imprimir de novo'; fr.click('.pxprint'); assert n()==2
            if l=='58' and not auto:
                fr.click('.pxok'); pg.wait_for_timeout(500); fr.evaluate("()=>document.getElementById('dlg').close()")
                tela(pg,fr); assert n()==3, 'outra venda de mesmo valor tem que imprimir'
                fr.click('.pxdados'); pg.wait_for_timeout(500); pg.screenshot(path=f'{OUT}/dados.png'); fr.uncheck('#pxI'); fr.click('.pxok'); pg.wait_for_timeout(500)
                fr.click('.pxvolta'); fr.evaluate("()=>{const p=products[1]; addCart(p.id,p.apres[0].id)}"); pg.wait_for_timeout(300)
                fr.click('#pixQrBtn'); pg.wait_for_timeout(600); assert n()==3 and fr.inner_text('.pxprint')=='Imprimir QR code', 'desligado imprimiu'
            print('aqui',tipo,l+'mm','ok, tinta de',*larg,'mm'); assert not errs,errs; ctx.close()
    # 2) tablet e celular pela fila; o computador (58 mm) desenha o QR
    st['auto']=False; pc,ppg,pfr,perr=abre('pc','estacao','58')
    for i,nome in enumerate(('tablet','celular')):
        ctx,pg,fr,errs=abre(nome,'enviar','80'); tot=tela(pg,fr); pg.screenshot(path=f'{OUT}/tela-fixo-{nome}.png')
        fr.wait_for_selector('#impAviso.ok',timeout=12000); pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/impresso-{nome}.png')
        assert FILA[-1]['titulo']=='QR code do Pix' and not pg.evaluate("()=>window.__out")
        out=ppg.evaluate("()=>window.__out"); assert len(out)==i+1
        assert 'p58' in out[-1]['cls']
        code,larg=papel(pc,out[-1],f'fila-{nome}-58mm'); assert '54%02d%.2f'%(len('%.2f'%tot),tot) in code and code[-4:]==crc(code[:-4])
        print('fila',nome,'ok'); assert not errs,errs; ctx.close()
    assert not perr,perr; b.close()
print('TUDO OK')
