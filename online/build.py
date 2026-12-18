# Gera online/index.html (versão online, ligada ao Supabase) a partir de src.html (modelo offline).
import re, sys, json
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src.html')
OUT = os.path.join(ROOT, 'index.html')  # arquivo publicado no GitHub Pages
t = open(SRC, encoding='utf-8').read()

def rep(a, b, cnt=1):
    global t
    if a not in t:
        sys.exit('NÃO ACHEI: ' + a[:120])
    t = t.replace(a, b, cnt)

def cut(start, end, new):
    """troca o trecho entre start (incluso) e end (excluso)"""
    global t
    i = t.index(start); j = t.index(end, i)
    t = t[:i] + new + t[j:]

SB_URL = 'https://enjzzwhjvgxiihmteuyu.supabase.co'
SB_KEY = 'sb_publishable_nfrKVSYJD-rK8gltOxMVDA_wS-Nh5-Y'

# ---------- SEO e prévia de link (WhatsApp, Google, redes) ----------
SITE = 'https://mauroracoespsm-crypto.github.io/vendas/'
TITLE = 'Mauro Rações · Pet shop e ração em Campina Grande - PB'
DESC = 'Pet shop em Campina Grande (PB): ração para cachorro e gato (também a granel), petiscos, remédios e acessórios. Peça pelo site e receba em casa.'
# Código do Google Search Console (método "Tag HTML"). Deixe vazio até o dono mandar o código.
GOOGLE_VERIFY = ''
MAPS = 'https://maps.app.goo.gl/vMsaB54WMPrGawvm9'  # perfil da loja no Google
SCHEMA = ('{"@context":"https://schema.org","@type":"PetStore","name":"Mauro Rações","url":"' + SITE + '","image":"' + SITE + 'og.png",'
  '"telephone":"+55 83 98875-4689","address":{"@type":"PostalAddress","streetAddress":"Rua Augusto Borborema, 162 - Liberdade",'
  '"addressLocality":"Campina Grande","addressRegion":"PB","postalCode":"58414-330","addressCountry":"BR"},'
  '"hasMap":"' + MAPS + '","sameAs":["' + MAPS + '","https://www.instagram.com/mauro.racoes/"],'
  '"areaServed":{"@type":"City","name":"Campina Grande"},"priceRange":"$$",'
  '"description":"' + DESC + '","openingHoursSpecification":['
  '{"@type":"OpeningHoursSpecification","dayOfWeek":["Monday","Tuesday","Wednesday","Thursday","Friday"],"opens":"08:00","closes":"12:00"},'
  '{"@type":"OpeningHoursSpecification","dayOfWeek":["Monday","Tuesday","Wednesday","Thursday","Friday"],"opens":"14:00","closes":"19:00"},'
  '{"@type":"OpeningHoursSpecification","dayOfWeek":"Saturday","opens":"08:00","closes":"18:00"}]}')
HEAD = '\n'.join([
  '<title>' + TITLE + '</title>',
  '<meta name="description" content="' + DESC + '">',
  '<link rel="canonical" href="' + SITE + '">',
  '<meta name="theme-color" content="#172187">',
  '<meta property="og:type" content="website">',
  '<meta property="og:locale" content="pt_BR">',
  '<meta property="og:site_name" content="Mauro Rações">',
  '<meta property="og:title" content="' + TITLE + '">',
  '<meta property="og:description" content="' + DESC + '">',
  '<meta property="og:url" content="' + SITE + '">',
  '<meta property="og:image" content="' + SITE + 'og.png">',
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  '<meta property="og:image:alt" content="Mauro Rações, pet shop em Campina Grande">',
  '<meta name="twitter:card" content="summary_large_image">',
  '<meta name="geo.region" content="BR-PB">',
  '<meta name="geo.placename" content="Campina Grande">',
  '<script type="application/ld+json">' + SCHEMA + '</script>',
] + (['<meta name="google-site-verification" content="' + GOOGLE_VERIFY + '">'] if GOOGLE_VERIFY else []))
rep('<title>Vendas · Mauro Rações</title>', HEAD)
# o JavaScript trocava o título da aba para 'Vendas · Mauro Rações' ao abrir; mantém o título de SEO (o Google lê o título depois do JS)
rep("document.title = 'Vendas · ' + cfg.nome;", 'document.title = ' + json.dumps(TITLE, ensure_ascii=False) + ';', 2)

# ---------- biblioteca do Supabase ----------
rep('<script>\n', '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js"></script>\n<script>\n', 1)

# ---------- camada online ----------
rep("let resCache = null;\nconst store = {", """/* ===== VERSÃO ONLINE (Supabase) ===== */
const SB_URL = '""" + SB_URL + """', SB_KEY = '""" + SB_KEY + """';
const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true}}) : null;
let resvServer = {}, orsOn = false, admUser = null, admOk = false, scope = 'shop';
const mine = {orders:[], programs:[], doses:[]}, adm = {orders:[], programs:[], doses:[]};
async function callFn(body) {
  const r = await fetch(SB_URL + '/functions/v1/pedido', {method:'POST', headers:{'Content-Type':'application/json', apikey:SB_KEY}, body:JSON.stringify(body)});
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok && !d.error) d.error = 'Não foi possível falar com a loja agora. Tente de novo.';
  return d;
}
async function rpc(fn, args) {
  const {data, error} = await sb.rpc(fn, args || {});
  if (error) throw new Error(/sem_permissao/.test(error.message) ? 'Sem permissão. Entre de novo no painel.' : 'Não foi possível salvar no servidor. Confira a internet e tente de novo.');
  return data;
}
function setScope(s) {
  if (s === scope) return;
  scope = s;
  const src = s === 'admin' ? adm : mine;
  orders = src.orders; programs = src.programs; doses = src.doses; resCache = null;
}
const rowsToProducts = rows => (rows || []).map(r => ({...r.data, id:r.id}));
async function loadShop() {
  const [p, s, m, k] = await Promise.all([
    sb.from('products').select('id,data'), sb.from('settings').select('data').eq('id', 1).single(),
    sb.rpc('my_data', {p_token:devToken}), sb.rpc('ors_configured')]);
  if (p.error || s.error) throw new Error('offline');
  products = rowsToProducts(p.data);
  cfg = Object.assign(defaultCfg(), s.data.data || {});
  orsOn = !!k.data;
  if (!m.error && m.data) { mine.orders = m.data.orders || []; mine.programs = m.data.programs || []; mine.doses = (m.data.doses || []).filter(d => !dosesHidden.includes(d.id)); resvServer = m.data.reserved || {}; }
  if (scope === 'shop') { orders = mine.orders; programs = mine.programs; doses = mine.doses; }
  resCache = null;
}
async function refreshMine() {
  try { const m = await rpc('my_data', {p_token:devToken}); mine.orders = m.orders || []; mine.programs = m.programs || []; mine.doses = (m.doses || []).filter(d => !dosesHidden.includes(d.id)); resvServer = m.reserved || {};
    if (scope === 'shop') { orders = mine.orders; programs = mine.programs; doses = mine.doses; } resCache = null; } catch {}
}
async function loadAdmin() {
  const [o, g, d, p] = await Promise.all([
    sb.from('orders').select('data').order('n', {ascending:false}).limit(5000),
    sb.from('programs').select('id,data'), sb.from('doses').select('id,data'), sb.from('products').select('id,data')]);
  if (o.error || g.error || d.error || p.error) throw new Error('Não foi possível carregar o painel.');
  adm.orders = o.data.map(r => r.data); adm.programs = g.data.map(r => ({...r.data, id:r.id})); adm.doses = d.data.map(r => ({...r.data, id:r.id}));
  products = rowsToProducts(p.data);
  if (scope === 'admin') { orders = adm.orders; programs = adm.programs; doses = adm.doses; }
  resCache = null;
}
function mergeOrder(o) {   // atualiza um pedido na lista do painel (e na do cliente, se for dele)
  for (const box of [adm, mine]) { const i = box.orders.findIndex(x => x.n === o.n); if (i >= 0) box.orders[i] = o; else if (box === adm) box.orders.unshift(o); }
  if (scope === 'admin') orders = adm.orders; else orders = mine.orders;
  resCache = null;
}
async function saveProduct(p) {
  const data = {...p}; delete data.id;
  const {error} = await sb.from('products').upsert({id:p.id, data, updated_at:new Date().toISOString()});
  if (error) throw new Error('Não foi possível salvar o produto no servidor.');
}
async function uploadImg(dataUrl, id) {
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
  const blob = await (await fetch(dataUrl)).blob();
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = id + '-' + Date.now() + '.' + ext;
  const {error} = await sb.storage.from('produtos').upload(path, blob, {contentType:blob.type, upsert:true});
  if (error) throw new Error('Não foi possível enviar a foto.');
  return sb.storage.from('produtos').getPublicUrl(path).data.publicUrl;
}
let rtChan = null;
function startRealtime() {
  if (rtChan || !sb) return;
  rtChan = sb.channel('painel').on('postgres_changes', {event:'*', schema:'public', table:'orders'}, ev => {
    const o = ev.new && ev.new.data; if (!o) return;
    const isNew = ev.eventType === 'INSERT' && !adm.orders.some(x => x.n === o.n);
    mergeOrder(o);
    if (page === 'admin' && admOk) { renderSide(); if (curTab === 'orders') renderOrders(); else if (curTab === 'home') renderOverview(); else if (curTab === 'progs' || curTab === 'doses') renderAdmLists(); }
    if (isNew) { sound('add'); feedback('Pedido novo: nº ' + pad(o.n) + ' · ' + (o.cust ? o.cust.nome : '') + ' · ' + brl(o.total)); }
  }).on('postgres_changes', {event:'*', schema:'public', table:'programs'}, ev => {
    if (!ev.new || !ev.new.id) return;
    const pg = {...ev.new.data, id:ev.new.id}, i = adm.programs.findIndex(x => x.id === pg.id);
    if (i >= 0) adm.programs[i] = pg; else adm.programs.push(pg);
    if (page === 'admin' && admOk) { renderSide(); if (curTab === 'progs') renderAdmLists(); }
  }).on('postgres_changes', {event:'UPDATE', schema:'public', table:'products'}, ev => {
    if (!ev.new) return; const np = {...ev.new.data, id:ev.new.id}, i = products.findIndex(x => x.id === np.id);
    if (i >= 0) products[i] = np; resCache = null;
    if (page === 'admin' && admOk && curTab === 'prods') renderProdTable();
  }).subscribe();
}
let resCache = null;
const store = {""")

# código do aparelho (identifica os pedidos deste celular/computador sem expor os de outras pessoas)
rep("""const SESS_DAYS = 30;""", """const devToken = (() => { let x = store.get('dev', ''); if (!x || x.length < 32) { const a = new Uint8Array(24); crypto.getRandomValues(a); x = [...a].map(b => b.toString(16).padStart(2, '0')).join(''); store.set('dev', x); } return x; })();
const dosesHidden = store.get('dosesHidden', []);
const SESS_DAYS = 30;""")
# "eu" = o último telefone usado neste aparelho (só para saudação); pedidos = os deste aparelho
rep("""const me = () => (sess && sess.fone && Date.parse(sess.until) > Date.now()) ? sess.fone : '';""",
    """const me = () => (mine.orders[0] && mine.orders[0].cust && mine.orders[0].cust.fone) || '';""")
rep("""const myOrders = (phone = me()) => phone ? orders.filter(o => o.cust && o.cust.fone === phone) : [];""",
    """const myOrders = () => mine.orders;""")
rep("""for (const pg of programs.filter(x => x.fone === phone && x.status !== 'cancelada' && daysTo(x.next) <= 3)) {""",
    """for (const pg of mine.programs.filter(x => x.status !== 'cancelada' && daysTo(x.next) <= 3)) {""")
rep("""for (const d of doses.filter(x => x.fone === phone && daysTo(x.due) <= 3 && daysTo(x.due) >= -20)) {""",
    """for (const d of mine.doses.filter(x => daysTo(x.due) <= 3 && daysTo(x.due) >= -20)) {""")

# ---------- dados iniciais: vêm do servidor ----------
cut("let products = store.get('products', null);", "let cart = store.get('cart', []);",
    "let products = [];\nlet cfg = defaultCfg();\n")
cut("let orders = store.get('orders', []);", "const DAY = 86400000;",
    "let orders = mine.orders, programs = mine.programs, doses = mine.doses;\nlet customers = store.get('customers', {});\n")
open(os.path.join(ROOT, '_check.txt'), 'w').write(t[t.index('let cart = store.get'):t.index('let cart = store.get') + 3000])

