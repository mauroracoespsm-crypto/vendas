# Requer: pip install playwright. Uso: python3 tests/endereco_colado_test.py [pasta_dos_prints]
# Aba Entregas: endereço colado do iFood e do Google Maps vira "Rua, número - Bairro" (splitIfoodAddress em app/entregas.html).
import sys, os, mimetypes
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
ROOT='/home/user/vendas'; OUT=sys.argv[1] if len(sys.argv)>1 else None
def route(r):
    p=urlparse(r.request.url).path.lstrip('/'); f=os.path.join(ROOT,p)
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
# (colado, endereço esperado, complemento, referência); None = não mexe (cola como veio)
CASOS=[
 ("R. Euride de Farias C. de Melo, 35 - Santa Rosa, Campina Grande - PB, 58416-376","R. Euride de Farias C. de Melo, 35 - Santa Rosa","",""),
 ("R. Euride de Farias C. de Melo, 35 - Santa Rosa, Campina Grande - PB","R. Euride de Farias C. de Melo, 35 - Santa Rosa","",""),
 ("Rua Augusto Borborema, 162 - Liberdade, Campina Grande - PB, 58414-330, Brasil","Rua Augusto Borborema, 162 - Liberdade","",""),
 ("R. Euride de Farias C. de Melo - Santa Rosa, Campina Grande - PB, 58416-376","R. Euride de Farias C. de Melo - Santa Rosa","",""),
 ("R. Salustiano Bezerra Cabral, 210 - Bloco A1 AP 102 - Próximo Ao Colégio Panorama, Na Entrada Da Rua De Um Colégio Municipal - Pres. Medici - Campina Grande",
  "R. Salustiano Bezerra Cabral, 210 - Pres. Medici","Bloco A1 AP 102","Próximo Ao Colégio Panorama, Na Entrada Da Rua De Um Colégio Municipal"),
 ("Rua das Flores, 120 - Casa 2 - Catolé - Campina Grande - PB","Rua das Flores, 120 - Catolé","Casa 2",""),
 ("Rua das Flores, 120 - Centro - Campina Grande","Rua das Flores, 120 - Centro","",""),
 ("Rua das Flores, 120 - Centro",None,"",""),
 ("Rua A, 10 - Centro, João Pessoa - PB, 58000-000",None,"",""),
]
ok=True
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome,vp in [('computador',{'width':1366,'height':800}),('celular',{'width':390,'height':844})]:
        ctx=b.new_context(viewport=vp, device_scale_factor=2 if OUT else 1)
        ctx.route('https://loja.test/**',route); ctx.route(lambda u: 'loja.test' not in u, lambda r: r.abort())
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto('https://loja.test/app/entregas.html'); pg.add_style_tag(path=ROOT+'/app/entregas-tema.css'); pg.wait_for_timeout(800)
        for i,(txt,addr,comp,ref) in enumerate(CASOS if nome=='computador' else CASOS[:1]):
            pg.evaluate("()=>{for(const id of ['address','fComp','fRef']) document.getElementById(id).value=''; fComp.value='apto 5'}")
            pg.focus('#address')
            pg.evaluate("t=>{const dt=new DataTransfer();dt.setData('text/plain',t);const e=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});if(address.dispatchEvent(e))address.value=t;}",txt)
            pg.wait_for_timeout(150)
            got=pg.evaluate("()=>[address.value,fComp.value,fRef.value,bairroHint.textContent]")
            esperado=[txt if addr is None else addr, comp or 'apto 5', ref]
            certo=got[:3]==esperado; ok&=certo
            print('ok ' if certo else 'ERRO', nome, i, got)
            if OUT and i==0:
                pg.locator('#entryForm').scroll_into_view_if_needed(); pg.wait_for_timeout(200)
                pg.screenshot(path=f'{OUT}/google-maps-{nome}.png')
        print(nome,'erros:',errs); ok&=not errs; ctx.close()
    b.close()
print('OK' if ok else 'FALHOU'); sys.exit(0 if ok else 1)
