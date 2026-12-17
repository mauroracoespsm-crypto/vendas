/* Produtos: margem do granel no cadastro + fornecedores cadastrados na entrada de mercadoria.
   Este arquivo é colocado DENTRO da página do PDV pelo app (index.html), sem mudar o pdv.html.
   - Na linha amarela "Granel" do cadastro entram "Custo do kg" e "Margem %", como já existe nos sacos.
   - Mexeu no custo ou na margem: o preço do kg é recalculado. Mexeu no preço: a margem é recalculada.
     (Mesma conta dos sacos: margem = (venda − custo) ÷ custo.)
   - Embaixo aparece o resultado: preço do kg, lucro por kg e a comparação com o saco.
   - O custo do kg digitado fica salvo no produto (p.granel.custoKg), o mesmo campo que Entrada e
     Abrir saco já usam. Na lista de Produtos o granel mostra custo e margem.
   - Entrada (do produto e "Entrada de mercadoria"): o campo "Fornecedor / nota" abre a lista dos
     fornecedores já cadastrados (window.MauroForn, do boletos.js). Ainda dá para escrever à mão. */
(() => {
  'use strict';
  if (window.__mauroProdutos) return;
  try { if (typeof openProd !== 'function' || typeof money !== 'function' || typeof products === 'undefined') return; }
  catch { return; }
  window.__mauroProdutos = true;

  const css = document.createElement('style');
  css.textContent =
    '.grrow.gmg{grid-template-columns:104px 118px 78px minmax(0,1fr) minmax(0,1fr) 80px 100px 36px}' +
    '.grrow.gmg .gres{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.3rem .9rem;align-items:center;margin:.1rem 0 0;font-size:.86rem;color:#5a4a10}' +
    '.grrow.gmg .gres:empty{display:none}.grrow.gmg .gres b{color:var(--ink)}.grrow.gmg .gres .gbad{color:var(--red)}.grrow.gmg .gres .gok{color:var(--green)}' +
    '.grrow.gmg input.gpr{font-weight:700}' +
    '@media(max-width:820px){.grrow.gmg{grid-template-columns:repeat(3,minmax(0,1fr))}.grrow.gmg>.badge{grid-column:1/-1;justify-self:start}.grrow.gmg>#grRm{justify-self:start;align-self:center}}' +
    '.apl small.gmgl{display:block;color:var(--muted)}.apl small.gmgl b.r{color:var(--red)}';
  document.head.appendChild(css);

  const num = v => { const x = parseNum(String(v ?? ''), 2); return isNaN(x) ? NaN : x; };
  const mgPct = (c, v) => (v - c) / c * 100;

  const origOpen = openProd;
  openProd = function (p) {
    const r = origOpen.apply(this, arguments);
    try { liga(p || null); } catch (e) { console.warn('produtos.js', e); }
    return r;
  };

  function liga(p) {
    const box = document.getElementById('grBox'), gPreco = document.getElementById('gPreco');
    if (!box || !gPreco || box.querySelector('#gCusto')) return;
    box.classList.add('gmg');
    gPreco.classList.add('gpr');
    const lPreco = gPreco.closest('label');
    const ck0 = p && p.granel && p.granel.custoKg > 0 ? p.granel.custoKg : 0, pk0 = p && p.granel ? p.granel.precoKg || 0 : 0;
    const lc = document.createElement('label'), lm = document.createElement('label');
    lc.innerHTML = 'Custo do kg (R$)<input id="gCusto" inputmode="decimal" placeholder="0,00" value="' + (ck0 ? moneyTxt(ck0) : '') + '">';
    lm.innerHTML = 'Margem %<input id="gMg" inputmode="decimal" placeholder="%" value="' + (ck0 && pk0 ? nTxt(mgPct(ck0, pk0), 1) : '') + '">';
    lPreco.before(lc, lm);
    const res = document.createElement('p'); res.className = 'gres'; res.id = 'gRes';
    const info = document.getElementById('gInfo'); (info || box.lastChild).after(res);
    const gCusto = lc.querySelector('input'), gMg = lm.querySelector('input');
    let sugerido = false;

    /* custo vazio: sugere o custo do saco dividido pelo peso (o PDV já faria essa conta ao salvar) */
    function sugere() {
      if (gCusto.value.trim() && !sugerido) return;
      const sc = [...document.querySelectorAll('#apList .aprow.t-tamanho')].map(row => {
        const g = k => (row.querySelector('[data-f=' + k + ']') || {}).value || '';
        return {peso:kgv(g('peso')), custo:m0(g('custo'))};
      }).find(x => x.peso > 0 && x.custo > 0);
      if (!sc) return;
      gCusto.value = moneyTxt(r2(sc.custo / sc.peso)); sugerido = true;
      const v = money(gPreco.value); if (v > 0) gMg.value = nTxt(mgPct(r2(sc.custo / sc.peso), v), 1);
    }
    function mostra() {
      const c = m0(gCusto.value), v = money(gPreco.value);
      let h = '';
      if (v > 0) h += '<span>Vende a <b>' + brl(v) + '/kg</b></span>';
      if (c > 0 && v > 0) {
        const l = r2(v - c);
        h += l < 0 ? '<span class="gbad"><b>abaixo do custo</b> (prejuízo de ' + brl(-l) + ' por kg)</span>'
          : '<span>lucro de <b class="gok">' + brl(l) + '</b> por kg</span><span>10 kg: lucro de <b>' + brl(l * 10) + '</b></span>';
        const mm = typeof cfg === 'object' ? (cfg.margemMin ?? 15) : 15;
        if (l >= 0 && mgPct(c, v) < mm) h += '<span class="gbad">margem baixa (abaixo de ' + nTxt(mm) + '%)</span>';
      } else if (v > 0) h += '<span class="muted">digite o custo do kg para ver a margem</span>';
      if (sugerido) h += '<span class="muted">custo calculado pelo saco; pode mudar</span>';
      res.innerHTML = h;
    }
    gCusto.addEventListener('input', () => {
      sugerido = false;
      const c = m0(gCusto.value), mg = num(gMg.value), v = money(gPreco.value);
      if (c > 0 && !isNaN(mg) && gMg.value.trim()) gPreco.value = moneyTxt(r2(c * (1 + mg / 100)));
      else if (c > 0 && v > 0) gMg.value = nTxt(mgPct(c, v), 1);
      gPreco.dispatchEvent(new Event('input')); mostra();
    });
    gMg.addEventListener('input', () => {
      const c = m0(gCusto.value), mg = num(gMg.value);
      if (c > 0 && !isNaN(mg)) { gPreco.value = moneyTxt(r2(c * (1 + mg / 100))); gPreco.dispatchEvent(new Event('input')); }
      mostra();
    });
    gPreco.addEventListener('input', e => {
      if (e.isTrusted) { const c = m0(gCusto.value), v = money(gPreco.value); gMg.value = c > 0 && v > 0 ? nTxt(mgPct(c, v), 1) : gMg.value; }
      mostra();
    });
    /* custo do saco mudou na lista: se o custo do granel está vazio ou foi sugerido, sugere de novo */
    document.getElementById('apList').addEventListener('input', () => { if (!gCusto.value.trim() || sugerido) { sugerido = false; gCusto.value = ''; sugere(); mostra(); } });
    document.getElementById('addGr').addEventListener('click', () => setTimeout(() => { sugere(); mostra(); }));
    sugere(); mostra();

    /* ao salvar: grava o custo do kg no produto (o PDV salva o resto) */
    const okOrig = dlgOnOk, antes = new Set(products.map(x => x.id));
    dlgOnOk = function () {
      const r = okOrig.apply(this, arguments);
      if (r === false) return r;
      try {
        const alvo = p ? prodById(p.id) : products.find(x => !antes.has(x.id));
        const c = m0(gCusto.value);
        if (alvo && alvo.granel && alvo.granel.ativo && c > 0 && alvo.granel.custoKg !== r2(c)) {
          alvo.granel.custoKg = r2(c); saveAll();
          if (typeof curTab !== 'undefined' && curTab === 'prods') renderProds();
        }
      } catch (e) { console.warn('produtos.js', e); }
      return r;
    };
  }

  /* lista de Produtos: custo e margem embaixo do preço do granel */
  if (typeof renderProdTable === 'function') {
    const origTab = renderProdTable;
    renderProdTable = function () {
      const r = origTab.apply(this, arguments);
      try {
        for (const tr of document.querySelectorAll('#prodTable tr')) {
          const b = tr.querySelector('[data-pd]'), td = tr.children[2]; if (!b || !td) continue;
          const p = prodById(b.dataset.pd), sp = td.querySelector('.apl > span');
          if (!p || !vendeGr(p) || !sp || sp.querySelector('.gmgl')) continue;
          const c = p.granel.custoKg || 0, v = p.granel.precoKg || 0;
          if (!(c > 0 && v > 0)) continue;
          const m = mgPct(c, v), s = document.createElement('small'); s.className = 'gmgl';
          s.innerHTML = 'custo ' + brl(c) + ' · margem <b' + (m < 0 ? ' class="r"' : '') + '>' + nTxt(m, 1) + '%</b>';
          sp.querySelector('b').after(s);
        }
      } catch (e) { console.warn('produtos.js', e); }
      return r;
    };
  }

  /* ================= fornecedores: lista que abre no campo, vínculo produto ↔ fornecedor ================= */
  const MF = () => { if (!window.MauroForn) window.MauroForn = {list: store.get('fornecedores', [])}; if (!Array.isArray(window.MauroForn.list)) window.MauroForn.list = []; return window.MauroForn; };
  const forns = () => MF().list.filter(f => f && f.nome && f.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome));
  const fornId = id => MF().list.find(f => f.id === id);
  const fornNome = n => { const k = norm(n); return k ? MF().list.find(f => norm(f.nome) === k) : null; };
  const pForns = p => (Array.isArray(p.forns) ? p.forns : []).filter(id => fornId(id));
  const prodsDo = f => products.filter(p => (p.forns || []).includes(f.id)).sort((a, b) => a.nome.localeCompare(b.nome));
  const vincula = (p, f) => { if (!p || !f) return false; if (!Array.isArray(p.forns)) p.forns = []; if (p.forns.includes(f.id)) return false; p.forns.push(f.id); return true; };
  const desvincula = (p, f) => { if (Array.isArray(p.forns)) p.forns = p.forns.filter(x => x !== f.id); };
  function novoForn(nome) {
    const f = {id:uid(), nome:nome.trim().slice(0, 50), cnpj:'', fone:'', contato:'', obs:'', razao:'', endereco:'', email:'', situacao:'', chaves:[], criado:new Date().toISOString()};
    MF().list.push(f); store.set('fornecedores', MF().list); return f;
  }
  /* entrada com fornecedor no campo (ou nota de fornecedor) liga o produto a ele sozinho */
  const fornDaObs = obs => { const o = norm(obs); if (!o) return null; let best = null;
    for (const f of MF().list) { const n = norm(f.nome); if (n && (o === n || o.endsWith(' ' + n) || o.startsWith(n + ' ')) && (!best || n.length > norm(best.nome).length)) best = f; }
    return best; };
  if (typeof addMov === 'function') {
    const origMov = addMov;
    addMov = function (p, tipo, qtd, obs) {
      const r = origMov.apply(this, arguments);
      try { if (tipo === 'entrada' && p && obs) vincula(prodById(p.id) || p, fornDaObs(obs)); } catch (e) { console.warn('produtos.js', e); }
      return r;
    };
  }
  /* uma vez por produto: aproveita o que o sistema já sabe (itens de notas já lançados e entradas antigas com o nome do fornecedor) */
  function aprende() {
    let mudou = false;
    const ja = new Set(products.filter(p => p.fornAuto).map(p => p.id)), add = (pid, f) => { if (ja.has(pid)) return; const p = prodById(pid); if (p && vincula(p, f)) mudou = true; };
    for (const f of MF().list) for (const m of Object.values(f.mapa || {})) add(String(m.v || '').split('|')[0], f);
    for (const m of movs) if (m.tipo === 'entrada' && m.obs) { const f = fornDaObs(m.obs); if (f) add(m.pid, f); }
    for (const p of products) if (!p.fornAuto) { p.fornAuto = true; mudou = true; }
    if (mudou) saveAll();
  }
  setTimeout(() => { try { if (MF().list.length) aprende(); } catch (e) { console.warn('produtos.js', e); } }, 4000);

  const css2 = document.createElement('style');
  css2.textContent = '.fwrap{position:relative}.flist{margin-top:.3rem;max-height:13.5rem;overflow:auto;background:white;border:1px solid #c9d0ee;border-radius:12px;box-shadow:0 12px 30px rgba(27,35,84,.18);padding:.3rem}' +
    '.flist[hidden]{display:none}.flist button{display:flex;width:100%;justify-content:space-between;gap:.6rem;align-items:center;text-align:left;border:0;background:none;padding:.5rem .6rem;border-radius:9px;font-weight:650;color:var(--ink);cursor:pointer}' +
    '.flist button small{white-space:nowrap;color:var(--muted);font-weight:500;font-size:.78rem}.flist button small.dp{color:var(--green);font-weight:700}.flist button.on,.flist button:hover{background:#edf0ff}.flist p{margin:0;padding:.4rem .6rem;color:var(--muted);font-size:.85rem}' +
    '.fchip{display:inline-flex;align-items:center;gap:.35rem;margin:.35rem .35rem 0 0;padding:.3rem .35rem .3rem .7rem;border-radius:2rem;background:#edf0ff;color:var(--blue);font-weight:700;font-size:.88rem}' +
    '.fchip button{border:0;background:white;color:var(--muted);width:1.5rem;height:1.5rem;border-radius:50%;padding:0;line-height:1;cursor:pointer;font-size:1rem}.fchip button:hover{color:var(--red)}' +
    '.fpv{display:flex;flex-direction:column;gap:.15rem;margin-top:.25rem;padding-top:.45rem;border-top:1px dashed var(--line);font-size:.86rem}.fpv b{font-size:.8rem;color:var(--muted)}.fpv span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.fprl{display:grid;gap:.35rem;margin-top:.6rem;max-height:52vh;overflow:auto}.fprl>div{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:.5rem;align-items:center;border:1px solid var(--line);border-radius:12px;padding:.45rem .6rem}' +
    '.fprl small{display:block;color:var(--muted)}.fprl small.z{color:var(--red);font-weight:700}' +
    '#prodTable small.gforn{display:block;color:var(--muted);margin-top:.15rem}' +
    '.fnCampo{min-width:0}.fnCampo .fwrap .flist{position:absolute;left:0;right:0;z-index:6}.fnCampo .fchip{max-width:100%}.fnCampo .fchip>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fnCampo .fchip button{flex:none}' +
    '@media(max-width:820px){.row3>.fnCampo{grid-column:1/-1}}';
  document.head.appendChild(css2);

  /* caixa de busca com lista que abre embaixo (cfg.itens() → [{t, s, x, dp}], cfg.pick(item)) */
  function combo(inp, cfg) {
    if (!inp || inp.dataset.forn) return;
    inp.dataset.forn = '1'; inp.setAttribute('autocomplete', 'off');
    const w = document.createElement('div'); w.className = 'fwrap'; inp.after(w); w.appendChild(inp);
    const box = document.createElement('div'); box.className = 'flist'; box.hidden = true; w.appendChild(box);
    let l = [], k = -1;
    const desenha = () => {
      const q = norm(inp.value);
      l = cfg.itens().filter(o => !q || norm(o.t + ' ' + (o.x || '')).includes(q));
      if (cfg.livre && q && l.length === 1 && norm(l[0].t) === q) l = [];
      if (cfg.novo && q && !l.some(o => norm(o.t) === q)) l.push({t:inp.value.trim(), s:'', novo:true});
      k = Math.min(k, l.length - 1);
      box.innerHTML = l.map((o, i) => '<button type="button" data-fi="' + i + '"' + (i === k ? ' class="on"' : '') + '><span>' + (o.novo ? '+ Cadastrar “' + esc(o.t) + '”' : esc(o.t)) + '</span><small' + (o.dp ? ' class="dp"' : '') + '>' + esc(o.s || '') + '</small></button>').join('') ||
        (q ? '<p>' + esc(cfg.vazio || 'Nada encontrado.') + '</p>' : '');
      box.hidden = !box.innerHTML;
    };
    const escolhe = i => { const o = l[i]; box.hidden = true; k = -1; cfg.pick(o); };
    inp.addEventListener('focus', () => { k = -1; desenha(); });
    inp.addEventListener('input', e => { if (e.isTrusted) { k = -1; desenha(); } });
    inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
    inp.addEventListener('keydown', e => {
      if (box.hidden) { if (e.key === 'Enter' && cfg.novo) e.preventDefault(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); k = (k + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % Math.max(1, l.length); desenha(); box.querySelector('.on')?.scrollIntoView({block:'nearest'}); }
      else if (e.key === 'Enter' && (k >= 0 || (cfg.novo && l.length))) { e.preventDefault(); escolhe(Math.max(0, k)); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.hidden = true; }
    });
    box.addEventListener('mousedown', e => e.preventDefault());
    box.addEventListener('click', e => { const b = e.target.closest('[data-fi]'); if (b) escolhe(+b.dataset.fi); });
    return {fecha: () => { box.hidden = true; }, abre: desenha};
  }
  const fornInfo = f => f.cnpj ? f.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : String(f.fone || '').replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

  /* campo "Fornecedor / nota" da Entrada: fornecedores do produto vêm primeiro */
  let entradaPid = null;
  function ligaForn(inp, pid) {
    if (!inp || !forns().length) return;
    inp.placeholder = 'Escolha um fornecedor cadastrado ou escreva (opcional)';
    const p = pid && prodById(pid), meus = p ? pForns(p) : [];
    combo(inp, {livre:true, vazio:'Nenhum fornecedor com esse nome. Pode escrever assim mesmo.',
      itens: () => forns().map(f => ({t:f.nome, x:f.cnpj + ' ' + (f.razao || ''), s: meus.includes(f.id) ? 'fornecedor deste produto' : fornInfo(f), dp: meus.includes(f.id), f}))
        .sort((a, b) => (b.dp ? 1 : 0) - (a.dp ? 1 : 0)),
      pick: o => { inp.value = o.t; inp.dispatchEvent(new Event('input', {bubbles:true})); }});
    if (p && meus.length && !inp.value) {
      /* sugere o fornecedor da última entrada deste produto (ou o primeiro ligado) */
      const ult = movs.slice().reverse().find(m => m.pid === p.id && m.tipo === 'entrada' && fornDaObs(m.obs) && meus.includes(fornDaObs(m.obs).id));
      inp.value = (ult ? fornDaObs(ult.obs) : fornId(meus[0])).nome;
    }
  }
  if (typeof openEntrada === 'function') {
    const origEnt = openEntrada;
    openEntrada = function (id) { entradaPid = id; try { return origEnt.apply(this, arguments); } finally { entradaPid = null; } };
  }

  /* cadastro do produto: o campo "Marca" vira "Fornecedor" (escolhe entre os cadastrados).
     A marca antiga continua guardada no produto (campo escondido), só não aparece mais. */
  function ligaProdForn(p) {
    const mk = document.getElementById('fMarca'); if (!mk || document.getElementById('fnAdd')) return;
    let sel = p ? pForns(p).slice() : [];
    const lm = mk.closest('label'); lm.hidden = true; lm.id = 'fMarcaL';
    const box = document.createElement('div'); box.className = 'fnCampo'; box.id = 'fsForn';
    box.innerHTML = '<label for="fnAdd">Fornecedor</label><input id="fnAdd" placeholder="Escolha um fornecedor"><div id="fnChips"></div>';
    lm.after(box);
    const chips = document.getElementById('fnChips'), inp = document.getElementById('fnAdd');
    const desenha = () => { chips.innerHTML = sel.map(id => fornId(id)).filter(Boolean).map(f => '<span class="fchip"><span>' + esc(f.nome) + '</span><button type="button" data-fx="' + f.id + '" aria-label="Tirar ' + esc(f.nome) + '" title="Tirar">×</button></span>').join('');
      inp.placeholder = sel.length ? 'Mais um fornecedor (opcional)' : 'Escolha um fornecedor'; };
    chips.addEventListener('click', e => { const b = e.target.closest('[data-fx]'); if (b) { sel = sel.filter(x => x !== b.dataset.fx); desenha(); } });
    combo(inp, {novo:true, vazio:'Nenhum fornecedor com esse nome.',
      itens: () => forns().filter(f => !sel.includes(f.id)).map(f => ({t:f.nome, x:f.cnpj + ' ' + (f.razao || ''), s:fornInfo(f), f})),
      pick: o => { const f = o.novo ? (fornNome(o.t) || novoForn(o.t)) : o.f; if (f && !sel.includes(f.id)) sel.push(f.id); inp.value = ''; desenha(); }});
    desenha();
    const okOrig = dlgOnOk, antes = new Set(products.map(x => x.id));
    dlgOnOk = function () {
      const r = okOrig.apply(this, arguments);
      if (r === false) return r;
      try {
        const alvo = p ? prodById(p.id) : products.find(x => !antes.has(x.id));
        if (alvo && JSON.stringify(pForns(alvo)) !== JSON.stringify(sel)) { alvo.forns = sel.slice(); alvo.fornAuto = true; saveAll(); if (curTab === 'prods') renderProds(); }
      } catch (e) { console.warn('produtos.js', e); }
      return r;
    };
  }

  /* tela Fornecedores: produtos de cada um no cartão + janela para ligar/tirar produtos */
  const resumoEst = p => { const ap = p.apres.filter(a => tipoAp(a) !== 'insumo'); const t = ap.reduce((a, x) => a + (x.estoque || 0), 0);
    return [ap.length ? nTxt(t) + ' un' : '', vendeGr(p) ? kgTxt(p.granel.estoque || 0) + ' a granel' : ''].filter(Boolean).join(' · ') || 'sem estoque'; };
  function enfeitaForn() {
    const tab = document.getElementById('tab-forn'); if (!tab) return;
    for (const c of tab.querySelectorAll('.fornc')) {
      if (c.querySelector('.fpv')) continue;
      const b = c.querySelector('[data-fedit]'), f = b && fornId(b.dataset.fedit); if (!f) continue;
      const l = prodsDo(f), d = document.createElement('div'); d.className = 'fpv';
      d.innerHTML = '<b>' + (l.length ? l.length + ' produto' + (l.length > 1 ? 's' : '') : 'Nenhum produto ligado') + '</b>' + l.slice(0, 3).map(p => '<span>' + esc(p.nome) + '</span>').join('') + (l.length > 3 ? '<span class="muted">e mais ' + (l.length - 3) + '</span>' : '');
      c.querySelector('.fv').after(d);
      const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'mini'; bt.dataset.fprods = f.id; bt.innerHTML = ic('box') + ' Produtos';
      c.querySelector('.fb').prepend(bt);
    }
  }
  function prodsForn(f) {
    const desenha = () => { const l = prodsDo(f);
      document.getElementById('fpL').innerHTML = l.map(p => { const [, cor] = nivel(p);
        return '<div><span><b>' + esc(p.nome) + '</b><small' + (cor === 'r' ? ' class="z"' : '') + '>' + esc(catNome(p.catId)) + ' · ' + resumoEst(p) + '</small></span><button type="button" class="mini primary" data-fpe="' + p.id + '">' + ic('in') + ' Entrada</button><button type="button" class="mini danger" data-fpx="' + p.id + '" aria-label="Tirar ' + esc(p.nome) + '" title="Tirar deste fornecedor">×</button></div>'; }).join('') ||
        '<p class="hint">Nenhum produto ligado a ' + esc(f.nome) + ' ainda. Busque acima para ligar.</p>';
      paintIcons(document.getElementById('fpL')); };
    openDlg('Produtos de ' + f.nome, '<input id="fpQ" placeholder="Buscar produto para ligar a este fornecedor"><div class="fprl" id="fpL"></div>' +
      '<p class="hint">A ligação também é feita sozinha quando você dá entrada com o nome do fornecedor ou pela nota fiscal.</p>', 'Pronto', () => { saveAll(); });
    const atualiza = () => { const tab = document.getElementById('tab-forn'); if (!tab) return; tab.querySelectorAll('.fpv,[data-fprods]').forEach(x => x.remove()); enfeitaForn(); };
    document.getElementById('dlg').addEventListener('close', atualiza, {once:true});
    const q = document.getElementById('fpQ');
    combo(q, {vazio:'Nenhum produto com esse nome.',
      itens: () => products.filter(p => !(p.forns || []).includes(f.id)).sort((a, b) => a.nome.localeCompare(b.nome)).map(p => ({t:p.nome, x:(p.marca || '') + ' ' + p.apres.map(a => a.ean).join(' '), s:catNome(p.catId), p})),
      pick: o => { vincula(o.p, f); o.p.fornAuto = true; saveAll(); q.value = ''; desenha(); setTimeout(() => q.focus()); }});
    document.getElementById('fpL').addEventListener('click', e => {
      const x = e.target.closest('[data-fpx]'); if (x) { const p = prodById(x.dataset.fpx); desvincula(p, f); p.fornAuto = true; saveAll(); return desenha(); }
      const en = e.target.closest('[data-fpe]'); if (en) { saveAll(); openEntrada(en.dataset.fpe); const o = document.getElementById('eO'); if (o) o.value = f.nome; }
    });
    desenha(); setTimeout(() => q.focus(), 50);
  }
  const tabF = () => document.getElementById('tab-forn');
  const obsForn = new MutationObserver(() => { try { enfeitaForn(); } catch (e) { console.warn('produtos.js', e); } });
  const ligaTab = () => { const t = tabF(); if (!t || t.dataset.fprod) return !!t; t.dataset.fprod = '1'; obsForn.observe(t, {childList:true});
    t.addEventListener('click', e => { const b = e.target.closest('[data-fprods]'); if (b) { e.stopPropagation(); const f = fornId(b.dataset.fprods); if (f) prodsForn(f); } }, true); enfeitaForn(); return true; };
  if (!ligaTab()) { const iv = setInterval(() => { if (ligaTab()) clearInterval(iv); }, 500); setTimeout(() => clearInterval(iv), 15000); }

  /* lista de Produtos: nome do fornecedor embaixo do produto */
  if (typeof renderProdTable === 'function') {
    const origTab2 = renderProdTable;
    renderProdTable = function () {
      const r = origTab2.apply(this, arguments);
      try {
        const pq = document.getElementById('pq'); if (pq) pq.placeholder = 'Buscar por nome ou código';
        for (const tr of document.querySelectorAll('#prodTable tr')) {
          const b = tr.querySelector('[data-pd]'), td = tr.children[0]; if (!b || !td || td.querySelector('.gforn')) continue;
          const p = prodById(b.dataset.pd), l = p ? pForns(p).map(id => fornId(id).nome) : [];
          const pc = td.querySelector('small.pcat'), mk = p && (p.marca || '').trim();
          if (pc && mk) for (const n of pc.childNodes) if (n.nodeType === 3 && n.nodeValue.endsWith(' · ' + mk)) n.nodeValue = n.nodeValue.slice(0, -(3 + mk.length));
          if (!l.length) continue;
          const s = document.createElement('small'); s.className = 'gforn'; s.textContent = 'Fornecedor: ' + l.join(', ');
          td.appendChild(s);
        }
      } catch (e) { console.warn('produtos.js', e); }
      return r;
    };
  }

  if (typeof openDlg === 'function') {
    const origDlg = openDlg;
    openDlg = function () {
      const r = origDlg.apply(this, arguments);
      try { ligaForn(document.getElementById('eO'), entradaPid); ligaForn(document.getElementById('elO'), null); } catch (e) { console.warn('produtos.js', e); }
      return r;
    };
  }
  /* Lista de compras para o WhatsApp: o filtro "Fornecedor / marca" vira só "Fornecedor".
     Durante a montagem da lista, cada produto usa o nome do seu fornecedor no lugar da marca
     (a marca volta na mesma hora; nada é salvo nesse meio tempo). Escolher o fornecedor
     preenche o WhatsApp dele, se estiver no cadastro. */
  if (typeof openListaZap === 'function') {
    const origZap = openListaZap;
    openListaZap = function () {
      const guard = products.map(p => [p, p.marca]);
      const ult = {};
      for (const m of movs) if (m.tipo === 'entrada') { const f = fornDaObs(m.obs); if (f) ult[m.pid] = f.id; }
      for (const p of products) { const l = pForns(p); p.marca = l.length ? fornId(l.includes(ult[p.id]) ? ult[p.id] : l[0]).nome : ''; }
      let r;
      try { r = origZap.apply(this, arguments); } finally { for (const [p, m] of guard) p.marca = m; }
      try {
        const s = document.getElementById('lzM'); if (!s) return r;
        const lb = s.closest('label'); if (lb && lb.firstChild.nodeType === 3) lb.firstChild.nodeValue = 'Fornecedor';
        if (s.options[0]) s.options[0].textContent = 'Todos os fornecedores';
        const z = document.getElementById('lzF');
        s.addEventListener('change', () => { const f = fornNome(s.value), fo = f && String(f.fone || f.zap || '').replace(/\D/g, ''); if (z && fo && fo.length >= 10) z.value = fo; });
      } catch (e) { console.warn('produtos.js', e); }
      return r;
    };
  }

  /* cadastro do produto: liga o quadro de fornecedores depois que a janela abre */
  {
    const origOpen2 = openProd;
    openProd = function (p) { const r = origOpen2.apply(this, arguments); try { ligaProdForn(p || null); } catch (e) { console.warn('produtos.js', e); } return r; };
  }
})();
