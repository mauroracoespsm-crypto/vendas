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

  /* entrada: escolher fornecedor já cadastrado no campo "Fornecedor / nota" */
  const forns = () => ((window.MauroForn && Array.isArray(window.MauroForn.list)) ? window.MauroForn.list : (store.get('fornecedores', []) || []))
    .filter(f => f && f.nome && f.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome));
  const css2 = document.createElement('style');
  css2.textContent = '.fwrap{position:relative}.flist{margin-top:.3rem;max-height:13.5rem;overflow:auto;background:white;border:1px solid #c9d0ee;border-radius:12px;box-shadow:0 12px 30px rgba(27,35,84,.18);padding:.3rem}' +
    '.flist[hidden]{display:none}.flist button{display:flex;width:100%;justify-content:space-between;gap:.6rem;align-items:center;text-align:left;border:0;background:none;padding:.5rem .6rem;border-radius:9px;font-weight:650;color:var(--ink);cursor:pointer}' +
    '.flist button small{white-space:nowrap;color:var(--muted);font-weight:500;font-size:.78rem}.flist button.on,.flist button:hover{background:#edf0ff}.flist p{margin:0;padding:.4rem .6rem;color:var(--muted);font-size:.85rem}';
  document.head.appendChild(css2);
  function ligaForn(inp) {
    if (!inp || inp.dataset.forn) return;
    const todos = forns(); if (!todos.length) return;
    inp.dataset.forn = '1'; inp.setAttribute('autocomplete', 'off');
    inp.placeholder = 'Escolha um fornecedor cadastrado ou escreva (opcional)';
    const w = document.createElement('div'); w.className = 'fwrap'; inp.after(w); w.appendChild(inp);
    const box = document.createElement('div'); box.className = 'flist'; box.hidden = true; w.appendChild(box);
    let l = [], k = -1;
    const desenha = () => {
      const q = norm(inp.value);
      l = todos.filter(f => !q || norm(f.nome + ' ' + (f.razao || '') + ' ' + (f.cnpj || '')).includes(q));
      if (q && l.length === 1 && norm(l[0].nome) === q) l = [];
      k = Math.min(k, l.length - 1);
      box.innerHTML = l.map((f, i) => '<button type="button" data-fi="' + i + '"' + (i === k ? ' class="on"' : '') + '><span>' + esc(f.nome) + '</span><small>' + esc(f.cnpj || f.fone || '') + '</small></button>').join('') ||
        (q ? '<p>Nenhum fornecedor com esse nome. Pode escrever assim mesmo.</p>' : '');
      box.hidden = !box.innerHTML;
    };
    const escolhe = i => { inp.value = l[i].nome; box.hidden = true; k = -1; inp.dispatchEvent(new Event('input', {bubbles:true})); };
    inp.addEventListener('focus', () => { k = -1; desenha(); });
    inp.addEventListener('input', e => { if (e.isTrusted) { k = -1; desenha(); } });
    inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
    inp.addEventListener('keydown', e => {
      if (box.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); k = (k + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % Math.max(1, l.length); desenha(); box.querySelector('.on')?.scrollIntoView({block:'nearest'}); }
      else if (e.key === 'Enter' && k >= 0 && l[k]) { e.preventDefault(); escolhe(k); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.hidden = true; }
    });
    box.addEventListener('mousedown', e => e.preventDefault());
    box.addEventListener('click', e => { const b = e.target.closest('[data-fi]'); if (b) escolhe(+b.dataset.fi); });
  }
  if (typeof openDlg === 'function') {
    const origDlg = openDlg;
    openDlg = function () {
      const r = origDlg.apply(this, arguments);
      try { ligaForn(document.getElementById('eO')); ligaForn(document.getElementById('elO')); } catch (e) { console.warn('produtos.js', e); }
      return r;
    };
  }
})();
