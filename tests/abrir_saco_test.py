# Requer: pip install playwright. Uso: python3 tests/abrir_saco_test.py [pasta_dos_prints [computador|tablet|celular]]
# Abrir saco direto no caixa (app/abrir-saco.js): botão no item a granel sem estoque, sempre o saco de maior kg.
import sys, os, mimetypes
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
ROOT='/home/user/vendas'; OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/abrir-saco'; os.makedirs(OUT, exist_ok=True)
def route(r):
    p=urlparse(r.request.url).path.lstrip('/') or 'index.html'; f=os.path.join(ROOT,p)
    if os.path.isdir(f): f=os.path.join(f,'index.html')
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
UA='Mozilla/5.0 (Linux; Android 13; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36'
SIZES={'computador':dict(viewport={'width':1366,'height':768}),
       'tablet':dict(viewport={'width':1280,'height':800},has_touch=True),
       'celular':dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,user_agent=UA)}
DS=2 if len(sys.argv)>1 else 1
# produto igual ao do print do dono; o saco de 10 kg vem primeiro na lista de propósito
MONTA="""(o)=>{ const p=products.find(x=>x.granel&&x.granel.ativo); p.nome='EVOLUT GATOS ADULTO - CARNE E FRANGO';
  p.apres=o.apres.map(a=>({ean:'',preco:200,minimo:0,custo:0,...a})); Object.assign(p.granel,{precoKg:10,estoque:o.gr,custoKg:1}); delete p.granel.promo;
  cart=[]; movs.length=0; addGranel(p,{cent:1000,kg:1,at:new Date().toISOString()}); (o.mais||[]).forEach(a=>addCart(p.id,a)); renderCart();
  const f=document.getElementById('feedback'); f.textContent=''; window.__p=p.id; }"""
S10={'id':'s10','nome':'Pacote','peso':10,'estoque':50,'custo':80}; S25={'id':'s25','nome':'Pacote','peso':25,'estoque':3,'custo':165}
EST="()=>{const p=prodById(__p);return {g:p.granel.estoque,ck:p.granel.custoKg,s:Object.fromEntries(p.apres.map(a=>[a.id,a.estoque])),m:movs.map(m=>[m.tipo,m.qtd,m.parte,m.un])}}"
ok=True
def chk(c,msg):
    global ok
    print(('ok   ' if c else 'FALHA ')+msg); ok&=bool(c)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome in (sys.argv[2:] or SIZES):
        ctx=b.new_context(device_scale_factor=DS, timezone_id='America/Fortaleza', locale='pt-BR', **SIZES[nome])
        ctx.route('https://loja.test/**',route); ctx.route(lambda u: 'loja.test' not in u, lambda r: r.abort())
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto('https://loja.test/app/index.html#pdv'); pg.wait_for_timeout(2500)
        fr=[f for f in pg.frames if f.url.endswith('pdv.html')][0]
        fr.evaluate("()=>{loadDemo(); abrirCaixa(45); showTab('pdv')}")
        def monta(apres,gr=0,mais=[]): fr.evaluate(MONTA,{'apres':apres,'gr':gr,'mais':mais}); pg.wait_for_timeout(200)
        bt=fr.locator('.absaco button')
        def foto(n):
            pg.wait_for_timeout(900)
            pg.screenshot(path=f'{OUT}/{n}-{nome}.png')
        monta([S10,S25],gr=5); chk(bt.count()==0, nome+': com estoque no granel não aparece botão')
        monta([S10,S25]); chk(bt.count()==1 and 'Abrir saco de 25 kg' in bt.inner_text(), nome+': botão oferece o de 25 kg, não o de 10')
        fr.fill('#sDesc','1,00'); fr.evaluate('totals()'); tot=fr.evaluate('calc().total')
        fr.evaluate("document.getElementById('citems').scrollIntoView({block:'center'})") if nome=='celular' else None; foto('1-botao')
        bt.click(); pg.wait_for_timeout(200)
        chk('1 saco de 25 kg' in fr.inner_text('#dlgBody') and '3 → 2' in fr.inner_text('#dlgBody'), nome+': janela confirma 1 saco de 25 kg')
        foto('2-confirmar')
        fr.click('#dlg [data-close]'); e=fr.evaluate(EST); chk(e['g']==0 and e['s']=={'s10':50,'s25':3}, nome+': fechar a janela não abre nada')
        bt.click(); fr.click('#dlgOk'); pg.wait_for_timeout(200); e=fr.evaluate(EST)
        chk(e['g']==25 and e['s']=={'s10':50,'s25':2} and e['ck']==6.6, nome+f': saiu 1 de 25 kg e entrou no granel {e}')
        chk(e['m']==[['abertura',-1,'Pacote · 25 kg','un'],['abertura',25,'granel','kg']], nome+': movimentações lançadas')
        chk(fr.evaluate('cart.length')==1 and fr.evaluate('calc().total')==tot and fr.input_value('#sDesc')=='1,00' and not fr.locator('#dlg').is_visible(), nome+': venda e desconto continuam iguais')
        chk('insuficiente' not in fr.inner_text('#citems') and bt.count()==0, nome+': aviso e botão somem')
        foto('3-aberto')
        chk(fr.evaluate("(()=>{const r=document.getElementById('citems').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()"), nome+': depois de abrir, a venda continua na tela')
        monta([S10,{**S25,'estoque':0}]); chk(bt.count()==0 and 'Sem saco de 25 kg' in fr.inner_text('.absaco'), nome+': maior zerado só avisa, não oferece o de 10')
        foto('4-maior-zerado')
        monta([S10,{**S25,'estoque':1}],mais=['s25']); chk(bt.count()==0, nome+': não abre o saco que já está sendo vendido na mesma venda')
        monta([]); chk(fr.locator('.absaco').count()==0, nome+': produto sem saco cadastrado fica como era')
        monta([S10,{**S25,'nome':'A'},{**S25,'id':'x25','nome':'B','estoque':7}]); bt.click()
        chk(fr.locator('#absQ option').all_inner_texts()==['A · 25 kg','B · 25 kg'], nome+': dois sacos de 25 kg: pergunta qual')
        fr.select_option('#absQ','x25'); fr.click('#dlgOk'); chk(fr.evaluate(EST)['s']=={'s10':50,'s25':3,'x25':6}, nome+': abre o escolhido')
        monta([S10,S25]); bt.click(); fr.evaluate("apById(prodById(__p),'s25').estoque=0"); fr.click('#dlgOk')
        chk(fr.locator('#dlgErr').is_visible() and fr.evaluate(EST)['g']==0, nome+': estoque mudou com a janela aberta: não abre')
        fr.click('#dlg [data-close]')
        chk(not errs, f'{nome}: sem erros {errs}'); ctx.close()
    b.close()
print('OK' if ok else 'FALHOU'); sys.exit(0 if ok else 1)
