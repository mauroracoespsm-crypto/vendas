// Função "nfe": usa o certificado digital A1 da loja, que fica SÓ no servidor, para falar com a SEFAZ.
// O dono envia o .pfx e a senha pela tela "Certificado digital" do app (só admin). A função confere
// o certificado e guarda os dois no Vault do Supabase (cifrados; migration 011). Nunca devolve a chave,
// a senha nem o arquivo; o navegador não guarda nada.
// Ações (admin): 'status', 'salvar', 'apagar', 'testar', 'ciencia' (chaves), 'config' (ciência automática liga/desliga).
// Ações (admin ou equipe do PDV): 'sincronizar' (baixa o que há de novo por NSU), 'baixar' (uma nota pela chave).
// A conversa com a SEFAZ é feita pelo banco (migration 014, função nfe_soap), por causa da renegociação TLS.
import forge from 'npm:node-forge@1.3.1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { XMLParser } from 'npm:fast-xml-parser@4.5.0';

const CNPJ_LOJA = '46731696000127';
const UF_AUTOR = '25'; // Paraíba

// só o app da loja (GitHub Pages) e testes locais podem chamar pelo navegador
const ORIGENS = ['https://mauroracoespsm-crypto.github.io'];
let cors: Record<string, string> = {};
const fazCors = (req: Request) => {
  const o = req.headers.get('origin') || '';
  cors = {
    'Access-Control-Allow-Origin': ORIGENS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) ? o : ORIGENS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

// 'admin' = dono (certificado, ciência); 'equipe' = membro do PDV (vê e busca notas); null = ninguém
async function quem(req: Request): Promise<'admin' | 'equipe' | null> {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await sb.rpc('is_admin');
  if (!error && data === true) return 'admin';
  const { data: d2, error: e2 } = await sb.rpc('pdv_ok');
  return !e2 && d2 === true ? 'equipe' : null;
}

type Cert = { pemCert: string; pemChain: string; pemKey: string; key: any; leaf: any; info: Record<string, unknown> };

// Lê os campos ICP-Brasil (otherName no subjectAltName): 2.16.76.1.3.3 = CNPJ (e-CNPJ), 2.16.76.1.3.1 = dados do titular (e-CPF).
function otherNames(cert: any): Record<string, string> {
  const out: Record<string, string> = {};
  const ext = cert.extensions.find((e: any) => e.name === 'subjectAltName');
  if (!ext) return out;
  const asn = forge.asn1.fromDer(ext.value);
  for (const gn of asn.value) {
    if (gn.type !== 0 || !Array.isArray(gn.value)) continue; // [0] otherName
    try {
      const oid = forge.asn1.derToOid(gn.value[0].value);
      let v: any = gn.value[1];
      while (v && Array.isArray(v.value)) v = v.value[0];
      out[oid] = String(v?.value ?? '');
    } catch { /* ignora */ }
  }
  return out;
}

function abrirCertificado(pfxB64: string, senha: string): Cert {
  let asn;
  try { asn = forge.asn1.fromDer(forge.util.decode64(pfxB64)); } catch { throw new Error('arquivo_invalido'); }
  let p12;
  try { p12 = forge.pkcs12.pkcs12FromAsn1(asn, senha); }
  catch { throw new Error('senha_errada'); }
  const keyBag = (p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || [])[0]
    || (p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || [])[0];
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || []).map((b: any) => b.cert).filter(Boolean);
  if (!keyBag?.key || !certs.length) throw new Error('pfx_incompleto');
  const key = keyBag.key;
  // o certificado do titular é o que tem a mesma chave pública da chave privada
  const leaf = certs.find((c: any) => c.publicKey.n && c.publicKey.n.equals(key.n)) || certs[0];
  const outros = certs.filter((c: any) => c !== leaf);
  const on = otherNames(leaf);
  const cn = String(leaf.subject.getField('CN')?.value || '');
  const cnpj = (on['2.16.76.1.3.3'] || '').replace(/\D/g, '');
  // e-CPF: 2.16.76.1.3.1 = nascimento(8) + CPF(11) + ...
  const cpf = (on['2.16.76.1.3.1'] || '').replace(/\D/g, '').slice(8, 19);
  const respCpf = (on['2.16.76.1.3.4'] || '').replace(/\D/g, '').slice(8, 19);
  const tipo = cnpj ? 'e-CNPJ' : cpf ? 'e-CPF' : 'desconhecido';
  const pem = (c: any) => forge.pki.certificateToPem(c);
  const mascara = (s: string) => s ? s.slice(0, 3) + '.***.***-' + s.slice(-2) : '';
  return {
    pemCert: pem(leaf),
    pemChain: [leaf, ...outros].map(pem).join('\n'),
    pemKey: forge.pki.privateKeyToPem(key),
    key, leaf,
    info: {
      tipo,
      titular: cn.split(':')[0],
      cnpj,
      cnpj_bate: cnpj === CNPJ_LOJA,
      cpf: mascara(cpf || respCpf),
      emissor: String(leaf.issuer.getField('CN')?.value || ''),
      valido_de: leaf.validity.notBefore.toISOString().slice(0, 10),
      valido_ate: leaf.validity.notAfter.toISOString().slice(0, 10),
      vencido: leaf.validity.notAfter.getTime() < Date.now(),
      dias_restantes: Math.floor((leaf.validity.notAfter.getTime() - Date.now()) / 864e5),
    },
  };
}


