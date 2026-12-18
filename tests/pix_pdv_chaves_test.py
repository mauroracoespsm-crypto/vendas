# Chaves do Itaú pelo PDV (app/pix.js → função "pix", ações de dono). Servidor de mentira.
# Requer: pip install playwright. Uso: python3 tests/pix_pdv_chaves_test.py [pasta_dos_prints]
import sys, os, json, mimetypes
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/pix_pdv_chaves'; os.makedirs(OUT, exist_ok=True)
def route(r):
    from urllib.parse import urlparse
    p=urlparse(r.request.url).path.lstrip('/') or 'index.html'; f=os.path.join(ROOT,p)
    if os.path.isdir(f): f=os.path.join(f,'index.html')
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
st={}
def reset(): st.clear(); st.update(cfg={'client_id':False,'client_secret':False,'cert':False,'key':False,'chave':None,'ligado':False,'ultimo_erro':None}, salvos=[], aal2=False)
CERT='-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n'; KEY='-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----\n'
def fn(r):
    if r.request.method=='OPTIONS': return r.fulfill(status=200, body='ok')
    b=json.loads(r.request.post_data or '{}'); a=b.get('action'); tok=(r.request.headers.get('authorization') or '')[7:]
    J=lambda o,s=200: r.fulfill(status=s, content_type='application/json', body=json.dumps(o))
    if a in ('pdv_status',): return J({'ligado':st['cfg']['ligado']})
    if a in ('status','salvar','testar','desligar'):
        if tok=='tok-caixa' or (tok=='tok-mfa' and not st['aal2']): return J({'error':'Só o administrador.'},403)
        c=st['cfg']
        if a=='salvar':
            st['salvos'].append(b)
            for k in ('client_id','client_secret','cert','key'):
                if b.get(k): c[k]=True
            if b.get('chave'): c['chave']=b['chave']
            c['ligado']=False
        if a=='testar':
            if not all(c[k] for k in ('client_id','client_secret','cert','key')): return J({**c,'ok':False,'msg':'Faltam dados: preencha todos os campos e salve.'})
            c['ligado']=True; return J({**c,'ok':True,'msg':'Pix automático ligado.'})
        if a=='desligar': c['ligado']=False
        return J(c)
    J({'error':'acao'},400)
SIZES={'pc':dict(viewport={'width':1366,'height':768}),'tablet':dict(viewport={'width':1280,'height':800},has_touch=True),'celular':dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)}
ok=True
def check(cond, txt):
    global ok; print(('OK   ' if cond else 'FALHA ')+txt); ok&=bool(cond)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome,o in SIZES.items():
        reset()
        ctx=b.new_context(device_scale_factor=2 if len(sys.argv)>1 else 1, **o); ctx.route('https://loja.test/**',route); ctx.route('https://enjzzwhjvgxiihmteuyu.supabase.co/functions/v1/pix',fn)
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto('https://loja.test/app/index.html'); pg.wait_for_timeout(2500)
        fr=[f for f in pg.frames if f.url.endswith('pdv.html')][0]
        fr.evaluate("()=>{window.mauroNuvemToken=async()=>window.__tok||'tok-dono'; abrirCaixa(45); showTab('cfg');}"); pg.wait_for_timeout(400)
        check(fr.locator('#pxCfgBox').count()==1, nome+': quadro Pix nas Configurações')
        if nome=='pc':
            fr.locator('#pxCfgBox').scroll_into_view_if_needed(); pg.screenshot(path=f'{OUT}/7-configuracoes-pc.png')
            # caixa (não é dono)
            fr.evaluate("()=>{window.__tok='tok-caixa'}"); fr.click('#pxCfgItau'); fr.wait_for_selector('text=Só o dono pode mexer'); check(True,'caixa recebe "só o dono"')
            fr.click('.pxvolta'); pg.wait_for_timeout(200); fr.evaluate("()=>{document.getElementById('pixTela').hidden=true}")
            # dono com código do celular
            fr.evaluate("()=>{window.__tok='tok-mfa'; window.mauroNuvemCodigo=async c=>{ if(!c) return true; if(c!=='123456') throw Object.assign(Error('codigo'),{codigo:true}); window.__aal2=true; return true; }}")
            fr.click('#pxCfgItau'); fr.wait_for_selector('#ixCod'); fr.fill('#ixCod','111111'); fr.click('.pxok'); fr.wait_for_selector('text=Código errado'); check(True,'código errado avisa')
            st['aal2']=True; fr.fill('#ixCod','123456'); fr.click('.pxok'); fr.wait_for_selector('#ixCid'); check(True,'código certo abre as chaves')
            fr.evaluate("()=>{window.__tok='tok-dono'}")
        else:
            fr.click('#pxCfgItau'); fr.wait_for_selector('#ixCid')
        pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/8-chaves-vazio-{nome}.png')
        fr.fill('#ixCid','cid-teste'); fr.fill('#ixSec','segredo-teste')
        fr.set_input_files('#ixCert', files=[{'name':'loja.crt','mimeType':'text/plain','buffer':CERT.encode()}])
        fr.set_input_files('#ixKey', files=[{'name':'loja.key','mimeType':'text/plain','buffer':KEY.encode()}])
        fr.click('.pxsalva'); fr.wait_for_selector('text=Guardado. Agora toque')
        sv=st['salvos'][-1]; check(sv['client_id']=='cid-teste' and sv['client_secret']=='segredo-teste' and sv['cert']==CERT and sv['key']==KEY and sv['chave']=='46731696000127', nome+': salvar manda tudo certo')
        check(fr.evaluate("()=>!JSON.stringify(localStorage).includes('segredo-teste')"), nome+': segredo não fica no aparelho')
        fr.click('.pxok'); fr.wait_for_selector('.pxestado.pxon'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/9-chaves-ligado-{nome}.png'); check(st['cfg']['ligado'], nome+': testar e ligar')
        fr.click('.pxvolta'); fr.wait_for_selector('#pxAutoSt >> text=ligado'); check(True, nome+': Dados do Pix mostra ligado')
        fr.click('.pxitau'); fr.wait_for_selector('.pxdesl'); fr.click('.pxdesl'); fr.wait_for_selector('.pxestado.pxoff'); check(not st['cfg']['ligado'], nome+': desligar')
        fr.click('.pxvolta'); pg.wait_for_timeout(200); fr.click('.pxvolta'); pg.wait_for_timeout(200)
        check(fr.evaluate("()=>document.getElementById('pixTela').hidden"), nome+': Voltar fecha (veio das Configurações)')
        check(not errs, nome+': sem erros '+str(errs)); ctx.close()
    b.close()
print('TUDO OK' if ok else 'FALHOU')
