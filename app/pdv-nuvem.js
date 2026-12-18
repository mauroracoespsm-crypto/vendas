/* Nuvem do PDV: deixa todos os aparelhos com os mesmos produtos, vendas, caixa e estoque.
   Este arquivo é colocado DENTRO da página do PDV pelo app (index.html), sem mudar o pdv.html.
   Ele lê e grava as mesmas variáveis do PDV (products, sales, caixas...) e envia/recebe as mudanças
   do Supabase (projeto Mauro Vendas, tabela pdv_rec). Sem internet, o PDV segue normal e a nuvem
   recebe tudo quando a conexão voltar.
   Estoque e "vendidos" são somados (não sobrescritos): se dois aparelhos vendem o mesmo produto
   ao mesmo tempo, as duas baixas valem. */
(() => {
  'use strict';
  if (window.__mauroNuvem) return;
  try { if (typeof products === 'undefined' || typeof sales === 'undefined' || typeof store !== 'object' || typeof saveAll !== 'function') return; }
  catch { return; }
  window.__mauroNuvem = true;

  const SB = 'https://enjzzwhjvgxiihmteuyu.supabase.co';
  const KEY = 'sb_publishable_nfrKVSYJD-rK8gltOxMVDA_wS-Nh5-Y';
  const SESS = 'mauro.nuvem.sessao';
  const DEV_KEYS = ['papel', 'letra', 'ultBackup', 'autoBackup', 'anim', 'som', 'resumoVisto'];

  /* ---------- o que é sincronizado ---------- */
  const K = {
    p:   {key:'products', get:() => products, set:v => { products = v; }, cnt:['estoque', 'vendidos']},
    s:   {key:'sales',    get:() => sales,    set:v => { sales = v; },    sort:'at'},
    m:   {key:'movs',     get:() => movs,     set:v => { movs = v; },     sort:'at'},
    c:   {key:'caixas',   get:() => caixas,   set:v => { caixas = v; },   sort:'ini'},
    f:   {key:'contas',   get:() => contas,   set:v => { contas = v; }},
    pl:  {key:'planos',   get:() => planos,   set:v => { planos = v; }},
    cat: {key:'cats',     get:() => cats,     set:v => { cats = v; }},
    fo:  {key:'fornecedores', get:() => forn().list, set:v => { forn().list = v; }},
    cfg: {key:'cfg', one:true, get:() => cfgShared(), apply:d => applyCfg(d)},
    cont:{key:'contagem', one:true, get:() => cont || null, apply:d => { cont = d; }, cnt:['n']}
  };
  /* fornecedores: a lista mora em window.MauroForn (boletos.js); quem chegar primeiro cria */
  function forn() { if (!window.MauroForn) window.MauroForn = {list: store.get('fornecedores', [])}; if (!Array.isArray(window.MauroForn.list)) window.MauroForn.list = []; return window.MauroForn; }
  const KEY2KIND = {}; for (const [k, v] of Object.entries(K)) KEY2KIND[v.key] = k;

  function cfgShared() { const o = {}; for (const [k, v] of Object.entries(cfg)) if (!DEV_KEYS.includes(k) && v !== undefined) o[k] = v; return o; }
  function applyCfg(d) {
    if (!d) return;
    for (const k of Object.keys(cfg)) if (!DEV_KEYS.includes(k) && !(k in d)) delete cfg[k];
    for (const [k, v] of Object.entries(d)) if (!DEV_KEYS.includes(k)) cfg[k] = v;
    try { normCfg(); } catch {}
  }

  /* ---------- utilidades ---------- */
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  function canon(v) {
    if (v === undefined) return 'u';
    if (Array.isArray(v)) return '[' + v.map(x => x === undefined ? 'null' : canon(x)).join(',') + ']';
    if (isObj(v)) return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    if (typeof v === 'number' && !isFinite(v)) return 'null';
    return JSON.stringify(v);
  }
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const r3 = n => Math.round(n * 1000) / 1000;
  const hasIds = a => a.length > 0 && a.every(x => isObj(x) && typeof x.id === 'string');

  /* junta 3 versões: base (última combinada com a nuvem), local (este aparelho) e servidor (outro aparelho) */
  function merge3(b, l, s, cnt, key) {
    const cb = canon(b), cl = canon(l), cs = canon(s);
    if (cl === cb) return clone(s);
    if (cs === cb || cs === cl) return clone(l);
    if (l === undefined) return clone(s);
    if (s === undefined) return clone(l);
    if (typeof l === 'number' && typeof s === 'number' && typeof b === 'number' && cnt.includes(key)) return r3(s + l - b);
    if (isObj(l) && isObj(s)) {
      const bb = isObj(b) ? b : {}, out = {};
      for (const k of new Set([...Object.keys(s), ...Object.keys(l)])) {
        const inB = k in bb;
        if (inB && !(k in l) && canon(s[k]) === canon(bb[k])) continue;
        if (inB && !(k in s) && canon(l[k]) === canon(bb[k])) continue;
        const v = merge3(bb[k], l[k], s[k], cnt, k);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (Array.isArray(l) && Array.isArray(s)) {
      const ba = Array.isArray(b) ? b : [];
      if (hasIds(l) || hasIds(s)) {
        const byId = a => new Map(a.filter(isObj).map(x => [x.id, x]));
        const B = byId(ba), L = byId(l), S = byId(s), out = [];
        const ids = [...S.keys(), ...[...L.keys()].filter(id => !S.has(id))];
        for (const id of ids) {
          const x = B.get(id), y = L.get(id), z = S.get(id);
          if (y && z) out.push(merge3(x, y, z, cnt, key));
          else if (y) { if (!(x && canon(x) === canon(y))) out.push(clone(y)); }
          else if (z) { if (!(x && canon(x) === canon(z))) out.push(clone(z)); }
        }
        return out;
      }
      const cB = new Set(ba.map(canon)), cL = new Set(l.map(canon)), cS = new Set(s.map(canon)), out = [];
      for (const x of s) { const c = canon(x); if (cB.has(c) && !cL.has(c)) continue; out.push(clone(x)); }
      for (const x of l) { const c = canon(x); if (cS.has(c) || (cB.has(c))) continue; out.push(clone(x)); }
      return out;
    }
    return clone(l);
  }

  /* ---------- memória da última versão combinada (IndexedDB) ---------- */
  let shadow = new Map();   // 'kind|id' -> {rev, c (canon), d (dados)}
  let meta = {cursor:0, email:''};
  let dbp = null;
  function db() {
    return dbp = dbp || new Promise((ok, no) => {
      const r = indexedDB.open('mauro-nuvem', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('sh'); r.result.createObjectStore('meta'); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  async function loadShadow() {
    const d = await db();
    await new Promise((ok, no) => {
      const t = d.transaction(['sh', 'meta']), st = t.objectStore('sh'), a = st.getAllKeys(), b = st.getAll(), m = t.objectStore('meta').get('meta');
      t.oncomplete = () => { shadow = new Map(); a.result.forEach((k, i) => shadow.set(k, b.result[i])); meta = Object.assign({cursor:0, email:''}, m.result || {}); ok(); };
      t.onerror = () => no(t.error);
    });
  }
  let shPend = new Map(), shClear = false;
  function shSet(k, v) { if (v) shadow.set(k, v); else shadow.delete(k); shPend.set(k, v || null); }
  async function flushShadow() {
    if (!shPend.size && !shClear) return;
    const d = await db(), pend = shPend, clear = shClear; shPend = new Map(); shClear = false;
    await new Promise((ok, no) => {
      const t = d.transaction(['sh', 'meta'], 'readwrite'), st = t.objectStore('sh');
      if (clear) st.clear();
      for (const [k, v] of pend) v ? st.put(v, k) : st.delete(k);
      t.objectStore('meta').put(meta, 'meta');
      t.oncomplete = ok; t.onerror = () => no(t.error);
    });
  }
  function resetShadow() { shadow = new Map(); shPend = new Map(); shClear = true; meta = {cursor:0, email:''}; }

  /* ---------- sessão e chamadas ao Supabase ---------- */
  const sess = () => { try { return JSON.parse(localStorage.getItem(SESS)) || null; } catch { return null; } };
  const device = (() => { let d = localStorage.getItem('mauro.nuvem.aparelho'); if (!d) { d = (/Android|iPad|iPhone/.test(navigator.userAgent) ? 'tablet-' : 'pc-') + Math.random().toString(36).slice(2, 8); localStorage.setItem('mauro.nuvem.aparelho', d); } return d; })();
  async function token() {
    const s = sess(); if (!s) throw Object.assign(Error('login'), {login:true});
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    const r = await fetch(SB + '/auth/v1/token?grant_type=refresh_token', {method:'POST', headers:{apikey:KEY, 'Content-Type':'application/json'}, body:JSON.stringify({refresh_token:s.refresh_token})});
    if (r.status === 400 || r.status === 401 || r.status === 403) { localStorage.removeItem(SESS); throw Object.assign(Error('login'), {login:true}); }
    if (!r.ok) throw Error('rede');
    const j = await r.json();
    const n = {access_token:j.access_token, refresh_token:j.refresh_token, expires_at:j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email:(j.user && j.user.email) || s.email};
    localStorage.setItem(SESS, JSON.stringify(n));
    return n.access_token;
  }
  async function api(path, {method = 'GET', body, prefer} = {}, retry = true) {
    const h = {apikey:KEY, Authorization:'Bearer ' + await token(), 'Content-Type':'application/json'};
    if (prefer) h.Prefer = prefer;
    const r = await fetch(SB + '/rest/v1/' + path, {method, headers:h, body:body === undefined ? undefined : JSON.stringify(body)});
    if (r.status === 401 && retry) { const s = sess(); if (s) { s.expires_at = 0; localStorage.setItem(SESS, JSON.stringify(s)); } return api(path, {method, body, prefer}, false); }
    if (r.status === 401 || r.status === 403) throw Object.assign(Error('sem acesso'), {acesso:true});
    if (!r.ok) throw Error('erro ' + r.status);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  const q = s => encodeURIComponent(s);

  /* ---------- aplicar mudanças da nuvem no PDV ---------- */
  function localIndex(kind) { const m = new Map(); for (const x of K[kind].get()) if (isObj(x)) m.set(x.id, x); return m; }
  function localOf(kind, id) { const k = K[kind]; if (k.one) return k.get() || undefined; return k.get().find(x => isObj(x) && x.id === id); }
  function replaceIn(obj, d) { for (const k of Object.keys(obj)) delete obj[k]; Object.assign(obj, d); }
  function putLocal(kind, id, d) {   // d = undefined apaga
    const k = K[kind];
    if (k.one) { if (kind === 'cfg') { if (d) applyCfg(d); } else k.apply(d === undefined ? null : clone(d)); return; }
    const arr = k.get(), i = arr.findIndex(x => isObj(x) && x.id === id);
    if (d === undefined) { if (i >= 0) arr.splice(i, 1); return; }
    if (i >= 0) replaceIn(arr[i], clone(d)); else arr.push(clone(d));
  }
  let origSet = null;
  function persist(kinds) {
    for (const kind of kinds) {
      const k = K[kind];
      if (k.sort) k.get().sort((a, b) => String(a[k.sort] || '').localeCompare(String(b[k.sort] || '')));
      origSet(k.key, kind === 'cfg' ? cfg : kind === 'cont' ? cont : k.get());
    }
    if (kinds.has('s')) { const mx = sales.reduce((a, s) => Math.max(a, +s.n || 0), 0); if (mx > seq) { seq = mx; origSet('seq', seq); } }
  }

  /* ---------- diferenças locais (o que precisa subir) ---------- */
  function localRecords(kind) {
    const k = K[kind];
    if (k.one) { const v = k.get(); return v ? new Map([['1', v]]) : new Map(); }
    return localIndex(kind);
  }
  function diffKind(kind) {
    const out = [], loc = localRecords(kind);
    for (const [id, v] of loc) { const sh = shadow.get(kind + '|' + id); if (!sh || sh.c !== canon(v)) out.push({kind, id, v}); }
    for (const key of shadow.keys()) { const [kk, id] = key.split(/\|(.*)/s); if (kk === kind && !loc.has(id)) out.push({kind, id, v:null}); }
    return out;
  }

  /* ---------- puxar da nuvem ---------- */
  async function pull() {
    const touched = new Set();
    let first = !meta.cursor && !shadow.size, rows = [], from = Math.max(0, (meta.cursor || 0) - 50), maxRev = meta.cursor || 0;
    for (;;) {
      const page = await api('pdv_rec?select=kind,id,data,deleted,rev&rev=gt.' + from + '&order=rev.asc&limit=1000');
      rows.push(...page);
      if (page.length < 1000) break;
      from = page[page.length - 1].rev;
    }
    if (first) return firstSync(rows);
    for (const r of rows) {
      maxRev = Math.max(maxRev, r.rev);
      if (!K[r.kind]) continue;
      const key = r.kind + '|' + r.id, sh = shadow.get(key);
      if (sh && sh.rev >= r.rev) continue;
      const loc = localOf(r.kind, r.id);
      if (r.deleted) {
        if (loc !== undefined) { putLocal(r.kind, r.id, undefined); touched.add(r.kind); }
        shSet(key, null); continue;
      }
      if (loc === undefined) {
        if (sh) { shSet(key, {rev:r.rev, c:canon(r.data), d:r.data}); continue; }   // apagado aqui: a exclusão sobe no envio
        putLocal(r.kind, r.id, r.data); touched.add(r.kind);
      } else {
        const lv = r.kind === 'cfg' ? cfgShared() : loc;
        if (sh && canon(lv) === sh.c) { putLocal(r.kind, r.id, r.data); touched.add(r.kind); }
        else if (canon(lv) !== canon(r.data)) { putLocal(r.kind, r.id, merge3(sh ? sh.d : undefined, lv, r.data, K[r.kind].cnt || [], '')); touched.add(r.kind); }
      }
      shSet(key, {rev:r.rev, c:canon(r.data), d:r.data});
    }
    meta.cursor = maxRev;
    if (touched.size) { persist(touched); render(); }
  }

  /* primeira vez neste aparelho: a nuvem manda; o que só existe aqui sobe se o dono quiser */
  function firstSync(rows) {
    const live = rows.filter(r => !r.deleted && K[r.kind]);
    let maxRev = rows.reduce((a, r) => Math.max(a, r.rev), 0);
    if (!live.length) { meta.cursor = maxRev; return; }   // nuvem vazia: tudo daqui sobe no envio
    const srv = new Set(live.map(r => r.kind + '|' + r.id)), apagados = new Set(rows.filter(r => r.deleted).map(r => r.kind + '|' + r.id));
    const soAqui = [];
    for (const kind of Object.keys(K)) for (const [id] of localRecords(kind)) {
      if (K[kind].one) continue;
      if (apagados.has(kind + '|' + id)) putLocal(kind, id, undefined);   // já foi apagado em outro aparelho
      else if (!srv.has(kind + '|' + id)) soAqui.push({kind, id});
    }
    const importantes = soAqui.filter(x => ['p', 's', 'm', 'c', 'f'].includes(x.kind)).length;
    let juntar = false;
    if (importantes) juntar = confirm('A nuvem já tem os dados do PDV.\n\nEste aparelho tem ' + importantes + ' registro(s) (produtos, vendas, caixas...) que não estão na nuvem.\n\nOK = juntar com a nuvem (enviar estes registros também)\nCancelar = ficar só com os dados da nuvem (os daqui saem deste aparelho)');
    const touched = new Set(Object.keys(K));
    for (const x of soAqui) if (!juntar) putLocal(x.kind, x.id, undefined);
    if (!live.some(r => r.kind === 'cont')) putLocal('cont', '1', undefined);
    for (const r of live) { putLocal(r.kind, r.id, r.data); shSet(r.kind + '|' + r.id, {rev:r.rev, c:canon(r.data), d:r.data}); }
    meta.cursor = maxRev;
    persist(touched); render(true);
  }

  /* ---------- enviar para a nuvem ---------- */
  async function getRow(kind, id) { const a = await api('pdv_rec?select=kind,id,data,deleted,rev&kind=eq.' + q(kind) + '&id=eq.' + q(id)); return a[0] || null; }
  async function pushOne({kind, id, v}) {
    const key = kind + '|' + id, f = 'pdv_rec?kind=eq.' + q(kind) + '&id=eq.' + q(id), pref = 'return=representation';
    if (v === null) {
      if (!shadow.get(key)) return;
      const a = await api(f, {method:'PATCH', body:{deleted:true, device}, prefer:pref});
      shSet(key, null); return;
    }
    let data = clone(v), sh = shadow.get(key);
    for (let t = 0; t < 6; t++) {
      let a;
      if (!sh) a = await api('pdv_rec', {method:'POST', body:{kind, id, data, device}, prefer:pref + ',resolution=ignore-duplicates'});
      else a = await api(f + '&rev=eq.' + sh.rev, {method:'PATCH', body:{data, deleted:false, device}, prefer:pref});
      if (a && a[0]) { shSet(key, {rev:a[0].rev, c:canon(a[0].data), d:a[0].data}); return; }
      const srv = await getRow(kind, id);                 // outro aparelho mudou antes: junta e tenta de novo
      if (!srv) { sh = null; continue; }
      const merged = srv.deleted ? data : merge3(sh ? sh.d : undefined, data, srv.data, K[kind].cnt || [], '');
      sh = {rev:srv.rev, c:canon(srv.data), d:srv.data};
      data = merged;
      putLocal(kind, id, merged); persist(new Set([kind])); render();
    }
    throw Error('conflito');
  }
  let bigOk = false;
  async function push() {
    let list = [];
    for (const kind of Object.keys(K)) list.push(...diffKind(kind));
    const dels = list.filter(x => x.v === null), byKind = {};
    for (const x of dels) byKind[x.kind] = (byKind[x.kind] || 0) + 1;
    const grande = Object.entries(byKind).some(([k, n]) => n >= 20 && n > 0.3 * [...shadow.keys()].filter(s => s.startsWith(k + '|')).length);
    if (grande && !bigOk) {
      if (!confirm('Este aparelho apagou ' + dels.length + ' registro(s) do PDV (por exemplo, ao restaurar um backup ou apagar tudo).\n\nOK = apagar também na nuvem e em todos os aparelhos\nCancelar = não apagar e trazer de volta da nuvem')) {
        for (const x of dels) { const sh = shadow.get(x.kind + '|' + x.id); if (sh) putLocal(x.kind, x.id, sh.d); }
        persist(new Set(dels.map(x => x.kind))); render();
        list = list.filter(x => x.v !== null);
      } else bigOk = true;
    }
    // ordem: categorias e produtos antes das vendas
    const ord = ['cat', 'pl', 'cfg', 'p', 'c', 's', 'm', 'f', 'cont'];
    list.sort((a, b) => ord.indexOf(a.kind) - ord.indexOf(b.kind));
    pend = list.length; status();
    // registros novos sobem em lotes (primeira vez pode ter milhares)
    const novos = list.filter(x => x.v !== null && !shadow.get(x.kind + '|' + x.id));
    for (let i = 0; i < novos.length; i += 200) {
      const lote = novos.slice(i, i + 200);
      const a = await api('pdv_rec', {method:'POST', body:lote.map(x => ({kind:x.kind, id:x.id, data:clone(x.v), device})), prefer:'return=representation,resolution=ignore-duplicates'});
      for (const r of a || []) shSet(r.kind + '|' + r.id, {rev:r.rev, c:canon(r.data), d:r.data});
      pend = Math.max(0, pend - (a || []).length); status();
    }
    for (const x of list) { if (x.v !== null && novos.includes(x) && shadow.get(x.kind + '|' + x.id)) continue; await pushOne(x); pend--; }
    bigOk = false; pend = 0;
  }

  /* ---------- redesenhar a tela sem atrapalhar quem está usando ---------- */
  let rTimer = null;
  function render(force) {
    clearTimeout(rTimer);
    rTimer = setTimeout(() => {
      try {
        const ae = document.activeElement, typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.id !== 'busca';
        const dlg = document.getElementById('dlg');
        if ((dlg && dlg.open) || (typing && !force)) return render(force);
        if (curTab === 'cfg' || (curTab === 'pdv' && (cart.length || editando || ((document.getElementById('busca') || {}).value)))) { renderSide(); paintIcons(); return; }
        const y = window.scrollY, foco = ae && ae.id === 'busca';
        showTab(curTab); window.scrollTo(0, y);
        if (foco && document.getElementById('busca')) document.getElementById('busca').focus();
      } catch (e) { console.warn('nuvem: render', e); }
    }, 1200);
  }

  /* ---------- ciclo ---------- */
  let st = 'off', msg = '', pend = 0, last = 0, busy = false, again = false, timer = null, falhas = 0;
  function status(s, m) {
    if (s) { st = s; msg = m || ''; }
    const o = {st, msg, pend, last, email:(sess() || {}).email || ''};
    try { localStorage.setItem('mauro.nuvem.status', JSON.stringify(o)); } catch {}
    try { if (parent !== window && parent.mauroNuvem) parent.mauroNuvem(o); } catch {}
  }
  function agenda(ms) { clearTimeout(timer); timer = setTimeout(ciclo, ms); }
  async function ciclo() {
    if (busy) { again = true; return; }
    const s = sess();
    if (!s) { status('off', 'Entre na nuvem para juntar os aparelhos.'); return agenda(5000); }
    busy = true;
    try {
      if (meta.email !== s.email) { resetShadow(); meta.email = s.email; }
      status(st === 'ok' ? 'ok' : 'sync');
      await pull();
      await flushShadow();
      await push();
      await flushShadow();
      last = Date.now(); falhas = 0; status('ok');
    } catch (e) {
      await flushShadow().catch(() => {});
      if (e.login) status('off', 'Entre de novo na nuvem.');
      else if (e.acesso) status('erro', 'Este e-mail não tem acesso ao PDV na nuvem.');
      else if (!navigator.onLine || /fetch|network|rede/i.test(e.message)) status('offline', 'Sem internet. As vendas ficam guardadas e sobem quando a internet voltar.');
      else { status('erro', 'Não foi possível sincronizar agora. Tentando de novo...'); console.warn('nuvem:', e); }
      falhas++;
    } finally { busy = false; if (st !== 'ok' && st !== 'sync') { pend = 0; status(); } }
    if (again) { again = false; return agenda(300); }
    agenda(falhas ? Math.min(30000, 3000 * falhas) : (document.hidden ? 20000 : 4000));
  }

  /* toda gravação do PDV avisa a nuvem */
  origSet = store.set.bind(store);
  store.set = function (k, v) { const r = origSet(k, v); if (KEY2KIND[k]) agenda(800); return r; };
  addEventListener('online', () => agenda(200));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) agenda(200); });
  addEventListener('storage', e => { if (e.key === SESS) agenda(200); });
  window.mauroNuvemAgora = () => agenda(50);
  window.mauroNuvemToken = token; // usado pela tela Certificado digital (boletos.js)
  /* código de 6 números do celular (verificação em duas etapas do dono): troca a sessão por uma de nível aal2.
     Pedido só quando o servidor responde que falta o código (funções de dono, como o certificado digital). */
  window.mauroNuvemCodigo = async code => {
    const h = async () => ({apikey:KEY, Authorization:'Bearer ' + await token(), 'Content-Type':'application/json'});
    const u = await fetch(SB + '/auth/v1/user', {headers:await h()});
    if (!u.ok) throw Error('rede');
    const f = ((await u.json()).factors || []).find(x => x.factor_type === 'totp' && x.status === 'verified');
    if (!f || !code) return !!f; // sem código: só responde se esta conta tem o código ligado
    const c = await fetch(SB + '/auth/v1/factors/' + f.id + '/challenge', {method:'POST', headers:await h(), body:'{}'});
    if (!c.ok) throw Error('rede');
    const ch = await c.json();
    const v = await fetch(SB + '/auth/v1/factors/' + f.id + '/verify', {method:'POST', headers:await h(), body:JSON.stringify({challenge_id:ch.id, code})});
    if (!v.ok) throw Object.assign(Error('codigo'), {codigo:true});
    const j = await v.json(), s = sess() || {};
    localStorage.setItem(SESS, JSON.stringify({access_token:j.access_token, refresh_token:j.refresh_token, expires_at:j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email:(j.user && j.user.email) || s.email}));
    return true;
  };
  window.mauroNuvemSair = async () => { localStorage.removeItem(SESS); resetShadow(); await flushShadow().catch(() => {}); status('off', 'Desconectado.'); };
  window.mauroNuvemDebug = {merge3, canon, diffKind, get shadow() { return shadow; }, get meta() { return meta; }};

  loadShadow().catch(e => console.warn('nuvem: memória', e)).then(() => agenda(100));
})();
