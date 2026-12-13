/* Animações leves do app (PDV e Entregas).
   É colocado pelo index.html dentro de cada aba, como o tema: não muda nada do funcionamento dos sistemas,
   só a aparência. Some sozinho quando o aparelho pede "reduzir movimento". */
(() => {
  if (window.__mauroAnim) return; window.__mauroAnim = true;
  const W = window, D = document;
  const calm = () => W.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const byId = id => D.getElementById(id);
  const BRL = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});

  /* ---------- estilos (efeito elástico, arremesso, confete, selo de concluído) ---------- */
  const css = D.createElement('style'); css.id = 'mauroAnimCss';
  css.textContent = `
button:not(:disabled):not(.asnav button):not(nav button){transition:background-color .15s,color .15s,border-color .15s,filter .15s,box-shadow .15s,transform .45s cubic-bezier(.34,1.9,.5,1)}
button:active:not(:disabled){transform:scale(.93);transition-duration:.08s}
button.big:active:not(:disabled),button.primary.big:active:not(:disabled){transform:scale(.97)}
.asnav button:active:not(:disabled),nav button:active:not(:disabled){transform:none}
#sTot,#metrics strong,#currentTotal{font-variant-numeric:tabular-nums}
.mflyghost{position:fixed;z-index:9999;pointer-events:none;width:52px;height:52px;border-radius:50%;background:#fff;color:#172187;
  box-shadow:0 8px 22px rgba(23,33,135,.35),0 0 0 3px #f2c200;display:grid;place-items:center;will-change:transform}
.mflyghost svg{width:26px;height:26px}
.mconfetti{position:fixed;inset:0;pointer-events:none;z-index:9998;overflow:hidden}
.mconfetti i{position:fixed;width:9px;height:14px;border-radius:2px}
.okicon.mparty{animation:mokpop .7s cubic-bezier(.34,1.7,.5,1) both;position:relative}
.okicon.mparty::after{content:"";position:absolute;inset:0;border-radius:50%;border:3px solid currentColor;animation:mokring .9s .15s ease-out both}
.okicon.mparty svg{animation:mokcheck .45s .25s cubic-bezier(.34,1.7,.5,1) both}
@keyframes mokpop{0%{transform:scale(.3);opacity:0}100%{transform:none;opacity:1}}
@keyframes mokring{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.9);opacity:0}}
@keyframes mokcheck{0%{transform:scale(0) rotate(-25deg)}100%{transform:none}}
/* exagero: o item novo entra com um pulo maior */
.citem.new{animation:mexag .6s cubic-bezier(.34,1.7,.5,1)}
.row.new{animation:mexag .6s cubic-bezier(.34,1.7,.5,1),glow 1.4s ease-out}
@keyframes mexag{0%{opacity:0;transform:translateY(-14px) scale(.9)}55%{opacity:1;transform:translateY(2px) scale(1.03,.97)}100%{transform:none}}
/* Von Restorff: o botão principal tem um brilho que passa de tempos em tempos */
#finBtn:not(:disabled),#submitBtn:not(:disabled){position:relative;overflow:hidden}
#finBtn:not(:disabled)::after,#submitBtn:not(:disabled)::after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:30%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.5),transparent);animation:mshine 4s 1.2s ease-in-out infinite;pointer-events:none}
@keyframes mshine{0%{left:-40%}55%,100%{left:120%}}
/* Lei de Fitts: no toque (tablet/celular) os botões pequenos ficam maiores */
@media (pointer:coarse){.step button{min-width:44px;min-height:44px}button.mini{min-height:40px}}
/* limite de Doherty: barrinha no topo quando algo demora mais de 0,4 s */
#mdbar{position:fixed;top:0;left:0;right:0;height:3px;z-index:9999;pointer-events:none;opacity:0;background:linear-gradient(90deg,#f2c200,#172187,#f2c200) 0 0/200% 100%;transition:opacity .2s}
#mdbar.on{opacity:1;animation:mdbar 1s linear infinite}
@keyframes mdbar{to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){button:not(:disabled),button:active:not(:disabled){transition:none;transform:none}#finBtn::after,#submitBtn::after{display:none}}
`;
  D.head.appendChild(css);

  /* ---------- cegueira à mudança: o que mudou pisca de leve ---------- */
  function flash(el) {
    if (!el || calm()) return;
    el.animate([{backgroundColor:'rgba(242,194,0,.5)', borderRadius:'6px'}, {backgroundColor:'rgba(242,194,0,0)', borderRadius:'6px'}], {duration:900, easing:'ease-out'});
  }
  /* ---------- movimento interrompível: no primeiro toque/tecla as entradas terminam na hora ---------- */
  const live = new Set();
  const finishAll = () => { for (const a of live) { try { a.finish(); } catch (e) {} } live.clear(); };
  for (const ev of ['pointerdown', 'wheel', 'touchmove', 'keydown']) addEventListener(ev, finishAll, {passive:true, capture:true});
  /* ---------- noção de origem: as janelas nascem de onde a pessoa clicou ---------- */
  let tap = null;
  addEventListener('pointerdown', e => { tap = {x:e.clientX, y:e.clientY, at:Date.now()}; }, {capture:true, passive:true});
  addEventListener('keydown', () => { tap = {x:null, at:Date.now()}; }, {capture:true, passive:true});
  const sm0 = W.HTMLDialogElement && HTMLDialogElement.prototype.showModal;
  if (sm0) HTMLDialogElement.prototype.showModal = function () {
    const r = sm0.apply(this, arguments);
    if (!calm() && tap && tap.x !== null && Date.now() - tap.at < 1500) {
      const b = this.getBoundingClientRect(), o = (tap.x - b.left) + 'px ' + (tap.y - b.top) + 'px';
      this.animate([{transformOrigin:o, transform:'scale(.35)', opacity:0}, {transformOrigin:o, transform:'none', opacity:1}], {duration:300, easing:'cubic-bezier(.2,.9,.3,1.05)'});
    }
    return r;
  };
  /* ---------- limite de Doherty: se algo pedido pela pessoa passar de 0,4 s, mostra a barrinha ---------- */
  if (W.fetch) {
    let pend = 0, bt = 0; const f0 = W.fetch;
    const bar = () => byId('mdbar') || D.body.appendChild(Object.assign(D.createElement('div'), {id:'mdbar'}));
    W.fetch = function () {
      const pr = f0.apply(this, arguments);
      if (!(tap && Date.now() - tap.at < 2000)) return pr;
      pend++; clearTimeout(bt); bt = setTimeout(() => { if (pend > 0 && !calm()) bar().className = 'on'; }, 400);
      const end = () => { if (--pend <= 0) { pend = 0; clearTimeout(bt); const b = byId('mdbar'); if (b) b.className = ''; } };
      pr.then(end, end); return pr;
    };
  }

  /* ---------- números rolando ---------- */
  const runs = new WeakMap();
  const parse = s => { const m = String(s).match(/-?[\d.]+(,\d+)?/); return m ? Number(m[0].replace(/\./g, '').replace(',', '.')) : NaN; };
  function roll(el, from, to, fmt) {
    if (!el) return;
    cancelAnimationFrame(runs.get(el));
    if (calm() || !Number.isFinite(from) || !Number.isFinite(to) || from === to) return;
    flash(el);
    const t0 = performance.now(), dur = 520, final = el.textContent;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = k < 1 ? fmt(from + (to - from) * e) : final;
      if (k < 1) runs.set(el, requestAnimationFrame(step));
    };
    runs.set(el, requestAnimationFrame(step));
  }
  /* troca só o número dentro de um texto ("Total do fechamento · R$ 30,00") */
  function rollText(el, oldText) {
    const nt = el.textContent; if (oldText === nt) return;
    const a = parse(oldText), b = parse(nt); if (!Number.isFinite(a) || !Number.isFinite(b)) return;
    const money = /R\$/.test(nt), m = nt.match(/R\$\s?-?[\d.]+(,\d+)?|-?[\d.]+(,\d+)?/); if (!m) return;
    const pre = nt.slice(0, m.index), pos = nt.slice(m.index + m[0].length);
    roll(el, a, b, v => pre + (money ? BRL.format(Math.round(v * 100) / 100) : String(Math.round(v))) + pos);
  }

  /* ---------- entrada em sequência (só quando troca de tela) ---------- */
  function stagger(root, sel) {
    if (!root || calm()) return;
    const all = [...root.querySelectorAll(sel)].filter(el => el.offsetParent && el.getBoundingClientRect().top < innerHeight);
    const top = all.filter(el => !all.some(o => o !== el && o.contains(el))).slice(0, 14);
    top.forEach((el, i) => live.add(el.animate([{opacity:0, transform:'translateY(14px) scale(.985)'}, {opacity:1, transform:'none'}],
      {duration:360, delay:i * 40, easing:'cubic-bezier(.2,.8,.2,1)', fill:'backwards'})));
  }

  /* ---------- arremesso: um selinho voa até o carrinho / a lista ---------- */
  const CART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.4a1.5 1.5 0 0 0 1.5 1.1h8.8a1.5 1.5 0 0 0 1.5-1.2L21 8H6"/></svg>';
  const MOTO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M8.5 17h7l-3-7h-3M15 6h2.5l1 4"/></svg>';
  function fly(fromEl, toEl, icon) {
    if (!fromEl || !toEl || calm()) return;
    const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const g = D.createElement('div'); g.className = 'mflyghost'; g.setAttribute('aria-hidden', 'true'); g.innerHTML = icon || CART;
    const x0 = a.left + Math.min(a.width / 2, 60) - 26, y0 = a.top + a.height / 2 - 26, x1 = b.left + b.width / 2 - 26, y1 = b.top + Math.min(b.height / 2, 30) - 26;
    Object.assign(g.style, {left:x0 + 'px', top:y0 + 'px'}); D.body.appendChild(g);
    const dx = x1 - x0, dy = y1 - y0, lift = Math.min(120, Math.abs(dx) * .3 + 50);
    const an = g.animate([
      {transform:'translate(0,0) scale(.9)', opacity:1},
      {transform:'translate(' + (-dx * .04) + 'px,8px) scale(1.1,.85)', opacity:1, offset:.16, easing:'cubic-bezier(.3,0,.4,1)'},
      {transform:'translate(' + dx * .5 + 'px,' + (Math.min(0, dy) * .5 - lift) + 'px) scale(.8,1.05) rotate(-10deg)', opacity:1, offset:.55},
      {transform:'translate(' + dx + 'px,' + dy + 'px) scale(.3) rotate(8deg)', opacity:.5}
    ], {duration:720, easing:'cubic-bezier(.45,.05,.4,1)'});
    an.onfinish = an.oncancel = () => { g.remove(); toEl.animate([{transform:'scale(1)'}, {transform:'scale(1.06,.92)'}, {transform:'scale(.97,1.04)'}, {transform:'scale(1)'}], {duration:440, easing:'ease-out'}); };
  }

  /* ---------- regra do pico e do fim: confete ---------- */
  function party(anchor, host) {
    if (calm()) return;
    const icon = anchor && anchor.classList && anchor.classList.contains('okicon') ? anchor : null;
    if (icon) { icon.classList.remove('mparty'); void icon.offsetWidth; icon.classList.add('mparty'); }
    const r = anchor ? anchor.getBoundingClientRect() : {left:innerWidth / 2, top:innerHeight / 3, width:0, height:0};
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const layer = D.createElement('div'); layer.className = 'mconfetti'; layer.setAttribute('aria-hidden', 'true');
    const cores = ['#172187', '#f2c200', '#2bb673', '#ff7a59', '#5b6cff'];
    for (let i = 0; i < 34; i++) {
      const p = D.createElement('i'), ang = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 170;
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 50, rot = Math.random() * 720 - 360;
      p.style.background = cores[i % cores.length]; p.style.left = cx + 'px'; p.style.top = cy + 'px'; if (i % 3 === 0) p.style.borderRadius = '50%';
      layer.appendChild(p);
      p.animate([
        {transform:'translate(-50%,-50%) scale(.5)', opacity:1, easing:'cubic-bezier(.15,.75,.3,1)'},
        {transform:'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) rotate(' + rot * .5 + 'deg)', opacity:1, offset:.35, easing:'ease-in'},
        {transform:'translate(calc(-50% + ' + dx * 1.2 + 'px),calc(-50% + ' + (dy + 260) + 'px)) rotate(' + rot + 'deg) scale(.9)', opacity:1, offset:.85},
        {transform:'translate(calc(-50% + ' + dx * 1.25 + 'px),calc(-50% + ' + (dy + 310) + 'px)) rotate(' + rot * 1.1 + 'deg) scale(.9)', opacity:0}
      ], {duration:1900 + Math.random() * 600, delay:100 + Math.random() * 120, fill:'backwards'});
    }
    (host || D.body).appendChild(layer);
    setTimeout(() => layer.remove(), 3000);
  }

  const wrap = (name, fn) => { const o = W[name]; if (typeof o !== 'function') return false; W[name] = function () { return fn.call(this, o, arguments); }; return true; };

  /* =================== PDV =================== */
  if (typeof W.finishSale === 'function' && typeof W.showTab === 'function') {
    let lastTab = null, prevTot = null;
    wrap('showTab', function (o, a) {
      const r = o.apply(this, a), t = a[0];
      if (t !== lastTab) { lastTab = t; stagger(byId('tab-' + t), '.card, .ovcard, .qact, .metric, .kpi, .wkres'); }
      return r;
    });
    wrap('totals', function (o, a) {
      const el = byId('sTot'), old = el ? el.textContent : '';
      const r = o.apply(this, a);
      if (el && old && prevTot !== null) rollText(el, old);
      prevTot = el ? el.textContent : null;
      return r;
    });
    /* de onde o produto "sai": a linha clicada da busca, ou a própria caixa de busca (leitor de código) */
    let src = null, srcAt = 0;
    D.addEventListener('click', e => { const s = e.target.closest('#sug button, [data-pa2], .pickrow') || e.target.closest('#sug > div'); if (s) { src = s.getBoundingClientRect(); srcAt = Date.now(); } }, true);
    const flyIn = () => {
      const to = byId('sTot') || byId('citems'); if (!to) return;
      let from = null;
      if (src && Date.now() - srcAt < 1500) { const rect = src; from = {getBoundingClientRect: () => rect}; }
      else from = byId('busca');
      src = null; fly(from, to, CART);
    };
    wrap('addCart', function (o, a) { const r = o.apply(this, a); flyIn(); return r; });
    wrap('addGranel', function (o, a) { const r = o.apply(this, a); flyIn(); return r; });
    wrap('showDone', function (o, a) {
      const r = o.apply(this, a);
      if (!a[1]) { const dlg = byId('dlg'); setTimeout(() => party(dlg && dlg.querySelector('.okicon'), dlg), 30); }
      return r;
    });
    lastTab = typeof curTab !== 'undefined' ? curTab : null; // eslint-disable-line no-undef
    if (lastTab) stagger(byId('tab-' + lastTab), '.card, .ovcard, .qact, .metric, .kpi, .wkres');
  }

  /* =================== ENTREGAS =================== */
  if (typeof W.register === 'function' && byId('entryForm')) {
    let lastPage = null, sent = 0;
    wrap('render', function (o, a) {
      const r = o.apply(this, a), p = typeof page !== 'undefined' ? page : null; // eslint-disable-line no-undef
      if (p !== lastPage) { lastPage = p; stagger(byId(p), '.card, .metric, .row'); }
      return r;
    });
    wrap('renderHome', function (o, a) {
      const olds = [...D.querySelectorAll('#metrics strong')].map(e => e.textContent), ot = byId('currentTotal') && byId('currentTotal').textContent;
      const r = o.apply(this, a);
      D.querySelectorAll('#metrics strong').forEach((e, i) => { if (olds[i] !== undefined) rollText(e, olds[i]); });
      if (ot) rollText(byId('currentTotal'), ot);
      if (Date.now() - sent < 2000) {
        /* a entrega "voa" do formulário até o contador de entregas lá em cima */
        const row = D.querySelector('#currentRows .row.new'), to = D.querySelector('#metrics .metric');
        if (row && to) { sent = 0; fly(byId('entryForm').querySelector('[type=submit]') || byId('address'), to, MOTO); }
      }
      return r;
    });
    D.addEventListener('submit', e => { if (e.target.id === 'entryForm') sent = Date.now(); }, true);
    D.addEventListener('click', e => { if (e.target.closest('#printAfterBtn')) sent = Date.now(); }, true);
    /* fechar o dia = o "fim" do expediente: confete */
    lastPage = typeof page !== 'undefined' ? page : null; // eslint-disable-line no-undef
    if (lastPage) stagger(byId(lastPage), '.card, .metric, .row');
    wrap('afterClose', function (o, a) { const r = o.apply(this, a); setTimeout(() => party(null, D.querySelector('dialog[open]') || D.body), 80); return r; });
  }
})();
