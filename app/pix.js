/* QR code do Pix no PDV (18/12/2026). Injetado pelo index.html depois do qrcode.js; o pdv.html continua intocado.
   Quando a forma de pagamento é Pix (ou Dividido com parte em Pix), aparece o botão "Mostrar QR code do Pix".
   Ele abre a tela cheia com o QR code no padrão do Banco Central (BR Code / Pix copia e cola), com a chave da loja
   e o valor exato da venda. Tudo é calculado no próprio aparelho: funciona sem internet.
   Sem o Pix automático, o PDV não sabe se o Pix caiu: a pessoa do caixa confere no app do banco e depois finaliza a venda.
   Com o Pix automático do Itaú ligado (painel da loja) e a Nuvem do PDV logada, o QR é uma cobrança do Itaú com o valor
   da venda e a tela confirma sozinha (função "pix", ações pdv_criar/pdv_conferir, migration 018) e finaliza a venda.
   Chave, nome e cidade ficam neste aparelho em localStorage "mauro.pixqr" (padrão: CNPJ da loja). */
(() => {
  if (window.__mauroPix) return; window.__mauroPix = true;
  const W = window, D = document, byId = id => D.getElementById(id);
  const PADRAO = {chave:'46731696000127', nome:'MAURO RACOES', cidade:'CAMPINA GRANDE'};
  const KEY = 'mauro.pixqr';
  const ler = () => { try { return Object.assign({}, PADRAO, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return {...PADRAO}; } };
  const BRL = v => (Number(v) || 0).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);

  /* ---------- BR Code (manual do Pix, BC) ---------- */
  const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .,\-\/]/g, ' ').replace(/\s+/g, ' ').trim();
  const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
  function crc16(s) {
    let c = 0xFFFF;
    for (let i = 0; i < s.length; i++) {
      c ^= s.charCodeAt(i) << 8;
      for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF;
    }
    return c.toString(16).toUpperCase().padStart(4, '0');
  }
  /* deixa a chave no formato que o Pix aceita */
  function normChave(k) {
    k = String(k || '').trim();
    if (/@/.test(k)) return k.toLowerCase();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return k.toLowerCase();
    if (/^\+/.test(k)) return '+' + k.replace(/\D/g, '');
    const d = k.replace(/\D/g, '');
    if (/^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$/.test(k) && /[()\s-]/.test(k) && d.length >= 10 && d.length <= 11 && !/^\d{3}\.\d{3}/.test(k)) return '+55' + d;
    return d || k;
  }
  function chaveTxt(k) {
    if (/^\d{14}$/.test(k)) return 'CNPJ ' + k.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    if (/^\d{11}$/.test(k)) return 'CPF ' + k.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    if (/^\+55\d{10,11}$/.test(k)) return 'Celular ' + k.replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
    if (/@/.test(k)) return 'E-mail ' + k;
    return 'Chave ' + k;
  }
  function brcode(valor, c) {
    const conta = campo('00', 'br.gov.bcb.pix') + campo('01', normChave(c.chave));
    const p = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986') +
      (valor > 0 ? campo('54', valor.toFixed(2)) : '') + campo('58', 'BR') +
      campo('59', semAcento(c.nome).toUpperCase().slice(0, 25) || 'LOJA') + campo('60', semAcento(c.cidade).toUpperCase().slice(0, 15) || 'BRASIL') +
      campo('62', campo('05', '***')) + '6304';
    return p + crc16(p);
  }
  W.mauroPixBrcode = brcode;

  function svgQR(txt) {
    const q = qrcode(0, 'M'); q.addData(txt); q.make();
    const n = q.getModuleCount(), m = 3, t = n + m * 2; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + m) + ' ' + (r + m) + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + t + ' ' + t + '" shape-rendering="crispEdges" role="img" aria-label="QR code do Pix"><rect width="' + t + '" height="' + t + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  /* QR da notinha: cada quadradinho ocupa um número inteiro de pontos da impressora térmica (203 dpi, 8 pontos por mm),
     para sair nítido. larg = largura útil em mm (41 na de 58 mm, 65 na de 80 mm). */
  W.mauroPixQrPapel = (txt, larg) => {
    const q = qrcode(0, 'M'); q.addData(txt); q.make();
    const n = q.getModuleCount(), k = Math.max(3, Math.min(8, Math.floor(larg * 8 / n))), mm = n * k / 8; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) { let f = c; while (f < n && q.isDark(r, f)) f++; d += 'M' + c + ' ' + r + 'h' + (f - c) + 'v1h-' + (f - c) + 'z'; c = f; }
    return '<svg viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" style="display:block;margin:0 auto;width:' + mm + 'mm;height:' + mm + 'mm"><path d="' + d + '" fill="#000"/></svg>';
  };

  /* ---------- estilos ---------- */
  const css = D.createElement('style'); css.id = 'mauroPixCss';
  css.textContent = `
#pixQrBtn{width:100%;margin-top:.45rem;display:flex;align-items:center;justify-content:center;gap:.45rem;font-weight:800;min-height:40px;padding:.4rem .7rem;
  background:#fff;color:#0b7a6e;border:2px solid #32bcad;border-radius:12px;cursor:pointer;font-size:.98rem;white-space:nowrap}
#pixQrBtn:hover:not(:disabled){background:#eefaf8}
#pixQrBtn span{overflow:hidden;text-overflow:ellipsis}
#pixQrBtn svg{width:22px;height:22px;flex:none}
#pixTela{position:fixed;inset:0;z-index:9990;background:rgba(10,14,40,.55);display:grid;place-items:center;padding:12px;animation:pxIn .2s ease-out}
#pixTela[hidden]{display:none}
@keyframes pxIn{from{opacity:0}to{opacity:1}}
.pxbox{background:#fff;color:#1b1e2e;border-radius:22px;box-shadow:0 20px 60px rgba(0,0,0,.35);width:min(560px,100%);max-height:100%;overflow:auto;
  padding:clamp(14px,3vh,26px) clamp(16px,3vw,30px);text-align:center;display:flex;flex-direction:column;gap:clamp(6px,1.4vh,12px)}
.pxtop{display:flex;align-items:center;justify-content:center;gap:.5rem;color:#0b7a6e;font-weight:800;font-size:1.05rem;letter-spacing:.02em}
.pxtop svg{width:26px;height:26px}
.pxval{font-size:clamp(2rem,6vh,3rem);font-weight:900;color:#172187;line-height:1.05;font-variant-numeric:tabular-nums}
.pxqr{margin:0 auto;width:min(360px,72vw,48vh);aspect-ratio:1;border:3px solid #32bcad;border-radius:16px;padding:6px;background:#fff}
.pxqr svg{width:100%;height:100%;display:block}
.pxdica{font-size:1.05rem;font-weight:700}
.pxquem{font-size:.92rem;color:#555a70}
.pxquem b{color:#1b1e2e}
.pxaviso{background:#fff6d6;border:1px solid #f2c200;border-radius:12px;padding:.55rem .75rem;font-size:.9rem;color:#5c4800;text-align:left}
.pxbtns{display:grid;grid-template-columns:1fr 1.6fr;gap:.6rem}
.pxbtns button,.pxmini{border-radius:12px;font-weight:800;min-height:48px;font-size:1rem;cursor:pointer;border:2px solid #d5d8e6;background:#fff;color:#172187}
#pixTela .pxbtns .pxok,#pixTela .pxbtns .pxok:hover{background:#172187;border-color:#172187;color:#fff;opacity:1}
#pixTela .pxbtns .pxvolta:hover{background:#fff}
.pxquem .pxk{white-space:nowrap}
@media (pointer:coarse){.pxf9{display:none}}
.pxlinks{display:flex;justify-content:center;gap:0 1rem;flex-wrap:wrap}
.pxlinks button{background:none;border:0;color:#172187;text-decoration:underline;font-weight:700;cursor:pointer;font-size:.9rem;min-height:36px}
.pxlinks .pxprint{display:inline-flex;align-items:center;gap:.35rem}
.pxprint svg{width:18px;height:18px;flex:none}
.pxcfg{display:grid;gap:.5rem;text-align:left}
.pxcfg label{display:grid;gap:.2rem;font-weight:700;font-size:.9rem}
.pxcfg input{border:1.5px solid #cfd3e3;border-radius:10px;padding:.6rem .7rem;font-size:1rem}
.pxcfg .pxchk{display:flex;align-items:center;gap:.55rem;min-height:40px;cursor:pointer}
.pxcfg .pxchk input{width:20px;height:20px;flex:none;margin:0}
.pxauto{display:flex;gap:.6rem;align-items:flex-start;background:#e9f8f5;border:1px solid #32bcad;border-radius:12px;padding:.55rem .75rem;font-size:.92rem;color:#0b5a51;text-align:left}
.pxdot{flex:none;width:12px;height:12px;margin-top:.28rem;border-radius:50%;background:#32bcad;box-shadow:0 0 0 0 rgba(50,188,173,.6);animation:pxpulse 1.6s infinite}
@keyframes pxpulse{70%{box-shadow:0 0 0 10px rgba(50,188,173,0)}100%{box-shadow:0 0 0 0 rgba(50,188,173,0)}}
.pxload{display:grid;place-items:center}
.pxspin{width:56px;height:56px;border-radius:50%;border:6px solid #d7f1ed;border-top-color:#32bcad;animation:pxgira .8s linear infinite}
@keyframes pxgira{to{transform:rotate(360deg)}}
.pxbtns .pxfixo{border-radius:12px;font-weight:800;min-height:48px;font-size:1rem;cursor:pointer;border:2px solid #d5d8e6;background:#fff;color:#172187}
.pxok2{margin:.4rem auto 0;width:96px;height:96px;border-radius:50%;background:#18a35f;color:#fff;display:grid;place-items:center;animation:pxpop .5s cubic-bezier(.34,1.7,.5,1) both}
.pxok2 svg{width:58px;height:58px}
@keyframes pxpop{from{transform:scale(.3);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.pxdot,.pxspin,.pxok2{animation:none}}
.pxwide{width:min(640px,100%)}
.pxrow{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}
@media (max-width:560px){.pxrow{grid-template-columns:1fr}}
.pxg{color:#13804e;font-weight:800}.pxr{color:#b3261e;font-weight:800}
.pxestado{display:flex;gap:.55rem;align-items:center;justify-content:center;border-radius:12px;padding:.55rem .75rem;font-size:.95rem}
.pxestado.pxon{background:#e8f7ee;color:#0f6a3d}.pxestado.pxoff{background:#fdecea;color:#8a1c14}
.pxdot2{width:10px;height:10px;border-radius:50%;background:currentColor;flex:none}
.pxb3{grid-template-columns:1fr 1fr 1.4fr}
.pxbtns .pxsalva,.pxbtns .pxdesl{border-radius:12px;font-weight:800;min-height:48px;font-size:1rem;cursor:pointer;border:2px solid #172187;background:#fff;color:#172187}
.pxcfg input[type=file]{padding:.45rem;font-size:.9rem}
.pxwiz{display:flex;gap:.6rem;align-items:center;text-align:left;width:100%;padding:.7rem .85rem;border-radius:12px;border:2px dashed #32bcad;background:#f2fbf9;color:#0b5a51;cursor:pointer;font-size:.95rem}
.pxwiz svg{width:26px;height:26px;flex:none}
.pxopts{display:grid;gap:.5rem}
.pxopts button{display:grid;gap:.15rem;text-align:left;padding:.7rem .85rem;border-radius:12px;border:2px solid #d5d8e6;background:#fff;color:#1b1e2e;cursor:pointer;font-size:.98rem}
.pxopts button:hover{border-color:#32bcad;background:#f2fbf9}
.pxopts button span{font-size:.88rem;color:#555a70}
.pxpassos{text-align:left;margin:0;padding-left:1.3rem;display:grid;gap:.45rem;font-size:.95rem}
.pxcfg textarea{border:1.5px solid #cfd3e3;border-radius:10px;padding:.5rem .7rem;font:500 .85rem/1.3 ui-monospace,monospace;resize:vertical;word-break:break-all}
.pxerr{color:#b3261e;font-weight:700;font-size:.9rem;min-height:1.2em}
@media (max-height:560px){.pxqr{width:min(300px,60vh)}.pxaviso{display:none}}
`;
  D.head.appendChild(css);
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/></svg>';

  const PRN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 9V3h10v6M7 17H4v-7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v7h-3"/><rect x="7" y="14" width="10" height="7"/></svg>';

  /* ---------- quanto vai no Pix ---------- */
  function valorPix() {
    const r = D.querySelector('input[name=pay]:checked'); if (!r || typeof W.calc !== 'function') return 0;
    try {
      const total = calc().total;
      if (r.value === 'Pix') return total;
      if (r.value === 'Dividido') { const el = byId('dv1'); return el ? Math.max(0, Math.round((m0(el.value) || 0) * 100) / 100) : 0; }
    } catch (e) { console.warn(e); }
    return 0;
  }

  /* ---------- botão no carrinho ---------- */
  function refresh() {
    const foot = byId('cFoot'), fin = byId('finBtn'); if (!foot || !fin) return;
    let b = byId('pixQrBtn');
    const v = valorPix();
    if (!(v > 0)) { if (b) b.hidden = true; return; }
    if (!b) { b = D.createElement('button'); b.type = 'button'; b.id = 'pixQrBtn'; b.addEventListener('click', abrir); fin.parentNode.insertBefore(b, fin); }
    b.hidden = false; if (W.fitCart) try { fitCart(); } catch {}
    const div = (D.querySelector('input[name=pay]:checked') || {}).value === 'Dividido';
    const txt = div ? 'QR code do Pix · ' + BRL(v) : 'Mostrar QR code do Pix';
    if (b.dataset.t !== txt) { b.innerHTML = ICON + '<span>' + txt + '</span>'; b.dataset.t = txt; b.title = 'Mostra na tela o QR code para o cliente pagar ' + BRL(v) + ' no Pix'; }
  }
  if (typeof W.totals === 'function') {
    const o = W.totals;
    W.totals = function () { const r = o.apply(this, arguments); try { refresh(); } catch (e) { console.warn(e); } return r; };
  }
  let tm = 0; const soon = () => { clearTimeout(tm); tm = setTimeout(refresh, 0); };
  D.addEventListener('input', soon, true); D.addEventListener('change', soon, true); D.addEventListener('click', soon, true);
  new MutationObserver(soon).observe(D.body, {childList:true, subtree:false});
  const tabPdv = byId('tab-pdv'); if (tabPdv) new MutationObserver(soon).observe(tabPdv, {childList:true, subtree:true, characterData:true});

  /* ---------- tela do QR ---------- */
  let tela = null, ultimoFoco = null;
  /* ---------- Pix automático (API Pix do Itaú, função "pix" da loja, migration 018) ----------
     Só funciona com internet, logado na Nuvem do PDV e com o Pix automático ligado no painel da loja.
     Em qualquer outro caso a tela usa o QR code fixo (acima) e o caixa confere no app do banco. */
  const FN = 'https://enjzzwhjvgxiihmteuyu.supabase.co/functions/v1/pix';
  const PUB = 'sb_publishable_nfrKVSYJD-rK8gltOxMVDA_wS-Nh5-Y';
  const AUTO = 'mauro.pixqr.auto';   // lembra por 10 min que está desligado (para não esperar à toa)
  const autoOff = () => { try { const a = JSON.parse(localStorage.getItem(AUTO) || 'null'); return a && Date.now() - a.at < 600000 ? a.motivo : ''; } catch { return ''; } };
  async function chamar(action, extra, ms) {
    if (typeof W.mauroNuvemToken !== 'function') throw Object.assign(Error('sem_login'), {motivo:'sem_login'});
    const t = await W.mauroNuvemToken();
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms || 9000);
    try {
      const r = await fetch(W.mauroPixFn || FN, {method:'POST', signal:ctl.signal, headers:{'Content-Type':'application/json', apikey:PUB, Authorization:'Bearer ' + t}, body:JSON.stringify({action, ...extra})});
      const j = await r.json().catch(() => ({}));
      if (j && j.error) throw Object.assign(Error(j.error), {motivo:j.error});
      if (!r.ok) throw Object.assign(Error('http'), {motivo:'rede'});
      return j;
    } finally { clearTimeout(tm); }
  }
  /* notinha com o QR e o valor. O código vai como texto em .qrpix (a fila de impressão só deixa passar texto) e o
     impressao.js desenha o QR na hora de imprimir, neste aparelho ou no computador da loja. */
  function imprimir(v, code, c, din) {
    const cup = byId('cupom'); if (!cup) return;
    const ate = din && auto && auto.expira ? new Date(auto.expira).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}) : '';
    let loja = '', cls = 'p80 f-negrito';
    try { loja = cfg.nome || ''; cls = (cfg.papel === '58' ? 'p58' : 'p80') + ' f-' + (['normal', 'negrito', 'forte'].includes(cfg.letra) ? cfg.letra : 'negrito'); } catch {}
    cup.innerHTML = '<div style="text-align:center">' + (loja ? '<div><b>' + esc(loja) + '</b></div>' : '') +
      '<div class="cbig"><b>PAGUE COM PIX</b></div><div style="font-size:1.8em;line-height:1.3"><b>' + BRL(v) + '</b></div></div>' +
      '<div class="qrpix" style="margin:2mm 0">' + esc(code) + '</div>' +
      '<div style="text-align:center">Abra o app do banco, escolha Pix e leia o código.<br>Para <b>' + esc(din ? 'MAURO RACOES' : semAcento(c.nome).toUpperCase()) + '</b>' +
      (din ? '' : '<br>' + esc(chaveTxt(normChave(c.chave)))) + (ate ? '<br><b>Pague até as ' + ate + '</b>' : '') +
      '<br><small>' + new Date().toLocaleString('pt-BR', {dateStyle:'short', timeStyle:'short'}) + '</small></div>';
    cup.className = cls; W.print();
  }
  /* sai sozinha ao abrir o QR (pedido do dono, 23/12/2026), uma vez por venda e código: fechar e abrir de novo não gasta
     papel; se o valor mudar, sai outra. Dá para desligar por aparelho em "Dados do Pix" (mauro.pixqr.imprime = "0"). */
  const IMP = 'mauro.pixqr.imprime', impAuto = () => localStorage.getItem(IMP) !== '0';
  let impresso = '';
  const marca = code => code + '|' + (typeof sales !== 'undefined' ? sales.length : 0);
  let auto = null;   // {ref, valor, txid, emv, expira, paid, e2e, motivo}
  let poll = 0;
  const novaRef = () => 'pdv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function parar() { clearTimeout(poll); poll = 0; }
  function montaTela() {
    if (!tela) { tela = D.createElement('div'); tela.id = 'pixTela'; tela.setAttribute('role', 'dialog'); tela.setAttribute('aria-modal', 'true'); tela.setAttribute('aria-label', 'QR code do Pix'); D.body.appendChild(tela);
      tela.addEventListener('click', e => { if (e.target === tela) fechar(); }); }
  }
  let origem = 'venda';
  const volta = () => origem === 'venda' && valorPix() > 0 ? abrir() : fechar();
  async function abrir(ev, sozinho = true) {
    const v = valorPix(); if (!(v > 0)) return; origem = 'venda';
    montaTela(); parar();
    if (tela.hidden) ultimoFoco = D.activeElement;
    tela.hidden = false;
    const off = autoOff(), pode = !off && navigator.onLine !== false && typeof W.mauroNuvemToken === 'function';
    if (!pode) { if (!(auto && auto.valor === v && auto.paid)) auto = {valor:v, motivo: off || (navigator.onLine === false ? 'offline' : 'sem_login')}; return desenha(v); }
    if (!auto || auto.valor !== v || auto.motivo || (auto.expira && Date.parse(auto.expira) < Date.now() + 60000 && !auto.paid)) auto = {ref:novaRef(), valor:v};
    if (auto.paid) return desenha(v);
    if (!auto.txid) {
      tela.innerHTML = '<div class="pxbox"><div class="pxtop">' + ICON + 'PAGUE COM PIX</div><div class="pxval">' + BRL(v) + '</div><div class="pxqr pxload"><span class="pxspin"></span></div><div class="pxdica">Gerando o Pix no Itaú…</div>' +
        '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxfixo">Usar QR fixo</button></div></div>';
      tela.querySelector('.pxvolta').onclick = fechar;
      tela.querySelector('.pxfixo').onclick = () => { auto = {valor:v, motivo:'manual'}; desenha(v); };
      const meu = auto;
      try {
        const r = await chamar('pdv_criar', {valor:v, ref:meu.ref}, 9000);
        if (auto !== meu) return;
        Object.assign(meu, {txid:r.txid, emv:r.emv, expira:r.expira, paid:!!r.paid});
      } catch (e) {
        if (auto !== meu) return;
        const m = e.motivo || (e.name === 'AbortError' ? 'demora' : e.login ? 'sem_login' : 'rede');
        if (m === 'desligado' || m === 'sem_acesso') localStorage.setItem(AUTO, JSON.stringify({at:Date.now(), motivo:m}));
        meu.motivo = m;
      }
      if (tela.hidden || auto !== meu) return;
    }
    desenha(v, sozinho);
  }
  const MOTIVO = {offline:'Sem internet agora', sem_login:'Entre na Nuvem para o Pix confirmar sozinho', desligado:'', sem_acesso:'Esta conta da Nuvem não pode usar o Pix automático',
    rede:'Não deu para falar com o Itaú agora', demora:'O Itaú demorou a responder', itau:'O Itaú não gerou o Pix agora', muitas:'Muitas tentativas seguidas', manual:''};
  function desenha(v, sozinho = true) {
    const c = ler(), div = (D.querySelector('input[name=pay]:checked') || {}).value === 'Dividido';
    const din = auto && auto.txid && !auto.motivo, code = din ? auto.emv : brcode(v, c);
    if (din && auto.paid) return pago(v, div);
    const mot = auto && auto.motivo ? MOTIVO[auto.motivo] : '';
    tela.innerHTML = '<div class="pxbox">' +
      '<div class="pxtop">' + ICON + 'PAGUE COM PIX</div>' +
      '<div class="pxval">' + BRL(v) + '</div>' + (div ? '<div class="pxquem">Parte da venda paga no Pix</div>' : '') +
      '<div class="pxqr">' + svgQR(code) + '</div>' +
      '<div class="pxdica">Abra o app do seu banco, escolha Pix e leia o código</div>' +
      '<div class="pxquem">Para <b>' + esc(din ? 'MAURO RACOES' : semAcento(c.nome).toUpperCase()) + '</b>' + (din ? '' : ' · <span class="pxk">' + esc(chaveTxt(normChave(c.chave))) + '</span>') + '</div>' +
      (din ? '<div class="pxauto"><span class="pxdot"></span><span><b>Confirma sozinho.</b> Assim que o Pix cair no Itaú, esta tela avisa' + (div ? '.' : ' e finaliza a venda.') + '</span></div>'
        : '<div class="pxaviso"><b>Caixa:</b> confira no app do banco se o Pix de ' + BRL(v) + ' caiu antes de finalizar a venda.' + (mot ? '<br><small>' + esc(mot) + ': QR fixo da loja.</small>' : '') + '</div>') +
      '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxok">' + (div ? 'Pix recebido' : 'Pix recebido · Finalizar<span class="pxf9"> (F9)</span>') + '</button></div>' +
      '<div class="pxlinks"><button type="button" class="pxprint">' + PRN + '<span>Imprimir QR code</span></button><button type="button" class="pxcopia">Copiar código Pix</button><button type="button" class="pxdados">Dados do Pix</button></div>' +
      '</div>';
    tela.querySelector('.pxvolta').onclick = fechar;
    tela.querySelector('.pxok').onclick = () => { const a = auto; fechar(); if (!div && typeof W.finishSale === 'function') finaliza(a); };
    const prn = tela.querySelector('.pxprint'), poePrn = () => { prn.lastChild.textContent = impresso === marca(code) ? 'Imprimir de novo' : 'Imprimir QR code'; };
    const imp = () => { impresso = marca(code); poePrn(); imprimir(v, code, c, din); };
    prn.onclick = imp; poePrn();
    /* espera o QR aparecer na tela: a janela "Imprimir" do navegador trava a página */
    if (sozinho && impAuto() && impresso !== marca(code)) setTimeout(() => { if (!tela.hidden && prn.isConnected && impresso !== marca(code)) imp(); }, 250);
    tela.querySelector('.pxcopia').onclick = e => copiar(code, e.currentTarget);
    tela.querySelector('.pxdados').onclick = dados;
    setTimeout(() => { const ok = tela.querySelector('.pxok'); if (ok && !tela.hidden) ok.focus(); }, 0);
    if (din) confere(v, div);
  }
  /* pergunta a cada 3 s enquanto a tela está aberta */
  function confere(v, div) {
    parar(); const meu = auto;
    poll = setTimeout(async () => {
      if (!tela || tela.hidden || auto !== meu) return;
      try {
        const r = await chamar('pdv_conferir', {txid:meu.txid}, 8000);
        if (auto !== meu || tela.hidden) return;
        if (r.paid) { meu.paid = true; meu.e2e = r.e2e || ''; return pago(v, div); }
        if (r.status === 'expirada') { auto = null; return abrir(null, false); }
      } catch (e) { /* sem internet por um instante: tenta de novo */ }
      if (auto === meu && !tela.hidden) confere(v, div);
    }, 3000);
  }
  function pago(v, div) {
    parar(); const a = auto;
    tela.innerHTML = '<div class="pxbox pxpago"><div class="pxok2"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
      '<div class="pxval" style="color:#13804e">Pix recebido!</div><div class="pxdica">' + BRL(v) + ' caiu na conta do Itaú.</div>' +
      '<div class="pxquem">' + (div ? 'Confira as outras formas e finalize a venda.' : 'Finalizando a venda…') + '</div>' +
      (div ? '<div class="pxbtns" style="grid-template-columns:1fr"><button type="button" class="pxok">OK</button></div>' : '') + '</div>';
    if (div) { tela.querySelector('.pxok').onclick = fechar; setTimeout(() => { const ok = tela.querySelector('.pxok'); if (ok) ok.focus(); }, 0); }
    else setTimeout(() => { if (tela.hidden || auto !== a) return; fechar(); if (typeof W.finishSale === 'function') finaliza(a); }, 1400);
  }
  /* finaliza a venda e anota nela o Pix confirmado pelo Itaú */
  function finaliza(a) {
    const antes = typeof sales !== 'undefined' ? sales.length : 0;
    finishSale();
    try {
      if (a && a.paid && a.txid && typeof sales !== 'undefined' && sales.length > antes) {
        const s = sales[sales.length - 1]; s.pixAuto = {txid:a.txid, e2e:a.e2e || '', valor:a.valor, at:new Date().toISOString()};
        if (typeof saveAll === 'function') saveAll();
      }
    } catch (e) { console.warn(e); }
    if (a && a.paid) auto = null;
  }
  function fechar() { parar(); wz = {}; if (!tela || tela.hidden) return; tela.hidden = true; if (ultimoFoco && ultimoFoco.focus) try { ultimoFoco.focus(); } catch {} }
  async function copiar(txt, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(txt); ok = true; } catch {
      const t = D.createElement('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; D.body.appendChild(t); t.select();
      try { ok = D.execCommand('copy'); } catch {} t.remove(); }
    const o = btn.textContent; btn.textContent = ok ? 'Copiado!' : 'Não deu para copiar'; setTimeout(() => { btn.textContent = o; }, 1800);
  }
  function dados() {
    const c = ler(); montaTela(); if (tela.hidden) { ultimoFoco = D.activeElement; tela.hidden = false; } parar();
    tela.innerHTML = '<div class="pxbox"><div class="pxtop">' + ICON + 'DADOS DO PIX DESTE APARELHO</div>' +
      '<div class="pxcfg"><label>Chave Pix<input id="pxK" value="' + esc(c.chave) + '" autocomplete="off" placeholder="CNPJ, CPF, e-mail, celular com +55 ou chave aleatória"></label>' +
      '<label>Nome de quem recebe <small style="font-weight:400">(até 25 letras, como no banco)</small><input id="pxN" maxlength="25" value="' + esc(c.nome) + '"></label>' +
      '<label>Cidade <small style="font-weight:400">(até 15 letras)</small><input id="pxC" maxlength="15" value="' + esc(c.cidade) + '"></label>' +
      '<label class="pxchk"><input type="checkbox" id="pxI"' + (impAuto() ? ' checked' : '') + '><span>Imprimir o QR code sozinho ao mostrar na tela</span></label>' +
      '<div class="pxerr" id="pxE"></div></div>' +
      '<div class="pxaviso" id="pxAutoSt" style="background:#f3f5fb;border-color:#d5d8e6;color:#1b1e2e">Pix automático do Itaú: conferindo…</div>' +
      '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxok">Salvar</button></div>' +
      '<div class="pxlinks"><button type="button" class="pxitau">Chaves do Itaú (só o dono)</button><button type="button" class="pxpad">Voltar para a chave da loja (CNPJ)</button></div></div>';
    tela.querySelector('.pxvolta').onclick = volta;
    tela.querySelector('.pxpad').onclick = () => { localStorage.removeItem(KEY); volta(); };
    tela.querySelector('.pxitau').onclick = () => chaves();
    tela.querySelector('.pxok').onclick = () => {
      const k = normChave(byId('pxK').value), n = semAcento(byId('pxN').value), ci = semAcento(byId('pxC').value);
      const valida = /^\d{11}$|^\d{14}$/.test(k) || /^\+\d{12,13}$/.test(k) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(k) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(k);
      if (!valida) { byId('pxE').textContent = 'Essa chave não parece válida. Use CNPJ, CPF, e-mail, celular com +55 ou a chave aleatória.'; return byId('pxK').focus(); }
      if (!n) { byId('pxE').textContent = 'Escreva o nome de quem recebe.'; return byId('pxN').focus(); }
      if (!ci) { byId('pxE').textContent = 'Escreva a cidade.'; return byId('pxC').focus(); }
      localStorage.setItem(KEY, JSON.stringify({chave:k, nome:n.toUpperCase(), cidade:ci.toUpperCase()})); localStorage.setItem(IMP, byId('pxI').checked ? '1' : '0'); volta();
    };
    setTimeout(() => byId('pxK').focus(), 0);
    const st = byId('pxAutoSt'), poe = h => { if (st && st.isConnected) st.innerHTML = '<b>Pix automático do Itaú:</b> ' + h; };
    if (typeof W.mauroNuvemToken !== 'function' || navigator.onLine === false) poe(navigator.onLine === false ? 'sem internet agora.' : 'entre na Nuvem (botão no topo) para usar.');
    else chamar('pdv_status', {}, 8000).then(r => {
      localStorage.removeItem(AUTO);
      poe(r.ligado ? '<span style="color:#13804e;font-weight:800">ligado</span>. O QR muda a cada venda e a venda confirma sozinha. Os dados acima ficam só para quando faltar internet.'
        : 'desligado. Para ligar, toque em <b>Chaves do Itaú</b> (só o dono).');
    }).catch(e => poe(e.motivo === 'desligado' ? 'desligado. Para ligar, toque em <b>Chaves do Itaú</b> (só o dono).' : e.motivo === 'sem_acesso' ? 'esta conta da Nuvem não tem acesso.' : e.motivo === 'sem_login' || e.login ? 'entre na Nuvem (botão no topo) para usar.' : 'não deu para conferir agora (sem resposta da loja online).'));
  }

  /* ---------- chaves do Itaú (só o dono): vão cifradas para o servidor da loja e valem para o PDV e o site ---------- */
  async function adm(body) {
    if (typeof W.mauroNuvemToken !== 'function') throw Object.assign(Error('sem_login'), {motivo:'sem_login'});
    const t = await W.mauroNuvemToken();
    const r = await fetch(W.mauroPixFn || FN, {method:'POST', headers:{'Content-Type':'application/json', apikey:PUB, Authorization:'Bearer ' + t}, body:JSON.stringify(body)});
    const j = await r.json().catch(() => ({}));
    if (r.status === 403) {
      const temCodigo = typeof W.mauroNuvemCodigo === 'function' && await W.mauroNuvemCodigo().catch(() => false);
      throw Object.assign(Error('dono'), {motivo: temCodigo ? 'codigo' : 'dono'});
    }
    if (!r.ok || (j && j.error)) throw Object.assign(Error(j.error || 'rede'), {motivo:'rede', msg:j.error});
    return j;
  }
  const lerArq = f => new Promise((ok, no) => { if (!f) return ok(''); if (f.size > 20000) return no(Object.assign(Error('grande'), {msg:'Arquivo grande demais.'}));
    const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(Object.assign(Error('ler'), {msg:'Não consegui ler o arquivo.'})); r.readAsText(f); });
  let itauSt = null;
  async function chaves(msg, ruim) {
    montaTela(); if (tela.hidden) { ultimoFoco = D.activeElement; tela.hidden = false; } parar();
    const topo = '<div class="pxtop">' + ICON + 'PIX AUTOMÁTICO DO ITAÚ</div>';
    const caixa = h => { tela.innerHTML = '<div class="pxbox pxwide">' + topo + h + '</div>'; const v = tela.querySelector('.pxvolta'); if (v) v.onclick = dados; };
    const voltar = '<div class="pxbtns" style="grid-template-columns:1fr"><button type="button" class="pxvolta">Voltar</button></div>';
    if (!itauSt) {
      caixa('<div class="pxqr pxload" style="width:90px;border:0"><span class="pxspin"></span></div><div class="pxquem">Conferindo o login do dono…</div>' + voltar);
      try { itauSt = await adm({action:'status'}); }
      catch (e) {
        if (e.motivo === 'codigo') return pedeCodigo();
        return caixa('<div class="pxaviso">' + (e.motivo === 'dono' ? '<b>Só o dono pode mexer nas chaves do Itaú.</b> Entre na Nuvem (botão no topo) com a conta de administrador da loja.'
          : e.motivo === 'sem_login' || e.login ? '<b>Entre na Nuvem</b> (botão no topo) com a conta do dono para colar as chaves.' : 'Sem resposta do servidor da loja. Confira a internet e tente de novo.') + '</div>' + voltar);
      }
    }
    const s = itauSt, ok = v => v ? '<span class="pxg">guardado ✓</span>' : '<span class="pxr">falta</span>';
    caixa('<div class="pxestado ' + (s.ligado ? 'pxon' : 'pxoff') + '"><span class="pxdot2"></span>' + (s.ligado ? '<b>Ligado</b> no PDV e no site.' : '<b>Desligado.</b> O PDV usa o QR fixo e o site recebe Pix na entrega.') + '</div>' +
      (msg ? '<div class="' + (ruim ? 'pxerr' : 'pxquem') + '" style="text-align:left">' + esc(msg) + '</div>' : '') +
      '<div class="pxcfg">' +
      '<div class="pxrow"><label>Código de cliente (Client ID) ' + ok(s.client_id) + '<input id="ixCid" autocomplete="off" placeholder="' + (s.client_id ? 'deixe vazio para manter' : 'enviado pelo Itaú') + '"></label>' +
      '<label>Senha da API (Client Secret) ' + ok(s.client_secret) + '<input id="ixSec" type="password" autocomplete="new-password" placeholder="' + (s.client_secret ? 'deixe vazio para manter' : 'enviada pelo Itaú') + '"></label></div>' +
      '<label>Chave Pix da loja (a que recebe)<input id="ixChave" autocomplete="off" value="' + esc(s.chave || ler().chave) + '"></label>' +
      '<div class="pxrow"><label>Certificado (.crt ou .pem) ' + ok(s.cert) + '<input id="ixCert" type="file" accept=".crt,.pem,.cer,.txt"></label>' +
      '<label>Chave do certificado (.key) ' + ok(s.key) + '<input id="ixKey" type="file" accept=".key,.pem,.txt"></label></div>' +
      '</div>' +
      '<div class="pxquem" style="text-align:left">Fica guardado cifrado no servidor da loja e vale também para o site. Ninguém consegue ver de novo, nem aqui nem no painel.</div>' +
      ((s.cert && s.key && s.client_secret) ? '' : '<button type="button" class="pxwiz">' + ICON + '<span><b>Só tenho o token do Itaú?</b> Gerar o certificado aqui</span></button>') +
      (s.ultimo_erro ? '<div class="pxquem" style="text-align:left">Último aviso do servidor: ' + esc(s.ultimo_erro) + '</div>' : '') +
      '<div class="pxbtns pxb3"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxsalva">Salvar</button>' +
      (s.ligado ? '<button type="button" class="pxdesl">Desligar</button>' : '<button type="button" class="pxok">Testar e ligar</button>') + '</div>');
    const acao = async (b, fn) => { b.disabled = true; let m = '', bad = false;
      try { m = await fn(); } catch (e) { if (e.motivo === 'codigo') return pedeCodigo(); m = e.msg || (e.motivo === 'dono' ? 'Só o dono pode mexer nas chaves.' : 'Sem resposta do servidor. Tente de novo.'); bad = true; }
      localStorage.removeItem(AUTO); chaves(m, bad); };
    tela.querySelector('.pxsalva').onclick = e => acao(e.currentTarget, async () => {
      itauSt = await adm({action:'salvar', client_id:byId('ixCid').value, client_secret:byId('ixSec').value, chave:normChave(byId('ixChave').value),
        cert:await lerArq(byId('ixCert').files[0]), key:await lerArq(byId('ixKey').files[0])});
      return 'Guardado. Agora toque em "Testar e ligar".'; });
    const wz = tela.querySelector('.pxwiz'); if (wz) wz.onclick = () => assistente();
    const t = tela.querySelector('.pxok'); if (t) t.onclick = e => acao(e.currentTarget, async () => { const r = await adm({action:'testar'}); itauSt = r; if (!r.ok) throw Object.assign(Error('t'), {msg:r.msg}); return r.msg; });
    const d = tela.querySelector('.pxdesl'); if (d) d.onclick = e => acao(e.currentTarget, async () => { itauSt = await adm({action:'desligar'}); return 'Pix automático desligado (PDV e site).'; });
  }

  /* ---------- assistente: certificado do Itaú a partir do token (passo a passo oficial do Itaú for Developers) ---------- */
  let wz = {};   // {clientId, token} só na memória, enquanto a tela está aberta
  function baixa(nome, txt) { const a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], {type:'application/x-pem-file'})); a.download = nome; D.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  function wtela(titulo, h, voltar) {
    tela.innerHTML = '<div class="pxbox pxwide"><div class="pxtop">' + ICON + esc(titulo) + '</div>' + h + '</div>';
    const v = tela.querySelector('.pxvolta'); if (v) v.onclick = voltar || (() => chaves());
  }
  function assistente() {
    wz = {};
    wtela('CERTIFICADO DO ITAÚ', '<div class="pxquem" style="text-align:left">O Itaú só deixa o sistema receber Pix com um <b>certificado</b> (dois arquivos). Ele é gerado aqui, com o token que o Itaú mandou, e fica guardado no servidor da loja. <b>O que você recebeu do Itaú?</b></div>' +
      '<div class="pxopts">' +
      '<button type="button" data-w="cifrado"><b>E-mail "Credenciais Itaú"</b><span>Com Client ID, Token temporário e Chave de sessão, em textos longos e embaralhados.</span></button>' +
      '<button type="button" data-w="claro"><b>Client ID e token temporário</b><span>Já legíveis (o gerente passou direto).</span></button>' +
      '<button type="button" data-w="nada"><b>Ainda não recebi nada</b><span>O Itaú pede antes uma "chave pública" da loja.</span></button></div>' +
      '<div class="pxaviso">O token temporário vale <b>7 dias</b> e serve uma vez só. Não mande os tokens por WhatsApp nem pelo chat.</div>' +
      '<div class="pxbtns" style="grid-template-columns:1fr"><button type="button" class="pxvolta">Voltar</button></div>');
    tela.querySelectorAll('[data-w]').forEach(b => b.onclick = () => ({cifrado:passoCifrado, claro:() => passoGerar(), nada:passoPar})[b.dataset.w]());
  }
  function passoPar(msg) {
    wtela('CHAVE PÚBLICA PARA O ITAÚ', '<ol class="pxpassos"><li>Toque em <b>Gerar e baixar</b>. Vão baixar dois arquivos: <b>public.pem</b> e <b>private.pem</b>.</li>' +
      '<li>Mande <b>só a public.pem</b> por e-mail ao seu gerente do Itaú, pedindo as credenciais da <b>API Pix</b> (Client ID e token temporário).</li>' +
      '<li>Guarde a <b>private.pem</b> numa pasta segura e não mande a ninguém. Você vai usá-la aqui quando chegar o e-mail "Credenciais Itaú".</li></ol>' +
      (msg ? '<div class="pxquem" style="text-align:left;color:#13804e;font-weight:700">' + esc(msg) + '</div>' : '') +
      '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxok">Gerar e baixar</button></div>', assistente);
    tela.querySelector('.pxok').onclick = async e => {
      e.currentTarget.disabled = true;
      try { const p = await W.mauroItauCert.gerarPar(); baixa('private.pem', p.privada); setTimeout(() => baixa('public.pem', p.publica), 400); passoPar('Pronto: os dois arquivos foram baixados (veja a pasta Downloads).'); }
      catch (er) { passoPar(''); }
    };
  }
  function passoCifrado(erro) {
    wtela('ABRIR O E-MAIL DO ITAÚ', '<div class="pxquem" style="text-align:left">Copie do e-mail "Credenciais Itaú" e cole aqui. Tudo é aberto <b>neste aparelho</b>.</div>' +
      '<div class="pxcfg"><label>Client ID (embaralhado)<textarea id="wzC" rows="2" spellcheck="false"></textarea></label>' +
      '<label>Token temporário (embaralhado)<textarea id="wzT" rows="3" spellcheck="false"></textarea></label>' +
      '<label>Chave de sessão<textarea id="wzS" rows="3" spellcheck="false"></textarea></label>' +
      '<label>Arquivo private.pem <small style="font-weight:400">(o que foi gerado junto com a public.pem mandada ao Itaú)</small><input id="wzP" type="file" accept=".pem,.key,.txt"></label></div>' +
      '<div class="pxerr">' + (erro ? esc(erro) : '') + '</div>' +
      '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxok">Abrir</button></div>', assistente);
    tela.querySelector('.pxok').onclick = async e => {
      e.currentTarget.disabled = true;
      try {
        const r = await W.mauroItauCert.decifrar({clientId:byId('wzC').value, token:byId('wzT').value, sessao:byId('wzS').value, privada:await lerArq(byId('wzP').files[0])});
        wz = r; passoGerar('', true);
      } catch (er) { passoCifrado(er.msg || 'Não deu para abrir. Confira os textos e o arquivo.'); }
    };
  }
  function passoGerar(erro, aberto) {
    const c = ler();
    wtela('GERAR O CERTIFICADO', (aberto ? '<div class="pxestado pxon"><span class="pxdot2"></span>E-mail aberto: Client ID e token prontos.</div>' : '') +
      '<div class="pxcfg"><label>Client ID<input id="wzId" autocomplete="off" spellcheck="false" value="' + esc(wz.clientId || '') + '"></label>' +
      '<label>Token temporário<input id="wzTk" type="password" autocomplete="off" value="' + esc(wz.token || '') + '"></label>' +
      '<div class="pxrow"><label>Nome da loja<input id="wzOu" value="MAURO RACOES"></label><label>Cidade / UF<input id="wzCi" value="CAMPINA GRANDE / PB"></label></div>' +
      '<label>Chave Pix que recebe<input id="wzCh" value="' + esc(normChave((itauSt && itauSt.chave) || c.chave)) + '"></label></div>' +
      '<div class="pxerr" id="wzE">' + (erro ? esc(erro) : '') + '</div>' +
      '<div class="pxquem" style="text-align:left">Ao tocar em <b>Gerar certificado</b>, este aparelho cria a chave e o pedido, e o servidor da loja leva ao Itaú. O certificado e a senha da API voltam e ficam guardados cifrados (valem para o PDV e o site).</div>' +
      '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxok">Gerar certificado</button></div>', assistente);
    tela.querySelector('.pxok').onclick = async e => {
      const b = e.currentTarget, id = byId('wzId').value.trim(), tk = byId('wzTk').value.replace(/\s+/g, ''), [ci, uf] = byId('wzCi').value.split('/');
      if (!id || !tk) { byId('wzE').textContent = 'Preencha o Client ID e o token temporário.'; return; }
      b.disabled = true; b.textContent = 'Gerando…';
      try {
        const {csr, key} = await W.mauroItauCert.gerarCSR({clientId:id, ou:byId('wzOu').value, cidade:ci, uf:uf || 'PB'});
        const r = await adm({action:'gerar_cert', client_id:id, token:tk, csr, key, chave:normChave(byId('wzCh').value)});
        if (!r.ok) { wz = {clientId:id, token:tk}; return passoGerar(r.msg || 'O Itaú não gerou o certificado.'); }
        wz = {}; itauSt = r; localStorage.removeItem(AUTO); chaves(r.msg);
      } catch (er) {
        if (er.motivo === 'codigo') return pedeCodigo();
        wz = {clientId:id, token:tk}; passoGerar(er.msg || (er.motivo === 'dono' ? 'Só o dono pode gerar o certificado.' : 'Sem resposta do servidor. Tente de novo.'));
      }
    };
  }
  function pedeCodigo(erro) {
    tela.innerHTML = '<div class="pxbox"><div class="pxtop">' + ICON + 'CÓDIGO DO CELULAR</div>' +
      '<div class="pxquem">Por segurança, digite o código de 6 números do aplicativo autenticador do seu celular (Mauro Rações).</div>' +
      '<div class="pxcfg"><input id="ixCod" inputmode="numeric" maxlength="6" autocomplete="one-time-code" style="text-align:center;font-size:1.6rem;letter-spacing:.3em"></div>' +
      '<div class="pxerr">' + (erro ? esc(erro) : '') + '</div>' +
      '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxok">Continuar</button></div></div>';
    tela.querySelector('.pxvolta').onclick = dados;
    tela.querySelector('.pxok').onclick = async e => {
      const c = byId('ixCod').value.replace(/\D/g, ''); if (c.length !== 6) return pedeCodigo('Digite os 6 números.');
      e.currentTarget.disabled = true;
      try { if (!await W.mauroNuvemCodigo(c)) throw Error('x'); itauSt = null; chaves(); }
      catch (er) { pedeCodigo(er.codigo ? 'Código errado ou vencido. Tente de novo.' : 'Não deu para conferir o código agora.'); }
    };
    setTimeout(() => byId('ixCod') && byId('ixCod').focus(), 0);
  }
  /* Configurações do PDV: quadro "Pix no caixa" com os dois atalhos */
  function cfgBox() {
    const f = byId('cfgForm'); if (!f || byId('pxCfgBox')) return;
    const fs = D.createElement('fieldset'); fs.className = 'part'; fs.id = 'pxCfgBox';
    fs.innerHTML = '<legend>Pix no caixa (QR code)</legend><p class="hint" style="margin-top:0">O QR code aparece em Vender quando a forma é Pix. Com o Pix automático do Itaú ligado, a venda confirma sozinha quando o Pix cai.</p>' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap"><button type="button" class="mini" id="pxCfgDados">Dados do QR fixo</button><button type="button" class="mini primary" id="pxCfgItau">Chaves do Itaú (Pix automático)</button></div>';
    const alvo = f.children[2]; f.insertBefore(fs, alvo || null);
    byId('pxCfgDados').onclick = () => { origem = 'cfg'; dados(); };
    byId('pxCfgItau').onclick = () => { origem = 'cfg'; itauSt = null; chaves(); };
  }
  const tabCfg = byId('tab-cfg'); if (tabCfg) { new MutationObserver(cfgBox).observe(tabCfg, {childList:true}); cfgBox(); }
  /* teclado: Esc fecha; F9 com a tela aberta confirma (só fora dos campos de digitar) */
  W.addEventListener('keydown', e => {
    if (!tela || tela.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); fechar(); }
    else if (e.key === 'F9') { e.preventDefault(); e.stopImmediatePropagation(); const ok = !tela.querySelector('.pxcfg') && tela.querySelector('.pxok'); if (ok) ok.click(); }
    else if (/^F\d+$/.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  refresh();
})();
