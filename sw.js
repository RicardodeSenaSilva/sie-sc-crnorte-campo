// Service worker: guarda a tela do app para abrir sem sinal.
const VERSAO = 'sie-crnorte-v21';
const CASCA = ['./', 'index.html', 'app.css', 'app.js', 'config.js', 'rdo/placas.js', 'rdo/folha.js', 'rdo/rdo.js', 'rdo/rdo.css', 'manifest.webmanifest', 'logo.png', 'sie.png', 'icone-192.png', 'icone-512.png', 'icone-mask-192.png', 'icone-mask-512.png',
  'lib/leaflet.js', 'lib/leaflet.css', 'lib/exifr.lite.js', 'lib/fontes/raleway-latin-700-normal.woff2', 'lib/fontes/raleway-latin-800-normal.woff2',
  'dados/exemplo.json', 'dados/exemplo_retro.json', 'dados/rodovias.json', 'dados/km.json'];
// cache: 'reload' = baixa cada arquivo direto do servidor (sem pegar cópia velha do navegador)
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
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

// ---------- envio em segundo plano (Background Sync) ----------
// O Android dispara 'sync' quando a rede volta, mesmo com o app fechado. Se o app estiver aberto, ele mesmo envia.
// Os dados ficam no IndexedDB do app; nada é apagado aqui, só marcado como enviado.
self.addEventListener('sync', e => { if (e.tag === 'enviar') e.waitUntil(envioFundo()); });
function idb() { return new Promise((ok, erro) => { const r = indexedDB.open('campo-ct071'); r.onsuccess = () => { const d = r.result; d.onversionchange = () => d.close(); ok(d); }; r.onerror = () => erro(r.error); }); }
function lerTodos(d, st) { return new Promise((ok, erro) => { if (!d.objectStoreNames.contains(st)) return ok([]); const q = d.transaction(st).objectStore(st).getAll(); q.onsuccess = () => ok(q.result); q.onerror = () => erro(q.error); }); }
function gravar(d, st, v) { return new Promise((ok, erro) => { const t = d.transaction(st, 'readwrite'); t.objectStore(st).put(v); t.oncomplete = ok; t.onerror = () => erro(t.error); }); }
async function b64(blob) { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
async function envioFundo() {
  const abertos = await self.clients.matchAll({ type: 'window' });
  if (abertos.length) { abertos.forEach(c => c.postMessage('enviar')); return; }
  const d = await idb();
  const cfg = (await lerTodos(d, 'cfg')).find(c => c.k === 'envio');
  if (!cfg || !cfg.api) { d.close(); return; }
  const post = async corpo => { const r = await fetch(cfg.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...corpo, token: cfg.token }) }); return r.json(); };
  let falhou = false;
  const marca = async (st, x, j) => { if (j.ok) { x.enviado = new Date().toISOString(); x.erro = ''; } else { x.erro = j.erro || 'recusado'; if (j.erro === 'sessao') throw new Error('sessao'); } await gravar(d, st, x); };
  try {
    // RDO: só o que é de quem está logado, na ordem em que foi feito; recusado ou sem resposta segura os próximos do mesmo RDO
    const meu = x => x.por === cfg.nome, evs = (await lerTodos(d, 'rdoev')).sort((a, b) => a.criado.localeCompare(b.criado)), preso = new Set();
    for (const e of evs.filter(e => !e.enviado && meu(e))) {
      if (e.recusa || preso.has(e.rdo)) { preso.add(e.rdo); continue; }
      const j = await post({ acao: 'rdo', id: e.id, rdo: e.rdo, op: e.op, feito: e.criado, ...e.corpo }); if (!j.ok) preso.add(e.rdo); await marca('rdoev', e, j);
    }
    for (const p of (await lerTodos(d, 'rdofoto')).filter(p => p.pronto && !p.enviado && meu(p))) {
      if (evs.some(e => e.rdo === p.rdo && e.op === 'novo' && !e.enviado)) continue;
      await marca('rdofoto', p, await post({ acao: 'rdo_foto', id: p.id, rdo: p.rdo, folha: p.folha, origem: p.origem, data_foto: p.data, alertas: p.alertas, imagem: await b64(p.blob) }));
    }
    for (const x of (await lerTodos(d, 'extras')).filter(x => !x.enviado)) { const { enviado, erro, ...c } = x; await marca('extras', x, await post({ ...c, acao: 'ponto_extra' })); }
    for (const m of (await lerTodos(d, 'retro')).filter(m => !m.enviado)) { const { enviado, erro, ...c } = m; await marca('retro', m, await post({ ...c, acao: 'retro' })); }
    for (const x of (await lerTodos(d, 'pluv')).filter(x => !x.enviado).sort((a, b) => a.criado.localeCompare(b.criado)))
      await marca('pluv', x, await post({ acao: 'pluv', id: x.id, data: x.data, rodovia: x.rodovia, km_ini: x.km_ini, km_fim: x.km_fim, turno: x.turno, condicao: x.condicao, mm: x.mm, obs: x.obs, canal: 'APP' }));
    for (const x of (await lerTodos(d, 'esp')).filter(x => !x.enviado))
      await marca('esp', x, await post({ acao: 'esp', id: x.id, cod: x.cod, cor: x.cor, elemento: x.elem || '', local: x.loc || '', espessura: x.esp || '', lat: x.lat, lon: x.lon, precisao: x.acc, data_foto: x.data, origem: x.origem, rodovia: x.rod, km: x.km, os: x.os, obs: x.obs, alertas: x.alertas, imagem: await b64(x.blob), canal: 'APP' }));
    const reg = Object.fromEntries((await lerTodos(d, 'reg')).map(r => [r.ponto, r]));
    for (const f of (await lerTodos(d, 'fotos')).filter(f => !f.enviado)) {
      const imagem = await b64(f.blob), rg = reg[f.ponto] || {};
      const corpo = f.tipo === 'retro'
        ? { acao: 'foto_retro', id: f.id, estacao: f.ponto, mk: f.mk, marca: f.rotulo, aval: f.aval, origem: f.origem, data_foto: f.data, lat: f.lat, lon: f.lon, precisao: f.acc, alertas: f.alertas, os: f.os, rodovia: f.rod, km: f.km, imagem }
        : { acao: 'foto', id: f.id, ponto: f.ponto, slot: f.slot, rotulo: f.rotulo, origem: f.origem, data_foto: f.data, lat: f.lat, lon: f.lon, precisao: f.acc, alertas: f.alertas, os: f.os, rodovia: f.rod, km: f.km, servico: f.serv, qtd_exec: rg.qtd || '', obs: rg.obs || '', imagem };
      const j = await post(corpo); if (j.ok) f.url = j.url || '';
      await marca('fotos', f, j);
    }
  } catch (err) { falhou = true; }
  d.close();
  if (falhou) throw new Error('tentar de novo'); // o Android agenda nova tentativa
}
