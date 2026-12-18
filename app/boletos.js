/* Boletos e fornecedores do PDV.
   Este arquivo é colocado DENTRO da página do PDV pelo app (index.html), sem mudar o pdv.html.
   - Religa a tela "Contas a pagar" que o PDV já tem (o menu ganha "Contas a pagar" e "Fornecedores").
   - "Ler boleto": leitor de código de barras (o mesmo do caixa), linha digitável colada/digitada,
     câmera ou foto. Tira do código: valor, vencimento e banco. Confere os dígitos verificadores.
   - Cadastro de fornecedores (lista "fornecedores", vai para a nuvem junto com as contas).
     O sistema aprende o boleto de cada fornecedor e sugere o fornecedor no próximo boleto.
   - Notas recebidas: as notas que a SEFAZ manda para o CNPJ da loja (servidor, função "nfe") viram
     contas a pagar (parcelas) e entrada no estoque, sem digitar. */
(() => {
  'use strict';
  if (window.__mauroBoletos) return;
  try { if (typeof contas === 'undefined' || typeof openConta !== 'function' || typeof renderFin !== 'function' || typeof store !== 'object') return; }
  catch { return; }
  window.__mauroBoletos = true;

  /* ================= leitura do código (padrão FEBRABAN) ================= */
  const BANCOS = {
    '001':'Banco do Brasil', '004':'Banco do Nordeste', '021':'Banestes', '033':'Santander', '037':'Banpará', '041':'Banrisul',
    '047':'Banese', '070':'BRB', '077':'Inter', '084':'Uniprime', '085':'Ailos', '104':'Caixa', '136':'Unicred', '197':'Stone',
    '208':'BTG Pactual', '212':'Banco Original', '237':'Bradesco', '246':'ABC Brasil', '260':'Nubank', '274':'Money Plus',
    '290':'PagBank', '323':'Mercado Pago', '332':'Acesso', '336':'C6 Bank', '341':'Itaú', '348':'XP', '380':'PicPay',
    '389':'Mercantil do Brasil', '403':'Cora', '422':'Safra', '536':'Neon', '612':'Guanabara', '623':'Pan', '633':'Rendimento',
    '637':'Sofisa', '655':'Banco BV', '707':'Daycoval', '735':'Neon', '746':'Modal', '748':'Sicredi', '752':'BNP Paribas', '756':'Sicoob'
  };
  const SEGMENTO = {1:'Prefeitura', 2:'Água e esgoto', 3:'Energia ou gás', 4:'Telefone e internet', 5:'Órgão do governo', 6:'Carnê / convênio', 7:'Multa de trânsito', 9:'Convênio do banco'};
  const so = s => String(s || '').replace(/\D/g, '');
  const mod10 = s => { let t = 0, p = 2; for (let i = s.length - 1; i >= 0; i--) { let x = +s[i] * p; t += x > 9 ? x - 9 : x; p = p === 2 ? 1 : 2; } return (10 - t % 10) % 10; };
  const mod11 = (s, banco) => { let t = 0, p = 2; for (let i = s.length - 1; i >= 0; i--) { t += +s[i] * p; p = p === 9 ? 2 : p + 1; } const r = t % 11;
    if (banco) { const d = 11 - r; return d === 0 || d === 10 || d === 11 ? 1 : d; } return r === 0 || r === 1 ? 0 : 11 - r; };
  const ymdOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  /* Fator de vencimento: dias desde 07/10/1997. Chegou a 9999 em 21/02/2025 e voltou a 1000 em 22/02/2025.
     Fica a data das duas contas que está mais perto de hoje. */
  function vencFator(f) {
    if (!f) return null;
    const add = (y, m, d, n) => new Date(y, m - 1, d + n, 12);
    const a = add(1997, 10, 7, f), b = add(2025, 2, 22, f - 1000), hoje = Date.now();
    return ymdOf(f >= 1000 && Math.abs(b - hoje) < Math.abs(a - hoje) ? b : a);
  }
  const barraBancoOk = b => b.length === 44 && b[0] !== '8' && mod11(b.slice(0, 4) + b.slice(5), true) === +b[4];
  const barraConvOk = b => {
    if (b.length !== 44 || b[0] !== '8') return false;
    const rest = b.slice(0, 3) + b.slice(4), id = b[2];
    return (id === '6' || id === '7') ? mod10(rest) === +b[3] : (id === '8' || id === '9') ? mod11(rest) === +b[3] : false;
  };
  const barraOk = b => barraBancoOk(b) || barraConvOk(b);
  /* chave de acesso da NF-e (44 números, no código de barras do DANFE):
     UF(2) AAMM(4) CNPJ do emitente(14) modelo(2) série(3) número(9) tipo(1) código(8) dígito(1) */
  const chaveOk = c => { if (!/^\d{44}$/.test(c) || !/^(1[1-7]|2[1-9]|3[1235]|4[1-3]|5[0-3])$/.test(c.slice(0, 2)) || !/^(55|65|57|67)$/.test(c.slice(20, 22))) return false;
    let t = 0, p = 2; for (let i = 42; i >= 0; i--) { t += +c[i] * p; p = p === 9 ? 2 : p + 1; } const r = t % 11; return (r < 2 ? 0 : 11 - r) === +c[43]; };
  const codigoOk = c => barraOk(c) || chaveOk(c);
  const lerChave = c => ({tipo:'nfe', chave:c, cnpj:c.slice(6, 20), mes:c.slice(4, 6) + '/20' + c.slice(2, 4), modelo:c.slice(20, 22), serie:+c.slice(22, 25), numero:+c.slice(25, 34)});
  const numNota = n => Number(n).toLocaleString('pt-BR');
  /* Aceita: código de barras (44), linha digitável de boleto de banco (47) ou de conta de consumo (48). */
  function lerCodigo(txt) {
    const d = so(txt);
    if (!d) return {erro:'Digite, cole ou passe o leitor no código do boleto.'};
    let barras = '', linha = '', aviso = '';
    if (d.length === 44) {
      barras = d;
      if (!barraOk(d)) return chaveOk(d) ? lerChave(d) : {erro:'O código não confere (algum número trocado). Leia de novo.'};
    } else if (d.length === 47) {
      const c1 = d.slice(0, 9), c2 = d.slice(10, 20), c3 = d.slice(21, 31);
      if (mod10(c1) !== +d[9] || mod10(c2) !== +d[20] || mod10(c3) !== +d[31]) return {erro:'A linha digitável tem algum número errado. Confira os números no boleto.'};
      barras = d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
      if (!barraBancoOk(barras)) return {erro:'A linha digitável não confere (dígito geral). Confira os números no boleto.'};
      linha = d;
    } else if (d.length === 48 && d[0] === '8') {
      const bl = [0, 1, 2, 3].map(i => d.slice(i * 12, i * 12 + 11)), dvs = [0, 1, 2, 3].map(i => +d[i * 12 + 11]), id = d[2];
      const f = (id === '6' || id === '7') ? mod10 : mod11;
      if (bl.some((b, i) => f(b) !== dvs[i])) return {erro:'A linha digitável tem algum número errado. Confira os números na conta.'};
      barras = bl.join('');
      if (!barraConvOk(barras)) return {erro:'A linha digitável não confere. Confira os números na conta.'};
      linha = d;
    } else return {erro:'O código tem ' + d.length + ' números. Boleto tem 47 (ou 48 em conta de luz/água) e o código de barras tem 44.'};
    if (barras[0] === '8') {
      const real = barras[2] === '6' || barras[2] === '8', valor = real ? +barras.slice(4, 15) / 100 : 0;
      if (!linha) linha = [0, 1, 2, 3].map(i => { const b = barras.slice(i * 11, i * 11 + 11); return b + ((barras[2] === '6' || barras[2] === '7') ? mod10(b) : mod11(b)); }).join('');
      /* muitas contas de consumo trazem a data AAAAMMDD logo depois da empresa (posição 20); só usa se for uma data possível */
      let venc = null; const t = barras.slice(19, 27), dt = new Date(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), 12);
      if (/^20[2-4]\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(t) && dt.getDate() === +t.slice(6, 8) && Math.abs(dt - Date.now()) < 400 * 86400000) venc = ymdOf(dt);
      if (!venc) aviso = 'Esse tipo de conta não traz o vencimento no código: confira a data.';
      return {tipo:'conv', barras, linha, valor, venc, banco:null, nomeBanco:SEGMENTO[+barras[1]] || 'Conta de consumo', livre:barras.slice(15), aviso: real ? aviso : 'O valor não vem no código desta conta: digite o valor.'};
    }
    if (!linha) {
      const l = barras.slice(0, 4) + barras.slice(19, 24), m = barras.slice(24, 34), n = barras.slice(34, 44);
      linha = l + mod10(l) + m + mod10(m) + n + mod10(n) + barras[4] + barras.slice(5, 19);
    }
    const cod = barras.slice(0, 3), fator = +barras.slice(5, 9), valor = +barras.slice(9, 19) / 100;
    return {tipo:'banco', barras, linha, valor, venc:vencFator(fator), banco:cod, nomeBanco:BANCOS[cod] || 'Banco ' + cod, livre:barras.slice(19),
      aviso: !fator ? 'Esse boleto não traz o vencimento no código: confira a data.' : !valor ? 'Esse boleto não traz o valor no código: digite o valor.' : ''};
  }
  const linhaFmt = l => l.length === 47
    ? l.slice(0, 5) + '.' + l.slice(5, 10) + ' ' + l.slice(10, 15) + '.' + l.slice(15, 21) + ' ' + l.slice(21, 26) + '.' + l.slice(26, 32) + ' ' + l[32] + ' ' + l.slice(33)
    : l.length === 48 ? [0, 1, 2, 3].map(i => l.slice(i * 12, i * 12 + 11) + '-' + l[i * 12 + 11]).join(' ') : l;

  /* ================= código de barras em imagem (Intercalado 2 de 5, o do boleto) ================= */
  const ITF = {'00110':0, '10001':1, '01001':2, '11000':3, '00101':4, '10100':5, '01100':6, '00011':7, '10010':8, '01010':9};
  function grupo5(r, i, passo) {
    const v = [r[i], r[i + passo], r[i + 2 * passo], r[i + 3 * passo], r[i + 4 * passo]];
    const ord = v.slice().sort((a, b) => b - a);
    if (ord[1] < ord[2] * 1.5) return -1;      // os 2 largos precisam ser bem mais largos que os finos
    const corte = (ord[1] + ord[2]) / 2, k = v.map(x => x > corte ? '1' : '0').join('');
    return k in ITF ? ITF[k] : -1;
  }
  function decRuns(r, escuroPrimeiro) {
    // r = larguras das faixas alternadas; r[0] é escura se escuroPrimeiro
    for (let i = escuroPrimeiro ? 0 : 1; i + 227 <= r.length; i += 2) {
      const fino = (r[i] + r[i + 1] + r[i + 2] + r[i + 3]) / 4;
      if (Math.max(r[i], r[i + 1], r[i + 2], r[i + 3]) > fino * 1.8) continue;
      if (i > 0 && r[i - 1] < fino * 3) continue;           // margem branca antes do início
      let s = '', ok = true;
      for (let p = 0; p < 22; p++) {
        const b = i + 4 + p * 10, d1 = grupo5(r, b, 2), d2 = grupo5(r, b + 1, 2);
        if (d1 < 0 || d2 < 0) { ok = false; break; }
        s += d1 + '' + d2;
      }
      if (ok && barraOk(s)) return s;
    }
    return null;
  }
/* ================= código de barras Code 128 (o da nota fiscal / DANFE) ================= */
  const C128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
    '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
    '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
    '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
    '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
    '114131 311141 411131 211412 211214 211232 233111').split(' ');
  const C128I = {}; C128.forEach((p, i) => { C128I[p] = i; });
  function sim128(r, i) {
    let t = 0; for (let k = 0; k < 6; k++) t += r[i + k]; const m = t / 11;
    let s = ''; for (let k = 0; k < 6; k++) s += Math.min(4, Math.max(1, Math.round(r[i + k] / m)));
    return s in C128I ? C128I[s] : -1;
  }
  function dec128(r, escuroPrimeiro) {
    for (let i = escuroPrimeiro ? 0 : 1; i + 30 <= r.length; i += 2) {
      const st = sim128(r, i); if (st < 103 || st > 105) continue;
      if (i > 0) { let t = 0; for (let k = 0; k < 6; k++) t += r[i + k]; if (r[i - 1] < t / 11 * 4) continue; }
      let set = st === 105 ? 'C' : st === 104 ? 'B' : 'A', soma = st, pos = 1, out = '', vals = [], j = i + 6;
      while (j + 6 <= r.length) { const v = sim128(r, j); if (v < 0) break; if (v === 106) { vals.push(v); break; } vals.push(v); j += 6; }
      if (vals[vals.length - 1] !== 106 || vals.length < 3) continue;
      const dados = vals.slice(0, -2), chk = vals[vals.length - 2];
      for (const v of dados) soma += v * pos++;
      if (soma % 103 !== chk) continue;
      let ok = true;
      for (const v of dados) {
        if (set === 'C') { if (v < 100) out += String(v).padStart(2, '0'); else if (v === 100) set = 'B'; else if (v === 101) set = 'A'; }
        else if (v < 96) out += String.fromCharCode(set === 'B' ? v + 32 : v < 64 ? v + 32 : v - 64);
        else if (v === 99) set = 'C'; else if (v === 100) set = 'B'; else if (v === 101) set = 'A';
        else { ok = false; }
      }
      if (ok && out) return out;
    }
    return null;
  }
  function runsDe(lin, n, limiar) {
    const r = []; let cur = lin[0] < limiar[0], len = 0; const primeiroEscuro = cur;
    for (let x = 0; x < n; x++) { const e = lin[x] < limiar[x]; if (e === cur) len++; else { r.push(len); len = 1; cur = e; } }
    r.push(len); return [r, primeiroEscuro];
  }
  function decLinha(lin, n) {
    let mn = 255, mx = 0; for (let x = 0; x < n; x++) { if (lin[x] < mn) mn = lin[x]; if (lin[x] > mx) mx = lin[x]; }
    if (mx - mn < 40) return null;
    const lims = [];
    const g = new Float32Array(n).fill((mn + mx) / 2); lims.push(g);
    // limiar local (média de uma janela), ajuda com sombra e luz desigual
    const w = Math.max(15, Math.round(n / 40)), loc = new Float32Array(n), acc = new Float64Array(n + 1);
    for (let x = 0; x < n; x++) acc[x + 1] = acc[x] + lin[x];
    for (let x = 0; x < n; x++) { const a = Math.max(0, x - w), b = Math.min(n, x + w + 1), m = (acc[b] - acc[a]) / (b - a); loc[x] = Math.min(m, (mn + mx) / 2 + (mx - mn) * 0.25); }
    lims.push(loc);
    for (const lim of lims) {
      const [r, esc] = runsDe(lin, n, lim);
      const rv = r.slice().reverse(), escR = (r.length % 2 === 1) === esc;
      let s = decRuns(r, esc) || decRuns(rv, escR); if (s) return s;
      s = dec128(r, esc) || dec128(rv, escR); if (s && codigoOk(s)) return s;
    }
    return null;
  }
  /* procura o código numa imagem (canvas): linhas horizontais e, se não achar, verticais (foto em pé) */
  function lerImagem(cv, rapido) {
    const W = cv.width, H = cv.height, px = cv.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, W, H).data;
    const lum = (x, y) => { const i = (y * W + x) * 4; return px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; };
    const passos = rapido ? 24 : 70;
    const tentar = (horiz) => {
      const n = horiz ? W : H, m = horiz ? H : W, lin = new Float32Array(n);
      const ordem = []; for (let k = 0; k <= passos; k++) ordem.push(k); ordem.sort((a, b) => Math.abs(a - passos / 2) - Math.abs(b - passos / 2));
      for (const k of ordem) {
        const c = Math.round(m * (0.03 + 0.94 * k / passos));
        for (let t = 0; t < n; t++) { let s = 0; for (let o = -1; o <= 1; o++) { const cc = Math.min(m - 1, Math.max(0, c + o)); s += horiz ? lum(t, cc) : lum(cc, t); } lin[t] = s / 3; }
        const r = decLinha(lin, n); if (r) return r;
      }
      return null;
    };
    return tentar(true) || (rapido ? null : tentar(false));
  }
  function imagemEmCanvas(src, maxW) {
    const s = Math.min(1, maxW / src.width), cv = document.createElement('canvas');
    cv.width = Math.round(src.width * s); cv.height = Math.round(src.height * s);
    cv.getContext('2d', {willReadFrequently:true}).drawImage(src, 0, 0, cv.width, cv.height); return cv;
  }
  async function lerArquivo(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      if ('BarcodeDetector' in window) {
        try { const det = new BarcodeDetector({formats:['itf', 'code_128']}); for (const c of await det.detect(img)) { const v = so(c.rawValue); if (codigoOk(v)) return v; } } catch {}
      }
      for (const w of [1600, 2400, 1000]) { const r = lerImagem(imagemEmCanvas(img, w)); if (r) return r; }
      return null;
    } finally { URL.revokeObjectURL(url); }
  }

  /* ================= câmera ================= */
  function abrirCamera(onCodigo) {
    let dl = document.getElementById('bolCamDlg');
    if (!dl) {
      dl = document.createElement('dialog'); dl.id = 'bolCamDlg'; dl.className = 'bolcam';
      dl.innerHTML = '<div class="bctop"><b>Ler boleto pela câmera</b><button type="button" class="mini" data-bcx>Fechar</button></div>' +
        '<div class="bcvid"><video playsinline muted></video><div class="bcmira"><i></i></div></div>' +
        '<p class="hint bcmsg">Deite o boleto e encaixe o código de barras inteiro na faixa. Chegue perto até as barras ficarem nítidas.</p>';
      document.body.appendChild(dl);
      dl.querySelector('[data-bcx]').addEventListener('click', () => dl.close());
    }
    const vid = dl.querySelector('video'), msg = dl.querySelector('.bcmsg');
    let stream = null, vivo = true, det = null;
    const parar = () => { vivo = false; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
    dl.addEventListener('close', parar, {once:true});
    dl.showModal();
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}, width:{ideal:1920}, height:{ideal:1080}}, audio:false});
      } catch (e) { msg.textContent = 'Não consegui abrir a câmera (' + (e.name === 'NotAllowedError' ? 'permissão negada' : 'sem câmera') + '). Use o leitor, cole o código ou envie uma foto.'; msg.classList.add('bad'); return; }
      if (!vivo) return parar();
      vid.srcObject = stream; await vid.play().catch(() => {});
      try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('itf')) det = new BarcodeDetector({formats:['itf', 'code_128']}); } catch {}
      const cv = document.createElement('canvas');
      const volta = async () => {
        if (!vivo) return;
        try {
          let cod = null;
          if (det) { for (const c of await det.detect(vid)) { const v = so(c.rawValue); if (codigoOk(v)) { cod = v; break; } } }
          if (!cod && vid.videoWidth) {
            // só a faixa do meio (onde fica a mira), em boa resolução
            const vw = vid.videoWidth, vh = vid.videoHeight, h = Math.round(vh * 0.36);
            cv.width = vw; cv.height = h; cv.getContext('2d', {willReadFrequently:true}).drawImage(vid, 0, (vh - h) / 2, vw, h, 0, 0, vw, h);
            cod = lerImagem(cv, true);
          }
          if (cod) { if (navigator.vibrate) navigator.vibrate(80); dl.close(); return onCodigo(cod); }
        } catch {}
        setTimeout(volta, det ? 120 : 60);
      };
      volta();
    })();
  }

  /* ================= fornecedores ================= */
  const MF = window.MauroForn = window.MauroForn || {list: store.get('fornecedores', [])};
  if (!Array.isArray(MF.list)) MF.list = [];
  const forns = () => MF.list;
  const saveForn = () => store.set('fornecedores', MF.list);
  const fornById = id => forns().find(f => f.id === id);
  const fornByNome = n => { const k = norm(n); return k ? forns().find(f => norm(f.nome) === k) : null; };
  const soCnpj = s => so(s).slice(0, 14);
  const cnpjFmt = s => { const d = so(s); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : s || ''; };
  const foneFmt = s => { const d = so(s); return d.length === 11 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7) : d.length === 10 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6) : s || ''; };
  const zap = s => { let d = so(s); if (d.length === 10 || d.length === 11) d = '55' + d; return d.length >= 12 ? 'https://wa.me/' + d : ''; };
  /* O boleto não traz o nome de quem recebe, mas a "parte livre" do código repete agência, conta e carteira
     de quem emite. Guardamos a dos boletos já lançados e comparamos posição por posição. */
  function sugerirForn(b) {
    let best = null, bestN = 0;
    for (const f of forns()) for (const k of (f.chaves || [])) {
      if (k.b !== (b.banco || 'c' + b.barras.slice(1, 2)) || k.cl.length !== b.livre.length) continue;
      let n = 0; for (let i = 0; i < k.cl.length; i++) if (k.cl[i] === b.livre[i]) n++;
      if (n > bestN) { bestN = n; best = f; }
    }
    return bestN >= Math.round(b.livre.length * 0.5) ? best : null;
  }
  function aprender(f, b) {
    const k = {b: b.banco || 'c' + b.barras.slice(1, 2), cl: b.livre};
    f.chaves = (f.chaves || []).filter(x => !(x.b === k.b && x.cl === k.cl)); f.chaves.push(k);
    if (f.chaves.length > 6) f.chaves = f.chaves.slice(-6);
  }
  const contasDo = f => contas.filter(c => c.fornId === f.id || (!c.fornId && c.forn && norm(c.forn) === norm(f.nome)));

  /* ================= estilo ================= */
  const css = document.createElement('style'); css.id = 'mauroBoletosCss';
  css.textContent = `
.bolbox{border:1.5px dashed var(--blue);border-radius:.8rem;padding:.75rem .85rem;background:#f5f7ff;margin-bottom:.8rem}
.bolin{display:flex;gap:.45rem;align-items:center;margin-top:.35rem;flex-wrap:wrap}
.bolin input{flex:1 1 260px;font-family:ui-monospace,Consolas,monospace;letter-spacing:.02em}
.bolbox .boltit{display:flex;align-items:center;gap:.4rem;font-weight:750;color:var(--blue)}
.bolres{margin-top:.6rem;border-radius:.65rem;padding:.55rem .7rem;background:#fff;border:1px solid var(--line);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.4rem .8rem}
.bolres small{display:block;color:var(--muted);font-size:.74rem;font-weight:650}.bolres b{font-size:1.02rem}
.bolres .full{grid-column:1/-1;font-size:.82rem;color:var(--green);font-weight:650}
.bolerr{margin-top:.5rem;color:var(--red);font-weight:650}.bolerr .limpo{color:var(--muted);font-weight:600}.bolok{color:var(--green)}
.boldup{margin-top:.55rem;border:1.5px solid #f0b9c0;background:#fdecee;color:#7a1522;border-radius:.65rem;padding:.6rem .75rem;display:flex;flex-direction:column;gap:.25rem;align-items:flex-start}
.boldup>b{color:var(--red);display:flex;align-items:center;gap:.35rem;font-size:1.02rem}
.bolsug{margin-top:.45rem;font-size:.88rem}
.bolcam{border:0;border-radius:1rem;padding:.8rem;width:min(760px,96vw);background:#0f1430;color:#fff}
.bolcam::backdrop{background:rgba(10,14,40,.7)}
.bolcam .bctop{display:flex;justify-content:space-between;align-items:center;margin-bottom:.6rem}
.bolcam .bcvid{position:relative;border-radius:.7rem;overflow:hidden;background:#000;aspect-ratio:16/9}
.bolcam video{width:100%;height:100%;object-fit:cover;display:block}
.bolcam .bcmira{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
.bolcam .bcmira i{width:92%;height:36%;border:2.5px solid #ffd84d;border-radius:.6rem;box-shadow:0 0 0 999px rgba(0,0,0,.38)}
.bolcam .bcmira i::after{content:"";position:absolute;left:6%;right:6%;top:50%;height:2px;background:#ff4d5e;animation:bcl 1.6s ease-in-out infinite}
@keyframes bcl{0%,100%{opacity:.2}50%{opacity:1}}
.bolcam .bcmsg{color:#cfd6ff;margin-top:.6rem}.bolcam .bcmsg.bad{color:#ffb3bc}
.bolbtns{display:inline-flex;gap:.45rem;flex-wrap:wrap;justify-content:flex-end}
#tab-fin .ovgrid.fin{grid-template-columns:minmax(0,1fr) 280px}
#tab-fin .fcls{margin-top:.7rem}
.nfpdf{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin:.6rem 0 0}.nfpdf small{color:var(--muted);font-size:.8rem}
#tab-fin .ovgrid.fin.so{grid-template-columns:1fr}
#tab-fin .fres{padding:1rem 1.1rem}
#tab-fin .fsts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.6rem}
#tab-fin .fst{display:flex;flex-direction:column;align-items:flex-start;gap:.1rem;text-align:left;background:#f7f8ff;border:1px solid var(--line);border-radius:14px;padding:.6rem .8rem;color:var(--ink);min-width:0}
#tab-fin button.fst:hover{border-color:var(--blue)}
#tab-fin .fst small{font-size:.78rem;color:var(--muted);font-weight:650}
#tab-fin .fst b{font-size:1.3rem;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--blue)}
#tab-fin .fst em{font-style:normal;font-size:.76rem;color:var(--muted)}
#tab-fin .fst.ok b,#tab-fin .fst .okt{color:var(--green)}#tab-fin .fst.ap b{color:#b86e00}#tab-fin .fst.bad{background:#fff1f2;border-color:#ffc9cf}#tab-fin .fst.bad b{color:var(--red)}
#tab-fin .fbar{height:6px;border-radius:99px;background:#e6e8f5;margin-top:.7rem;overflow:hidden}#tab-fin .fbar i{display:block;height:100%;background:var(--green);border-radius:99px}
#tab-fin .fchips{display:flex;flex-wrap:wrap;gap:.45rem;margin-top:.8rem}
#tab-fin .fchip{display:inline-flex;align-items:center;gap:.4rem;border:1px solid var(--line);background:white;border-radius:99px;padding:.35rem .75rem .35rem .55rem;font-size:.86rem;color:var(--ink);font-weight:600}
#tab-fin .fchip{text-align:left}#tab-fin .fchip svg{width:16px;height:16px;flex:none;color:var(--blue)}#tab-fin .fchip b{color:var(--blue);font-variant-numeric:tabular-nums}
#tab-fin .fchip.on{background:var(--blue);border-color:var(--blue);color:white}#tab-fin .fchip.on b,#tab-fin .fchip.on svg{color:white}
#tab-fin .fdesp{margin:.6rem 0 0}
@media (max-width:820px){#tab-fin .fsts{grid-template-columns:repeat(2,minmax(0,1fr))}#tab-fin .fst b{font-size:1.1rem}}
#tab-fin .fdia{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;padding:.8rem .2rem .35rem;border-bottom:1.5px solid var(--line)}
#tab-fin .fdia b{font-size:.98rem}#tab-fin .fdia em{margin-left:auto;font-style:normal;color:var(--muted);font-size:.85rem;font-weight:650}
#tab-fin .fdia.r b{color:var(--red)}#tab-fin .fdia.ok b{color:var(--green)}
#tab-fin .badge.y{background:#fff3c4;color:#7a5600}
#tab-fin .fcl{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:.4rem 1rem;align-items:center;padding:.6rem .2rem;border-bottom:1px solid var(--line)}
#tab-fin .fcl:hover{background:#f7f8ff}
#tab-fin .fcl.pg{opacity:.72}
#tab-fin .fca{min-width:0}#tab-fin .fca b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#tab-fin .fca small{display:flex;gap:.35rem;align-items:center;flex-wrap:wrap;color:var(--muted);font-size:.8rem;margin-top:.15rem}
#tab-fin .fcv{font-weight:800;font-size:1.02rem;text-align:right;white-space:nowrap}
#tab-fin .fcb{display:flex;gap:.3rem;justify-content:flex-end}
#tab-fin .fcb .ico{padding-left:.5rem;padding-right:.5rem}#tab-fin .fcb .vazio{visibility:hidden;display:inline-flex}
#tab-fin .fcb .green,#tab-fin .fcb [data-fun]{min-width:6.6rem;justify-content:center}
@media (max-width:640px){#tab-fin .fcl{grid-template-columns:minmax(0,1fr) auto}#tab-fin .fcb{grid-column:1/-1}#tab-fin .fcb .green,#tab-fin .fcb [data-fun]{flex:1}}

@media (max-width:1100px){#tab-fin .ovgrid.fin{grid-template-columns:1fr}}
#tab-rel .rcont .kpis{margin-top:.7rem}
#tab-rel .rcont table td small{color:var(--muted)}
#tab-rel .rcont .prox{display:grid;gap:.1rem;margin-top:.4rem}
#tab-rel .rcont .prox div{display:grid;grid-template-columns:5.2rem minmax(0,1fr) auto;gap:.6rem;padding:.4rem .2rem;border-bottom:1px solid var(--line);align-items:center}
#tab-rel .rcont .prox div span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#tab-rel .rcont .prox .r{color:var(--red);font-weight:700}
#tab-rel .rcont .ovgrid>div{min-width:0}
#tab-rel .rcont .kpi small{white-space:normal}
@media (max-width:640px){#tab-rel .rcont .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}#tab-rel .rcont .tbl th:nth-child(3),#tab-rel .rcont .tbl td:nth-child(3){display:none}#tab-rel .rcont .prox div{grid-template-columns:4.6rem minmax(0,1fr) auto;gap:.4rem}#tab-rel .rcont .prox span small{display:none}#tab-rel .rcont .tbl{font-size:.84rem}#tab-rel .rcont .tbl th,#tab-rel .rcont .tbl td{padding-left:.35rem;padding-right:.35rem}#tab-rel .rcont .tbl .pcat svg{display:none}}
.bolinha{display:inline-flex;align-items:center;gap:.3rem;margin-top:.25rem}
.bolinha code{font-size:.74rem;color:var(--muted)}
.cnpjin{display:flex;gap:.45rem;align-items:center}.cnpjin input{flex:1}
.recbox{margin-top:.55rem;border:1px solid #bfe5cf;background:#f1fbf5;border-radius:.65rem;padding:.55rem .75rem;display:flex;flex-direction:column;gap:.15rem}
.recbox .rech{color:var(--green);font-weight:700;font-size:.85rem;display:flex;align-items:center;gap:.35rem;flex-wrap:wrap}
.recbox small{color:var(--muted)}
.notabox{display:flex;gap:.6rem;align-items:center;background:#fff;border:1px solid #c9d3ff;border-radius:.65rem;padding:.5rem .65rem;margin:.4rem 0 .2rem}
.notabox>div{flex:1;min-width:0}.notabox small{display:block;color:var(--muted);font-size:.8rem;word-break:break-word}
.notabox .nfi{display:grid;place-items:center;width:2.1rem;height:2.1rem;border-radius:.55rem;background:#edf0ff;color:var(--blue);flex:none}
.fornlist{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:.8rem;margin-top:.8rem}
.fornc{border:1px solid var(--line);border-radius:.85rem;padding:.8rem .9rem;background:#fff;display:flex;flex-direction:column;gap:.3rem}
.fornc h3{margin:0;font-size:1.05rem;display:flex;justify-content:space-between;gap:.5rem;align-items:start}
.fornc .fl{color:var(--muted);font-size:.86rem}
.fornc .fv{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.2rem}
.fornc .fb{display:flex;gap:.35rem;margin-top:auto;padding-top:.45rem;flex-wrap:wrap}
.nfabas{display:flex;gap:.4rem;margin:0 0 .7rem;flex-wrap:wrap}
.nfabas button{border:1px solid var(--line);background:#fff;border-radius:999px;padding:.45rem .9rem;font-weight:700;display:inline-flex;gap:.4rem;align-items:center;cursor:pointer;color:inherit}
.nfabas button.on{background:var(--blue);border-color:var(--blue);color:#fff}
.nfabas .nfn{background:var(--red);color:#fff;border-radius:999px;padding:0 .45rem;font-size:.78rem}
.nfbar{display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap;margin:.7rem 0 .3rem;font-size:.86rem}
.nfbar>span{display:flex;align-items:center;gap:.35rem}
.nfchips{display:flex;gap:.35rem;margin:.3rem 0 .5rem}.nfchips .on{background:#edf0ff;border-color:var(--blue);color:var(--blue)}
.nftab{overflow-x:auto}.nftab tr[data-nf]{cursor:pointer}.nftab tr[data-nf]:hover td{background:#f7f8ff}
.nfh{display:flex;align-items:center;gap:.4rem;margin:1rem 0 .4rem;font-size:1rem;flex-wrap:wrap}
.nfdups{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:.5rem}
.nfdups span{border:1px solid var(--line);border-radius:.65rem;padding:.45rem .6rem;display:flex;flex-direction:column}
.nfdups small{color:var(--muted);font-size:.76rem}.nfdups .ja{background:#f1fbf5;border-color:#bfe5cf}.nfdups small.bolok{color:var(--green)}
.nfacts{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:1rem}
.nfent select{width:100%;min-width:250px;max-width:360px}.nfent input{width:90px}.nfent td:first-child{max-width:300px}
`;
  document.head.appendChild(css);
  ICONS.cam = '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>';
  ICONS.truck = '<path d="M3 6h11v10H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>';
  ICONS.zap = '<path d="M21 11.5a8.4 8.4 0 0 1-12.6 7.3L3 21l2.2-5.2A8.4 8.4 0 1 1 21 11.5z"/>';

  /* ================= menu ================= */
  const FINO = {
    fin: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h5M10 16h3"/>',
    forn: '<path d="M3 6h11v10H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>'
  };
  const svgFino = k => '<svg class="i fino" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + FINO[k] + '</svg>';
  const rel = document.querySelector('#nav [data-tab="rel"]');
  if (rel && !document.querySelector('#nav [data-tab="fin"]')) {
    rel.insertAdjacentHTML('beforebegin',
      '<button type="button" data-tab="fin">' + svgFino('fin') + 'Contas a pagar<b class="asb2" id="bdBol" hidden></b></button>' +
      '<button type="button" data-btab="forn">' + svgFino('forn') + 'Fornecedores</button>');
  }
  const tabForn = document.createElement('div'); tabForn.id = 'tab-forn'; tabForn.className = 'adm'; tabForn.hidden = true;
  document.getElementById('tab-fin').after(tabForn);
  document.getElementById('nav').addEventListener('click', e => { if (e.target.closest('[data-btab="forn"]')) showTab('forn'); });

  /* contas vencidas/vencendo hoje: o pdv.html desliga esse aviso (FIN_ON), então contamos aqui */
  const alertaBol = () => contas.filter(c => !c.pago && diasPara(c.venc) <= 0);
  const origSide = renderSide;
  renderSide = function () {
    const r = origSide.apply(this, arguments);
    const b = document.getElementById('bdBol'); if (b) { const n = alertaBol().length; b.hidden = !n; b.textContent = n; }
    const bf = document.querySelector('#nav [data-btab="forn"]'); if (bf) bf.toggleAttribute('aria-current', curTab === 'forn');
    return r;
  };
  const origShow = showTab;
  showTab = function (t) {
    if (t === 'forn') {
      curTab = 'forn';
      for (const b of document.querySelectorAll('#nav [data-tab]')) b.removeAttribute('aria-current');
      for (const el of document.querySelectorAll('main.admmain > .adm')) el.hidden = el !== tabForn;
      renderForn(); renderSide(); paintIcons(); return;
    }
    tabForn.hidden = true;
    return origShow.apply(this, arguments);
  };
  const origPend = pendencias;
  pendencias = function () {
    let h = origPend.apply(this, arguments);
    const ca = alertaBol(); if (!ca.length || h.includes('data-qa="fin"')) return h;
    const item = '<div class="pitem"><span class="mvi pr">' + ic('file') + '</span><span class="ptx"><b>Contas a pagar: ' + ca.length + '</b><small>' + brl(ca.reduce((a, c) => a + c.valor, 0)) + ' vencidas ou vencendo hoje</small></span><span class="pbt"><button type="button" class="mini" data-qa="fin">Ver contas</button></span></div>';
    h = h.replace(/<span class="badge r">(\d+)<\/span>/, (m, n) => '<span class="badge r">' + (+n + 1) + '</span>').replace('<span class="badge g">tudo em dia</span>', '<span class="badge r">1</span>');
    h = h.replace('<p class="hint" style="margin:.3rem 0 0">Nada para resolver agora. Bom trabalho!</p>', '');
    return h.replace(/<\/div>$/, item + '</div>');
  };

  /* lista de contas mais limpa: agrupada por dia de vencimento, fornecedor em destaque e botões alinhados.
     Usa as mesmas contas e na mesma ordem que o PDV filtrou; os botões têm os mesmos data-* do pdv.html. */
  const diaTxt = v => { const t = new Date(v + 'T12:00').toLocaleDateString('pt-BR', {weekday:'short', day:'2-digit', month:'2-digit'}).replace('.', ''); return t.charAt(0).toUpperCase() + t.slice(1); };
  const quandoTxt = v => { const d = diasPara(v); return d < 0 ? ['Vencida há ' + -d + (d === -1 ? ' dia' : ' dias'), 'r'] : d === 0 ? ['Vence hoje', 'r'] : d === 1 ? ['Vence amanhã', 'y'] : d <= 7 ? ['Em ' + d + ' dias', ''] : ['', '']; };
  function listaContas(tab, forcada) {
    let tb = tab.querySelector('#tab-fin table.tbl');
    if (forcada) {   // "Vencidas e hoje": o pdv.html não lista (aviso desligado), então montamos a lista aqui
      if (!tb) { const vz = tab.querySelector('.ovgrid.fin .card p.empty'); if (!vz || !forcada.length) return; vz.outerHTML = '<table class="tbl"></table>'; tb = tab.querySelector('#tab-fin table.tbl'); }
    }
    if (!tb) return;
    const l = forcada || [...tb.querySelectorAll('tr [data-fed]')].map(b => contas.find(c => c.id === b.dataset.fed)).filter(Boolean);
    const linha = c => {
      const f = c.fornId && fornById(c.fornId), quem = f ? f.nome : c.forn || '';
      const tit = quem || c.desc, sub = [];
      const dsc = quem && norm(c.desc).startsWith(norm(quem) + ' · ') ? c.desc.slice(quem.length + 3) : c.desc;
      if (quem && norm(dsc) !== norm('Boleto ' + quem) && norm(dsc) !== norm(quem)) sub.push(esc(dsc));
      if (c.nota && !/NF /.test(c.desc)) sub.push('NF ' + numNota(c.nota.numero));
      if (c.rec) sub.push('parcela ' + c.rec.i + '/' + c.rec.n);
      if (c.pago) sub.push('pago ' + brl(pagoVal(c)) + (c.pagoCom ? ' · ' + esc(c.pagoCom) : ''));
      return '<div class="fcl' + (c.pago ? ' pg' : '') + '" title="' + esc(catContaNome(c)) + '">' +
        '<div class="fca"><b>' + esc(tit) + '</b><small>' + (c.bol ? '<span class="badge b">' + esc(c.bol.nome) + '</span>' : '') + sub.join(' · ') + '</small></div>' +
        '<div class="fcv">' + brl(c.valor) + '</div>' +
        '<div class="fcb">' + (c.pago ? '<button type="button" class="mini" data-fun="' + c.id + '" title="Desfazer pagamento">' + ic('undo') + ' Desfazer</button>'
          : '<button type="button" class="mini green" data-fpg="' + c.id + '">' + ic('check') + ' Pagar</button>') +
        (c.bol && !c.pago ? '<button type="button" class="mini ico" data-bcopy="' + c.id + '" title="Copiar o código do boleto para pagar no banco" aria-label="Copiar código">' + ic('copy') + '</button>' : '<span class="mini ico vazio" aria-hidden="true">' + ic('copy') + '</span>') +
        '<button type="button" class="mini ico" data-fed="' + c.id + '" title="Editar" aria-label="Editar">' + ic('edit') + '</button>' +
        '<button type="button" class="mini ico danger" data-fdel="' + c.id + '" title="Apagar" aria-label="Apagar">' + ic('trash') + '</button></div></div>';
    };
    let h = '', i = 0;
    const abertas = l.filter(c => !c.pago), pagas = l.filter(c => c.pago);
    while (i < abertas.length) {
      const v = abertas[i].venc, g = []; while (i < abertas.length && abertas[i].venc === v) g.push(abertas[i++]);
      const q = quandoTxt(v);
      h += '<div class="fdia' + (q[1] === 'r' ? ' r' : '') + '"><b>' + diaTxt(v) + '</b>' + (q[0] ? '<span class="badge ' + q[1] + '">' + q[0] + '</span>' : '') +
        '<em>' + g.length + (g.length > 1 ? ' contas' : ' conta') + ' · ' + brl(g.reduce((a, c) => a + c.valor, 0)) + '</em></div>' + g.map(linha).join('');
    }
    if (pagas.length) h += '<div class="fdia ok"><b>Pagas</b><em>' + pagas.length + ' · ' + brl(pagas.reduce((a, c) => a + pagoVal(c), 0)) + '</em></div>' + pagas.map(linha).join('');
    const box = tb.parentElement && tb.parentElement.children.length === 1 ? tb.parentElement : tb;
    box.outerHTML = '<div class="fcls">' + h + '</div>';
  }

  /* topo enxuto: totais uma vez só, categorias só as que têm conta, valores curtos */
  const brlC = v => Math.abs(v) >= 10000 ? 'R$ ' + nTxt(v / 1000, 1) + ' mil' : brl(v);
  function arrumaFin(tab, hoje) {
    const inP = c => c.venc >= fFin.de && c.venc <= fFin.ate, per = contas.filter(inP);
    const soma = l => l.reduce((a, c) => a + c.valor, 0);
    const tot = soma(per), pg = per.filter(c => c.pago).reduce((a, c) => a + pagoVal(c), 0), ap = soma(per.filter(c => !c.pago));
    const venc = contas.filter(c => !c.pago && c.venc <= hoje), vv = soma(venc);
    const desp = per.filter(c => c.pago && contaDespesa(c)).reduce((a, c) => a + pagoVal(c), 0);
    const pct = tot ? Math.round(pg / tot * 100) : 0;
    const grid = tab.querySelector('.fgrid');
    if (grid) {
      const gs = planos.map(g => { const x = per.filter(c => c.gid === g.id); return {g, v:soma(x), n:x.length}; }).filter(x => x.n).sort((a, b) => b.v - a.v);
      const st = (cls, rot, v, sub, at) => '<button type="button" class="fst ' + cls + '"' + at + ' title="' + brl(v) + '"><small>' + rot + '</small><b>' + brlC(v) + '</b>' + (sub ? '<em>' + sub + '</em>' : '') + '</button>';
      const n = l => l.length + (l.length === 1 ? ' conta' : ' contas');
      grid.outerHTML = '<div class="card fres">' +
        '<div class="fsts">' +
          st('', 'Total do período', tot, n(per), ' data-fst=""') +
          st('ok', 'Já pago', pg, pct + '% do total', ' data-fst="pagas"') +
          st('ap', 'Falta pagar', ap, n(per.filter(c => !c.pago)), ' data-fst="apagar"') +
          (venc.length ? st('bad', 'Vencidas e hoje', vv, n(venc), ' data-fst="alerta"') : '<div class="fst"><small>Vencidas</small><b class="okt">Nenhuma</b><em>tudo em dia</em></div>') +
        '</div>' +
        '<div class="fbar"><i style="width:' + pct + '%"></i></div>' +
        (gs.length ? '<div class="fchips">' + gs.map(x => '<button type="button" class="fchip' + (fFin.g === x.g.id ? ' on' : '') + '" data-fg="' + x.g.id + '" title="' + brl(x.v) + '">' + ic(x.g.icone || 'file') + '<span>' + esc(x.g.nome) + '</span><b>' + brlC(x.v) + '</b></button>').join('') + '</div>' : '') +
        '<p class="hint fdesp">Despesas pagas que descontam do lucro: <b>' + brl(desp) + '</b> · o lucro líquido sai em Relatórios.</p>' +
      '</div>';
    }
    const nb = tab.querySelector('.notice.bad'); if (nb) nb.remove();
    const card = tab.querySelector('.ovgrid.fin > .card');
    if (card) { const h = card.querySelector(':scope > p.hint'); if (h && /Total:/.test(h.textContent)) h.remove(); }
    const lado = tab.querySelector('.ovgrid.fin > .card:nth-child(2)');
    if (lado) { lado.remove(); tab.querySelector('.ovgrid.fin').classList.add('so'); }
    const sg = tab.querySelector('.segs'); if (sg) { const b = sg.querySelector('[data-fst="alerta"]'); if (b) b.textContent = 'Vencidas e hoje' + (venc.length ? ' (' + venc.length + ')' : ''); }
  }

  /* ================= tela Contas a pagar: botão "Ler boleto" e código nas linhas ================= */
  const origFin = renderFin;
  renderFin = function () {
    const r = origFin.apply(this, arguments);
    const tab = document.getElementById('tab-fin'), nova = document.getElementById('fNova');
    if (nova && !document.getElementById('fBol')) {
      const box = document.createElement('span'); box.className = 'bolbtns';
      nova.replaceWith(box); box.innerHTML = '<button type="button" class="primary" id="fBol">' + ic('barcode') + ' Ler boleto</button>'; box.appendChild(nova);
    }
    const hoje = dayKey(new Date());
    const alerta = contas.filter(c => !c.pago && c.venc <= hoje && (!fFin.g || c.gid === fFin.g)).sort((a, b) => a.venc.localeCompare(b.venc));
    listaContas(tab, fFin.st === 'alerta' ? alerta : null);
    try { arrumaFin(tab, hoje); } catch (e) { console.warn('contas', e); }
    paintIcons(tab);
    return r;
  };
  document.getElementById('tab-fin').addEventListener('click', async e => {
    if (e.target.closest('#fBol')) return novaPorBoleto();
    const cp = e.target.closest('[data-bcopy]'); if (!cp) return;
    const c = contas.find(x => x.id === cp.dataset.bcopy); if (!c || !c.bol) return;
    try { await navigator.clipboard.writeText(c.bol.linha); feedback('Código copiado. Cole no app do banco para pagar.'); }
    catch { prompt('Copie o código:', c.bol.linha); }
  }, true);

  /* ================= Relatórios: contas pagas descontam do lucro + resumo das contas =================
     O pdv.html só faz isso com FIN_ON ligado (e aí acenderia outros avisos). Aqui o relatório recebe
     as despesas pagas no período (só categorias "Desconta do lucro": compra de mercadoria, empréstimo,
     DAS e taxas de cartão já estão no custo) e um cartão com o que foi pago e o que falta pagar. */
  const noPer = (ymd) => ymd >= fRel.de && ymd <= fRel.ate;
  const contasRel = () => {
    const hoje = dayKey(new Date());
    const pagas = contas.filter(c => c.pago && noPer(dayKey(c.pago)));
    const desp = pagas.filter(contaDespesa), despTot = desp.reduce((a, c) => a + pagoVal(c), 0);
    const abertas = contas.filter(c => !c.pago);
    const aPagar = abertas.filter(c => noPer(c.venc));
    const venc = abertas.filter(c => c.venc < hoje);
    const prox = abertas.filter(c => c.venc >= hoje).sort((a, b) => a.venc.localeCompare(b.venc));
    const sete = prox.filter(c => diasPara(c.venc) <= 7);
    const grupos = {};
    for (const c of pagas.concat(aPagar)) {
      const g = grupoById(c.gid), k = g ? g.nome : 'Sem grupo';
      const x = grupos[k] = grupos[k] || {pg:0, desp:0, ap:0, icone:g ? g.icone : 'file'};
      if (c.pago) { x.pg += pagoVal(c); if (contaDespesa(c)) x.desp += pagoVal(c); } else x.ap += c.valor;
    }
    return {hoje, pagas, desp, despTot, aPagar, venc, prox, sete, grupos};
  };
  const somaV = l => l.reduce((a, c) => a + (c.pago ? pagoVal(c) : c.valor), 0);
  const origRel = renderRel;
  renderRel = function () {
    const r = origRel.apply(this, arguments);
    try { relContas(); } catch (e) { console.warn('relatório de contas', e); }
    return r;
  };
  function relContas() {
    const tab = document.getElementById('tab-rel'); if (!tab) return;
    const inR = iso => noPer(dayKey(iso));
    const L = analisa(baseLucro(inR));
    if (cfg.imposto.regime === 'mei' && cfg.imposto.mei) { const dias = Math.round((new Date(fRel.ate + 'T12:00') - new Date(fRel.de + 'T12:00')) / DAY) + 1; L.lucro -= Math.round(cfg.imposto.mei * dias / 30 * 100) / 100; }
    const C = contasRel(), liq = L.lucro - C.despTot;
    /* 1) quadro "Lucro e rentabilidade": lucro das vendas − despesas pagas = lucro líquido */
    const dre = tab.querySelector('.dre');
    if (dre) {
      const lb = dre.querySelector('.lb'), mg = lb && lb.nextElementSibling;
      if (lb) {
        const h = '<div><small>= Lucro das vendas</small><b>' + brl(L.lucro) + '</b></div>' +
          '<div><small>− Despesas pagas (contas)</small><b style="color:var(--red)">' + brl(C.despTot) + '</b></div>' +
          '<div class="lb"><small>= Lucro líquido</small><b>' + brl(liq) + '</b></div>' +
          '<div><small>Margem líquida</small><b>' + mgBadge(liq, L.liq) + '</b></div>';
        if (mg) mg.remove();
        lb.outerHTML = h;
      }
      const card = dre.closest('.card'), h2 = card && card.querySelector('h2 small');
      if (h2) h2.textContent = '(com as contas pagas)';
      const gDesp = Object.entries(C.grupos).filter(([, x]) => x.desp > 0);
      const p = document.createElement('p'); p.className = 'hint'; p.style.marginTop = '.5rem';
      p.innerHTML = C.despTot
        ? 'Despesas pagas no período: ' + gDesp.map(([k, x]) => esc(k) + ' ' + brl(x.desp)).join(' · ') + '. Boleto de fornecedor (compra de mercadoria), empréstimo, DAS e taxas de cartão não descontam de novo: já entram no custo.'
        : 'Nenhuma despesa paga no período. Quando você marcar como paga uma conta de aluguel, energia, salários etc., ela desconta aqui e dá o lucro líquido.';
      dre.after(p);
    }
    /* 2) o cartão do topo "Lucro estimado" passa a mostrar o lucro líquido */
    for (const st of tab.querySelectorAll('.stats > *')) {
      const t = [...st.querySelectorAll('*')].find(e => e.children.length === 0 && e.textContent.trim() === 'Lucro estimado');
      if (!t) continue;
      t.textContent = 'Lucro líquido';
      const v = [...st.querySelectorAll('*')].find(e => e.children.length === 0 && e.textContent.trim() === brl(L.lucro));
      if (v) v.textContent = brl(liq);
      const ch = st.querySelector('.st-c'); if (ch) ch.remove();   // a comparação era do lucro sem as contas
      const sb = st.querySelector('.st-s'); if (sb) sb.textContent = L.liq ? 'margem líquida ' + nTxt(liq / L.liq * 100, 1) + '%' : 'com as contas pagas';
      if (liq < 0) { st.classList.remove('g3'); st.classList.add('g5'); }
      break;
    }
    /* 3) cartão novo: contas do período */
    const pc = Object.entries(C.grupos).sort((a, b) => (b[1].pg + b[1].ap) - (a[1].pg + a[1].ap));
    const linhaProx = c => '<div><small' + (c.venc < C.hoje ? ' class="r"' : '') + '>' + (c.venc === C.hoje ? 'hoje' : dBr(c.venc)) + '</small><span>' + esc(c.forn || c.desc || '') + (c.forn && c.desc && c.desc.indexOf(c.forn) !== 0 ? ' <small class="muted">' + esc(c.desc) + '</small>' : '') + '</span><b>' + brl(c.valor) + '</b></div>';
    const lista = C.venc.slice().sort((a, b) => a.venc.localeCompare(b.venc)).concat(C.prox).slice(0, 8);
    const el = document.createElement('div'); el.className = 'card rcont'; el.style.marginTop = '1rem';
    el.innerHTML = '<div class="top"><h2>' + ic('receipt') + ' Contas a pagar no período</h2><button type="button" class="mini" data-rvf>Abrir contas a pagar</button></div>' +
      '<div class="kpis"><div class="kpi"><small>Pago no período</small><b>' + brl(somaV(C.pagas)) + '</b><small>' + C.pagas.length + (C.pagas.length === 1 ? ' conta' : ' contas') + ' · ' + brl(C.despTot) + ' de despesas</small></div>' +
      '<div class="kpi"><small>Falta pagar no período</small><b>' + brl(somaV(C.aPagar)) + '</b><small>' + C.aPagar.length + (C.aPagar.length === 1 ? ' conta vence' : ' contas vencem') + ' nessas datas</small></div>' +
      '<div class="kpi"><small>Vencidas (não pagas)</small><b style="color:' + (C.venc.length ? 'var(--red)' : 'inherit') + '">' + brl(somaV(C.venc)) + '</b><small>' + C.venc.length + (C.venc.length === 1 ? ' conta' : ' contas') + '</small></div>' +
      '<div class="kpi"><small>Próximos 7 dias</small><b>' + brl(somaV(C.sete)) + '</b><small>' + C.sete.length + (C.sete.length === 1 ? ' conta' : ' contas') + '</small></div></div>' +
      '<div class="ovgrid" style="margin-top:.6rem"><div>' +
        (pc.length ? '<div style="overflow:auto"><table class="tbl" style="margin-top:.3rem"><tr><th>Grupo</th><th class="n">Pago</th><th class="n">Desconta do lucro</th><th class="n">Falta pagar</th></tr>' +
          pc.map(([k, x]) => '<tr><td><b class="pcat">' + ic(x.icone) + esc(k) + '</b></td><td class="n">' + brl(x.pg) + '</td><td class="n">' + (x.desp ? brl(x.desp) : '<small>—</small>') + '</td><td class="n" style="color:' + (x.ap ? 'var(--red)' : 'inherit') + '">' + (x.ap ? brl(x.ap) : '—') + '</td></tr>').join('') + '</table></div>'
          : '<p class="empty" style="padding:1rem 0">Nenhuma conta paga ou vencendo nessas datas.</p>') + '</div>' +
      '<div><h3 style="margin:.2rem 0 0;font-size:.95rem">Próximas contas</h3>' + (lista.length ? '<div class="prox">' + lista.map(linhaProx).join('') + '</div>' : '<p class="empty" style="padding:1rem 0">Nada em aberto.</p>') + '</div></div>';
    const ref = dre && dre.closest('.card');
    if (ref) ref.after(el); else tab.appendChild(el);
    el.querySelector('[data-rvf]').addEventListener('click', () => showTab('fin'));
    paintIcons(tab);
  }
  /* planilha de lucro: inclui despesas pagas e lucro líquido */
  const origLucroCsv = lucroCsv;
  lucroCsv = function () {
    const origCsv = csv;
    csv = function (nome, rows) {
      try {
        const C = contasRel(), i = rows.findIndex(r => r[0] === 'Lucro estimado');
        if (i >= 0) {
          const lu = rows[i][1], m = rows[i + 1] && rows[i + 1][0] === 'Margem' ? 2 : 1;
          const L = analisa(baseLucro(iso => noPer(dayKey(iso)))), liq = L.lucro - C.despTot;
          rows.splice(i, m, ['Lucro das vendas', lu], ['Despesas pagas (contas)', moneyTxt(C.despTot)], ['Lucro líquido', moneyTxt(liq)], ['Margem líquida', L.liq ? nTxt(liq / L.liq * 100, 1) + '%' : '']);
          rows[0][0] = 'Lucro e rentabilidade (com as contas pagas)';
        }
      } catch (e) { console.warn(e); }
      return origCsv.call(this, nome, rows);
    };
    try { return origLucroCsv.apply(this, arguments); } finally { csv = origCsv; }
  };

  /* ================= janela da conta: caixa "Ler boleto" ================= */
  let lido = null;          // boleto lido na janela aberta
  let nota = null;          // nota fiscal lida na janela aberta: {chave, cnpj, numero, serie, mes, rf}
  function novaPorBoleto(cod) { openConta(null); setTimeout(() => { const i = document.getElementById('bolCod'); if (i) { i.focus(); if (cod) { i.value = cod; aplicar(); } } }, 30); }
  const leitorHTML = (pre, valor, ph) => '<div class="bolin"><input id="' + pre + 'Cod" inputmode="numeric" autocomplete="off" placeholder="' + ph + '" value="' + esc(valor || '') + '">' +
      '<button type="button" class="mini" id="' + pre + 'Cam" title="Ler com a câmera">' + ic('cam') + ' Câmera</button>' +
      '<label class="mini bolfile" style="margin:0;cursor:pointer" title="Enviar foto">' + ic('image') + ' Foto<input type="file" accept="image/*" id="' + pre + 'Arq" hidden></label></div>';
  /* liga campo + câmera + foto: chama ler(origem) quando há código para conferir */
  function ligarLeitor(pre, out, ler) {
    const inp = document.getElementById(pre + 'Cod');
    /* Leitura com erro vinda do leitor (ou colada): limpa o campo sozinho para passar o leitor de novo.
       O leitor "digita" muito rápido; quem digita à mão não perde o que digitou. */
    let ini = 0;
    const limpaSeErro = (r, origem) => Promise.resolve(r).then(v => {
      if (v !== 'erro') return;
      inp.value = ''; inp.focus();
      const o = out(), p = o && o.querySelector('.bolerr');
      if (p && !p.querySelector('.limpo')) p.insertAdjacentHTML('beforeend', ' <span class="limpo">' + (origem === 'colou' ? 'Campo limpo: cole de novo.' : 'Campo limpo: passe o leitor de novo.') + '</span>');
    });
    inp.addEventListener('input', () => { if (inp.value.length <= 1) ini = performance.now(); ler('digitando'); });
    inp.addEventListener('paste', () => setTimeout(() => limpaSeErro(ler('colou'), 'colou'), 0));
    // o leitor de código de barras "digita" rápido e aperta Enter: não pode enviar o formulário
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return; e.preventDefault();
      const n = inp.value.length, rapido = n > 3 && (performance.now() - ini) / n < 45;
      const r = ler('leitor'); if (rapido) limpaSeErro(r, 'leitor');
    });
    document.getElementById(pre + 'Cam').addEventListener('click', () => abrirCamera(cod => { inp.value = cod; ler('camera'); }));
    document.getElementById(pre + 'Arq').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return; const o = out();
      o.innerHTML = '<p class="hint" style="margin:.4rem 0 0">Procurando o código na foto…</p>';
      await new Promise(r => setTimeout(r, 30));
      const cod = await lerArquivo(f).catch(() => null); e.target.value = '';
      if (cod) { inp.value = cod; ler('foto'); }
      else { o.innerHTML = '<p class="bolerr">' + ic('alert') + ' Não achei o código nessa foto. Tire outra mais perto, com o papel deitado e bem iluminado, ou digite os números.</p>'; paintIcons(o); }
    });
    return inp;
  }
  function caixaBoleto(c) {
    const ja = c && c.bol;
    return '<div class="bolbox" id="bolBox"><div class="boltit">' + ic('barcode') + ' ' + (ja ? 'Boleto desta conta' : 'Ler boleto ou nota fiscal <small class="muted" style="font-weight:600">(opcional)</small>') + '</div>' +
      '<div id="bolNota"></div>' +
      leitorHTML('bol', ja ? linhaFmt(c.bol.linha) : '', 'Passe o leitor no boleto ou na nota (DANFE), ou cole os números') +
      '<div id="bolOut"></div></div>';
  }
  function setVal(id, v) { const el = document.getElementById(id); if (el && v !== undefined && v !== null) { el.value = v; el.dispatchEvent(new Event('change', {bubbles:true})); } }
  function selecionarCompraMercadoria() {
    const g = planos.find(x => x.id === 'com'); if (!g) return;
    const k = g.cats.find(x => /mercadoria/i.test(x.nome)); setVal('kG', g.id);
    if (k) setVal('kC', k.id);
  }
  const fornByCnpj = c => c ? forns().find(f => f.cnpj === c) : null;
  const notaTxt = n => 'NF ' + numNota(n.numero) + (n.serie > 1 ? ' série ' + n.serie : '');
  function guardarNota(f, n) {
    f.notas = (f.notas || []).filter(x => x.chave !== n.chave);
    f.notas.push({chave:n.chave, numero:n.numero, serie:n.serie, mes:n.mes, at:new Date().toISOString()});
    if (f.notas.length > 40) f.notas = f.notas.slice(-40);
  }
  /* nota fiscal lida na janela da conta: acha (ou busca na Receita) o fornecedor e deixa o campo livre para o boleto */
  async function aplicarNota(n, inp) {
    nota = n; inp.value = ''; inp.placeholder = 'Agora passe o leitor no boleto desta nota (opcional)';
    document.getElementById('bolOut').innerHTML = '';
    const box = document.getElementById('bolNota'), kF = document.getElementById('kF'), kD = document.getElementById('kD'), kO = document.getElementById('kO');
    const ja = contas.filter(c => c.nota && c.nota.chave === n.chave);
    const pinta = (txt) => {
      box.innerHTML = '<div class="notabox"><span class="nfi">' + ic('receipt') + '</span><div><b>Nota fiscal ' + numNota(n.numero) + '</b>' + (n.serie > 1 ? ' · série ' + n.serie : '') + ' · ' + n.mes +
        '<small>' + txt + '</small></div><button type="button" class="mini" id="bolNx" aria-label="Tirar a nota">' + ic('x') + '</button></div>' +
        (ja.length ? '<p class="hint" style="margin:.35rem 0 0">Essa nota já tem ' + ja.length + (ja.length > 1 ? ' contas lançadas' : ' conta lançada') + ' (' + ja.map(c => dBr(c.venc)).join(', ') + '). Normal se o pagamento é parcelado.</p>' : '');
      paintIcons(box);
      document.getElementById('bolNx').addEventListener('click', () => { nota = null; box.innerHTML = ''; inp.placeholder = 'Passe o leitor no boleto ou na nota (DANFE), ou cole os números'; fornHint(); });
    };
    const poe = nome => {
      if (kF) { kF.value = nome; fornHint(); }
      if (kO && !kO.value.trim()) kO.value = notaTxt(n);
      if (kD && (!kD.value.trim() || /^Boleto /.test(kD.value))) kD.value = ('Boleto ' + nome).slice(0, 60);
      selecionarCompraMercadoria();
    };
    const f = fornByCnpj(n.cnpj);
    if (f) { pinta(esc(f.nome) + ' · CNPJ ' + cnpjFmt(n.cnpj) + ' · <span class="bolok">fornecedor cadastrado</span>'); poe(f.nome); sound('ok'); inp.focus(); return; }
    pinta('CNPJ ' + cnpjFmt(n.cnpj) + ' · buscando o fornecedor na Receita…');
    const d = await buscarCnpj(n.cnpj);
    if (nota !== n) return;
    if (d && !d.naoAchou) {
      n.rf = d; const nome = (d.fantasia || d.razao).slice(0, 50);
      pinta(esc(d.razao) + ' · CNPJ ' + cnpjFmt(n.cnpj) + (d.situacao && !/ativa/i.test(d.situacao) ? ' · <b style="color:var(--red)">' + esc(d.situacao) + '</b>' : '') + '<br>Fornecedor novo: será cadastrado com os dados da Receita.');
      poe(nome);
    } else { pinta('CNPJ ' + cnpjFmt(n.cnpj) + ' · não consegui buscar o nome agora: digite o fornecedor abaixo.'); fornHint(); if (kF) kF.focus(); }
    sound('ok'); if (kF && kF.value) inp.focus();
  }
  function aplicar(origem) {
    const inp = document.getElementById('bolCod'), out = document.getElementById('bolOut'); if (!inp || !out) return;
    const t = so(inp.value);
    if (!t) { lido = null; out.innerHTML = ''; return; }
    if (t.length < 44 && origem === 'digitando') { out.innerHTML = '<p class="hint" style="margin:.4rem 0 0">' + t.length + ' números…</p>'; return; }
    const b = lerCodigo(t);
    if (b.erro) { lido = null; out.innerHTML = '<p class="bolerr">' + ic('alert') + ' ' + esc(b.erro) + '</p>'; paintIcons(out); return 'erro'; }
    if (b.tipo === 'nfe') { aplicarNota(b, inp); return; }
    lido = b; inp.value = linhaFmt(b.linha);
    const dup = contas.find(c => c.bol && c.bol.barras === b.barras && c.id !== (inp.dataset.conta || ''));
    const sug = nota ? null : sugerirForn(b);
    out.innerHTML = '<div class="bolres"><div><small>Valor</small><b>' + (b.valor ? brl(b.valor) : '—') + '</b></div><div><small>Vencimento</small><b>' + (b.venc ? dBr(b.venc) : '—') + '</b></div><div><small>' + (b.tipo === 'conv' ? 'Tipo' : 'Banco') + '</small><b>' + esc(b.nomeBanco) + '</b></div>' +
      '<div class="full">Código conferido ' + ic('check') + '</div></div>' +
      (b.aviso ? '<p class="hint" style="margin:.4rem 0 0">' + esc(b.aviso) + '</p>' : '') +
      (dup ? (() => { const df = dup.fornId && fornById(dup.fornId), st = stConta(dup);
        return '<div class="boldup"><b>' + ic('alert') + ' Esse boleto já foi cadastrado</b>' +
          '<span>' + esc(dup.desc) + (df || dup.forn ? ' · ' + esc(df ? df.nome : dup.forn) : '') + '</span>' +
          '<span>' + brl(dup.valor) + ' · vence ' + dBr(dup.venc) + ' · <span class="badge ' + st[1] + '">' + st[0] + '</span></span>' +
          '<button type="button" class="mini" id="bolDupAbre">' + ic('edit') + ' Abrir essa conta</button></div>'; })() : '') +
      (sug && !dup ? '<p class="bolsug bolok">' + ic('check') + ' Parece ser de <b>' + esc(sug.nome) + '</b> (igual a boletos anteriores).</p>' : '');
    paintIcons(out);
    if (dup) { const ab = document.getElementById('bolDupAbre'); if (ab) ab.addEventListener('click', () => { $('dlg').close(); openConta(dup); }); sound('error'); return 'dup'; }
    if (origem === 'editar') return;
    // parcela já lançada por uma nota fiscal recebida, com o mesmo valor e vencimento próximo: junta o boleto nela
    const dd = (a, z) => Math.abs((new Date(a + 'T12:00') - new Date(z + 'T12:00')) / 864e5);
    const par = !inp.dataset.conta && b.valor && b.venc ? contas.find(c => c.nota && !c.bol && !c.pago && Math.abs(c.valor - b.valor) < .01 && dd(c.venc, b.venc) <= 5) : null;
    if (par) {
      out.insertAdjacentHTML('beforeend', '<div class="boldup" style="border-color:#bfe5cf;background:#f1fbf5;color:inherit"><b style="color:var(--green)">' + ic('receipt') + ' Essa parcela já veio da nota fiscal</b>' +
        '<span>' + esc(par.desc) + ' · ' + brl(par.valor) + ' · vence ' + dBr(par.venc) + '</span>' +
        '<button type="button" class="mini primary" id="bolJunta">' + ic('check') + ' Juntar o boleto a essa parcela</button></div>');
      paintIcons(out);
      document.getElementById('bolJunta').addEventListener('click', () => {
        par.bol = {barras:b.barras, linha:b.linha, banco:b.banco, nome:b.nomeBanco};
        if (b.venc && par.venc !== b.venc) par.venc = b.venc;
        const f = par.fornId && fornById(par.fornId); if (f) { aprender(f, b); saveForn(); }
        saveFin(); $('dlg').close(); renderFin(); sound('ok'); feedback('Boleto juntado à parcela da nota.');
      });
    }
    if (b.valor) setVal('kV', moneyTxt(b.valor));
    if (b.venc) setVal('kVe', b.venc);
    const kF = document.getElementById('kF'), kD = document.getElementById('kD');
    if (sug && kF && !kF.value.trim()) kF.value = sug.nome;
    if (kD && !kD.value.trim()) kD.value = (kF && kF.value.trim() ? 'Boleto ' + kF.value.trim() : b.tipo === 'conv' ? b.nomeBanco : 'Boleto ' + b.nomeBanco).slice(0, 60);
    if (b.tipo === 'banco' && kF && (kF.value.trim() || sug)) selecionarCompraMercadoria();
    fornHint();
    sound && sound('ok');
    if (kF && !kF.value.trim()) kF.focus();
  }
  function fornHint() {
    const kF = document.getElementById('kF'), h = document.getElementById('bolFh'); if (!kF || !h) return;
    const n = kF.value.trim(), f = fornByNome(n);
    h.innerHTML = !n ? '' : f ? '<span class="bolok">' + ic('check') + ' Fornecedor cadastrado</span>' : '<label class="chk" style="margin:0"><input type="checkbox" id="bolNovoF" checked> Cadastrar "' + esc(n) + '" em Fornecedores' + (nota && nota.rf ? ' (com CNPJ e dados da Receita)' : nota ? ' (com o CNPJ da nota)' : '') + '</label>';
    paintIcons(h);
  }
  const origConta = openConta;
  openConta = function (c, notaInicial) {
    const r = origConta.apply(this, arguments);
    lido = c && c.bol ? Object.assign({}, c.bol) : null;
    nota = null;
    const body = document.getElementById('dlgBody');
    body.insertAdjacentHTML('afterbegin', caixaBoleto(c));
    const inp = ligarLeitor('bol', () => document.getElementById('bolOut'), aplicar);
    if (c) inp.dataset.conta = c.id;
    // fornecedor: lista do cadastro
    const kF = document.getElementById('kF');
    if (kF) {
      kF.setAttribute('list', 'bolFl'); kF.placeholder = 'Escolha ou digite';
      if (c && c.fornId && fornById(c.fornId) && !kF.value) kF.value = fornById(c.fornId).nome;
      kF.insertAdjacentHTML('afterend', '<datalist id="bolFl">' + forns().slice().sort((a, b) => a.nome.localeCompare(b.nome)).map(f => '<option value="' + esc(f.nome) + '">').join('') + '</datalist><small class="hint" id="bolFh" style="display:block;margin-top:.25rem"></small>');
      kF.addEventListener('input', fornHint); fornHint();
    }
    if (lido) aplicar('editar');
    if (c && c.nota) { const nb = document.getElementById('bolNota'); nota = Object.assign({}, c.nota); nb.innerHTML = '<div class="notabox"><span class="nfi">' + ic('receipt') + '</span><div><b>Nota fiscal ' + numNota(c.nota.numero) + '</b> · ' + esc(c.nota.mes || '') + '<small>Chave ' + esc(c.nota.chave) + '</small></div></div>'; }
    if (notaInicial) setTimeout(() => aplicarNota(Object.assign({}, notaInicial), inp), 0);
    paintIcons(body);
    // ao salvar: guarda boleto e nota na conta e liga ao fornecedor
    const okOrig = dlgOnOk;
    dlgOnOk = function () {
      const antes = new Set(contas.map(x => x.id));
      if (inp.value.trim() && !lido) return dlgErr('O código do boleto não confere. Corrija ou apague o código.');
      if (lido && contas.some(x => x.bol && x.bol.barras === lido.barras && x !== c)) return dlgErr('Esse boleto já foi cadastrado. Abra a conta que já existe ou apague o código.');
      const nome = kF ? kF.value.trim() : '';
      const novoF = document.getElementById('bolNovoF'), criarF = nome && !fornByNome(nome) && novoF && novoF.checked;
      const res = okOrig();
      if (res === false) return false;
      let f = fornByNome(nome);
      if (!f && criarF) {
        const rf = nota && nota.rf;
        f = {id:uid(), nome, cnpj: nota && !fornByCnpj(nota.cnpj) ? nota.cnpj : '', fone: rf ? rf.fone : '', contato:'', obs:'', chaves:[], criado:new Date().toISOString(),
          razao: rf ? rf.razao : '', endereco: rf ? rf.endereco : '', email: rf ? rf.email : '', situacao: rf ? rf.situacao : ''};
        forns().push(f);
      }
      if (f && nota && !f.cnpj && !fornByCnpj(nota.cnpj)) f.cnpj = nota.cnpj;
      const alvo = c ? [c] : contas.filter(x => !antes.has(x.id));
      for (const x of alvo) {
        if (f) x.fornId = f.id; else delete x.fornId;
        if (x === alvo[0] || !lido) { if (lido) x.bol = {barras:lido.barras, linha:lido.linha, banco:lido.banco, nome:lido.nomeBanco}; else delete x.bol; }
        if (nota) x.nota = {chave:nota.chave, numero:nota.numero, serie:nota.serie, mes:nota.mes}; else delete x.nota;
      }
      if (f && lido) aprender(f, lido);
      if (f && nota) guardarNota(f, nota);
      if (f || criarF) saveForn();
      saveFin(); renderFin();
      return res;
    };
    return r;
  };

  /* ================= ler nota fiscal pela tela Fornecedores ================= */
  function lerNotaDlg() {
    openDlg('Ler nota fiscal', '<p class="hint" style="margin-top:0">Passe o leitor no código de barras da nota (DANFE), use a câmera ou digite os 44 números da <b>chave de acesso</b>. O fornecedor é cadastrado sozinho pelo CNPJ.</p>' +
      leitorHTML('nf', '', 'Chave de acesso da nota') + '<div id="nfOut"></div>', null, null);
    const out = document.getElementById('nfOut');
    const inp = ligarLeitor('nf', () => out, async origem => {
      const t = so(inp.value);
      if (!t) { out.innerHTML = ''; return; }
      if (t.length < 44 && origem === 'digitando') { out.innerHTML = '<p class="hint" style="margin:.4rem 0 0">' + t.length + ' de 44 números…</p>'; return; }
      if (!chaveOk(t)) { out.innerHTML = '<p class="bolerr">' + ic('alert') + ' ' + (barraOk(t) || t.length === 47 || t.length === 48 ? 'Isso é um boleto. Para lançar boleto use <b>Contas a pagar → Ler boleto</b>.' : 'A chave não confere (algum número errado). Leia de novo.') + '</p>'; paintIcons(out); return 'erro'; }
      const n = lerChave(t); inp.value = t.replace(/(\d{4})(?=\d)/g, '$1 ');
      const f = fornByCnpj(n.cnpj);
      if (!f) { $('dlg').close(); editForn(null, n.cnpj, n); return; }
      const nova = !(f.notas || []).some(x => x.chave === n.chave);
      guardarNota(f, n); saveForn(); sound('ok'); renderForn();
      out.innerHTML = '<div class="notabox" style="margin-top:.6rem"><span class="nfi">' + ic('receipt') + '</span><div><b>Nota ' + numNota(n.numero) + ' de ' + esc(f.nome) + '</b> · ' + n.mes + '<small>' + (nova ? 'Nota guardada no fornecedor.' : 'Essa nota já estava guardada.') + '</small></div></div>' +
        '<p style="margin-top:.7rem;display:flex;gap:.5rem;flex-wrap:wrap"><button type="button" class="primary" id="nfBol">' + ic('barcode') + ' Lançar boleto desta nota</button><button type="button" class="mini" id="nfOutra">Ler outra nota</button></p>';
      paintIcons(out);
      document.getElementById('nfBol').addEventListener('click', () => { $('dlg').close(); showTab('fin'); openConta(null, n); });
      document.getElementById('nfOutra').addEventListener('click', () => { inp.value = ''; out.innerHTML = ''; inp.focus(); });
    });
    inp.focus();
  }

  /* ================= certificado digital A1 (para baixar as notas na SEFAZ) =================
     O arquivo e a senha vão direto para o servidor da loja (função "nfe" do Supabase), que confere e
     guarda cifrado. Nada fica no navegador: o campo da senha é limpo assim que o envio termina. */
  const NFE_URL = 'https://enjzzwhjvgxiihmteuyu.supabase.co/functions/v1/nfe';
  const NFE_KEY = 'sb_publishable_nfrKVSYJD-rK8gltOxMVDA_wS-Nh5-Y';
  async function nfeApi(body) {
    if (typeof window.mauroNuvemToken !== 'function') throw Object.assign(Error('login'), {login:true});
    const t = await window.mauroNuvemToken();
    const r = await fetch(NFE_URL, {method:'POST', headers:{apikey:NFE_KEY, Authorization:'Bearer ' + t, 'Content-Type':'application/json'}, body:JSON.stringify(body)});
    if (r.status === 401) throw Object.assign(Error('negado'), {negado:true});
    // dono com o código do celular ligado: pede os 6 números uma vez e tenta de novo (a sessão fica liberada)
    if (r.status === 403 && !body._codigo && typeof window.mauroNuvemCodigo === 'function' && await window.mauroNuvemCodigo().catch(() => false)) {
      const code = (prompt('Por segurança, digite o código de 6 números do aplicativo autenticador do seu celular (Mauro Rações):') || '').replace(/\D/g, '');
      if (code.length !== 6) throw Object.assign(Error('negado'), {negado:true});
      let ok = false;
      try { ok = await window.mauroNuvemCodigo(code); } catch (e) { if (e.codigo) { feedback('Código errado ou vencido. Tente de novo.', true); throw Object.assign(Error('negado'), {negado:true}); } throw e; }
      if (!ok) throw Object.assign(Error('negado'), {negado:true});
      return nfeApi({...body, _codigo:true});
    }
    if (!r.ok) throw Error('rede');
    return r.json();
  }
  const NFE_ERROS = {
    senha_errada:'A senha não confere com esse certificado. Confira e tente de novo.',
    arquivo_invalido:'Esse arquivo não parece um certificado A1 (.pfx ou .p12).',
    outro_titular:'Esse certificado não é o e-CNPJ da loja (CNPJ 46.731.696/0001-27), por isso não serve para baixar as notas. Ele não foi guardado.',
    vencido:'Esse certificado está vencido. Ele não foi guardado.',
    pfx_incompleto:'O arquivo não tem a chave do certificado. Exporte de novo marcando "exportar a chave privada".',
    dados:'Escolha o arquivo e digite a senha.', banco:'O servidor não conseguiu guardar agora. Tente de novo em instantes.',
  };
  function certHTML(c) {
    if (!c) return '<div class="notabox"><span class="nfi">' + ic('lock') + '</span><div><b>Nenhum certificado guardado</b><small>Envie o arquivo do certificado A1 e a senha abaixo.</small></div></div>';
    const ok = c.cnpj_bate && !c.vencido;
    return '<div class="notabox"' + (ok ? '' : ' style="border-color:var(--red)"') + '><span class="nfi">' + ic(ok ? 'check' : 'alert') + '</span><div><b>' + esc(c.tipo) + ' · ' + esc(c.titular) + '</b>' +
      '<small>' + (c.cnpj ? 'CNPJ ' + esc(cnpjFmt(c.cnpj)) + (c.cnpj_bate ? ' (da loja)' : ' (não é o da loja)') : 'Sem CNPJ: é certificado de pessoa física') + '</small>' +
      '<small>Válido até ' + dBr(c.valido_ate) + (c.vencido ? ' · <b style="color:var(--red)">vencido</b>' : ' · faltam ' + c.dias_restantes + ' dias') + '</small></div></div>';
  }
  function sefazHTML(z) {
    if (!z) return '';
    if (z.erro) return '<p class="bolerr">' + ic('alert') + ' Não consegui falar com a SEFAZ: ' + esc(z.erro) + '</p>';
    const bom = z.cStat === '137' || z.cStat === '138';
    if (z.esperando) return '<p class="hint" style="margin:.6rem 0 0">' + ic('check') + ' Conexão com a SEFAZ ok. A próxima busca de notas é a partir de ' + new Date(z.espera_ate).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}) + '.</p>';
    const k = (z.novas || 0) + (z.completas || 0);
    return '<p class="' + (bom ? 'hint' : 'bolerr') + '" style="margin:.6rem 0 0">' + ic(bom ? 'check' : 'alert') + ' SEFAZ respondeu: ' + esc(z.xMotivo || ('código ' + z.cStat)) +
      (bom ? ' · ' + k + ' nota' + (k === 1 ? '' : 's') + ' nova' + (k === 1 ? '' : 's') + '. Veja em <b>Notas recebidas</b>.' : '') + '</p>';
  }
  function certDlg() {
    openDlg('Certificado digital', '<p class="hint" style="margin-top:0">Com o certificado <b>A1 (e-CNPJ)</b> da loja, o sistema busca sozinho na SEFAZ as notas que os fornecedores emitiram para a loja. O arquivo e a senha vão direto para o servidor da loja e ficam guardados cifrados. Nada fica salvo neste aparelho.</p>' +
      '<div id="ctAtual"><p class="hint">Conferindo o certificado guardado…</p></div>' +
      '<label style="margin-top:.9rem">Arquivo do certificado (.pfx ou .p12)<input type="file" id="ctArq" accept=".pfx,.p12,application/x-pkcs12"></label>' +
      '<label>Senha do certificado<input type="password" id="ctSenha" autocomplete="new-password" spellcheck="false" placeholder="A senha que você usa para instalar o certificado"></label>' +
      '<p style="margin-top:.7rem;display:flex;gap:.5rem;flex-wrap:wrap"><button type="button" class="primary" id="ctEnviar">' + ic('lock') + ' Enviar e conferir</button><button type="button" class="mini" id="ctApagar" hidden>' + ic('trash') + ' Remover certificado</button></p>' +
      '<div id="ctAutoBox"></div><div id="ctOut"></div>', null, null);
    const atual = document.getElementById('ctAtual'), out = document.getElementById('ctOut'), arq = document.getElementById('ctArq'), sen = document.getElementById('ctSenha'), btn = document.getElementById('ctEnviar'), del = document.getElementById('ctApagar');
    const falha = e => '<p class="bolerr">' + ic('alert') + ' ' + (e.login ? 'Entre na <b>Nuvem</b> (botão no alto do app) com o e-mail do dono da loja.' : e.negado ? 'Só o e-mail do dono da loja pode cuidar do certificado.' : 'Sem conexão com o servidor. Tente de novo.') + '</p>';
    const pinta = el => { paintIcons(el); };
    nfeApi({action:'status'}).then(j => {
      atual.innerHTML = certHTML(j.certificado); del.hidden = !j.certificado; pinta(atual);
      if (j.certificado && j.estado) { NF.estado = Object.assign(NF.estado || {}, j.estado); const bx = document.getElementById('ctAutoBox'); bx.innerHTML = cienciaAutoHTML();
        document.getElementById('ctAuto').addEventListener('change', async ev => { const v = ev.target.checked; try { const r = await nfeApi({action:'config', ciencia_auto:v}); if (r.ok) { NF.estado.ciencia_auto = v; feedback(v ? 'Ciência automática ligada.' : 'Ciência automática desligada.'); } } catch { ev.target.checked = !v; feedback('Sem conexão. Tente de novo.', true); } }); }
    })
      .catch(e => { atual.innerHTML = falha(e); pinta(atual); });
    btn.addEventListener('click', async () => {
      const f = arq.files && arq.files[0];
      if (!f || !sen.value) { out.innerHTML = '<p class="bolerr">' + ic('alert') + ' ' + NFE_ERROS.dados + '</p>'; pinta(out); return; }
      if (f.size > 30000) { out.innerHTML = '<p class="bolerr">' + ic('alert') + ' ' + NFE_ERROS.arquivo_invalido + '</p>'; pinta(out); return; }
      btn.disabled = true; out.innerHTML = '<p class="hint">Enviando e conferindo com a SEFAZ… pode levar alguns segundos.</p>';
      try {
        const b = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
        const j = await nfeApi({action:'salvar', pfx:btoa(bin), senha:sen.value});
        if (j.ok) {
          atual.innerHTML = certHTML(j.certificado); del.hidden = false; arq.value = '';
          out.innerHTML = '<p class="hint" style="margin:.6rem 0 0">' + ic('check') + ' Certificado guardado no servidor da loja.</p>' + sefazHTML(j.sefaz);
          sound('ok');
        } else {
          out.innerHTML = (j.certificado ? certHTML(j.certificado) : '') + '<p class="bolerr">' + ic('alert') + ' ' + (NFE_ERROS[j.erro] || 'Não deu certo: ' + esc(j.erro || '')) + '</p>';
          sound('error');
        }
      } catch (e) { out.innerHTML = falha(e); }
      sen.value = ''; btn.disabled = false; pinta(out); pinta(atual);
    });
    del.addEventListener('click', async () => {
      if (!confirm('Remover o certificado do servidor? A busca automática de notas para até você enviar de novo.')) return;
      try { const j = await nfeApi({action:'apagar'}); if (j.ok) { atual.innerHTML = certHTML(null); del.hidden = true; out.innerHTML = ''; pinta(atual); } }
      catch (e) { out.innerHTML = falha(e); pinta(out); }
    });
  }

  /* ================= notas recebidas (SEFAZ) =================
     O servidor da loja baixa sozinho as notas emitidas para o CNPJ da loja (função "nfe", tabela nfe_notas).
     Aqui: lista, detalhe com itens e parcelas, "Lançar parcelas" em Contas a pagar e "Dar entrada no estoque".
     O que foi feito fica marcado na nota (servidor) e nas contas (c.nota). */
  const SB_REST = 'https://enjzzwhjvgxiihmteuyu.supabase.co/rest/v1/';
  async function sbGet(caminho) {
    const t = await window.mauroNuvemToken();
    const r = await fetch(SB_REST + caminho, {headers:{apikey:NFE_KEY, Authorization:'Bearer ' + t}});
    if (!r.ok) throw Error('rede');
    return r.json();
  }
  async function sbRpc(fn, args) {
    const t = await window.mauroNuvemToken();
    const r = await fetch(SB_REST + 'rpc/' + fn, {method:'POST', headers:{apikey:NFE_KEY, Authorization:'Bearer ' + t, 'Content-Type':'application/json'}, body:JSON.stringify(args)});
    if (!r.ok) throw Error('rede');
  }
  const NF = window.MauroNotas = {lista:null, estado:null, erro:'', buscando:false, filtro:'pend'};
  const temNuvem = () => typeof window.mauroNuvemToken === 'function';
  async function carregarNotas() {
    if (!temNuvem()) { NF.erro = 'login'; return; }
    try {
      const [l, e] = await Promise.all([
        sbGet('nfe_notas?select=chave,emit_cnpj,emit_nome,numero,serie,emissao,valor,situacao,completa,dados,ciencia_em,ciencia_cstat,ciencia_motivo,lancada_em,entrada_em&order=emissao.desc.nullslast&limit=300'),
        sbGet('nfe_estado?select=ult_nsu,ultima,espera_ate,cstat,motivo,ciencia_auto&id=eq.1')]);
      NF.lista = l; NF.estado = e[0] || null; NF.erro = '';
    } catch (e) { NF.erro = e.login ? 'login' : 'rede'; }
  }
  const ENTRADA_ON = false; // dono pediu (16/12): por enquanto só as parcelas; a entrada no estoque fica guardada para depois
  const PRAZO = 10 * 864e5;
  const contasDaNota = ch => contas.filter(c => c.nota && c.nota.chave === ch);
  const lancada = n => !!n.lancada_em || contasDaNota(n.chave).length > 0;
  const noPrazo = n => n.emissao && Date.now() - new Date(n.emissao).getTime() < PRAZO;
  const pendente = n => n.situacao === 'autorizada' && (n.completa ? !(lancada(n) && (n.entrada_em || !ENTRADA_ON)) : noPrazo(n));
  const dtBr = iso => iso ? new Date(iso).toLocaleDateString('pt-BR') : '';
  const hrBr = iso => iso ? new Date(iso).toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : '';
  const nomeEmit = n => { const f = fornByCnpj(n.emit_cnpj); return f ? f.nome : bonito((n.dados && n.dados.emit && n.dados.emit.fant) || n.emit_nome || 'Sem nome'); };
  const mesNota = n => n.chave.slice(4, 6) + '/20' + n.chave.slice(2, 4);
  function stNota(n) {
    if (n.situacao !== 'autorizada') return ['Cancelada', 'r'];
    if (!n.completa) return n.ciencia_em ? ['Aguardando XML', 'b'] : noPrazo(n) ? ['Só o resumo', 'b'] : ['Só o resumo', 'k'];
    const l = lancada(n), e = !!n.entrada_em || !ENTRADA_ON;
    return l && e ? ['Tudo feito', 'g'] : l ? ['Falta estoque', ''] : e ? ['Falta lançar contas', ''] : ['Nova', 'r'];
  }
  /* busca na SEFAZ (o servidor respeita a espera de 1 hora; aqui só pedimos se já passou) */
  async function sincronizarNotas(manual) {
    if (NF.buscando || !temNuvem()) return;
    const e = NF.estado;
    if (!manual && e && (e.espera_ate && new Date(e.espera_ate) > new Date())) return;
    NF.buscando = true; if (curTab === 'forn') renderForn();
    let r = null;
    try { r = await nfeApi({action:'sincronizar'}); } catch (x) { r = {ok:false, erro: x.negado ? 'negado' : 'rede'}; }
    NF.buscando = false; NF.ultimaBusca = r;
    await carregarNotas(); badgeNotas();
    if (curTab === 'forn') renderForn();
    return r;
  }
  function badgeNotas() {
    const bf = document.querySelector('#nav [data-btab="forn"]'); if (!bf) return;
    let b = bf.querySelector('#bdNf'); if (!b) { bf.insertAdjacentHTML('beforeend', '<b class="asb2" id="bdNf" hidden></b>'); b = bf.querySelector('#bdNf'); }
    const n = (NF.lista || []).filter(x => x.completa && pendente(x)).length; b.hidden = !n; b.textContent = n;
  }
  function buscaTxt() {
    const e = NF.estado, z = NF.ultimaBusca && NF.ultimaBusca.sefaz;
    if (NF.buscando) return 'Buscando na SEFAZ…';
    if (!e || !e.ultima) return 'Ainda não buscou nenhuma vez.';
    let t = 'Última busca ' + hrBr(e.ultima);
    if (e.espera_ate && new Date(e.espera_ate) > new Date()) t += ' · próxima a partir de ' + new Date(e.espera_ate).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}) + ' (regra da SEFAZ: 1 hora entre buscas)';
    if (z && !z.esperando && z.ok) t += ' · ' + (z.novas + z.completas ? (z.novas + z.completas) + ' nota' + (z.novas + z.completas > 1 ? 's' : '') + ' nova' + (z.novas + z.completas > 1 ? 's' : '') + ' ou atualizada' + (z.novas + z.completas > 1 ? 's' : '') : 'nada novo');
    return t;
  }
  function notasHTML() {
    if (NF.erro === 'login' || !temNuvem()) return '<p class="empty">' + ic('lock') + '<b>Entre na Nuvem para ver as notas.</b><br>As notas chegam pelo servidor da loja: use o botão <b>Nuvem</b> no alto do app.</p>';
    if (!NF.lista) return '<p class="hint">' + (NF.erro ? 'Sem conexão com o servidor. Tente de novo.' : 'Carregando as notas…') + '</p>';
    const z = NF.ultimaBusca;
    const erroBusca = z && (z.erro || (z.sefaz && z.sefaz.erro)) ? '<p class="bolerr">' + ic('alert') + ' ' + (z.erro === 'negado' ? 'Seu login não tem acesso às notas.' : z.erro === 'sem_certificado' ? 'Falta o certificado digital: o dono envia em <b>Certificado digital</b>.' : 'A busca não deu certo agora: ' + esc(z.erro || z.sefaz.erro)) + '</p>' : '';
    const q = norm(fF.q);
    const l = NF.lista.filter(n => (NF.filtro === 'todas' || pendente(n)) && (!q || norm(nomeEmit(n) + ' ' + n.emit_nome + ' ' + n.emit_cnpj + ' ' + n.numero).includes(q)));
    const np = NF.lista.filter(pendente).length;
    const linha = n => { const st = stNota(n), d = n.dados || {};
      return '<tr data-nf="' + n.chave + '"><td><b>' + esc(nomeEmit(n)) + '</b><br><small class="muted">NF ' + numNota(n.numero) + (n.serie > 1 ? ' série ' + n.serie : '') + ' · CNPJ ' + esc(cnpjFmt(n.emit_cnpj)) + '</small></td>' +
        '<td>' + dtBr(n.emissao) + '</td><td class="n"><b>' + brl(n.valor) + '</b></td>' +
        '<td class="n">' + (n.completa ? (d.itens || []).length + ' ite' + ((d.itens || []).length === 1 ? 'm' : 'ns') + (d.dups && d.dups.length ? '<br><small class="muted">' + d.dups.length + ' parcela' + (d.dups.length > 1 ? 's' : '') + '</small>' : '') : '<small class="muted">—</small>') + '</td>' +
        '<td><span class="badge ' + st[1] + '">' + st[0] + '</span></td><td><button type="button" class="mini" data-nf="' + n.chave + '">Abrir</button></td></tr>'; };
    return '<div class="nfbar"><span class="muted">' + ic('clock') + ' ' + esc(buscaTxt()) + '</span><button type="button" class="mini primary" id="nfBusca"' + (NF.buscando ? ' disabled' : '') + '>' + ic('repeat') + ' Buscar agora</button></div>' + erroBusca +
      '<div class="nfchips"><button type="button" class="mini' + (NF.filtro === 'pend' ? ' on' : '') + '" data-nff="pend">A fazer (' + np + ')</button><button type="button" class="mini' + (NF.filtro === 'todas' ? ' on' : '') + '" data-nff="todas">Todas (' + NF.lista.length + ')</button></div>' +
      (l.length ? '<div class="nftab"><table class="tbl"><tr><th>Fornecedor · nota</th><th>Emissão</th><th class="n">Valor</th><th class="n">Itens</th><th>Situação</th><th></th></tr>' + l.map(linha).join('') + '</table></div>'
        : '<p class="empty">' + ic('check') + '<b>' + (NF.lista.length ? 'Nenhuma nota a fazer.' : 'Nenhuma nota ainda.') + '</b><br>' + (NF.lista.length ? 'Veja <b>Todas</b> para as antigas.' : 'Quando um fornecedor emitir nota para o CNPJ da loja, ela aparece aqui.') + '</p>');
  }
  /* fornecedor da nota: acha pelo CNPJ ou cadastra com os dados da própria nota */
  function fornDaNota(n) {
    let f = fornByCnpj(n.emit_cnpj); const e = (n.dados && n.dados.emit) || {};
    if (!f) {
      let nome = bonito(e.fant || n.emit_nome || 'Fornecedor').slice(0, 50);
      if (fornByNome(nome)) nome = (nome + ' ' + n.emit_cnpj.slice(8, 12)).slice(0, 50);
      f = {id:uid(), nome, cnpj:n.emit_cnpj, fone:so(e.fone), contato:'', obs:'', chaves:[], criado:new Date().toISOString(),
        razao:bonito(n.emit_nome), endereco:[bonito(e.cidade), e.uf].filter(Boolean).join('/'), email:'', situacao:''};
      forns().push(f);
    }
    guardarNota(f, {chave:n.chave, numero:n.numero, serie:n.serie, mes:mesNota(n)});
    saveForn();
    return f;
  }
  /* parcelas da nota x contas que já existem: as desta nota, ou um boleto lançado à mão antes
     (mesmo fornecedor, mesmo valor, vencimento com até 5 dias de diferença). Assim nada é lançado duas vezes. */
  const diasEntre = (a, b) => Math.abs((new Date(a + 'T12:00') - new Date(b + 'T12:00')) / 864e5);
  function dupsDaNota(n) { const d = n.dados || {}; return d.dups && d.dups.length ? d.dups : [{n:'', venc:dayKey(new Date(n.emissao || Date.now())), valor:n.valor}]; }
  function casarParcelas(n) {
    const f = fornByCnpj(n.emit_cnpj), nomes = new Set([f && f.nome, nomeEmit(n), bonito(n.emit_nome)].filter(Boolean).map(norm));
    const usadas = new Set();
    const doForn = c => (f && c.fornId === f.id) || (c.forn && nomes.has(norm(c.forn))) || (!c.forn && !c.fornId);
    return dupsDaNota(n).map(p => {
      const ok = c => !usadas.has(c.id) && Math.abs(c.valor - p.valor) < .01;
      let c = contas.find(c => ok(c) && c.nota && c.nota.chave === n.chave && diasEntre(c.venc, p.venc) <= 5)
        || contas.find(c => ok(c) && !c.nota && doForn(c) && diasEntre(c.venc, p.venc) <= 5);
      if (c) usadas.add(c.id);
      return {p, conta:c || null, manual: !!(c && (!c.nota || c.nota.chave !== n.chave))};
    });
  }
  function lancarParcelas(n) {
    const f = fornDaNota(n), casadas = casarParcelas(n), tot = casadas.length;
    const g = planos.find(x => x.id === 'com'), k = g && g.cats.find(x => /mercadoria/i.test(x.nome));
    const notaRef = {chave:n.chave, numero:n.numero, serie:n.serie, mes:mesNota(n)};
    let novas = 0, ligadas = 0;
    casadas.forEach(({p, conta, manual}, i) => {
      if (conta) {   // já existe: só liga à nota (e ao fornecedor), sem criar outra
        if (manual) { conta.nota = notaRef; conta.fornId = f.id; if (!conta.forn) conta.forn = f.nome; ligadas++; }
        return;
      }
      contas.push({id:uid(), desc:(f.nome + ' · NF ' + numNota(n.numero) + (tot > 1 ? ' ' + (i + 1) + '/' + tot : '')).slice(0, 60), valor:Math.round(p.valor * 100) / 100, venc:p.venc,
        gid:g ? g.id : planos[0].id, cid:k ? k.id : '', forn:f.nome, fornId:f.id, obs:(p.n ? 'Parcela ' + p.n + ' da ' : '') + 'NF ' + numNota(n.numero), rec:null, criada:new Date().toISOString(),
        nota:notaRef});
      novas++;
    });
    saveFin(); sbRpc('nfe_marcar', {p_chave:n.chave, p_campo:'lancada', p_valor:true}).catch(() => {});
    n.lancada_em = new Date().toISOString();
    return {novas, ligadas};
  }
  /* produto do sistema para cada item da nota: memória do fornecedor (código dele) > código de barras > nome parecido */
  const apOpcoes = () => { const l = [];
    for (const p of products) { for (const a of p.apres) l.push({v:p.id + '|' + a.id, t:p.nome + (apNome(a) ? ' · ' + apNome(a) : ''), ean:a.ean || ''});
      if (vendeGr(p)) l.push({v:p.id + '|g', t:p.nome + ' · granel (kg)', ean:''}); }
    return l.sort((a, b) => a.t.localeCompare(b.t)); };
  function palpite(it, f, ops) {
    const m = f.mapa && f.mapa[it.cod]; if (m && ops.some(o => o.v === m.v)) return {v:m.v, fator:m.fator || 1, como:'memoria'};
    if (it.ean) { const o = ops.find(o => o.ean === it.ean); if (o) return {v:o.v, fator:1, como:'ean'}; }
    const pal = s => new Set(norm(s).split(/[^a-z0-9]+/).filter(w => w.length > 2));
    const a = pal(it.nome); let best = null, bs = 0;
    for (const o of ops) { const b = pal(o.t); let c = 0; for (const w of a) if (b.has(w)) c++; const s = c / Math.max(1, Math.min(a.size, b.size)); if (s > bs) { bs = s; best = o; } }
    return bs >= .6 ? {v:best.v, fator:1, como:'nome'} : {v:'', fator:1, como:''};
  }
  function entradaNota(n, depois) {
    const d = n.dados || {}, itens = d.itens || [], f = fornDaNota(n), ops = apOpcoes();
    const optHTML = sel => '<option value="">— não dar entrada —</option>' + ops.map(o => '<option value="' + o.v + '"' + (o.v === sel ? ' selected' : '') + '>' + esc(o.t) + '</option>').join('');
    const rows = itens.map(it => ({it, ...palpite(it, f, ops)}));
    const COMO = {memoria:'como da outra vez', ean:'pelo código de barras', nome:'pelo nome (confira)'};
    openDlg('Entrada no estoque · NF ' + numNota(n.numero),
      '<p class="hint" style="margin-top:0">' + esc(f.nome) + ' · ' + itens.length + ' ite' + (itens.length === 1 ? 'm' : 'ns') + '. Escolha o produto do sistema de cada item. Se o fornecedor vende em caixa ou fardo, mude a <b>quantidade que entra</b> (ex.: 2 fardos de 12 = 24). O sistema lembra na próxima nota deste fornecedor.</p>' +
      '<div class="nftab"><table class="tbl nfent"><tr><th>Item da nota</th><th>Produto no sistema</th><th class="n">Na nota</th><th>Entra no estoque</th><th>Custo un. (R$)</th></tr>' +
      rows.map((r, i) => '<tr><td><b>' + esc(r.it.nome) + '</b><br><small class="muted">cód. ' + esc(r.it.cod) + (r.it.ean ? ' · ' + esc(r.it.ean) : '') + '</small></td>' +
        '<td><select data-ni="' + i + '" data-k="v">' + optHTML(r.v) + '</select>' + (r.como ? '<br><small class="' + (r.como === 'nome' ? 'muted' : 'bolok') + '">' + COMO[r.como] + '</small>' : '') + '</td>' +
        '<td class="n">' + nTxt(r.it.qtd, 3) + ' ' + esc(r.it.un) + '<br><small class="muted">' + brl(r.it.custo) + '/' + esc(r.it.un.toLowerCase()) + '</small></td>' +
        '<td><input data-ni="' + i + '" data-k="q" inputmode="decimal" value="' + esc(nTxt(r.it.qtd * r.fator, 3)) + '"></td>' +
        '<td><input data-ni="' + i + '" data-k="c" inputmode="decimal" value="' + moneyTxt(Math.round(r.it.custo / r.fator * 100) / 100) + '"></td></tr>').join('') + '</table></div>' +
      '<p class="hint">O custo já inclui IPI, ST, frete e descontos da nota, dividido pela quantidade.</p>',
      'Dar entrada', () => {
        const el = (i, k) => document.querySelector('[data-ni="' + i + '"][data-k="' + k + '"]');
        const ok = [];
        rows.forEach((r, i) => { const v = el(i, 'v').value; if (!v) return; const g = v.endsWith('|g'); const q = g ? kgv(el(i, 'q').value) : Math.round(m0(el(i, 'q').value)); if (q > 0) ok.push({r, v, q, c:money(el(i, 'c').value), g}); });
        if (!ok.length) return dlgErr('Escolha o produto de pelo menos um item.');
        const obs = ('NF ' + numNota(n.numero) + ' ' + f.nome).slice(0, 60);
        f.mapa = f.mapa || {};
        for (const x of ok) {
          const [pid, aid] = x.v.split('|'), p = prodById(pid); if (!p) continue;
          if (x.g) { if (x.c > 0) p.granel.custoKg = x.c; p.granel.estoque = r3((p.granel.estoque || 0) + x.q); addMov(p, 'entrada', x.q, obs, 'granel', 'kg'); }
          else { const a = apById(p, aid); if (!a) continue; if (x.c > 0) a.custo = x.c; a.estoque = (a.estoque || 0) + x.q; addMov(p, 'entrada', x.q, obs, apNome(a), 'un'); }
          f.mapa[x.r.it.cod] = {v:x.v, fator: x.r.it.qtd > 0 ? Math.round(x.q / x.r.it.qtd * 1000) / 1000 : 1};
        }
        saveAll(); saveForn(); sound('ok'); feedback('Entrada de ' + ok.length + (ok.length === 1 ? ' item' : ' itens') + ' feita.');
        sbRpc('nfe_marcar', {p_chave:n.chave, p_campo:'entrada', p_valor:true}).catch(() => {});
        n.entrada_em = new Date().toISOString(); badgeNotas();
        if (curTab === 'forn') renderForn(); if (depois) setTimeout(depois, 50);
      }, true);
    paintIcons(document.getElementById('dlgBody'));
  }
  function abrirNota(n) {
    const d = n.dados || {}, st = stNota(n), itens = d.itens || [], dups = d.dups || [], cs = contasDaNota(n.chave);
    const e = d.emit || {}, f = fornByCnpj(n.emit_cnpj);
    let corpo = '<div class="notabox" style="margin-top:0"><span class="nfi">' + ic('receipt') + '</span><div><b>' + esc(nomeEmit(n)) + '</b> · NF ' + numNota(n.numero) + (n.serie > 1 ? ' série ' + n.serie : '') +
      ' <span class="badge ' + st[1] + '">' + st[0] + '</span><small>' + esc(bonito(n.emit_nome)) + ' · CNPJ ' + esc(cnpjFmt(n.emit_cnpj)) + (e.cidade ? ' · ' + esc(bonito(e.cidade)) + '/' + esc(e.uf) : '') + (f ? '' : ' · <b>fornecedor novo</b>') + '</small>' +
      '<small>Emitida em ' + dtBr(n.emissao) + ' · <b>' + brl(n.valor) + '</b></small><small>Chave ' + esc(n.chave) + '</small></div></div>';
    corpo += '<p class="nfpdf"><button type="button" class="mini' + (n.completa ? ' primary' : '') + '" id="nfPdf">' + ic('file') + ' Ver nota em PDF (DANFE)</button>' + (n.completa ? '' : '<small>disponível depois da ciência, quando a nota completa chegar</small>') + '</p>';
    if (n.situacao !== 'autorizada') corpo += '<p class="bolerr">' + ic('alert') + ' Essa nota foi cancelada pelo fornecedor. Não lance contas nem dê entrada.</p>';
    else if (!n.completa) {
      corpo += n.ciencia_em ? '<p class="hint">' + ic('check') + ' Ciência enviada em ' + hrBr(n.ciencia_em) + '. A SEFAZ libera o XML completo (itens e parcelas) em alguns minutos.</p><p><button type="button" class="mini primary" id="nfBaixar">' + ic('down') + ' Buscar o XML agora</button></p>'
        : noPrazo(n) ? '<p class="hint">Por enquanto a SEFAZ só mandou o <b>resumo</b>. Para receber os itens e as parcelas, a loja precisa dar <b>ciência da operação</b> (avisa à SEFAZ que a loja viu a nota; não confirma nem recusa a compra).</p>' +
          (n.ciencia_cstat ? '<p class="bolerr">' + ic('alert') + ' Última tentativa: ' + esc(n.ciencia_cstat + ' ' + (n.ciencia_motivo || '')) + '</p>' : '') +
          '<p><button type="button" class="mini primary" id="nfCiencia">' + ic('check') + ' Dar ciência e baixar a nota</button></p>'
        : '<p class="hint">Só o <b>resumo</b> desta nota chegou e o prazo de ciência (10 dias) já passou, então a SEFAZ não libera mais os itens por aqui. Você ainda pode lançar a conta a pagar com o valor total.</p><p><button type="button" class="mini" id="nfUma">' + ic('file') + ' Lançar como uma conta</button></p>';
    } else {
      corpo += '<h3 class="nfh">' + ic('box') + ' Itens (' + itens.length + ')' + (ENTRADA_ON && n.entrada_em ? ' <span class="badge g">entrada feita ' + dtBr(n.entrada_em) + '</span>' : '') + '</h3>' +
        '<div class="nftab"><table class="tbl"><tr><th>Produto</th><th class="n">Qtd</th><th class="n">Custo un.</th><th class="n">Total</th></tr>' +
        itens.map(it => '<tr><td>' + esc(it.nome) + '<br><small class="muted">cód. ' + esc(it.cod) + (it.ean ? ' · ' + esc(it.ean) : '') + '</small></td><td class="n">' + nTxt(it.qtd, 3) + ' ' + esc(it.un) + '</td><td class="n">' + brl(it.custo) + '</td><td class="n">' + brl(it.vtot - it.desc) + '</td></tr>').join('') + '</table></div>' +
        '<h3 class="nfh">' + ic('file') + ' Pagamento' + (cs.length ? ' <span class="badge g">' + cs.length + ' conta' + (cs.length > 1 ? 's' : '') + ' lançada' + (cs.length > 1 ? 's' : '') + '</span>' : '') + '</h3>' +
        (dups.length ? '<div class="nfdups">' + casarParcelas(n).map(({p, conta, manual}, i) => '<span' + (conta ? ' class="ja"' : '') + '><small>Parcela ' + (i + 1) + (p.n ? ' (' + esc(p.n) + ')' : '') + '</small><b>' + brl(p.valor) + '</b><small>vence ' + dBr(p.venc) + '</small>' +
          (conta ? '<small class="bolok">' + ic('check') + (manual ? ' já lançada à mão (' + esc(conta.desc) + ')' : ' lançada') + '</small>' : '') + '</span>').join('') + '</div>'
          : '<p class="hint">A nota não traz parcelas (pagamento à vista ou combinado fora da nota). Ao lançar, vira uma conta de ' + brl(n.valor) + ' com vencimento na data da nota; ajuste depois se precisar.</p>') +
        (d.obs ? '<p class="hint"><b>Observação da nota:</b> ' + esc(d.obs) + '</p>' : '') +
        (() => { const cz = casarParcelas(n), falta = cz.filter(x => !x.conta).length, man = cz.filter(x => x.manual).length, tudo = !falta && !man;
          return '<p class="nfacts"><button type="button" class="primary" id="nfLanca"' + (tudo ? ' disabled' : '') + '>' + ic('file') + (tudo ? ' Contas já lançadas' : falta ? ' Lançar ' + falta + (falta > 1 ? ' parcelas' : (cz.length > 1 ? ' parcela' : ' conta')) + ' em Contas a pagar' + (man ? ' (e ligar ' + man + ' já lançada' + (man > 1 ? 's' : '') + ')' : '') : ' Ligar ' + man + (man > 1 ? ' contas já lançadas' : ' conta já lançada') + ' a esta nota') + '</button>'; })() +
        (cs.length ? '<button type="button" class="mini" id="nfVer">' + ic('file') + ' Ver nas Contas a pagar</button>' : '') +
        (ENTRADA_ON ? '<button type="button" class="accent" id="nfEnt">' + ic('box') + (n.entrada_em ? ' Dar entrada de novo' : ' Dar entrada no estoque') + '</button>' : '') + '</p>';
    }
    openDlg('Nota fiscal recebida', corpo, null, null, true);
    const body = document.getElementById('dlgBody'); paintIcons(body);
    const $b = id => document.getElementById(id);
    if ($b('nfPdf')) $b('nfPdf').addEventListener('click', e => verDanfe(n, e.currentTarget));
    if ($b('nfLanca')) $b('nfLanca').addEventListener('click', () => {
      const r = lancarParcelas(n); sound('ok');
      feedback([r.novas ? r.novas + (r.novas > 1 ? ' contas lançadas' : ' conta lançada') : '', r.ligadas ? r.ligadas + (r.ligadas > 1 ? ' boletos que já estavam lançados foram ligados' : ' boleto que já estava lançado foi ligado') + ' à nota (sem duplicar)' : ''].filter(Boolean).join(' e ') || 'As contas desta nota já estavam lançadas.');
      badgeNotas(); renderForn(); abrirNota(n);
    });
    if ($b('nfVer')) $b('nfVer').addEventListener('click', () => {
      const vs = cs.map(c => c.venc).sort(), ult = vs[vs.length - 1].split('-').map(Number); $('dlg').close();
      fFin.q = 'NF ' + numNota(n.numero); fFin.st = ''; fFin.de = vs[0].slice(0, 8) + '01'; fFin.ate = dayKey(new Date(ult[0], ult[1], 0, 12)); showTab('fin');
    });
    if ($b('nfEnt')) $b('nfEnt').addEventListener('click', () => { if (n.entrada_em && !confirm('A entrada desta nota já foi feita em ' + dtBr(n.entrada_em) + '. Dar entrada de novo soma o estoque outra vez. Continuar?')) return; entradaNota(n); });
    if ($b('nfUma')) $b('nfUma').addEventListener('click', () => {
      const f = fornDaNota(n); $('dlg').close(); showTab('fin');
      openConta(null, {tipo:'nfe', chave:n.chave, cnpj:n.emit_cnpj, numero:n.numero, serie:n.serie, mes:mesNota(n)});
      setTimeout(() => { setVal('kV', moneyTxt(n.valor)); const kF = document.getElementById('kF'); if (kF) { kF.value = f.nome; fornHint(); } }, 60);
    });
    const acao = async (btn, corpoApi, msgOk) => {
      btn.disabled = true; const o = btn.innerHTML; btn.textContent = 'Falando com a SEFAZ…';
      let r; try { r = await nfeApi(corpoApi); } catch (x) { r = {ok:false, erro: x.negado ? 'negado' : 'rede'}; }
      await carregarNotas(); badgeNotas(); renderForn();
      const nn = (NF.lista || []).find(x => x.chave === n.chave) || n;
      if (r && r.error) r = {ok:false, erro: /administrador/.test(r.error) ? 'Só o e-mail do dono da loja pode dar ciência.' : r.error};
      abrirNota(nn);
      const out = document.getElementById('dlgBody');
      const ci = r && r.ciencia;
      const ruim = !r || r.ok === false || (ci && ci.erros && ci.erros.length);
      out.insertAdjacentHTML('beforeend', '<p class="' + (ruim ? 'bolerr' : 'hint') + '">' + ic(ruim ? 'alert' : 'check') + ' ' + esc(ruim ? (r && (r.erro || (ci && ci.erros.join('; ')) || r.xMotivo)) || 'Não deu certo agora.' : msgOk(r)) + '</p>');
      paintIcons(out); sound(ruim ? 'error' : 'ok'); void o;
    };
    if ($b('nfCiencia')) $b('nfCiencia').addEventListener('click', e => acao(e.target.closest('button'), {action:'ciencia', chaves:[n.chave]}, () => 'Ciência registrada na SEFAZ. Em alguns minutos o XML completo fica disponível: use "Buscar o XML agora".'));
    if ($b('nfBaixar')) $b('nfBaixar').addEventListener('click', e => acao(e.target.closest('button'), {action:'baixar', chave:n.chave}, r => r.completa ? 'Nota completa baixada.' : 'A SEFAZ ainda não liberou (' + (r.xMotivo || r.cStat) + '). Tente daqui a alguns minutos.'));
  }
  /* ciência automática: o dono liga ou desliga na tela do certificado */
  function cienciaAutoHTML() {
    const e = NF.estado; if (!e) return '';
    return '<label class="chk" style="margin-top:.8rem"><input type="checkbox" id="ctAuto"' + (e.ciencia_auto ? ' checked' : '') + '><span>Dar <b>ciência da operação</b> sozinho nas notas novas (é o que libera os itens e as parcelas; não confirma nem recusa a compra)</span></label>';
  }
  setTimeout(async () => { if (!temNuvem()) return; await carregarNotas(); badgeNotas(); sincronizarNotas(false); }, 6000);

  /* ================= DANFE: a nota em PDF (montada do XML completo; imprimir ou "Salvar como PDF") ================= */
  function barras128C(dig) {   // Code 128 conjunto C (a chave tem 44 dígitos): devolve um SVG
    const cods = [105]; for (let i = 0; i < dig.length; i += 2) cods.push(+dig.slice(i, i + 2));
    let soma = cods[0]; for (let i = 1; i < cods.length; i++) soma += cods[i] * i;
    cods.push(soma % 103);
    const pads = cods.map(c => C128[c]).concat(['2331112']);
    let x = 10, barra = '';
    for (const p of pads) for (let k = 0; k < p.length; k++) { const w = +p[k]; if (k % 2 === 0) barra += '<rect x="' + x + '" y="0" width="' + w + '" height="50"/>'; x += w; }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (x + 10) + ' 50" preserveAspectRatio="none" style="width:100%;height:13mm">' + barra + '</svg>';
  }
  function danfeHtml(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw Error('xml');
    const um = (el, nome) => el ? el.getElementsByTagName(nome)[0] || null : null;
    const tx = (el, caminho) => { let e = el; for (const n of caminho.split('/')) { e = um(e, n); if (!e) return ''; } return e.textContent.trim(); };
    const inf = um(doc, 'infNFe'); if (!inf) throw Error('xml');
    const ide = um(inf, 'ide'), em = um(inf, 'emit'), de = um(inf, 'dest'), tot = um(inf, 'ICMSTot'), tr = um(inf, 'transp'), prot = um(doc, 'infProt');
    const chave = tx(prot, 'chNFe') || (inf.getAttribute('Id') || '').replace(/^NFe/, '');
    const v = s => s === '' ? '' : (+s).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2}), q = s => s === '' ? '' : (+s).toLocaleString('pt-BR', {maximumFractionDigits:4});
    const doc14 = s => s.length === 14 ? cnpjFmt(s) : s.length === 11 ? s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : s;
    const dtx = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
    const hrx = s => s && s.length > 16 ? s.slice(11, 19) : '';
    const end = e => e ? [tx(e, 'xLgr') + (tx(e, 'nro') ? ', ' + tx(e, 'nro') : ''), tx(e, 'xCpl'), tx(e, 'xBairro')].filter(Boolean).join(' - ') : '';
    const cep = s => s ? s.replace(/(\d{5})(\d{3})/, '$1-$2') : '';
    const cx = (rot, val, cls) => '<td' + (cls ? ' class="' + cls + '"' : '') + '><i>' + rot + '</i><b>' + (val === '' ? '&nbsp;' : esc(String(val))) + '</b></td>';
    const nNF = tx(ide, 'nNF').padStart(9, '0').replace(/(\d{3})(\d{3})(\d{3})/, '$1.$2.$3');
    const chaveTxt = chave.replace(/(\d{4})/g, '$1 ').trim();
    const ee = um(em, 'enderEmit'), ed = um(de, 'enderDest');
    const modFrete = {0:'0 - Remetente', 1:'1 - Destinatário', 2:'2 - Terceiros', 3:'3 - Próprio rem.', 4:'4 - Próprio dest.', 9:'9 - Sem frete'}[tx(tr, 'modFrete')] || tx(tr, 'modFrete');
    const vol = um(tr, 'vol');
    const dets = [...inf.getElementsByTagName('det')];
    const linhas = dets.map(d => {
      const p = um(d, 'prod'), im = um(d, 'imposto'), ic0 = um(im, 'ICMS'), icm = ic0 && ic0.firstElementChild, ipi = um(im, 'IPITrib');
      const cst = icm ? tx(icm, 'orig') + (tx(icm, 'CST') || tx(icm, 'CSOSN')) : '';
      return '<tr><td>' + esc(tx(p, 'cProd')) + '</td><td class="l">' + esc(tx(p, 'xProd')) + '</td><td>' + esc(tx(p, 'NCM')) + '</td><td>' + esc(cst) + '</td><td>' + esc(tx(p, 'CFOP')) + '</td><td>' + esc(tx(p, 'uCom')) + '</td>' +
        '<td class="n">' + q(tx(p, 'qCom')) + '</td><td class="n">' + v(tx(p, 'vUnCom')) + '</td><td class="n">' + v(tx(p, 'vProd')) + '</td><td class="n">' + v(tx(icm, 'vBC')) + '</td><td class="n">' + v(tx(icm, 'vICMS')) + '</td><td class="n">' + v(tx(ipi, 'vIPI')) + '</td><td class="n">' + v(tx(icm, 'pICMS')) + '</td><td class="n">' + v(tx(ipi, 'pIPI')) + '</td></tr>';
    }).join('');
    const dups = [...inf.getElementsByTagName('dup')].map(d => '<span><i>Nº</i> ' + esc(tx(d, 'nDup')) + ' <i>Venc.</i> ' + dtx(tx(d, 'dVenc')) + ' <i>Valor</i> <b>R$ ' + v(tx(d, 'vDup')) + '</b></span>').join('');
    const cpl = tx(um(inf, 'infAdic'), 'infCpl'), fisco = tx(um(inf, 'infAdic'), 'infAdFisco');
    const titulo = 'NF ' + numNota(+tx(ide, 'nNF')) + ' - ' + (tx(em, 'xFant') || tx(em, 'xNome'));
    const css = '@page{size:A4;margin:7mm}*{box-sizing:border-box}body{font:7.4pt Arial,Helvetica,sans-serif;color:#000;margin:0}' +
      'table{width:100%;border-collapse:collapse;table-layout:fixed}td{border:.6pt solid #000;padding:1px 3px;vertical-align:top;overflow:hidden}' +
      'td i{display:block;font-style:normal;font-size:5.6pt;text-transform:uppercase;white-space:nowrap}td b{display:block;font-weight:normal;font-size:8pt;min-height:10pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.n b,.n{text-align:right}.sec{font-weight:bold;font-size:6.6pt;margin:4px 0 1px;text-transform:uppercase}' +
      '.can{border:.6pt solid #000;display:flex;gap:4px;margin-bottom:4px}.can div{border-right:.6pt solid #000;padding:2px 4px;flex:1}.can div:last-child{flex:none;width:34mm;border:0;text-align:center}' +
      '.emit{text-align:center}.emit b{font-size:10pt;font-weight:bold;white-space:normal}.emit span{display:block;font-size:7pt;margin-top:2px}' +
      '.dnf{text-align:center}.dnf b{font-size:13pt;font-weight:bold}.dnf span{display:block;font-size:6.5pt}.dnf em{font-style:normal;display:block;font-size:9pt;font-weight:bold;margin-top:2px}' +
      '.ch b{font-size:7.8pt;text-align:center;white-space:nowrap;overflow:visible;text-overflow:clip}.dups span{display:inline-block;border:.6pt solid #000;padding:1px 4px;margin:1px 2px 1px 0}.dups i{font-style:normal;font-size:5.8pt}' +
      '.itens td{font-size:6.6pt;text-align:center;white-space:normal}.itens td.l{text-align:left}.itens td.n{text-align:right}.itens th{border:.6pt solid #000;font-size:5.6pt;font-weight:normal;padding:1px}' +
      '.obs b{white-space:pre-wrap;min-height:22mm;font-size:7pt}.rod{font-size:6pt;margin-top:3px;display:flex;justify-content:space-between}';
    return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>' + esc(titulo) + '</title><style>' + css + '</style></head><body>' +
      '<div class="can"><div>RECEBEMOS DE ' + esc(tx(em, 'xNome')) + ' OS PRODUTOS E/OU SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO.<br>' +
        'EMISSÃO: ' + dtx(tx(ide, 'dhEmi')) + ' · VALOR TOTAL: R$ ' + v(tx(tot, 'vNF')) + ' · DESTINATÁRIO: ' + esc(tx(de, 'xNome')) + '<br><br>DATA DE RECEBIMENTO ______________ IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR ________________________________</div>' +
        '<div><b style="font-size:11pt">NF-e</b><br>Nº ' + nNF + '<br>Série ' + esc(tx(ide, 'serie')) + '</div></div>' +
      '<table><colgroup><col style="width:41%"><col style="width:17%"><col style="width:42%"></colgroup><tr>' +
        '<td class="emit" rowspan="3"><b>' + esc(tx(em, 'xNome')) + '</b><span>' + esc(end(ee)) + '</span><span>' + esc(tx(ee, 'xMun')) + ' - ' + esc(tx(ee, 'UF')) + ' · CEP ' + cep(tx(ee, 'CEP')) + (tx(ee, 'fone') ? ' · Fone ' + esc(tx(ee, 'fone')) : '') + '</span></td>' +
        '<td class="dnf" rowspan="3"><b>DANFE</b><span>Documento Auxiliar da Nota Fiscal Eletrônica</span><span>0 - Entrada<br>1 - Saída <b style="font-size:10pt;border:.6pt solid #000;padding:0 4px">' + esc(tx(ide, 'tpNF')) + '</b></span><em>Nº ' + nNF + '</em><em>Série ' + esc(tx(ide, 'serie')) + '</em></td>' +
        '<td style="padding:3px 6px">' + barras128C(chave) + '</td></tr>' +
        '<tr>' + cx('Chave de acesso', chaveTxt, 'ch') + '</tr>' +
        '<tr><td style="font-size:7pt;text-align:center">Consulta de autenticidade no portal nacional da NF-e www.nfe.fazenda.gov.br/portal ou no site da SEFAZ autorizadora</td></tr></table>' +
      '<table><colgroup><col style="width:58%"><col style="width:42%"></colgroup><tr>' + cx('Natureza da operação', tx(ide, 'natOp')) + cx('Protocolo de autorização de uso', tx(prot, 'nProt') ? tx(prot, 'nProt') + ' - ' + dtx(tx(prot, 'dhRecbto')) + ' ' + hrx(tx(prot, 'dhRecbto')) : '') + '</tr></table>' +
      '<table><tr>' + cx('Inscrição estadual', tx(em, 'IE')) + cx('Insc. estadual do subst. trib.', tx(em, 'IEST')) + cx('CNPJ', doc14(tx(em, 'CNPJ') || tx(em, 'CPF'))) + '</tr></table>' +
      '<div class="sec">Destinatário / remetente</div>' +
      '<table><colgroup><col style="width:56%"><col style="width:26%"><col style="width:18%"></colgroup><tr>' + cx('Nome / razão social', tx(de, 'xNome')) + cx('CNPJ / CPF', doc14(tx(de, 'CNPJ') || tx(de, 'CPF'))) + cx('Data da emissão', dtx(tx(ide, 'dhEmi'))) + '</tr></table>' +
      '<table><colgroup><col style="width:46%"><col style="width:24%"><col style="width:12%"><col style="width:18%"></colgroup><tr>' + cx('Endereço', end(ed)) + cx('Bairro / distrito', tx(ed, 'xBairro')) + cx('CEP', cep(tx(ed, 'CEP'))) + cx('Data da saída/entrada', dtx(tx(ide, 'dhSaiEnt'))) + '</tr></table>' +
      '<table><colgroup><col style="width:40%"><col style="width:20%"><col style="width:6%"><col style="width:16%"><col style="width:18%"></colgroup><tr>' + cx('Município', tx(ed, 'xMun')) + cx('Fone / fax', tx(ed, 'fone')) + cx('UF', tx(ed, 'UF')) + cx('Inscrição estadual', tx(de, 'IE')) + cx('Hora da saída/entrada', hrx(tx(ide, 'dhSaiEnt'))) + '</tr></table>' +
      (dups ? '<div class="sec">Fatura / duplicatas</div><div class="dups">' + dups + '</div>' : '') +
      '<div class="sec">Cálculo do imposto</div>' +
      '<table><tr>' + cx('Base de cálc. do ICMS', v(tx(tot, 'vBC')), 'n') + cx('Valor do ICMS', v(tx(tot, 'vICMS')), 'n') + cx('Base de cálc. ICMS S.T.', v(tx(tot, 'vBCST')), 'n') + cx('Valor do ICMS subst.', v(tx(tot, 'vST')), 'n') + cx('V. aprox. tributos', v(tx(tot, 'vTotTrib')), 'n') + cx('Valor total dos produtos', v(tx(tot, 'vProd')), 'n') + '</tr>' +
        '<tr>' + cx('Valor do frete', v(tx(tot, 'vFrete')), 'n') + cx('Valor do seguro', v(tx(tot, 'vSeg')), 'n') + cx('Desconto', v(tx(tot, 'vDesc')), 'n') + cx('Outras despesas', v(tx(tot, 'vOutro')), 'n') + cx('Valor total do IPI', v(tx(tot, 'vIPI')), 'n') + cx('Valor total da nota', v(tx(tot, 'vNF')), 'n') + '</tr></table>' +
      '<div class="sec">Transportador / volumes transportados</div>' +
      '<table><colgroup><col style="width:38%"><col style="width:16%"><col style="width:14%"><col style="width:6%"><col style="width:26%"></colgroup><tr>' + cx('Nome / razão social', tx(tr, 'transporta/xNome')) + cx('Frete por conta', modFrete) + cx('Placa do veículo', tx(tr, 'veicTransp/placa')) + cx('UF', tx(tr, 'transporta/UF')) + cx('CNPJ / CPF', doc14(tx(tr, 'transporta/CNPJ') || tx(tr, 'transporta/CPF'))) + '</tr></table>' +
      '<table><tr>' + cx('Quantidade', tx(vol, 'qVol'), 'n') + cx('Espécie', tx(vol, 'esp')) + cx('Marca', tx(vol, 'marca')) + cx('Numeração', tx(vol, 'nVol')) + cx('Peso bruto', q(tx(vol, 'pesoB')), 'n') + cx('Peso líquido', q(tx(vol, 'pesoL')), 'n') + '</tr></table>' +
      '<div class="sec">Dados dos produtos / serviços</div>' +
      '<table class="itens"><colgroup><col style="width:8%"><col style="width:27%"><col style="width:7%"><col style="width:4%"><col style="width:4.5%"><col style="width:3.5%"><col style="width:6%"><col style="width:7%"><col style="width:7%"><col style="width:6.5%"><col style="width:6%"><col style="width:5.5%"><col style="width:4.5%"><col style="width:4.5%"></colgroup>' +
        '<tr><th>Código</th><th>Descrição do produto / serviço</th><th>NCM/SH</th><th>CST</th><th>CFOP</th><th>Un.</th><th>Quant.</th><th>Valor unit.</th><th>Valor total</th><th>B. cálc. ICMS</th><th>Valor ICMS</th><th>Valor IPI</th><th>Alíq. ICMS</th><th>Alíq. IPI</th></tr>' + linhas + '</table>' +
      '<div class="sec">Dados adicionais</div>' +
      '<table><colgroup><col style="width:68%"><col style="width:32%"></colgroup><tr>' + cx('Informações complementares', cpl, 'obs') + cx('Reservado ao fisco', fisco, 'obs') + '</tr></table>' +
      '<div class="rod"><span>Impresso pelo sistema da Mauro Rações a partir do XML da NF-e baixado da SEFAZ.</span><span>Emissão ' + dtx(tx(ide, 'dhEmi')) + ' ' + hrx(tx(ide, 'dhEmi')) + '</span></div>' +
      '</body></html>';
  }
  async function verDanfe(n, btn) {
    if (!n.completa) return feedback('Essa nota ainda só tem o resumo. Dê ciência para a SEFAZ liberar a nota completa; aí o PDF fica disponível.');
    const txt = btn ? btn.innerHTML : ''; if (btn) { btn.disabled = true; btn.textContent = 'Abrindo…'; }
    try {
      const r = n.xml ? [{xml:n.xml}] : await sbGet('nfe_notas?select=xml&chave=eq.' + n.chave);
      const xml = r && r[0] && r[0].xml; if (!xml) throw Error('sem xml');
      const html = danfeHtml(xml);
      let fr = document.getElementById('danfeFr');
      if (fr) fr.remove();
      fr = document.createElement('iframe'); fr.id = 'danfeFr'; fr.setAttribute('aria-hidden', 'true');
      fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
      document.body.appendChild(fr);
      const w = fr.contentWindow; w.document.open(); w.document.write(html); w.document.close();
      setTimeout(() => { try { w.focus(); w.print(); } catch (e) { console.warn(e); } }, 250);
      feedback('Na janela que abriu, escolha "Salvar como PDF" para guardar, ou a impressora para imprimir.');
    } catch (e) { console.warn(e); feedback('Não consegui abrir o PDF dessa nota agora. Confira a internet e tente de novo.'); }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = txt; } }
  }
  window.MauroDanfe = {danfeHtml, verDanfe};

  /* ================= tela Fornecedores ================= */
  const fF = {q:'', vista:'forn'};
  function renderForn() {
    const q = norm(fF.q);
    const l = forns().filter(f => !q || norm(f.nome + ' ' + f.cnpj + ' ' + f.fone + ' ' + (f.contato || '') + ' ' + (f.obs || '') + ' ' + (f.razao || '')).includes(q)).sort((a, b) => a.nome.localeCompare(b.nome));
    const card = f => {
      const cs = contasDo(f), ab = cs.filter(c => !c.pago), venc = ab.filter(c => diasPara(c.venc) < 0), prox = ab.slice().sort((a, b) => a.venc.localeCompare(b.venc))[0];
      const w = zap(f.fone);
      return '<div class="fornc"><h3><span>' + esc(f.nome) + '</span>' + (venc.length ? '<span class="badge r">' + venc.length + ' vencida' + (venc.length > 1 ? 's' : '') + '</span>' : ab.length ? '<span class="badge">' + ab.length + ' a pagar</span>' : cs.length ? '<span class="badge g">em dia</span>' : '') + '</h3>' +
        (f.razao && norm(f.razao) !== norm(f.nome) ? '<span class="fl"><b>' + esc(f.razao) + '</b></span>' : '') +
        (f.cnpj ? '<span class="fl">CNPJ ' + esc(cnpjFmt(f.cnpj)) + (f.situacao && !/ativa/i.test(f.situacao) ? ' · <b style="color:var(--red)">' + esc(f.situacao) + '</b>' : '') + '</span>' : '') +
        (f.endereco ? '<span class="fl">' + esc(f.endereco) + '</span>' : '') +
        (f.fone || f.contato ? '<span class="fl">' + esc([f.contato, foneFmt(f.fone)].filter(Boolean).join(' · ')) + '</span>' : '') +
        (f.obs ? '<span class="fl">' + esc(f.obs) + '</span>' : '') +
        (f.notas && f.notas.length ? (n => '<span class="fl">' + ic('receipt') + ' Última nota: nº ' + numNota(n.numero) + ' · ' + esc(n.mes) + (f.notas.length > 1 ? ' (' + f.notas.length + ' notas)' : '') + '</span>')(f.notas[f.notas.length - 1]) : '') +
        '<div class="fv"><span><small class="muted">A pagar</small><br><b>' + brl(ab.reduce((a, c) => a + c.valor, 0)) + '</b></span>' + (prox ? '<span><small class="muted">Próximo vencimento</small><br><b>' + dBr(prox.venc) + '</b></span>' : '') + '</div>' +
        '<div class="fb"><button type="button" class="mini" data-fcontas="' + f.id + '">' + ic('file') + ' Contas</button><button type="button" class="mini" data-fbol="' + f.id + '">' + ic('barcode') + ' Lançar boleto</button>' +
        (w ? '<a class="mini" href="' + w + '" target="_blank" rel="noopener" style="text-decoration:none">' + ic('zap') + ' WhatsApp</a>' : '') +
        '<button type="button" class="mini" data-fedit="' + f.id + '" aria-label="Editar">' + ic('edit') + '</button></div></div>';
    };
    const npend = (NF.lista || []).filter(pendente).length;
    const abas = '<div class="nfabas"><button type="button" data-fv="forn"' + (fF.vista === 'forn' ? ' class="on"' : '') + '>' + ic('truck') + ' Fornecedores (' + forns().length + ')</button><button type="button" data-fv="notas"' + (fF.vista === 'notas' ? ' class="on"' : '') + '>' + ic('receipt') + ' Notas recebidas' + (npend ? ' <b class="nfn">' + npend + '</b>' : '') + '</button></div>';
    tabForn.innerHTML = '<div class="top" style="margin-bottom:.8rem"><h1 class="admh" style="margin:0">' + ic('truck') + ' Fornecedores</h1><span class="bolbtns"><button type="button" class="primary" id="fnNota">' + ic('receipt') + ' Ler nota fiscal</button><button type="button" class="mini" id="fnCert">' + ic('lock') + ' Certificado digital</button><button type="button" class="accent" id="fnNovo">' + ic('plus') + ' Novo fornecedor</button></span></div>' +
      abas + '<div class="card"><div class="vfil"><div class="scan">' + ic('search') + '<input id="fnQ" placeholder="' + (fF.vista === 'notas' ? 'Buscar nota por fornecedor, CNPJ ou número' : 'Buscar por nome, CNPJ ou telefone') + '" value="' + esc(fF.q) + '" autocomplete="off"></div></div>' +
      (fF.vista === 'notas' ? notasHTML() : l.length ? '<div class="fornlist">' + l.map(card).join('') + '</div>' : '<p class="empty">' + ic('truck') + '<b>' + (forns().length ? 'Nenhum fornecedor com essa busca.' : 'Nenhum fornecedor cadastrado ainda.') + '</b><br>' + (forns().length ? '' : 'Cadastre em <b>Novo fornecedor</b>, lendo uma <b>nota fiscal</b> ou direto ao lançar um boleto.') + '</p>') + '</div>';
    paintIcons(tabForn);
    const qi = document.getElementById('fnQ');
    qi.addEventListener('input', () => { fF.q = qi.value; const p = qi.selectionStart; renderForn(); const n = document.getElementById('fnQ'); n.focus(); n.setSelectionRange(p, p); });
  }
  tabForn.addEventListener('click', e => {
    const row = e.target.closest('tr[data-nf]');
    const t = e.target.closest('button') || row; if (!t) return; const d = t.dataset;
    if (t.id === 'fnNovo') return editForn(null);
    if (t.id === 'fnNota') return lerNotaDlg();
    if (t.id === 'fnCert') return certDlg();
    if (d.fv) { fF.vista = d.fv; renderForn(); if (d.fv === 'notas') { if (!NF.lista) carregarNotas().then(() => { renderForn(); sincronizarNotas(false); }); else sincronizarNotas(false); } return; }
    if (d.nff) { NF.filtro = d.nff; return renderForn(); }
    if (t.id === 'nfBusca') return sincronizarNotas(true);
    if (d.nf) { const n = (NF.lista || []).find(x => x.chave === d.nf); if (n) abrirNota(n); return; }
    if (d.fedit) return editForn(fornById(d.fedit));
    if (d.fcontas) { const f = fornById(d.fcontas); fFin.q = f ? f.nome : ''; fFin.st = 'apagar'; return showTab('fin'); }
    if (d.fbol) { const f = fornById(d.fbol); showTab('fin'); novaPorBoleto(); setTimeout(() => { const k = document.getElementById('kF'); if (k && f) { k.value = f.nome; fornHint(); } }, 40); }
  });
  /* ================= dados públicos do CNPJ (Receita Federal) ================= */
  const cnpjOk = c => {
    if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
    const dv = n => { let t = 0, p = n - 7; for (let i = 0; i < n; i++) { t += +c[i] * p--; if (p < 2) p = 9; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === +c[12] && dv(13) === +c[13];
  };
  const PEQ = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o']), SIGLA = new Set(['ltda', 'me', 'epp', 'eireli', 's/a', 'sa', 'cia', 'ss']);
  const bonito = t => String(t || '').toLowerCase().split(/\s+/).filter(Boolean).map((w, i) =>
    SIGLA.has(w.replace(/\.$/, '')) ? (w === 'ltda' ? 'Ltda' : w === 'cia' ? 'Cia' : w.toUpperCase()) : i && PEQ.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  const juntaEnd = (tipo, rua, num, comp, bairro, cidade, uf, cep) => {
    const r = [bonito([tipo, rua].filter(Boolean).join(' ')) + (num ? ', ' + num : ''), comp ? bonito(comp) : '', bonito(bairro), [bonito(cidade), uf].filter(Boolean).join('/'), cep ? 'CEP ' + so(cep).replace(/^(\d{5})(\d{3})$/, '$1-$2') : ''];
    return r.filter(x => x && x.trim()).join(' · ');
  };
  /* BrasilAPI (grátis, sem cadastro); se falhar, tenta a publica.cnpj.ws. Devolve null se não achar. */
  async function buscarCnpj(c) {
    const tempo = ms => { const ac = new AbortController(); setTimeout(() => ac.abort(), ms); return ac.signal; };
    try {
      const r = await fetch('https://brasilapi.com.br/api/cnpj/v1/' + c, {signal:tempo(9000)});
      if (r.status === 404) return {naoAchou:true};
      if (r.ok) { const d = await r.json(); return {
        razao: bonito(d.razao_social), fantasia: bonito(d.nome_fantasia), fone: so(d.ddd_telefone_1 || d.ddd_telefone_2), email: String(d.email || '').toLowerCase(),
        endereco: juntaEnd(d.descricao_tipo_de_logradouro, d.logradouro, d.numero, d.complemento, d.bairro, d.municipio, d.uf, d.cep),
        situacao: bonito(d.descricao_situacao_cadastral)}; }
    } catch {}
    try {
      const r = await fetch('https://publica.cnpj.ws/cnpj/' + c, {signal:tempo(9000)});
      if (r.status === 404 || r.status === 400) return {naoAchou:true};
      if (r.ok) { const d = await r.json(), e = d.estabelecimento || {}; return {
        razao: bonito(d.razao_social), fantasia: bonito(e.nome_fantasia), fone: so((e.ddd1 || '') + (e.telefone1 || '')), email: String(e.email || '').toLowerCase(),
        endereco: juntaEnd(e.tipo_logradouro, e.logradouro, e.numero, e.complemento, e.bairro, (e.cidade || {}).nome, (e.estado || {}).sigla, e.cep),
        situacao: bonito(e.situacao_cadastral)}; }
    } catch {}
    return null;
  }

  function editForn(f, preCnpj, notaPend) {
    const novo = !f, cs = f ? contasDo(f) : [];
    let rf = f && f.razao ? {razao:f.razao, endereco:f.endereco || '', email:f.email || '', situacao:f.situacao || ''} : null;   // dados da Receita
    openDlg(novo ? 'Novo fornecedor' : 'Editar fornecedor',
      (notaPend ? '<div class="notabox" style="margin-top:0;margin-bottom:.7rem"><span class="nfi">' + ic('receipt') + '</span><div><b>Nota fiscal ' + numNota(notaPend.numero) + '</b> · ' + notaPend.mes + '<small>Fornecedor novo. Confira os dados e cadastre: a nota fica guardada nele.</small></div></div>' : '') +
      '<label>CNPJ ou CPF<span class="cnpjin"><input id="fnC" inputmode="numeric" maxlength="18" placeholder="Digite o CNPJ: o resto se preenche sozinho" value="' + esc(f ? cnpjFmt(f.cnpj) : preCnpj ? cnpjFmt(preCnpj) : '') + '"><button type="button" class="mini primary" id="fnBusca">' + ic('search') + ' Buscar na Receita</button></span></label>' +
      '<div id="fnRec"></div>' +
      '<label style="margin-top:.6rem">Nome (como você chama)<input id="fnN" maxlength="50" placeholder="Ex. Premier Pet, Distribuidora X" value="' + esc(f ? f.nome : '') + '"></label>' +
      '<div class="row2" style="margin-top:.6rem"><label>Telefone / WhatsApp<input id="fnF" inputmode="tel" maxlength="20" placeholder="Opcional" value="' + esc(f ? foneFmt(f.fone) : '') + '"></label><label>Vendedor / contato<input id="fnV" maxlength="40" placeholder="Opcional" value="' + esc(f ? f.contato || '' : '') + '"></label></div>' +
      '<label style="margin-top:.6rem">Observação<input id="fnO" maxlength="80" placeholder="Ex. pedido toda segunda" value="' + esc(f ? f.obs || '' : '') + '"></label>' +
      (f && f.chaves && f.chaves.length ? '<p class="hint" style="margin-top:.6rem">' + ic('check') + ' O sistema já reconhece boletos deste fornecedor (' + f.chaves.length + ' lido' + (f.chaves.length > 1 ? 's' : '') + ').</p>' : '') +
      (!novo ? '<p style="margin-top:.8rem"><button type="button" class="mini danger" id="fnDel">' + ic('trash') + ' Apagar fornecedor</button></p>' : ''),
      novo ? 'Cadastrar' : 'Salvar', () => {
        const nome = document.getElementById('fnN').value.trim(); if (!nome) return dlgErr('Escreva o nome do fornecedor (ou busque pelo CNPJ).');
        const dono = fornByNome(nome); if (dono && dono !== f) return dlgErr('Já existe um fornecedor com esse nome.');
        const cnpj = soCnpj(document.getElementById('fnC').value); if (cnpj && cnpj.length !== 14 && cnpj.length !== 11) return dlgErr('O CNPJ tem 14 números (CPF tem 11).');
        const outro = cnpj && forns().find(x => x !== f && x.cnpj === cnpj); if (outro) return dlgErr('Esse CNPJ já está cadastrado em ' + outro.nome + '.');
        const base = {nome, cnpj, fone:so(document.getElementById('fnF').value), contato:document.getElementById('fnV').value.trim(), obs:document.getElementById('fnO').value.trim(),
          razao: rf ? rf.razao : '', endereco: rf ? rf.endereco : '', email: rf ? rf.email : '', situacao: rf ? rf.situacao : ''};
        if (novo) { const nf = {id:uid(), ...base, chaves:[], criado:new Date().toISOString()}; if (notaPend && cnpj === notaPend.cnpj) guardarNota(nf, notaPend); forns().push(nf); }
        else { const antigo = f.nome; Object.assign(f, base); if (antigo !== nome) { for (const c of contas) if (c.fornId === f.id || norm(c.forn || '') === norm(antigo)) { c.fornId = f.id; c.forn = nome; } saveFin(); } }
        saveForn(); sound('ok'); feedback(novo ? 'Fornecedor cadastrado.' : 'Fornecedor salvo.'); if (curTab === 'forn') renderForn();
      });
    const $i = id => document.getElementById(id), out = $i('fnRec'), inC = $i('fnC'), bt = $i('fnBusca');
    const mostra = () => {
      if (!rf) { out.innerHTML = ''; return; }
      const ativa = !rf.situacao || /ativa/i.test(rf.situacao);
      out.innerHTML = '<div class="recbox"><div class="rech">' + ic('check') + ' Dados da Receita Federal' + (rf.situacao ? ' <span class="badge ' + (ativa ? 'g' : 'r') + '">' + esc(rf.situacao) + '</span>' : '') + '</div>' +
        '<b>' + esc(rf.razao) + '</b>' + (rf.endereco ? '<small>' + esc(rf.endereco) + '</small>' : '') + (rf.email ? '<small>' + esc(rf.email) + '</small>' : '') + '</div>' +
        (ativa ? '' : '<p class="bolerr">' + ic('alert') + ' Atenção: esse CNPJ não está ativo na Receita.</p>');
      paintIcons(out);
    };
    let ultimo = '';
    const busca = async (manual) => {
      const c = soCnpj(inC.value);
      if (c.length === 11) { if (manual) out.innerHTML = '<p class="hint">CPF não tem consulta pública. Preencha o nome à mão.</p>'; return; }
      if (c.length !== 14) { if (manual) out.innerHTML = '<p class="bolerr">' + ic('alert') + ' Digite os 14 números do CNPJ.</p>', paintIcons(out); return; }
      if (!cnpjOk(c)) { out.innerHTML = '<p class="bolerr">' + ic('alert') + ' Esse CNPJ tem algum número errado. Confira.</p>'; paintIcons(out); return; }
      if (c === ultimo && !manual) return; ultimo = c;
      inC.value = cnpjFmt(c);
      const outro = forns().find(x => x !== f && x.cnpj === c);
      if (outro) { out.innerHTML = '<p class="bolerr">' + ic('alert') + ' Esse CNPJ já está cadastrado em <b>' + esc(outro.nome) + '</b>.</p>'; paintIcons(out); return; }
      bt.disabled = true; out.innerHTML = '<p class="hint">Buscando na Receita Federal…</p>';
      const d = await buscarCnpj(c); bt.disabled = false;
      if (soCnpj(inC.value) !== c) return;
      if (!d) { out.innerHTML = '<p class="bolerr">' + ic('alert') + ' Não consegui consultar agora (sem internet ou o serviço está fora). Preencha à mão ou tente de novo.</p>'; paintIcons(out); ultimo = ''; return; }
      if (d.naoAchou) { out.innerHTML = '<p class="bolerr">' + ic('alert') + ' CNPJ não encontrado na Receita.</p>'; paintIcons(out); return; }
      rf = {razao:d.razao, endereco:d.endereco, email:d.email, situacao:d.situacao};
      const n = $i('fnN'), fo = $i('fnF');
      if (!n.value.trim()) n.value = (d.fantasia || d.razao).slice(0, 50);
      if (!so(fo.value) && d.fone) fo.value = foneFmt(d.fone);
      mostra(); sound('ok');
    };
    bt.addEventListener('click', () => busca(true));
    inC.addEventListener('input', () => { if (soCnpj(inC.value).length === 14) busca(false); });
    inC.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); busca(true); } });
    mostra();
    if (preCnpj) busca(false); else if (novo) inC.focus();
    const del = $i('fnDel');
    if (del) del.addEventListener('click', () => {
      if (!confirm('Apagar ' + f.nome + '?' + (cs.length ? ' As ' + cs.length + ' contas dele continuam, só deixam de estar ligadas ao cadastro.' : ''))) return;
      MF.list = forns().filter(x => x !== f); for (const c of contas) if (c.fornId === f.id) delete c.fornId;
      saveForn(); saveFin(); $i('dlg').close(); feedback('Fornecedor apagado.'); renderForn();
    });
  }

  window.MauroBoletos = {lerCodigo, lerImagem, barraOk, chaveOk, vencFator};
  renderSide();
  if (curTab === 'fin') renderFin();
})();
