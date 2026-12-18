/* QR code do Pix no PDV (18/12/2026). Injetado pelo index.html depois do qrcode.js; o pdv.html continua intocado.
   Quando a forma de pagamento é Pix (ou Dividido com parte em Pix), aparece o botão "Mostrar QR code do Pix".
   Ele abre a tela cheia com o QR code no padrão do Banco Central (BR Code / Pix copia e cola), com a chave da loja
   e o valor exato da venda. Tudo é calculado no próprio aparelho: funciona sem internet.
   O PDV não sabe se o Pix caiu: a pessoa do caixa confere no app do banco e depois finaliza a venda.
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
.pxlinks{display:flex;justify-content:center;gap:1.2rem;flex-wrap:wrap}
.pxlinks button{background:none;border:0;color:#172187;text-decoration:underline;font-weight:700;cursor:pointer;font-size:.9rem;min-height:36px}
.pxcfg{display:grid;gap:.5rem;text-align:left}
.pxcfg label{display:grid;gap:.2rem;font-weight:700;font-size:.9rem}
.pxcfg input{border:1.5px solid #cfd3e3;border-radius:10px;padding:.6rem .7rem;font-size:1rem}
.pxerr{color:#b3261e;font-weight:700;font-size:.9rem;min-height:1.2em}
@media (max-height:560px){.pxqr{width:min(300px,60vh)}.pxaviso{display:none}}
`;
  D.head.appendChild(css);
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/></svg>';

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
  function abrir() {
    const v = valorPix(); if (!(v > 0)) return;
    const c = ler(), code = brcode(v, c);
    if (!tela) { tela = D.createElement('div'); tela.id = 'pixTela'; tela.setAttribute('role', 'dialog'); tela.setAttribute('aria-modal', 'true'); tela.setAttribute('aria-label', 'QR code do Pix'); D.body.appendChild(tela);
      tela.addEventListener('click', e => { if (e.target === tela) fechar(); }); }
    const div = (D.querySelector('input[name=pay]:checked') || {}).value === 'Dividido';
    tela.innerHTML = '<div class="pxbox">' +
      '<div class="pxtop">' + ICON + 'PAGUE COM PIX</div>' +
      '<div class="pxval">' + BRL(v) + '</div>' + (div ? '<div class="pxquem">Parte da venda paga no Pix</div>' : '') +
      '<div class="pxqr">' + svgQR(code) + '</div>' +
      '<div class="pxdica">Abra o app do seu banco, escolha Pix e leia o código</div>' +
      '<div class="pxquem">Para <b>' + esc(semAcento(c.nome).toUpperCase()) + '</b> · <span class="pxk">' + esc(chaveTxt(normChave(c.chave))) + '</span></div>' +
      '<div class="pxaviso"><b>Caixa:</b> confira no app do banco se o Pix de ' + BRL(v) + ' caiu antes de finalizar a venda.</div>' +
      '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxok">' + (div ? 'Pix recebido' : 'Pix recebido · Finalizar<span class="pxf9"> (F9)</span>') + '</button></div>' +
      '<div class="pxlinks"><button type="button" class="pxcopia">Copiar Pix copia e cola</button><button type="button" class="pxdados">Dados do Pix</button></div>' +
      '</div>';
    tela.querySelector('.pxvolta').onclick = fechar;
    tela.querySelector('.pxok').onclick = () => { fechar(); if (!div && typeof W.finishSale === 'function') finishSale(); };
    tela.querySelector('.pxcopia').onclick = e => copiar(code, e.currentTarget);
    tela.querySelector('.pxdados').onclick = dados;
    ultimoFoco = D.activeElement; tela.hidden = false;
    setTimeout(() => { const ok = tela.querySelector('.pxok'); if (ok) ok.focus(); }, 0);
  }
  function fechar() { if (!tela || tela.hidden) return; tela.hidden = true; if (ultimoFoco && ultimoFoco.focus) try { ultimoFoco.focus(); } catch {} }
  async function copiar(txt, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(txt); ok = true; } catch {
      const t = D.createElement('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; D.body.appendChild(t); t.select();
      try { ok = D.execCommand('copy'); } catch {} t.remove(); }
    const o = btn.textContent; btn.textContent = ok ? 'Copiado!' : 'Não deu para copiar'; setTimeout(() => { btn.textContent = o; }, 1800);
  }
  function dados() {
    const c = ler();
    tela.innerHTML = '<div class="pxbox"><div class="pxtop">' + ICON + 'DADOS DO PIX DESTE APARELHO</div>' +
      '<div class="pxcfg"><label>Chave Pix<input id="pxK" value="' + esc(c.chave) + '" autocomplete="off" placeholder="CNPJ, CPF, e-mail, celular com +55 ou chave aleatória"></label>' +
      '<label>Nome de quem recebe <small style="font-weight:400">(até 25 letras, como no banco)</small><input id="pxN" maxlength="25" value="' + esc(c.nome) + '"></label>' +
      '<label>Cidade <small style="font-weight:400">(até 15 letras)</small><input id="pxC" maxlength="15" value="' + esc(c.cidade) + '"></label>' +
      '<div class="pxerr" id="pxE"></div></div>' +
      '<div class="pxbtns"><button type="button" class="pxvolta">Voltar</button><button type="button" class="pxok">Salvar</button></div>' +
      '<div class="pxlinks"><button type="button" class="pxpad">Voltar para a chave da loja (CNPJ)</button></div></div>';
    tela.querySelector('.pxvolta').onclick = abrir;
    tela.querySelector('.pxpad').onclick = () => { localStorage.removeItem(KEY); abrir(); };
    tela.querySelector('.pxok').onclick = () => {
      const k = normChave(byId('pxK').value), n = semAcento(byId('pxN').value), ci = semAcento(byId('pxC').value);
      const valida = /^\d{11}$|^\d{14}$/.test(k) || /^\+\d{12,13}$/.test(k) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(k) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(k);
      if (!valida) { byId('pxE').textContent = 'Essa chave não parece válida. Use CNPJ, CPF, e-mail, celular com +55 ou a chave aleatória.'; return byId('pxK').focus(); }
      if (!n) { byId('pxE').textContent = 'Escreva o nome de quem recebe.'; return byId('pxN').focus(); }
      if (!ci) { byId('pxE').textContent = 'Escreva a cidade.'; return byId('pxC').focus(); }
      localStorage.setItem(KEY, JSON.stringify({chave:k, nome:n.toUpperCase(), cidade:ci.toUpperCase()})); abrir();
    };
    setTimeout(() => byId('pxK').focus(), 0);
  }
  /* teclado: Esc fecha; F9 com a tela aberta confirma (só fora dos campos de digitar) */
  W.addEventListener('keydown', e => {
    if (!tela || tela.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); fechar(); }
    else if (e.key === 'F9') { e.preventDefault(); e.stopImmediatePropagation(); const ok = tela.querySelector('.pxok'); if (ok) ok.click(); }
    else if (/^F\d+$/.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  refresh();
})();
