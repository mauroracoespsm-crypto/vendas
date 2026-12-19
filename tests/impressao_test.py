# Requer: pip install playwright. Uso: python3 tests/impressao_test.py [pasta_dos_prints]
# Notinha do tablet/celular saindo no computador da loja: fila de impressão (migration 019) de mentira, compartilhada
# entre dois aparelhos (o que manda e o "computador da impressora").
import sys, os, json, mimetypes, time, datetime
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
ROOT='/home/user/vendas'; OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/impressao'; os.makedirs(OUT, exist_ok=True)
SB='https://enjzzwhjvgxiihmteuyu.supabase.co'
def route(r):
    p=urlparse(r.request.url).path.lstrip('/') or 'index.html'; f=os.path.join(ROOT,p)
    if os.path.isdir(f): f=os.path.join(f,'index.html')
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
FILA=[]; st={'off':False}
def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def J(r, d, s=200): r.fulfill(status=s, content_type='application/json', body=json.dumps(d))
def sb(r):
    u=urlparse(r.request.url); path=u.path; q=parse_qs(u.query); m=r.request.method
    if m=='OPTIONS': return r.fulfill(status=200, body='')
    if st['off']: return r.abort()
    if path=='/rest/v1/pdv_impressao' and m=='POST':
        b=json.loads(r.request.post_data); assert set(b)<={'html','titulo','origem'}
        row={'id':len(FILA)+1,'html':b['html'],'titulo':b.get('titulo'),'origem':b.get('origem'),'criado':now(),'impresso_em':None,'impresso_por':None}
        FILA.append(row); return J(r,[row],201)
    if path=='/rest/v1/pdv_impressao':
        rows=FILA[:]
        if 'id' in q: rows=[x for x in rows if str(x['id'])==q['id'][0].split('.')[1]]
        else: rows=list(reversed(rows))[:20]
        sel=q.get('select',['*'])[0].split(',')
        return J(r,[{k:x[k] for k in sel} if sel!=['*'] else x for x in rows])
    if path=='/rest/v1/rpc/pdv_impressao_pegar':
        b=json.loads(r.request.post_data); out=[]
        for x in FILA:
            if not x['impresso_em'] and len(out)<5: x['impresso_em']=now(); x['impresso_por']=b['p_estacao']; out.append(x)
        return J(r,out)
    if path=='/rest/v1/rpc/pdv_ok': return J(r,True)
    if path=='/rest/v1/pdv_rec' and m in ('POST','PATCH'):  # nuvem do PDV: devolve o que recebeu, com número de versão
        b=json.loads(r.request.post_data); b=b if isinstance(b,list) else [b]; st['rev']=st.get('rev',0)+1
        return J(r,[{**x,'rev':st['rev'],'deleted':x.get('deleted',False)} for x in b])
    if path.startswith('/rest/v1/'): return J(r,[])
    return J(r,{})
SESS=json.dumps({'access_token':'tok','refresh_token':'r','expires_at':4102444800,'email':'dono@x.com'})
INIT="""(()=>{try{localStorage.setItem('mauro.nuvem.sessao',%s)}catch(e){} window.print=function(){const c=document.getElementById('cupom'); (window.top.__prints=window.top.__prints||[]).push(c?c.innerText:'')};})()"""%json.dumps(SESS)
SIZES={'computador':dict(viewport={'width':1366,'height':768}),'tablet':dict(viewport={'width':1280,'height':800},has_touch=True,user_agent='Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'),
       'celular':dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,user_agent='Mozilla/5.0 (Linux; Android 13; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36')}
DS=2 if len(sys.argv)>1 else 1
def abre(b, nome, modo):
    ctx=b.new_context(device_scale_factor=DS, timezone_id='America/Fortaleza', locale='pt-BR', **SIZES[nome])
    ctx.route('https://loja.test/**',route); ctx.route(SB+'/**',sb); ctx.add_init_script(INIT)
    ctx.add_init_script("localStorage.setItem('mauro.impressao', JSON.stringify({modo:%s,nome:''}))"%json.dumps(modo))
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('https://loja.test/app/index.html'); pg.wait_for_timeout(2500)
    fr=[f for f in pg.frames if f.url.endswith('pdv.html')][0]
    return ctx,pg,fr,errs