# ---------- estoque reservado: na loja vem do servidor (pedidos de todos); no painel calcula com todos os pedidos ----------
rep("""function reservedMap() {
  if (resCache) return resCache;
  const m = new Map();""", """function reservedMap() {
  if (resCache) return resCache;
  const m = new Map();
  if (scope === 'shop') {
    for (const p of products) for (const vr of p.vars) { const q = resvServer[p.id + '|' + (vr.granel ? 'G' : vr.label)]; if (q) m.set(vr, +q); }
    resCache = m; queueMicrotask(() => { resCache = null; }); return m;
  }""")

# ---------- distância: calculada no servidor (a chave não fica no navegador) ----------
cut("async function orsDistance(addrText) {", "/* ===== MARCAS QUE TRABALHAMOS ===== */", """async function orsDistance(addrText) {
  if (!orsOn) throw Object.assign(Error('nokey'), {nokey:true});
  const r = await callFn({action:'quote', end:$('oEnd').value, bairro:$('oBairro').value});
  if (r.status === 'ok') return {km:r.km, label:r.label || ''};
  if (r.status === 'nokey') { orsOn = false; throw Object.assign(Error('nokey'), {nokey:true}); }
  throw Error(r.status === 'notfound' ? 'Não encontrei esse endereço.' : 'Não consegui calcular a distância agora.');
}

""")
rep("  if (!keyOk(orsKey)) { dist = {status:'nokey'}; updateCheckout(); return Promise.resolve(); }",
    "  if (!orsOn) { dist = {status:'nokey'}; updateCheckout(); return Promise.resolve(); }")

# ---------- topo: botão de pessoa = conta do cliente ----------
rep("$('admTop').addEventListener('click', () => go('#/loja'));", "")
rep('<button id="admTop" type="button" class="hbtn hasic" title="Entrar no painel da loja" aria-label="Entrar no painel da loja"><span data-ic="user"></span><span class="t">Login</span></button>',
    '<button id="admTop" type="button" class="hbtn hasic" title="Entrar ou criar conta" aria-label="Entrar ou criar conta"><span data-ic="user"></span><span class="t">Entrar</span></button>')

# ---------- checkout: sem código por SMS (ainda não há provedor); o servidor cria o pedido ----------
rep("  if (coStep === 1) { const ok = await verifyPhone(digits($('oFone').value)); if (!ok) return; }\n", "")
a = t.index("  if (me() !== fd) { setStep(1, true); const ok = await verifyPhone(fd); if (!ok) return; }")
b = t.index("  coDone = true; go('#/'); showDone(order);\n});", a) + len("  coDone = true; go('#/'); showDone(order);\n});")
t = t[:a] + """  const cust = {fone:fd, nome:$('oNome').value.trim(), end:$('oEnd').value.trim(), bairro:$('oBairro').value.trim(), comp:$('oComp').value.trim(), ref:''};
  if (cust.comp.length > 60) { cust.ref = cust.comp; cust.comp = ''; }
  const payload = {mode:m, pay:pay(), parc:chosenParc(t.total), troco, obs:$('oObs').value.trim(), cust: m === 'entrega' ? cust : {fone:fd, nome:cust.nome},
    items: cart.map(c => ({pid:c.pid, vi:c.vi, qty:c.qty})), prev: m === 'entrega' ? entregaPrev() : null,
    doses: [...$('doseBox').querySelectorAll('input[data-dose]:checked')].map(i => i.dataset.dose)};
  if (fromProg) payload.progId = fromProg.id;
  else if ($('oProg').checked) payload.newProg = {freq:+document.querySelector('input[name=freq]:checked').value};
  const btn = $('confirmBtn'); btn.disabled = true; const oldTxt = btn.textContent;
  const stopWork = FX.work(btn, ['Conferindo o estoque…', 'Calculando o total…', 'Enviando para a loja…']);
  let res;
  try { res = await callFn({action:'order', token:devToken, order:payload}); }
  catch { res = {error:'Sem conexão com a internet. Confira e tente de novo.'}; }
  finally { stopWork(); btn.disabled = false; btn.textContent = oldTxt; paintIcons(btn.parentNode); }
  if (res.dup) { fromProg = null; cart = []; saveCart(); await refreshMine(); go('#/'); showOrderDialog(res.dup, 'Esta reposição já foi pedida e está aguardando pagamento. Este é o mesmo pedido.'); return; }
  if (res.error || !res.order) { $('coErr').textContent = res.error || 'Não foi possível enviar o pedido.'; $('coErr').hidden = false; sound('error'); await loadShop().catch(() => {}); renderCart(); return; }
  const order = res.order;
  const prev = customers[fd] || {};
  customers[fd] = m === 'entrega' ? cust : {...prev, fone:fd, nome:cust.nome}; store.set('customers', customers);
  mine.orders.unshift(order); await refreshMine();
  seen[order.n] = 'recebido';
  cart = []; wasFree = null; saveCart(); renderGrid(); renderHello();
  $('oObs').value = ''; $('oTroco').value = ''; $('oProg').checked = false; fromProg = null; $('doseBox').innerHTML = '';
  coDone = true; go('#/'); showDone(order);
});""" + t[b:]
# o resto do código antigo de criação ficou para trás; garante que nada sobrou
assert "saveTogether(['orders', 'programs', 'doses', 'customers'])" not in t

# ---------- ações do cliente ----------
rep("""      const r = skipProgram(pg.id, 'cliente'); renderRemind(); renderHello();
      return r ? feedback('Pulamos esta vez. Próxima: ' + dShort(r.pg.next) + '.') : feedback('Não foi possível salvar.', true);""",
    """      try { const r = await rpc('client_prog', {p_token:devToken, p_id:pg.id, p_action:'skip'}); if (r.error) throw new Error(r.error); await refreshMine(); renderRemind(); renderHello(); return feedback('Pulamos esta vez. Próxima: ' + dShort(r.program.next) + '.'); }
      catch (err) { return feedback(err.message, true); }""")
rep("""$('remind').addEventListener('click', e => {
  const pb = e.target.closest('[data-pa]'), db = e.target.closest('[data-da]');
  if (pb) {
    freshData();""", """$('remind').addEventListener('click', async e => {
  const pb = e.target.closest('[data-pa]'), db = e.target.closest('[data-da]');
  if (pb) {""")
rep("""    doses = doses.filter(x => x !== d); store.set('doses', doses); renderRemind();""",
    """    dosesHidden.push(d.id); store.set('dosesHidden', dosesHidden.slice(-200)); mine.doses = mine.doses.filter(x => x !== d); if (scope === 'shop') doses = mine.doses; renderRemind();""")
rep("""  o.status = 'entregue'; o.byClient = true; (o.hist ||= []).push({s:'entregue', at:new Date().toISOString(), by:'cliente'});
  seen[o.n] = 'entregue';
  store.set('orders', orders); sound('entregue');""", """  rpc('client_received', {p_token:devToken, p_n:o.n}).then(r => { if (r && r.order) { mergeOrder(r.order); seen[o.n] = r.order.status; renderHello(); if (page === 'my') renderMy(); } }).catch(err => feedback(err.message, true));
  o.status = 'entregue'; o.byClient = true; seen[o.n] = 'entregue';
  sound('entregue');""")
# minhas compras programadas: todas deste aparelho
rep("""  const list = programs.filter(x => x.fone === phone && x.status !== 'cancelada'), box = $('myProgs');""",
    """  const list = mine.programs.filter(x => x.status !== 'cancelada'), box = $('myProgs');""")
cut("$('myProgs').addEventListener('change', e => {", "function renderMy() {", """$('myProgs').addEventListener('change', async e => {
  const s = e.target.closest('[data-pf]'); if (!s) return;
  try { const r = await rpc('client_prog', {p_token:devToken, p_id:s.closest('[data-pid]').dataset.pid, p_action:'freq', p_freq:+s.value}); if (r.error) throw new Error(r.error); await refreshMine(); renderMyProgs(); feedback('Frequência alterada. Próxima: ' + dShort(r.program.next) + '.'); }
  catch (err) { feedback(err.message, true); }
});
$('myProgs').addEventListener('click', async e => {
  const b = e.target.closest('[data-pp]'); if (!b) return;
  const pg = mine.programs.find(x => x.id === b.closest('[data-pid]').dataset.pid); if (!pg) return;
  const pend = pendingCycle(pg);
  let act = 'skip';
  if (b.dataset.pp === 'skip') { if (pend && !confirm('Pular a próxima cancela o pedido nº ' + pad(pend.n) + ', que ainda não foi pago. Continuar?')) return; }
  else { if (!confirm('Cancelar esta compra programada?' + (pend ? '\\n\\nO pedido nº ' + pad(pend.n) + ' (reposição ainda não paga) também será cancelado.' : ''))) return; act = 'cancel'; }
  try {
    const r = await rpc('client_prog', {p_token:devToken, p_id:pg.id, p_action:act}); if (r.error) throw new Error(r.error);
    await refreshMine();
    feedback(act === 'skip' ? 'Próxima passou para ' + dShort(r.program.next) + '.' : 'Compra programada cancelada.' + ((r.canceled || []).length ? ' O pedido nº ' + r.canceled.map(pad).join(', ') + ' também foi cancelado.' : ''));
  } catch (err) { feedback(err.message, true); }
  renderMyProgs(); renderRemind(); renderHello(); if (page === 'my') renderMy();
});
""")
# Meus pedidos: os pedidos feitos neste aparelho
cut("function renderMy() {", "$('myChange').addEventListener('click'", """function renderMy() {
  const list = mine.orders, phone = me(), c = customers[phone];
  renderMyProgs();
  $('myWho').innerHTML = list.length ? 'Pedidos feitos <b>neste aparelho</b>' + (c && c.nome ? ' · ' + esc(c.nome) : '') : 'Os pedidos feitos neste aparelho aparecem aqui.';
  $('myForm').hidden = true; $('myChange').hidden = true;
  $('myList').innerHTML = list.length ? list.map(o => {
    const items = o.items.reduce((s, i) => s + i.qty, 0);
    return '<details class="folder" data-n="' + o.n + '"><summary>' + ic(o.mode === 'entrega' ? 'truck' : 'store') + '<span class="ftitle"><strong>Pedido nº ' + pad(o.n) + '</strong><small>' + dt(o.at) + ' · ' + items + (items === 1 ? ' item' : ' itens') + '</small></span><span class="fright"><strong>' + (o.fee === null ? brl(o.sub) + ' + entrega' : brl(o.total)) + '</strong>' + statBadge(o) + payBadge(o) + '</span></summary>' +
      '<div class="fbody">' + stepsHTML(o) + '<div style="margin-top:.8rem">' + orderHTML(o) + '</div><div class="lo-act" style="margin-top:.8rem">' + (canConfirm(o) ? '<button type="button" class="primary hasic" data-recebi>' + ic('ok') + 'Recebi meu pedido</button>' : '') + '<button type="button" class="hasic" data-again>' + ic('repeat') + 'Comprar de novo</button></div></div></details>';
  }).join('') : '<p class="empty">Nenhum pedido feito neste aparelho ainda.</p>';
  paintIcons($('myList'));
}
""")
rep("""$('myList').addEventListener('click', async e => {
  if (e.target.closest('[data-unlock]')) { if (await verifyPhone(me())) { renderMy(); feedback('Telefone confirmado.'); } return; }""",
    """$('myList').addEventListener('click', async e => {""")

# ---------- painel: escopo dos dados e login do Supabase ----------
rep("  else if (pg === 'admin') { if (admOpen()) {", "  setScope(pg === 'admin' && admOk ? 'admin' : 'shop');\n  if (pg !== 'admin' && pg !== 'home' && pg !== 'my') {}\n  else if (pg === 'admin') { if (admOk) {")
rep("""  if (pg !== 'admin' && pg !== 'home' && pg !== 'my') {}
  else if (pg === 'admin')""", """  if (pg === 'admin')""")

# ---------- render(): escolhe os dados do painel ou da loja antes de desenhar ----------
rep("""  setScope(pg === 'admin' && admOk ? 'admin' : 'shop');
  if (pg === 'admin')""", """  else if (pg === 'admin')""")
rep("  page = pg; lastPage = pg;\n", "  page = pg; lastPage = pg;\n  setScope(pg === 'admin' && admOk ? 'admin' : 'shop');\n")
rep("const admName = () => (store.get('admAcc', null) || {}).nome || 'Loja';",
    "const admName = () => (admUser && admUser.user_metadata && admUser.user_metadata.nome) || 'Mauro';")

# ---------- login do painel pelo Supabase (e-mail + senha, recuperação por e-mail) ----------
rep('<label class="lkf"><span data-ic="user"></span><input id="lkName" placeholder="Seu nome" maxlength="30" aria-label="Seu nome"></label>',
    '<label class="lkf"><span data-ic="user"></span><input id="lkName" type="email" placeholder="Seu e-mail" maxlength="120" autocomplete="username" aria-label="E-mail"></label>')
