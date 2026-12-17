// Cartão "Chegou do iFood" dentro da aba Entregas (injetado pelo index.html; entregas.html não muda).
// Mostra os pedidos do iFood que são entrega da loja e preenche o cadastro com um clique.
// A equipe confere a distância e clica em "Cadastrar entrega" como sempre.
(() => {
  if (window.__mauroIfood) return;
  window.__mauroIfood = true;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const brl = c => (c / 100).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  const css = document.createElement('style');
  css.textContent = `
#ifoodCard{border-left:4px solid #ea1d2c}
#ifoodCard .top h2{display:flex;align-items:center;gap:.5rem}
#ifoodCard .tag{background:#ea1d2c;color:#fff;border-radius:1rem;padding:.05rem .55rem;font-size:.8rem;font-weight:800}
.ifrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.4rem .8rem;align-items:center;border-top:1px solid var(--line);padding:.6rem 0}
.ifrow:first-of-type{border-top:0}
.ifrow b{color:var(--ink)}
.ifrow .addr{overflow-wrap:anywhere}
.ifrow .btns{display:flex;gap:.4rem;flex-wrap:wrap;justify-content:flex-end}
.ifrow .pill{display:inline-block;border-radius:1rem;padding:.08rem .5rem;font-size:.78rem;font-weight:700;background:#dff4e8;color:var(--green)}
.ifrow .pill.cash{background:#fff3c7;color:#634600}
.ifrow.usado{opacity:.55}
@media (max-width:620px){.ifrow{grid-template-columns:1fr}.ifrow .btns{justify-content:stretch}.ifrow .btns button{flex:1}}
`;
  document.head.appendChild(css);
  const card = document.createElement('section');
  card.className = 'card'; card.id = 'ifoodCard'; card.hidden = true;
  const form = $('formCard');
  form.parentNode.insertBefore(card, form);
  let pedidos = [];
  function render() {
    const novos = pedidos.filter(p => !p.usado && !p.ignorado);
    card.hidden = !pedidos.some(p => !p.ignorado);
    card.innerHTML = '<div class="top"><h2>Chegou do iFood <span class="tag">' + novos.length + (novos.length === 1 ? ' novo' : ' novos') + '</span></h2>' +
      '<small class="muted">Só pedidos que a loja entrega. Confira a distância e cadastre.</small></div>' +
      pedidos.filter(p => !p.ignorado).map(p => '<div class="ifrow' + (p.usado ? ' usado' : '') + '"><div class="addr"><b>Pedido ' + esc(p.numero) + '</b> · ' + esc(p.cliente) + ' · ' + esc(p.hora) +
        '<br>' + esc(p.endereco) + (p.comp ? ' — ' + esc(p.comp) : '') +
        '<br><small class="muted">' + (p.ref ? 'Ref.: ' + esc(p.ref) + ' · ' : '') + '</small>' +
        (p.pago ? '<span class="pill">Pago no iFood</span>' : '<span class="pill cash">Cobrar ' + brl(p.total) + (p.troco ? ' · troco p/ ' + brl(p.troco) : '') + '</span>') +
        '</div><div class="btns">' + (p.usado ? '<small class="muted">Cadastrada</small>' :
        '<button type="button" class="accent" data-ifuse="' + esc(p.id) + '">Preencher cadastro</button><button type="button" class="ghost mini" data-ifhide="' + esc(p.id) + '">Ignorar</button>') + '</div></div>').join('');
  }
  function setVal(id, v) { const el = $(id); if (!el) return; el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); }
  function preencher(p) {
    $('clearForm')?.click();
    setVal('address', p.endereco);
    setVal('fComp', p.comp || '');
    setVal('fRef', p.ref || '');
    setVal('fPhone', '');
    const on = $('fIfoodOn');
    if (on && p.localizador) { on.checked = true; on.dispatchEvent(new Event('change', {bubbles:true})); setVal('fIfood', p.localizador); }
    setVal('fClient', p.cliente);
    const pay = $('fPay');
    if (pay) { pay.value = p.pago ? 'pago' : 'dinheiro'; pay.dispatchEvent(new Event('change', {bubbles:true})); }
    if (!p.pago) { setVal('fDue', (p.total / 100).toFixed(2).replace('.', ',')); if (p.troco) setVal('fCash', (p.troco / 100).toFixed(2).replace('.', ',')); }
    $('suggestions')?.replaceChildren();
    $('formCard').scrollIntoView({behavior:'smooth', block:'start'});
    $('distance').focus();
  }
  card.addEventListener('click', e => {
    const u = e.target.closest('[data-ifuse]'), h = e.target.closest('[data-ifhide]');
    const p = pedidos.find(x => x.id === (u || h)?.dataset[u ? 'ifuse' : 'ifhide']);
    if (!p) return;
    if (u) { preencher(p); p.usado = true; }
    else p.ignorado = true;
    render();
    marcar(p.id, u ? 'usado' : 'ignorado');
  });
  // Lê os pedidos de hoje na nuvem (precisa estar logado na nuvem das Entregas; sem login o cartão some).
  const logado = () => { try { return typeof syncMeta === 'function' && !!syncMeta().session; } catch { return false; } };
  const dePedido = r => ({id:r.id, numero:r.numero ? '#' + r.numero : '', cliente:r.cliente, hora:new Date(r.criado_em).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}),
    endereco:r.endereco, comp:r.complemento, ref:r.referencia, localizador:/^\d{8}$/.test(r.localizador) ? r.localizador : '', pago:r.pago, total:r.total_cents, troco:r.troco_cents,
    usado:r.status === 'usado', ignorado:r.status === 'ignorado'});
  async function marcar(id, status) {
    if (!logado()) return;
    try { await sbFetch('/rest/v1/ifood_pedidos?id=eq.' + encodeURIComponent(id), {method:'PATCH', body:{status}}); } catch (e) { console.warn(e); }
  }
  let antes = new Set();
  async function buscar() {
    if (!logado() || document.hidden) return;
    try {
      const desde = new Date(); desde.setHours(0, 0, 0, 0);
      const r = await sbFetch('/rest/v1/ifood_pedidos?select=*&status=in.(novo,usado)&criado_em=gte.' + encodeURIComponent(desde.toISOString()) + '&order=criado_em.asc');
      if (!r.ok || !Array.isArray(r.json)) return;
      pedidos = r.json.map(dePedido);
      const novos = pedidos.filter(p => !p.usado && !antes.has(p.id));
      if (antes.size && novos.length && typeof sound === 'function') { try { sound('ok'); } catch {} }
      antes = new Set(pedidos.map(p => p.id));
      render();
    } catch (e) { console.warn(e); }
  }
  buscar();
  setInterval(buscar, 20000);
  document.addEventListener('visibilitychange', buscar);
  window.mauroIfood = {set(list) { pedidos = list; render(); }, buscar};
})();