ok=True
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    pc,ppg,pfr,perr=abre(b,'computador','estacao')
    pfr.evaluate("()=>{loadDemo(); abrirCaixa(45); showTab('pdv'); const f=document.getElementById('feedback'); if(f){f.textContent='';f.className=''}}")
    ppg.wait_for_timeout(600)
    ppg.screenshot(path=f'{OUT}/1-computador-ligado.png')
    for nome in ['tablet','celular']:
        ctx,pg,fr,errs=abre(b,nome,'enviar')
        fr.evaluate("()=>{loadDemo(); abrirCaixa(45); showTab('cfg'); const f=document.getElementById('feedback'); if(f){f.textContent='';f.className=''}}")
        pg.wait_for_timeout(500); fr.locator('#impCfgBox').scroll_into_view_if_needed(); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/2-configuracao-{nome}.png')
        n0=len(FILA)
        fr.evaluate("()=>{showTab('pdv'); for(const i of [1,4]){const p=products[i]; addCart(p.id,p.apres[0].id);} escolhePag('Pix'); finishSale();}"); pg.wait_for_timeout(500)
        fr.click('#dPrint'); fr.wait_for_selector('#impAviso:not([hidden])'); pg.wait_for_timeout(700)
        pg.screenshot(path=f'{OUT}/3-mandou-{nome}.png')
        if nome=='tablet': fr.evaluate("()=>document.getElementById('dlg').close()")  # "Nova venda" com o aviso aberto
        fr.wait_for_selector('#impAviso.ok', timeout=12000); pg.wait_for_timeout(300)
        vis=fr.evaluate("()=>{const a=document.getElementById('impAviso'); const r=a.getBoundingClientRect(); return r.height>0 && document.elementFromPoint(r.x+r.width/2,r.y+10)?.closest('#impAviso')===a}")
        print(nome,'aviso visivel por cima:',vis); ok&= vis
        pg.screenshot(path=f'{OUT}/4-impresso-{nome}.png')
        local=pg.evaluate("()=>(window.__prints||[]).length")
        print(nome,'fila:',len(FILA)-n0,'titulo:',FILA[-1]['titulo'],'origem:',FILA[-1]['origem'],'imprimiu no aparelho:',local)
        ok&= len(FILA)-n0==1 and FILA[-1]['impresso_por']=='Computador' and local==0 and FILA[-1]['origem']==nome.capitalize()
        if nome=='celular':
            # sem internet: oferece imprimir aqui
            st['off']=True; fr.evaluate("()=>document.getElementById('dlg').open||showDone(sales[sales.length-1])")
            fr.click('#dPrint'); fr.wait_for_selector('#impAviso.erro', timeout=8000); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{OUT}/5-sem-internet-{nome}.png')
            print(fr.evaluate("()=>document.getElementById(\"impAviso\").outerHTML.slice(0,600)")); fr.locator("#impAviso button", has_text="Imprimir aqui").click(); pg.wait_for_timeout(200)
            local=pg.evaluate("()=>(window.__prints||[]).length"); print(' sem internet -> imprimiu aqui:',local); ok&= local==1; st['off']=False
        print(' erros',errs); ok&= not errs; ctx.close()
    prints=ppg.evaluate("()=>window.__prints||[]")
    print('computador imprimiu:',len(prints), [x[:60].replace('\n',' | ') for x in prints]); ok&= len(prints)==2 and 'COMPROVANTE' in prints[0]
    # html perigoso é limpo antes de imprimir
    FILA.append({'id':len(FILA)+1,'html':'<div onclick="x()">oi<img src=x onerror="window.top.__xss=1"><script>window.top.__xss=1</script><a href="javascript:1">link</a></div>','titulo':'x','origem':'?','criado':now(),'impresso_em':None,'impresso_por':None})
    ppg.wait_for_timeout(4000); cup=pfr.evaluate("()=>document.getElementById('cupom').innerHTML"); print(' limpo:',cup, 'xss:',ppg.evaluate("()=>window.__xss"))
    ok&= cup=='<div>oilink</div>' and not ppg.evaluate("()=>window.__xss")
    FILA.pop()
    # a última notinha de verdade, como sai no papel
    pfr.evaluate("()=>{const c=document.getElementById('cupom'); c.innerHTML=window.__ultima||c.innerHTML}")
    ppg.screenshot(path=f'{OUT}/6-computador-depois.png')
    ppg.click('#impPill'); pfr.wait_for_selector('#impTela .li'); ppg.wait_for_timeout(300)
    ppg.screenshot(path=f'{OUT}/7-fila-computador.png')
    pfr.click('#impFecha')
    pfr.evaluate("()=>{showTab('cfg')}"); ppg.wait_for_timeout(400); pfr.locator('#impCfgBox').scroll_into_view_if_needed(); ppg.wait_for_timeout(300)
    ppg.screenshot(path=f'{OUT}/8-configuracao-computador.png')
    # notinha como sai no papel (página do PDV em modo impressão)
    pfr.evaluate("(h)=>{const c=document.getElementById('cupom'); c.innerHTML=h; c.className='p80 f-negrito'}", FILA[0]['html'])
    ppg.emulate_media(media='print'); ppg.wait_for_timeout(300)
    pfr.locator('#cupom').screenshot(path=f'{OUT}/9-notinha-que-saiu.png'); ppg.emulate_media(media='screen')
    print(' erros pc',perr); ok&= not perr
    b.close()
print('TUDO OK' if ok else 'FALHOU')