rep('<input id="lkPass" type="password" placeholder="Senha" maxlength="40" aria-label="Senha">', '<input id="lkPass" type="password" placeholder="Senha" maxlength="72" autocomplete="current-password" aria-label="Senha">')
rep('<div class="lkrow"><label class="lkchk"><input type="checkbox" id="lkRem" checked> Lembrar neste aparelho</label>', '<div class="lkrow"><label class="lkchk" hidden><input type="checkbox" id="lkRem" checked> Lembrar neste aparelho</label>')
a = t.index("const passHash = s =>"); b = t.index("$('lkNote').addEventListener('click'", a)
t = t[:a] + """const admOpen = () => admOk;
let lkMode = 'login', lkBusy = false;
function showLock(mode) {
  lkMode = mode || 'login';
  $('admLock').hidden = false; document.querySelector('.admshell').hidden = true;
  $('lockForm').classList.remove('showrec'); $('lkRecBox').hidden = true; $('lkRecWrap').hidden = true;
  const L = lkMode;
  $('lkTitle').textContent = L === 'forgot' ? 'Recuperar senha' : L === 'newpass' ? 'Crie sua senha' : 'Área da loja';
  $('lkSub').textContent = L === 'forgot' ? 'Digite seu e-mail. Vamos mandar um link para você criar uma senha nova.' : L === 'newpass' ? 'Escolha a senha que você vai usar para entrar no painel (pelo menos 8 caracteres).' : 'Entre com seu e-mail e senha.';
  $('lkName').closest('.lkf').hidden = L === 'newpass'; $('lkPass').closest('.lkf').hidden = L === 'forgot'; $('lkConfWrap').hidden = L !== 'newpass';
  $('lkForgot').hidden = L !== 'login';
  $('lkPass').placeholder = L === 'newpass' ? 'Senha nova' : 'Senha'; $('lkPass').autocomplete = L === 'newpass' ? 'new-password' : 'current-password';
  $('lkPass').value = ''; $('lkConf').value = ''; $('lkErr').textContent = ''; $('lkErr').style.color = '';
  $('lkBtn').firstChild.textContent = L === 'forgot' ? 'Mandar link ' : L === 'newpass' ? 'Salvar senha e entrar ' : 'Entrar no painel ';
  $('lkNote').innerHTML = L !== 'login' ? '<button type="button" id="lkCancel">Voltar para entrar com a senha</button>' : '';
  $('lkHi').textContent = (admUser && admUser.user_metadata && admUser.user_metadata.nome) || cfg.nome.split(' ')[0];
  const h = new Date().getHours();
  $('lkGreet').textContent = (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite') + '. Os pedidos de todos os aparelhos chegam aqui, ao vivo.';
  $('lkToday').innerHTML = [['lock', 'Acesso só com e-mail e senha'], ['clock', 'Pedidos novos aparecem na hora'], ['box', 'Estoque e pagamentos no servidor']].map(([i, l]) => '<div>' + ic(i) + l + '</div>').join('');
  setTimeout(() => { const f = L === 'newpass' ? $('lkPass') : !$('lkName').value ? $('lkName') : $('lkPass'); if (!matchMedia('(pointer:coarse)').matches) f.focus(); }, 50);
}
function lkFail(msg) { $('lkErr').style.color = ''; $('lkErr').textContent = msg; const c = $('lockForm'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); }
async function enterPanel() {
  $('lkErr').style.color = 'var(--muted)'; $('lkErr').textContent = 'Carregando o painel…';
  try { await loadAdmin(); } catch (err) { return lkFail(err.message); }
  startRealtime(); setScope('admin');
  $('admLock').hidden = true; document.querySelector('.admshell').hidden = false; showTab('home'); window.scrollTo(0, 0);
  sound('unlock');
}
async function afterLogin(user) {
  let ok = false; try { ok = await rpc('is_admin'); } catch {}
  if (!ok) { await sb.auth.signOut(); admOk = false; return lkFail('Este e-mail não tem acesso ao painel.'); }
  admUser = user; admOk = true;
  if (user.user_metadata && user.user_metadata.must_change) return showLock('newpass');
  await enterPanel();
}
$('lockForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (lkBusy) return; lkBusy = true; $('lkBtn').disabled = true;
  try {
    if (lkMode === 'login') {
      const email = $('lkName').value.trim().toLowerCase(), pass = $('lkPass').value;
      if (!email || !pass) return lkFail('Digite e-mail e senha.');
      const {data, error} = await sb.auth.signInWithPassword({email, password:pass});
      if (error) { $('lkPass').value = ''; return lkFail(/rate|many/i.test(error.message) ? 'Muitas tentativas. Espere um pouco e tente de novo.' : /confirm/i.test(error.message) ? 'Confirme o seu e-mail antes de entrar.' : 'E-mail ou senha errados.'); }
      return await afterLogin(data.user);
    }
    if (lkMode === 'forgot') {
      const email = $('lkName').value.trim().toLowerCase();
      if (!/^\\S+@\\S+\\.\\S+$/.test(email)) return lkFail('Digite o seu e-mail.');
      const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: location.origin + location.pathname + '#/loja'});
      if (error) return lkFail(/rate|many|seconds/i.test(error.message) ? 'Espere um minuto antes de pedir outro link.' : 'Não foi possível mandar o e-mail agora.');
      $('lkErr').style.color = 'var(--green)'; $('lkErr').textContent = 'Pronto! Se esse e-mail tem acesso, chega um link em alguns minutos (veja também o spam).';
      return;
    }
    if (lkMode === 'newpass') {
      const pass = $('lkPass').value;
      if (pass.length < 8) return lkFail('A senha precisa ter pelo menos 8 caracteres.');
      if (pass !== $('lkConf').value) return lkFail('As duas senhas não estão iguais.');
      const {data, error} = await sb.auth.updateUser({password:pass, data:{must_change:false}});
      if (error) return lkFail(/different|same/i.test(error.message) ? 'Escolha uma senha diferente da anterior.' : 'Não foi possível salvar a senha. Entre de novo.');
      feedback('Senha salva.');
      return await afterLogin(data.user);
    }
  } finally { lkBusy = false; $('lkBtn').disabled = false; }
});
$('lkEye').addEventListener('click', () => { const show = $('lkPass').type === 'password'; $('lkPass').type = $('lkConf').type = show ? 'text' : 'password'; $('lkEye').innerHTML = ic(show ? 'eyeoff' : 'eye'); $('lkEye').setAttribute('aria-label', show ? 'Esconder senha' : 'Mostrar senha'); });
$('lkForgot').addEventListener('click', () => showLock('forgot'));
if (sb) sb.auth.onAuthStateChange((ev, session) => { if (ev === 'PASSWORD_RECOVERY' && session) { admUser = session.user; admOk = false; setTimeout(() => { go('#/loja'); showLock('newpass'); }, 50); } });
""" + t[b:]
rep("""$('admOut').addEventListener('click', () => { try { sessionStorage.removeItem('vendas.admOk'); } catch {} localStorage.removeItem('vendas.admRem'); feedback('Você saiu do painel.'); go('#/'); });""",
    """$('admOut').addEventListener('click', async () => { try { await sb.auth.signOut(); } catch {} admOk = false; admUser = null; if (rtChan) { sb.removeChannel(rtChan); rtChan = null; } setScope('shop'); await loadShop().catch(() => {}); feedback('Você saiu do painel.'); go('#/'); });""")
# após entrar, a tela de "código de recuperação" do modelo offline não existe mais
rep("""$('lkRecGo').addEventListener('click', () => { if ($('lkSaved').checked) enterPanel(); });""", "") if "$('lkRecGo').addEventListener('click', () => { if ($('lkSaved').checked) enterPanel(); });" in t else None

# ---------- ações do painel no servidor ----------
rep("$('payForm').addEventListener('submit', e => {", "$('payForm').addEventListener('submit', async e => {")
rep("  const r = confirmPayment(payN, v);", "  const r = await confirmPayment(payN, v);")
rep("$('orderList').addEventListener('click', e => {", "$('orderList').addEventListener('click', async e => {")
rep("    const r = cancelOrder(o.n, {restock});", "    const r = await cancelOrder(o.n, {restock});")
rep("""  o.status = s; o.hist.push({s, at:new Date().toISOString(), by:admName()});
  store.set('orders', orders); renderOrders(); renderSide(); sound(s);""", """  try { const r = await rpc('set_status', {p_n:o.n, p_status:s, p_by:admName()}); if (r.order) mergeOrder(r.order); } catch (err) { return feedback(err.message, true); }
  renderOrders(); renderSide(); sound(s);""")
rep("$('admProgs').addEventListener('click', e => {", "$('admProgs').addEventListener('click', async e => {")
rep("  const r = cancelProgram(pg.id, admName());", "  const r = await cancelProgram(pg.id, admName());")
rep("""$('clearOrders').addEventListener('click', () => { if (!confirm('Apagar todos os pedidos de teste? A numeração volta para 0001.')) return; orders = []; store.set('orders', orders); store.set('seq', 0); renderOrders(); feedback('Pedidos apagados.'); });""",
    """$('clearOrders').addEventListener('click', async () => { const n = adm.orders.filter(o => o.demo).length; if (!n) return feedback('Não há pedidos de exemplo para apagar. Pedidos de clientes não são apagados.'); if (!confirm('Apagar os ' + n + ' pedidos de exemplo? Os pedidos de clientes ficam.')) return; const {error} = await sb.from('orders').delete().eq('data->>demo', 'true'); if (error) return feedback('Não foi possível apagar.', true); await loadAdmin(); setScope('admin'); orders = adm.orders; renderOrders(); renderSide(); feedback('Pedidos de exemplo apagados.'); });""")
rep('<button id="clearOrders" class="danger" type="button" data-ic="trash">Apagar pedidos de teste</button>', '<button id="clearOrders" class="danger" type="button" data-ic="trash">Apagar pedidos de exemplo</button>')
rep("""  $('ordersInfo').textContent = orders.length ? orders.length + (orders.length === 1 ? ' pedido de teste' : ' pedidos de teste') : '';""",
    """  $('ordersInfo').textContent = orders.length ? orders.length + (orders.length === 1 ? ' pedido' : ' pedidos') + ' · chegam ao vivo de todos os aparelhos' : '';""")
rep("  $('clearOrders').hidden = !orders.length;", "  $('clearOrders').hidden = !orders.some(o => o.demo);")

# produtos: salvam no servidor (fotos vão para o armazenamento de arquivos)
rep("""  if (a === 'edit') return openProd(p);
  if (a === 'toggle') { p.active = !p.active; feedback(p.active ? 'Produto visível na loja.' : 'Produto ocultado da loja.'); }
  if (a === 'dup') { const c = JSON.parse(JSON.stringify(p)); c.id = uid(); c.name += ' (cópia)'; products.splice(products.indexOf(p) + 1, 0, c); feedback('Produto duplicado.'); }
  if (a === 'del') { if (!confirm('Excluir "' + p.name + '"? Isso não pode ser desfeito.')) return; products = products.filter(x => x !== p); feedback('Produto excluído.'); }
  store.set('products', products); cleanCart(); store.set('cart', cart); renderProdTable();""", """  if (a === 'edit') return openProd(p);
  try {
    if (a === 'toggle') { p.active = !p.active; await saveProduct(p); feedback(p.active ? 'Produto visível na loja.' : 'Produto ocultado da loja.'); }
    if (a === 'dup') { const c = JSON.parse(JSON.stringify(p)); c.id = uid(); c.name += ' (cópia)'; c.vars.forEach(x => delete x.ean); await saveProduct(c); products.splice(products.indexOf(p) + 1, 0, c); feedback('Produto duplicado.'); }
    if (a === 'del') { if (!confirm('Excluir "' + p.name + '"? Isso não pode ser desfeito.')) return; const {error} = await sb.from('products').delete().eq('id', p.id); if (error) throw new Error('Não foi possível excluir.'); products = products.filter(x => x !== p); feedback('Produto excluído.'); }
  } catch (err) { if (a === 'toggle') p.active = !p.active; feedback(err.message, true); }
  cleanCart(); store.set('cart', cart); renderProdTable();""")
rep("$('prodTable').addEventListener('click', e => {", "$('prodTable').addEventListener('click', async e => {")
rep("$('prodForm').addEventListener('submit', e => {", "$('prodForm').addEventListener('submit', async e => {")
rep("""  if (editing) { if (sig(editing.vars) !== sig(vars)) cart = cart.filter(c => c.pid !== editing.id); Object.assign(editing, data); }
  else products.unshift({id:uid(), ...data});
  if (!store.set('products', products)) return;""", """  const target = editing ? {...editing, ...data} : {id:uid(), ...data};
  const sbtn = $('prodForm').querySelector('button[type=submit]'); sbtn.disabled = true; const pdone = FX.prog(sbtn);
  try { target.img = await uploadImg(target.img, target.id); await saveProduct(target); }
  catch (err) { pdone(false); $('pErr').textContent = err.message; $('pErr').hidden = false; sound('error'); return; }
  finally { sbtn.disabled = false; }
  await pdone(true);
  if (editing) { if (sig(editing.vars) !== sig(vars)) cart = cart.filter(c => c.pid !== editing.id); Object.assign(editing, target); }
  else products.unshift(target);""")

