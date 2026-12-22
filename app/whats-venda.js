/* Notinha da venda pelo WhatsApp (21/12/2026). Injetado pelo index.html na aba PDV; o pdv.html continua intocado.
   Na tela "Venda finalizada!" e nos detalhes da venda aparece o botão "Mandar no WhatsApp", ao lado de "Imprimir cupom".
   Mostra a notinha pronta (itens, total e pagamento) com o botão "Copiar mensagem"; quem está no caixa cola na conversa do cliente.
   Nada é enviado sozinho. (21/12: o dono pediu para tirar o "Abrir WhatsApp"; fica só o copiar.) */
(() => {
  if (window.__mauroWhatsVenda) return; window.__mauroWhatsVenda = true;
  const W = window, D = document, byId = id => D.getElementById(id);
  /* funções e dados do pdv.html (mesmo documento): cfg, brl, dt, pad, itemLinha, pagTxt, partesPag, economia */
  const ok = () => typeof cfg !== 'undefined' && typeof brl === 'function' && typeof itemLinha === 'function'; // eslint-disable-line no-undef
  if (!ok() || typeof W.showDone !== 'function') return;

  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1.4-4.2A8 8 0 1 1 8.6 19z"/><path d="M9.5 9.5c0 2.5 2.5 5 5 5l1-1.2-1.8-.9-.8.8a4 4 0 0 1-2.1-2.1l.8-.8-.9-1.8z"/></svg>';
  const COPY = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>';
  const css = D.createElement('style'); css.id = 'mauroWhatsCss';
  css.textContent = `.wvbox{display:flex;gap:.5rem;align-items:flex-end;flex-wrap:wrap;margin-top:.6rem;padding:.6rem .7rem;border:1px solid #cfe9d6;background:#f1fbf4;border-radius:12px}
.wvbox[hidden]{display:none}.wvbox label{flex:1 1 180px;font-weight:650;font-size:.9rem}.wvbox input{display:block;width:100%;margin-top:.3rem}
.wvbox .wvfull{flex-basis:100%}.wvbox textarea{display:block;width:100%;margin-top:.3rem;font:inherit;font-size:.88rem;line-height:1.35;white-space:pre-wrap;resize:vertical;border:1px solid #cfe9d6;border-radius:8px;padding:.5rem .6rem;background:#fff;color:#162042}
button.wvcopy.ok{background:#e3f6e9!important;color:#17663a!important;border-color:#9fd8b3!important}button.wvcopy svg{vertical-align:-.25rem;margin-right:.25rem}.wvbox .hint{flex-basis:100%;margin:0;font-size:.82rem}button.wvgo{background:#1f9d55!important;color:#fff!important;border-color:#1f9d55!important;opacity:1!important}button.wvgo svg,button.wvbtn svg{vertical-align:-.25rem;margin-right:.25rem}`;
  D.head.appendChild(css);

  /* texto da notinha: uma informação por linha, item e valor em linhas separadas (o WhatsApp mostra *assim* em negrito) */
  function texto(s) {
    /* eslint-disable no-undef */
    const gr = i => i.tipo === 'granel' || i.tipo === 'kg';
    const nomeItem = i => gr(i) ? itemLinha(i) : i.qtd + 'x ' + i.nome + (itemDesc(i) ? ' (' + itemDesc(i).replace(/\s*·\s*/g, ' ') + ')' : '');
    const L = ['*' + (cfg.nome || 'Mauro Rações') + '*', 'Venda nº ' + pad(s.n)];
    if (s.entrega) L.push('Entrega nº ' + (W.mauroEntregaNum ? W.mauroEntregaNum(s.entrega) : '#' + s.entrega));
    L.push(dt(s.at).replace(',', ' às'), '', '*ITENS*');
    for (const i of s.itens) { L.push('▪️ ' + nomeItem(i)); L.push('      ' + brl(i.total)); }
    L.push('');
    if (s.desc || s.taxaEnt) L.push('Subtotal: ' + brl(s.sub));
    if (s.desc) L.push('Desconto: -' + brl(s.desc));
    if (s.taxaEnt) L.push('Taxa de entrega: ' + brl(s.taxaEnt));
    L.push('*TOTAL: ' + brl(s.total) + '*');
    const partes = typeof partesPag === 'function' && s.pag === 'Dividido' ? partesPag(s) : null;
    if (partes) { L.push('Pagamento:'); for (const p of partes) L.push('      ' + p.pag + (p.parc > 1 ? ' ' + p.parc + 'x' : '') + ': ' + brl(p.valor)); }
    else L.push('Pagamento: ' + (typeof pagTxt === 'function' ? pagTxt(s) : s.pag) + (s.parc > 1 ? ' de ' + brl(s.total / s.parc) : ''));
    if (s.troco) { L.push('Recebido: ' + brl(s.rec)); L.push('Troco: ' + brl(s.troco)); }
    if (s.pag === 'Fiado' && !s.pago) L.push('Fica para pagar depois (fiado).');
    if (s.ped) L.push('Pedido iFood: ' + s.ped);
    const eco = typeof economia === 'function' ? economia(s) : 0;
    if (eco) { L.push(''); L.push('Você economizou ' + brl(eco) + ' com promoções!'); }
    L.push('', 'Obrigado pela preferência! 🐾');
    if (cfg.end) L.push(cfg.end);
    /* eslint-enable no-undef */
    return L.join('\n');
  }
  /* põe o botão logo depois do "Imprimir cupom" do diálogo aberto */
  function addBotao(printId, s) {
    const pr = byId(printId); if (!pr || !s || s.cancelada || byId('wvBtn')) return;
    const b = D.createElement('button'); b.type = 'button'; b.className = 'mini wvbtn'; b.id = 'wvBtn'; b.style.marginTop = pr.style.marginTop; b.style.marginLeft = '.4rem';
    b.innerHTML = ICON + 'Mandar no WhatsApp';
    const box = D.createElement('div'); box.className = 'wvbox'; box.hidden = true;
    box.innerHTML = '<label class="wvfull">Mensagem<textarea id="wvMsg" rows="12" readonly></textarea></label>' +
      '<button type="button" class="mini wvcopy" id="wvCopy">' + COPY + 'Copiar mensagem</button>' +
      '<p class="hint">Toque em Copiar mensagem e cole na conversa do cliente no WhatsApp.</p>';
    pr.after(b); (pr.parentElement.classList.contains('vdacts') ? pr.parentElement : b).after(box);
    const msg = box.querySelector('#wvMsg'), cp = box.querySelector('#wvCopy');
    msg.value = texto(s);
    cp.addEventListener('click', async () => {
      let foi = false;
      try { await navigator.clipboard.writeText(msg.value); foi = true; } catch (e) {}
      if (!foi) { try { msg.focus(); msg.select(); foi = D.execCommand('copy'); } catch (e) {} }
      cp.innerHTML = foi ? COPY + 'Copiada! Cole no WhatsApp' : COPY + 'Selecione o texto e copie';
      if (foi) { cp.classList.add('ok'); setTimeout(() => { cp.innerHTML = COPY + 'Copiar mensagem'; cp.classList.remove('ok'); }, 2500); }
    });
    b.addEventListener('click', () => { box.hidden = !box.hidden; if (!box.hidden) cp.focus(); });
  }

  const wrap = (name, fn) => { const o = W[name]; if (typeof o !== 'function') return; W[name] = function () { return fn.call(this, o, arguments); }; };
  wrap('showDone', function (o, a) { const r = o.apply(this, a); addBotao('dPrint', a[0]); return r; });
  wrap('openVenda', function (o, a) {
    const r = o.apply(this, a);
    try { const s = sales.find(x => x.id === a[0]); addBotao('vdPr', s); } catch (e) { console.warn(e); } // eslint-disable-line no-undef
    return r;
  });
  W.mauroWhatsVendaTexto = texto;
})();
