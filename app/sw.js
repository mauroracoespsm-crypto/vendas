// Guarda o app no aparelho para abrir mesmo sem internet.
// Sempre tenta a versão nova primeiro; sem internet, usa a cópia guardada.
const CACHE = 'mauro-sistema-v55';
const FILES = ['./', 'index.html', 'pdv.html', 'entregas.html', 'manifest.webmanifest',
  'pdv-nuvem.js', 'boletos.js', 'produtos.js', 'anim.js', 'revisao.js', 'contagem.js', 'qrcode.js', 'itau-cert.js', 'pix.js', 'impressao.js', 'whats-venda.js', 'pdv-entrega.js', 'abrir-saco.js', 'entregas-venda.js', 'pdv-tema.css', 'entregas-tema.css', 'logo.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('mauro-sistema-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL('./', location).pathname)) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, {ignoreSearch: true}).then(r => r || caches.match('index.html')))
  );
});