# configurações: salvam no servidor; a chave da distância fica só no servidor
rep("""  $('cOrs').value = orsKey; $('orsStatus').textContent = keyOk(orsKey) ? 'Chave salva.' : 'Sem chave: a taxa fica "a confirmar".';""",
    """  $('cOrs').value = ''; $('cOrs').placeholder = orsOn ? 'Chave guardada no servidor (deixe vazio para manter)' : 'Cole aqui a chave do OpenRouteService'; $('orsStatus').textContent = orsOn ? 'Chave guardada no servidor.' : 'Sem chave: a taxa fica "a confirmar".';""")
cut("$('orsTest').addEventListener('click', async () => {", "$('cfgForm').addEventListener('submit'", """$('orsTest').addEventListener('click', async () => {
  const k = $('cOrs').value.trim();
  if (k && !keyOk(k)) return feedback('Cole a chave inteira antes de testar.', true);
  $('orsStatus').textContent = 'Testando…';
  try {
    if (k) { await rpc('set_ors_key', {p_key:k}); orsOn = true; $('cOrs').value = ''; }
    if (!orsOn) return $('orsStatus').textContent = 'Cole a chave primeiro.';
    const r = await callFn({action:'quote', end:'Rua Floriano Peixoto, 100', bairro:'Centro'});
    $('orsStatus').textContent = r.status === 'ok' ? 'Funcionou! Teste: Centro fica a ' + String(r.km).replace('.', ',') + ' km da loja.' : r.status === 'badkey' ? 'A chave foi recusada. Confira e cole de novo.' : 'A chave foi salva, mas o teste não achou o endereço da loja. Confira o endereço.';
  } catch (err) { $('orsStatus').textContent = err.message; }
});
""")
rep("$('cfgForm').addEventListener('submit', e => {", "$('cfgForm').addEventListener('submit', async e => {")
rep("""  if (storeText() !== oldEnd) { store.set('orsOrigin', null); store.set('dist', {}); }
  orsKey = k; store.set('orsKey', orsKey);
  store.set('cfg', cfg); applyCfg(); fillCfg(); feedback('Configurações salvas.'); sound('add');""", """  const cdone = FX.prog(e.submitter || $('cfgForm').querySelector('button[type=submit]'));
  try {
    const data = {...cfg}; delete data.orsKey;
    const {error} = await sb.from('settings').update({data, updated_at:new Date().toISOString()}).eq('id', 1);
    if (error) throw new Error('Não foi possível salvar as configurações no servidor.');
    if (k) { await rpc('set_ors_key', {p_key:k}); orsOn = true; }
  } catch (err) { cdone(false); return feedback(err.message, true); }
  cdone(true); applyCfg(); fillCfg(); feedback('Configurações salvas. Já valem para todos os clientes.'); sound('add');""")

# backup: restaurar = mandar para o servidor
cut("$('importFile').addEventListener('change', async e => {", "$('resetBtn').addEventListener('click'", """$('importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let d; try { d = JSON.parse(await f.text()); if (d.app !== 'Vendas' || !Array.isArray(d.products)) throw 0; } catch { return feedback('Esse arquivo não é um backup do Vendas.', true); }
  if (!confirm('Mandar este backup para a loja online?\\n\\n' + d.products.length + ' produtos, ' + (d.orders || []).length + ' pedidos e as configurações.\\nProdutos com o mesmo código são substituídos; pedidos que já existem não são repetidos.')) return;
  feedback('Enviando o backup…');
  try {
    const prods = [];
    for (const p of d.products) { const c = {...p}; if (c.img && c.img.startsWith('data:')) { try { c.img = await uploadImg(c.img, c.id); } catch { c.img = ''; } } prods.push(c); }
    const r = await rpc('import_backup', {p:{products:prods, orders:d.orders || [], programs:d.programs || [], cfg:d.cfg || null}});
    await loadShop(); await loadAdmin(); setScope('admin'); applyCfg(); showTab(curTab);
    feedback('Backup enviado: ' + r.products + ' produtos, ' + r.orders + ' pedidos, ' + r.programs + ' compras programadas.');
  } catch (err) { feedback(err.message, true); }
});
""")
rep('<button id="resetBtn" class="danger" type="button" data-ic="alert">Voltar aos produtos de exemplo</button>', '')
rep("""$('resetBtn').addEventListener('click', () => {""", """if ($('resetBtn')) $('resetBtn').addEventListener('click', () => {""")
rep('<p class="hint" style="margin-top:0">O backup guarda produtos, configurações e pedidos num arquivo. Também serve para levar os produtos para a versão online depois.</p>',
    '<p class="hint" style="margin-top:0">Baixe uma cópia de tudo em arquivo quando quiser. Para trazer os produtos do Vendas antigo (do computador), use <b>Restaurar backup</b> com o arquivo baixado lá.</p>')
rep("window.addEventListener('storage', e => {\n  if (!e.key || !e.key.startsWith('vendas.')) return;", "window.addEventListener('storage', e => {\n  return;")

# funções do servidor (substituem as versões locais; em JS a última declaração vale)
rep("/* início */", """/* ===== AÇÕES DO PAINEL NO SERVIDOR ===== */
function freshData() {}
async function reloadProducts() { const {data, error} = await sb.from('products').select('id,data'); if (!error) { products = rowsToProducts(data); resCache = null; } }
async function confirmPayment(n, amount) {
  if (payBusy) return {ok:false, msg:'Aguarde, confirmando…'};
  payBusy = true;
  try {
    const r = await rpc('confirm_payment', {p_n:n, p_amount:amount, p_by:admName()});
    if (r.o) mergeOrder(r.o);
    if (r.pg) { const i = adm.programs.findIndex(x => x.id === r.pg.id); if (i >= 0) adm.programs[i] = r.pg; }
    if (r.ok) await reloadProducts();
    return {...r, short: r.short ? r.short.map(String) : undefined};
  } catch (err) { return {ok:false, msg:err.message}; }
  finally { payBusy = false; }
}
async function cancelOrder(n, opts = {}) {
  try { const r = await rpc('cancel_order', {p_n:n, p_restock:opts.restock !== false, p_by:admName(), p_note:opts.note || ''}); if (r.order) { mergeOrder(r.order); await reloadProducts(); return r.order; } return null; }
  catch (err) { feedback(err.message, true); return null; }
}
async function cancelProgram(id, by) {
  try { const r = await rpc('admin_prog', {p_id:id, p_action:'cancel', p_by:by}); if (r.error) throw new Error(r.error); await loadAdmin(); setScope('admin'); orders = adm.orders; programs = adm.programs; return {pg:r.program, pend:(r.canceled || []).map(n => ({n}))}; }
  catch (err) { feedback(err.message, true); return null; }
}
function makeDemo() { feedback('Na loja online não há pedidos de exemplo: os pedidos que aparecem aqui são de clientes.'); }

/* ===== INÍCIO (carrega a loja do servidor) ===== */
async function boot() {
  if (!sb) throw new Error('offline');
  await loadShop();
  try {
    const {data:{session}} = await sb.auth.getSession();
    if (session) { let ok = false; try { ok = await rpc('is_admin'); } catch {} if (ok) { admUser = session.user; admOk = !(session.user.user_metadata && session.user.user_metadata.must_change); if (admOk) { await loadAdmin(); startRealtime(); } } }
  } catch {}
}
let refreshing = false;
async function liveRefresh() {
  if (refreshing || document.hidden || !sb) return; refreshing = true;
  try {
    if (page === 'home' || page === 'my') { await refreshMine(); if (page === 'home') renderHello(); else renderMy(); }
    else if (['cat', 'prod', 'cart'].includes(page)) { const r = await sb.rpc('reserved_all'); if (!r.error) { resvServer = r.data || {}; resCache = null; } }
  } finally { refreshing = false; }
}
setInterval(liveRefresh, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) liveRefresh(); });
/* início */""")
rep("""paintIcons();
applyCfg(); cleanCart(); renderCart(); render();
firstPaint = false;
wasFree = !!totals().reason && cart.length > 0;""", """paintIcons();
document.body.classList.add('booting');
boot().then(() => {
  document.body.classList.remove('booting');
  applyCfg(); cleanCart(); renderCart(); render();
  if (page === 'home') FX.stagger($('homePage'), ':scope > :not([hidden])');
  firstPaint = false;
  wasFree = !!totals().reason && cart.length > 0;
}).catch(() => {
  document.body.classList.remove('booting');
  $('bootErr').hidden = false;
});""")
rep('Modelo offline: este pedido não foi enviado para a loja. Ele fica salvo em Área da loja › Pedidos, e você acompanha o status no topo da página.', 'Seu pedido chegou na loja. Você acompanha o andamento no topo da página e em Meus pedidos.')
rep('<small>Modelo offline: os pedidos são só uma simulação. Vendas 1.5</small><br>', '')
# tela de carregando / sem internet
rep('<body>', '<body>\n<div id="bootMsg" aria-live="polite"><span class="skt">Carregando a loja…</span><div class="sk"><i class="sk-hero"></i><div class="sk-cats"><i></i><i></i><i></i><i></i><i></i><i></i></div><i class="sk-tit"></i><div class="sk-grid">' + '<div class="sk-card"><i class="sk-img"></i><i class="sk-l1"></i><i class="sk-l2"></i><i class="sk-btn"></i></div>' * 8 + '</div></div></div>\n<div id="bootErr" hidden><b>Não foi possível abrir a loja.</b><br>Confira a internet e toque para tentar de novo.<br><button type="button" onclick="location.reload()">Tentar de novo</button></div>', 1)
i = t.rindex('</style>')
t = t[:i] + """
#bootMsg{display:none}
/* enquanto a loja carrega, o conteúdo fica fora da tela: assim nada 'pula' quando as faixas e os produtos chegam (CLS) */
body.booting>main,body.booting>footer{display:none}
/* tela esqueleto: o 'contorno' da loja aparece enquanto os produtos chegam (fica fixa, não empurra nada) */
body.booting #bootMsg{display:block;position:fixed;inset:0;z-index:15;background:#f4f6fb;overflow:hidden}
.skt{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.sk{max-width:1200px;margin:0 auto;padding:clamp(5.2rem,12vw,6.4rem) clamp(.8rem,3vw,1.5rem) 1rem}
.sk i{display:block;border-radius:14px;background:linear-gradient(100deg,#e6e9f4 40%,#f4f6fc 50%,#e6e9f4 60%) 0 0/300% 100%;animation:skshine 1.3s linear infinite}
@keyframes skshine{from{background-position:100% 0}to{background-position:0 0}}
.sk-hero{height:clamp(130px,26vw,230px);border-radius:24px!important}
.sk-cats{display:flex;gap:.8rem;margin:1.1rem 0;overflow:hidden}
.sk-cats i{flex:none;width:clamp(74px,14vw,150px);height:clamp(74px,14vw,150px);border-radius:20px}
.sk-tit{width:42%;max-width:260px;height:22px;margin:.4rem 0 .9rem}
.sk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:.8rem}
.sk-card{background:#fff;border:1px solid #e3e7f3;border-radius:1.35rem;padding:.7rem;display:grid;gap:.5rem}
.sk-img{aspect-ratio:1;border-radius:16px!important}
.sk-l1{height:14px;width:90%}.sk-l2{height:14px;width:55%}.sk-btn{height:36px;border-radius:12px!important;margin-top:.2rem}
#bootErr{position:fixed;inset:auto 1rem 1rem 1rem;z-index:101;background:white;border:1px solid #f0b9c0;border-radius:16px;padding:1rem;text-align:center;box-shadow:0 10px 30px rgba(23,33,135,.2)}
#bootErr button{margin-top:.6rem}
""" + t[i:]


# ======================= CONTAS DE CLIENTE (Google ou e-mail e senha) =======================
rep("const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true}}) : null;",
    "const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true, flowType:'pkce'}}) : null;\nlet custUser = null, custProfile = null;")
rep("""  const r = await fetch(SB_URL + '/functions/v1/pedido', {method:'POST', headers:{'Content-Type':'application/json', apikey:SB_KEY}, body:JSON.stringify(body)});""",
    """  const h = {'Content-Type':'application/json', apikey:SB_KEY};
  try { const {data:{session}} = await sb.auth.getSession(); if (session && custUser) h.Authorization = 'Bearer ' + session.access_token; } catch {}
  const r = await fetch(SB_URL + '/functions/v1/pedido', {method:'POST', headers:h, body:JSON.stringify(body)});""")
