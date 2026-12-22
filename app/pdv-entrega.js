/* Entrega na venda do PDV (21/12/2026). Injetado pelo index.html na aba PDV; o pdv.html continua intocado.
   Na hora de finalizar, "É entrega" abre dois campos: o nº da entrega (o mesmo #007 da aba Entregas) e a taxa de entrega,
   que soma no total da venda. A venda guarda s.entrega (número) e s.taxaEnt (R$). A taxa aparece no resumo, no cupom e na
   mensagem do WhatsApp. A aba Entregas (entregas-venda.js) usa o número para mostrar a venda e o valor a cobrar. */
(() => {
  if (window.__mauroPdvEntrega) return; window.__mauroPdvEntrega = true;
  const W = window, D = document, byId = id => D.getElementById(id);
  /* eslint-disable no-undef */
  if (typeof W.calc !== 'function' || typeof W.renderPdv !== 'function' || typeof W.finishSale !== 'function' || typeof m0 !== 'function') return;
  /* entrega do dia: 7 → #007 · entrega agendada: "A3" → #A03 */
  const n3 = n => typeof n === 'string' && /^A\d+$/.test(n) ? '#A' + n.slice(1).padStart(2, '0') : '#' + String(n).padStart(3, '0');
  W.mauroEntregaNum = n3;

  const css = D.createElement('style'); css.id = 'mauroEntregaCss';
  css.textContent = `.enbox{margin-top:.7rem;border:1px solid #e3e6f3;border-radius:12px;padding:.55rem .7rem;background:#fff}
.enbox.on{border:2px solid #f0a020;background:#fff8ec}
.enbox .enchk{display:flex;align-items:center;gap:.5rem;font-weight:700;cursor:pointer;margin:0}
.enbox .enchk input{width:1.15rem;height:1.15rem;margin:0}
.enbox .encampos{display:grid;grid-template-columns:1fr 1fr;gap:.6rem;margin-top:.55rem}
.enbox .encampos[hidden]{display:none}
.enbox .encampos label{margin:0;font-size:.88rem}.enbox .encampos input{display:block;width:100%;margin-top:.25rem}
.enbox .eninfo{grid-column:1/-1;margin:0;font-size:.85rem;color:#555}
.enbox .eninfo b.n{background:#172187;color:#fff;border-radius:7px;padding:.05rem .4rem;margin-right:.3rem}
.enbox .eninfo.warn{color:#8a5a00}.enbox .eninfo[hidden],.enbox label[hidden]{display:none}.enbox .enifood{color:#a1222f;font-weight:600}`;
  D.head.appendChild(css);

  /* estado da venda que está sendo montada; sobrevive a redesenhos da tela */
  let ent = {on:false, n:'', taxa:''}, carregadaDe = null, gravando = false;
  const limpa = () => { ent = {on:false, n:'', taxa:''}; };
  const numero = () => {
    if (!ent.on) return 0;
    const t = String(ent.n).trim(), ag = /^#?\s*a\s*0*(\d{1,6})$/i.exec(t);
    if (ag) return +ag[1] > 0 ? 'A' + +ag[1] : 0;
    const v = parseInt(t.replace(/\D/g, ''), 10); return v > 0 && v < 1000000 ? v : 0;
  };
  /* no iFood quem cobra a taxa de entrega é a plataforma: pagamento iFood no PDV ou entrega marcada "Pedido do iFood" */
  const ehIfood = () => { const p = D.querySelector('input[name=pay]:checked'); if (p && p.value === 'iFood') return true; const e = numero() && achaEntrega(numero()); return !!(e && e.ifood); };
  const taxa = () => ent.on && !ehIfood() ? Math.max(0, r2(m0(ent.taxa) || 0)) : 0;

  /* procura a entrega de hoje com esse número no aparelho (aba Entregas guarda no mesmo navegador) */
  function achaEntrega(num) {
    try {
      const d = JSON.parse(localStorage.getItem('mauro-entregas-1.0') || 'null'); if (!d) return null;
      const t = new Date(), hoje = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      const todas = [...(d.current || []), ...(d.closings || []).flatMap(g => g.deliveries || [])];
      if (typeof num === 'string') { const k = +num.slice(1); return [...(d.scheduled || []), ...todas].find(x => x.agdN === k && !x.cancelled) || null; }
      return todas.find(x => x.date === hoje && x.seq === num && !x.cancelled) || null;
    } catch (e) { return null; }
  }
  function info() {
    const el = byId('enInfo'); if (!el) return;
    const num = numero();
    if (!num) { el.className = 'eninfo'; el.textContent = 'O número fica na lista da aba Entregas (ex.: #007 = 7; agendada #A03 = A3).'; return; }
    const e = achaEntrega(num);
    if (e) { el.className = 'eninfo'; el.innerHTML = '<b class="n">' + n3(num) + '</b>' + esc(e.address) + (e.client ? ' · ' + esc(e.client) : ''); }
    else { el.className = 'eninfo warn'; el.textContent = 'Não achei a entrega ' + n3(num) + (typeof num === 'string' ? '' : ' de hoje') + ' neste aparelho. Confira o número (a venda salva assim mesmo).'; }
  }

  function poeCaixa() {
    const chips = byId('payChips'); if (!chips || byId('enBox')) return;
    const box = D.createElement('div'); box.id = 'enBox'; box.className = 'enbox' + (ent.on ? ' on' : '');
    box.innerHTML = '<label class="enchk"><input type="checkbox" id="enOn"' + (ent.on ? ' checked' : '') + '>🛵 É entrega</label>' +
      '<div class="encampos" id="enCampos"' + (ent.on ? '' : ' hidden') + '>' +
      '<label>Nº da entrega<input id="enNum" maxlength="8" placeholder="Ex.: 7 ou A3" autocomplete="off"></label>' +
      '<label id="enTaxaBox">Taxa de entrega (R$)<input id="enTaxa" inputmode="decimal" maxlength="9" placeholder="0,00" autocomplete="off"></label>' +
      '<p class="eninfo enifood" id="enIfood" hidden>No iFood a taxa de entrega é cobrada pela plataforma.</p><p class="eninfo" id="enInfo"></p></div>';
    chips.after(box);
    byId('enNum').value = ent.n; byId('enTaxa').value = ent.taxa;
    byId('enOn').addEventListener('change', e => {
      ent.on = e.target.checked; box.classList.toggle('on', ent.on); byId('enCampos').hidden = !ent.on;
      if (ent.on) setTimeout(() => byId('enNum').focus(), 0);
      W.totals(); info();
    });
    byId('enNum').addEventListener('input', e => { ent.n = e.target.value; info(); W.totals(); });
    byId('enTaxa').addEventListener('input', e => { ent.taxa = e.target.value; W.totals(); });
    const clr = byId('clrBtn'); if (clr) clr.addEventListener('click', () => { if (!cart.length) { limpa(); box.remove(); poeCaixa(); W.totals(); } });
    info();
  }

  const wrap = (name, fn) => { const o = W[name]; if (typeof o !== 'function') return; W[name] = function () { return fn.call(this, o, arguments); }; };

  /* total da venda = produtos − desconto + taxa de entrega */
  wrap('calc', function (o, a) { const r = o.apply(this, a), t = taxa(); return t && cart.length ? {...r, total:r2(r.total + t)} : r; });
  wrap('totals', function (o, a) {
    const r = o.apply(this, a), t = taxa(), el = byId('sSub');
    const tb = byId('enTaxaBox'), ifd = ehIfood(); if (tb) { tb.hidden = ifd; byId('enIfood').hidden = !ifd; }
    if (el && t && cart.length) { const {sub, desc} = W.calc(); el.textContent = 'Produtos ' + brl(sub) + (desc ? ' − desconto ' + brl(desc) : '') + ' + taxa de entrega ' + brl(t); }
    return r;
  });
  wrap('renderPdv', function (o, a) {
    const r = o.apply(this, a);
    const ed = editando ? sales.find(x => x.id === editando) : null;
    if (ed && carregadaDe !== ed.id) { carregadaDe = ed.id; ent = {on:!!(ed.entrega || ed.taxaEnt), n:ed.entrega ? String(ed.entrega) : '', taxa:ed.taxaEnt ? moneyTxt(ed.taxaEnt) : ''}; }
    else if (!ed && carregadaDe) { carregadaDe = null; limpa(); }
    poeCaixa(); W.totals();
    return r;
  });
  /* a venda nova (ou editada) recebe o número e a taxa antes de aparecer o "Venda finalizada!" */
  wrap('baixaItens', function (o, a) {
    const s = a[0];
    if (gravando && s) {
      const num = numero(), t = taxa();
      if (num) s.entrega = num; else delete s.entrega;
      if (t) s.taxaEnt = t; else delete s.taxaEnt;
      limpa(); carregadaDe = null; // a tela é redesenhada logo depois: a próxima venda começa sem entrega
    }
    return o.apply(this, a);
  });
  wrap('finishSale', function (o, a) {
    gravando = true;
    try { return o.apply(this, a); }
    finally { gravando = false; }
  });
  /* resumo da venda (tela "Venda finalizada!" e detalhes da venda) */
  wrap('saleHTML', function (o, a) {
    const s = a[0], h = o.apply(this, a); if (!s || (!s.entrega && !s.taxaEnt)) return h;
    const extra = (s.entrega ? '<li><span>🛵 Entrega</span><b>' + n3(s.entrega) + '</b></li>' : '') + (s.taxaEnt ? '<li><span>Taxa de entrega</span><b>' + brl(s.taxaEnt) + '</b></li>' : '');
    const k = h.indexOf('<li style="font-size:1.05rem">');
    return k < 0 ? h.replace('</ul>', extra + '</ul>') : h.slice(0, k) + extra + h.slice(k);
  });
  /* cupom impresso: linha da taxa antes do VALOR TOTAL e o nº da entrega embaixo do nº da venda */
  wrap('printSale', function (o, a) {
    const s = a[0]; if (!s || (!s.entrega && !s.taxaEnt)) return o.apply(this, a);
    const antes = W.print;
    W.print = function () {
      W.print = antes;
      try {
        const cp = byId('cupom'), f = v => (Number(v) || 0).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
        const tot = cp.querySelector('.cptot');
        if (tot && s.taxaEnt) tot.insertAdjacentHTML('beforebegin', '<div class="l"><span>TAXA DE ENTREGA:</span><span>' + f(s.taxaEnt) + '</span></div>');
        const vn = [...cp.children].find(x => /^Venda Nº/.test(x.textContent));
        if (vn && s.entrega) vn.insertAdjacentHTML('afterend', '<div>Entrega Nº: ' + n3(s.entrega) + '</div>');
      } catch (e) { console.warn(e); }
      return antes.apply(W, arguments);
    };
    try { return o.apply(this, a); } finally { if (W.print !== antes) W.print = antes; }
  });
  /* eslint-enable no-undef */

  /* a tela Vender já estava desenhada antes deste arquivo: redesenha para o botão Finalizar usar a versão nova */
  if (byId('finBtn')) W.renderPdv();
})();
