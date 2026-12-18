// Função "pix": Pix automático pela API Pix do Itaú (migration 017). verify_jwt = false.
// Cliente (site): 'criar' gera o QR code do pedido (valor exato) e 'conferir' pergunta se já caiu.
// Itaú (webhook): POST em /functions/v1/pix/wh/<chave secreta>/pix avisa que um Pix caiu; a função
//   não confia no aviso: pergunta ao Itaú (pix_conferir) antes de marcar o pedido como pago.
// PDV (balcão, login da Nuvem do PDV): 'pdv_status', 'pdv_criar' {valor, ref}, 'pdv_conferir' {txid} (migration 018).
// Dono (painel, admin logado): 'status', 'salvar' (credenciais vão para o Vault), 'testar' (liga), 'desligar', 'apagar',
//   'gerar_cert' (leva ao Itaú o CSR feito no navegador com o token temporário e guarda client_secret + certificado).
// Nada de segredo volta para o navegador.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const SITE = 'https://mauroracoespsm-crypto.github.io';
const okOrigin = (o: string) => o === SITE || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
let cors: Record<string, string> = {};
const setCors = (req: Request) => {
  const o = req.headers.get('origin') || '';
  cors = {
    'Access-Control-Allow-Origin': okOrigin(o) ? o : SITE,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' } });
const log = (ev: string, extra: Record<string, unknown> = {}) => console.log(JSON.stringify({ ev, ...extra }));

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const sb = createClient(URL_SB, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mauro:' + s)))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
const ipOf = (req: Request) => req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip';
async function allowed(key: string, max: number, secs: number) {
  const { data, error } = await sb.rpc('rate_ok', { p_key: await sha(key), p_max: max, p_secs: secs });
  if (error) { console.error('rate_ok', error.message); return true; }
  return data !== false;
}

// conta logada (cliente ou dono), se o navegador mandou o login
async function userOf(req: Request): Promise<{ id: string | null; admin: boolean }> {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ') || auth.length < 40) return { id: null, admin: false };
  const u = createClient(URL_SB, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await sb.auth.getUser(auth.slice(7));
  const { data: adm, error } = await u.rpc('is_admin');
  return { id: data?.user?.id ?? null, admin: !error && adm === true };
}

const STS_CERT = 'https://sts.itau.com.br/seguranca/v1/certificado/solicitacao';
const webhookUrl = (key: string) => URL_SB + '/functions/v1/pix/wh/' + key;
const clean = (s: unknown, max: number) => String(s ?? '').trim().slice(0, max);

async function status() {
  const { data, error } = await sb.rpc('pix_cfg_status');
  if (error) throw new Error(error.message);
  const { data: st } = await sb.from('settings').select('data').eq('id', 1).single();
  const { wh_key: _k, ...rest } = data || {};
  return { ...rest, ligado: st?.data?.pixAuto === true };
}
async function setAuto(on: boolean) {
  const { data: st } = await sb.from('settings').select('data').eq('id', 1).single();
  await sb.from('settings').update({ data: { ...(st?.data || {}), pixAuto: on } }).eq('id', 1);
}

Deno.serve(async (req) => {
  setCors(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST' && req.method !== 'PUT') return json({ error: 'Método inválido.' }, 405);
  if (Number(req.headers.get('content-length') || 0) > 60000) return json({ error: 'grande' }, 413);
  let raw = '';
  try { raw = (await req.text()).slice(0, 60000); } catch { /**/ }
  let body: any = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
  const path = new URL(req.url).pathname;

  try {
    // ---------- aviso do Itaú (webhook) ----------
    const wh = path.match(/\/wh\/([a-f0-9]{20,64})(\/|$)/);
    if (wh) {
      const { data: cfg } = await sb.rpc('pix_cfg_status');
      if (!cfg?.wh_key || wh[1] !== cfg.wh_key) { log('webhook_chave_errada'); return json({ ok: false }, 404); }
      const lista = Array.isArray(body?.pix) ? body.pix.slice(0, 20) : [];
      for (const p of lista) {
        const txid = clean(p?.txid, 35);
        if (!/^[A-Za-z0-9]{26,35}$/.test(txid)) continue;
        const pdv = txid.startsWith('MP');  // cobrança do PDV (balcão, migration 018)
        const { data, error } = pdv ? await sb.rpc('pix_pdv_check', { p_txid: txid, p_force: true }) : await sb.rpc('pix_conferir', { p_txid: txid, p_force: true });
        if (error) console.error('webhook pix_conferir', error.message);
        else log('webhook', { txid, status: data?.status });
      }
      return json({ ok: true });
    }

    const origin = req.headers.get('origin');
    if (origin && !okOrigin(origin)) return json({ error: 'Origem não permitida.' }, 403);
    const ip = ipOf(req);
    const act = String(body.action || '');

    // ---------- cliente ----------
    if (act === 'criar' || act === 'conferir') {
      const token = clean(body.token, 200), n = Number(body.n);
      if (!Number.isInteger(n) || n <= 0) return json({ error: 'Pedido inválido.' }, 400);
      const lim = act === 'criar' ? await allowed('px:' + ip, 20, 3600) : await allowed('pxc:' + ip, 600, 3600);
      if (!lim) return json({ error: 'Muitas tentativas seguidas. Espere um pouco.' }, 429);
      const u = await userOf(req);
      const fn = act === 'criar' ? 'pix_criar' : 'pix_conferir_pedido';
      const { data, error } = await sb.rpc(fn, { p_n: n, p_token: token, p_uid: u.id });
      if (error) { console.error(fn, error.message); return json({ error: 'Não foi possível falar com o banco agora. Tente de novo.' }, 500); }
      if (act === 'criar' && data?.txid) log('pix_criado', { n });
      if (data?.paid) log('pix_pago', { n });
      return json(data);
    }

    // ---------- PDV (balcão): só quem entrou na Nuvem do PDV (pdv_membros) ----------
    if (act === 'pdv_status' || act === 'pdv_criar' || act === 'pdv_conferir') {
      const u = await userOf(req);
      if (!u.id) return json({ error: 'sem_login' }, 401);
      const lim = act === 'pdv_criar' ? await allowed('pxp:' + u.id, 120, 3600) : await allowed('pxpc:' + u.id, 2400, 3600);
      if (!lim) return json({ error: 'muitas' }, 429);
      let r;
      if (act === 'pdv_status') r = await sb.rpc('pix_pdv_status', { p_uid: u.id });
      else if (act === 'pdv_criar') r = await sb.rpc('pix_pdv_criar', { p_uid: u.id, p_valor: Number(body.valor), p_ref: clean(body.ref, 40) });
      else r = await sb.rpc('pix_pdv_conferir', { p_uid: u.id, p_txid: clean(body.txid, 35) });
      if (r.error) { console.error(act, r.error.message); return json({ error: 'banco' }, 500); }
      if (act === 'pdv_criar' && r.data?.txid) log('pix_pdv_criado');
      if (act === 'pdv_conferir' && r.data?.paid) log('pix_pdv_pago');
      return json(r.data);
    }

    // ---------- dono ----------
    if (['status', 'salvar', 'testar', 'desligar', 'apagar', 'gerar_cert'].includes(act)) {
      const u = await userOf(req);
      if (!u.admin) return json({ error: 'Só o administrador.' }, 403);
      if (act === 'status') return json(await status());
      if (act === 'salvar') {
        const p: Record<string, string> = {};
        for (const k of ['client_id', 'client_secret', 'chave', 'cert', 'key', 'api_url', 'token_url']) {
          const v = clean(body[k], 20000);
          if (v) p[k] = v;
        }
        if (p.cert && !/-----BEGIN CERTIFICATE-----/.test(p.cert)) return json({ error: 'O arquivo do certificado não parece um certificado (.crt/.pem).' }, 400);
        if (p.key && !/-----BEGIN (RSA |EC )?PRIVATE KEY-----/.test(p.key)) return json({ error: 'O arquivo da chave não parece uma chave privada (.key).' }, 400);
        for (const k of ['api_url', 'token_url']) if (p[k] && !/^https:\/\/[a-z0-9.-]+\.(itau|itau\.com\.br)(\/|$)/.test(p[k])) return json({ error: 'Endereço do Itaú inválido.' }, 400);
        const { error } = await sb.rpc('pix_cfg_salvar', { p });
        if (error) return json({ error: 'Não foi possível guardar.' }, 500);
        await setAuto(false);
        log('pix_cfg_salva', { campos: Object.keys(p).filter(k => !['client_secret', 'key'].includes(k)) });
        return json(await status());
      }
      if (act === 'testar') {
        const s0 = await status();
        if (!s0.client_id || !s0.client_secret || !s0.cert || !s0.key || !s0.chave) return json({ ...s0, ok: false, msg: 'Faltam dados: preencha todos os campos e salve.' });
        const { data: tok } = await sb.rpc('pix_token');
        if (!tok) return json({ ...(await status()), ok: false, msg: 'O Itaú recusou o acesso. Confira o código de cliente, a senha e o certificado.' });
        // cadastra o aviso automático (webhook); se o Itaú não aceitar, o banco confere sozinho a cada minuto
        const { data: cfg } = await sb.rpc('pix_cfg_status');
        const { data: w } = await sb.rpc('pix_api', { p_method: 'PUT', p_path: '/webhook/' + encodeURIComponent(s0.chave), p_body: { webhookUrl: webhookUrl(cfg.wh_key) } });
        const whOk = Number(w?.http) >= 200 && Number(w?.http) < 300;
        await sb.from('pix_estado').update({ testado: new Date().toISOString(), ultimo_erro: whOk ? null : 'webhook: ' + String(w?.http || w?.erro || '').slice(0, 200) }).eq('id', 1);
        await setAuto(true);
        log('pix_ligado', { webhook: whOk });
        return json({ ...(await status()), ok: true, webhook: whOk, msg: whOk ? 'Pix automático ligado.' : 'Pix automático ligado. O aviso instantâneo do Itaú não foi aceito; o site confere sozinho a cada minuto.' });
      }
      // certificado dinâmico: o PDV/painel gera a chave e o pedido (CSR) no navegador; aqui só levamos ao Itaú com o
      // token temporário (vale 7 dias, uso único) e guardamos no Vault o que voltar: 1ª linha = client_secret, resto = .crt
      if (act === 'gerar_cert') {
        const cid = clean(body.client_id, 100), tok = clean(body.token, 6000), csr = clean(body.csr, 8000), key = clean(body.key, 8000), chave = clean(body.chave, 100);
        if (!/^[A-Za-z0-9-]{8,80}$/.test(cid)) return json({ ok: false, msg: 'O Client ID não parece certo.' });
        if (tok.length < 10 || /\s/.test(tok)) return json({ ok: false, msg: 'O token temporário não parece certo. Cole o token inteiro, sem espaços.' });
        if (!/^-----BEGIN CERTIFICATE REQUEST-----/.test(csr) || !/^-----BEGIN PRIVATE KEY-----/.test(key)) return json({ ok: false, msg: 'Pedido do certificado inválido.' }, 400);
        if (!(await allowed('pxcert:' + u.id, 10, 3600))) return json({ ok: false, msg: 'Muitas tentativas seguidas. Espere um pouco.' });
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000);
        let r: Response;
        try {
          r = await fetch(STS_CERT, { method: 'POST', headers: { 'Content-Type': 'text/plain', Authorization: 'Bearer ' + tok }, body: csr, signal: ctl.signal });
        } catch (e) {
          log('cert_rede', { erro: String((e as Error).message).slice(0, 120) });
          return json({ ok: false, msg: 'Não deu para falar com o Itaú agora. Tente de novo em alguns minutos.' });
        } finally { clearTimeout(tm); }
        const txt = (await r.text()).slice(0, 20000);
        if (r.status !== 200) {
          const cod = (txt.match(/"?(C\d{3})"?/) || [])[1] || '';
          log('cert_recusado', { http: r.status, cod });
          const msg = r.status === 401 || r.status === 403 ? 'O Itaú recusou o token temporário. Ele vale 7 dias e só uma vez: se venceu ou já foi usado, peça outro ao gerente.'
            : cod === 'C800' ? 'O Itaú recusou o pedido do certificado (C800). Confira se o Client ID está certo.'
            : 'O Itaú não gerou o certificado (erro ' + r.status + (cod ? ' ' + cod : '') + '). Tente de novo ou fale com o gerente.';
          return json({ ok: false, msg });
        }
        const linhas = txt.replace(/\r/g, '').split('\n');
        const secret = (linhas.shift() || '').trim();
        let crt = linhas.join('\n').trim();
        if (crt && !/-----BEGIN CERTIFICATE-----/.test(crt)) crt = '-----BEGIN CERTIFICATE-----\n' + crt.replace(/\s+/g, '').replace(/.{1,64}/g, '$&\n') + '-----END CERTIFICATE-----\n';
        if (!secret || /\s/.test(secret) || !/-----BEGIN CERTIFICATE-----/.test(crt)) { log('cert_resposta_estranha'); return json({ ok: false, msg: 'O Itaú respondeu num formato inesperado. Nada foi guardado.' }); }
        const p: Record<string, string> = { client_id: cid, client_secret: secret, cert: crt, key };
        if (chave) p.chave = chave;
        const { error } = await sb.rpc('pix_cfg_salvar', { p });
        if (error) return json({ ok: false, msg: 'O certificado veio, mas não deu para guardar. Tente de novo.' }, 500);
        await setAuto(false);
        log('cert_gerado');
        return json({ ...(await status()), ok: true, msg: 'Certificado gerado e guardado. Agora toque em "Testar e ligar".' });
      }
      if (act === 'desligar') { await setAuto(false); return json(await status()); }
      if (act === 'apagar') { await sb.rpc('pix_cfg_apagar'); return json(await status()); }
    }
    return json({ error: 'Ação inválida.' }, 400);
  } catch (e) {
    console.error('erro', (e as Error).message);
    return json({ error: 'Erro no servidor. Tente de novo.' }, 500);
  }
});