# caixa "Sua conta" em Meus pedidos + aviso no Finalizar + janela de entrar/criar conta
rep("""    <section id="myProgs" class="card" style="margin-top:1rem" hidden></section>""", """    <section id="acctBox" class="card acctbox" style="margin-top:1rem"></section>
    <section id="myProgs" class="card" style="margin-top:1rem" hidden></section>""")
rep("""        <fieldset class="part">
          <legend>Seus dados</legend>
          <label>Telefone / WhatsApp<input id="oFone\"""", """        <div class="acctnote" id="coAcct"></div>
        <fieldset class="part">
          <legend>Seus dados</legend>
          <label>Telefone / WhatsApp<input id="oFone\"""")
rep('<dialog id="payDialog">', """<dialog id="acctDlg">
  <div class="dhead"><h2 id="acTitle">Entrar na sua conta</h2><button type="button" class="ghost" data-close aria-label="Fechar" data-ic="x"></button></div>
  <div class="dbody">
    <p class="muted" id="acSub" style="margin-top:0">Com a conta, seus pedidos e endereço aparecem em qualquer celular ou computador.</p>
    <button type="button" class="gbtn" id="acGoogle"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z"/></svg>Entrar com Google</button>
    <div class="scanor"><span>ou com e-mail</span></div>
    <div class="actabs" role="tablist"><button type="button" data-am="login" aria-pressed="true">Entrar</button><button type="button" data-am="signup" aria-pressed="false">Criar conta</button></div>
    <form id="acForm" novalidate autocomplete="on">
      <label id="acNomeL" hidden>Seu nome<input id="acNome" maxlength="60" autocomplete="name"></label>
      <label id="acEmailL">E-mail<input id="acEmail" type="email" maxlength="120" autocomplete="email"></label>
      <label id="acPassL">Senha<input id="acPass" type="password" maxlength="72" autocomplete="current-password"></label>
      <label id="acConfL" hidden>Repita a senha<input id="acConf" type="password" maxlength="72" autocomplete="new-password"></label>
      <p class="lkerr" id="acErr" role="alert"></p>
      <button type="submit" class="primary" id="acGo" style="width:100%">Entrar</button>
      <p style="text-align:center;margin:.7rem 0 0"><button type="button" class="lklink" id="acForgot">Esqueci a senha</button></p>
    </form>
  </div>
</dialog>
<dialog id="payDialog">""")
i = t.rindex('</style>')
t = t[:i] + """
/* ===== conta do cliente ===== */
#acctDlg{width:min(420px,94vw)}
#admTop .hav{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--yellow);color:#1b2354;font-weight:800;font-size:.85rem}
.gbtn{width:100%;display:flex;align-items:center;justify-content:center;gap:.6rem;padding:.75rem;border-radius:999px;background:white;border:1px solid var(--line);font-weight:700;color:var(--ink);box-shadow:0 2px 8px rgba(23,33,135,.06)}
.gbtn:hover:not(:disabled){background:#f7f8fc}
.actabs{display:grid;grid-template-columns:1fr 1fr;background:#eef0f7;border-radius:12px;padding:3px;margin-bottom:.8rem}
.actabs button{border:0;background:transparent;border-radius:9px;padding:.45rem;font-weight:700;color:var(--muted);box-shadow:none}
.actabs button[aria-pressed=true]{background:white;color:var(--blue);box-shadow:0 2px 6px rgba(23,33,135,.1)}
.acctbox{display:flex;align-items:center;justify-content:space-between;gap:.8rem;flex-wrap:wrap}
.acctbox .who{display:flex;align-items:center;gap:.7rem}
.acctbox .av{width:42px;height:42px;border-radius:50%;background:var(--blue);color:white;display:grid;place-items:center;font-weight:800;flex:none;overflow:hidden}
.acctbox .av img{width:100%;height:100%;object-fit:cover}
.acctbox small{display:block;color:var(--muted)}
.acctnote{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap;margin:0 0 .7rem;padding:.6rem .8rem;border-radius:14px;background:#eef1ff;border:1px solid #d6dcff;font-size:.9rem}
.acctnote:empty{display:none}
.acctnote.on{background:#dff4e8;border-color:#bfe5cf}
""" + t[i:]
rep("/* ===== AÇÕES DO PAINEL NO SERVIDOR ===== */", r"""/* ===== CONTA DO CLIENTE ===== */
const custName = () => custProfile?.nome || custUser?.user_metadata?.full_name || custUser?.user_metadata?.name || custUser?.user_metadata?.nome || (custUser?.email || '').split('@')[0];
let acMode = 'login';
function acSet(m) {
  acMode = m;
  for (const b of document.querySelectorAll('[data-am]')) b.setAttribute('aria-pressed', b.dataset.am === m);
  $('acNomeL').hidden = m !== 'signup'; $('acConfL').hidden = !(m === 'signup' || m === 'newpass');
  $('acEmailL').hidden = m === 'newpass'; $('acPassL').hidden = m === 'forgot';
  $('acForgot').hidden = m !== 'login';
  document.querySelector('.actabs').hidden = m === 'forgot' || m === 'newpass';
  $('acGoogle').hidden = m === 'forgot' || m === 'newpass'; document.querySelector('#acctDlg .scanor').hidden = m === 'forgot' || m === 'newpass';
  $('acTitle').textContent = m === 'signup' ? 'Criar conta' : m === 'forgot' ? 'Recuperar senha' : m === 'newpass' ? 'Crie uma senha nova' : 'Entrar na sua conta';
  $('acGo').textContent = m === 'signup' ? 'Criar conta' : m === 'forgot' ? 'Mandar link' : m === 'newpass' ? 'Salvar senha' : 'Entrar';
  $('acPass').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('acErr').textContent = ''; $('acErr').style.color = '';
}
function openAcct(m = 'login') { acSet(m); $('acPass').value = ''; $('acConf').value = ''; $('acctDlg').showModal(); }
document.querySelector('.actabs').addEventListener('click', e => { const b = e.target.closest('[data-am]'); if (b) acSet(b.dataset.am); });
$('acForgot').addEventListener('click', () => acSet('forgot'));
const acMsg = (m, ok) => { $('acErr').style.color = ok ? 'var(--green)' : ''; $('acErr').textContent = m; if (!ok) sound('error'); };
const siteUrl = () => location.origin + location.pathname;
$('acGoogle').addEventListener('click', async () => {
  try { const {error} = await sb.auth.signInWithOAuth({provider:'google', options:{redirectTo:siteUrl() + '#/pedidos'}}); if (error) throw error; }
  catch (err) { acMsg(/not enabled|provider/i.test(err.message || '') ? 'O login com Google ainda não foi ligado pela loja.' : 'Não foi possível abrir o Google agora.'); }
});
$('acForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('acEmail').value.trim().toLowerCase(), pass = $('acPass').value;
  $('acGo').disabled = true;
  try {
    if (acMode === 'login') {
      if (!email || !pass) return acMsg('Digite e-mail e senha.');
      const {data, error} = await sb.auth.signInWithPassword({email, password:pass});
      if (error) return acMsg(/confirm/i.test(error.message) ? 'Confirme seu e-mail primeiro (veja a caixa de entrada e o spam).' : /rate|many/i.test(error.message) ? 'Muitas tentativas. Espere um pouco.' : 'E-mail ou senha errados.');
      await onCustLogin(data.user); $('acctDlg').close(); feedback('Bem-vindo, ' + custName() + '!');
    } else if (acMode === 'signup') {
      const nome = $('acNome').value.trim();
      if (!nome) return acMsg('Digite seu nome.');
      if (!/^\S+@\S+\.\S+$/.test(email)) return acMsg('Digite um e-mail válido.');
      if (pass.length < 8) return acMsg('A senha precisa ter pelo menos 8 caracteres.');
      if (pass !== $('acConf').value) return acMsg('As duas senhas não estão iguais.');
      const {data, error} = await sb.auth.signUp({email, password:pass, options:{emailRedirectTo:siteUrl() + '#/pedidos', data:{nome}}});
      if (error) return acMsg(/registered|exists/i.test(error.message) ? 'Esse e-mail já tem conta. Use "Entrar".' : /rate|many|seconds/i.test(error.message) ? 'Muitos cadastros agora. Tente em alguns minutos.' : /weak|password/i.test(error.message) ? 'Escolha uma senha mais forte.' : 'Não foi possível criar a conta agora.');
      if (data.session) { await onCustLogin(data.user); $('acctDlg').close(); feedback('Conta criada!'); }
      else acMsg('Conta criada! Enviamos um e-mail para ' + email + '. Clique no link dele para ativar (veja também o spam).', true);
    } else if (acMode === 'forgot') {
      if (!/^\S+@\S+\.\S+$/.test(email)) return acMsg('Digite seu e-mail.');
      const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo:siteUrl() + '#/pedidos'});
      if (error) return acMsg('Não foi possível mandar o e-mail agora. Tente em alguns minutos.');
      acMsg('Pronto! Se esse e-mail tem conta, chega um link em alguns minutos (veja o spam).', true);
    } else if (acMode === 'newpass') {
      if (pass.length < 8) return acMsg('A senha precisa ter pelo menos 8 caracteres.');
      if (pass !== $('acConf').value) return acMsg('As duas senhas não estão iguais.');
      const {data, error} = await sb.auth.updateUser({password:pass});
      if (error) return acMsg('Não foi possível salvar a senha.');
      await onCustLogin(data.user); $('acctDlg').close(); feedback('Senha salva.');
    }
  } finally { $('acGo').disabled = false; }
});
async function onCustLogin(user) {
  custUser = user;
  try { await rpc('claim_device', {p_token:devToken}); } catch {}
  try { const {data} = await sb.from('profiles').select('data').eq('user_id', user.id).maybeSingle(); custProfile = data ? data.data : null; } catch {}
  if (custProfile && custProfile.fone) customers[custProfile.fone] = {...(customers[custProfile.fone] || {}), ...custProfile}; 
  await refreshMine(); renderAcct(); renderHello(); if (page === 'my') renderMy();
}
async function saveProfile(c) {
  if (!custUser) return;
  custProfile = {...(custProfile || {}), ...c};
  try { await sb.from('profiles').upsert({user_id:custUser.id, data:custProfile, updated_at:new Date().toISOString()}); } catch {}
}
/* topo: o ícone de pessoa é a conta do cliente (lei de Jakob); o dono entra pelo "Área da loja" do rodapé */
function hdrAcct() {
  const hb = $('admTop');
  if (custUser) { const n = custName(); hb.innerHTML = '<span class="hav">' + esc(n.slice(0, 1).toUpperCase()) + '</span><span class="t">' + esc(n.split(' ')[0]) + '</span>'; hb.title = hb.ariaLabel = 'Minha conta e meus pedidos'; }
  else { hb.innerHTML = ic('user') + '<span class="t">Entrar</span>'; hb.title = hb.ariaLabel = 'Entrar ou criar conta'; }
}
function renderAcct() {
  hdrAcct();
  const box = $('acctBox'), note = $('coAcct');
  if (custUser) {
    const n = custName(), pic = custUser.user_metadata?.avatar_url;
    box.innerHTML = '<div class="who"><span class="av">' + (pic ? '<img src="' + esc(pic) + '" alt="" referrerpolicy="no-referrer">' : esc(n.slice(0, 1).toUpperCase())) + '</span><span><b>' + esc(n) + '</b><small>' + esc(custUser.email || '') + '</small></span></div><button type="button" class="mini" id="acOut">Sair da conta</button>';
    note.className = 'acctnote on'; note.innerHTML = '<span>' + ic('ok') + ' Comprando como <b>' + esc(n) + '</b>. O pedido fica na sua conta.</span>';
  } else {
    box.innerHTML = '<div class="who"><span class="av">' + ic('user') + '</span><span><b>Entre na sua conta</b><small>Veja seus pedidos em qualquer aparelho. Também dá para comprar sem conta.</small></span></div><button type="button" class="primary mini" data-acopen>Entrar ou criar conta</button>';
    note.className = 'acctnote'; note.innerHTML = '<span>Tem conta? Entre para guardar seus pedidos e endereço.</span><button type="button" class="mini" data-acopen>Entrar</button>';
  }
  paintIcons(box); paintIcons(note);
}
$('admTop').addEventListener('click', () => { if (admUser && admOk) return go('#/loja'); if (custUser) return go('#/pedidos'); openAcct('login'); });
document.addEventListener('click', async e => {
  if (e.target.closest('[data-acopen]')) return openAcct('login');
  if (e.target.closest('#acOut')) { await sb.auth.signOut(); custUser = null; custProfile = null; admOk = false; await refreshMine(); renderAcct(); renderHello(); if (page === 'my') renderMy(); feedback('Você saiu da conta.'); }
});
function fillFromProfile() {
  const c = custProfile; if (!c) return;
  for (const [id, k] of [['oFone', 'fone'], ['oNome', 'nome'], ['oEnd', 'end'], ['oBairro', 'bairro']]) if (!$(id).value && c[k]) $(id).value = k === 'fone' ? fone(c[k]) : c[k];
  if (!$('oComp').value && (c.comp || c.ref)) $('oComp').value = [c.comp, c.ref].filter(Boolean).join(' · ').slice(0, 80);
}
/* ===== AÇÕES DO PAINEL NO SERVIDOR ===== */""")
# depois do pedido: guarda os dados na conta
rep("""  customers[fd] = m === 'entrega' ? cust : {...prev, fone:fd, nome:cust.nome}; store.set('customers', customers);""",
    """  customers[fd] = m === 'entrega' ? cust : {...prev, fone:fd, nome:cust.nome}; store.set('customers', customers);
  saveProfile(m === 'entrega' ? cust : {fone:fd, nome:cust.nome});""")
