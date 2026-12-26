# Requer: pip install playwright. Uso: python3 tests/google_maps_test.py [pasta_dos_prints]
# Aba Entregas: Google Maps (sugestão + km) com o OpenRouteService de reserva. Google e ORS de mentira; nada sai para a internet.
import sys, os, json, mimetypes
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT=sys.argv[1] if len(sys.argv)>1 else None
CHAVE='AIza'+'x'*35; ORS='o'*40
H={'access-control-allow-origin':'*','access-control-allow-headers':'*'}
def route(r):
    f=os.path.join(ROOT,urlparse(r.request.url).path.lstrip('/'))
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
class Fora:
    def __init__(s): s.calls=[]; s.modo='ok'; s.tipos=['street_address']
    def __call__(s,r):
        u=r.request.url
        if 'loja.test' in u: return r.fallback()
        if r.request.method=='OPTIONS': return r.fulfill(status=204, headers=H)
        j=lambda d,st=200: r.fulfill(status=st, headers=H, json=d)
        if 'googleapis.com/v1/places' in u or 'computeRoutes' in u:
            nome='places' if 'places' in u else 'routes'; body=json.loads(r.request.post_data); s.calls.append((nome,body))
            assert r.request.headers['x-goog-api-key']==CHAVE and r.request.headers['x-goog-fieldmask']
            if s.modo=='cota': return j({'error':{'code':429,'status':'RESOURCE_EXHAUSTED','details':[{'reason':'RATE_LIMIT_EXCEEDED'}]}},429)
            if s.modo=='site': return j({'error':{'code':403,'details':[{'reason':'API_KEY_HTTP_REFERRER_BLOCKED'}]}},403)
            if s.modo=='queda': return r.abort()
            if nome=='places':
                p=lambda i,t,ty: {'placePrediction':{'placeId':i,'text':{'text':t},'types':ty}}
                return j({'suggestions':[p('casa','Rua das Flores, 120 - Catolé, Campina Grande - PB, Brasil',['street_address','geocode']),
                    p('rua','Rua das Flores - Bodocongó, Campina Grande - PB, Brasil',['route','geocode'])]})
            return j({'routes':[{'distanceMeters':4260}],'geocodingResults':{'destination':{'type':s.tipos,'placeId':'x'}}})
        if 'openrouteservice' in u:
            s.calls.append(('ors',u))
            if 'geocode' in u: return j({'features':[{'geometry':{'coordinates':[-35.88,-7.23]},'properties':{'label':'Rua das Flores (ORS)'}}]})
            return j({'features':[{'properties':{'summary':{'distance':5100}}}]})
        r.abort()
    def n(s,nome): return len([c for c in s.calls if c[0]==nome])
