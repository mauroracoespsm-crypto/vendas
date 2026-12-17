/* Revisão visual do PDV (17/12/2026). Injetado pelo index.html depois do produtos.js; o pdv.html continua intocado.
   1) Valores grandes nos quadros de resumo ficam curtos ("R$ 2,31 mi", "R$ 19,9 mil", "104,5 mil kg");
      o valor exato aparece ao passar o mouse (regra aprovada pelo dono).
   2) Categorias sem nenhum produto somem dos filtros de Produtos (a escolhida continua visível).
   3) Menu lateral: "Caixa aberto desde 11:12" ganha a data quando o caixa foi aberto em outro dia.
   4) Caixa: lista de itens de cada venda fica em até 2 linhas (o texto todo aparece ao passar o mouse). */
(() => {
  if (window.__mauroRevisao) return; window.__mauroRevisao = true;
  const D = document;
  const num = s => Number(String(s).replace(/\./g, '').replace(',', '.'));
  const fmt = (v, d) => v.toLocaleString('pt-BR', {minimumFractionDigits:0, maximumFractionDigits:d});
  const curtoR = v => { const a = Math.abs(v); return a >= 1e6 ? fmt(v / 1e6, 2) + ' mi' : a >= 1e4 ? fmt(v / 1e3, 1) + ' mil' : null; };
  const curtoKg = v => v >= 1e4 ? fmt(v / 1e3, 1) + ' mil kg' : fmt(v, 1) + ' kg';
  function curto(txt) {
    return txt
      .replace(/R\$\s?(-?[\d.]+,\d{2})/g, (m, n) => { const c = curtoR(num(n)); return c ? 'R$ ' + c : m; })
      .replace(/(\d[\d.]*,\d{2,3}) kg/g, (m, n) => curtoKg(num(n)));
  }
  const ALVOS = '.kpi > b, .stat h2, .ovbig > strong, .ovchips b';
  function valores(root) {
    root.querySelectorAll(ALVOS).forEach(el => {
      if (el.children.length || el.dataset.rv === el.textContent) return;
      const t = el.textContent, c = curto(t);
      if (c !== t) { el.textContent = c; el.title = t.trim(); el.classList.add('rvcurto'); }
      el.dataset.rv = el.textContent;
    });
  }
  function categorias(root) {
    root.querySelectorAll('[data-pcat]').forEach(b => {
      const n = b.querySelector('.tbb');
      b.hidden = !!(n && n.textContent.trim() === '0' && b.getAttribute('aria-pressed') !== 'true');
    });
  }
  function itensCaixa(root) {
    root.querySelectorAll('#tab-caixa .tbl tr > td:nth-child(3)').forEach(td => {
      if (td.dataset.rv) return; td.dataset.rv = '1';
      const t = td.textContent.trim(); td.innerHTML = '<span class="rvitens" title="' + t.replace(/"/g, '&quot;') + '">' + td.innerHTML + '</span>';
    });
  }
  function caixaLateral() {
    try {
      const c = typeof caixaAberto === 'function' && caixaAberto(), s = D.querySelector('#sideCaixa small');
      if (!c || !s || dayKey(c.ini) >= dayKey(new Date()) || s.dataset.rv === s.textContent) return;
      s.textContent = s.textContent.replace(/^desde /, 'desde ' + dBr(dayKey(c.ini)).slice(0, 5) + ', ');
      s.dataset.rv = s.textContent; s.closest('#sideCaixa').classList.add('rvvelho');
    } catch {}
  }
  let agendado = 0;
  function tudo() { agendado = 0; valores(D); categorias(D); itensCaixa(D); caixaLateral(); }
  const agenda = () => { if (!agendado) agendado = requestAnimationFrame(tudo); };
  new MutationObserver(agenda).observe(D.body, {childList:true, subtree:true});
  const css = D.createElement('style');
  css.textContent =
    '.rvcurto{cursor:help}' +
    '.rvitens{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-width:9rem}' +
    '#tab-caixa .tbl td.x{white-space:nowrap}#tab-caixa .tbl td.x .mini{padding-inline:.5rem}' +
    '@media (min-width:821px) and (max-width:1500px){#tab-caixa .ovgrid{grid-template-columns:minmax(0,1fr) 290px}#tab-caixa .ovgrid>.card:last-child{padding-inline:1rem}#tab-caixa .resumo{padding-inline:.8rem!important}#tab-caixa .resumo li{font-size:.88rem;gap:.4rem}#tab-caixa .resumo li>b{white-space:nowrap}#tab-caixa .resumo li:last-child{font-size:.92rem}#tab-caixa .resumo li:last-child>b{font-size:1rem}#tab-caixa .resumo li>span{min-width:0;flex:1 1 auto}#tab-caixa .rvitens{min-width:7rem}#tab-caixa .tbl th,#tab-caixa .tbl td{padding-inline:.4rem}}' +
    '#sideCaixa.rvvelho small{color:#ffd9d6}' +
    '@media (max-width:640px){' +
      '.tabsbar{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.tabsbar::-webkit-scrollbar{display:none}.tabsbar button{flex:none}' +
      '.lemb{left:.5rem!important;right:.5rem!important;bottom:.5rem!important;max-width:none!important;padding:.5rem .7rem!important;gap:.4rem .6rem!important;font-size:.84rem;line-height:1.3}' +
      '.lemb span{flex:1 1 12rem!important}.lemb>svg,.lemb>.i{display:none}.lemb button{padding:.4rem .7rem}' +
    '}';
  D.head.appendChild(css);
  tudo();
})();