# Finalizar: preenche com a conta
rep("function prepCheckout() {", "function prepCheckout() {\n  renderAcct(); setTimeout(fillFromProfile, 0);")
rep("function renderMy() {\n  const list = mine.orders, phone = me(), c = customers[phone];", "function renderMy() {\n  renderAcct();\n  const list = mine.orders, phone = me(), c = customers[phone];")
rep("""'Pedidos feitos <b>neste aparelho</b>'""", """(custUser ? 'Seus pedidos' : 'Pedidos feitos <b>neste aparelho</b>')""")
# sessão: cliente x administrador; recuperação de senha vai para o lugar certo
rep("""if (sb) sb.auth.onAuthStateChange((ev, session) => { if (ev === 'PASSWORD_RECOVERY' && session) { admUser = session.user; admOk = false; setTimeout(() => { go('#/loja'); showLock('newpass'); }, 50); } });""",
    """if (sb) sb.auth.onAuthStateChange((ev, session) => {
  if (ev === 'PASSWORD_RECOVERY' && session) setTimeout(async () => {
    let isAdm = false; try { isAdm = await rpc('is_admin'); } catch {}
    if (isAdm) { admUser = session.user; admOk = false; go('#/loja'); showLock('newpass'); } else { custUser = session.user; go('#/pedidos'); openAcct('newpass'); }
  }, 50);
});""")
rep("""    if (session) { let ok = false; try { ok = await rpc('is_admin'); } catch {} if (ok) { admUser = session.user; admOk = !(session.user.user_metadata && session.user.user_metadata.must_change); if (admOk) { await loadAdmin(); startRealtime(); } } }""",
    """    if (session) { let ok = false; try { ok = await rpc('is_admin'); } catch {} if (ok) { admUser = session.user; admOk = !(session.user.user_metadata && session.user.user_metadata.must_change); if (admOk) { await loadAdmin(); startRealtime(); } } else await onCustLogin(session.user); }""")
# login do painel com conta de cliente: avisa sem derrubar a conta do cliente
rep("""  if (!ok) { await sb.auth.signOut(); admOk = false; return lkFail('Este e-mail não tem acesso ao painel.'); }""",
    """  if (!ok) { admOk = false; await onCustLogin(user); return lkFail('Este e-mail é de cliente e não tem acesso ao painel.'); }""")

# ======================= SEGURANÇA =======================
# Verificação em duas etapas (MFA) no painel: o admin ativa em Configurações com um aplicativo autenticador.
# Depois de ativada, o banco (is_admin) só libera o painel com o código (nível aal2). Ver migration 016.
rep("let resvServer = {}, orsOn = false, admUser = null, admOk = false, scope = 'shop';",
    "let resvServer = {}, orsOn = false, admUser = null, admOk = false, scope = 'shop', admPendMfa = false, admPendRec = false;")
rep("  lkMode = mode || 'login';", "  lkMode = mode || (admPendMfa ? 'mfa' : 'login');")
rep("""  $('lkTitle').textContent = L === 'forgot' ? 'Recuperar senha' : L === 'newpass' ? 'Crie sua senha' : 'Área da loja';""",
    """  $('lkTitle').textContent = L === 'mfa' ? 'Código de verificação' : L === 'forgot' ? 'Recuperar senha' : L === 'newpass' ? 'Crie sua senha' : 'Área da loja';""")
rep("""  $('lkSub').textContent = L === 'forgot' ?""", """  $('lkSub').textContent = L === 'mfa' ? 'Abra o aplicativo autenticador no celular e digite o código de 6 números de "Mauro Rações".' : L === 'forgot' ?""")
rep("""  $('lkName').closest('.lkf').hidden = L === 'newpass';""", """  $('lkName').closest('.lkf').hidden = L === 'newpass' || L === 'mfa'; $('lkEye').hidden = L === 'mfa';
  Object.assign($('lkPass'), L === 'mfa' ? {type:'text', inputMode:'numeric', maxLength:6} : {type:'password', inputMode:'text', maxLength:72});""")
rep("""  $('lkPass').placeholder = L === 'newpass' ? 'Senha nova' : 'Senha'; $('lkPass').autocomplete = L === 'newpass' ? 'new-password' : 'current-password';""",
    """  $('lkPass').placeholder = L === 'mfa' ? 'Código de 6 números' : L === 'newpass' ? 'Senha nova' : 'Senha'; $('lkPass').autocomplete = L === 'mfa' ? 'one-time-code' : L === 'newpass' ? 'new-password' : 'current-password';""")
rep("""  $('lkBtn').firstChild.textContent = L === 'forgot' ?""", """  $('lkBtn').firstChild.textContent = L === 'mfa' ? 'Confirmar código ' : L === 'forgot' ?""")
rep("""  $('lkNote').innerHTML = L !== 'login' ? '<button type="button" id="lkCancel">Voltar para entrar com a senha</button>' : '';""",
    """  $('lkNote').innerHTML = L === 'mfa' ? '<button type="button" id="lkMfaOut">Sair e entrar com outra conta</button>' : L !== 'login' ? '<button type="button" id="lkCancel">Voltar para entrar com a senha</button>' : '';""")
rep("""  $('lkToday').innerHTML = [['lock', 'Acesso só com e-mail e senha'],""", """  $('lkToday').innerHTML = [['lock', 'Acesso com e-mail, senha e código'],""")
rep("""async function afterLogin(user) {
  let ok = false;""", """async function afterLogin(user) {
  let need = false; try { need = await rpc('admin_needs_mfa'); } catch {}
  if (need) { admUser = user; admPendMfa = true; return showLock('mfa'); }
  admPendMfa = false;
  if (admPendRec) { admPendRec = false; admUser = user; admOk = false; return showLock('newpass'); }
  let ok = false;""")
rep("""    if (lkMode === 'forgot') {""", """    if (lkMode === 'mfa') {
      const code = $('lkPass').value.replace(/\\D/g, '');
      if (code.length !== 6) return lkFail('Digite os 6 números do aplicativo.');
      const {data:fs} = await sb.auth.mfa.listFactors();
      const f = ((fs && fs.totp) || []).find(x => x.status === 'verified');
      if (!f) return lkFail('Verificação não encontrada. Saia e entre de novo.');
      const {error} = await sb.auth.mfa.challengeAndVerify({factorId:f.id, code});
      $('lkPass').value = '';
      if (error) return lkFail(/rate|many/i.test(error.message) ? 'Muitas tentativas. Espere um pouco e tente de novo.' : 'Código errado ou vencido. Confira o aplicativo e tente de novo.');
      const {data:{user}} = await sb.auth.getUser();
      return await afterLogin(user);
    }
    if (lkMode === 'forgot') {""")
rep("""    let isAdm = false; try { isAdm = await rpc('is_admin'); } catch {}
    if (isAdm) {""", """    let isAdm = false, needMfa = false; try { isAdm = await rpc('is_admin'); needMfa = !isAdm && await rpc('admin_needs_mfa'); } catch {}
    if (needMfa) { admUser = session.user; admOk = false; admPendMfa = true; admPendRec = true; go('#/loja'); showLock('mfa'); }
    else if (isAdm) {""")
rep("""    if (session) { let ok = false; try { ok = await rpc('is_admin'); } catch {} if (ok) {""",
    """    if (session) { let ok = false, needMfa = false; try { ok = await rpc('is_admin'); needMfa = !ok && await rpc('admin_needs_mfa'); } catch {} if (needMfa) { admUser = session.user; admPendMfa = true; } else if (ok) {""")
rep("""$('lkNote').addEventListener('click', e => { if (e.target.id === 'lkCancel') showLock('login'); });""",
    """$('lkNote').addEventListener('click', async e => {
  if (e.target.id === 'lkCancel') showLock('login');
  if (e.target.id === 'lkMfaOut') { try { await sb.auth.signOut(); } catch {} admPendMfa = admPendRec = false; admUser = null; showLock('login'); }
});""")
# sair do painel também limpa o pedido de código
rep("""$('admOut').addEventListener('click', async () => { try { await sb.auth.signOut(); } catch {} admOk = false; admUser = null;""",
    """$('admOut').addEventListener('click', async () => { try { await sb.auth.signOut(); } catch {} admOk = false; admUser = null; admPendMfa = admPendRec = false;""")

rep("""else if (t === 'progs' || t === 'doses') renderAdmLists(); else fillCfg();""",
    """else if (t === 'progs' || t === 'doses') renderAdmLists(); else { fillCfg(); if (typeof renderMfa === 'function') renderMfa(); }""")

# ativar / desativar a verificação em duas etapas (Configurações)
rep("""        <fieldset class="part" style="grid-column:1/-1">
          <legend>Backup</legend>""", """        <fieldset class="part" style="grid-column:1/-1" id="mfaBox">
          <legend>Segurança do painel</legend>
          <p class="hint" style="margin-top:0">Verificação em duas etapas: além da senha, o painel pede um código de 6 números que muda a cada 30 segundos, gerado por um aplicativo no seu celular (Google Authenticator, Microsoft Authenticator ou Authy). Mesmo que alguém descubra a senha, não entra sem o celular.</p>
          <div id="mfaArea"></div>
        </fieldset>
        <fieldset class="part" style="grid-column:1/-1">
          <legend>Backup</legend>""")
rep("""/* ===== AÇÕES DO PAINEL NO SERVIDOR ===== */
function freshData() {}""", """/* ===== AÇÕES DO PAINEL NO SERVIDOR ===== */
function freshData() {}
/* verificação em duas etapas */
let mfaNew = null;
async function renderMfa() {
  const el = $('mfaArea'); if (!el || !sb) return;
  let on = null;
  try { const {data} = await sb.auth.mfa.listFactors(); on = ((data && data.totp) || []).find(x => x.status === 'verified') || null; } catch {}
  if (on) { el.innerHTML = '<p><b style="color:var(--green)">● Ativada.</b> O painel pede o código do aplicativo a cada entrada.</p><button type="button" class="mini ghost" data-mfa="off">Desativar</button>'; return; }
  if (mfaNew) {
    el.innerHTML = '<ol class="hint" style="padding-left:1.2rem"><li>Instale no celular o <b>Google Authenticator</b> (ou Microsoft Authenticator / Authy).</li><li>No aplicativo, toque em <b>+</b> e <b>Ler código QR</b>, e aponte para o quadrado abaixo.</li><li>Digite aqui o código de 6 números que aparecer.</li></ol>' +
      '<div style="display:flex;gap:1rem;flex-wrap:wrap;align-items:center"><img src="' + esc(mfaNew.qr) + '" alt="Código QR para o aplicativo autenticador" width="180" height="180" style="background:#fff;border-radius:12px;padding:6px">' +
      '<div><p class="hint" style="margin:0">Sem câmera? Digite esta chave no aplicativo:</p><code style="word-break:break-all;user-select:all">' + esc(mfaNew.secret) + '</code>' +
      '<div style="display:flex;gap:.5rem;margin-top:.6rem"><input id="mfaCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="Código de 6 números" aria-label="Código de 6 números" style="max-width:12rem"><button type="button" class="mini" data-mfa="verify">Confirmar</button><button type="button" class="mini ghost" data-mfa="cancel">Cancelar</button></div></div></div>';
    return;
  }
  el.innerHTML = '<p><b style="color:var(--red)">● Desligada.</b> Hoje o painel pede só e-mail e senha.</p><button type="button" class="mini" data-mfa="on">Ativar verificação em duas etapas</button>';
}
async function mfaClean() { try { const {data} = await sb.auth.mfa.listFactors(); for (const f of (data && data.all) || []) if (f.status !== 'verified') await sb.auth.mfa.unenroll({factorId:f.id}); } catch {} }
$('mfaArea') && $('mfaArea').addEventListener('click', async e => {
  const b = e.target.closest('[data-mfa]'); if (!b) return; const a = b.dataset.mfa;
  b.disabled = true;
  try {
    if (a === 'on') {
      await mfaClean();
      const {data, error} = await sb.auth.mfa.enroll({factorType:'totp', friendlyName:'Painel Mauro Rações', issuer:'Mauro Rações'});
      if (error) throw new Error('Não foi possível começar agora. Tente de novo.');
      const q = String(data.totp.qr_code || ''), i = q.indexOf(',');
      mfaNew = {id:data.id, qr:/^data:image\\/svg\\+xml/.test(q) && q.slice(i + 1, i + 2) === '<' ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(q.slice(i + 1)) : q, secret:data.totp.secret};
    } else if (a === 'cancel') { if (mfaNew) await sb.auth.mfa.unenroll({factorId:mfaNew.id}).catch(() => {}); mfaNew = null; }
    else if (a === 'verify') {
      const code = ($('mfaCode').value || '').replace(/\\D/g, '');
      if (code.length !== 6) throw new Error('Digite os 6 números do aplicativo.');
      const {error} = await sb.auth.mfa.challengeAndVerify({factorId:mfaNew.id, code});
      if (error) throw new Error('Código errado ou vencido. Confira o aplicativo e tente de novo.');
      mfaNew = null; feedback('Verificação em duas etapas ativada. Da próxima vez o painel vai pedir o código.'); sound('add');
    } else if (a === 'off') {
      if (!confirm('Desativar a verificação em duas etapas? O painel volta a pedir só e-mail e senha.')) return;
      const {data} = await sb.auth.mfa.listFactors();
      for (const f of (data && data.all) || []) { const {error} = await sb.auth.mfa.unenroll({factorId:f.id}); if (error) throw new Error('Não foi possível desativar. Saia e entre de novo no painel (com o código) e tente outra vez.'); }
      await sb.auth.refreshSession().catch(() => {});
      feedback('Verificação em duas etapas desativada.');
    }
  } catch (err) { feedback(err.message, true); }
  finally { b.disabled = false; renderMfa(); }
});
""")

