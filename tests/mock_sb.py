# Servidor Supabase de mentira, para testar a página sem internet (Playwright intercepta as chamadas).
import json, base64, time, re, copy
from urllib.parse import urlparse, parse_qs
SEED = json.load(open(''+__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/online/seed.json'))
def b64(d): return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
ADMIN_EMAIL = 'mauroracoespsm@gmail.com'; ADMIN_PASS = 'SenhaTeste123'
class Mock:
    def __init__(self):
        self.products = {p['id']: copy.deepcopy(p) for p in SEED['products']}
        self.cfg = copy.deepcopy(SEED['cfg']); self.cfg['progDesc'] = 5
        self.orders = []; self.programs = {}; self.doses = {}; self.seq = 0; self.ors = True
        self.calls = []; self.must_change = False
        self.custs = {}; self.profiles = {}; self.cur = 'admin'
        self.token = 'h.' + b64({'sub': 'u1', 'email': ADMIN_EMAIL, 'role': 'authenticated', 'exp': int(time.time()) + 3600, 'aud': 'authenticated', 'aal': 'aal1'}) + '.s'
        # verificação em duas etapas: mfa=True quando o admin tem código ativado; token2 = sessão já com o código (aal2)
        self.mfa = False; self.mfa_pending = False; self.totp = '123456'
        self.token2 = 'h.' + b64({'sub': 'u1', 'email': ADMIN_EMAIL, 'role': 'authenticated', 'exp': int(time.time()) + 3600, 'aud': 'authenticated', 'aal': 'aal2'}) + '.s'
    def user(self): return {'id': 'u1', 'aud': 'authenticated', 'role': 'authenticated', 'email': ADMIN_EMAIL, 'email_confirmed_at': '2026-01-01T00:00:00Z', 'app_metadata': {'provider': 'email'}, 'user_metadata': {'must_change': self.must_change}, 'created_at': '2026-01-01T00:00:00Z',
        'factors': ([{'id': 'f1', 'factor_type': 'totp', 'status': 'verified' if self.mfa else 'unverified', 'friendly_name': 'Painel', 'created_at': '2026-01-01T00:00:00Z', 'updated_at': '2026-01-01T00:00:00Z'}] if (self.mfa or self.mfa_pending) else [])}
    def now(self): return time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime())
    def is_admin(self, req):
        a = req.headers.get('authorization') or ''
        return a == 'Bearer ' + self.token2 or (not self.mfa and a == 'Bearer ' + self.token)
    def needs_mfa(self, req): return self.mfa and (req.headers.get('authorization') or '') == 'Bearer ' + self.token
    def ctoken(self, email): return 'h.' + b64({'sub': 'c-' + email, 'email': email, 'role': 'authenticated', 'exp': 4102444800, 'aud': 'authenticated'}) + '.s'
    def cuser_of(self, req):
        a = req.headers.get('authorization') or ''
        for e in self.custs:
            if a == 'Bearer ' + self.ctoken(e): return e
        return None
    def cu(self, e): return {'id': 'c-' + e, 'aud': 'authenticated', 'role': 'authenticated', 'email': e, 'email_confirmed_at': '2026-01-01T00:00:00Z', 'app_metadata': {'provider': 'email'}, 'user_metadata': {'nome': self.custs[e]['nome']}, 'created_at': '2026-01-01T00:00:00Z'}
    def reserved(self):
        m = {}
        for o in self.orders:
            if o['status'] == 'cancelado' or o.get('stockDone'): continue
            for i in o['items']:
                k = i['pid'] + '|' + ('G' if 'kg' in i else i['label']); m[k] = m.get(k, 0) + (i['kg'] if 'kg' in i else i['qty'])
        return m
    def place(self, dev, p, km):
        items = []; sub = 0
        for it in p['items']:
            pr = self.products[it['pid']]; v = pr['vars'][it['vi']]; step = v.get('passo', .5) if v.get('granel') else 1
            unit = round(v['price'] * step, 2); line = round(unit * it['qty'], 2); sub += line
            i = {'pid': it['pid'], 'vi': it['vi'], 'name': pr['name'], 'label': v['label'], 'price': unit, 'qty': it['qty']}
            if v.get('granel'): i['kg'] = round(it['qty'] * step, 3); i['perKg'] = v['price']
            items.append(i)
        sub = round(sub, 2); fee = 0 if p['mode'] == 'retirada' else (None if km is None else (0 if sub >= 150 else 5))
        self.seq += 1; n = self.seq
        o = {'n': n, 'at': self.now(), 'status': 'recebido', 'hist': [{'s': 'recebido', 'at': self.now()}], 'mode': p['mode'], 'pay': p['pay'], 'parc': 1, 'obs': p.get('obs', ''),
             'cust': p['cust'], 'items': items, 'sub': sub, 'disc': 0, 'fee': fee, 'total': round(sub + (fee or 0), 2), 'paySt': 'aguardando', 'stockDone': False, 'prog': None, '_dev': dev}
        if p.get('newProg'):
            pid = 'pg%d' % n; self.programs[pid] = {'id': pid, '_dev': dev, 'fone': p['cust']['fone'], 'nome': p['cust']['nome'], 'items': p['items'], 'freq': p['newProg']['freq'], 'next': self.now(), 'mode': p['mode'], 'pay': p['pay'], 'status': 'ativa'}
            o['prog'] = pid; o['progStart'] = True
        self.orders.insert(0, o); return o
    def clean(self, o): return {k: v for k, v in o.items() if k not in ('_dev', '_user')}
    def handle(self, route):
        req = route.request; u = urlparse(req.url); path = u.path; q = parse_qs(u.query)
        body = req.post_data_json if req.post_data else None
        self.calls.append((req.method, path, body))
        J = lambda d, s=200: route.fulfill(status=s, content_type='application/json', body=json.dumps(d), headers={'Access-Control-Allow-Origin': '*'})
        if req.method == 'OPTIONS': return route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'})
        single = 'vnd.pgrst.object' in (req.headers.get('accept') or '')
        if path == '/rest/v1/products':
            if req.method == 'GET': return J([{'id': k, 'data': v} for k, v in self.products.items() if v.get('active', True) or self.is_admin(req)])
            if req.method == 'POST':
                if not self.is_admin(req): return J({'message': 'rls'}, 401)
                rows = body if isinstance(body, list) else [body]
                for r in rows: self.products[r['id']] = {**r['data'], 'id': r['id']}
                return J(rows, 201)
            if req.method == 'DELETE':
                pid = q['id'][0].replace('eq.', ''); self.products.pop(pid, None); return J([], 204)
        if path == '/rest/v1/settings':
            if req.method == 'GET': return J({'data': self.cfg} if single else [{'data': self.cfg}])
            if req.method == 'PATCH': self.cfg = body['data']; return J([], 204)
        if path == '/rest/v1/orders':
            if not self.is_admin(req): return J([])
            if req.method == 'GET': return J([{'data': self.clean(o)} for o in self.orders])
        if path in ('/rest/v1/programs', '/rest/v1/doses'):
            src = self.programs if 'programs' in path else self.doses
            return J([{'id': k, 'data': {kk: vv for kk, vv in v.items() if kk != '_dev'}} for k, v in src.items()] if self.is_admin(req) else [])
        if path.startswith('/rest/v1/rpc/'):
            fn = path.split('/')[-1]
            if fn == 'my_data':
                dev = body['p_token']; ce = self.cuser_of(req)
                return J({'orders': [self.clean(o) for o in self.orders if o['_dev'] == dev or (ce and o.get('_user') == ce)], 'programs': [{k: v for k, v in g.items() if k != '_dev'} for g in self.programs.values() if g['_dev'] == dev], 'doses': [], 'reserved': self.reserved()})
            if fn == 'ors_configured': return J(self.ors)
            if fn == 'claim_device':
                ce = self.cuser_of(req); n = 0
                for o in self.orders:
                    if o['_dev'] == body['p_token'] and not o.get('_user'): o['_user'] = ce; n += 1
                return J({'orders': n, 'programs': 0, 'doses': 0})
            if fn == 'reserved_all': return J(self.reserved())
            if fn == 'is_admin': return J(self.is_admin(req))
            if fn == 'admin_needs_mfa': return J(self.needs_mfa(req))
            if fn in ('confirm_payment', 'cancel_order', 'set_status', 'admin_prog', 'set_ors_key', 'import_backup') and not self.is_admin(req):
                return J({'message': 'sem_permissao'}, 400)
            if fn == 'confirm_payment':
                o = next(x for x in self.orders if x['n'] == body['p_n'])
                if o.get('payment'): return J({'ok': False, 'dup': True, 'o': self.clean(o), 'msg': 'já foi confirmado'})
                for i in o['items']:
                    v = self.products[i['pid']]['vars'][i['vi']]
                    if v.get('stock') is not None: v['stock'] = round(v['stock'] - (i.get('kg') or i['qty']), 3)
                o['stockDone'] = True; o['paySt'] = 'pago'; o['payment'] = {'id': 'pay%d' % o['n'], 'at': self.now(), 'by': body['p_by'], 'amount': body['p_amount']}
                o['hist'].append({'s': 'pagamento', 'at': self.now(), 'by': body['p_by'], 'amount': body['p_amount']})
                return J({'ok': True, 'o': self.clean(o)})
            if fn == 'set_status':
                o = next(x for x in self.orders if x['n'] == body['p_n']); o['status'] = body['p_status']; o['hist'].append({'s': body['p_status'], 'at': self.now(), 'by': body['p_by']}); return J({'order': self.clean(o)})
            if fn == 'cancel_order':
                o = next(x for x in self.orders if x['n'] == body['p_n']); o['status'] = 'cancelado'; o['paySt'] = 'estornado' if o.get('payment') else 'cancelado'
                if o.get('payment'): o['refund'] = {'id': 'r', 'at': self.now(), 'by': body['p_by'], 'amount': o['payment']['amount']}
                return J({'order': self.clean(o)})
            if fn == 'client_received':
                o = next(x for x in self.orders if x['n'] == body['p_n'] and x['_dev'] == body['p_token']); o['status'] = 'entregue'; return J({'order': self.clean(o)})
            if fn == 'set_ors_key': self.ors = bool(body['p_key']); return J(True)
            return J({'message': 'mock: rpc ' + fn + ' não implementada'}, 404)
        if path == '/functions/v1/pedido':
            self.last_fn_headers = dict(req.headers)
            if body['action'] == 'quote': return J({'status': 'ok', 'km': 3.2, 'label': 'Rua X'} if self.ors else {'status': 'nokey'})
            if body['action'] == 'order':
                o = body['order']; km = 3.2 if o['mode'] == 'entrega' and self.ors else None
                for it in o['items']:
                    v = self.products[it['pid']]['vars'][it['vi']]
                    if v.get('stock') is not None and it['qty'] > v['stock'] - self.reserved().get(it['pid'] + '|' + v['label'], 0):
                        return J({'error': 'Estoque insuficiente: ' + self.products[it['pid']]['name']})
                od = self.place(body['token'], o, km)
                ce = self.cuser_of(route.request)
                if ce: od['_user'] = ce
                return J({'order': self.clean(od), 'dist': None})
        if path == '/functions/v1/pix':   # Pix automático (Itaú de mentira): self.pix_pagos = números de pedido já pagos no banco
            a = body.get('action'); self.pix_calls = getattr(self, 'pix_calls', []); self.pix_calls.append(a)
            if a in ('criar', 'conferir'):
                o = next((x for x in self.orders if x['n'] == body.get('n') and x['_dev'] == body.get('token')), None)
                if not o: return J({'error': 'Pedido não encontrado.'})
                if a == 'criar':
                    if not self.cfg.get('pixAuto'): return J({'error': 'O Pix pelo site está desligado.'})
                    if o.get('paySt') == 'pago': return J({'paid': True})
                    return J({'txid': 'MR%08dabc' % o['n'], 'emv': '00020101021226830014BR.GOV.BCB.PIX2561qrpix.itau/cob/MR%08d5204000053039865406%.2f5802BR5912MAURO RACOES6014CAMPINA GRANDE6304ABCD' % (o['n'], o['total']), 'valor': o['total'], 'expira': time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(time.time() + 3600))})
                if o['n'] in getattr(self, 'pix_pagos', set()) and o['paySt'] != 'pago':
                    o['stockDone'] = True; o['paySt'] = 'pago'; o['payment'] = {'id': 'px', 'at': self.now(), 'by': 'Pix automático', 'amount': o['total']}
                    o['hist'].append({'s': 'pagamento', 'at': self.now(), 'by': 'Pix automático', 'amount': o['total']})
                return J({'paid': True, 'order': self.clean(o)} if o['paySt'] == 'pago' else {'paid': False})
            if not self.is_admin(req): return J({'error': 'Só o administrador.'}, 403)
            st = getattr(self, 'pix_cfg', {})
            def status(): return {**{k: bool(st.get(k)) for k in ('client_id', 'client_secret', 'cert', 'key')}, 'chave': st.get('chave'), 'api_url': 'https://secure.api.itau/pix_recebimentos/v2', 'ligado': bool(self.cfg.get('pixAuto'))}
            if a == 'status': return J(status())
            if a == 'salvar':
                for k in ('client_id', 'client_secret', 'chave', 'cert', 'key'):
                    if body.get(k): st[k] = body[k]
                self.pix_cfg = st; self.cfg['pixAuto'] = False; return J(status())
            if a == 'testar':
                if not all(st.get(k) for k in ('client_id', 'client_secret', 'cert', 'key', 'chave')): return J({**status(), 'ok': False, 'msg': 'Faltam dados: preencha todos os campos e salve.'})
                self.cfg['pixAuto'] = True; return J({**status(), 'ok': True, 'msg': 'Pix automático ligado.'})
            if a == 'desligar': self.cfg['pixAuto'] = False; return J(status())
        if path == '/rest/v1/profiles':
            ce = self.cuser_of(req)
            if req.method == 'GET': return J({'data': self.profiles[ce]} if ce in self.profiles else None) if single else J([{'data': self.profiles[ce]}] if ce in self.profiles else [])
            if req.method == 'POST': self.profiles[ce] = (body if isinstance(body, dict) else body[0])['data']; return J([], 201)
        if path == '/auth/v1/signup':
            self.custs[body['email']] = {'nome': body.get('data', {}).get('nome', ''), 'pass': body['password'], 'confirmed': False}
            u = self.cu(body['email']); u['email_confirmed_at'] = None; return J(u)
        if path == '/auth/v1/authorize': return route.fulfill(status=200, body='google')
        if path == '/auth/v1/token':
            if q.get('grant_type') == ['password'] and body.get('email') in self.custs:
                e = body['email']; c = self.custs[e]
                if c['pass'] != body.get('password'): return J({'error': 'invalid_grant', 'msg': 'Invalid login credentials', 'code': 'invalid_credentials'}, 400)
                if not c['confirmed']: return J({'error': 'email_not_confirmed', 'msg': 'Email not confirmed', 'code': 'email_not_confirmed'}, 400)
                return J({'access_token': self.ctoken(e), 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'rt', 'user': self.cu(e)})
            if q.get('grant_type') == ['password']:
                if body.get('email') == ADMIN_EMAIL and body.get('password') == ADMIN_PASS:
                    return J({'access_token': self.token, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'rt', 'user': self.user()})
                return J({'error': 'invalid_grant', 'error_description': 'Invalid login credentials', 'code': 'invalid_credentials', 'msg': 'Invalid login credentials'}, 400)
            return J({'access_token': self.token, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'rt', 'user': self.user()})
        if path == '/auth/v1/user':
            if req.method == 'PUT': self.must_change = False; return J(self.user())
            return J(self.user())
        if path == '/auth/v1/logout': return route.fulfill(status=204)
        if path == '/auth/v1/factors' and req.method == 'POST':
            self.mfa_pending = True
            return J({'id': 'f1', 'type': 'totp', 'friendly_name': 'Painel', 'totp': {'qr_code': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25" shape-rendering="crispEdges"><rect width="25" height="25" fill="#fff"/><rect x="0" y="0" width="1" height="1" fill="#000"/><rect x="0" y="1" width="1" height="1" fill="#000"/><rect x="0" y="2" width="1" height="1" fill="#000"/><rect x="0" y="3" width="1" height="1" fill="#000"/><rect x="0" y="4" width="1" height="1" fill="#000"/><rect x="0" y="5" width="1" height="1" fill="#000"/><rect x="0" y="6" width="1" height="1" fill="#000"/><rect x="0" y="8" width="1" height="1" fill="#000"/><rect x="0" y="9" width="1" height="1" fill="#000"/><rect x="0" y="15" width="1" height="1" fill="#000"/><rect x="0" y="21" width="1" height="1" fill="#000"/><rect x="0" y="24" width="1" height="1" fill="#000"/><rect x="1" y="0" width="1" height="1" fill="#000"/><rect x="1" y="6" width="1" height="1" fill="#000"/><rect x="1" y="7" width="1" height="1" fill="#000"/><rect x="1" y="9" width="1" height="1" fill="#000"/><rect x="1" y="12" width="1" height="1" fill="#000"/><rect x="1" y="13" width="1" height="1" fill="#000"/><rect x="1" y="14" width="1" height="1" fill="#000"/><rect x="1" y="16" width="1" height="1" fill="#000"/><rect x="1" y="18" width="1" height="1" fill="#000"/><rect x="1" y="20" width="1" height="1" fill="#000"/><rect x="1" y="21" width="1" height="1" fill="#000"/><rect x="2" y="0" width="1" height="1" fill="#000"/><rect x="2" y="2" width="1" height="1" fill="#000"/><rect x="2" y="3" width="1" height="1" fill="#000"/><rect x="2" y="4" width="1" height="1" fill="#000"/><rect x="2" y="5" width="1" height="1" fill="#000"/><rect x="2" y="6" width="1" height="1" fill="#000"/><rect x="2" y="11" width="1" height="1" fill="#000"/><rect x="2" y="14" width="1" height="1" fill="#000"/><rect x="2" y="15" width="1" height="1" fill="#000"/><rect x="2" y="18" width="1" height="1" fill="#000"/><rect x="2" y="20" width="1" height="1" fill="#000"/><rect x="2" y="21" width="1" height="1" fill="#000"/><rect x="2" y="22" width="1" height="1" fill="#000"/><rect x="3" y="0" width="1" height="1" fill="#000"/><rect x="3" y="2" width="1" height="1" fill="#000"/><rect x="3" y="3" width="1" height="1" fill="#000"/><rect x="3" y="4" width="1" height="1" fill="#000"/><rect x="3" y="6" width="1" height="1" fill="#000"/><rect x="3" y="9" width="1" height="1" fill="#000"/><rect x="3" y="10" width="1" height="1" fill="#000"/><rect x="3" y="12" width="1" height="1" fill="#000"/><rect x="3" y="13" width="1" height="1" fill="#000"/><rect x="3" y="14" width="1" height="1" fill="#000"/><rect x="3" y="16" width="1" height="1" fill="#000"/><rect x="3" y="17" width="1" height="1" fill="#000"/><rect x="3" y="19" width="1" height="1" fill="#000"/><rect x="3" y="22" width="1" height="1" fill="#000"/><rect x="4" y="0" width="1" height="1" fill="#000"/><rect x="4" y="2" width="1" height="1" fill="#000"/><rect x="4" y="3" width="1" height="1" fill="#000"/><rect x="4" y="4" width="1" height="1" fill="#000"/><rect x="4" y="6" width="1" height="1" fill="#000"/><rect x="4" y="8" width="1" height="1" fill="#000"/><rect x="4" y="9" width="1" height="1" fill="#000"/><rect x="4" y="13" width="1" height="1" fill="#000"/><rect x="4" y="14" width="1" height="1" fill="#000"/><rect x="4" y="16" width="1" height="1" fill="#000"/><rect x="4" y="19" width="1" height="1" fill="#000"/><rect x="4" y="23" width="1" height="1" fill="#000"/><rect x="5" y="0" width="1" height="1" fill="#000"/><rect x="5" y="1" width="1" height="1" fill="#000"/><rect x="5" y="2" width="1" height="1" fill="#000"/><rect x="5" y="5" width="1" height="1" fill="#000"/><rect x="5" y="6" width="1" height="1" fill="#000"/><rect x="5" y="8" width="1" height="1" fill="#000"/><rect x="5" y="9" width="1" height="1" fill="#000"/><rect x="5" y="10" width="1" height="1" fill="#000"/><rect x="5" y="11" width="1" height="1" fill="#000"/><rect x="5" y="13" width="1" height="1" fill="#000"/><rect x="5" y="14" width="1" height="1" fill="#000"/><rect x="5" y="16" width="1" height="1" fill="#000"/><rect x="5" y="19" width="1" height="1" fill="#000"/><rect x="5" y="20" width="1" height="1" fill="#000"/><rect x="5" y="22" width="1" height="1" fill="#000"/><rect x="5" y="23" width="1" height="1" fill="#000"/><rect x="5" y="24" width="1" height="1" fill="#000"/><rect x="6" y="0" width="1" height="1" fill="#000"/><rect x="6" y="1" width="1" height="1" fill="#000"/><rect x="6" y="2" width="1" height="1" fill="#000"/><rect x="6" y="3" width="1" height="1" fill="#000"/><rect x="6" y="4" width="1" height="1" fill="#000"/><rect x="6" y="5" width="1" height="1" fill="#000"/><rect x="6" y="6" width="1" height="1" fill="#000"/><rect x="6" y="7" width="1" height="1" fill="#000"/><rect x="6" y="8" width="1" height="1" fill="#000"/><rect x="6" y="12" width="1" height="1" fill="#000"/><rect x="6" y="13" width="1" height="1" fill="#000"/><rect x="6" y="15" width="1" height="1" fill="#000"/><rect x="6" y="18" width="1" height="1" fill="#000"/><rect x="6" y="19" width="1" height="1" fill="#000"/><rect x="6" y="23" width="1" height="1" fill="#000"/><rect x="6" y="24" width="1" height="1" fill="#000"/><rect x="7" y="0" width="1" height="1" fill="#000"/><rect x="7" y="2" width="1" height="1" fill="#000"/><rect x="7" y="3" width="1" height="1" fill="#000"/><rect x="7" y="4" width="1" height="1" fill="#000"/><rect x="7" y="5" width="1" height="1" fill="#000"/><rect x="7" y="6" width="1" height="1" fill="#000"/><rect x="7" y="8" width="1" height="1" fill="#000"/><rect x="7" y="9" width="1" height="1" fill="#000"/><rect x="7" y="13" width="1" height="1" fill="#000"/><rect x="7" y="16" width="1" height="1" fill="#000"/><rect x="7" y="21" width="1" height="1" fill="#000"/><rect x="7" y="22" width="1" height="1" fill="#000"/><rect x="7" y="23" width="1" height="1" fill="#000"/><rect x="7" y="24" width="1" height="1" fill="#000"/><rect x="8" y="1" width="1" height="1" fill="#000"/><rect x="8" y="3" width="1" height="1" fill="#000"/><rect x="8" y="10" width="1" height="1" fill="#000"/><rect x="8" y="12" width="1" height="1" fill="#000"/><rect x="8" y="13" width="1" height="1" fill="#000"/><rect x="8" y="16" width="1" height="1" fill="#000"/><rect x="8" y="19" width="1" height="1" fill="#000"/><rect x="8" y="20" width="1" height="1" fill="#000"/><rect x="8" y="24" width="1" height="1" fill="#000"/><rect x="9" y="0" width="1" height="1" fill="#000"/><rect x="9" y="3" width="1" height="1" fill="#000"/><rect x="9" y="8" width="1" height="1" fill="#000"/><rect x="9" y="11" width="1" height="1" fill="#000"/><rect x="9" y="12" width="1" height="1" fill="#000"/><rect x="9" y="13" width="1" height="1" fill="#000"/><rect x="9" y="15" width="1" height="1" fill="#000"/><rect x="9" y="18" width="1" height="1" fill="#000"/><rect x="9" y="19" width="1" height="1" fill="#000"/><rect x="9" y="20" width="1" height="1" fill="#000"/><rect x="9" y="21" width="1" height="1" fill="#000"/><rect x="9" y="22" width="1" height="1" fill="#000"/><rect x="10" y="0" width="1" height="1" fill="#000"/><rect x="10" y="2" width="1" height="1" fill="#000"/><rect x="10" y="3" width="1" height="1" fill="#000"/><rect x="10" y="4" width="1" height="1" fill="#000"/><rect x="10" y="7" width="1" height="1" fill="#000"/><rect x="10" y="8" width="1" height="1" fill="#000"/><rect x="10" y="9" width="1" height="1" fill="#000"/><rect x="10" y="10" width="1" height="1" fill="#000"/><rect x="10" y="13" width="1" height="1" fill="#000"/><rect x="10" y="14" width="1" height="1" fill="#000"/><rect x="10" y="15" width="1" height="1" fill="#000"/><rect x="10" y="16" width="1" height="1" fill="#000"/><rect x="10" y="19" width="1" height="1" fill="#000"/><rect x="10" y="22" width="1" height="1" fill="#000"/><rect x="10" y="23" width="1" height="1" fill="#000"/><rect x="11" y="1" width="1" height="1" fill="#000"/><rect x="11" y="4" width="1" height="1" fill="#000"/><rect x="11" y="7" width="1" height="1" fill="#000"/><rect x="11" y="8" width="1" height="1" fill="#000"/><rect x="11" y="9" width="1" height="1" fill="#000"/><rect x="11" y="12" width="1" height="1" fill="#000"/><rect x="11" y="15" width="1" height="1" fill="#000"/><rect x="11" y="17" width="1" height="1" fill="#000"/><rect x="12" y="0" width="1" height="1" fill="#000"/><rect x="12" y="2" width="1" height="1" fill="#000"/><rect x="12" y="3" width="1" height="1" fill="#000"/><rect x="12" y="5" width="1" height="1" fill="#000"/><rect x="12" y="6" width="1" height="1" fill="#000"/><rect x="12" y="7" width="1" height="1" fill="#000"/><rect x="12" y="9" width="1" height="1" fill="#000"/><rect x="12" y="10" width="1" height="1" fill="#000"/><rect x="12" y="12" width="1" height="1" fill="#000"/><rect x="12" y="19" width="1" height="1" fill="#000"/><rect x="12" y="23" width="1" height="1" fill="#000"/><rect x="13" y="1" width="1" height="1" fill="#000"/><rect x="13" y="2" width="1" height="1" fill="#000"/><rect x="13" y="5" width="1" height="1" fill="#000"/><rect x="13" y="6" width="1" height="1" fill="#000"/><rect x="13" y="7" width="1" height="1" fill="#000"/><rect x="13" y="10" width="1" height="1" fill="#000"/><rect x="13" y="11" width="1" height="1" fill="#000"/><rect x="13" y="12" width="1" height="1" fill="#000"/><rect x="13" y="13" width="1" height="1" fill="#000"/><rect x="13" y="14" width="1" height="1" fill="#000"/><rect x="13" y="15" width="1" height="1" fill="#000"/><rect x="13" y="18" width="1" height="1" fill="#000"/><rect x="13" y="20" width="1" height="1" fill="#000"/><rect x="14" y="3" width="1" height="1" fill="#000"/><rect x="14" y="4" width="1" height="1" fill="#000"/><rect x="14" y="8" width="1" height="1" fill="#000"/><rect x="14" y="10" width="1" height="1" fill="#000"/><rect x="14" y="11" width="1" height="1" fill="#000"/><rect x="14" y="12" width="1" height="1" fill="#000"/><rect x="14" y="14" width="1" height="1" fill="#000"/><rect x="14" y="15" width="1" height="1" fill="#000"/><rect x="14" y="18" width="1" height="1" fill="#000"/><rect x="14" y="20" width="1" height="1" fill="#000"/><rect x="14" y="23" width="1" height="1" fill="#000"/><rect x="14" y="24" width="1" height="1" fill="#000"/><rect x="15" y="0" width="1" height="1" fill="#000"/><rect x="15" y="2" width="1" height="1" fill="#000"/><rect x="15" y="3" width="1" height="1" fill="#000"/><rect x="15" y="4" width="1" height="1" fill="#000"/><rect x="15" y="5" width="1" height="1" fill="#000"/><rect x="15" y="7" width="1" height="1" fill="#000"/><rect x="15" y="18" width="1" height="1" fill="#000"/><rect x="15" y="22" width="1" height="1" fill="#000"/><rect x="15" y="23" width="1" height="1" fill="#000"/><rect x="16" y="3" width="1" height="1" fill="#000"/><rect x="16" y="4" width="1" height="1" fill="#000"/><rect x="16" y="5" width="1" height="1" fill="#000"/><rect x="16" y="6" width="1" height="1" fill="#000"/><rect x="16" y="10" width="1" height="1" fill="#000"/><rect x="16" y="12" width="1" height="1" fill="#000"/><rect x="16" y="13" width="1" height="1" fill="#000"/><rect x="16" y="15" width="1" height="1" fill="#000"/><rect x="16" y="16" width="1" height="1" fill="#000"/><rect x="16" y="18" width="1" height="1" fill="#000"/><rect x="16" y="19" width="1" height="1" fill="#000"/><rect x="16" y="22" width="1" height="1" fill="#000"/><rect x="16" y="23" width="1" height="1" fill="#000"/><rect x="16" y="24" width="1" height="1" fill="#000"/><rect x="17" y="1" width="1" height="1" fill="#000"/><rect x="17" y="4" width="1" height="1" fill="#000"/><rect x="17" y="6" width="1" height="1" fill="#000"/><rect x="17" y="7" width="1" height="1" fill="#000"/><rect x="17" y="9" width="1" height="1" fill="#000"/><rect x="17" y="12" width="1" height="1" fill="#000"/><rect x="17" y="14" width="1" height="1" fill="#000"/><rect x="17" y="17" width="1" height="1" fill="#000"/><rect x="17" y="21" width="1" height="1" fill="#000"/><rect x="18" y="1" width="1" height="1" fill="#000"/><rect x="18" y="3" width="1" height="1" fill="#000"/><rect x="18" y="7" width="1" height="1" fill="#000"/><rect x="18" y="10" width="1" height="1" fill="#000"/><rect x="18" y="13" width="1" height="1" fill="#000"/><rect x="18" y="15" width="1" height="1" fill="#000"/><rect x="18" y="16" width="1" height="1" fill="#000"/><rect x="18" y="22" width="1" height="1" fill="#000"/><rect x="18" y="23" width="1" height="1" fill="#000"/><rect x="18" y="24" width="1" height="1" fill="#000"/><rect x="19" y="4" width="1" height="1" fill="#000"/><rect x="19" y="5" width="1" height="1" fill="#000"/><rect x="19" y="6" width="1" height="1" fill="#000"/><rect x="19" y="8" width="1" height="1" fill="#000"/><rect x="19" y="10" width="1" height="1" fill="#000"/><rect x="19" y="12" width="1" height="1" fill="#000"/><rect x="19" y="13" width="1" height="1" fill="#000"/><rect x="19" y="14" width="1" height="1" fill="#000"/><rect x="19" y="17" width="1" height="1" fill="#000"/><rect x="19" y="19" width="1" height="1" fill="#000"/><rect x="19" y="20" width="1" height="1" fill="#000"/><rect x="19" y="21" width="1" height="1" fill="#000"/><rect x="19" y="22" width="1" height="1" fill="#000"/><rect x="20" y="0" width="1" height="1" fill="#000"/><rect x="20" y="1" width="1" height="1" fill="#000"/><rect x="20" y="2" width="1" height="1" fill="#000"/><rect x="20" y="7" width="1" height="1" fill="#000"/><rect x="20" y="8" width="1" height="1" fill="#000"/><rect x="20" y="9" width="1" height="1" fill="#000"/><rect x="20" y="12" width="1" height="1" fill="#000"/><rect x="20" y="13" width="1" height="1" fill="#000"/><rect x="20" y="15" width="1" height="1" fill="#000"/><rect x="20" y="19" width="1" height="1" fill="#000"/><rect x="21" y="0" width="1" height="1" fill="#000"/><rect x="21" y="5" width="1" height="1" fill="#000"/><rect x="21" y="11" width="1" height="1" fill="#000"/><rect x="21" y="13" width="1" height="1" fill="#000"/><rect x="21" y="16" width="1" height="1" fill="#000"/><rect x="21" y="20" width="1" height="1" fill="#000"/><rect x="21" y="23" width="1" height="1" fill="#000"/><rect x="21" y="24" width="1" height="1" fill="#000"/><rect x="22" y="0" width="1" height="1" fill="#000"/><rect x="22" y="1" width="1" height="1" fill="#000"/><rect x="22" y="4" width="1" height="1" fill="#000"/><rect x="22" y="7" width="1" height="1" fill="#000"/><rect x="22" y="13" width="1" height="1" fill="#000"/><rect x="22" y="17" width="1" height="1" fill="#000"/><rect x="22" y="20" width="1" height="1" fill="#000"/><rect x="22" y="21" width="1" height="1" fill="#000"/><rect x="22" y="22" width="1" height="1" fill="#000"/><rect x="22" y="23" width="1" height="1" fill="#000"/><rect x="22" y="24" width="1" height="1" fill="#000"/><rect x="23" y="3" width="1" height="1" fill="#000"/><rect x="23" y="5" width="1" height="1" fill="#000"/><rect x="23" y="8" width="1" height="1" fill="#000"/><rect x="23" y="9" width="1" height="1" fill="#000"/><rect x="23" y="12" width="1" height="1" fill="#000"/><rect x="23" y="13" width="1" height="1" fill="#000"/><rect x="23" y="16" width="1" height="1" fill="#000"/><rect x="23" y="17" width="1" height="1" fill="#000"/><rect x="23" y="18" width="1" height="1" fill="#000"/><rect x="23" y="20" width="1" height="1" fill="#000"/><rect x="23" y="22" width="1" height="1" fill="#000"/><rect x="23" y="23" width="1" height="1" fill="#000"/><rect x="23" y="24" width="1" height="1" fill="#000"/><rect x="24" y="0" width="1" height="1" fill="#000"/><rect x="24" y="1" width="1" height="1" fill="#000"/><rect x="24" y="2" width="1" height="1" fill="#000"/><rect x="24" y="3" width="1" height="1" fill="#000"/><rect x="24" y="4" width="1" height="1" fill="#000"/><rect x="24" y="6" width="1" height="1" fill="#000"/><rect x="24" y="7" width="1" height="1" fill="#000"/><rect x="24" y="8" width="1" height="1" fill="#000"/><rect x="24" y="9" width="1" height="1" fill="#000"/><rect x="24" y="11" width="1" height="1" fill="#000"/><rect x="24" y="12" width="1" height="1" fill="#000"/><rect x="24" y="13" width="1" height="1" fill="#000"/><rect x="24" y="14" width="1" height="1" fill="#000"/><rect x="24" y="16" width="1" height="1" fill="#000"/><rect x="24" y="17" width="1" height="1" fill="#000"/><rect x="24" y="19" width="1" height="1" fill="#000"/><rect x="24" y="21" width="1" height="1" fill="#000"/><rect x="24" y="22" width="1" height="1" fill="#000"/><rect x="24" y="23" width="1" height="1" fill="#000"/></svg>', 'secret': 'SEGREDOTESTE', 'uri': 'otpauth://totp/x'}})
        if path == '/auth/v1/factors/f1/challenge': return J({'id': 'c1', 'type': 'totp', 'expires_at': int(time.time()) + 300})
        if path == '/auth/v1/factors/f1/verify':
            if body.get('code') != self.totp: return J({'code': 'mfa_verification_failed', 'msg': 'Invalid TOTP code entered', 'error_code': 'mfa_verification_failed'}, 422)
            self.mfa = True; self.mfa_pending = False
            return J({'access_token': self.token2, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'rt2', 'user': self.user()})
        if path == '/auth/v1/factors/f1' and req.method == 'DELETE':
            self.mfa = False; self.mfa_pending = False; return J({'id': 'f1'})
        if path == '/auth/v1/recover': return J({})
        return J({'message': 'mock: sem rota ' + req.method + ' ' + path}, 404)

def attach(ctx, mock):
    ctx.route(lambda url: 'supabase.co' in url, mock.handle)
    ctx.route(lambda url: 'cdn.jsdelivr.net/npm/@supabase' in url, lambda r: r.fulfill(path='/tmp/sbjs/node_modules/@supabase/supabase-js/dist/umd/supabase.js', content_type='application/javascript', headers={'Access-Control-Allow-Origin': '*'}))
