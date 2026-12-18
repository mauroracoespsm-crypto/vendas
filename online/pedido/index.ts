// Função "pedido": calcula a distância (com a chave guardada no servidor) e cria o pedido.
// O banco recalcula preço, estoque, desconto e frete; o navegador só manda o que o cliente escolheu.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

// CORS: só o site da loja (e o computador de testes) pode chamar esta função pelo navegador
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

// limite de tentativas (rate limit): guarda só um resumo (hash) do IP/aparelho, nunca o IP em si
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mauro:' + s)))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
const ipOf = (req: Request) => req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip';
async function allowed(key: string, max: number, secs: number) {
  const { data, error } = await sb.rpc('rate_ok', { p_key: await sha(key), p_max: max, p_secs: secs });
  if (error) { console.error('rate_ok', error.message); return true; } // se o limitador falhar, não derruba a venda
  return data !== false;
}
const log = (ev: string, extra: Record<string, unknown> = {}) => console.log(JSON.stringify({ ev, ...extra }));
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const norm = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

async function ors(url: string, params: Record<string, string>, key: string) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(url + '?' + new URLSearchParams(params), { headers: { Authorization: key }, signal: ctl.signal });
    if (r.status === 401 || r.status === 403) throw new Error('chave');
    if (!r.ok) throw new Error('ors ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const point = (d: any) => { const f = d?.features?.[0]; const [lon, lat] = f?.geometry?.coordinates ?? []; return Number.isFinite(lon) && Number.isFinite(lat) ? { lon, lat, label: String(f.properties?.label ?? '') } : null; };

async function distance(addr: string): Promise<{ status: string; km?: number; label?: string }> {
  const { data: s } = await sb.from('secrets').select('*').eq('id', 1).single();
  if (!s?.ors_key) return { status: 'nokey' };
  const { data: st } = await sb.from('settings').select('data').eq('id', 1).single();
  const cfg = st?.data || {};
  const cityName = String(cfg.cidade || '').split(/[-,]/)[0];
  const storeText = String(cfg.end || '') + (cfg.cidade && !norm(cfg.end).includes(norm(cityName)) ? ', ' + cfg.cidade : '');
  try {
    let o = s.store_addr === storeText && Number.isFinite(s.store_lon) ? { lon: s.store_lon, lat: s.store_lat } : null;
    if (!o) {
      o = point(await ors('https://api.heigit.org/pelias/v1/search', { text: storeText, 'boundary.country': 'BR', size: '1' }, s.ors_key));
      if (!o) return { status: 'erro', label: 'Endereço da loja não encontrado' };
      await sb.from('secrets').update({ store_lon: o.lon, store_lat: o.lat, store_addr: storeText }).eq('id', 1);
    }
    const p = point(await ors('https://api.heigit.org/pelias/v1/search', { text: addr, 'boundary.country': 'BR', 'boundary.circle.lon': String(o.lon), 'boundary.circle.lat': String(o.lat), 'boundary.circle.radius': '40', size: '1' }, s.ors_key));
    if (!p) return { status: 'notfound' };
    const r = await ors('https://api.heigit.org/openrouteservice/v2/directions/driving-car', { start: o.lon + ',' + o.lat, end: p.lon + ',' + p.lat }, s.ors_key);
    const raw = r?.features?.[0]?.properties?.summary?.distance ?? r?.routes?.[0]?.summary?.distance;
    if (!Number.isFinite(raw) || raw <= 0 || raw > 900000) return { status: 'erro' };
    return { status: 'ok', km: Math.max(0.1, Math.round(raw / 100) / 10), label: p.label };
  } catch (e) {
    return { status: (e as Error).message === 'chave' ? 'badkey' : 'erro' };
  }
}

async function cityOf() { const { data } = await sb.from('settings').select('data').eq('id', 1).single(); return String(data?.data?.cidade || ''); }

Deno.serve(async (req) => {
  setCors(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método inválido.' }, 405);
  const origin = req.headers.get('origin');
  if (origin && !okOrigin(origin)) { log('origem_bloqueada', { origin }); return json({ error: 'Origem não permitida.' }, 403); }
  if (Number(req.headers.get('content-length') || 0) > 50000) return json({ error: 'Pedido grande demais.' }, 413);
  let body: any;
  try { const raw = await req.text(); if (raw.length > 50000) return json({ error: 'Pedido grande demais.' }, 413); body = JSON.parse(raw); } catch { return json({ error: 'Pedido inválido.' }, 400); }
  if (!body || typeof body !== 'object') return json({ error: 'Pedido inválido.' }, 400);
  const ip = ipOf(req);
  try {
    if (body.action === 'quote') {
      const end = String(body.end || '').slice(0, 120).trim(), bairro = String(body.bairro || '').slice(0, 60).trim();
      if (end.length < 4) return json({ status: 'idle' });
      // por internet (40 a cada 10 min) e no total da loja (300 por hora; a cota grátis do frete é ~2000 por dia)
      if (!await allowed('q:' + ip, 40, 600) || !await allowed('q:loja', 300, 3600)) { log('limite_frete'); return json({ status: 'erro', label: 'Muitas consultas seguidas. Espere alguns minutos.' }, 429); }
      const city = await cityOf();
      return json(await distance(end + (bairro ? ', ' + bairro : '') + (city ? ', ' + city : '')));
    }
    if (body.action === 'order') {
      const token = String(body.token || '');
      if (token.length < 24 || token.length > 200) return json({ error: 'Aparelho inválido. Recarregue a página.' }, 400);
      // por internet (8 por hora), por aparelho (5 por hora) e no total da loja (30 por hora): mesmo trocando
      // de aparelho e de internet, ninguém consegue encher a loja de pedidos falsos que seguram o estoque
      if (!await allowed('o:' + ip, 8, 3600) || !await allowed('d:' + token, 5, 3600) || !await allowed('o:loja', 30, 3600)) { log('limite_pedidos'); return json({ error: 'Muitos pedidos em pouco tempo. Espere um pouco ou chame a loja no WhatsApp.' }, 429); }
      const o = body.order || {};
      if (typeof o !== 'object' || Array.isArray(o)) return json({ error: 'Pedido inválido.' }, 400);
      let km: number | null = null, dist: any = null;
      if (o.mode === 'entrega') {
        const city = await cityOf();
        dist = await distance(String(o.cust?.end || '') + (o.cust?.bairro ? ', ' + o.cust.bairro : '') + (city ? ', ' + city : ''));
        if (dist.status === 'ok') km = dist.km;
      }
      const { data, error } = await sb.rpc('place_order', { p_token: token, p: o, p_km: km });
      if (error) { console.error('place_order', error.message); return json({ error: 'Não foi possível registrar o pedido agora. Tente de novo.' }, 500); }
      if (data?.order?.n) log('pedido_criado', { n: data.order.n });
      // cliente com conta (Google ou e-mail): liga o pedido à conta dele
      const auth = req.headers.get('authorization') || '';
      if (data?.order?.n && auth.startsWith('Bearer ')) {
        const { data: u } = await sb.auth.getUser(auth.slice(7));
        if (u?.user?.id) {
          await sb.from('orders').update({ user_id: u.user.id }).eq('n', data.order.n);
          if (data.order.prog) await sb.from('programs').update({ user_id: u.user.id }).eq('id', data.order.prog).is('user_id', null);
          await sb.rpc('claim_doses_service', { p_token: token, p_uid: u.user.id });
        }
      }
      return json({ ...data, dist });
    }
    return json({ error: 'Ação inválida.' }, 400);
  } catch (e) {
    console.error('erro', (e as Error).message);
    return json({ error: 'Erro no servidor. Tente de novo.' }, 500);
  }
});