# ======================= PIX AUTOMÁTICO (API Pix do Itaú; migration 017 + função "pix") =======================
# Liga quando o dono salva as credenciais e clica em "Ligar" no painel (settings.data.pixAuto = true).
# Desligado, o site fica igual a antes (Pix pago na entrega/retirada).
QRLIB = open(os.path.join(ROOT, 'assets', 'qrcode.min.js'), encoding='utf-8').read().strip()
rep('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js"></script>\n',
    '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js"></script>\n<script>' + QRLIB + '</script>\n')
# formas de pagamento em lista (com explicação curta embaixo de cada uma)
PIXIC = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="#32bcad" d="M12 2.5l4.2 4.2-2.1 2.1L12 6.7 9.9 8.8 7.8 6.7zM2.5 12l4.2-4.2 2.1 2.1L6.7 12l2.1 2.1-2.1 2.1zM21.5 12l-4.2 4.2-2.1-2.1 2.1-2.1-2.1-2.1 2.1-2.1zM12 21.5l-4.2-4.2 2.1-2.1 2.1 2.1 2.1-2.1 2.1 2.1zM12 9.9l2.1 2.1-2.1 2.1L9.9 12z"/></svg>'
rep("""        <div class="chips">
          <label><input type="radio" name="pay" value="Pix" checked>Pix</label>
          <label><input type="radio" name="pay" value="Cartão na entrega">Cartão na entrega</label>
          <label><input type="radio" name="pay" value="Dinheiro">Dinheiro</label>
        </div>""", """        <div class="paylist">
          <label class="payop"><input type="radio" name="pay" value="Pix" checked><span class="pi">""" + PIXIC + """</span><span class="pt"><b>Pix</b><small class="pxon">Pague agora pelo site. Aprovação na hora.</small><small class="pxoff">Pague com Pix na entrega ou na retirada.</small></span><span class="ptag pxon">Mais rápido</span></label>
          <label class="payop"><input type="radio" name="pay" value="Cartão na entrega"><span class="pi"><span data-ic="card"></span></span><span class="pt"><b>Cartão na entrega</b><small>Crédito ou débito na maquininha, quando receber.</small></span></label>
          <label class="payop"><input type="radio" name="pay" value="Dinheiro"><span class="pi"><span data-ic="cash"></span></span><span class="pt"><b>Dinheiro</b><small>Se precisar, a gente leva troco.</small></span></label>
        </div>""")
rep("const ICONS = {\n", """const ICONS = {
  card:'<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  cash:'<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>',
""")
rep("</style>", """.paylist{display:grid;gap:.55rem;margin-top:.4rem}
.payop{display:flex;align-items:center;gap:.75rem;border:1.5px solid var(--line);border-radius:1rem;padding:.75rem .85rem;background:#fff;cursor:pointer;margin:0;position:relative;font-weight:500}
.payop input{position:absolute;opacity:0;pointer-events:none}
.payop:has(input:checked){border-color:var(--blue);background:#f7f8ff;box-shadow:0 0 0 3px rgba(23,33,135,.12)}
.payop:has(input:focus-visible){outline:2px solid var(--blue);outline-offset:2px}
.payop .pi{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:#eef0fb;color:var(--blue);flex:none}
.payop .pi svg{width:24px;height:24px}
.payop .pt{display:grid;gap:.1rem;min-width:0}.payop .pt b{color:var(--ink);font-size:1rem}.payop .pt small{color:var(--muted);font-size:.84rem;line-height:1.25}
.payop::after{content:'';margin-left:auto;width:20px;height:20px;border-radius:50%;border:2px solid #b6bdd0;flex:none;box-sizing:border-box}
.payop:has(input:checked)::after{border:6px solid var(--blue)}
.payop .ptag{position:absolute;top:-.6rem;right:.8rem;background:var(--yellow);color:var(--ink);font-size:.72rem;font-weight:800;padding:.1rem .5rem;border-radius:99px}
body:not(.pixauto) .pxon,body.pixauto .pxoff{display:none}
#pixDlg{padding:0;border:0;border-radius:1.4rem}
.pixwrap{padding:1.2rem 1.2rem 1.4rem;text-align:center;position:relative}
.pixwrap h2{margin:.2rem 0 .1rem;font-size:1.35rem}.pixwrap .muted{margin:.2rem 0}
.pixx{position:absolute;top:.6rem;right:.6rem;width:38px;height:38px;border-radius:50%;padding:0;font-size:1.4rem;line-height:1}
.pxpill{display:inline-flex;align-items:center;gap:.5rem;background:#fff6d6;color:#7a5b00;font-weight:700;padding:.35rem .8rem;border-radius:99px;font-size:.9rem;margin:.5rem 0}
.pxpill i{width:13px;height:13px;border-radius:50%;border:2.5px solid #d9b200;border-top-color:transparent;display:inline-block;animation:pxspin 1s linear infinite}
@keyframes pxspin{to{transform:rotate(360deg)}}
.pxqr{background:#fff;border-radius:1.1rem;padding:.7rem;box-shadow:0 6px 22px rgba(22,32,66,.1);margin:.5rem auto;width:min(230px,70vw)}
.pxqr svg{display:block;width:100%;height:auto}
.pxval{font-size:1.8rem;font-weight:900;color:var(--blue);margin:.15rem 0}
.pxtimer{color:var(--muted);font-size:.9rem}
.pxcola{display:block;width:100%;box-sizing:border-box;background:#fff;border:1.5px dashed #b6bdd0;border-radius:.8rem;padding:.55rem .7rem;font-family:ui-monospace,monospace;font-size:.78rem;color:var(--muted);margin:.6rem 0 .2rem;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:left}
.pxsteps{text-align:left;background:#f7f8fc;border-radius:1rem;padding:.7rem 1rem .7rem 2rem;margin:.8rem 0 0;font-size:.93rem}
.pxsteps li{margin:.25rem 0}
.pxok{width:96px;height:96px;border-radius:50%;background:var(--green);display:grid;place-items:center;margin:1rem auto .5rem;box-shadow:0 0 0 12px rgba(20,97,61,.12)}
.pxok svg{width:56px;height:56px;color:#fff}
.pxbtns{display:grid;gap:.5rem;margin-top:.7rem}
.pxbtns button{width:100%}
</style>""")
rep('<dialog id="done"', """<dialog id="pixDlg" aria-labelledby="pixTitle"><div class="pixwrap"><button type="button" class="pixx" data-close aria-label="Fechar">×</button><div id="pixBody"></div></div></dialog>
<dialog id="done\"""")
# liga/desliga a aparência do Pix automático quando a configuração da loja chega
rep("  cfg = Object.assign(defaultCfg(), s.data.data || {});\n", "  cfg = Object.assign(defaultCfg(), s.data.data || {});\n  document.body.classList.toggle('pixauto', !!cfg.pixAuto);\n")
# pedido com Pix (e Pix automático ligado): abre a tela do Pix em vez do 'pedido recebido'
rep("  coDone = true; go('#/'); showDone(order);\n});", "  coDone = true; go('#/'); if (pixWaiting(order)) openPix(order, true); else showDone(order);\n});")
# Meus pedidos: botão para pagar um Pix que ficou pendente
rep("""<div class="lo-act" style="margin-top:.8rem">' + (canConfirm(o) ?""", """<div class="lo-act" style="margin-top:.8rem">' + (pixWaiting(o) ? '<button type="button" class="accent hasic" data-pixpay>' + PIXIC + 'Pagar com Pix</button>' : '') + (canConfirm(o) ?""")
rep("""$('myList').addEventListener('click', async e => {""", """$('myList').addEventListener('click', async e => {
  if (e.target.closest('[data-pixpay]')) { const o = mine.orders.find(x => x.n === +e.target.closest('[data-n]').dataset.n); if (o) openPix(o); return; }""")
