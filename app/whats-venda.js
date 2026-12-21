/* Notinha da venda pelo WhatsApp (21/12/2026). Injetado pelo index.html na aba PDV; o pdv.html continua intocado.
   Na tela "Venda finalizada!" e nos detalhes da venda aparece o botão "Mandar no WhatsApp", ao lado de "Imprimir cupom".
   Ele pede o celular do cliente (opcional) e abre o WhatsApp com a notinha escrita: itens, total e pagamento.
   Nada é enviado sozinho: quem está no caixa confere e aperta enviar no WhatsApp. */
(() => {
  if (window.__mauroWhatsVenda) return; window.__mauroWhatsVenda = true;
  const W = window, D = document, byId = id => D.getElementById(id);
  /* funções e dados do pdv.html (mesmo documento): cfg, brl, dt, pad, itemLinha, pagTxt, partesPag, economia */
  const ok = () => typeof cfg !== 'undefined' && typeof brl === 'function' && typeof itemLinha === 'function'; // eslint-disable-line no-undef
  if (!ok() || typeof W.showDone !== 'function') return;

  const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1.4-4.2A8 8 0 1 1 8.6 19z"/><path d="M9.5 9.5c0 2.5 2.5 5 5 5l1-1.2-1.8-.9-.8.8a4 4 0 0 1-2.1-2.1l.8-.8-.9-1.8z"/></svg>';
  const css = D.createElement('style'); css.id = 'mauroWhatsCss';
  css.textContent = `.wvbox{display:flex;gap:.5rem;align-items:flex-end;flex-wrap:wrap;margin-top:.6rem;padding:.6rem .7rem;border:1px solid #cfe9d6;background:#f1fbf4;border-radius:12px}
.wvbox[hidden]{display:none}.wvbox label{flex:1 1 180px;font-weight:650;font-size:.9rem}.wvbox input{display:block;width:100%;margin-top:.3rem}
.wvbox .hint{flex-basis:100%;margin:0;font-size:.82rem}button.wvgo{background:#1f9d55!important;color:#fff!important;border-color:#1f9d55!important;opacity:1!important}button.wvgo svg,button.wvbtn svg{vertical-align:-.25rem;margin-right:.25rem}`;
  D.head.appendChild(css);

  /* texto da notinha (o WhatsApp mostra *assim* em negrito) */
  function texto(s) {
    /* eslint-disable no-undef */
    const L = ['*' + (cfg.nome || 'Mauro Rações') + '*', 'Venda nº ' + pad(s.n) + ' · ' + dt(s.at).replace(',', ''), '', '*Itens:*'];
    for (const i of s.itens) L.push('• ' + itemLinha(i).replace(' × ', 'x ') + ' — ' + brl(i.total));
    L.push('');
    if (s.desc) { L.push('Subtotal: ' + brl(s.sub)); L.push('Desconto: − ' + brl(s.desc)); }
    L.push('*Total: ' + brl(s.total) + '*');
    const partes = typeof partesPag === 'function' && s.pag === 'Dividido' ? partesPag(s) : null;
    if (partes) L.push('*Pagamento:* ' + partes.map(p => p.pag + (p.parc > 1 ? ' ' + p.parc + 'x' : '') + ' ' + brl(p.valor)).join(' + '));
    else L.push('*Pagamento:* ' + (typeof pagTxt === 'function' ? pagTxt(s) : s.pag) + (s.parc > 1 ? ' de ' + brl(s.total / s.parc) : ''));
    if (s.troco) L.push('Recebido ' + brl(s.rec) + ' · troco ' + brl(s.troco));
    if (s.pag === 'Fiado' && !s.pago) L.push('Fica para pagar depois (fiado).');
    if (s.ped) L.push('Pedido iFood: ' + s.ped);
    const eco = typeof economia === 'function' ? economia(s) : 0;
    if (eco) L.push('Você economizou ' + brl(eco) + ' com promoções!');
    L.push('', 'Obrigado pela preferência!');
    if (cfg.end) L.push(cfg.end);
    /* eslint-enable no-undef */
    return L.join('\n');
  }
  const numero = raw => { let d = String(raw || '').replace(/\D/g, ''); if (d.length === 10 || d.length === 11) d = '55' + d; return d.length >= 12 && d.length <= 13 ? d : ''; };
  const fmtFone = v => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length > 6 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, d.length - 4) + '-' + d.slice(-4) : d.length > 2 ? '(' + d.slice(0, 2) + ') ' + d.slice(2) : d; };

  /* põe o botão logo depois do "Imprimir cupom" do diálogo aberto */
  function addBotao(printId, s) {
    const pr = byId(printId); if (!pr || !s || s.cancelada || byId('wvBtn')) return;
    const b = D.createElement('button'); b.type = 'button'; b.className = 'mini wvbtn'; b.id = 'wvBtn'; b.style.marginTop = pr.style.marginTop; b.style.marginLeft = '.4rem';
    b.innerHTML = ICON + 'Mandar no WhatsApp';
    const box = D.createElement('div'); box.className = 'wvbox'; box.hidden = true;
    box.innerHTML = '<label>Celular do cliente<input id="wvFone" inputmode="tel" maxlength="16" placeholder="(83) 99999-9999" autocomplete="off"></label>' +
      '<button type="button" class="mini wvgo" id="wvGo">' + ICON + 'Abrir WhatsApp</button>' +
      '<p class="hint">Sem número, o WhatsApp abre para você escolher o contato. Confira a mensagem e aperte enviar.</p>';
    pr.after(b); (pr.parentElement.classList.contains('vdacts') ? pr.parentElement : b).after(box);
    const fone = box.querySelector('#wvFone');
    fone.addEventListener('input', () => { fone.value = fmtFone(fone.value); });
    const abrir = () => {
      const n = numero(fone.value);
      if (fone.value.trim() && !n) { fone.focus(); if (typeof feedback === 'function') feedback('Celular incompleto. Use DDD + número.', true); return; } // eslint-disable-line no-undef
      W.open('https://wa.me/' + n + '?text=' + encodeURIComponent(texto(s)), '_blank', 'noopener');
    };
    b.addEventListener('click', () => { box.hidden = !box.hidden; if (!box.hidden) fone.focus(); });
    box.querySelector('#wvGo').addEventListener('click', abrir);
    fone.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); abrir(); } });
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
