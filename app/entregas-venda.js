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
.row.off .evnum{background:#9aa0b8}.evnum.evagd{background:#fff;color:#172187;border:1.5px solid #172187}
#agdRows .row.evtarde,#agdRows .row.evlogo{margin:.35rem -.75rem 0;padding:.55rem .75rem;border-top:0;border-radius:.7rem}
#agdRows .row.evtarde{background:#fdeceb}#agdRows .row.evlogo{background:#fff9dc}#agdRows .badge.evlate{background:#fbd5d5;color:#a1222f}
#agdRows .row.evtarde+.row,#agdRows .row.evlogo+.row{border-top:0}
#agdRows .row .x{flex-wrap:wrap;row-gap:.35rem}#agdRows .row .x .evquebra{flex-basis:100%;height:0}@media(max-width:540px){#agdRows .row .x .evquebra{display:none}}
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
  /* lista das agendadas no mesmo padrão das linhas do fechamento (23/12, dono: "fora de ordem e padrão"): número e endereço,
     cliente/motoboy, venda do PDV; hora, km e frete nas mesmas colunas; aviso "Atrasada"/"Em X min" na coluna do frete. */
  if (typeof W.renderScheduled === 'function') W.renderScheduled = (o => function () {
    const r = o.apply(this, arguments); // mantém o cartão, o aviso do topo e os horários
    try {
      const list = agdSorted(state);
      if (list.length) $('agdRows').innerHTML = rowHead + list.map(d => {
        const mins = agdMinutes(d), late = mins < 0, soon = !late && mins <= 30, s = vendaDe(d), fr = freight(d);
        const info = [d.client ? esc(d.client) : '', d.ifood ? 'iFood ID ' + fmtIfood(d.ifood) : '', d.moto ? 'Motoboy: ' + esc(d.moto) : ''].filter(Boolean).join(' · ');
        const aviso = late ? '<b class="badge evlate">Atrasada</b>' : soon ? '<b class="badge">Em ' + mins + ' min</b>' : '';
        return '<div class="row evagdrow' + (late ? ' evtarde' : soon ? ' evlogo' : '') + '"><span class="a address">' +
          (d.agdN ? '<b class="evnum" title="Número da entrega agendada (no PDV: A' + d.agdN + ')">' + nA(d.agdN) + '</b>' : '') + esc(d.address) +
          (info ? '<br><small class="muted">' + info + '</small>' : '') + (s ? '<br>' + tagVenda(s) : '') + '</span>' +
          '<span class="t muted">' + dateText(d.date).slice(0, 5) + '<br>' + d.time + '</span><span class="k">' + (d.meters === null ? '—' : km(d.meters)) + '</span>' +
          '<span class="c">' + (fr === null ? '' : '<strong>' + money(fr) + '</strong>') + (aviso ? (fr === null ? '' : '<br>') + aviso : '') + '</span><span class="x">' +
          button('agdRelease', d.id, 'Liberar agora', 'mini accent') + '<i class="evquebra"></i>' + button('notinha', d.id, 'Notinha', 'mini') + button('edit', d.id, 'Editar', 'mini') + button('agdCancel', d.id, 'Cancelar', 'mini danger') + '</span></div>';
      }).join('');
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
  /* Gestão → "Lucro das entregas": taxa recebida nas vendas do PDV x frete pago ao motoboy, no período escolhido (Hoje/Semana/Mês).
     iFood à parte (a taxa fica com a plataforma). Entregas sem distância ainda não entram (o frete delas não existe). */
  const cssR = D.createElement('style');
  cssR.textContent = `.lr .mx{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin:.6rem 0 1rem}
.lr .mx div{border:1px solid #e3e6f3;border-radius:12px;padding:.6rem .8rem;background:#fff}.lr .mx small{display:block;color:#666;font-size:.8rem}.lr .mx b{font-size:1.35rem}
.lr .mx .ok{background:#e7f6ec;border-color:#9fd8b3}.lr .mx .ok b{color:#17663a}.lr .mx .bad{background:#fdecee;border-color:#f2b8c0}.lr .mx .bad b{color:#a1222f}
.lr .tw{overflow-x:auto}.lr table{width:100%;border-collapse:collapse;font-size:.9rem;margin-top:.3rem}
.lr th,.lr td{padding:.45rem .4rem;border-bottom:1px solid #eee;text-align:right;white-space:nowrap}.lr th:first-child,.lr td:first-child{text-align:left;white-space:normal}
.lr th{font-size:.78rem;color:#666;font-weight:600}.lr .g{color:#17663a;font-weight:700}.lr .r{color:#a1222f;font-weight:700}.lr small.m{color:#666}
.lr h3{margin:1.1rem 0 .2rem;font-size:1rem}.lr .evnum{font-size:.8em}
.lr .tip{background:#fff8ec;border:1px solid #f0c060;border-radius:10px;padding:.55rem .75rem;margin-top:.9rem;font-size:.9rem}`;
  D.head.appendChild(cssR);
  const sinal = c => (c > 0 ? '+ ' : c < 0 ? '− ' : '') + money(Math.abs(c));
  const cor = c => c > 0 ? 'g' : c < 0 ? 'r' : '';
  function lucroHTML() {
    const period = $('managePeriod').value, hoje = today(), ini = periodStart(hoje, period);
    const nomeP = {today:'hoje', week:'esta semana', month:'este mês'}[period] || '';
    const todas = [...state.current, ...state.closings.flatMap(g => g.deliveries)].filter(d => !d.cancelled && d.date >= ini && d.date <= hoje);
    const feitas = todas.filter(d => d.meters !== null), pend = todas.length - feitas.length;
    const g = {pdv:{n:0, tx:0, fr:0}, ifood:{n:0, fr:0}, sem:{n:0, fr:0}}, perdas = [], taxas = new Map();
    for (const d of feitas) {
      const fr = freight(d), s = vendaDe(d), v = s && !s.cancelada ? s : null;
      if (d.ifood || (v && v.pag === 'iFood')) { g.ifood.n++; g.ifood.fr += fr; continue; }
      if (!v) { g.sem.n++; g.sem.fr += fr; continue; }
      const tx = Math.round((Number(v.taxaEnt) || 0) * 100);
      g.pdv.n++; g.pdv.tx += tx; g.pdv.fr += fr;
      if (tx) taxas.set(tx, (taxas.get(tx) || 0) + 1);
      if (tx < fr) perdas.push({d, tx, fr});
    }
    const frT = g.pdv.fr + g.ifood.fr + g.sem.fr, res = g.pdv.tx - frT;
    if (!todas.length) return '<h2>Lucro das entregas · ' + nomeP + '</h2>' + empty('Nenhuma entrega no período.');
    const linha = (nome, x, tx) => '<tr><td>' + nome + '</td><td>' + x.n + '</td><td>' + (tx === null ? '—' : money(tx)) + '</td><td>' + money(x.fr) + '</td><td class="' + cor((tx || 0) - x.fr) + '">' + sinal((tx || 0) - x.fr) + '</td></tr>';
    perdas.sort((a, b) => (a.tx - a.fr) - (b.tx - b.fr));
    const dia = d => { const w = new Date(d.date + 'T12:00:00').toLocaleDateString('pt-BR', {weekday:'short'}).replace('.', ''); return w + ' ' + dateText(d.date).slice(0, 5); };
    const numero = d => (d.seq ? '<b class="evnum">' + n3(d.seq) + '</b>' : '') + (d.agdN ? '<b class="evnum evagd">' + nA(d.agdN) + '</b>' : '');
    /* dica: a taxa mais usada cobre até quantos km com a tarifa do motoboy ativo */
    const mt = typeof activeMotoOf === 'function' ? activeMotoOf(state) : null, rate = (mt && mt.rate) || state.rate;
    const comum = [...taxas].sort((a, b) => b[1] - a[1])[0];
    const dica = comum && rate ? '<div class="tip">💡 Com a tarifa do motoboy de ' + money(rate) + '/km, uma taxa de <b>' + money(comum[0]) + '</b> cobre entregas até <b>' +
      (comum[0] / rate).toLocaleString('pt-BR', {maximumFractionDigits:1}) + ' km</b>. Acima disso a loja paga a diferença.</div>' : '';
    return '<h2>Lucro das entregas · ' + nomeP + '</h2>' +
      '<div class="mx"><div><small>Taxa recebida (vendas do PDV)</small><b>' + money(g.pdv.tx) + '</b></div><div><small>Pago ao motoboy (frete)</small><b>' + money(frT) + '</b></div>' +
      '<div class="' + (res >= 0 ? 'ok' : 'bad') + '"><small>Resultado das entregas</small><b>' + sinal(res) + '</b></div><div><small>Entregas</small><b>' + feitas.length + '</b></div></div>' +
      '<div class="tw"><table><thead><tr><th>Tipo de entrega</th><th>Qtde</th><th>Taxa recebida</th><th>Pago ao motoboy</th><th>Resultado</th></tr></thead><tbody>' +
      linha('Com venda no PDV', g.pdv, g.pdv.tx) + linha('iFood <small class="m">(taxa fica com a plataforma)</small>', g.ifood, null) +
      linha('Sem venda ligada <small class="m">(não marcou "É entrega" no PDV)</small>', g.sem, null) + '</tbody></table></div>' +
      (perdas.length ? '<h3>Entregas que deram prejuízo</h3><div class="tw"><table><thead><tr><th>Entrega</th><th>Km</th><th>Taxa</th><th>Frete</th><th>Resultado</th></tr></thead><tbody>' +
        perdas.slice(0, 15).map(x => '<tr><td>' + numero(x.d) + esc(x.d.address) + ' <small class="m">· ' + dia(x.d) + '</small></td><td>' + km(x.d.meters) + '</td><td>' + money(x.tx) + '</td><td>' + money(x.fr) +
          '</td><td class="r">' + sinal(x.tx - x.fr) + '</td></tr>').join('') + '</tbody></table></div>' + (perdas.length > 15 ? '<p class="hint">E mais ' + (perdas.length - 15) + '.</p>' : '') : '') +
      dica + (pend ? '<p class="hint">' + pend + (pend === 1 ? ' entrega sem distância ainda não entra' : ' entregas sem distância ainda não entram') + ' na conta.</p>' : '');
  }
  if (typeof W.renderManage === 'function') {
    W.renderManage = (o => function () {
      const r = o.apply(this, arguments);
      try {
        let c = $('lucroCard');
        if (!c) { c = D.createElement('section'); c.className = 'card lr'; c.id = 'lucroCard'; $('manageMetrics').after(c); }
        c.innerHTML = lucroHTML();
      } catch (e) { console.warn(e); }
      return r;
    })(W.renderManage);
    $('managePeriod').onchange = W.renderManage;
  }
  /* Notinha automática das agendadas (22/12): no computador da impressora (PDV → Configurações → Impressão da notinha →
     "Este é o computador da impressora", localStorage mauro.impressao modo 'estacao'), a notinha da entrega agendada sai
     sozinha quando chega o horário marcado (dono escolheu), se ela ainda está nas agendadas (ninguém liberou antes). Antes de imprimir, a entrega é marcada (impAuto) e isso vai pela nuvem: não sai repetida. */
  const ANTES = 0; // minutos antes do horário marcado
  const ehEstacao = () => { try { return JSON.parse(localStorage.getItem('mauro.impressao') || '{}').modo === 'estacao'; } catch (e) { return false; } };
  function imprimeAgendadas() {
    if (!ehEstacao() || typeof agdMinutes !== 'function') return false;
    const d = agdSorted(state).find(x => !x.cancelled && !x.impAuto && x.date <= today() && agdMinutes(x) <= ANTES);
    if (!d) return false;
    try { save(data => { const x = (data.scheduled || []).find(y => y.id === d.id); if (x) x.impAuto = Date.now(); }); } catch (e) { console.warn(e); return false; }
    try { printNote(d.id); feedback('Notinha da entrega agendada ' + (d.agdN ? nA(d.agdN) + ' ' : '') + '(' + d.address + ') impressa automaticamente.'); } catch (e) { console.warn(e); }
    return true;
  }
  W.mauroAgendaImprime = imprimeAgendadas;
  setInterval(() => { if (!D.hidden || ehEstacao()) imprimeAgendadas(); }, 15000);
  /* eslint-enable no-undef */

  const atualiza = () => { const mudou = lerVendas(); numerarAgendadas(); preencher(); if (mudou) W.render(); };
  addEventListener('storage', e => { if (e.key === 'mauro.pdv.sales' || e.key === 'mauro-entregas-1.0' || e.key === null) setTimeout(atualiza, 50); });
  setInterval(atualiza, 15000);
  lerVendas(); numerarAgendadas(); W.render(); preencher();
})();
