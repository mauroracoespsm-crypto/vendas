/* Abrir saco direto no caixa (28/12/2026). Injetado pelo index.html na aba PDV; o pdv.html continua intocado.
   Item a granel com "estoque insuficiente" na Venda atual ganha um botão discreto "Abrir saco de 25 kg".
   REGRA DO DONO: o saco aberto é sempre o de MAIOR kg do produto. Se ele estiver zerado, o caixa só avisa:
   nunca abre um saco menor no lugar. O lançamento é o mesmo do "Abrir saco" da tela Produtos (openAbrir). */
(() => {
  if (window.__mauroAbrirSaco) return; window.__mauroAbrirSaco = true;
  const W = window, D = document, byId = id => D.getElementById(id);
  /* eslint-disable no-undef */
  if (typeof W.renderCart !== 'function' || typeof apById !== 'function') return;

  const css = D.createElement('style'); css.id = 'mauroAbrirSacoCss';
  css.textContent = `.citem .absaco{grid-column:1/-1}
.citem .absaco .mini{background:#fff8e1;border:1px solid #ecd48a;color:#6b4e00;font-weight:650}
.citem .absaco small{color:var(--muted);font-size:.78rem}
.absres{list-style:none;margin:.8rem 0 0;padding:0}.absres li{display:flex;justify-content:space-between;gap:1rem;padding:.45rem 0;border-top:1px solid var(--line)}`;
  D.head.appendChild(css);

  /* sacos fechados que ainda dá para abrir: desconta os que estão nesta mesma venda */
  const livres = (p, a) => {
    const est = a.estoque || 0, linha = {pid:p.id, aid:a.id, tipo:'un'};
    const naVenda = cart.filter(c => c.tipo === 'un' && c.pid === p.id && c.aid === a.id).reduce((n, c) => n + c.qtd, 0);
    return Math.min(est, estoqueDe(linha) - naVenda);
  };
  /* só os sacos do maior peso cadastrado (mais de um quando há dois tipos com o mesmo peso) */
  function maior(p) {
    const peso = Math.max(0, ...p.apres.map(a => a.peso || 0));
    return peso ? {peso, sacos:p.apres.filter(a => a.peso === peso && livres(p, a) >= 1)} : null;
  }

  function abrir(pid) {
    const p = prodById(pid), m = p && maior(p); if (!m || !m.sacos.length) return W.renderCart();
    const kg = kgTxt(m.peso), antes = p.granel.estoque || 0;
    openDlg('Abrir saco de ' + kg, '<p>Abrir <b>1 saco de ' + kg + '</b> de <b>' + esc(p.nome) + '</b> para o granel?</p>' +
      (m.sacos.length > 1 ? '<label style="margin-top:.6rem">Qual saco<select id="absQ">' + m.sacos.map(a => '<option value="' + a.id + '">' + esc(apNome(a)) + '</option>').join('') + '</select></label>' : '') +
      '<ul class="absres"><li><span>Sacos fechados</span><b id="absF"></b></li><li><span>Granel</span><b>' + kgTxt(antes) + ' → ' + kgTxt(r3(antes + m.peso)) + '</b></li></ul>',
      'Abrir saco de ' + kg, () => {
        /* a nuvem pode ter mudado o estoque com a janela aberta: confere tudo de novo */
        const p = prodById(pid), n = p && maior(p), id = escolhido();
        const a = n && n.peso === m.peso && n.sacos.find(x => x.id === id);
        if (!a) return dlgErr('O estoque deste saco mudou. Feche e confira de novo.');
        a.estoque -= 1; p.granel.estoque = r3((p.granel.estoque || 0) + a.peso); if (a.custo) p.granel.custoKg = r2(a.custo / a.peso);
        addMov(p, 'abertura', -1, 'Aberto para granel', apNome(a), 'un'); addMov(p, 'abertura', a.peso, 'Veio de 1 saco(s) de ' + apNome(a), 'granel', 'kg');
        saveAll(); sound('ok'); feedback('Saco de ' + kg + ' aberto: +' + kg + ' no granel.'); W.renderCart();
      });
    const escolhido = () => byId('absQ') ? byId('absQ').value : m.sacos[0].id;
    const mostra = () => { const e = apById(p, escolhido()).estoque; byId('absF').textContent = nTxt(e) + ' → ' + nTxt(e - 1); };
    /* celular e tablet em pé: ao fechar, o PDV foca a busca e a tela pula para o topo; volta para a venda */
    if (innerWidth <= 1100) byId('dlg').addEventListener('close', () => setTimeout(() => {
      if (D.activeElement === byId('busca')) D.activeElement.blur();
      if (byId('citems')) byId('citems').scrollIntoView({block:'center'});
    }, 60), {once:true});
    if (byId('absQ')) byId('absQ').addEventListener('change', mostra); else byId('dlgOk').focus();
    mostra();
  }

  const orig = W.renderCart;
  W.renderCart = function () {
    const r = orig.apply(this, arguments), box = byId('citems'); if (!box) return r;
    /* cada linha tem o botão de remover com a posição do item na venda */
    box.querySelectorAll('.citem').forEach(el => {
      const x = el.querySelector('[data-ca="x"]'), c = x && cart[+x.dataset.ci];
      if (!c || c.tipo !== 'granel' || baixa(c) <= estoqueDe(c) + 1e-9) return;
      const m = maior(prodById(c.pid)); if (!m) return;
      const d = D.createElement('div'); d.className = 'absaco';
      d.innerHTML = m.sacos.length ? '<button type="button" class="mini">' + ic('cut') + ' Abrir saco de ' + kgTxt(m.peso) + '</button>'
        : '<small>Sem saco de ' + kgTxt(m.peso) + ' fechado no estoque para abrir.</small>';
      if (m.sacos.length) d.firstChild.addEventListener('click', () => abrir(c.pid));
      el.querySelector('.ctl').before(d);
    });
    return r;
  };
  /* eslint-enable no-undef */
  if (byId('citems')) W.renderCart();
})();
