# Requer: pip install playwright. Uso: python3 tests/whats_venda_test.py [pasta_dos_prints]
# Notinha da venda do PDV pelo WhatsApp (app/whats-venda.js): botão na "Venda finalizada!" e nos detalhes da venda.
import sys, os, mimetypes
from urllib.parse import urlparse, unquote
from playwright.sync_api import sync_playwright
ROOT='/home/user/vendas'; OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/whats'; os.makedirs(OUT, exist_ok=True)
def route(r):
    p=urlparse(r.request.url).path.lstrip('/') or 'index.html'; f=os.path.join(ROOT,p)
    if os.path.isdir(f): f=os.path.join(f,'index.html')
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
INIT="window.open=function(u){(window.top.__abriu=window.top.__abriu||[]).push(u);return null};"
SIZES={'computador':dict(viewport={'width':1366,'height':768}),
       'celular':dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,user_agent='Mozilla/5.0 (Linux; Android 13; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36')}
DS=2 if len(sys.argv)>1 else 1
ok=True
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome in SIZES:
        ctx=b.new_context(permissions=['clipboard-read','clipboard-write'], device_scale_factor=DS, timezone_id='America/Fortaleza', locale='pt-BR', **SIZES[nome])
        ctx.route('https://loja.test/**',route); ctx.route(lambda u: 'loja.test' not in u, lambda r: r.abort()); ctx.add_init_script(INIT)
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto('https://loja.test/app/index.html'); pg.wait_for_timeout(2500)
        fr=[f for f in pg.frames if f.url.endswith('pdv.html')][0]
        fr.evaluate("()=>{loadDemo(); abrirCaixa(45); showTab('pdv'); for(const i of [1,4,4]){const p=products[i]; addCart(p.id,p.apres[0].id);} escolhePag('Dinheiro'); const t=calc().total; document.getElementById('sRec').value=String(Math.ceil(t/50)*50).replace('.',','); totals(); finishSale(); const f=document.getElementById('feedback'); if(f){f.textContent='';f.className=''}}")
        pg.wait_for_timeout(800)
        fr.click('#wvBtn'); pg.wait_for_timeout(300)
        fr.fill('#wvFone','83998765432'); pg.wait_for_timeout(200)
        print(nome,'fone formatado:',fr.input_value('#wvFone'))
        fr.click('#wvCopy'); pg.wait_for_timeout(300)
        cl=pg.evaluate("()=>navigator.clipboard.readText()"); print(nome,'copiou:',fr.inner_text('#wvCopy'),'| linhas:',cl.count('\n'))
        ok&= 'Copiada' in fr.inner_text('#wvCopy') and cl==fr.input_value('#wvMsg') and cl.count('\n')>8
        fr.locator("#wvMsg").scroll_into_view_if_needed(); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/1-venda-finalizada-{nome}.png')
        fr.click('#wvGo'); pg.wait_for_timeout(300)
        u=pg.evaluate("()=>window.__abriu||[]")
        ok&= len(u)==1 and u[0].startswith('https://wa.me/5583998765432?text=')
        txt=unquote(u[0].split('text=')[1]); print(txt)
        ok&= 'ITENS' in txt and 'TOTAL:' in txt and 'Pagamento:' in txt and 'Troco:' in txt
        if nome=='computador': open(f'{OUT}/mensagem.txt','w').write(txt)
        # detalhes da venda (tela Vendas)
        fr.evaluate("()=>{document.getElementById('dlg').close(); openVenda(sales[sales.length-1].id)}"); pg.wait_for_timeout(500)
        ok&= fr.locator('#wvBtn').count()==1
        fr.click('#wvBtn'); fr.click('#wvGo'); pg.wait_for_timeout(200)
        u=pg.evaluate("()=>window.__abriu"); ok&= len(u)==2 and u[1].startswith('https://wa.me/?text=')
        if nome=='computador': fr.locator('#wvBtn').scroll_into_view_if_needed(); pg.screenshot(path=f'{OUT}/2-detalhes-da-venda-{nome}.png')
        print(nome,'erros:',errs); ok&= not errs
        ctx.close()
    b.close()
print('OK' if ok else 'FALHOU'); sys.exit(0 if ok else 1)
