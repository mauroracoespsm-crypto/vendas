/* Certificado da API Pix do Itaú, feito no próprio navegador (18/12/2026). Usado pela tela "Chaves do Itaú" do PDV (pix.js).
   Segue o passo a passo oficial do Itaú for Developers ("Obter credenciais e emitir o certificado dinâmico"):
   - par de chaves RSA 2048 (private.pem fica com a loja; public.pem vai para o gerente do Itaú);
   - decifrar o e-mail "Credenciais Itaú": a Chave de sessão é aberta com a private.pem (RSA PKCS#1 v1.5) e vira
     uma chave AES que abre o Client ID e o Token temporário (AES-CBC, IV de 16 bytes zerados, PKCS#5);
   - CSR com CN = Client ID, OU = nome da loja, L, ST, C=BR, assinado com SHA-512 (igual ao comando openssl da página).
   Nada disso sai do aparelho; quem manda o CSR ao Itaú é a função "pix" da loja (ação gerar_cert). */
(() => {
  if (window.mauroItauCert) return;
  const S = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(String(s).replace(/[^A-Za-z0-9+/=]/g, '')), c => c.charCodeAt(0));
  const pem = (tipo, der) => '-----BEGIN ' + tipo + '-----\n' + b64(new Uint8Array(der)).replace(/.{1,64}/g, '$&\n') + '-----END ' + tipo + '-----\n';
  const unpem = t => unb64(String(t).replace(/-----[^-]+-----/g, ''));

  /* ---------- DER: montar ---------- */
  const len = n => n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
  const tlv = (tag, ...partes) => { const corpo = partes.flatMap(p => Array.from(p)); return Uint8Array.from([tag, ...len(corpo.length), ...corpo]); };
  const seq = (...p) => tlv(0x30, ...p), set = (...p) => tlv(0x31, ...p);
  function oid(s) {
    const n = s.split('.').map(Number), out = [n[0] * 40 + n[1]];
    for (const v of n.slice(2)) { const b = []; let x = v; do { b.unshift(x & 127); x = Math.floor(x / 128); } while (x); for (let i = 0; i < b.length - 1; i++) b[i] |= 128; out.push(...b); }
    return tlv(0x06, out);
  }
  const utf8 = s => tlv(0x0c, enc.encode(s)), printable = s => tlv(0x13, enc.encode(s));
  const NOME = {CN:'2.5.4.3', OU:'2.5.4.11', L:'2.5.4.7', ST:'2.5.4.8', C:'2.5.4.6'};
  /* campos sem acento e sem caractere especial, como pede o Itaú */
  const limpo = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .-]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();

  async function gerarCSR({clientId, ou, cidade, uf}) {
    const cn = String(clientId || '').trim();
    if (!/^[A-Za-z0-9-]{8,80}$/.test(cn)) throw Object.assign(Error('client_id'), {msg:'O Client ID não parece certo (só letras, números e traços).'});
    const k = await S.generateKey({name:'RSASSA-PKCS1-v1_5', modulusLength:2048, publicExponent:new Uint8Array([1, 0, 1]), hash:'SHA-512'}, true, ['sign', 'verify']);
    const spki = new Uint8Array(await S.exportKey('spki', k.publicKey)), pk8 = await S.exportKey('pkcs8', k.privateKey);
    const rdn = (t, v) => set(seq(oid(NOME[t]), t === 'C' ? printable(v) : utf8(v)));
    const nome = seq(rdn('CN', cn), rdn('OU', limpo(ou) || 'MAURO RACOES'), rdn('L', limpo(cidade) || 'CAMPINA GRANDE'), rdn('ST', limpo(uf).slice(0, 2) || 'PB'), rdn('C', 'BR'));
    const info = seq(tlv(0x02, [0]), nome, spki, tlv(0xa0));
    const ass = new Uint8Array(await S.sign('RSASSA-PKCS1-v1_5', k.privateKey, info));
    const csr = seq(info, seq(oid('1.2.840.113549.1.1.13'), tlv(0x05)), tlv(0x03, [0], ass));
    return {csr:pem('CERTIFICATE REQUEST', csr), key:pem('PRIVATE KEY', pk8)};
  }

  /* par de chaves para o Itaú cifrar as credenciais (passo 3 da página: private.pem + public.pem) */
  async function gerarPar() {
    const k = await S.generateKey({name:'RSA-OAEP', modulusLength:2048, publicExponent:new Uint8Array([1, 0, 1]), hash:'SHA-256'}, true, ['encrypt', 'decrypt']);
    return {privada:pem('PRIVATE KEY', await S.exportKey('pkcs8', k.privateKey)), publica:pem('PUBLIC KEY', await S.exportKey('spki', k.publicKey))};
  }

  /* ---------- DER: ler (só o necessário para a chave RSA) ---------- */
  function ler(u8, i) {
    const tag = u8[i]; let n = u8[i + 1], p = i + 2;
    if (n & 128) { const k = n & 127; n = 0; for (let j = 0; j < k; j++) n = n * 256 + u8[p + j]; p += k; }
    return {tag, ini:p, fim:p + n};
  }
  function filhos(u8, no) { const out = []; let i = no.ini; while (i < no.fim) { const f = ler(u8, i); out.push(f); i = f.fim; } return out; }
  const big = (u8, no) => { let h = ''; for (let i = no.ini; i < no.fim; i++) h += u8[i].toString(16).padStart(2, '0'); return BigInt('0x' + (h || '0')); };
  /* aceita "BEGIN PRIVATE KEY" (PKCS#8, openssl genpkey) e "BEGIN RSA PRIVATE KEY" (PKCS#1) */
  function chaveRSA(texto) {
    if (/ENCRYPTED/.test(texto)) throw Object.assign(Error('cifrada'), {msg:'Essa chave privada tem senha. Use a private.pem gerada sem senha.'});
    let u8 = unpem(texto), raiz = ler(u8, 0), f = filhos(u8, raiz);
    if (f.length >= 3 && f[1].tag === 0x30 && f[2].tag === 0x04) { const oct = f[2]; u8 = u8.slice(oct.ini, oct.fim); raiz = ler(u8, 0); f = filhos(u8, raiz); }
    if (f.length < 4) throw Object.assign(Error('chave'), {msg:'Esse arquivo não parece a private.pem.'});
    return {n:big(u8, f[1]), d:big(u8, f[3])};
  }
  function modpow(b, e, m) { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; e >>= 1n; b = b * b % m; } return r; }
  function rsaAbre(chave, c) {
    const k = Math.ceil(chave.n.toString(16).length / 2);
    if (c.length !== k) throw Object.assign(Error('tamanho'), {msg:'A Chave de sessão não combina com essa private.pem.'});
    let h = ''; for (const x of c) h += x.toString(16).padStart(2, '0');
    const m = modpow(BigInt('0x' + h), chave.d, chave.n).toString(16).padStart(k * 2, '0');
    const u8 = Uint8Array.from(m.match(/../g), x => parseInt(x, 16));
    if (u8[0] !== 0 || u8[1] !== 2) throw Object.assign(Error('padding'), {msg:'A Chave de sessão não abriu com essa private.pem. Confira se é a mesma chave cuja public.pem foi enviada ao Itaú.'});
    const z = u8.indexOf(0, 2); if (z < 10) throw Object.assign(Error('padding'), {msg:'A Chave de sessão não abriu com essa private.pem.'});
    return u8.slice(z + 1);
  }
  async function aesAbre(chave, txt) {
    if (![16, 32].includes(chave.length)) throw Object.assign(Error('aes'), {msg:'Chave de sessão de tamanho inesperado (' + chave.length + ' bytes).'});
    const k = await S.importKey('raw', chave, 'AES-CBC', false, ['decrypt']);
    try { return dec.decode(await S.decrypt({name:'AES-CBC', iv:new Uint8Array(16)}, k, unb64(txt))).trim(); }
    catch { throw Object.assign(Error('aes'), {msg:'Não deu para abrir o Client ID ou o Token. Confira se copiou os textos inteiros do e-mail.'}); }
  }
  /* devolve {clientId, token} legíveis */
  async function decifrar({clientId, token, sessao, privada}) {
    const limpa = s => String(s || '').replace(/\s+/g, '');
    if (!limpa(clientId) || !limpa(token) || !limpa(sessao)) throw Object.assign(Error('falta'), {msg:'Cole os três textos do e-mail: Client ID, Token temporário e Chave de sessão.'});
    if (!privada) throw Object.assign(Error('falta'), {msg:'Escolha o arquivo private.pem.'});
    const ses = rsaAbre(chaveRSA(privada), unb64(limpa(sessao)));
    return {clientId:await aesAbre(ses, limpa(clientId)), token:await aesAbre(ses, limpa(token))};
  }
  window.mauroItauCert = {gerarCSR, gerarPar, decifrar, _rsaAbre:rsaAbre, _chaveRSA:chaveRSA};
})();
