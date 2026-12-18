# Certificado do Itaú pelo PDV (app/itau-cert.js + assistente em app/pix.js). Servidor de mentira; precisa do openssl.
# Confere: CSR válido (assinatura, CN = Client ID, OU/L/ST/C) e chave que casa com o CSR; abrir o e-mail "Credenciais Itaú"
# (RSA PKCS#1 + AES-CBC IV zero, chave PKCS#8 e PKCS#1, AES-128 e 256); par de chaves baixado; assistente manda ao servidor.
# Requer: pip install playwright. Uso: python3 tests/itau_cert_test.py [pasta_dos_prints]
import sys, os, json, mimetypes, subprocess, tempfile, base64
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/itau_cert'; os.makedirs(OUT, exist_ok=True)
TMP = tempfile.mkdtemp()
def sh(*a, inp=None): return subprocess.run(a, input=inp, capture_output=True, check=True).stdout
CID, TOK = 'a1b2c3d4-1111-2222-3333-444455556666', 'eyJhbGciOiJSUzI1NiJ9.tokenTemporarioDeTeste.assinatura'
priv8, pub = os.path.join(TMP, 'private.pem'), os.path.join(TMP, 'public.pem')
sh('openssl', 'genpkey', '-out', priv8, '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048'); sh('openssl', 'rsa', '-in', priv8, '-pubout', '-out', pub)
priv1 = os.path.join(TMP, 'private1.pem'); sh('openssl', 'rsa', '-in', priv8, '-traditional', '-out', priv1)
def cifra(bits):
    k = os.urandom(bits); ses = base64.b64encode(sh('openssl', 'pkeyutl', '-encrypt', '-pubin', '-inkey', pub, '-pkeyopt', 'rsa_padding_mode:pkcs1', inp=k)).decode()
    c = 'aes-256-cbc' if bits == 32 else 'aes-128-cbc'
    e = lambda t: sh('openssl', 'enc', '-' + c, '-K', k.hex(), '-iv', '0' * 32, '-base64', '-A', inp=t.encode()).decode()
    return {'clientId': e(CID), 'token': e(TOK), 'sessao': ses}
