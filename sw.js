// Service worker: guarda a tela do app para abrir sem sinal.
const VERSAO = 'sie-crnorte-v7';
const CASCA = ['./', 'index.html', 'app.css', 'app.js', 'config.js', 'manifest.webmanifest', 'logo.png', 'sie.png', 'icone-192.png', 'icone-512.png', 'icone-mask-192.png', 'icone-mask-512.png',
  'lib/leaflet.js', 'lib/leaflet.css', 'lib/exifr.lite.js', 'lib/fontes/raleway-latin-700-normal.woff2', 'lib/fontes/raleway-latin-800-normal.woff2',
  'dados/exemplo.json', 'dados/exemplo_retro.json', 'dados/rodovias.json', 'dados/km.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA)).then(() => self.skipWaiting())));
// Ao ativar uma versão nova: apaga só a cópia antiga da TELA do app (fotos, medições e pontos ficam no IndexedDB e não são tocados)
// e recarrega a janela aberta para o usuário já ver a versão nova neste acesso.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(async ks => {
  const velhas = ks.filter(k => k !== VERSAO);
  await Promise.all(velhas.map(k => caches.delete(k)));
  await self.clients.claim();
  if (velhas.length) (await self.clients.matchAll({ type: 'window' })).forEach(c => c.navigate(c.url).catch(() => {}));
})));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API e mapas de fundo vão direto para a rede
  if (u.pathname.includes('/dados/')) { // dados: tenta a rede primeiro para pegar OS novas
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSAO).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
