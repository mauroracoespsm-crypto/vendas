# Requer: pip install playwright. Uso: python3 tests/pdv_entrega_test.py [pasta_dos_prints]
# PDV + Entregas ligados: nº da entrega e taxa de entrega no PDV (app/pdv-entrega.js), venda aparecendo na aba Entregas
# com o número em destaque e o valor a cobrar preenchido (app/entregas-venda.js).
import sys, os, mimetypes, json
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
ROOT='/home/user/vendas'; OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/pdv-entrega'; os.makedirs(OUT, exist_ok=True)
def route(r):
    p=urlparse(r.request.url).path.lstrip('/') or 'index.html'; f=os.path.join(ROOT,p)
    if os.path.isdir(f): f=os.path.join(f,'index.html')
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f,'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
SIZES={'computador':dict(viewport={'width':1366,'height':768}),
       'celular':dict(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,user_agent='Mozilla/5.0 (Linux; Android 13; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36')}
DS=2 if len(sys.argv)>1 else 1
ENT="""()=>{ const id=()=>crypto.randomUUID(); const d=today();
  save(x=>{ x.current.push({id:id(),address:'Rua Augusto Borborema, 210',meters:2300,rate:x.rate||150,date:d,time:'10:42',cancelled:false,seq:7,client:'Maria Souza'});
            x.current.push({id:id(),address:'Av. Brasília, 1500 - Ap 302',meters:null,rate:x.rate||150,date:d,time:'10:55',cancelled:false,seq:8});
            x.current.push({id:id(),address:'Rua Pedro Brasil, 381',meters:1000,rate:x.rate||150,date:d,time:'11:45',cancelled:false,seq:9,pay:'cartao'});
            x.current.push({id:id(),address:'Rua do iFood, 10',meters:1000,rate:x.rate||150,date:d,time:'12:00',cancelled:false,seq:10,ifood:'12345678'}); }); }"""