ok=True
def conf(nome,cond,extra=''):
    global ok; ok&=bool(cond); print('ok  ' if cond else 'ERRO',nome,'' if cond else extra)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome,vp in [('computador',{'width':1366,'height':800}),('celular',{'width':390,'height':844})]:
        def abrir(google=True, ors=True):
            ctx=b.new_context(viewport=vp, device_scale_factor=2 if OUT else 1); fora=Fora()
            ctx.route('https://loja.test/**',route); ctx.route(lambda u: 'loja.test' not in u, fora)
            pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
            pg.goto('https://loja.test/app/entregas.html')
            pg.evaluate("([g,o])=>{if(g)localStorage.setItem('mauro-entregas-1.0-google',JSON.stringify({key:g}));if(o)localStorage.setItem('mauro-entregas-1.0-ors',JSON.stringify({key:o,auto:true}))}",[CHAVE if google else '',ORS if ors else ''])
            pg.reload(); pg.add_style_tag(path=ROOT+'/app/entregas-tema.css'); pg.wait_for_timeout(500)
            return ctx,fora,pg,errs
        km=lambda pg: pg.input_value('#distance')
        # 1. sugestão com número → endereço no padrão e km pelo código do lugar
        ctx,f,pg,errs=abrir()
        pg.locator('#address').press_sequentially('Rua das Flores, 120',delay=30); pg.wait_for_selector('#suggestions .gmaps')
        conf(nome+': uma consulta por pausa', f.n('places')==1, f.calls)
        if OUT: pg.locator('#entryForm').scroll_into_view_if_needed(); pg.wait_for_timeout(200); pg.screenshot(path=f'{OUT}/1-sugestoes-{nome}.png')
        linhas=pg.locator('#suggestions button').all_inner_texts()
        conf('padrão Rua, nº - Bairro', linhas==['Rua das Flores, 120 - Catolé','Rua das Flores, 120 - Bodocongó'], linhas)
        pg.locator('#suggestions button').first.click(); pg.wait_for_function("distance.value")
        rota=[c for c in f.calls if c[0]=='routes'][-1][1]
        conf('km do Google', km(pg)=='4,3' and rota['destination']=={'placeId':'casa'} and rota['routingPreference']=='TRAFFIC_UNAWARE', (km(pg),rota))
        pg.wait_for_timeout(1600); conf('sem consulta repetida', f.n('routes')==1 and f.n('ors')==0, f.calls)
        if OUT: pg.screenshot(path=f'{OUT}/2-km-{nome}.png')
        # 2. só a rua, com o número digitado → usa o texto
        pg.fill('#address',''); pg.locator('#address').press_sequentially('Rua das Flores 120',delay=20); pg.wait_for_selector('#suggestions .gmaps')
        pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter'); pg.wait_for_function("distance.value")
        rota=[c for c in f.calls if c[0]=='routes'][-1][1]
        conf('rua sem número no Google', pg.input_value('#address')=='Rua das Flores, 120 - Bodocongó' and rota['destination']=={'address':'Rua das Flores, 120 - Bodocongó, Campina Grande, PB'}, rota)
        # 3. falta o número → cursor depois da rua, sem calcular
        n=f.n('routes'); pg.fill('#address',''); pg.locator('#address').press_sequentially('Rua das Flores',delay=20); pg.wait_for_selector('#suggestions .gmaps')
        pg.locator('#suggestions button').nth(1).click(); pg.wait_for_timeout(300)
        conf('falta o número', pg.evaluate("[address.value,address.selectionStart]")==['Rua das Flores - Bodocongó',14] and f.n('routes')==n, f.calls[-1])
        # 4. só bairro/cidade encontrado → reserva
        f.tipos=['locality','political']; pg.fill('#address','Rua Inventada, 9'); pg.wait_for_function("distance.value")
        conf('só cidade cai na reserva', km(pg)=='5,1' and 'reserva' in pg.inner_text('#autoHint'), pg.inner_text('#autoHint'))
        conf('sem erros', not errs, errs); ctx.close()
        # 5. cota acabou / internet do Google caiu → reserva, e o Google descansa
        for modo in ['cota','site','queda']:
            ctx,f,pg,errs=abrir(); f.modo=modo
            pg.locator('#address').press_sequentially('Rua das Flores, 120',delay=20); pg.wait_for_function("distance.value")
            conf(modo+': reserva calcula', km(pg)=='5,1' and 'reserva' in pg.inner_text('#autoHint'), pg.inner_text('#autoHint'))
            g=f.n('places')+f.n('routes'); pg.fill('#address','Rua dos Testes, 45'); pg.wait_for_function("distance.value")
            conf(modo+': Google descansa', f.n('places')+f.n('routes')==g and g==2, f.calls); conf('sem erros', not errs, errs)
            if OUT and modo=='cota': pg.screenshot(path=f'{OUT}/3-reserva-{nome}.png')
            ctx.close()
        # 6. sem chave do Google: igual a antes
        ctx,f,pg,errs=abrir(google=False); pg.fill('#address','Rua das Flores, 120'); pg.wait_for_function("distance.value")
        conf('sem Google = como antes', km(pg)=='5,1' and f.n('places')+f.n('routes')==0 and 'reserva' not in pg.inner_text('#autoHint'), f.calls); ctx.close()
        # 7. só Google, com cota esgotada: aviso claro
        ctx,f,pg,errs=abrir(ors=False); f.modo='cota'; pg.fill('#address','Rua das Flores, 120'); pg.wait_for_selector('#autoHint button')
        conf('sem reserva avisa', 'Limite do Google' in pg.inner_text('#autoHint'), pg.inner_text('#autoHint')); ctx.close()
        # 8. Configurações: salvar, testar, remover; chave fora do estado/backup
        ctx,f,pg,errs=abrir(google=False)
        pg.evaluate("document.querySelector('[data-page=settings]').click()"); pg.fill('#gmKey','curta'); pg.click('#gmForm .primary')
        conf('recusa chave incompleta', pg.evaluate("!localStorage['mauro-entregas-1.0-google']"))
        pg.fill('#gmKey',CHAVE); pg.click('#gmForm .primary'); pg.click('#gmTest'); pg.wait_for_function("gmStatus.textContent.includes('km')")
        conf('teste da chave', pg.inner_text('#gmStatus').count('funcionou')==2, pg.inner_text('#gmStatus'))
        if OUT: pg.locator('#gmForm').scroll_into_view_if_needed(); pg.wait_for_timeout(200); pg.screenshot(path=f'{OUT}/4-configuracoes-{nome}.png')
        f.modo='site'; pg.click('#gmTest'); pg.wait_for_function("gmStatus.textContent.includes('site')")
        conf('chave só no aparelho', CHAVE not in pg.evaluate("localStorage['mauro-entregas-1.0']||''"))
        pg.click('#gmClear'); conf('remove', pg.evaluate("!localStorage['mauro-entregas-1.0-google']")); conf('sem erros', not errs, errs); ctx.close()
    b.close()
print('OK' if ok else 'FALHOU'); sys.exit(0 if ok else 1)
