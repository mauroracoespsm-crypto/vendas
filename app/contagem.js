/* Histórico de contagens de estoque, com opção de editar.
   Este arquivo é colocado DENTRO da página do PDV pelo app (index.html), sem mudar o pdv.html.
   - Cada ajuste de contagem já vira uma Movimentação (tipo "ajuste"). Aqui elas são agrupadas por contagem
     e mostradas no fim da tela "Contagem de estoque" (Contagens anteriores).
   - Entra no histórico: o que foi aplicado em "Conferir e ajustar" e os ajustes manuais com motivo que começa
     com "Contagem" (ex.: "Contagem / inventário"). Contagens antigas (de antes deste arquivo) também aparecem.
   - A partir de agora cada ajuste guarda também quanto o sistema tinha e quanto foi contado (m.sis, m.contado),
     e o código da contagem (m.ct = início da contagem). Como fica na própria movimentação, vai para a nuvem junto.
   - Editar: muda a quantidade contada (ou a diferença, nas antigas) e o estoque acompanha a correção; o motivo
     pode ser trocado; um produto pode ser desfeito (o ajuste sai e o estoque volta). Cada correção fica anotada
     no ajuste (m.edits) e aparece como "corrigido". */
(() => {
  'use strict';
  if (window.__mauroContagem) return;
  try { if (typeof addMov !== 'function' || typeof renderCont !== 'function' || typeof movs === 'undefined') return; }
  catch { return; }
  window.__mauroContagem = true;
  const $ = id => document.getElementById(id);

  const css = document.createElement('style');
  css.textContent =
    '.chlist{display:grid;gap:.5rem}' +
    '.chit{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:.3rem .9rem;align-items:center;width:100%;text-align:left;padding:.7rem .8rem;border:1px solid #e3e7f3;border-radius:12px;background:#fff;cursor:pointer;font:inherit;color:inherit}' +
    '.chit:hover{border-color:var(--accent,#2b59c3);background:#f7f9ff}' +
    '.chit b{display:block}.chit small{display:block;color:var(--muted)}' +
    '.chit .chv{text-align:right;white-space:nowrap}.chit .chv b{font-size:1rem}' +
    '.chit .neg{color:var(--red)}.chit .pos{color:var(--green)}' +
    '.chtag{display:inline-block;font-size:.72rem;font-weight:700;padding:.05rem .4rem;border-radius:999px;background:#fff4d6;color:#7a5600;margin-left:.3rem;vertical-align:middle}' +
    '.chtb td.n input{width:5.2rem;text-align:right;font-weight:700;padding:.35rem .45rem}' +
    '.chtb tr.chdel td{opacity:.45;text-decoration:line-through}.chtb tr.chdel td:last-child{opacity:1;text-decoration:none}' +
    '.chtb tr.chmud td{background:#fffbe8}' +
    '.chtb .neg{color:var(--red)}.chtb .pos{color:var(--green)}' +
    '.chres{display:flex;flex-wrap:wrap;gap:.4rem 1rem;font-size:.9rem;margin:.6rem 0 0}' +
    '@media(max-width:640px){.chit{grid-template-columns:minmax(0,1fr)}.chit .chv{text-align:left}.chit .chgo{display:none}.chtb .chhide{display:none}' +
    '.chtb,.chtb tbody{display:block}.chtb tr:first-child{display:none}' +
    '.chtb tr{display:grid;grid-template-columns:auto auto 1fr;gap:.35rem .7rem;align-items:center;padding:.55rem 0;border-bottom:1px solid #e3e7f3}' +
    '.chtb td{border:0;padding:0}.chtb td:first-child{grid-column:1/-1}.chtb td:last-child{justify-self:end}' +
    '.chtb tr.chmud{background:#fffbe8;border-radius:8px}.chtb tr.chmud td{background:none}.chtb td.n{text-align:left}.chtb td.n input{width:4.6rem}.chtb td[data-k]::before{content:attr(data-k);display:block;font-size:.72rem;color:var(--muted)}}';
  document.head.appendChild(css);

  /* ---------- guardar sistema/contado em cada ajuste novo ---------- */
  const vistos = new Set();
  const origAdd = addMov;
  addMov = function (p, tipo, qtd, obs, parte, un, extra) {
    let x = extra || {};
    if (tipo === 'ajuste' && p) {
      try {
        x = Object.assign({}, x);
        const emConf = !!$('ctMot') && $('dlg') && $('dlg').open && typeof cont !== 'undefined' && cont;
        if (un === 'kg' || parte === 'granel') {
          const c = r3((p.granel && p.granel.estoque) || 0); x.contado = c; x.sis = r3(c - qtd);
        } else {
          const a = (p.apres || []).find(a => apNome(a) === (parte || '')) || null;
          if (a) x.aid = a.id;
          const lido = emConf && a && a.ean && cont.lidos[a.ean];
          if (lido) {
            x.ct = cont.ini; x.contado = lido.n; x.sis = lido.n - qtd;
            if (!vistos.has(cont.ini)) { vistos.add(cont.ini); x.ctRes = resumoLeitura(); }
          } else if (a) { x.contado = a.estoque || 0; x.sis = x.contado - qtd; }
        }
      } catch (e) { console.warn('contagem.js', e); }
    }
    return origAdd.call(this, p, tipo, qtd, obs, parte, un, x);
  };
  /* quantos produtos foram lidos e quantos bateram, na hora de aplicar */
  function resumoLeitura() {
    let lidos = 0, ok = 0;
    for (const c of cont.ordem) { const d = codDono(c); if (!d) continue; lidos++; if (sistemaNaLeitura(d.p, d.a, cont.lidos[c].at) === cont.lidos[c].n) ok++; }
    return {lidos, ok};
  }

  /* ---------- montar o histórico a partir das movimentações ---------- */
  const ehCont = m => m.tipo === 'ajuste' && (m.ct || /^\s*contagem/i.test(m.obs || ''));
  const chave = m => m.ct ? 'c|' + m.ct : 'l|' + (m.obs || '') + '|' + dayKey(m.at);
  function alvo(m) {
    const p = prodById(m.pid); if (!p) return null;
    if (m.un === 'kg' || m.parte === 'granel') return {p, g:true};
    const a = (m.aid && apById(p, m.aid)) || (p.apres || []).find(a => apNome(a) === (m.parte || '')) || ((p.apres || []).length === 1 ? p.apres[0] : null);
    return a ? {p, a} : null;
  }
  const custo = m => { const t = alvo(m); if (!t) return 0; return t.g ? (t.p.granel && t.p.granel.custoKg) || 0 : t.a.custo || 0; };
  function grupos() {
    const G = new Map();
    for (const m of movs) {
      if (!ehCont(m)) continue;
      const k = chave(m); let g = G.get(k);
      if (!g) G.set(k, g = {k, at:m.at, obs:m.obs || 'Contagem', itens:[], res:null});
      if (m.at < g.at) g.at = m.at;
      if (m.ctRes) g.res = m.ctRes;
      g.itens.push(m);
    }
    for (const g of G.values()) {
      g.falta = g.itens.filter(m => m.qtd < 0).reduce((a, m) => a + m.qtd * custo(m), 0);
      g.sobra = g.itens.filter(m => m.qtd > 0).reduce((a, m) => a + m.qtd * custo(m), 0);
      g.edit = g.itens.some(m => m.edits && m.edits.length);
      g.itens.sort((a, b) => Math.abs(b.qtd * custo(b)) - Math.abs(a.qtd * custo(a)) || String(a.nome).localeCompare(String(b.nome)));
    }
    return [...G.values()].sort((a, b) => b.at.localeCompare(a.at));
  }

  const qTxt = m => m.un === 'kg' ? nTxt(m.qtd, 3) + ' kg' : nTxt(m.qtd);
  const sinal = (v, t) => (v > 0 ? '+' : '') + t;
  const nomeP = m => (prodById(m.pid) || {}).nome || m.nome;
  const parteTxt = m => m.parte === 'granel' ? 'a granel' : (m.parte || 'Unidade');

  function itemHist(g) {
    const n = g.itens.length;
    return '<button type="button" class="chit" data-chg="' + esc(g.k) + '"><span><b>' + esc(g.obs) + (g.edit ? '<span class="chtag">corrigida</span>' : '') + '</b>' +
      '<small>' + dt(g.at) + ' · ' + n + (n === 1 ? ' produto ajustado' : ' produtos ajustados') + (g.res ? ' · ' + g.res.ok + ' de ' + g.res.lidos + ' bateram' : '') + '</small></span>' +
      '<span class="chv"><small>Faltou / sobrou (custo)</small><b><span class="' + (g.falta ? 'neg' : 'muted') + '">' + brl(g.falta) + '</span> · <span class="' + (g.sobra ? 'pos' : 'muted') + '">' + brl(g.sobra) + '</span></b></span>' +
      '<span class="mini chgo">' + ic('edit') + ' Ver / editar</span></button>';
  }

  /* ---------- seção "Contagens anteriores" na tela de Contagem ---------- */
  let lim = 6;
  function secao() {
    const tab = $('tab-cont'); if (!tab || tab.querySelector('#chSec')) return;
    const G = grupos();
    const box = document.createElement('div');
    box.className = 'card'; box.id = 'chSec'; box.style.marginTop = '1rem';
    box.innerHTML = '<div class="top" style="margin-bottom:.6rem"><h2 style="margin:0;font-size:1.05rem">' + ic('repeat') + ' Contagens anteriores</h2>' + (G.length ? '<small class="muted">' + G.length + (G.length === 1 ? ' contagem' : ' contagens') + '</small>' : '') + '</div>' +
      (G.length ? '<div class="chlist">' + G.slice(0, lim).map(itemHist).join('') + '</div>' +
        (G.length > lim ? '<div style="text-align:center;margin-top:.7rem"><button type="button" class="mini" id="chMais">Ver mais (' + (G.length - lim) + ')</button></div>' : '') +
        '<p class="hint" style="margin:.6rem 0 0">Clique numa contagem para ver produto por produto e corrigir o que foi contado errado. O estoque acompanha a correção.</p>'
        : '<p class="empty">' + ic('repeat') + 'Nenhuma contagem aplicada ainda. Quando você usar "Conferir e ajustar", ela aparece aqui.</p>');
    tab.appendChild(box); paintIcons(box);
  }
  const origRender = renderCont;
  renderCont = function () {
    const r = origRender.apply(this, arguments);
    try { secao(); } catch (e) { console.warn('contagem.js', e); }
    return r;
  };
  $('tab-cont').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.chg) { e.stopPropagation(); return abrir(b.dataset.chg); }
    if (b.id === 'chMais') { lim += 20; $('chSec').remove(); secao(); }
  }, true);

  /* ---------- ver / editar uma contagem ---------- */
  function abrir(k) {
    const g = grupos().find(x => x.k === k); if (!g) return feedback('Essa contagem não foi encontrada.', true);
    const del = new Set();
    const conhece = g.itens.some(m => m.contado != null);
    const linha = (m, i) => {
      const t = alvo(m), kg = m.un === 'kg', tem = m.contado != null;
      const val = tem ? (kg ? nTxt(m.contado, 3) : m.contado) : (kg ? nTxt(m.qtd, 3) : m.qtd);
      return '<tr data-chr="' + i + '"><td><b>' + esc(nomeP(m)) + '</b>' + (m.edits && m.edits.length ? '<span class="chtag" title="' + esc(m.edits.map(x => dt(x.at) + ': ' + sinal(x.de, nTxt(x.de, 3)) + ' → ' + sinal(x.para, nTxt(x.para, 3))).join('\n')) + '">corrigido</span>' : '') +
        '<br><small class="muted">' + esc(parteTxt(m)) + (t ? '' : ' · produto apagado') + '</small></td>' +
        (conhece ? '<td class="n chhide">' + (m.sis != null ? (kg ? nTxt(m.sis, 3) : m.sis) : '—') + '</td>' : '') +
        '<td class="n" data-k="' + (tem ? 'Contado' : 'Ajuste') + '"><input data-chq="' + i + '" data-k="' + (tem ? 'c' : 'd') + '" inputmode="' + (kg ? 'decimal' : 'numeric') + '" value="' + esc(String(val).replace('.', ',')) + '"' + (t ? '' : ' disabled') + ' aria-label="' + (tem ? 'Quantidade contada' : 'Diferença') + '"></td>' +
        '<td class="n" data-k="Diferença"><b class="' + (m.qtd < 0 ? 'neg' : m.qtd > 0 ? 'pos' : '') + '" data-chd="' + i + '">' + sinal(m.qtd, qTxt(m)) + '</b></td>' +
        '<td class="n chhide" data-chv="' + i + '">' + brl(m.qtd * custo(m)) + '</td>' +
        '<td><button type="button" class="mini" data-chx="' + i + '"' + (t ? '' : ' disabled') + '>Desfazer</button></td></tr>';
    };
    openDlg('Contagem de ' + dt(g.at),
      '<div class="kpis" style="grid-template-columns:repeat(3,1fr)"><div class="kpi"><small>Produtos ajustados</small><b>' + g.itens.length + '</b></div><div class="kpi"><small>Faltou (custo)</small><b style="color:var(--red)">' + brl(g.falta) + '</b></div><div class="kpi"><small>Sobrou (custo)</small><b style="color:var(--green)">' + brl(g.sobra) + '</b></div></div>' +
      (g.res ? '<p class="chres"><span>Lidos: <b>' + g.res.lidos + '</b></span><span>Bateram: <b>' + g.res.ok + '</b></span><span class="muted">(os que bateram não mudaram o estoque)</span></p>' : '') +
      '<div style="overflow:auto;max-height:24rem;margin-top:.7rem"><table class="tbl chtb"><tr><th>Produto</th>' + (conhece ? '<th class="n chhide">Sistema</th>' : '') + '<th class="n">' + (conhece ? 'Contado' : 'Ajuste') + '</th><th class="n">Diferença</th><th class="n chhide">Valor</th><th></th></tr>' +
        g.itens.map(linha).join('') + '</table></div>' +
      '<label style="margin-top:.7rem">Motivo (aparece nas Movimentações)<input id="chMot" maxlength="60" value="' + esc(g.obs) + '"></label>' +
      '<p class="hint">' + (conhece ? 'Corrija o número em "Contado" se contou errado: o estoque do produto muda pela diferença da correção. ' : 'Contagem antiga: aqui dá para corrigir o ajuste (quanto entrou ou saiu). ') + '"Desfazer" tira o ajuste daquele produto e devolve o estoque como estava antes dele. Nada muda até clicar em Salvar.</p>',
      'Salvar correções', () => salvar(g, del), true);
    const body = $('dlgBody');
    const novo = (m, el) => {
      const kg = m.un === 'kg', v = kg ? kgv(el.value) : Math.round(m0(el.value));
      if (el.dataset.k === 'c') { const c = Math.max(0, v); return m.qtd + (c - m.contado); }
      return v;
    };
    body.addEventListener('input', e => {
      const el = e.target; if (el.dataset.chq === undefined) return;
      const i = +el.dataset.chq, m = g.itens[i], q = novo(m, el), tr = el.closest('tr');
      const d = body.querySelector('[data-chd="' + i + '"]'); d.textContent = sinal(q, m.un === 'kg' ? nTxt(q, 3) + ' kg' : nTxt(q)); d.className = q < 0 ? 'neg' : q > 0 ? 'pos' : '';
      body.querySelector('[data-chv="' + i + '"]').textContent = brl(q * custo(m));
      tr.classList.toggle('chmud', Math.abs(q - m.qtd) > 1e-9);
    });
    body.addEventListener('click', e => {
      const b = e.target.closest('[data-chx]'); if (!b) return;
      const i = +b.dataset.chx, tr = b.closest('tr');
      if (del.has(i)) { del.delete(i); tr.classList.remove('chdel'); b.textContent = 'Desfazer'; body.querySelector('[data-chq="' + i + '"]').disabled = false; }
      else { del.add(i); tr.classList.add('chdel'); b.textContent = 'Manter'; body.querySelector('[data-chq="' + i + '"]').disabled = true; }
    });
    salvar.novo = novo;
  }

  function salvar(g, del) {
    const body = $('dlgBody'), agora = new Date().toISOString(), mot = $('chMot').value.trim() || 'Contagem';
    const mud = [];
    for (const el of body.querySelectorAll('[data-chq]')) {
      const i = +el.dataset.chq, m = g.itens[i]; if (del.has(i) || el.disabled) continue;
      const q = salvar.novo(m, el);
      if (isNaN(q)) return dlgErr('Número inválido em ' + nomeP(m) + '.');
      if (Math.abs(q - m.qtd) > 1e-9) mud.push({m, q: m.un === 'kg' ? r3(q) : q});
    }
    const mudaMot = mot !== g.obs;
    if (!mud.length && !del.size && !mudaMot) return true;
    if (del.size && !confirm('Desfazer o ajuste de ' + del.size + (del.size === 1 ? ' produto' : ' produtos') + '? O estoque volta a como estava antes desse ajuste.')) return false;
    const mexe = (m, d) => { const t = alvo(m); if (!t || !d) return; if (t.g) t.p.granel.estoque = r3((t.p.granel.estoque || 0) + d); else t.a.estoque = (t.a.estoque || 0) + d; };
    for (const {m, q} of mud) {
      const d = q - m.qtd; mexe(m, d);
      m.edits = (m.edits || []).concat({at:agora, de:m.qtd, para:q});
      if (m.contado != null) m.contado = m.un === 'kg' ? r3(m.contado + d) : m.contado + d;
      m.qtd = q;
    }
    for (const i of del) {
      const m = g.itens[i]; mexe(m, -m.qtd);
      const ix = movs.indexOf(m); if (ix >= 0) movs.splice(ix, 1);
    }
    if (mudaMot) for (const m of g.itens) if (movs.includes(m)) m.obs = mot;
    saveAll(); sound('ok');
    feedback('Contagem corrigida: ' + [mud.length ? mud.length + (mud.length === 1 ? ' produto alterado' : ' produtos alterados') : '', del.size ? del.size + ' desfeito' + (del.size === 1 ? '' : 's') : '', mudaMot ? 'motivo trocado' : ''].filter(Boolean).join(', ') + '.');
    setTimeout(() => { if (curTab === 'cont') renderCont(); }, 0);
    return true;
  }

  if (typeof curTab !== 'undefined' && curTab === 'cont') renderCont();
})();