ok=True
def chk(c, msg):
    global ok
    print(('ok   ' if c else 'FALHA ')+msg); ok&=bool(c)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome in SIZES:
        ctx=b.new_context(device_scale_factor=DS, timezone_id='America/Fortaleza', locale='pt-BR', **SIZES[nome])
        ctx.route('https://loja.test/**',route); ctx.route(lambda u: 'loja.test' not in u, lambda r: r.abort())
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.goto('https://loja.test/app/index.html#entregas'); pg.wait_for_timeout(2500)
        fe=[f for f in pg.frames if f.url.endswith('entregas.html')][0]
        fe.evaluate(ENT); pg.wait_for_timeout(300)
        chk(fe.locator('.evnum').count()==4 and '#007' in fe.inner_text('#currentRows'), nome+': número #007/#008 na lista das Entregas')
        pg.evaluate("location.hash='#pdv'"); pg.wait_for_timeout(1500)
        fr=[f for f in pg.frames if f.url.endswith('pdv.html')][0]
        fr.evaluate("()=>{loadDemo(); abrirCaixa(45); showTab('pdv'); for(const i of [1,4]){const p=products[i]; addCart(p.id,p.apres[0].id);} escolhePag('Dinheiro'); const f=document.getElementById('feedback'); if(f){f.textContent='';f.className=''}}")
        pg.wait_for_timeout(400)
        sub=fr.evaluate("calc().total"); chk(fr.locator('#enBox').count()==1 and fr.locator('#enCampos').is_hidden(), nome+': caixa "É entrega" fechada por padrão')
        fr.check('#enOn'); fr.fill('#enNum','7'); fr.fill('#enTaxa','6,00'); pg.wait_for_timeout(300)
        tot=fr.evaluate("calc().total"); chk(abs(tot-sub-6)<1e-9, f'{nome}: taxa soma no total ({sub} + 6 = {tot})')
        chk('Borborema' in fr.inner_text('#enInfo'), nome+': mostra o endereço da entrega #007')
        chk('taxa de entrega' in fr.inner_text('#sSub'), nome+': linha "Produtos + taxa de entrega"')
        fr.fill('#sRec','200'); fr.evaluate("totals()")
        fr.locator('#enBox').scroll_into_view_if_needed(); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/1-pdv-entrega-{nome}.png')
        fr.evaluate("finishSale()"); pg.wait_for_timeout(600)
        s=fr.evaluate("sales[sales.length-1]")
        chk(s.get('entrega')==7 and s.get('taxaEnt')==6 and abs(s['total']-tot)<1e-9, nome+': venda guardou nº 7 e taxa 6')
        chk('Taxa de entrega' in fr.inner_text('#dlg') and '#007' in fr.inner_text('#dlg'), nome+': "Venda finalizada!" mostra entrega e taxa')
        pg.screenshot(path=f'{OUT}/2-venda-finalizada-{nome}.png')
        chk('Taxa de entrega: R$' in fr.evaluate("mauroWhatsVendaTexto(sales[sales.length-1])"), nome+': mensagem do WhatsApp com a taxa')
        fr.evaluate("()=>{window.print=()=>{window.__cp=document.getElementById('cupom').innerText}; printSale(sales[sales.length-1])}")
        cp=fr.evaluate("window.__cp||''"); chk('TAXA DE ENTREGA' in cp and 'Entrega Nº: #007' in cp, nome+': cupom com taxa e nº da entrega')
        chk(fr.locator('#enOn').count()==1 and not fr.is_checked('#enOn'), nome+': próxima venda começa sem entrega')
        fr.evaluate("document.getElementById('dlg').close()")
        pg.wait_for_timeout(800)
        d=fe.evaluate("state.current.find(x=>x.seq===7)")
        chk(d.get('pay')=='dinheiro' and d.get('due')==round(tot*100) and d.get('cashFor')==20000, nome+f": entrega #007 ficou 'cobrar {d.get('due')} em dinheiro, troco p/ {d.get('cashFor')}'")
        pg.evaluate("location.hash='#entregas'"); pg.wait_for_timeout(1200)
        chk('Venda do PDV' in fe.inner_text('#currentRows'), nome+': linha mostra "Venda do PDV"')
        fe.locator('.evpdv').first.scroll_into_view_if_needed(); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/3-entregas-com-venda-{nome}.png')
        # editar a venda: taxa 8 e pagamento no débito → entrega acompanha
        pg.evaluate("location.hash='#pdv'"); pg.wait_for_timeout(800)
        fr.evaluate("editSale(sales[sales.length-1].id)"); pg.wait_for_timeout(300)
        chk(fr.is_checked('#enOn') and fr.input_value('#enNum')=='7' and fr.input_value('#enTaxa')=='6,00', nome+': edição carrega nº e taxa')
        fr.fill('#enTaxa','8'); fr.evaluate("escolhePag('Débito'); finishSale()"); pg.wait_for_timeout(800)
        s=fr.evaluate("sales[sales.length-1]"); d=fe.evaluate("state.current.find(x=>x.seq===7)")
        chk(s['taxaEnt']==8 and d.get('pay')=='cartao' and d.get('due')==round(s['total']*100) and 'cashFor' not in d, nome+': edição atualiza a entrega (cartão, novo valor)')
        # equipe muda o pagamento na entrega: não é desfeito
        fe.evaluate("save(x=>{const e=x.current.find(y=>y.seq===7); e.pay='pago'; delete e.due;})"); pg.wait_for_timeout(300)
        fe.evaluate("()=>{dispatchEvent(new StorageEvent('storage',{key:'mauro.pdv.sales'}))}"); pg.wait_for_timeout(300)
        chk(fe.evaluate("state.current.find(x=>x.seq===7).pay")=='pago', nome+': mudança feita pela equipe fica')
        chk(fe.evaluate("state.current.find(x=>x.seq===8).pay") is None, nome+': entrega #008 sem venda não mexe')
        # entrega cadastrada já com "Cartão, levar a maquininha" e valor vazio (caso real #009): a venda preenche o valor
        pg.evaluate("location.hash='#pdv'"); pg.wait_for_timeout(600)
        fr.evaluate("()=>{const g=document.getElementById('dlg'); if(g.open) g.close(); const p=products[1]; addCart(p.id,p.apres[0].id); escolhePag('Crédito');}")
        fr.check('#enOn'); fr.fill('#enNum','9'); fr.fill('#enTaxa','4'); fr.evaluate("finishSale(); document.getElementById('dlg').close()"); pg.wait_for_timeout(800)
        s=fr.evaluate("sales[sales.length-1]"); d=fe.evaluate("state.current.find(x=>x.seq===9)")
        chk(d.get('pay')=='cartao' and d.get('due')==round(s['total']*100), nome+f": entrega com pagamento já escolhido recebe o valor ({d.get('due')})")
        # iFood: a taxa de entrega é da plataforma
        fr.evaluate("()=>{const g=document.getElementById('dlg'); if(g.open) g.close(); const p=products[1]; addCart(p.id,p.apres[0].id); escolhePag('Dinheiro');}")
        fr.check('#enOn'); fr.fill('#enNum','8'); fr.fill('#enTaxa','5'); sub=fr.evaluate("calc().sub")
        chk(abs(fr.evaluate("calc().total")-sub-5)<1e-9 and fr.is_visible('#enTaxa'), nome+': entrega normal soma a taxa')
        fr.evaluate("escolhePag('iFood')"); pg.wait_for_timeout(200)
        chk(abs(fr.evaluate("calc().total")-sub)<1e-9 and not fr.is_visible('#enTaxa') and fr.is_visible('#enIfood'), nome+': pagamento iFood esconde a taxa e não soma')
        if nome=='computador': fr.locator('#enBox').scroll_into_view_if_needed(); pg.screenshot(path=f'{OUT}/4-ifood-sem-taxa-{nome}.png')
        fr.evaluate("escolhePag('Dinheiro')"); fr.fill('#enNum','10'); pg.wait_for_timeout(200)
        chk(abs(fr.evaluate("calc().total")-sub)<1e-9 and fr.is_visible('#enIfood'), nome+': entrega "Pedido do iFood" também não soma taxa')
        fr.evaluate("finishSale(); document.getElementById('dlg').close()"); pg.wait_for_timeout(800)
        s=fr.evaluate("sales[sales.length-1]"); d=fe.evaluate("state.current.find(x=>x.seq===10)")
        chk('taxaEnt' not in s and s.get('entrega')==10 and d.get('pay')=='pago' and 'due' not in d, nome+': venda sem taxa e entrega do iFood fica "já pago", sem valor a cobrar')
        # agendadas: número próprio #A01, #A02 que vale no PDV como "A2" e continua quando a entrega é liberada
        fe.evaluate("""()=>{const t=new Date(Date.now()+86400000), d=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
          save(x=>{x.scheduled.push({id:crypto.randomUUID(),address:'Rua Agendada Um, 1',meters:1500,rate:x.rate||150,date:d,time:'09:00',cancelled:false,client:'Ana'});
                   x.scheduled.push({id:crypto.randomUUID(),address:'Rua Agendada Dois, 2',meters:2000,rate:x.rate||150,date:d,time:'15:00',cancelled:false,client:'Beto'});});}""")
        pg.wait_for_timeout(400)
        ag=fe.evaluate("agdSorted(state).map(x=>x.agdN)"); chk(ag==[1,2], nome+f': agendadas numeradas {ag}')
        chk('#A01' in fe.inner_text('#agdRows') and '#A02' in fe.inner_text('#agdRows'), nome+': lista das agendadas mostra #A01 e #A02')
        fe.evaluate("()=>{window.print=()=>{window.__nt=document.getElementById('receipt').innerText}; printNote(agdSorted(state)[0].id)}")
        chk('AGENDADA #A01' in fe.evaluate("window.__nt||''"), nome+': notinha da agendada sai com "AGENDADA #A01"')
        pg.evaluate("location.hash='#pdv'"); pg.wait_for_timeout(500)
        fr.evaluate("()=>{const g=document.getElementById('dlg'); if(g.open) g.close(); const p=products[1]; addCart(p.id,p.apres[0].id); escolhePag('Dinheiro');}")
        fr.check('#enOn'); fr.fill('#enNum','a2'); fr.fill('#enTaxa','5'); pg.wait_for_timeout(200)
        chk('#A02' in fr.inner_text('#enInfo') and 'Dois' in fr.inner_text('#enInfo'), nome+': PDV acha a agendada A2')
        if nome=='computador': fr.locator('#enBox').scroll_into_view_if_needed(); pg.screenshot(path=f'{OUT}/5-pdv-agendada-{nome}.png')
        fr.evaluate("finishSale()"); pg.wait_for_timeout(800)
        s=fr.evaluate("sales[sales.length-1]"); chk(s.get('entrega')=='A2' and 'Entrega nº #A02' in fr.evaluate("mauroWhatsVendaTexto(sales[sales.length-1])"), nome+': venda guarda A2 (WhatsApp mostra #A02)')
        fr.evaluate("document.getElementById('dlg').close()")
        d=fe.evaluate("state.scheduled.find(x=>x.agdN===2)")
        chk(d.get('pay')=='dinheiro' and d.get('due')==round(s['total']*100), nome+': agendada recebe o valor a cobrar')
        pg.evaluate("location.hash='#entregas'"); pg.wait_for_timeout(800)
        chk('Venda do PDV' in fe.inner_text('#agdRows'), nome+': lista das agendadas mostra a venda')
        fe.evaluate("()=>{const c=document.getElementById('agdCard'); c.scrollIntoView({block:'center'})}"); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/6-agendadas-{nome}.png')
        fe.evaluate("releaseScheduled(state.scheduled.find(x=>x.agdN===2).id)"); pg.wait_for_timeout(400)
        d=fe.evaluate("state.current.find(x=>x.agdN===2)")
        chk(d and d.get('seq') and d.get('due')==round(s['total']*100), nome+f": liberada vira #{d and d.get('seq')} e continua ligada à venda")
        chk('#A02' in fe.inner_text('#currentRows') and fe.evaluate("[...document.querySelectorAll('#currentRows .row')].some(r=>/A02/.test(r.textContent)&&/Venda do PDV/.test(r.textContent))"), nome+': linha da liberada mostra #A02 e a venda')
        fe.evaluate("()=>{const r=[...document.querySelectorAll('#currentRows .row')].find(r=>/A02/.test(r.textContent)); r&&r.scrollIntoView({block:'center'})}"); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/7-agendada-liberada-{nome}.png')
        # Gestão → Lucro das entregas
        fe.evaluate("()=>{page='manage'; document.getElementById('managePeriod').value='week'; render()}"); pg.wait_for_timeout(400)
        txt=fe.inner_text('#lucroCard'); print(txt.replace('\n',' | ')[:600])
        esp=fe.evaluate("""()=>{const all=[...state.current,...state.closings.flatMap(g=>g.deliveries)].filter(d=>!d.cancelled&&d.meters!==null);
          const fr=all.reduce((a,d)=>a+freight(d),0); return {n:all.length, fr:money(fr)}}""")
        chk('Lucro das entregas' in txt and esp['fr'] in txt and 'iFood' in txt and 'Com venda no PDV' in txt, nome+f": relatório mostra frete total {esp['fr']}")
        chk('Entregas que deram prejuízo' in txt or 'cobre entregas até' in txt, nome+': relatório com prejuízos/dica')
        fe.evaluate("()=>{document.getElementById('managePeriod').value='today'; document.getElementById('managePeriod').onchange()}"); pg.wait_for_timeout(200)
        chk('hoje' in fe.inner_text('#lucroCard'), nome+': troca de período atualiza o relatório')
        fe.evaluate("()=>{document.getElementById('managePeriod').value='week'; document.getElementById('managePeriod').onchange(); document.getElementById('lucroCard').scrollIntoView({block:'start'})}"); pg.wait_for_timeout(400)
        pg.screenshot(path=f'{OUT}/8-lucro-das-entregas-{nome}.png')
        fe.evaluate("()=>{save(x=>{x.current.find(y=>y.seq===9).meters=9000}); page='manage'; render()}"); pg.wait_for_timeout(300)
        t2=fe.inner_text('#lucroCard').replace('\xa0',' '); chk('Entregas que deram prejuízo' in t2 and 'Pedro Brasil' in t2 and '− R$ 9,50' in t2, nome+': entrega longa aparece como prejuízo (taxa 4,00 − frete 13,50)')
        # notinha automática das agendadas: só no computador da impressora, no horário marcado, uma vez só
        fe.evaluate("""()=>{window.__imp=[]; window.print=()=>window.__imp.push(document.getElementById('receipt').innerText);
          const hm=m=>{const t=new Date(Date.now()+m*60000); return [t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0'), String(t.getHours()).padStart(2,'0')+':'+String(t.getMinutes()).padStart(2,'0')]};
          const [d1,t1]=hm(-1), [d2,t2]=hm(20);
          save(x=>{x.scheduled.push({id:crypto.randomUUID(),address:'Rua das Flores, 100 - Centro',meters:2900,rate:x.rate||150,date:d1,time:t1,cancelled:false,client:'Cliente Teste',moto:'Motoboy Teste'});
                   x.scheduled.push({id:crypto.randomUUID(),address:'Rua Ainda Cedo, 6',meters:1000,rate:x.rate||150,date:d2,time:t2,cancelled:false});});}""")
        pg.wait_for_timeout(300)
        localStorage_set="localStorage.setItem('mauro.impressao', JSON.stringify({modo:'%s'}))"
        fe.evaluate(localStorage_set % 'aqui'); chk(fe.evaluate("mauroAgendaImprime()")==False and fe.evaluate("__imp.length")==0, nome+': aparelho que não é o da impressora não imprime')
        fe.evaluate(localStorage_set % 'estacao'); fe.evaluate("mauroAgendaImprime()"); fe.evaluate("mauroAgendaImprime()"); pg.wait_for_timeout(200)
        imp=fe.evaluate("__imp"); chk(len(imp)==1 and 'Rua das Flores' in imp[0] and 'AGENDADA #A' in imp[0], nome+f': no horário a notinha sai uma vez só ({len(imp)})')
        chk(fe.evaluate("state.scheduled.find(x=>/Rua das Flores/.test(x.address)).impAuto>0"), nome+': entrega fica marcada como impressa (vai pela nuvem)')
        chk(fe.evaluate("!state.scheduled.find(x=>/Ainda Cedo/.test(x.address)).impAuto"), nome+': agendada que ainda não chegou a hora não imprime')
        fe.evaluate(localStorage_set % 'aqui')
        fe.evaluate("()=>{page='home'; render(); document.getElementById('agdCard').scrollIntoView({block:'center'})}"); pg.wait_for_timeout(400)
        chk(fe.locator('#agdRows .row.evagdrow').count()>=2 and 'Atrasada' in fe.inner_text('#agdRows'), nome+': agendadas no mesmo padrão da lista, com "Atrasada"')
        pg.screenshot(path=f'{OUT}/9-agendadas-padrao-{nome}.png')
        chk(not errs, nome+f': sem erros na página {errs}')
        ctx.close()
    b.close()
print('OK' if ok else 'FALHOU'); sys.exit(0 if ok else 1)
