from playwright.sync_api import sync_playwright
errs=[]; fails=[]
def ok(c,msg):
    print(('  OK  ' if c else '  FALHA ')+msg)
    if not c: fails.append(msg)
URL='file://'+__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/Vendas.html'
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1366,'height':900}); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto(URL); pg.wait_for_timeout(300)
    print('A) Dados antigos (versão anterior) são mantidos e convertidos')
    pg.evaluate("""(()=>{localStorage.clear();
      const legacy=[{n:3,at:'2026-11-20T13:00:00.000Z',status:'entregue',hist:[{s:'recebido',at:'2026-11-20T13:00:00.000Z'},{s:'entregue',at:'2026-11-20T18:00:00.000Z'}],mode:'retirada',pay:'Pix',cust:{fone:'83988887777',nome:'Cliente Antigo'},items:[{pid:'x',vi:0,name:'Ração X',label:'15 kg',price:150,qty:1}],sub:150,disc:0,fee:0,total:150},
        {n:2,at:'2026-11-21T13:00:00.000Z',status:'recebido',hist:[{s:'recebido',at:'2026-11-21T13:00:00.000Z'}],mode:'retirada',pay:'Dinheiro',cust:{fone:'83988887777',nome:'Cliente Antigo'},items:[{pid:'x',vi:0,name:'Ração X',label:'15 kg',price:150,qty:1}],sub:150,disc:7.5,fee:0,total:142.5,prog:'pp1'},
        {n:1,at:'2026-11-19T13:00:00.000Z',status:'cancelado',hist:[{s:'recebido',at:'2026-11-19T13:00:00.000Z'},{s:'cancelado',at:'2026-11-19T15:00:00.000Z'}],mode:'retirada',pay:'Pix',cust:{fone:'83988887777',nome:'Cliente Antigo'},items:[],sub:50,disc:0,fee:0,total:50}];
      localStorage.setItem('vendas.orders',JSON.stringify(legacy)); localStorage.setItem('vendas.seq','3');
      localStorage.setItem('vendas.programs',JSON.stringify([{id:'pp1',fone:'83988887777',nome:'Cliente Antigo',items:[],freq:30,next:'2026-12-21T15:00:00.000Z',mode:'retirada',pay:'Dinheiro'}]));
      localStorage.setItem('vendas.me','"83988887777"'); localStorage.setItem('vendas.verified','{"83988887777":true}');
      localStorage.setItem('vendas.admAcc',JSON.stringify({nome:'Mauro',h:passHash('1234')}));})()""")
    pg.reload(); pg.wait_for_timeout(500)
    o=pg.evaluate("orders")
    ok(len(o)==3 and pg.evaluate("store.get('seq')")==3,'3 pedidos e numeração mantidos')
    e=[x for x in o if x['n']==3][0]; r=[x for x in o if x['n']==2][0]; c=[x for x in o if x['n']==1][0]
    ok(e['paySt']=='pago' and e['payment']['at']=='2026-11-20T18:00:00.000Z' and e['payment'].get('legacy'),'entregue → pago na data da entrega (marcado como atualização)')
    ok(r['paySt']=='aguardando' and r['stockDone'] and r['progDisc']['status']=='previsto','em aberto → aguardando; estoque já baixado antes não é baixado de novo')
    ok(c['paySt']=='cancelado','cancelado continua cancelado')
    ok(pg.evaluate("programs[0].status")=='ativa' and pg.evaluate("me()")=='83988887777','programação e telefone já confirmado mantidos')
    ok(pg.evaluate("localStorage.getItem('vendas.verified')") is None,'lista antiga de telefones liberados removida')
    print('B) Senha antiga do painel → proteção nova + código de recuperação')
    pg.evaluate("go('#/loja')"); pg.wait_for_timeout(400)
    pg.fill('#lkPass','1234'); pg.evaluate("$('lockForm').requestSubmit()"); pg.wait_for_timeout(1500)
    ok(pg.is_visible('#lkRecBox'),'após entrar com a senha antiga, mostra o código de recuperação')
    code=pg.inner_text('#lkCode'); acc=pg.evaluate("admAcc()")
    ok(acc.get('salt') and acc['h'].startswith('p2.') and acc.get('rec'),'senha regravada com PBKDF2 e código guardado só como hash')
    pg.screenshot(path='/tmp/t_rec.png')
    ok(pg.is_disabled('#lkRecGo'),'só entra depois de marcar "Já anotei"')
    pg.check('#lkSaved'); pg.click('#lkRecGo'); pg.wait_for_timeout(300)
    ok(pg.is_visible('.admshell'),'entrou no painel')
    pg.click('#admOut'); pg.wait_for_timeout(200); pg.evaluate("go('#/loja')"); pg.wait_for_timeout(300)
    print('C) Esqueci a senha')
    pg.click('#lkForgot'); pg.wait_for_timeout(200)
    ok(pg.inner_text('#lkTitle')=='Recuperar senha' and pg.is_visible('#lkRecIn'),'pede o código de recuperação')
    pg.fill('#lkRecIn','AAAA-BBBB-CCCC'); pg.fill('#lkPass','novaSenha1'); pg.fill('#lkConf','novaSenha1'); pg.evaluate("$('lockForm').requestSubmit()"); pg.wait_for_timeout(1500)
    ok('errado' in pg.inner_text('#lkErr') and not pg.is_visible('#lkRecBox'),'código errado é recusado')
    pg.fill('#lkRecIn',code.lower()); pg.fill('#lkPass','novaSenha1'); pg.fill('#lkConf','novaSenha1'); pg.evaluate("$('lockForm').requestSubmit()"); pg.wait_for_timeout(1500)
    ok(pg.is_visible('#lkRecBox') and pg.inner_text('#lkCode')!=code,'código certo troca a senha e gera um código novo')
    pg.check('#lkSaved'); pg.click('#lkRecGo'); pg.wait_for_timeout(200); pg.click('#admOut'); pg.evaluate("go('#/loja')"); pg.wait_for_timeout(300)
    pg.fill('#lkPass','1234'); pg.evaluate("$('lockForm').requestSubmit()"); pg.wait_for_timeout(1200)
    ok('errada' in pg.inner_text('#lkErr'),'senha antiga não funciona mais')
    for i in range(4): pg.fill('#lkPass','x'+str(i)); pg.evaluate("$('lockForm').requestSubmit()"); pg.wait_for_timeout(900)
    ok('Aguarde' in pg.inner_text('#lkErr') or 'Espere' in pg.inner_text('#lkErr'),'5 erros seguidos bloqueiam por 1 minuto')
    pg.evaluate("store.set('admFail',{n:0,until:0})")
    pg.fill('#lkPass','novaSenha1'); pg.evaluate("$('lockForm').requestSubmit()"); pg.wait_for_timeout(1200)
    ok(pg.is_visible('.admshell'),'senha nova entra')
    pg.evaluate("go('#/loja')"); pg.evaluate("showLock('create')"); pg.wait_for_timeout(200)
    pg.fill('#lkName','Invasor'); pg.fill('#lkPass','123456'); pg.fill('#lkConf','123456'); pg.evaluate("$('lockForm').requestSubmit()"); pg.wait_for_timeout(1000)
    ok(pg.evaluate("admAcc().nome")=='Mauro','com senha já criada, não dá para criar outra por cima')
    print('errors',errs)
print('FALHAS:',fails)