rep("""/* ===== AÇÕES DO PAINEL NO SERVIDOR ===== */
function freshData() {}""", """/* ===== AÇÕES DO PAINEL NO SERVIDOR ===== */
function freshData() {}
/* ===== PIX AUTOMÁTICO ===== */
const PIXIC = '""" + PIXIC.replace("'", "\\'") + """';
const pixWaiting = o => !!(o && cfg.pixAuto && o.pay === 'Pix' && o.paySt === 'aguardando' && o.status !== 'cancelado');
async function pixFn(body) {
  const h = {'Content-Type':'application/json', apikey:SB_KEY};
  try { const {data:{session}} = await sb.auth.getSession(); if (session) h.Authorization = 'Bearer ' + session.access_token; } catch {}
  try {
    const r = await fetch(SB_URL + '/functions/v1/pix', {method:'POST', headers:h, body:JSON.stringify(body)});
    let d = {}; try { d = await r.json(); } catch {}
    if (!r.ok && !d.error) d.error = 'Não foi possível falar com a loja agora. Tente de novo.';
    return d;
  } catch { return {error:'Sem conexão com a internet. Confira e tente de novo.'}; }
}
function qrSvg(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({cellSize:4, margin:2, scalable:true});
}
let pix = null;
function pixStop() { if (pix) { clearInterval(pix.poll); clearInterval(pix.tick); pix = null; } }
function pixPaid(o) {
  pixStop();
  const first = (o.cust && o.cust.nome || '').split(' ')[0];
  $('pixBody').innerHTML = '<div class="pxok">' + ic('ok') + '</div><h2 id="pixTitle">Pagamento aprovado!</h2>' +
    '<p class="muted">Pedido nº ' + pad(o.n) + ' · Pix de <b>' + brl(o.payment ? o.payment.amount : o.total) + '</b> recebido.</p>' +
    '<p class="muted">' + (first ? 'Obrigado, ' + esc(first) + '! ' : '') + (o.mode === 'entrega' ? 'Já vamos separar e entregar.' : 'Avisamos quando estiver pronto para retirar.') + '</p>' +
    '<div style="margin-top:.8rem;text-align:left">' + orderHTML(o) + '</div>' +
    '<div class="pxbtns"><button type="button" class="primary" data-pxmy>Acompanhar em Meus pedidos</button></div>';
  paintIcons($('pixBody')); sound('ok'); FX.party($('pixDlg'));
}
function pixError(o, msg) {
  pixStop();
  $('pixBody').innerHTML = '<h2 id="pixTitle">Pedido nº ' + pad(o.n) + ' recebido</h2><p class="err" style="margin:.8rem 0">' + esc(msg) + '</p>' +
    '<div class="pxbtns"><button type="button" class="accent" data-pxretry>Tentar de novo</button><button type="button" data-pxmy>Ver em Meus pedidos</button></div>';
}
async function openPix(o, fresh) {
  pixStop();
  const n = o.n;
  $('pixBody').innerHTML = '<h2 id="pixTitle">' + (fresh ? 'Pedido nº ' + pad(n) + ' recebido!' : 'Pagar o pedido nº ' + pad(n)) + '</h2><p class="muted">Gerando o seu Pix…</p><div class="pxqr" style="height:200px"></div>';
  $('pixDlg').dataset.n = n;
  if (!$('pixDlg').open) $('pixDlg').showModal();
  if (fresh) { sound('ok'); }
  const r = await pixFn({action:'criar', token:devToken, n});
  if (+$('pixDlg').dataset.n !== n || !$('pixDlg').open) return;
  if (r.paid) { await refreshMine(); return pixPaid(mine.orders.find(x => x.n === n) || o); }
  if (r.error || !r.emv) return pixError(o, r.error || 'Não foi possível gerar o Pix agora.');
  $('pixBody').innerHTML = '<h2 id="pixTitle">' + (fresh ? 'Pedido nº ' + pad(n) + ' recebido!' : 'Pedido nº ' + pad(n)) + '</h2>' +
    '<p class="muted">Pague com Pix para confirmar.</p><span class="pxpill" role="status"><i></i>Aguardando pagamento…</span>' +
    '<div class="pxqr" aria-label="QR code do Pix">' + qrSvg(r.emv) + '</div>' +
    '<div class="pxval">' + brl(r.valor) + '</div><div class="pxtimer" id="pxTimer"></div>' +
    '<code class="pxcola" title="Código Pix Copia e Cola">' + esc(r.emv) + '</code>' +
    '<div class="pxbtns"><button type="button" class="accent big" data-pxcopy>Copiar código Pix</button></div>' +
    '<ol class="pxsteps"><li>Abra o app do seu banco e escolha <b>Pix</b>.</li><li>Leia o QR code ou use <b>Pix Copia e Cola</b>.</li><li>Pronto! Esta tela muda sozinha quando o pagamento cair.</li></ol>';
  $('pixBody').dataset.emv = r.emv;
  const exp = new Date(r.expira).getTime();
  const tick = () => { const s = Math.max(0, Math.round((exp - Date.now()) / 1000)); const el = $('pxTimer'); if (!el) return;
    el.innerHTML = s > 0 ? 'O código vale por <b>' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '</b>' : 'Este código venceu. <a href="#" data-pxretry>Gerar outro</a>'; };
  let busy = false, tries = 0;
  pix = {n, tick:setInterval(tick, 1000), poll:setInterval(async () => {
    if (busy || document.hidden) return; busy = true; tries++;
    try {
      const c = await pixFn({action:'conferir', token:devToken, n});
      if (c.paid && pix && pix.n === n) { if (c.order) mergeOrder(c.order); await refreshMine(); renderHello(); if (page === 'my') renderMy(); pixPaid(c.order || mine.orders.find(x => x.n === n) || o); }
    } finally { busy = false; }
    if (tries > 900 && pix) clearInterval(pix.poll);
  }, 4000)};
  tick();
}
$('pixDlg').addEventListener('close', pixStop);
$('pixDlg').addEventListener('click', async e => {
  if (e.target.closest('[data-pxcopy]')) {
    const b = e.target.closest('[data-pxcopy]'), t = $('pixBody').dataset.emv || '';
    try { await navigator.clipboard.writeText(t); } catch { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); }
    b.textContent = 'Código copiado! Cole no app do banco'; sound('add'); setTimeout(() => { if (b.isConnected) b.textContent = 'Copiar código Pix'; }, 3500);
  } else if (e.target.closest('[data-pxretry]')) { e.preventDefault(); const o = mine.orders.find(x => x.n === +$('pixDlg').dataset.n); if (o) openPix(o); }
  else if (e.target.closest('[data-pxmy]')) { $('pixDlg').close(); go('#/pedidos'); }
});
/* painel: credenciais do Pix do Itaú */
async function pixAdm(body) {
  const h = {'Content-Type':'application/json', apikey:SB_KEY};
  const {data:{session}} = await sb.auth.getSession(); if (session) h.Authorization = 'Bearer ' + session.access_token;
  const r = await fetch(SB_URL + '/functions/v1/pix', {method:'POST', headers:h, body:JSON.stringify(body)});
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok) throw new Error(d.error || 'Não foi possível falar com o servidor.');
  return d;
}
let pixSt = null;
async function renderPixAdm(msg, bad) {
  const el = $('pixAdmArea'); if (!el || !sb) return;
  if (!pixSt) { el.innerHTML = '<p class="hint">Carregando…</p>'; try { pixSt = await pixAdm({action:'status'}); } catch (err) { el.innerHTML = '<p class="err">' + esc(err.message) + '</p>'; return; } }
  const s = pixSt, ok = v => v ? '<b style="color:var(--green)">guardado ✓</b>' : '<b style="color:var(--red)">falta</b>';
  el.innerHTML = '<p>' + (s.ligado ? '<b style="color:var(--green)">● Ligado.</b> Pedidos com Pix mostram o QR code na hora e ficam "Pago" sozinhos.' : '<b style="color:var(--red)">● Desligado.</b> Pix é pago na entrega ou na retirada, e você confirma à mão.') + '</p>' +
    (msg ? '<p class="' + (bad ? 'err' : 'hint') + '">' + esc(msg) + '</p>' : '') +
    '<div class="row2"><label>Código de cliente (Client ID) ' + ok(s.client_id) + '<input id="pxCid" autocomplete="off" placeholder="' + (s.client_id ? 'deixe vazio para manter' : 'enviado pelo Itaú') + '"></label>' +
    '<label>Senha da API (Client Secret) ' + ok(s.client_secret) + '<input id="pxSec" type="password" autocomplete="new-password" placeholder="' + (s.client_secret ? 'deixe vazio para manter' : 'enviada pelo Itaú') + '"></label></div>' +
    '<label>Chave Pix da loja (a que recebe)<input id="pxChave" autocomplete="off" value="' + esc(s.chave || '') + '" placeholder="CNPJ, e-mail, telefone ou chave aleatória"></label>' +
    '<div class="row2"><label>Certificado (.crt ou .pem) ' + ok(s.cert) + '<input id="pxCert" type="file" accept=".crt,.pem,.cer,.txt"></label>' +
    '<label>Chave do certificado (.key) ' + ok(s.key) + '<input id="pxKey" type="file" accept=".key,.pem,.txt"></label></div>' +
    '<details style="margin-top:.4rem"><summary class="hint">Avançado</summary><label>Endereço da API Pix<input id="pxApi" autocomplete="off" value="' + esc(s.api_url || '') + '"></label></details>' +
    (s.ultimo_erro ? '<p class="hint">Último aviso do servidor: ' + esc(s.ultimo_erro) + '</p>' : '') +
    '<div class="lo-act" style="margin-top:.6rem"><button type="button" class="mini" data-px="salvar">Salvar</button>' +
    (s.ligado ? '<button type="button" class="mini ghost" data-px="desligar">Desligar</button>' : '<button type="button" class="mini primary" data-px="testar">Testar e ligar</button>') + '</div>';
}
const readTxt = f => new Promise((res, rej) => { if (!f) return res(''); if (f.size > 20000) return rej(new Error('Arquivo grande demais.')); const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Não consegui ler o arquivo.')); r.readAsText(f); });
$('pixAdmArea') && $('pixAdmArea').addEventListener('click', async e => {
  const b = e.target.closest('[data-px]'); if (!b) return; const a = b.dataset.px;
  b.disabled = true; let msg = '', bad = false;
  try {
    if (a === 'salvar') {
      pixSt = await pixAdm({action:'salvar', client_id:$('pxCid').value, client_secret:$('pxSec').value, chave:$('pxChave').value,
        cert:await readTxt($('pxCert').files[0]), key:await readTxt($('pxKey').files[0]), api_url:$('pxApi') ? $('pxApi').value : ''});
      msg = 'Guardado. Agora clique em "Testar e ligar".';
    } else if (a === 'testar') { const r = await pixAdm({action:'testar'}); pixSt = r; msg = r.msg; bad = !r.ok; }
    else if (a === 'desligar') { pixSt = await pixAdm({action:'desligar'}); msg = 'Pix automático desligado.'; }
    cfg.pixAuto = !!pixSt.ligado; document.body.classList.toggle('pixauto', !!cfg.pixAuto);
  } catch (err) { msg = err.message; bad = true; }
  finally { b.disabled = false; renderPixAdm(msg, bad); }
});
""")
rep("""fillCfg(); if (typeof renderMfa === 'function') renderMfa(); }""", """fillCfg(); if (typeof renderMfa === 'function') renderMfa(); if (typeof renderPixAdm === 'function') { pixSt = null; renderPixAdm(); } }""")
rep("""        <fieldset class="part" style="grid-column:1/-1">
          <legend>Backup</legend>""", """        <fieldset class="part" style="grid-column:1/-1" id="pixAdmBox">
          <legend>Pix automático (Itaú)</legend>
          <p class="hint" style="margin-top:0">Cada pedido pago com Pix ganha um QR code com o valor exato. O dinheiro cai direto na conta Itaú da loja e o pedido fica "Pago" sozinho. Os dados abaixo vêm do Itaú (API Pix) e ficam guardados cifrados no servidor: nem o site nem este painel mostram de novo.</p>
          <div id="pixAdmArea"></div>
        </fieldset>
        <fieldset class="part" style="grid-column:1/-1">
          <legend>Backup</legend>""")

s=open(os.path.join(ROOT, 'assets', 'Entregas.html'),encoding='utf-8').read()
imgs=re.findall(r'data:image/png;base64,([A-Za-z0-9+/=]+)',s)
t=t.replace('%%LOGOIMG%%','<img src="data:image/png;base64,'+imgs[1]+'" alt="">').replace('%%FAV%%',imgs[0]).replace('%%LOGO%%',imgs[1])
# a página já nasce em modo 'carregando' (antes até do JavaScript rodar), para não mostrar a vitrine vazia e depois empurrá-la
rep('<body>\n<div id="bootMsg"', '<body class="booting">\n<div id="bootMsg"')
# ---------- medição (Google Analytics 4, Google Ads, Meta Pixel, Clarity) ----------
# Tudo vazio = nada é carregado. Quando o dono quiser, é só colar o código aqui.
# Os scripts só carregam depois da primeira interação do cliente (rolar, tocar, clicar ou digitar),
# para não pesar na abertura da loja nem no PageSpeed.
GA4_ID = ''        # ex.: G-XXXXXXXXXX
GADS_ID = ''       # ex.: AW-123456789
META_PIXEL_ID = '' # ex.: 1234567890
CLARITY_ID = ''    # ex.: abcd1234ef
if GA4_ID or GADS_ID or META_PIXEL_ID or CLARITY_ID:
  px = """<script>(function(){var ids=%s,feito=false,ev=['scroll','pointerdown','keydown','touchstart'];
function js(u){var s=document.createElement('script');s.async=true;s.src=u;document.head.appendChild(s);}
function carregar(){if(feito)return;feito=true;ev.forEach(function(e){removeEventListener(e,carregar);});
var g=ids.ga4||ids.ads;if(g){window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments);};gtag('js',new Date());
if(ids.ga4)gtag('config',ids.ga4);if(ids.ads)gtag('config',ids.ads);js('https://www.googletagmanager.com/gtag/js?id='+g);}
if(ids.meta){var f=window.fbq=function(){f.callMethod?f.callMethod.apply(f,arguments):f.queue.push(arguments);};if(!window._fbq)window._fbq=f;
f.push=f;f.loaded=true;f.version='2.0';f.queue=[];js('https://connect.facebook.net/en_US/fbevents.js');fbq('init',ids.meta);fbq('track','PageView');}
if(ids.clarity){window.clarity=window.clarity||function(){(clarity.q=clarity.q||[]).push(arguments);};js('https://www.clarity.ms/tag/'+ids.clarity);}}
ev.forEach(function(e){addEventListener(e,carregar,{once:true,passive:true});});})();</script>
</body>""" % json.dumps({'ga4': GA4_ID, 'ads': GADS_ID, 'meta': META_PIXEL_ID, 'clarity': CLARITY_ID})
  rep('</body>', px)

# ---------- arquivo publicado mais enxuto: sem comentários de código (ficam só no src.html) ----------
def enxugar(t):
  t = re.sub(r'\n?<!--(?!\[).*?-->', '', t, flags=re.S)  # comentários HTML
  i, j = t.index('<style>'), t.index('</style>')  # CSS: não tem textos com /* dentro
  t = t[:i] + re.sub(r'/\*.*?\*/\n?', '', t[i:j], flags=re.S) + t[j:]
  # JS: só comentários que ocupam a linha inteira (nunca mexe em /* ou // no meio de código ou de textos)
  out, dentro = [], False
  for ln in t.split('\n'):
    s = ln.strip()
    if dentro:
      if '*/' in s: dentro = False
      continue
    if s.startswith('/*') and not s.startswith('/*"'):
      if '*/' not in s: dentro = True
      elif not s.endswith('*/'): out.append(ln); continue
      continue
    if s.startswith('//'): continue
    out.append(ln)
  return '\n'.join(out)
t = enxugar(t)
open(OUT, 'w', encoding='utf-8').write(t)
print('ok', len(t))
