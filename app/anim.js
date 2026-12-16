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
  /* =================== MICRO-ANIMAÇÕES (2026-12) =================== */
  const css2 = D.createElement('style'); css2.id = 'mauroAnimCss2';
  css2.textContent = `
/* 1. interruptor que estica */
label.chk>input[type=checkbox]:not(#closeCash),label.check>input[type=checkbox]:not(#closeCash){-webkit-appearance:none;appearance:none;flex:none;position:relative;display:inline-block;width:2.6rem;height:1.5rem;margin:0 .6rem 0 0;padding:0;border:0;border-radius:1rem;background:#cfd5e6;cursor:pointer;transition:background-color .25s;vertical-align:middle}
label.chk>input[type=checkbox]:not(#closeCash)::before,label.check>input[type=checkbox]:not(#closeCash)::before{content:"";position:absolute;top:.2rem;left:.2rem;width:1.1rem;height:1.1rem;border-radius:1rem;background:#fff;box-shadow:0 1px 3px rgba(10,16,64,.3);transition:left .3s cubic-bezier(.5,1.6,.4,.8)}
label.chk>input[type=checkbox]:not(#closeCash):checked,label.check>input[type=checkbox]:not(#closeCash):checked{background:#172187}
label.chk>input[type=checkbox]:not(#closeCash):checked::before,label.check>input[type=checkbox]:not(#closeCash):checked::before{left:1.3rem}
label.chk>input[type=checkbox]:focus-visible,label.check>input[type=checkbox]:focus-visible{outline:3px solid #5872de;outline-offset:2px}
label.chk>input[type=checkbox]:disabled,label.check>input[type=checkbox]:disabled{opacity:.5;cursor:default}
/* 2. segurar para confirmar */
.mholdbtn{position:relative;overflow:hidden;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;touch-action:manipulation}
.mholdbtn>.mholdfill{position:absolute;inset:0;background:rgba(164,38,53,.22);transform-origin:left center;transform:scaleX(0);pointer-events:none;border-radius:inherit}
.mholdtip{position:fixed;z-index:10000;pointer-events:none;padding:.42rem .7rem;border-radius:.6rem;background:#1b2354;color:#fff;font:650 .8rem system-ui,sans-serif;white-space:nowrap;box-shadow:0 6px 18px rgba(10,16,64,.3)}
.mholdtip::after{content:"";position:absolute;left:50%;bottom:-5px;margin-left:-5px;border:5px solid transparent;border-bottom:0;border-top-color:#1b2354}
button.mshake{animation:mshake .4s ease}
@keyframes mshake{20%,60%{transform:translateX(-5px)}40%,80%{transform:translateX(5px)}}
/* 3. ímã */
#finBtn,#submitBtn{transition:background-color .15s,color .15s,border-color .15s,filter .15s,box-shadow .15s,transform .45s cubic-bezier(.34,1.9,.5,1),translate .22s ease-out}
/* 4. destaque do menu que desliza */
.mpill{position:absolute;z-index:0;pointer-events:none}
.asnav button,nav button[data-page],.ovper button{position:relative;z-index:1}
.mslidto{background:transparent!important;box-shadow:none!important;border-color:transparent!important}
.mslidto::before,.mslidto::after{opacity:0!important}
.mslidto svg.i{background:transparent!important;box-shadow:none!important}
/* 8. busca que abre suave */
.scan input{transition:box-shadow .3s,border-color .3s,padding .3s}
.scan svg.i{transition:color .2s,transform .3s}
.scan:focus-within svg.i{color:#172187;transform:translateY(-50%) scale(1.15)}
.scan:focus-within input{box-shadow:0 0 0 4px rgba(241,204,49,.45),0 8px 22px rgba(10,16,64,.14)}
@media (prefers-reduced-motion:reduce){.scan input,.scan svg.i,label.chk>input,label.check>input,label.chk>input::before,label.check>input::before{transition:none!important}}
`;
  D.head.appendChild(css2);

  /* 1. a bolinha do interruptor estica no meio do caminho */
  D.addEventListener('change', e => {
    const i = e.target; if (calm() || !i.matches || !i.matches('label.chk>input[type=checkbox]:not(#closeCash),label.check>input[type=checkbox]:not(#closeCash)')) return;
    try { i.animate(i.checked ? [{width:'1.1rem'}, {width:'1.75rem', offset:.45}, {width:'1.1rem'}] : [{width:'1.1rem', marginLeft:0}, {width:'1.75rem', marginLeft:'-.65rem', offset:.45}, {width:'1.1rem', marginLeft:0}],
      {duration:320, easing:'ease-out', pseudoElement:'::before'}); } catch (err) {}
  });

  /* 2. segurar para confirmar: botões vermelhos (excluir, cancelar, remover) pedem o botão segurado ~1 s.
     Teclado e "reduzir movimento" continuam com a pergunta de sempre. */
  const HOLD = 'button.danger,#clrBtn';
  let pass = 0;
  const conf0 = W.confirm.bind(W);
  W.confirm = m => { if (pass > 0) { pass--; return true; } return conf0(m); };
  const holdTip = (el, txt) => {
    D.querySelectorAll('.mholdtip').forEach(x => x.remove());
    const r = el.getBoundingClientRect(), d = D.createElement('div'); d.className = 'mholdtip'; d.textContent = txt; d.setAttribute('role', 'status'); D.body.appendChild(d);
    const w = d.offsetWidth; d.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; d.style.top = Math.max(4, r.top - d.offsetHeight - 9) + 'px';
    d.animate([{opacity:0, transform:'translateY(6px) scale(.9)'}, {opacity:1, transform:'none'}], {duration:220, easing:'cubic-bezier(.2,.9,.3,1.2)'});
    setTimeout(() => { d.animate([{opacity:1}, {opacity:0}], {duration:250}).onfinish = () => d.remove(); }, 1700);
  };
  const holdTxt = b => /limpar/i.test(b.textContent) || b.id === 'clrBtn' ? 'Segure para limpar' : /cancelar/i.test(b.textContent) ? 'Segure para cancelar' : /encerrar/i.test(b.textContent) ? 'Segure para encerrar' : /remover/i.test(b.textContent) ? 'Segure para remover' : 'Segure para apagar';
  D.addEventListener('pointerdown', e => {
    D.querySelectorAll('.mholdtip').forEach(x => x.remove());
    const b = e.target.closest && e.target.closest(HOLD); if (!b || calm() || e.button || b.disabled) return;
    b.classList.add('mholdbtn');
    const f = b.querySelector(':scope>.mholdfill') || b.appendChild(Object.assign(D.createElement('span'), {className:'mholdfill'}));
    const an = f.animate([{transform:'scaleX(0)'}, {transform:'scaleX(1)'}], {duration:900, easing:'cubic-bezier(.4,0,.6,1)', fill:'forwards'});
    const stop = () => { for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.removeEventListener(ev, stop); if (an.playState === 'running') an.playbackRate = -4; };
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
    an.onfinish = () => {
      if (an.playbackRate < 0) { f.remove(); return; }
      stop(); b.__held = Date.now(); if (navigator.vibrate) navigator.vibrate(18);
      b.animate([{transform:'scale(1)'}, {transform:'scale(1.08)'}, {transform:'scale(1)'}], {duration:260, easing:'ease-out'});
      setTimeout(() => f.remove(), 200);
      pass = 1; b.__go = true; try { b.click(); } finally { pass = 0; b.__go = false; }
    };
  }, true);
  D.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('.mholdbtn')) e.preventDefault(); }, true);
  D.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest(HOLD); if (!b || calm() || b.__go || e.detail === 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (Date.now() - (b.__held || 0) < 2500) { b.__held = 0; return; }
    b.classList.remove('mshake'); void b.offsetWidth; b.classList.add('mshake'); holdTip(b, holdTxt(b));
  }, true);

  /* 3. botão ímã (só com mouse): Finalizar venda e Cadastrar entrega "puxam" o cursor */
  const fine = W.matchMedia('(hover:hover) and (pointer:fine)');
  const MAG = '#finBtn,#submitBtn';
  let mx = 0, my = 0, mRaf = 0; const pulled = new Set();
  const magnet = () => {
    mRaf = 0;
    for (const el of D.querySelectorAll(MAG)) {
      if (el.disabled || !el.offsetParent) continue;
      const r = el.getBoundingClientRect(), dx = mx - (r.left + r.width / 2), dy = my - (r.top + r.height / 2), reach = Math.max(r.width, r.height) / 2 + 46, d = Math.hypot(dx, dy);
      if (d < reach && !calm()) { const k = (1 - d / reach) * .35, lim = 9; el.style.translate = Math.max(-lim, Math.min(lim, dx * k)).toFixed(1) + 'px ' + Math.max(-lim, Math.min(lim, dy * k)).toFixed(1) + 'px'; pulled.add(el); }
      else if (pulled.has(el)) { el.style.translate = ''; pulled.delete(el); }
    }
  };
  D.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || !fine.matches) return; mx = e.clientX; my = e.clientY; if (!mRaf) mRaf = requestAnimationFrame(magnet); }, {passive:true});
  D.addEventListener('scroll', () => { for (const el of pulled) el.style.translate = ''; pulled.clear(); }, {passive:true, capture:true});

  /* 4. o destaque do menu desliza (e estica) do item antigo até o novo, em vez de pular */
  const NAVS = [['.asnav', 'button', b => b.hasAttribute('aria-current')], ['nav', 'button[data-page]', b => b.hasAttribute('aria-current')], ['.ovper', 'button', b => b.getAttribute('aria-pressed') === 'true']];
  let before = null;
  D.addEventListener('click', e => {
    before = null; if (calm() || !e.target.closest) return;
    for (const [cs, is, on] of NAVS) {
      const it = e.target.closest(cs + ' ' + is); if (!it) continue;
      const nav = it.closest(cs), old = [...nav.querySelectorAll(is)].find(on);
      if (old && old !== it) before = {cs, is, on, rect:old.getBoundingClientRect()};
      return;
    }
  }, true);
  W.addEventListener('click', () => {
    const b = before; before = null; if (!b) return;
    const nav = D.querySelector(b.cs + ':not([hidden])'), now = nav && [...nav.querySelectorAll(b.is)].find(b.on);
    if (!now || !nav.offsetParent) return;
    const nr = nav.getBoundingClientRect(), A0 = b.rect, B0 = now.getBoundingClientRect();
    if (!A0.width || !B0.width || (Math.abs(A0.left - B0.left) < 1 && Math.abs(A0.top - B0.top) < 1)) return;
    const cs = getComputedStyle(now), bg = cs.backgroundColor;
    if (!bg || bg === 'rgba(0, 0, 0, 0)') return;
    const pos = r => ({left:r.left - nr.left - nav.clientLeft + nav.scrollLeft, top:r.top - nr.top - nav.clientTop + nav.scrollTop, width:r.width, height:r.height});
    const A = pos(A0), B = pos(B0), M = {left:Math.min(A.left, B.left), top:Math.min(A.top, B.top)};
    M.width = Math.max(A.left + A.width, B.left + B.width) - M.left; M.height = Math.max(A.top + A.height, B.top + B.height) - M.top;
    const px = o => ({left:o.left + 'px', top:o.top + 'px', width:o.width + 'px', height:o.height + 'px'});
    nav.querySelectorAll(':scope>.mpill').forEach(x => x.remove());
    const pill = D.createElement('div'); pill.className = 'mpill';
    Object.assign(pill.style, px(B), {background:bg, borderRadius:cs.borderRadius, boxShadow:cs.boxShadow});
    if (getComputedStyle(nav).position === 'static') nav.style.position = 'relative';
    nav.prepend(pill); now.classList.add('mslidto');
    const an = pill.animate([px(A), Object.assign(px(M), {offset:.45}), px(B)], {duration:420, easing:'cubic-bezier(.3,.7,.3,1)'});
    an.onfinish = an.oncancel = () => { pill.remove(); nav.querySelectorAll('.mslidto').forEach(x => x.classList.remove('mslidto')); };
  });
})();
