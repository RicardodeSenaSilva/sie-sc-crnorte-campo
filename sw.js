// Service worker: guarda a tela do app para abrir sem sinal.
const VERSAO = 'campo-ct071-v5';
const CASCA = ['./', 'index.html', 'app.css', 'app.js', 'config.js', 'manifest.webmanifest', 'logo.png', 'sie.png', 'icone-192.png', 'icone-512.png',
  'lib/leaflet.js', 'lib/leaflet.css', 'lib/exifr.lite.js', 'lib/fontes/raleway-latin-700-normal.woff2', 'lib/fontes/raleway-latin-800-normal.woff2',
  'dados/exemplo.json', 'dados/exemplo_retro.json', 'dados/rodovias.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API e mapas de fundo vão direto para a rede
  if (u.pathname.includes('/dados/')) { // dados: tenta a rede primeiro para pegar OS novas
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSAO).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
