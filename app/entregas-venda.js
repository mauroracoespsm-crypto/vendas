/* Venda do PDV dentro da aba Entregas (21/12/2026). Injetado pelo index.html na aba Entregas; o entregas.html continua intocado.
   1) Cada entrega da lista mostra o número do dia em destaque (#007), o mesmo que sai na notinha e no roteiro.
   2) Quando o PDV finaliza uma venda com "É entrega" e o nº da entrega (pdv-entrega.js), a linha mostra
      "Venda do PDV nº … · R$ … · forma de pagamento" e, se o "Valor a cobrar" da entrega está vazio, preenche pagamento e valor:
      Dinheiro → "cobrar na entrega" com o valor (e o troco para quanto, se o caixa digitou o valor recebido);
      Débito/Crédito → "levar a maquininha" com o valor; Pix/iFood → "já pago". Assim a notinha do motoboy sai certa.
   As vendas vêm do PDV deste aparelho (localStorage mauro.pdv.sales, que a Nuvem do PDV mantém em dia). */
(() => {
  if (window.__mauroEntregasVenda) return; window.__mauroEntregasVenda = true;
  const W = window, D = document;
  /* eslint-disable no-undef */
  if (typeof W.entryRow !== 'function' || typeof W.save !== 'function' || typeof W.render !== 'function') return;
  const n3 = n => '#' + String(n).padStart(3, '0');
  const nA = n => '#A' + String(n).padStart(2, '0'); // entrega agendada: número próprio (A1, A2…), que não muda quando ela é liberada
  const brl = v => (Number(v) || 0).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const dia = iso => { const t = new Date(iso); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };

  const css = D.createElement('style'); css.id = 'mauroEntVendaCss';
  css.textContent = `.evnum{display:inline-block;background:#172187;color:#fff;border-radius:7px;padding:.02rem .42rem;font-weight:750;font-size:.86em;margin-right:.45rem;letter-spacing:.02em;vertical-align:.05em}
.row.off .evnum{background:#9aa0b8}.evnum.evagd{background:#fff;color:#172187;border:1.5px solid #172187}.agd-row .evnum{margin-left:.4rem}
.evpdv{display:inline-block;background:#e7f6ec;color:#17663a;border-radius:99px;padding:.05rem .55rem;font-size:.8em;font-weight:650;margin-top:.25rem}
.evpdv.cx{background:#fdecee;color:#a1222f;text-decoration:line-through}`;
  D.head.appendChild(css);

  /* índice das vendas do PDV com nº de entrega: "AAAA-MM-DD|7" → [vendas] */
  let idx = new Map(), bruto = null;
  function lerVendas() {
    let txt = null; try { txt = localStorage.getItem('mauro.pdv.sales'); } catch (e) {}
    if (txt === bruto) return false; bruto = txt; idx = new Map();
    let vs = []; try { vs = JSON.parse(txt || '[]'); } catch (e) {}
    if (!Array.isArray(vs)) return true;
    for (const s of vs) {
      if (!s || !s.entrega || !s.at) continue;
      const k = (/^A\d+$/.test(s.entrega) ? 'A' : dia(s.at)) + '|' + String(s.entrega).replace(/^A/, ''); if (!idx.has(k)) idx.set(k, []); idx.get(k).push(s);
    }
    return true;
  }
  const vendasDe = d => !d ? [] : [...((d.seq && d.date && idx.get(d.date + '|' + d.seq)) || []), ...((d.agdN && idx.get('A|' + d.agdN)) || [])].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  /* a venda que vale: a última não cancelada (ou a última, se todas foram canceladas) */
  const vendaDe = d => { const l = vendasDe(d); return l.filter(s => !s.cancelada).pop() || l[l.length - 1] || null; };
  const pagNome = s => s.pag === 'Dividido' ? 'pagamento dividido' : s.pag;
  const tagVenda = s => '<span class="evpdv' + (s.cancelada ? ' cx' : '') + '">🛒 Venda do PDV nº ' + String(s.n).padStart(4, '0') + ' · ' + brl(s.total) + ' · ' + esc(pagNome(s)) +
    (s.taxaEnt ? ' · taxa ' + brl(s.taxaEnt) : '') + (s.cancelada ? ' (cancelada)' : '') + '</span>';

  W.entryRow = (o => function (delivery) {
    let h = o.apply(this, arguments);
    try {
      if (delivery && delivery.seq) h = h.replace(/(<span class="a address">(?:<input[^>]*>)?)/, '$1<b class="evnum" title="Número da entrega de hoje">' + n3(delivery.seq) + '</b>' +
        (delivery.agdN ? '<b class="evnum evagd" title="Era a agendada ' + nA(delivery.agdN) + '">' + nA(delivery.agdN) + '</b>' : ''));
      const s = vendaDe(delivery);
      if (s) {
        const tag = '<br>' + tagVenda(s);
        const k = h.indexOf('</span><span class="t');
        if (k > 0) h = h.slice(0, k) + tag + h.slice(k);
      }
    } catch (e) { console.warn(e); }
    return h;
  })(W.entryRow);

  /* o que a venda diz sobre o pagamento na entrega */
  function cobranca(s) {
    const c = v => Math.round((Number(v) || 0) * 100);
    if (s.pag === 'Dinheiro') return {pay:'dinheiro', due:c(s.total), ...(s.rec > s.total ? {cashFor:c(s.rec)} : {})};
    if (s.pag === 'Débito' || s.pag === 'Crédito') return {pay:'cartao', due:c(s.total)};
    if (s.pag === 'Pix' || s.pag === 'iFood') return {pay:'pago'};
    return null; // fiado e dividido: a equipe informa na entrega
  }
  const vale = s => Math.round((Number(s.total) || 0) * 100) + '|' + s.pag + '|' + Math.round((Number(s.rec) || 0) * 100);
  /* preenche uma vez (marca d.pdv com o id da venda e d.pdvV com o valor/pagamento usado). Se a venda for editada no PDV,
     preenche de novo; se a equipe mudar o pagamento na entrega, a mudança dela fica. */
  function preencher() {
    const muda = [];
    for (const d of [...(state.current || []), ...(state.scheduled || [])]) {
      if (d.cancelled) continue;
      const s = vendaDe(d); if (!s || s.cancelada) continue;
      const cb = d.ifood ? {pay:'pago'} : cobranca(s); // pedido do iFood: a plataforma já cobrou, não há valor a cobrar
      if (d.pdv === s.id) { if (d.pdvV !== vale(s)) muda.push([d.id, s, cb]); }
      else if (!d.pdv && d.due === undefined) muda.push([d.id, s, cb]); // valor a cobrar vazio: a venda manda, mesmo se a equipe já escolheu o pagamento
    }
    if (!muda.length) return;
    try {
      save(data => {
        for (const [id, s, cb] of muda) {
          const d = data.current.find(x => x.id === id) || (data.scheduled || []).find(x => x.id === id); if (!d) continue;
          d.pdv = s.id; d.pdvV = vale(s);
          if (cb) { delete d.due; delete d.cashFor; Object.assign(d, cb); }
        }
      });
    } catch (e) { console.warn(e); }
  }
  /* toda entrega agendada ganha um número próprio (agdN: 1, 2, 3… → #A01), o maior já usado + 1. Ela leva o número junto
     quando é liberada, então uma venda do PDV ligada a "A3" continua achando a entrega. */
  function numerarAgendadas() {
    if (!(state.scheduled || []).some(d => !d.agdN)) return;
    try {
      save(data => {
        const todas = [...(data.scheduled || []), ...data.current, ...data.closings.flatMap(g => g.deliveries)];
        let top = todas.reduce((m, d) => Math.max(m, d.agdN || 0), 0);
        for (const d of [...(data.scheduled || [])].sort((a, b) => agdKey(a).localeCompare(agdKey(b)))) if (!d.agdN) d.agdN = ++top;
      });
    } catch (e) { console.warn(e); }
  }
  if (typeof W.renderScheduled === 'function') W.renderScheduled = (o => function () {
    const r = o.apply(this, arguments);
    try {
      const list = agdSorted(state), rows = D.querySelectorAll('#agdRows .agd-row');
      list.forEach((d, i) => {
        const row = rows[i]; if (!row) return;
        const when = row.querySelector('.when');
        if (when && d.agdN) when.insertAdjacentHTML('beforebegin', '<b class="evnum" title="Número da entrega agendada (no PDV: A' + d.agdN + ')">' + nA(d.agdN) + '</b>');
        const s = vendaDe(d), box = row.firstElementChild;
        if (s && box) box.insertAdjacentHTML('beforeend', '<br>' + tagVenda(s));
      });
    } catch (e) { console.warn(e); }
    setTimeout(numerarAgendadas, 0);
    return r;
  })(W.renderScheduled);
  /* notinha: "AGENDADA" passa a mostrar o número, "AGENDADA #A03" */
  if (typeof W.printNote === 'function') W.printNote = (o => function (id) {
    if ((state.scheduled || []).some(x => x.id === id && !x.agdN)) numerarAgendadas(); // recém-cadastrada com "imprimir notinha"
    const d = (state.scheduled || []).find(x => x.id === id);
    if (!d || !d.agdN) return o.apply(this, arguments);
    const antes = W.print;
    W.print = function () {
      W.print = antes;
      try { const n = D.querySelector('#receipt .nnum'); if (n && n.textContent === 'AGENDADA') n.textContent = 'AGENDADA ' + nA(d.agdN); } catch (e) { console.warn(e); }
      return antes.apply(W, arguments);
    };
    try { return o.apply(this, arguments); } finally { if (W.print !== antes) W.print = antes; }
  })(W.printNote);
  /* eslint-enable no-undef */

  const atualiza = () => { const mudou = lerVendas(); numerarAgendadas(); preencher(); if (mudou) W.render(); };
  addEventListener('storage', e => { if (e.key === 'mauro.pdv.sales' || e.key === 'mauro-entregas-1.0' || e.key === null) setTimeout(atualiza, 50); });
  setInterval(atualiza, 15000);
  lerVendas(); numerarAgendadas(); W.render(); preencher();
})();
