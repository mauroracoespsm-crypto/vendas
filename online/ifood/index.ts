// Função "ifood": chamada pelo agendador do banco a cada 30 s (cron ifood-buscar, migration 016).
// Pergunta ao iFood se há eventos novos; para pedido de ENTREGA FEITA PELA LOJA guarda o endereço em ifood_pedidos.
// Não aceita, não despacha e não cancela pedido: isso continua no Gestor de Pedidos do iFood.
// Segredos IFOOD_CLIENT_ID e IFOOD_CLIENT_SECRET ficam em Edge Functions → Secrets (nunca no repositório).
// Deploy com verify_jwt=false; a chamada só é aceita com o header x-cron-key igual a ifood_estado.cron_key.
import { createClient } from 'npm:@supabase/supabase-js@2';

const API = 'https://merchant-api.ifood.com.br';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const txt = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cents = (v: unknown) => Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) : 0;

async function token(estado: any): Promise<string> {
  if (estado.token && new Date(estado.token_expira).getTime() - 5 * 60_000 > Date.now()) return estado.token;
  const id = Deno.env.get('IFOOD_CLIENT_ID'), secret = Deno.env.get('IFOOD_CLIENT_SECRET');
  if (!id || !secret) throw new Error('faltam IFOOD_CLIENT_ID/IFOOD_CLIENT_SECRET');
  const r = await fetch(API + '/authentication/v1.0/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grantType: 'client_credentials', clientId: id, clientSecret: secret }),
  });
  if (!r.ok) throw new Error('token iFood ' + r.status);
  const j = await r.json();
  const expira = new Date(Date.now() + (Number(j.expiresIn) || 10800) * 1000).toISOString();
  await sb.from('ifood_estado').update({ token: j.accessToken, token_expira: expira }).eq('id', 1);
  return j.accessToken;
}

const ifood = (tk: string, path: string, init: RequestInit = {}) =>
  fetch(API + path, { ...init, headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', ...(init.headers || {}) } });

function linha(o: any) {
  const a = o?.delivery?.deliveryAddress || {};
  const rua = [a.streetName, a.streetNumber].filter(Boolean).join(', ');
  const endereco = rua ? rua + (a.neighborhood ? ' - ' + a.neighborhood : '') : (a.formattedAddress || '');
  const pay = o?.payments || {};
  const dinheiro = (pay.methods || []).find((m: any) => m?.method === 'CASH');
  const pago = !(Number(pay.pending) > 0);
  return {
    id: txt(o.id, 64), numero: txt(o.displayId, 20), criado_em: o.createdAt || new Date().toISOString(),
    cliente: txt(o?.customer?.name, 80), localizador: txt(o?.customer?.phone?.localizer, 8).replace(/\D/g, ''),
    endereco: txt(endereco, 240), complemento: txt(a.complement, 60), referencia: txt(a.reference, 120),
    lat: a?.coordinates?.latitude ?? null, lng: a?.coordinates?.longitude ?? null,
    pago, total_cents: pago ? 0 : cents(pay.pending ?? o?.total?.orderAmount),
    troco_cents: dinheiro?.cash?.changeFor ? cents(dinheiro.cash.changeFor) : null,
  };
}

Deno.serve(async req => {
  const { data: estado } = await sb.from('ifood_estado').select('*').eq('id', 1).single();
  if (!estado || req.headers.get('x-cron-key') !== estado.cron_key) return new Response('não', { status: 403 });
  try {
    const tk = await token(estado);
    const r = await ifood(tk, '/events/v1.0/events:polling');
    if (r.status === 204) { await sb.from('ifood_estado').update({ ultimo_ok: new Date().toISOString(), ultimo_erro: null }).eq('id', 1); return new Response('ok'); }
    if (r.status === 401) { await sb.from('ifood_estado').update({ token: null }).eq('id', 1); throw new Error('token recusado'); }
    if (!r.ok) throw new Error('polling ' + r.status);
    const eventos: any[] = await r.json();
    const lidos: { id: string }[] = [];
    for (const ev of eventos) {
      try {
        if (ev.code === 'PLC' || ev.code === 'CFM') {
          const { data: tem } = await sb.from('ifood_pedidos').select('id').eq('id', ev.orderId).maybeSingle();
          if (!tem) {
            const o = await (await ifood(tk, '/order/v1.0/orders/' + encodeURIComponent(ev.orderId))).json();
            if (o?.orderType === 'DELIVERY' && o?.delivery?.deliveredBy === 'MERCHANT') {
              const { error } = await sb.from('ifood_pedidos').upsert(linha(o), { onConflict: 'id', ignoreDuplicates: true });
              if (error) throw error;
            }
          }
        } else if (ev.code === 'CAN') {
          await sb.from('ifood_pedidos').update({ status: 'cancelado' }).eq('id', ev.orderId);
        }
        lidos.push({ id: ev.id });  // só confirma ao iFood depois de guardar
      } catch (e) { console.error('evento', ev?.id, e); }
    }
    if (lidos.length) await ifood(tk, '/events/v1.0/events/acknowledgment', { method: 'POST', body: JSON.stringify(lidos) });
    await sb.from('ifood_estado').update({ ultimo_ok: new Date().toISOString(), ultimo_erro: null }).eq('id', 1);
    return new Response('ok ' + lidos.length);
  } catch (e) {
    await sb.from('ifood_estado').update({ ultimo_erro: txt((e as Error).message, 300) }).eq('id', 1);
    return new Response('erro', { status: 500 });
  }
});