def route(r):
    from urllib.parse import urlparse
    p = urlparse(r.request.url).path.lstrip('/') or 'index.html'; f = os.path.join(ROOT, p)
    if os.path.isdir(f): f = os.path.join(f, 'index.html')
    if not os.path.exists(f): return r.fulfill(status=404, body='')
    r.fulfill(status=200, body=open(f, 'rb').read(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
pedidos = []
def fn(r):
    if r.request.method == 'OPTIONS': return r.fulfill(status=200, body='ok')
    b = json.loads(r.request.post_data or '{}'); a = b.get('action')
    J = lambda o: r.fulfill(status=200, content_type='application/json', body=json.dumps(o))
    vazio = {'client_id': False, 'client_secret': False, 'cert': False, 'key': False, 'chave': None, 'ligado': False}
    if a == 'status': return J(vazio)
    if a == 'pdv_status': return J({'ligado': False})
    if a == 'gerar_cert':
        pedidos.append(b)
        if b['token'] == 'vencido': return J({'ok': False, 'msg': 'O Itaú recusou o token temporário. Ele vale 7 dias e só uma vez: se venceu ou já foi usado, peça outro ao gerente.'})
        return J({**vazio, 'client_id': True, 'client_secret': True, 'cert': True, 'key': True, 'chave': b.get('chave'), 'ok': True, 'msg': 'Certificado gerado e guardado. Agora toque em "Testar e ligar".'})
    J({'error': 'acao'})
ok = True
def check(c, t):
    global ok; print(('OK   ' if c else 'FALHA ') + t); ok &= bool(c)
SIZES = {'pc': dict(viewport={'width': 1366, 'height': 768}), 'tablet': dict(viewport={'width': 1280, 'height': 800}, has_touch=True), 'celular': dict(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
    for nome, o in SIZES.items():
        pedidos.clear()
        ctx = b.new_context(accept_downloads=True, device_scale_factor=2 if len(sys.argv) > 1 else 1, **o)
        ctx.route('https://loja.test/**', route); ctx.route('https://enjzzwhjvgxiihmteuyu.supabase.co/functions/v1/pix', fn)
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('https://loja.test/app/index.html'); pg.wait_for_timeout(2500)
        fr = [f for f in pg.frames if f.url.endswith('pdv.html')][0]
        fr.evaluate("()=>{window.mauroNuvemToken=async()=>'tok-dono'; abrirCaixa(45); showTab('cfg');}"); pg.wait_for_timeout(300)
        if nome == 'pc':
            # 1) CSR conferido pelo openssl
            r = fr.evaluate("()=>mauroItauCert.gerarCSR({clientId:'%s', ou:'Mauro Rações', cidade:'Campina Grande', uf:'PB'})" % CID)
            csr, key = os.path.join(TMP, 'c.csr'), os.path.join(TMP, 'c.key'); open(csr, 'w').write(r['csr']); open(key, 'w').write(r['key'])
            v = subprocess.run(['openssl', 'req', '-in', csr, '-noout', '-verify', '-subject', '-text'], capture_output=True, text=True)
            check(v.returncode == 0 and 'verify OK' in (v.stdout + v.stderr), 'CSR com assinatura válida')
            check(('CN=' + CID) in v.stdout.replace(' = ', '=') and 'OU=MAURO RACOES' in v.stdout.replace(' = ', '=') and 'L=CAMPINA GRANDE' in v.stdout.replace(' = ', '=') and 'ST=PB' in v.stdout.replace(' = ', '=') and 'C=BR' in v.stdout.replace(' = ', '='), 'CSR com CN/OU/L/ST/C certos: ' + v.stdout.splitlines()[0])
            check('sha512WithRSAEncryption' in v.stdout and '2048 bit' in v.stdout, 'CSR SHA-512 e RSA 2048')
            m1 = sh('openssl', 'req', '-in', csr, '-noout', '-modulus'); m2 = sh('openssl', 'rsa', '-in', key, '-noout', '-modulus')
            check(m1 == m2, 'chave privada casa com o CSR')
            # 2) abrir o e-mail
            for bits in (32, 16):
                for pk in (priv8, priv1):
                    d = cifra(bits); d['privada'] = open(pk).read()
                    r = fr.evaluate("d=>mauroItauCert.decifrar(d)", d)
                    check(r == {'clientId': CID, 'token': TOK}, 'decifra AES-%d com %s' % (bits * 8, os.path.basename(pk)))
            outra = os.path.join(TMP, 'outra.pem'); sh('openssl', 'genpkey', '-out', outra, '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048')
            d = cifra(32); d['privada'] = open(outra).read()
            msg = fr.evaluate("d=>mauroItauCert.decifrar(d).then(()=>'abriu',e=>e.msg)", d)
            check(msg and 'não abriu' in msg, 'chave errada dá aviso claro: ' + str(msg))
            # 3) par de chaves do navegador funciona com o openssl
            par = fr.evaluate("()=>mauroItauCert.gerarPar()")
            pp, pu = os.path.join(TMP, 'np.pem'), os.path.join(TMP, 'nu.pem'); open(pp, 'w').write(par['privada']); open(pu, 'w').write(par['publica'])
            check(sh('openssl', 'rsa', '-in', pp, '-noout', '-modulus') == sh('openssl', 'rsa', '-pubin', '-in', pu, '-noout', '-modulus'), 'par gerado: public.pem casa com private.pem')
        # 4) assistente na tela
        fr.click('#pxCfgItau'); fr.wait_for_selector('.pxwiz'); pg.wait_for_timeout(200)
        if nome == 'pc': pg.screenshot(path=f'{OUT}/1-chaves-com-botao-{nome}.png')
        fr.click('.pxwiz'); fr.wait_for_selector('.pxopts'); pg.wait_for_timeout(200); pg.screenshot(path=f'{OUT}/2-o-que-recebeu-{nome}.png')
        if nome == 'pc':
            fr.click('[data-w=nada]'); fr.wait_for_selector('.pxpassos')
            with pg.expect_download() as dl: fr.click('.pxok')
            check(dl.value.suggested_filename in ('private.pem', 'public.pem'), 'baixou ' + dl.value.suggested_filename)
            pg.wait_for_timeout(800); pg.screenshot(path=f'{OUT}/3-chave-publica-{nome}.png'); fr.click('.pxvolta'); fr.wait_for_selector('.pxopts')
        fr.click('[data-w=cifrado]'); fr.wait_for_selector('#wzC')
        d = cifra(32); fr.fill('#wzC', d['clientId']); fr.fill('#wzT', d['token']); fr.fill('#wzS', d['sessao'])
        fr.set_input_files('#wzP', priv8); pg.wait_for_timeout(200); pg.screenshot(path=f'{OUT}/4-abrir-email-{nome}.png')
        fr.click('.pxok'); fr.wait_for_selector('#wzId'); pg.wait_for_timeout(200)
        check(fr.input_value('#wzId') == CID and fr.input_value('#wzTk') == TOK, nome + ': e-mail aberto preenche Client ID e token')
        pg.screenshot(path=f'{OUT}/5-gerar-{nome}.png')
        fr.fill('#wzTk', 'vencido'); fr.click('.pxok'); fr.wait_for_selector('text=recusou o token'); check(True, nome + ': token vencido avisa')
        fr.fill('#wzTk', TOK); fr.click('.pxok'); fr.wait_for_selector('text=Certificado gerado e guardado'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/6-certificado-guardado-{nome}.png')
        g = pedidos[-1]
        check(g['client_id'] == CID and g['token'] == TOK and g['chave'] == '46731696000127' and g['csr'].startswith('-----BEGIN CERTIFICATE REQUEST-----') and g['key'].startswith('-----BEGIN PRIVATE KEY-----'), nome + ': servidor recebe CSR, chave, Client ID e token')
        check(fr.evaluate("()=>!JSON.stringify(localStorage).includes('%s')" % TOK), nome + ': token não fica no aparelho')
        check(not errs, nome + ': sem erros ' + str(errs)); ctx.close()
    b.close()
print('TUDO OK' if ok else 'FALHOU')
