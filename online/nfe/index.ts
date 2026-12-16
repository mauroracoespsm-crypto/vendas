// Função "nfe": usa o certificado digital A1 da loja, que fica SÓ no servidor, para falar com a SEFAZ.
// Passo 1 (agora): action 'cert' abre o certificado, diz de quem ele é e testa uma consulta na
// Distribuição de DF-e (Ambiente Nacional). Não devolve a chave nem o conteúdo das notas.
// O certificado (.pfx) vem de cert.ts, que NÃO vai para o repositório (está no .gitignore);
// a senha vem do segredo CERT_SENHA, que o dono digita direto no painel do Supabase.
import forge from 'npm:node-forge@1.3.1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { ICP } from './icp.ts';
import { PFX_B64 } from './cert.ts';

const CNPJ_LOJA = '46731696000127';
const UF_AUTOR = '25'; // Paraíba
// sha256 de um código de uso único para o teste feito pelo próprio servidor (sem navegador).
const TESTE_HASH = Deno.env.get('NFE_TESTE_HASH') || '__TESTE_HASH__';
const DIST_URL = Deno.env.get('NFE_DIST_URL') || 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx';
const CA_EXTRA = Deno.env.get('NFE_CA_EXTRA'); // só para teste local

const cors = {
  'Access-Control-Allow-Origin': 'https://mauroracoespsm-crypto.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

async function autorizado(req: Request): Promise<boolean> {
  const t = req.headers.get('x-teste');
  if (t && TESTE_HASH.length === 64 && await sha256(t) === TESTE_HASH) return true;
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await sb.rpc('is_admin');
  return !error && data === true;
}

type Cert = { pemCert: string; pemChain: string; pemKey: string; info: Record<string, unknown> };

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

function abrirCertificado(): Cert {
  const senha = Deno.env.get('CERT_SENHA');
  if (!senha) throw new Error('sem_senha');
  if (!PFX_B64) throw new Error('sem_certificado');
  const der = forge.util.decode64(PFX_B64);
  let p12;
  try { p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), senha); }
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

const tag = (xml: string, t: string) => (xml.match(new RegExp(`<(?:\\w+:)?${t}[^>]*>([^<]*)</(?:\\w+:)?${t}>`)) || [])[1] ?? null;

// Uma consulta à Distribuição de DF-e (só leitura). Devolve o resumo; as notas em si ficam para o passo 2.
async function consultaDist(c: Cert, cnpj: string, ultNSU = '0') {
  const corpo = `<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><tpAmb>1</tpAmb><cUFAutor>${UF_AUTOR}</cUFAutor><CNPJ>${cnpj}</CNPJ><distNSU><ultNSU>${ultNSU.padStart(15, '0')}</ultNSU></distNSU></distDFeInt>`;
  const env = `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg>${corpo}</nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>`;
  const opts: any = { cert: c.pemChain, key: c.pemKey, certChain: c.pemChain, privateKey: c.pemKey, caCerts: CA_EXTRA ? [...ICP, CA_EXTRA] : ICP, http1: true, http2: false };
  // @ts-ignore Deno.createHttpClient existe no Edge Runtime
  const client = Deno.createHttpClient(opts);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(DIST_URL, {
      method: 'POST', body: env, signal: ctl.signal,
      headers: { 'Content-Type': 'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"' },
      // @ts-ignore
      client,
    });
    const xml = await r.text();
    const docs = [...xml.matchAll(/<docZip[^>]*schema="([^"]+)"/g)].map(m => m[1].replace(/_v[\d.]+\.xsd$/, ''));
    const tipos: Record<string, number> = {};
    for (const d of docs) tipos[d] = (tipos[d] || 0) + 1;
    return { http: r.status, cStat: tag(xml, 'cStat'), xMotivo: tag(xml, 'xMotivo'), ultNSU: tag(xml, 'ultNSU'), maxNSU: tag(xml, 'maxNSU'), documentos: docs.length, tipos, ...(tag(xml, 'cStat') ? {} : { inicio: xml.slice(0, 300) }) };
  } catch (e) {
    return { erro: String((e as Error)?.message || e).slice(0, 400) };
  } finally { clearTimeout(t); try { client.close(); } catch { /**/ } }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'método' }, 405);
  if (!await autorizado(req)) return json({ error: 'acesso negado' }, 401);
  let body: any = {};
  try { body = await req.json(); } catch { /**/ }
  if (body.action === 'cert') {
    let c: Cert;
    try { c = abrirCertificado(); }
    catch (e) { return json({ ok: false, erro: String((e as Error).message) }); }
    const out: any = { ok: true, certificado: c.info };
    // só testa a SEFAZ se o certificado for da loja (outro CNPJ seria recusado de qualquer jeito)
    if (c.info.cnpj_bate && !c.info.vencido && body.sefaz !== false) out.sefaz = await consultaDist(c, CNPJ_LOJA);
    return json(out);
  }
  return json({ error: 'ação desconhecida' }, 400);
});
