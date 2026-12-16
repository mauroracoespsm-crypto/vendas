// Função "nfe": usa o certificado digital A1 da loja, que fica SÓ no servidor, para falar com a SEFAZ.
// O dono envia o .pfx e a senha pela tela "Certificado digital" do app (só admin). A função confere
// o certificado e guarda os dois no Vault do Supabase (cifrados; migration 011). Nunca devolve a chave,
// a senha nem o arquivo; o navegador não guarda nada.
// Ações: 'status' (de quem é o certificado guardado), 'salvar' (envia novo), 'apagar', 'testar' (consulta SEFAZ).
import forge from 'npm:node-forge@1.3.1';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { ICP } from './icp.ts';

const CNPJ_LOJA = '46731696000127';
const UF_AUTOR = '25'; // Paraíba
const DIST_URL = Deno.env.get('NFE_DIST_URL') || 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx';
const CA_EXTRA = Deno.env.get('NFE_CA_EXTRA'); // só para teste local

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

async function autorizado(req: Request): Promise<boolean> {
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

async function guardado(): Promise<Cert | null> {
  const { data, error } = await admin.rpc('nfe_cert_ler');
  if (error) throw new Error('banco');
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.pfx || !row?.senha) return null;
  return abrirCertificado(row.pfx, row.senha);
}

Deno.serve(async (req) => {
  fazCors(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'método' }, 405);
  if (Number(req.headers.get('content-length') || 0) > 64 * 1024) return json({ error: 'grande' }, 413);
  if (!await autorizado(req)) return json({ error: 'acesso negado' }, 401);
  let body: any = {};
  try { body = JSON.parse((await req.text()).slice(0, 64 * 1024)); } catch { /**/ }
  try {
    if (body.action === 'status') {
      const c = await guardado();
      return json({ ok: true, certificado: c ? c.info : null });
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
      if (error) return json({ ok: false, erro: 'banco' });
      return json({ ok: true, salvo: true, certificado: c.info, sefaz: await consultaDist(c, CNPJ_LOJA) });
    }
    if (body.action === 'testar') {
      const c = await guardado();
      if (!c) return json({ ok: false, erro: 'sem_certificado' });
      return json({ ok: true, certificado: c.info, sefaz: await consultaDist(c, CNPJ_LOJA) });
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
