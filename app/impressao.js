/* Imprimir a notinha no computador da loja (19/12/2026). Injetado pelo index.html na aba PDV; o pdv.html continua intocado.
   Cada aparelho escolhe em Configurações → "Impressão da notinha":
   - "Imprimir neste aparelho" (padrão): tudo como sempre foi.
   - "Mandar para o computador da loja": no tablet/celular, "Imprimir cupom" manda a notinha pronta para a fila
     (tabela pdv_impressao no banco Mauro Vendas, migration 019) usando o login da Nuvem do PDV.
   - "Este é o computador da impressora": o computador pergunta à fila a cada 3 s e imprime sozinho o que chegou,
     com o papel e a letra configurados nele. Para sair sem a janela "Imprimir", o navegador precisa ser aberto com
     --kiosk-printing (explicado na própria tela).
   Sem internet ou sem Nuvem, o tablet avisa e oferece "Imprimir aqui". */
(() => {
  if (window.__mauroImpressao) return; window.__mauroImpressao = true;
  const W = window, D = document, byId = id => D.getElementById(id);
  const SB = 'https://enjzzwhjvgxiihmteuyu.supabase.co', KEY = 'sb_publishable_nfrKVSYJD-rK8gltOxMVDA_wS-Nh5-Y';
  const CFG = 'mauro.impressao', SESS = 'mauro.nuvem.sessao';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  const ler = () => { try { return Object.assign({modo:'aqui', nome:''}, JSON.parse(localStorage.getItem(CFG) || '{}')); } catch { return {modo:'aqui', nome:''}; } };
  const grava = o => localStorage.setItem(CFG, JSON.stringify(Object.assign(ler(), o)));
  const logado = () => !!localStorage.getItem(SESS);
  const tipo = () => /iPad|Tablet|Android(?!.*Mobile)/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'Tablet' : /Mobi|iPhone|Android/i.test(navigator.userAgent) ? 'Celular' : 'Computador';
  const nomeAparelho = () => (ler().nome || tipo()).slice(0, 60);
  const hora = iso => { try { return new Date(iso).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}); } catch { return ''; } };
  const dia = iso => { try { const d = new Date(iso), h = new Date(); return d.toDateString() === h.toDateString() ? 'hoje ' + hora(iso) : d.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit'}) + ' ' + hora(iso); } catch { return ''; } };
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 9V3h10v6M7 17H4v-7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v7h-3"/><rect x="7" y="14" width="10" height="7"/></svg>';

  /* ---------- banco (mesma sessão da Nuvem do PDV) ---------- */
  async function api(path, {method = 'GET', body, prefer} = {}) {
    if (typeof W.mauroNuvemToken !== 'function') throw Object.assign(Error('login'), {login:true});
    const h = {apikey:KEY, Authorization:'Bearer ' + await W.mauroNuvemToken(), 'Content-Type':'application/json'};
    if (prefer) h.Prefer = prefer;
    const r = await fetch(SB + '/rest/v1/' + path, {method, headers:h, body:body === undefined ? undefined : JSON.stringify(body)});
    if (r.status === 401 || r.status === 403) throw Object.assign(Error('acesso'), {acesso:true});
    if (r.status === 404) throw Object.assign(Error('fila'), {semFila:true});
    if (!r.ok) throw Error('erro ' + r.status);
    const t = await r.text(); return t ? JSON.parse(t) : null;
  }

  /* só deixa passar o que uma notinha tem (texto, negrito, linhas); nada de script, link ou imagem */
  const TAGS = new Set(['DIV', 'SPAN', 'B', 'STRONG', 'I', 'SMALL', 'BR', 'HR', 'P']);
  function limpa(html) {
    const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html'), raiz = doc.body.firstChild;
    (function pass(el) {
      for (const n of [...el.childNodes]) {
        if (n.nodeType === 3) continue;
        if (n.nodeType !== 1 || !TAGS.has(n.tagName)) { if (n.nodeType === 1 && !/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|IMG|SVG|LINK|META)$/.test(n.tagName)) { pass(n); n.replaceWith(...n.childNodes); } else n.remove(); continue; }
        for (const a of [...n.attributes]) {
          const ok = a.name === 'class' ? /^[\w\s-]*$/.test(a.value) : a.name === 'style' ? !/url\s*\(|expression|@import|[<>]/i.test(a.value) : false;
          if (!ok) n.removeAttribute(a.name);
        }
        pass(n);
      }
    })(raiz);
    return raiz.innerHTML;
  }

  /* ---------- estilos ---------- */
  const css = D.createElement('style'); css.id = 'mauroImpCss';
  css.textContent = `
#impAviso{position:fixed;inset:auto auto 1rem 50%;margin:0;transform:translateX(-50%);z-index:9980;width:min(440px,calc(100vw - 24px));background:#fff;color:#162042;
  border:1px solid #dce1ec;border-radius:16px;box-shadow:0 14px 40px rgba(23,33,135,.25);padding:.85rem 1rem;display:flex;gap:.8rem;align-items:flex-start;animation:impIn .22s ease-out}
#impAviso[hidden]{display:none}
@keyframes impIn{from{opacity:0;transform:translate(-50%,12px)}to{opacity:1;transform:translate(-50%,0)}}
#impAviso .ic{flex:none;width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:#edf0ff;color:#172187}
#impAviso .ic svg{width:24px;height:24px}
#impAviso.ok .ic{background:#dff4e8;color:#14613d}#impAviso.erro .ic{background:#fdecee;color:#a42635}
#impAviso .tx{flex:1;min-width:0}
#impAviso b{display:block;font-size:1rem}
#impAviso small{display:block;color:#526079;margin-top:.15rem;line-height:1.3}
#impAviso .bt{display:flex;gap:.4rem;margin-top:.55rem;flex-wrap:wrap}
#impAviso .gira{display:inline-block;width:.8em;height:.8em;border:2px solid #c9cfe6;border-top-color:#172187;border-radius:50%;animation:impGira .8s linear infinite;vertical-align:-.05em;margin-right:.3em}
@keyframes impGira{to{transform:rotate(360deg)}}
#impPill{position:fixed;left:12px;bottom:12px;z-index:9970;display:flex;align-items:center;gap:.4rem;background:#fff;border:1px solid #b9dfc9;color:#14613d;
  border-radius:999px;padding:.3rem .7rem .3rem .45rem;font-weight:700;font-size:.82rem;box-shadow:0 6px 18px rgba(20,97,61,.18);cursor:pointer}
#impPill svg{width:18px;height:18px}
#impPill .pt{width:.55rem;height:.55rem;border-radius:50%;background:#1fa463;box-shadow:0 0 0 3px #dff4e8}
#impPill.erro{border-color:#f0b9c0;color:#a42635}#impPill.erro .pt{background:#a42635;box-shadow:0 0 0 3px #fdecee}
#impPill[hidden]{display:none}
#impTela{position:fixed;inset:0;z-index:9990;background:rgba(10,14,40,.5);display:grid;place-items:center;padding:12px}
#impTela[hidden]{display:none}
#impTela .bx{background:#fff;color:#162042;border-radius:20px;width:min(560px,100%);max-height:100%;overflow:auto;padding:1.1rem 1.2rem;box-shadow:0 20px 60px rgba(0,0,0,.3)}
#impTela h2{display:flex;align-items:center;gap:.5rem;color:#172187;font-size:1.15rem;margin:0 0 .3rem}
#impTela h2 svg{width:24px;height:24px}
#impTela .li{display:flex;align-items:center;gap:.6rem;border-top:1px solid #eef0f5;padding:.5rem 0}
#impTela .li .t{flex:1;min-width:0}#impTela .li small{color:#526079;display:block}
#impTela .vz{color:#526079;padding:1rem 0;text-align:center}
#impTela .rod{display:flex;justify-content:flex-end;gap:.5rem;margin-top:.7rem}
#impCfgBox .op{display:flex;gap:.55rem;align-items:flex-start;border:1px solid #dce1ec;border-radius:12px;padding:.55rem .7rem;margin-top:.45rem;cursor:pointer;font-weight:400}
#impCfgBox .op:has(input:checked){border-color:#172187;background:#f6f7ff;box-shadow:inset 0 0 0 1px #172187}
#impCfgBox .op input{margin-top:.2rem}
#impCfgBox .op b{display:block;color:#162042}
#impCfgBox .op small{display:block;color:#526079;line-height:1.3}
#impCfgBox .ex{margin-top:.6rem;padding:.6rem .75rem;border-radius:12px;background:#f6f7fc;font-size:.88rem;line-height:1.4}
#impCfgBox .ex.av{background:#fff3c7;color:#634600}
#impCfgBox code{display:block;margin-top:.35rem;padding:.4rem .5rem;background:#fff;border:1px solid #dce1ec;border-radius:8px;font-size:.78rem;word-break:break-all;user-select:all}
#impCfgBox .bts{display:flex;gap:.45rem;flex-wrap:wrap;margin-top:.6rem}
@media print{#impAviso,#impPill,#impTela{display:none!important}}`;
  D.head.appendChild(css);

  const origPrint = W.print.bind(W);
  const papelLetra = () => { try { return (cfg.papel === '58' ? 'p58' : 'p80') + ' f-' + (['normal', 'negrito', 'forte'].includes(cfg.letra) ? cfg.letra : 'negrito'); } catch { return 'p80 f-negrito'; } };

  /* QR code do Pix (app/pix.js): na notinha ele viaja como texto, em .qrpix, e vira desenho só na hora de imprimir */
  function sai() {
    const c = byId('cupom');
    if (c && W.mauroPixQrPapel) c.querySelectorAll('.qrpix').forEach(e => { const t = e.textContent.trim(); if (/^000201[\x20-\x7e]{20,600}$/.test(t)) try { e.innerHTML = W.mauroPixQrPapel(t, c.classList.contains('p58') ? 41 : 65); } catch (x) { console.warn(x); } });
    return origPrint();
  }

  /* ---------- aviso do tablet/celular ---------- */
  let aviso, vigia = 0;
  function mostra(estado, titulo, texto, botoes) {
    if (!aviso) { aviso = D.createElement('div'); aviso.id = 'impAviso'; aviso.setAttribute('role', 'status'); D.body.appendChild(aviso); }
    aviso.className = estado; aviso.hidden = false;
    /* com o QR do Pix aberto o aviso vai para cima, para não cobrir os botões de baixo */
    const px = byId('pixTela'); aviso.style.inset = px && !px.hidden ? '.5rem auto auto 50%' : '';
    /* a tela "Venda finalizada" é um diálogo modal, que trava o resto da página: o aviso entra nele e sobe para a
       camada do topo (popover), para ficar por cima e os botões funcionarem */
    const pai = D.querySelector('dialog[open]') || D.body;
    if (aviso.showPopover) { aviso.setAttribute('popover', 'manual'); try { if (aviso.matches(':popover-open')) aviso.hidePopover(); } catch {} }
    if (aviso.parentNode !== pai) pai.appendChild(aviso);
    if (aviso.showPopover) try { aviso.showPopover(); } catch {}
    /* fechou a tela da venda ("Nova venda") com o aviso aberto: o aviso continua, agora na página */
    if (pai !== D.body && !pai.__impVolta) { pai.__impVolta = true; pai.addEventListener('close', () => { pai.__impVolta = false; if (aviso.hidden || aviso.parentNode !== pai) return; const b = aviso.querySelector('.bt'); mostra(aviso.className, aviso.querySelector('b').innerHTML, aviso.querySelector('small').innerHTML); if (b) aviso.querySelector('.tx').appendChild(b); }, {once:true}); }
    aviso.innerHTML = '<div class="ic">' + ICON + '</div><div class="tx"><b>' + titulo + '</b><small>' + texto + '</small><div class="bt"></div></div>';
    const bt = aviso.querySelector('.bt');
    for (const [txt, cls, fn] of botoes || []) { const b = D.createElement('button'); b.type = 'button'; b.className = 'mini ' + (cls || ''); b.textContent = txt; b.onclick = fn; bt.appendChild(b); }
    if (!bt.children.length) bt.remove();
  }
  const fecha = () => { clearTimeout(vigia); vigia = 0; if (aviso) { try { if (aviso.hidePopover && aviso.matches(':popover-open')) aviso.hidePopover(); } catch {} aviso.hidden = true; } };

  async function enviar(html, aqui) {
    const nv = (html.match(/Venda N[ºo°]:?\s*(\d+)/i) || [])[1];
    const titulo = nv ? 'Venda nº ' + nv : /LISTA DE COMPRAS/.test(html) ? 'Lista de compras' : /TESTE DE IMPRESS/.test(html) ? 'Teste de impressão' : /class="qrpix"/.test(html) ? 'QR code do Pix' : 'Notinha';
    const imprimirAqui = ['Imprimir aqui', '', () => { fecha(); aqui(); }];
    if (!logado()) return mostra('erro', 'Entre na Nuvem para mandar ao computador', 'Este aparelho está configurado para imprimir no computador da loja, mas não está na Nuvem (botão Nuvem na barra).', [imprimirAqui, ['Fechar', 'ghost', fecha]]);
    mostra('', '<span class="gira"></span>Mandando para o computador…', esc(titulo), [imprimirAqui]);
    let id;
    try { const r = await api('pdv_impressao', {method:'POST', body:{html, titulo, origem:nomeAparelho()}, prefer:'return=representation'}); id = r && r[0] && r[0].id; if (!id) throw Error('sem id'); }
    catch (e) {
      return mostra('erro', e.semFila ? 'Fila de impressão ainda não ligada' : e.login || e.acesso ? 'Entre na Nuvem de novo' : 'Sem internet agora',
        e.semFila ? 'O banco ainda não tem a fila de impressão.' : e.login || e.acesso ? 'A sessão da Nuvem venceu. Toque em Nuvem na barra e entre de novo.' : 'A notinha não foi para o computador. Pode imprimir aqui ou tentar de novo.',
        [imprimirAqui, ['Tentar de novo', 'primary', () => enviar(html, aqui)], ['Fechar', 'ghost', fecha]]);
    }
    mostra('', '<span class="gira"></span>Na fila do computador', esc(titulo) + ' · esperando o computador da loja imprimir.', [['Fechar', 'ghost', fecha]]);
    const ini = Date.now();
    const confere = async () => {
      vigia = 0;
      try {
        const r = await api('pdv_impressao?id=eq.' + id + '&select=impresso_em,impresso_por');
        if (r && r[0] && r[0].impresso_em) { mostra('ok', 'Impresso no computador ✓', esc(titulo) + ' saiu em ' + esc(r[0].impresso_por || 'computador') + ' às ' + hora(r[0].impresso_em) + '.', []); vigia = setTimeout(fecha, 5000); return; }
      } catch {}
      if (Date.now() - ini > 25000) return mostra('erro', 'O computador ainda não pegou a notinha', 'Ela fica na fila por 30 min. Confira se o computador da loja está ligado com o app aberto.', [imprimirAqui, ['Fechar', 'ghost', fecha]]);
      vigia = setTimeout(confere, 2000);
    };
    vigia = setTimeout(confere, 1500);
  }

  /* toda impressão do PDV passa por aqui (printSale e Lista de compras chamam window.print) */
  W.print = function () {
    const c = byId('cupom'), html = c ? c.innerHTML.trim() : '';
    if (ler().modo !== 'enviar' || !html) return sai();
    clearTimeout(vigia); enviar(html, () => { if (c) c.innerHTML = html; sai(); });
  };

  /* ---------- computador da impressora ---------- */
  let ticker = null, ocupado = false, ultimo = null, falha = '', feitas = 0, pill;
  /* aviso "Impressora da loja" na barra de cima do app (fora do PDV); sem a barra, num cantinho da tela */
  const PAI = (() => { try { const p = W.parent; return p !== W && p.document.querySelector('#bar .right') ? p.document : null; } catch { return null; } })();
  function pillAtualiza() {
    const est = ler().modo === 'estacao';
    if (!est) { if (pill) pill.hidden = true; return; }
    if (!pill) {
      const doc = PAI || D; pill = doc.createElement('button'); pill.type = 'button'; pill.id = 'impPill';
      if (PAI) {
        if (!PAI.getElementById('impPillCss')) { const st = PAI.createElement('style'); st.id = 'impPillCss'; st.textContent = `
#impPill{-webkit-app-region:no-drag;display:flex;align-items:center;gap:7px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:6px 10px;font:700 13px/1 inherit;font-family:inherit;cursor:pointer;white-space:nowrap}
#impPill:hover{background:rgba(255,255,255,.16)}#impPill[hidden]{display:none}
#impPill svg{width:17px;height:17px;flex:none}#impPill .pt{width:8px;height:8px;border-radius:50%;background:#3ddc84;flex:none}
#impPill.erro .pt{background:#ff6b6b}
@media (max-width:900px){#impPill .tx{display:none}}`; PAI.head.appendChild(st); }
        const r = PAI.querySelector('#bar .right'); r.insertBefore(pill, PAI.getElementById('nv') || r.firstChild);
      } else D.body.appendChild(pill);
      pill.onclick = () => { if (PAI) { const a = PAI.querySelector('nav a[data-tab=pdv]'); if (a && !a.hasAttribute('aria-current')) a.click(); } fila(); };
    }
    pill.hidden = false; pill.className = falha ? 'erro' : '';
    pill.innerHTML = '<span class="pt"></span>' + ICON + '<span class="tx">' + (falha ? esc(falha) : 'Impressora' + (ultimo ? ' · ' + hora(ultimo) : '')) + '</span>';
    pill.title = falha ? falha : 'Este computador imprime as notinhas mandadas pelo tablet e celular' + (ultimo ? ' (última às ' + hora(ultimo) + ')' : '') + '. Clique para ver a fila.';
  }
  async function imprimeJob(j) {
    const c = byId('cupom'); if (!c) return;
    c.innerHTML = limpa(j.html); c.className = papelLetra();
    try { sai(); } catch (e) { console.warn(e); }
    ultimo = new Date().toISOString(); feitas++;
    await new Promise(r => setTimeout(r, 400));
  }
  async function ciclo() {
    if (ocupado || ler().modo !== 'estacao') return;
    if (!logado()) { falha = 'Impressora: entre na Nuvem'; return pillAtualiza(); }
    ocupado = true;
    try {
      const jobs = await api('rpc/pdv_impressao_pegar', {method:'POST', body:{p_estacao:nomeAparelho()}}) || [];
      falha = ''; for (const j of jobs) await imprimeJob(j);
      if (jobs.length && tela && !tela.hidden) fila();
    } catch (e) { falha = e.login || e.acesso ? 'Impressora: entre na Nuvem' : e.semFila ? 'Impressora: fila não ligada' : 'Impressora: sem internet'; }
    finally { ocupado = false; pillAtualiza(); }
  }
  function liga() {
    if (ler().modo !== 'estacao') { if (ticker) { ticker.terminate ? ticker.terminate() : clearInterval(ticker); ticker = null; } return pillAtualiza(); }
    if (!ticker) {
      /* o relógio fica num "worker": assim o navegador não atrasa a fila quando o app está minimizado */
      try { const u = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),3000)'], {type:'text/javascript'})); ticker = new Worker(u); ticker.onmessage = ciclo; }
      catch { ticker = setInterval(ciclo, 3000); }
    }
    pillAtualiza(); ciclo();
  }
  W.addEventListener('online', () => ciclo());

  /* lista das últimas notinhas (no computador da impressora e em quem quiser conferir) */
  let tela;
  async function fila() {
    if (!tela) { tela = D.createElement('div'); tela.id = 'impTela'; tela.addEventListener('click', e => { if (e.target === tela) tela.hidden = true; }); D.body.appendChild(tela); }
    tela.hidden = false;
    const topo = '<h2>' + ICON + 'Fila de impressão</h2><p style="margin:0;color:#526079;font-size:.88rem">Notinhas mandadas pelo tablet e celular nos últimos 7 dias.</p>';
    tela.innerHTML = '<div class="bx">' + topo + '<div class="vz"><span class="gira"></span>Carregando…</div></div>';
    let itens = [];
    try { itens = await api('pdv_impressao?select=id,titulo,origem,criado,impresso_em,impresso_por&order=id.desc&limit=20') || []; }
    catch (e) { tela.innerHTML = '<div class="bx">' + topo + '<div class="vz">' + (e.login || e.acesso ? 'Entre na Nuvem para ver a fila.' : 'Sem internet agora.') + '</div><div class="rod"><button type="button" class="mini" id="impFecha">Fechar</button></div></div>'; byId('impFecha').onclick = () => { tela.hidden = true; }; return; }
    const est = ler().modo === 'estacao';
    tela.innerHTML = '<div class="bx">' + topo + (itens.length ? itens.map(j => '<div class="li"><div class="t"><b>' + esc(j.titulo || 'Notinha') + '</b><small>de ' + esc(j.origem || '?') + ' · ' + dia(j.criado) + ' · ' +
      (j.impresso_em ? '<span style="color:#14613d">impressa ' + hora(j.impresso_em) + '</span>' : '<span style="color:#a42635">não impressa</span>') + '</small></div>' +
      (est ? '<button type="button" class="mini" data-rp="' + j.id + '">' + (j.impresso_em ? 'Imprimir de novo' : 'Imprimir') + '</button>' : '') + '</div>').join('') : '<div class="vz">Nenhuma notinha ainda.</div>') +
      '<div class="rod"><button type="button" class="mini primary" id="impFecha">Fechar</button></div></div>';
    byId('impFecha').onclick = () => { tela.hidden = true; };
    tela.querySelectorAll('[data-rp]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { const r = await api('pdv_impressao?id=eq.' + b.dataset.rp + '&select=html'); if (r && r[0]) { tela.hidden = true; await imprimeJob(r[0]); pillAtualiza(); } }
      catch { b.disabled = false; b.textContent = 'Sem internet'; }
    });
  }
  W.mauroImpressaoFila = fila;

  /* ---------- Configurações do PDV: quadro "Impressão da notinha" ---------- */
  function cfgBox() {
    const f = byId('cfgForm'); if (!f || byId('impCfgBox')) return;
    const fs = D.createElement('fieldset'); fs.className = 'part'; fs.id = 'impCfgBox';
    const alvo = byId('pxCfgBox') ? byId('pxCfgBox').nextSibling : f.children[2]; f.insertBefore(fs, alvo || null);
    desenha(fs);
  }
  function desenha(fs) {
    const c = ler(), op = (v, t, s) => '<label class="op"><input type="radio" name="impModo" value="' + v + '"' + (c.modo === v ? ' checked' : '') + '><span><b>' + t + '</b><small>' + s + '</small></span></label>';
    let extra = '';
    if (c.modo === 'enviar') extra = logado()
      ? '<div class="ex">Ao tocar em <b>Imprimir cupom</b>, a notinha vai pela internet para o computador da loja e sai na impressora dele. Se não der, aparece o botão <b>Imprimir aqui</b>.</div>'
      : '<div class="ex av"><b>Falta entrar na Nuvem</b> (botão Nuvem na barra), com a mesma conta do computador da loja.</div>';
    else if (c.modo === 'estacao') extra = (logado() ? '' : '<div class="ex av"><b>Falta entrar na Nuvem</b> (botão Nuvem na barra) neste computador.</div>') +
      '<div class="ex">Deixe o app aberto neste computador (pode ficar minimizado). As notinhas do tablet e do celular saem aqui, com o papel e a letra escolhidos acima.' +
      '<br><b>Para sair direto, sem a janela "Imprimir":</b> feche o Chrome por completo e abra pelo atalho com este comando (a impressora da notinha precisa ser a padrão do Windows):' +
      '<code>"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk-printing --app=' + esc(location.href.replace(/pdv\.html.*$/, '')) + '</code></div>';
    fs.innerHTML = '<legend>Impressão da notinha</legend><p class="hint" style="margin-top:0">Onde a notinha sai quando este aparelho manda imprimir.</p>' +
      op('aqui', 'Imprimir neste aparelho', 'Como sempre foi: abre a impressão aqui mesmo.') +
      op('enviar', 'Mandar para o computador da loja', 'Para o tablet e o celular: a notinha sai na impressora do computador.') +
      op('estacao', 'Este é o computador da impressora', 'Imprime sozinho as notinhas que chegarem do tablet e do celular.') +
      '<label style="margin-top:.6rem">Nome deste aparelho (aparece na fila)<input id="impNome" maxlength="40" placeholder="' + esc(tipo()) + '" value="' + esc(c.nome) + '"></label>' + extra +
      '<div class="bts">' + (c.modo !== 'aqui' ? '<button type="button" class="mini" id="impTeste">' + (c.modo === 'estacao' ? 'Imprimir teste' : 'Mandar notinha de teste') + '</button><button type="button" class="mini" id="impVerFila">Ver fila</button>' : '') + '</div>';
    fs.querySelectorAll('input[name=impModo]').forEach(r => r.onchange = () => { grava({modo:r.value}); desenha(fs); liga(); });
    byId('impNome').onchange = e => { grava({nome:e.target.value.trim()}); };
    if (byId('impVerFila')) byId('impVerFila').onclick = fila;
    if (byId('impTeste')) byId('impTeste').onclick = () => {
      const agora = new Date().toLocaleString('pt-BR');
      const html = '<div style="text-align:center"><b>TESTE DE IMPRESSÃO</b><br>' + esc(nomeAparelho()) + '<br>' + esc(agora) + '</div><hr><div style="text-align:center">Se você está lendo isto, a notinha chegou na impressora.</div>';
      if (ler().modo === 'estacao') imprimeJob({html}).then(pillAtualiza);
      else { const c = byId('cupom'); c.innerHTML = html; c.className = papelLetra(); W.print(); }
    };
  }
  const tabCfg = byId('tab-cfg'); if (tabCfg) { new MutationObserver(cfgBox).observe(tabCfg, {childList:true}); cfgBox(); }
  W.addEventListener('storage', e => { if (e.key === CFG || e.key === SESS) { liga(); const fs = byId('impCfgBox'); if (fs) desenha(fs); } });
  liga();
})();