// ---------- leitura dos XML ----------
const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, trimValues: true });
const arr = (x: any) => x == null ? [] : Array.isArray(x) ? x : [x];
const num = (x: any) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
function achar(o: any, nome: string): any {
  if (!o || typeof o !== 'object') return null;
  if (nome in o) return o[nome];
  for (const k of Object.keys(o)) { const r = achar(o[k], nome); if (r != null) return r; }
  return null;
}
const gtin = (x: any) => /^\d{8,14}$/.test(String(x || '')) ? String(x) : '';
const SIT: Record<string, string> = { '1': 'autorizada', '2': 'denegada', '3': 'cancelada' };
const doChave = (ch: string) => ({ serie: Number(ch.slice(22, 25)), numero: Number(ch.slice(25, 34)) });

async function gunzip(b64: string): Promise<string> {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

// Nota completa (procNFe): emitente, itens com custo real (com IPI, ST, frete e descontos rateados) e parcelas.
function lerNota(o: any) {
  const nf = achar(o, 'infNFe');
  const prot = achar(o, 'infProt') || {};
  const e = nf.emit || {}, ide = nf.ide || {}, tot = nf.total?.ICMSTot || {};
  const itens = arr(nf.det).map((d: any) => {
    const p = d.prod || {}, im = d.imposto || {};
    const icms: any = Object.values(im.ICMS || {})[0] || {};
    const qtd = num(p.qCom) || 1;
    const vtot = num(p.vProd), desc = num(p.vDesc);
    const extra = num(p.vFrete) + num(p.vSeg) + num(p.vOutro) + num(im.IPI?.IPITrib?.vIPI) + num(icms.vICMSST) + num(icms.vFCPST);
    return {
      n: num(d['@_nItem']), cod: String(p.cProd || ''), ean: gtin(p.cEAN) || gtin(p.cEANTrib), nome: String(p.xProd || ''),
      ncm: String(p.NCM || ''), cfop: String(p.CFOP || ''), un: String(p.uCom || ''), qtd, vun: num(p.vUnCom), vtot, desc,
      custo: Math.round((vtot - desc + extra) / qtd * 100) / 100,
    };
  });
  const chave = String(prot.chNFe || String(nf['@_Id'] || '').replace(/^NFe/, ''));
  return {
    chave,
    emit_cnpj: String(e.CNPJ || e.CPF || ''), emit_nome: String(e.xNome || ''),
    numero: num(ide.nNF), serie: num(ide.serie), emissao: String(ide.dhEmi || ''), valor: num(tot.vNF),
    completa: true,
    dados: {
      emit: { cnpj: String(e.CNPJ || e.CPF || ''), nome: String(e.xNome || ''), fant: String(e.xFant || ''), ie: String(e.IE || ''),
        fone: String(e.enderEmit?.fone || ''), cidade: String(e.enderEmit?.xMun || ''), uf: String(e.enderEmit?.UF || '') },
      itens,
      dups: arr(nf.cobr?.dup).map((d: any) => ({ n: String(d.nDup || ''), venc: String(d.dVenc || ''), valor: num(d.vDup) })),
      fat: nf.cobr?.fat ? { n: String(nf.cobr.fat.nFat || ''), valor: num(nf.cobr.fat.vLiq || nf.cobr.fat.vOrig) } : null,
      pag: arr(nf.pag?.detPag).map((p: any) => ({ tipo: String(p.tPag || ''), valor: num(p.vPag) })),
      total: { prod: num(tot.vProd), desc: num(tot.vDesc), frete: num(tot.vFrete), st: num(tot.vST), ipi: num(tot.vIPI), nf: num(tot.vNF) },
      obs: String(nf.infAdic?.infCpl || '').slice(0, 600),
      prot: String(prot.nProt || ''),
    },
  };
}

// Um documento da Distribuição: resumo, nota completa ou evento (cancelamento, nossa ciência).
async function guardaDoc(nsu: number, schema: string, b64: string, cont: { novas: number; completas: number; eventos: number }) {
  const xml = await gunzip(b64);
  const o = parser.parse(xml);
  const agora = new Date().toISOString();
  if (schema.startsWith('resNFe')) {
    const r = achar(o, 'resNFe') || {};
    const chave = String(r.chNFe || '');
    if (!/^\d{44}$/.test(chave)) return;
    const { data } = await admin.from('nfe_notas').upsert({
      chave, nsu, ...doChave(chave), emit_cnpj: String(r.CNPJ || r.CPF || ''), emit_nome: String(r.xNome || ''),
      emissao: r.dhEmi || null, valor: num(r.vNF), situacao: SIT[String(r.cSitNFe)] || 'autorizada',
      dados: { resumo: { ie: String(r.IE || ''), tpNF: String(r.tpNF || ''), prot: String(r.nProt || '') } },
    }, { onConflict: 'chave', ignoreDuplicates: true }).select('chave');
    if (data?.length) cont.novas++;
    if (String(r.cSitNFe) === '3') await admin.from('nfe_notas').update({ situacao: 'cancelada', atualizado_em: agora }).eq('chave', chave);
  } else if (schema.startsWith('procNFe')) {
    const n = lerNota(o);
    if (!/^\d{44}$/.test(n.chave)) return;
    await admin.from('nfe_notas').upsert({ ...n, nsu, xml: xml.slice(0, 900000), atualizado_em: agora }, { onConflict: 'chave' });
    cont.completas++;
  } else if (schema.startsWith('resEvento') || schema.startsWith('procEventoNFe')) {
    const ev = achar(o, 'infEvento') || {};
    const chave = String(ev.chNFe || ''), tipo = String(ev.tpEvento || '');
    cont.eventos++;
    if (tipo === '110111') await admin.from('nfe_notas').update({ situacao: 'cancelada', atualizado_em: agora }).eq('chave', chave);
    if (tipo === '210210') await admin.from('nfe_notas').update({ ciencia_em: agora, ciencia_cstat: '135' }).eq('chave', chave).is('ciencia_em', null);
  }
}

// Uma chamada à Distribuição DF-e (pelo banco). corpo = distNSU (por NSU) ou consChNFe (uma chave).
async function dist(pedido: string) {
  const corpo = `<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>1</tpAmb><cUFAutor>${UF_AUTOR}</cUFAutor><CNPJ>${CNPJ_LOJA}</CNPJ>${pedido}</distDFeInt>`;
  const { data, error } = await admin.rpc('nfe_soap', { p_servico: 'dist', p_corpo: corpo });
  if (error) return { erro: 'banco: ' + error.message.slice(0, 200) };
  if (data?.erro) return { erro: String(data.erro) };
  const ret = achar(parser.parse(String(data?.xml || '')), 'retDistDFeInt');
  if (!ret) return { erro: 'resposta HTTP ' + data?.http + ': ' + String(data?.xml || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 160) };
  const docs = arr(ret.loteDistDFeInt?.docZip).map((d: any) => ({ nsu: Number(d['@_NSU']), schema: String(d['@_schema'] || ''), b64: String(d['#text'] || '') }));
  return { cStat: String(ret.cStat || ''), xMotivo: String(ret.xMotivo || ''), ultNSU: Number(ret.ultNSU || 0), maxNSU: Number(ret.maxNSU || 0), docs };
}
const nsu15 = (n: number) => String(n).padStart(15, '0');
const ESPERA = 61 * 60 * 1000; // regra da SEFAZ: 1 h depois de "nada novo" (senão rejeição 656 e bloqueio)

// Busca o que há de novo desde o último NSU guardado. Só uma busca por vez (trava de 3 min).
async function sincronizar(forcarCiencia = false) {
  const agora = Date.now();
  const { data: est, error } = await admin.from('nfe_estado').select('*').eq('id', 1).single();
  if (error || !est) return { ok: false, erro: 'banco' };
  if (est.espera_ate && new Date(est.espera_ate).getTime() > agora) {
    const ci = await cienciaAuto(est.ciencia_auto || forcarCiencia);
    return { ok: true, esperando: true, espera_ate: est.espera_ate, cStat: est.cstat, xMotivo: est.motivo, novas: 0, ciencia: ci };
  }
  const { data: trava } = await admin.from('nfe_estado').update({ ocupado_ate: new Date(agora + 180000).toISOString() })
    .eq('id', 1).or(`ocupado_ate.is.null,ocupado_ate.lt.${new Date(agora).toISOString()}`).select('id');
  if (!trava?.length) return { ok: false, erro: 'ocupado' };
  const cont = { novas: 0, completas: 0, eventos: 0 };
  let ult = Number(est.ult_nsu || 0), r: any = null, consultas = 0;
  try {
    while (consultas < 8) {
      consultas++;
      r = await dist(`<distNSU><ultNSU>${nsu15(ult)}</ultNSU></distNSU>`);
      if (r.erro) break;
      const fim = r.cStat !== '138' || !r.ultNSU || r.ultNSU >= r.maxNSU;
      for (const d of r.docs || []) {
        try { await guardaDoc(d.nsu, d.schema, d.b64, cont); } catch (e) { console.error('doc', d.nsu, e); }
      }
      if (['137', '138'].includes(r.cStat) && r.ultNSU) ult = r.ultNSU;
      await admin.from('nfe_estado').update({
        ult_nsu: ult, max_nsu: r.maxNSU || est.max_nsu, ultima: new Date().toISOString(), cstat: r.cStat, motivo: r.xMotivo,
        espera_ate: fim && ['137', '138', '656'].includes(r.cStat) ? new Date(Date.now() + ESPERA).toISOString() : null,
      }).eq('id', 1);
      if (fim) break;
    }
  } finally {
    await admin.from('nfe_estado').update({ ocupado_ate: null }).eq('id', 1);
  }
  const ci = await cienciaAuto(est.ciencia_auto || forcarCiencia);
  const { data: e2 } = await admin.from('nfe_estado').select('espera_ate').eq('id', 1).single();
  return { ok: !r?.erro, erro: r?.erro, cStat: r?.cStat, xMotivo: r?.xMotivo, consultas, ...cont, ult_nsu: ult, max_nsu: r?.maxNSU, espera_ate: e2?.espera_ate, ciencia: ci };
}

// Baixa uma nota pela chave (depois da ciência a SEFAZ libera o XML completo).
async function baixar(chave: string) {
  const r: any = await dist(`<consChNFe><chNFe>${chave}</chNFe></consChNFe>`);
  if (r.erro) return { ok: false, erro: r.erro };
  if (r.cStat === '656') await admin.from('nfe_estado').update({ espera_ate: new Date(Date.now() + ESPERA).toISOString(), cstat: r.cStat, motivo: r.xMotivo }).eq('id', 1);
  const cont = { novas: 0, completas: 0, eventos: 0 };
  for (const d of r.docs || []) await guardaDoc(d.nsu, d.schema, d.b64, cont);
  return { ok: r.cStat === '138', cStat: r.cStat, xMotivo: r.xMotivo, completa: cont.completas > 0 };
}

// ---------- ciência da operação (evento 210210), assinada com o certificado ----------
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
const DS = 'http://www.w3.org/2000/09/xmldsig#';
const sha1b64 = (s: string) => { const md = forge.md.sha1.create(); md.update(s, 'utf8'); return forge.util.encode64(md.digest().getBytes()); };
function horaBrasilia(ms: number) { return new Date(ms - 3 * 3600e3).toISOString().slice(0, 19) + '-03:00'; }

export function eventoCiencia(c: { key: any; leaf: any }, chave: string, quando = Date.now() - 60000) {
  const id = `ID210210${chave}01`;
  const corpo = `<cOrgao>91</cOrgao><tpAmb>1</tpAmb><CNPJ>${CNPJ_LOJA}</CNPJ><chNFe>${chave}</chNFe><dhEvento>${horaBrasilia(quando)}</dhEvento><tpEvento>210210</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>Ciencia da Operacao</descEvento></detEvento>`;
  // forma canônica (C14N) do infEvento: herda o xmlns do <evento>
  const digest = sha1b64(`<infEvento xmlns="http://www.portalfiscal.inf.br/nfe" Id="${id}">${corpo}</infEvento>`);
  const si = (ns: string) => `<SignedInfo${ns}><CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod><SignatureMethod Algorithm="${DS}rsa-sha1"></SignatureMethod><Reference URI="#${id}"><Transforms><Transform Algorithm="${DS}enveloped-signature"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms><DigestMethod Algorithm="${DS}sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const md = forge.md.sha1.create(); md.update(si(` xmlns="${DS}"`), 'utf8');
  const assinatura = forge.util.encode64(c.key.sign(md));
  const x509 = forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(c.leaf)).getBytes());
  return `<evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><infEvento Id="${id}">${corpo}</infEvento><Signature xmlns="${DS}">${si('')}<SignatureValue>${assinatura}</SignatureValue><KeyInfo><X509Data><X509Certificate>${x509}</X509Certificate></X509Data></KeyInfo></Signature></evento>`;
}

const PRAZO_CIENCIA = 10 * 864e5; // NT 2020.001: ciência até 10 dias depois da autorização
async function enviarCiencia(chaves: string[]) {
  chaves = [...new Set(chaves.filter((c) => /^\d{44}$/.test(c)))].slice(0, 20);
  if (!chaves.length) return { enviadas: 0, ok: 0, erros: [] as string[] };
  const c = await guardado();
  if (!c) return { enviadas: 0, ok: 0, erros: ['sem_certificado'] };
  const env = `<envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><idLote>${String(Date.now()).slice(-15)}</idLote>${chaves.map((ch) => eventoCiencia(c, ch)).join('')}</envEvento>`;
  const { data, error } = await admin.rpc('nfe_soap', { p_servico: 'evento', p_corpo: env });
  if (error || data?.erro) return { enviadas: chaves.length, ok: 0, erros: [String(error?.message || data?.erro).slice(0, 200)] };
  const ret = achar(parser.parse(String(data?.xml || '')), 'retEnvEvento');
  if (!ret) return { enviadas: chaves.length, ok: 0, erros: ['resposta HTTP ' + data?.http] };
  let ok = 0; const erros: string[] = [];
  const vistos = new Set<string>();
  for (const re of arr(ret.retEvento)) {
    const i = re.infEvento || {};
    const ch = String(i.chNFe || ''), st = String(i.cStat || '');
    vistos.add(ch);
    const bom = ['135', '136', '573'].includes(st);
    if (bom) ok++; else erros.push(`${ch.slice(25, 34).replace(/^0+/, '')}: ${st} ${i.xMotivo || ''}`);
    await admin.from('nfe_notas').update({ ciencia_em: bom ? new Date().toISOString() : null, ciencia_cstat: st, ciencia_motivo: String(i.xMotivo || '').slice(0, 200) }).eq('chave', ch);
  }
  if (!vistos.size) erros.push(`lote: ${ret.cStat} ${ret.xMotivo || ''}`);
  return { enviadas: chaves.length, ok, erros };
}

// Ciência automática (se ligada): notas só com resumo, ainda no prazo e nunca tentadas.
async function cienciaAuto(ligada: boolean) {
  if (!ligada) return null;
  const { data } = await admin.from('nfe_notas').select('chave').eq('completa', false).eq('situacao', 'autorizada')
    .is('ciencia_em', null).is('ciencia_cstat', null).gte('emissao', new Date(Date.now() - PRAZO_CIENCIA).toISOString()).limit(20);
  if (!data?.length) return null;
  return await enviarCiencia(data.map((d: any) => d.chave));
}

async function guardado(): Promise<Cert | null> {
  const { data, error } = await admin.rpc('nfe_cert_ler');
  if (error) throw new Error('banco');
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.pfx || !row?.senha) return null;
  const c = abrirCertificado(row.pfx, row.senha);
  // o banco precisa do certificado em PEM (cadeia + chave) para a extensão http; cria se ainda não existe
  const { data: tem } = await admin.rpc('nfe_pem_existe');
  if (tem !== true) await admin.rpc('nfe_pem_salvar', { p_cert: c.pemChain, p_key: c.pemKey });
  return c;
}

Deno.serve(async (req) => {
  fazCors(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'método' }, 405);
  if (Number(req.headers.get('content-length') || 0) > 64 * 1024) return json({ error: 'grande' }, 413);
  const papel = await quem(req);
  if (!papel) return json({ error: 'acesso negado' }, 401);
  let body: any = {};
  try { body = JSON.parse((await req.text()).slice(0, 64 * 1024)); } catch { /**/ }
  const soAdmin = ['status', 'salvar', 'apagar', 'testar', 'ciencia', 'config'];
  if (soAdmin.includes(body.action) && papel !== 'admin') return json({ error: 'só o administrador' }, 403);
  try {
    if (body.action === 'status') {
      const c = await guardado();
      const { data: est } = await admin.from('nfe_estado').select('ult_nsu,max_nsu,ultima,espera_ate,cstat,motivo,ciencia_auto').eq('id', 1).single();
      return json({ ok: true, certificado: c ? c.info : null, estado: est });
    }
    if (body.action === 'salvar') {
      const pfx = String(body.pfx || '').replace(/\s/g, ''), senha = String(body.senha || '');
      if (!pfx || pfx.length > 40000 || !senha || senha.length > 200) return json({ ok: false, erro: 'dados' });
      let c: Cert;
      try { c = abrirCertificado(pfx, senha); }
      catch (e) { return json({ ok: false, erro: String((e as Error).message) }); }
      // só guarda se servir para baixar as notas da loja: e-CNPJ do CNPJ da loja e dentro da validade
      if (!c.info.cnpj_bate || c.info.vencido) return json({ ok: false, erro: c.info.vencido ? 'vencido' : 'outro_titular', certificado: c.info });
      const { error } = await admin.rpc('nfe_cert_salvar', { p_pfx: pfx, p_senha: senha });
      const { error: e2 } = await admin.rpc('nfe_pem_salvar', { p_cert: c.pemChain, p_key: c.pemKey });
      if (error || e2) return json({ ok: false, erro: 'banco' });
      return json({ ok: true, salvo: true, certificado: c.info, sefaz: await sincronizar() });
    }
    if (body.action === 'testar' || body.action === 'sincronizar') {
      if (body.action === 'testar' && !await guardado()) return json({ ok: false, erro: 'sem_certificado' });
      const { data: tem } = await admin.rpc('nfe_pem_existe');
      if (tem !== true && !await guardado()) return json({ ok: false, erro: 'sem_certificado' });
      return json({ ok: true, sefaz: await sincronizar() });
    }
    if (body.action === 'baixar') {
      const chave = String(body.chave || '');
      if (!/^\d{44}$/.test(chave)) return json({ ok: false, erro: 'dados' });
      return json(await baixar(chave));
    }
    if (body.action === 'ciencia') {
      return json({ ok: true, ciencia: await enviarCiencia(arr(body.chaves).map(String)) });
    }
    if (body.action === 'config') {
      const { error } = await admin.from('nfe_estado').update({ ciencia_auto: body.ciencia_auto === true }).eq('id', 1);
      return json({ ok: !error, ciencia_auto: body.ciencia_auto === true });
    }
    if (body.action === 'apagar') {
      const { error } = await admin.rpc('nfe_cert_apagar');
      return json({ ok: !error });
    }
  } catch (e) {
    return json({ ok: false, erro: String((e as Error)?.message || e).slice(0, 100) });
  }
  return json({ error: 'ação desconhecida' }, 400);
});
