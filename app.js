// App de campo CT 071 (Sinasc) – registro fotográfico offline.
// Os pontos das OS vêm do servidor, só com login (cópia local para uso sem sinal); no modo demonstração, dados/exemplo.json (fictício); as fotos ficam no celular (IndexedDB)
// até serem enviadas ao Apps Script configurado em config.js.
{
const CFG = window.CFG || {};
// Endereço do servidor: não fica no repositório público. Vem no link de instalação (#s=...) e fica guardado só neste celular.
{
  const m = location.hash.match(/(?:^#|&)s=([A-Za-z0-9_-]{20,120})/);
  try {
    if (m) { localStorage.setItem('api_id', m[1]); history.replaceState(null, '', location.pathname); }
    const id = localStorage.getItem('api_id');
    if (!CFG.API_URL && id) CFG.API_URL = 'https://script.google.com/macros/s/' + id + '/exec';
  } catch (e) {}
}
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const VERSAO_APP = '16 (21/12)'; // mudar junto com VERSAO do sw.js
const tela = $('#tela');
const ICO = {
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  gal: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/></svg>'
};
const ST = { sem: { t: 'Sem fotos', c: '#B83832' }, antes: { t: 'ANTES feito', c: '#F6882A' }, ok: { t: 'Executado', c: '#2E7D32' } };

// Fotos de cada layout, na ordem dos relatórios PROSEG
function slotsDe(layout) {
  if (/Vertical/.test(layout)) return [['A1', 'ANTES'], ['D1', 'DEPOIS frente'], ['D2', 'DEPOIS verso']];
  if (/Longitudinal/.test(layout)) return [['A1', 'ANTES 1'], ['D1', 'DEPOIS 1'], ['A2', 'ANTES 2'], ['D2', 'DEPOIS 2']];
  return [['A1', 'ANTES'], ['D1', 'DEPOIS']];
}

// ---------- banco local (IndexedDB) ----------
let db;
function abrirDB() {
  return new Promise((ok, erro) => {
    const r = indexedDB.open('campo-ct071', 4);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('fotos')) { const f = d.createObjectStore('fotos', { keyPath: 'id' }); f.createIndex('ponto', 'ponto'); }
      if (!d.objectStoreNames.contains('reg')) d.createObjectStore('reg', { keyPath: 'ponto' });
      if (!d.objectStoreNames.contains('retro')) d.createObjectStore('retro', { keyPath: 'id' }); // medições de retrorrefletividade
      if (!d.objectStoreNames.contains('extras')) d.createObjectStore('extras', { keyPath: 'id' }); // pontos criados no campo (com ou sem OS)
      if (!d.objectStoreNames.contains('cfg')) d.createObjectStore('cfg', { keyPath: 'k' }); // endereço e token para o envio em segundo plano
    };
    r.onsuccess = () => { db = r.result; ok(); };
    r.onerror = () => erro(r.error);
  });
}
const tx = (st, modo, fn) => new Promise((ok, erro) => {
  const t = db.transaction(st, modo); const s = t.objectStore(st); const res = fn(s);
  t.oncomplete = () => ok(res && res.result !== undefined ? res.result : res); t.onerror = () => erro(t.error);
});
const salvar = (st, v) => tx(st, 'readwrite', s => s.put(v));
const pegar = (st, k) => tx(st, 'readonly', s => s.get(k));
const todos = st => tx(st, 'readonly', s => s.getAll());

// ---------- estado ----------
let DADOS = null, FOTOS = [], REG = {}, USU = null, aba = 'pontos', abertos = new Set();
let RETRO = null, MED = [], EXTRAS = []; // estações de retro (perfil Retro), medições e pontos adicionais guardados no celular
const tem = p => !!USU && (USU.perfis || ['campo']).includes(p);
try { USU = JSON.parse(localStorage.getItem('usu') || 'null'); abertos = new Set(JSON.parse(localStorage.getItem('abertos') || '[]')); } catch (e) {}
const LAYOUTS = [['Sinalização Vertical', 'Placa (vertical)'], ['Horizontal Inscrições / Áreas Especiais', 'Seta, legenda, zebrado (inscrições)'],
  ['Horizontal Longitudinal', 'Pintura longitudinal'], ['Horizontal Longitudinal Tachas', 'Tachas / tachões'], ['Dispositivos Auxiliares Cilindros', 'Cilindros e balizadores'],
  ['Dispositivos de Segurança', 'Defensa, terminal, atenuador']];
const COR_EXTRA = '#7B1FA2';
const itemExtra = x => ({ id: x.id, rod: x.rod, desc: x.desc, ki: x.km, kf: x.km, serv: x.serv, layout: x.layout, cor: COR_EXTRA, qtd: x.os ? 'OS ' + x.os : 'Sem OS', mat: x.mat || '', g: [] });
const pontoExtra = x => ({ id: x.id, km: fmtKm(x.km), lat: x.lat, lon: x.lon, tr: x.trecho || '', it: itemExtra(x), os: { id: x.os || 'SEM OS', data: '' }, extra: x });
// pontos adicionais: os deste celular + os que o servidor já recebeu de toda a equipe (o deste celular prevalece)
function todosExtras() {
  const m = new Map(((DADOS && DADOS.extras) || []).map(x => [x.id, { ...x, enviado: x.enviado || 'servidor' }]));
  EXTRAS.forEach(x => m.set(x.id, x));
  return [...m.values()].sort((a, b) => String(a.criado).localeCompare(String(b.criado)));
}
const pontos = () => DADOS.os.flatMap(o => o.itens.flatMap(it => it.pts.map(p => ({ ...p, it, os: o })))).concat(todosExtras().map(pontoExtra));
const MINI = new Map(); // miniaturas das fotos da equipe (baixadas uma vez por sessão, ~10 KB cada)
function miniEquipe(arq) {
  if (MINI.has(arq)) return MINI.get(arq);
  MINI.set(arq, '');
  if (!CFG.API_URL || !USU || !navigator.onLine) { MINI.delete(arq); return ''; }
  fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'miniatura', token: USU.token, arq }) })
    .then(r => r.json()).then(j => { if (!j.ok) { MINI.delete(arq); return; } MINI.set(arq, `data:${j.tipo};base64,${j.b64}`); if (pontoAberto && aba === 'pontos' && !tela.querySelector('input:focus,textarea:focus')) desenhar(); })
    .catch(() => MINI.delete(arq));
  return '';
}
// Ver a foto inteira: a do celular sai do próprio aparelho; a da equipe vem do servidor (original)
function verFoto(titulo, url, arq) {
  const v = $('#visor'), im = $('#vis-img'), msg = $('#vis-msg');
  v.hidden = false; $('#vis-t').textContent = titulo; msg.textContent = ''; im.removeAttribute('src');
  if (url) { im.src = url; }
  if (!arq) return;
  if (!CFG.API_URL || !USU || !navigator.onLine) { msg.textContent = url ? '' : 'Sem internet: a foto aparece quando o sinal voltar.'; return; }
  if (!url) msg.textContent = 'Baixando a foto…';
  const pedido = verFoto.n = (verFoto.n || 0) + 1;
  fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'miniatura', token: USU.token, arq, grande: 1 }) })
    .then(r => r.json()).then(j => { if (pedido !== verFoto.n || v.hidden) return; if (!j.ok) { msg.textContent = url ? '' : 'Não foi possível abrir a foto agora.'; return; } im.src = `data:${j.tipo};base64,${j.b64}`; msg.textContent = ''; })
    .catch(() => { if (pedido === verFoto.n && !url) msg.textContent = 'Não foi possível abrir a foto agora.'; });
}
function fechaVisor() { $('#visor').hidden = true; $('#vis-img').removeAttribute('src'); verFoto.n = (verFoto.n || 0) + 1; }
$('#vis-x').onclick = fechaVisor;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#visor').hidden) fechaVisor(); });
window.addEventListener('popstate', () => { if (!$('#visor').hidden) fechaVisor(); });
const equipe = pid => ((DADOS && DADOS.feitos) || {})[pid] || {}; // fotos que a equipe já mandou para o servidor
function situacao(pid, layout) {
  const fs = FOTOS.filter(f => f.ponto === pid), eq = Object.keys(equipe(pid));
  const temA = fs.some(f => f.slot[0] === 'A') || eq.some(k => k[0] === 'A'), temD = fs.some(f => f.slot[0] === 'D') || eq.some(k => k[0] === 'D');
  return temA && temD ? 'ok' : temA ? 'antes' : 'sem';
}
async function recarregar() { FOTOS = await todos('fotos'); REG = Object.fromEntries((await todos('reg')).map(r => [r.ponto, r])); MED = await todos('retro'); EXTRAS = await todos('extras'); contarFila(); }

// ---------- utilidades ----------
function aviso(txt, ms = 4000) { const a = $('#aviso'); a.textContent = txt; a.hidden = false; clearTimeout(aviso.t); aviso.t = setTimeout(() => a.hidden = true, ms); }
const dist = (a, b, c, d) => { const R = 6371000, r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.round(Math.sqrt(x * x + y * y) * R); };
const fmtData = d => d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const fmtKm = k => { const i = Math.floor(k), m = Math.round((k - i) * 1000); return i + '+' + String(m).padStart(3, '0'); };
const coord = v => v == null ? '—' : v.toFixed(6).replace('.', ',');
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
function gps() {
  return new Promise(ok => {
    if (!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy) }), () => ok(null), { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
  });
}
async function reduzir(arq) {
  const bmp = await createImageBitmap(arq, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) return arq;
  const k = Math.min(1, (CFG.LADO_MAX_PX || 1600) / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(b => ok(b || arq), 'image/jpeg', CFG.QUALIDADE || 0.8));
}

// ---------- rede e fila ----------
function rede() {
  const on = navigator.onLine, b = $('#rede');
  b.textContent = on ? 'Com sinal' : 'Sem sinal'; b.classList.toggle('off', !on);
}
function contarFila() {
  const pend = [...FOTOS.filter(f => !f.enviado).map(f => f.data), ...MED.filter(m => !m.enviado).map(m => m.data), ...EXTRAS.filter(x => !x.enviado).map(x => x.criado)];
  const n = pend.length, i = $('#fila');
  i.hidden = !n; i.textContent = n;
  // aviso forte: algo esperando envio há mais de 2 horas
  const velho = pend.filter(Boolean).sort()[0], b = $('#pend');
  const h = velho ? (Date.now() - Date.parse(velho)) / 36e5 : 0;
  if (b) { b.hidden = !(n && h >= 2); b.textContent = `${n} item(ns) ainda não enviados (o mais antigo há ${h >= 24 ? Math.floor(h / 24) + ' dia(s)' : Math.floor(h) + ' h'}). Procure sinal e abra o app; não limpe os dados do Chrome.`; }
  if (n) pedirSync();
}
// Envio em segundo plano: o Android acorda o app quando a rede voltar, mesmo com ele fechado
function pedirSync() { if (!CFG.API_URL || !('serviceWorker' in navigator)) return; navigator.serviceWorker.ready.then(r => r.sync && r.sync.register('enviar')).catch(() => {}); }
function guardarCfgEnvio() { if (db && USU && CFG.API_URL) salvar('cfg', { k: 'envio', api: CFG.API_URL, token: USU.token || '', nome: USU.nome }).catch(() => {}); }
let ultimaAtualizacao = 0;
async function atualizarPontos() { // OS novas (lista completa) no máximo a cada 5 min; fotos e pontos da equipe a cada 30 s
  if (!USU || !CFG.API_URL || !navigator.onLine || !(tem('campo') || tem('retro'))) return;
  if (Date.now() - ultimaAtualizacao > 300000) { ultimaAtualizacao = Date.now(); const ok = (!tem('campo') || await carregarPontos()) && await carregarRetro(); if (ok) redesenharEquipe(); return; }
  try {
    const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'feitos', token: USU.token }) });
    const j = await r.json();
    if (j.erro === 'sessao') return sessaoVencida();
    if (!j.ok) return;
    let mudou = false;
    if (DADOS && j.feitos) {
      const antes = JSON.stringify([DADOS.feitos, DADOS.extras]);
      DADOS.feitos = j.feitos; DADOS.extras = j.extras || [];
      if (JSON.stringify([DADOS.feitos, DADOS.extras]) !== antes) { mudou = true; try { localStorage.setItem('pontos', JSON.stringify(DADOS)); } catch (e) {} }
    }
    if (RETRO && j.retro && JSON.stringify(j.retro) !== JSON.stringify(RETRO.feitos || {})) { RETRO.feitos = j.retro; mudou = true; try { localStorage.setItem('retro', JSON.stringify(RETRO)); } catch (e) {} }
    if (mudou) redesenharEquipe();
  } catch (e) { /* sem sinal: tenta de novo na próxima */ }
}
function redesenharEquipe() { // não redesenha a tela de quem está tirando foto ou digitando
  if (novoPonto) return;
  if (aba === 'retro') { if (!estAberta) desenhar(); return; } // na estação aberta não redesenha: pode ter leitura sendo digitada
  if (aba === 'pontos' && !pontoAberto) return desenhar();
  if (aba === 'pontos' && pontoAberto && !tela.querySelector('input:focus,textarea:focus')) return desenhar();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { enviar(); atualizarPontos(); } });
setInterval(() => { if (document.visibilityState === 'visible') atualizarPontos(); }, 120000); // com o app aberto, busca as fotos da equipe a cada 2 min (pedido do Ricardo)
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { if (ev.data === 'enviar') enviar(); });
let enviando = false;
async function enviar() {
  if (enviando || !navigator.onLine || !USU) return;
  const fila = FOTOS.filter(f => !f.enviado), filaR = MED.filter(m => !m.enviado), filaX = EXTRAS.filter(x => !x.enviado);
  if (!fila.length && !filaR.length && !filaX.length) return;
  if (!CFG.API_URL) { if (aba === 'envios') desenhar(); return; } // modo demonstração: fica no celular
  enviando = true;
  for (const x of filaX) { // pontos adicionais: o escritório fica sabendo do ponto mesmo antes das fotos
    try {
      const { enviado, erro, ...corpo } = x;
      const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...corpo, acao: 'ponto_extra', token: USU.token || '' }) });
      const j = await r.json();
      if (j.erro === 'sessao') { sessaoVencida(); enviando = false; return; }
      if (!j.ok) throw new Error(j.erro || 'recusado');
      x.enviado = new Date().toISOString(); x.erro = '';
    } catch (e) { x.erro = String(e.message || e); }
    await salvar('extras', x);
    if (!navigator.onLine) break;
  }
  for (const m of filaR) {
    try {
      const { enviado, erro, ...corpo } = m;
      const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...corpo, acao: 'retro', token: USU.token || '' }) });
      const j = await r.json();
      if (j.erro === 'sessao') { sessaoVencida(); enviando = false; return; }
      if (!j.ok) throw new Error(j.erro === 'perfil' ? 'sem permissão de retro' : j.erro || 'recusado');
      m.enviado = new Date().toISOString(); m.erro = '';
    } catch (e) { m.erro = String(e.message || e); }
    await salvar('retro', m);
    if (!navigator.onLine) break;
  }
  for (const f of fila) {
    try {
      const b64 = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(f.blob); });
      const reg = REG[f.ponto] || {};
      const corpo = f.tipo === 'retro' ? { acao: 'foto_retro', token: USU.token || '', id: f.id, estacao: f.ponto, mk: f.mk, marca: f.rotulo, aval: f.aval, origem: f.origem,
        data_foto: f.data, lat: f.lat, lon: f.lon, precisao: f.acc, alertas: f.alertas, os: f.os, rodovia: f.rod, km: f.km, imagem: b64 } : { acao: 'foto', token: USU.token || '', id: f.id, ponto: f.ponto, slot: f.slot, rotulo: f.rotulo, origem: f.origem,
        data_foto: f.data, lat: f.lat, lon: f.lon, precisao: f.acc, alertas: f.alertas, os: f.os, rodovia: f.rod, km: f.km, servico: f.serv,
        qtd_exec: reg.qtd || '', obs: reg.obs || '', imagem: b64 };
      const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) });
      const j = await r.json();
      if (j.erro === 'sessao') { sessaoVencida(); break; }
      if (!j.ok) throw new Error(j.erro || 'recusado');
      f.enviado = new Date().toISOString(); f.erro = ''; f.url = j.url || '';
    } catch (e) { f.erro = String(e.message || e); }
    await salvar('fotos', f);
    if (!navigator.onLine) break;
  }
  enviando = false; await recarregar(); if (aba === 'envios' || (aba === 'retro' && !estAberta)) desenhar();
}
addEventListener('online', () => { rede(); aviso('Sinal de volta. Enviando as fotos guardadas.'); enviar(); setTimeout(atualizarPontos, 3000); });
addEventListener('offline', () => { rede(); aviso('Sem sinal. As fotos ficam guardadas no celular.'); });
setInterval(enviar, 30000);

// ---------- captura ----------
let alvo = null;
function escolher(pid, slot, origem) {
  const p = pontos().find(x => x.id === pid);
  if (slot[0] === 'D' && !FOTOS.some(f => f.ponto === pid && f.slot === 'A' + slot[1])) {
    aviso('Tire primeiro a foto do ANTES. Ela mostra o local antes do serviço.'); return;
  }
  alvo = { p, slot, origem };
  const inp = origem === 'Câmera' ? $('#in-cam') : $('#in-gal');
  inp.value = ''; inp.click();
}
async function lerExif(arq) {
  try {
    const ex = await exifr.parse(arq, { gps: true, pick: ['DateTimeOriginal', 'CreateDate', 'latitude', 'longitude'] });
    if (ex) { const d = ex.DateTimeOriginal || ex.CreateDate; return { lat: ex.latitude ?? null, lon: ex.longitude ?? null, data: d ? new Date(d).toISOString() : null }; }
  } catch (err) {}
  return { lat: null, lon: null, data: null };
}
async function recebeu(e) {
  const arq = e.target.files[0]; if (!arq || !alvo) return;
  if (alvo.retro) return recebeuRetro(arq, e);
  const { p, slot, origem } = alvo; alvo = null;
  aviso('Guardando a foto…', 2000);
  let lat = null, lon = null, acc = null, data = null; const alertas = [];
  if (origem === 'Galeria') {
    try {
      const ex = await exifr.parse(arq, { gps: true, pick: ['DateTimeOriginal', 'CreateDate', 'latitude', 'longitude'] });
      if (ex) { lat = ex.latitude ?? null; lon = ex.longitude ?? null; const d = ex.DateTimeOriginal || ex.CreateDate; data = d ? new Date(d).toISOString() : null; }
    } catch (err) {}
    if (lat == null) alertas.push('Foto da galeria sem GPS');
    if (!data) { alertas.push('Foto da galeria sem data'); data = new Date(arq.lastModified || Date.now()).toISOString(); }
    else if (p.os.data) { const [dd, mm, aa] = p.os.data.split('/'); if (new Date(data) < new Date(`${aa}-${mm}-${dd}T00:00:00`)) alertas.push('Foto anterior à OS'); }
  } else {
    const g = await alvo_gps(e); data = new Date().toISOString();
    if (g) { lat = g.lat; lon = g.lon; acc = g.acc; } else alertas.push('GPS indisponível na hora da foto');
  }
  if (lat != null) { const d = dist(lat, lon, p.lat, p.lon); if (d > (CFG.RAIO_ALERTA_M || 150)) alertas.push(`Foto a ${d} m do ponto`); }
  const blob = await reduzir(arq);
  const rot = slotsDe(p.it.layout).find(s => s[0] === slot)[1];
  const velha = FOTOS.find(f => f.ponto === p.id && f.slot === slot);
  const f = { id: uuid(), ponto: p.id, slot, rotulo: rot, origem, blob, data, lat, lon, acc, alertas, enviado: '', erro: '', os: p.os.id, rod: p.it.rod, km: p.km, serv: p.it.serv, encarregado: USU.nome };
  if (velha && !velha.enviado) await tx('fotos', 'readwrite', s => s.delete(velha.id));
  await salvar('fotos', f); await recarregar();
  aviso(alertas.length ? 'Foto guardada com alerta: ' + alertas.join('; ') : (navigator.onLine && CFG.API_URL ? 'Foto guardada. Enviando.' : 'Foto guardada no celular.'), 5000);
  desenhar(); enviar();
}
let gpsPendente = null;
const alvo_gps = () => gpsPendente || gps();
$('#in-cam').addEventListener('click', () => { gpsPendente = gps(); });
$('#in-cam').addEventListener('change', recebeu);
$('#in-gal').addEventListener('change', recebeu);

// ---------- telas ----------
function telaLogin() {
  $('#abas').hidden = true; $('#quem').textContent = 'Entre para começar';
  tela.innerHTML = `<form class="login" id="flog">
    <h1>Registro de campo</h1>
    <p>Contrato ${esc(CFG.CONTRATO)} · SIE/SC Coordenadoria Regional Norte</p>
    <label>Seu nome<input id="l-nome" required autocomplete="name" placeholder="Nome do encarregado"></label>
    <label>Código de acesso<input id="l-cod" required inputmode="numeric" autocomplete="off" placeholder="Fornecido pelo escritório"></label>
    <button class="bt pri" type="submit">Entrar</button>
    <p class="nota">Depois de entrar, o app funciona sem sinal. As fotos sobem sozinhas quando o sinal voltar.</p>
  </form>`;
  $('#flog').onsubmit = async e => {
    e.preventDefault();
    const nome = $('#l-nome').value.trim(), codigo = $('#l-cod').value.trim(), bt = e.submitter;
    if (!CFG.API_URL) { USU = { nome, token: '', expira: Date.now() + 30 * 864e5, perfis: ['campo', 'retro'] }; } // demonstração: vê tudo
    else {
      if (!navigator.onLine) { aviso('Para entrar pela primeira vez o celular precisa de sinal. Depois funciona sem.'); return; }
      bt.disabled = true; bt.textContent = 'Conferindo…';
      try {
        const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'login', canal: 'app', nome, codigo }) });
        const j = await r.json();
        if (!j.ok) { aviso(j.erro === 'bloqueado' ? 'Muitas tentativas. Espere 15 minutos ou fale com o escritório.' : j.erro === 'sem_acesso_app' ? 'Seu cadastro não libera o app de campo. Fale com o escritório.' : 'Nome ou código não conferem. Confira com o escritório.'); bt.disabled = false; bt.textContent = 'Entrar'; return; }
        USU = { nome: j.nome, token: j.token, expira: Date.parse(j.expira), perfis: j.perfis || ['campo'] };
      } catch (err) { aviso('Não consegui falar com o servidor. Tente de novo com sinal melhor.'); bt.disabled = false; bt.textContent = 'Entrar'; return; }
    }
    try { localStorage.setItem('usu', JSON.stringify(USU)); } catch (err) {}
    iniciar();
  };
}
function telaPontos() {
  let h = `<div class="novo"><button class="bt pri" id="b-novo" type="button">+ Novo ponto</button><small>Serviço pedido pela fiscalização ou fora da OS</small></div>`;
  const XT = todosExtras();
  if (XT.length) {
    const ab = abertos.has('XTR'), pts = XT.map(pontoExtra), sts = pts.map(p => situacao(p.id));
    h += `<div class="os"><b>Pontos adicionais</b><span>${pts.length} criados no campo</span></div>
      <div class="tr${ab ? ' open' : ''}" data-it="XTR"><button aria-expanded="${ab}"><span class="sv"><i style="background:${COR_EXTRA}"></i>Criados no campo</span><span class="ct">${sts.filter(s => s === 'ok').length}/${sts.length}</span>
      <span class="lc">Com ou sem OS · de toda a equipe</span></button>
      <div class="pts">${pts.map((p, i) => `<button class="pt" data-p="${esc(p.id)}"><i class="dot" style="background:${ST[sts[i]].c}"></i><span><b>${esc(p.it.rod)} km ${esc(p.km)}</b> · ${esc(p.it.serv)}<br><small>${ST[sts[i]].t} · ${esc(p.os.id === 'SEM OS' ? 'sem OS' : 'OS ' + p.os.id)}${p.extra.enviado ? (p.extra.por && USU && p.extra.por !== USU.nome ? ' · criado por ' + esc(p.extra.por) : '') : ' · no celular'}</small></span><span class="ch">›</span></button>`).join('')}</div></div>`;
  }
  DADOS.os.forEach(o => {
    const n = o.itens.reduce((s, it) => s + it.pts.length, 0);
    h += `<div class="os"><b>OS ${esc(o.id)}</b><span>${esc(o.data)} · ${n} pontos</span></div>`;
    o.itens.forEach(it => {
      const sts = it.pts.map(p => situacao(p.id));
      const c = k => sts.filter(s => s === k).length, pc = k => c(k) / sts.length * 100;
      const ab = abertos.has(it.id);
      h += `<div class="tr${ab ? ' open' : ''}" data-it="${esc(it.id)}"><button aria-expanded="${ab}">
        <span class="sv"><i style="background:${esc(it.cor)}"></i>${esc(it.serv)}</span><span class="ct">${c('ok')}/${sts.length}</span>
        <span class="lc"><b>${esc(it.rod)}</b> · km ${esc(it.pts[0].km)} a ${esc(fmtKm(it.kf))} · ${esc(it.qtd)}<br>${esc(it.desc)}</span>
        <span class="bar"><span style="width:${pc('ok')}%;background:${ST.ok.c}"></span><span style="width:${pc('antes')}%;background:${ST.antes.c}"></span></span>
      </button><div class="pts">${it.pts.map((p, i) => `<button class="pt" data-p="${esc(p.id)}"><i class="dot" style="background:${ST[sts[i]].c}"></i><span><b>km ${esc(p.km)}</b><br><small>${ST[sts[i]].t}</small></span><span class="ch">›</span></button>`).join('')}</div></div>`;
    });
  });
  tela.innerHTML = h;
  tela.querySelectorAll('.tr>button').forEach(b => b.onclick = () => {
    const id = b.parentElement.dataset.it; abertos.has(id) ? abertos.delete(id) : abertos.add(id);
    try { localStorage.setItem('abertos', JSON.stringify([...abertos])); } catch (e) {}
    b.parentElement.classList.toggle('open'); b.setAttribute('aria-expanded', abertos.has(id));
  });
  tela.querySelectorAll('.pt').forEach(b => b.onclick = () => abrirPonto(b.dataset.p));
  $('#b-novo').onclick = () => { novoPonto = {}; desenhar(); };
}
let pontoAberto = null;
function abrirPonto(pid) { pontoAberto = pid; desenhar(); tela.scrollTop = 0; }
function telaPonto() {
  const p = pontos().find(x => x.id === pontoAberto); if (!p) { pontoAberto = null; return desenhar(); }
  const urls = [];
  const slot = ([k, rot]) => {
    const f = FOTOS.find(x => x.ponto === p.id && x.slot === k);
    let bg = '', ver = ''; if (f) { const u = URL.createObjectURL(f.blob); urls.push(u); bg = `style="background-image:url(${u})"`; ver = ` data-u="${u}"`; }
    const eq = equipe(p.id), e = !f && eq[k];
    if (e && e[2]) { const u = miniEquipe(e[2]); if (u) bg = `style="background-image:url(${u})"`; ver = ` data-a="${esc(e[2])}"`; }
    const bloq = k[0] === 'D' && !FOTOS.some(x => x.ponto === p.id && x.slot === 'A' + k[1]) && !eq['A' + k[1]];
    return `<div class="slot"><div class="ft${e ? ' eq' : ''}${ver ? ' tem' : ''}" ${bg}${ver} data-r="${esc(rot)}"${ver ? ' role="button" tabindex="0" aria-label="Ver foto inteira"' : ''}><em>${esc(rot)}</em>${f ? `<small>${esc(f.origem)} · ${fmtData(f.data)}${f.enviado ? ' · enviada' : ' · no celular'}</small>` : ''}${e ? `<small>Já enviada por ${esc(e[0])} · ${fmtData(e[1])}</small>` : ''}${f && f.alertas.length ? '<span class="al">alerta</span>' : ''}</div>
      <div class="bts"><button data-s="${k}" data-o="Câmera" ${bloq ? 'disabled' : ''}>${ICO.cam}Câmera</button><button data-s="${k}" data-o="Galeria" ${bloq ? 'disabled' : ''}>${ICO.gal}Galeria</button></div></div>`;
  };
  const reg = REG[p.id] || {};
  const als = FOTOS.filter(f => f.ponto === p.id).flatMap(f => f.alertas.map(a => `${f.rotulo}: ${a}`));
  tela.innerHTML = `<div class="vol"><button id="volta" aria-label="Voltar">‹</button><div><b>${esc(p.it.rod)} km ${esc(p.km)}</b><span>${esc(p.it.serv)} · ${ST[situacao(p.id)].t}</span></div></div>
   <div class="pad" style="padding-bottom:0"><a class="bt pri rota larga" href="${rotaUrl(p.lat, p.lon)}" target="_blank" rel="noopener">${ICO_ROTA}Ir até este ponto (Google Maps)</a></div>
   <div class="slots">${slotsDe(p.it.layout).map(slot).join('')}</div>
   ${als.length ? `<div class="card pad" style="margin:0 14px 14px;border-color:#F6882A"><b>Alertas para o escritório conferir</b><br>${als.map(esc).join('<br>')}</div>` : ''}
   <div class="card form"><label>Quantidade executada (opcional)<input id="r-qtd" inputmode="decimal" value="${esc(reg.qtd || '')}" placeholder="Ex.: 120 un ou 85,5 m²"></label>
   <label>Observação<textarea id="r-obs" rows="2" placeholder="Interferências, chuva, faltou material…">${esc(reg.obs || '')}</textarea></label></div>
   <h3 class="h3">Carimbo do relatório</h3>
   <dl class="card carimbo">${[['Local', p.it.rod], ['KM', p.km], ['Serviço', p.extra ? p.it.serv : 'Implantação'], ['Material', p.it.mat], ['Coordenadas', coord(p.lat) + ' / ' + coord(p.lon)], ['Encarregado', USU.nome], ['OS', p.os.id], ['Trecho', p.tr]].concat(p.extra ? [['Descrição', p.extra.desc], ['Pedido por', p.extra.solicitante || '—']] : []).map(r => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('')}</dl>
   ${p.extra && !p.extra.enviado && !FOTOS.some(f => f.ponto === p.id && f.enviado) ? '<div class="pad"><button class="bt" id="x-del" type="button">Excluir este ponto adicional</button></div>' : ''}`;
  $('#volta').onclick = () => { urls.forEach(URL.revokeObjectURL); pontoAberto = null; desenhar(); };
  tela.querySelectorAll('.bts button').forEach(b => b.onclick = () => escolher(p.id, b.dataset.s, b.dataset.o));
  tela.querySelectorAll('.slot .ft.tem').forEach(d => d.onclick = () => { const a = d.dataset.a; verFoto(`${p.it.rod} km ${p.km} · ${d.dataset.r}`, d.dataset.u || (a && MINI.get(a)) || '', a); });
  if ($('#x-del')) $('#x-del').onclick = async () => {
    if (!$('#x-del').dataset.ok) { $('#x-del').dataset.ok = 1; $('#x-del').textContent = 'Toque de novo para excluir'; return; }
    await tx('extras', 'readwrite', s => s.delete(p.id));
    for (const f of FOTOS.filter(f => f.ponto === p.id)) await tx('fotos', 'readwrite', s => s.delete(f.id));
    await recarregar(); urls.forEach(URL.revokeObjectURL); pontoAberto = null; aviso('Ponto adicional excluído.'); desenhar();
  };
  const guarda = () => salvar('reg', { ponto: p.id, qtd: $('#r-qtd').value, obs: $('#r-obs').value, em: new Date().toISOString() }).then(recarregar);
  $('#r-qtd').onchange = guarda; $('#r-obs').onchange = guarda;
}
// Rota até o ponto: abre o Google Maps (app no Android) com o destino; a origem é onde o celular está
const rotaUrl = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${(+lat).toFixed(6)},${(+lon).toFixed(6)}&travelmode=driving`;
const ICO_ROTA = '<svg viewBox="0 0 24 24"><path d="M12 2 4 20l8-4 8 4z"/></svg>';
function cartaoMapa(m, titulo, sub, cor, abrir, lat, lon, txtAbrir) {
  const mw = m.getContainer().parentElement; let c = mw.querySelector('.cartao');
  if (!c) { c = document.createElement('div'); c.className = 'cartao'; mw.appendChild(c); }
  c.innerHTML = `<button type="button" class="cx" aria-label="Fechar">×</button><div class="ct"><i class="dot" style="background:${cor}"></i><div><b>${esc(titulo)}</b><span>${esc(sub)}</span></div></div>
    <div class="cb"><button type="button" class="bt" id="c-abrir">${esc(txtAbrir || 'Abrir ponto')}</button><a class="bt pri rota" href="${rotaUrl(lat, lon)}" target="_blank" rel="noopener">${ICO_ROTA}Ir até aqui</a></div>`;
  c.hidden = false; mw.classList.add('cc');
  c.querySelector('.cx').onclick = () => { c.hidden = true; mw.classList.remove('cc'); };
  c.querySelector('#c-abrir').onclick = abrir;
  if (!m._fechaCartao) { m._fechaCartao = true; m.on('click', () => { const k = mw.querySelector('.cartao'); if (k) k.hidden = true; mw.classList.remove('cc'); }); }
}
let mapa = null;
function telaMapa() {
  tela.innerHTML = '<div class="mw"><div id="mapa" class="mapa"></div><div class="leg">' + Object.values(ST).map(s => `<div><i class="dot" style="background:${s.c}"></i>${s.t}</div>`).join('') + '<div><i class="dot" style="background:#1A73E8"></i>Você (ao vivo)</div></div></div>';
  mapa = L.map('mapa', { preferCanvas: true });
  if (navigator.onLine) L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagens Esri' }).addTo(mapa);
  fetch('dados/rodovias.json').then(r => r.json()).then(rs => rs.forEach(t => L.polyline(t.g, { color: '#3C3C3C', weight: 3, opacity: .8 }).addTo(mapa))).catch(() => {});
  const grupo = [];
  DADOS.os.forEach(o => o.itens.forEach(it => {
    grupo.push(L.polyline(it.g, { color: it.cor, weight: 7 }).addTo(mapa).bindTooltip(esc(`${it.serv} · ${it.rod}`)));
    it.pts.forEach(p => L.circleMarker([p.lat, p.lon], { radius: 9, color: '#fff', weight: 2, fillColor: ST[situacao(p.id)].c, fillOpacity: 1 }).addTo(mapa).on('click', ev => { L.DomEvent.stop(ev); const q = { ...p, it, os: o }; cartaoMapa(mapa, `${it.rod} km ${p.km}`, `${it.serv} · ${ST[situacao(p.id)].t}`, ST[situacao(p.id)].c, () => { aba = 'pontos'; marcarAba(); abrirPonto(q.id); }, p.lat, p.lon); }));
  }));
  todosExtras().map(pontoExtra).forEach(p => grupo.push(L.circleMarker([p.lat, p.lon], { radius: 9, color: COR_EXTRA, weight: 3, fillColor: ST[situacao(p.id)].c, fillOpacity: 1 }).addTo(mapa)
    .bindTooltip(esc(`${p.it.serv} · km ${p.km}`)).on('click', ev => { L.DomEvent.stop(ev); cartaoMapa(mapa, `${p.it.rod} km ${p.km}`, `Ponto adicional · ${p.it.serv} · ${ST[situacao(p.id)].t}`, ST[situacao(p.id)].c, () => { aba = 'pontos'; marcarAba(); abrirPonto(p.id); }, p.lat, p.lon); })));
  if (grupo.length) mapa.fitBounds(L.featureGroup(grupo).getBounds(), { padding: [30, 30], animate: false }); else mapa.setView([-26.3, -49.2], 9);
  camadaKm(mapa);
  const bn = L.control({ position: 'bottomright' });
  bn.onAdd = () => { const b = L.DomUtil.create('button', 'bt pri bnovo'); b.type = 'button'; b.textContent = '+ Novo ponto';
    L.DomEvent.on(b, 'click', ev => { L.DomEvent.stop(ev); const c = mapa.getCenter(); novoPonto = { lat: c.lat, lon: c.lng, doMapa: true }; aba = 'pontos'; marcarAba(); desenhar(); }); return b; };
  bn.addTo(mapa);
  seguirPosicao();
}
// ---------- estaqueamento de km (planilha de trechos manda; KMZ só desenha o eixo) ----------
let KM = null;
async function carregarKm() { if (!KM) { try { KM = await (await fetch('dados/km.json')).json(); } catch (e) { KM = { t: [] }; } } return KM; }
function kmDe(lat, lon, raio = 300) { // rodovia e km mais próximos da coordenada
  if (!KM) return null;
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110570; let best = null;
  for (const t of KM.t) { const p = t.p;
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i];
      const ax = (a[2] - lon) * kx, ay = (a[1] - lat) * ky, dx = (b[2] - a[2]) * kx, dy = (b[1] - a[1]) * ky, L2 = dx * dx + dy * dy;
      const u = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, d = Math.hypot(ax + u * dx, ay + u * dy);
      if (!best || d < best.d) best = { d, rod: t.r, trecho: t.c, km: Math.round((a[0] + u * (b[0] - a[0])) * 1000) / 1000 };
    } }
  return best && best.d <= raio ? best : null;
}
const nomeRod = r => /^(SC|BR)-/.test(r) ? r : /^CONTORNO/.test(r) ? 'Contorno Garuva' : r.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()).replace(/\b(Do|Da|De|Dos)\b/g, s => s.toLowerCase());
const rotKm = (r, k) => `${nomeRod(r)} - Km ${Math.round(k)}`;
// zoom 13: rótulo a cada 5 km (os traços continuam km a km); zoom 14 em diante: rótulo em todo km
const mostraRot = (k, z) => z >= 14 || Math.round(k) % 5 === 0;
function camadaKm(m) { // km inteiro com número e traço; meio km só com traço. Só desenha o que está na tela, a partir do zoom 13
  const g = L.layerGroup().addTo(m);
  const desenhaKm = () => {
    g.clearLayers(); if (!KM || m.getZoom() < 13) return;
    const bb = m.getBounds().pad(0.15), z = m.getZoom(), so1 = z < 14;
    KM.t.forEach(t => t.p.forEach((q, i) => {
      const k = q[0], inteiro = Math.abs(k - Math.round(k)) < 1e-6, meio = Math.abs(k * 2 - Math.round(k * 2)) < 1e-6;
      if (!meio || (!inteiro && so1) || !bb.contains([q[1], q[2]])) return;
      const a = t.p[Math.max(i - 1, 0)], b = t.p[Math.min(i + 1, t.p.length - 1)];
      const kx = Math.cos(q[1] * Math.PI / 180), vx = (b[2] - a[2]) * kx, vy = b[1] - a[1], n = Math.hypot(vx, vy) || 1;
      const half = (inteiro ? 28 : 14) / 111320, px = -vy / n * half / kx, py = vx / n * half;
      const tr = [[q[1] - py, q[2] - px], [q[1] + py, q[2] + px]];
      L.polyline(tr, { color: '#1E1E1E', weight: inteiro ? 7 : 5, opacity: .9, interactive: false }).addTo(g);
      L.polyline(tr, { color: '#FFCC00', weight: inteiro ? 4 : 2.5, opacity: 1, interactive: false }).addTo(g);
      if (inteiro && mostraRot(k, z) && !(i > 0 && t.p[i - 1][0] === k)) L.marker([q[1], q[2]], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'kml', html: `<span>${rotKm(t.r, k)}</span>`, iconSize: null }) }).addTo(g);
    }));
  };
  carregarKm().then(desenhaKm); m.on('zoomend moveend', desenhaKm);
}
// Ponto azul: posição atual do encarregado e o caminho percorrido enquanto o mapa está aberto
let vigia = null, rastro = [], seguir = true;
function seguirPosicao(auto = true) {
  if (!navigator.geolocation) return;
  seguir = auto;
  const m = mapa;
  const trilha = L.polyline(rastro, { color: '#1A73E8', weight: 4, opacity: .7 }).addTo(m);
  const halo = L.circle([0, 0], { radius: 1, color: '#1A73E8', weight: 1, fillColor: '#1A73E8', fillOpacity: .15, interactive: false });
  const azul = L.circleMarker([0, 0], { radius: 9, color: '#fff', weight: 3, fillColor: '#1A73E8', fillOpacity: 1 }).bindTooltip('Você está aqui');
  const bt = L.control({ position: 'topright' });
  bt.onAdd = () => { const b = L.DomUtil.create('button', 'bt seg'); b.type = 'button'; b.textContent = seguir ? 'Seguir minha posição' : 'Parado (toque para seguir)'; b.setAttribute('aria-pressed', String(seguir));
    L.DomEvent.on(b, 'click', ev => { L.DomEvent.stop(ev); seguir = !seguir; b.setAttribute('aria-pressed', seguir); b.textContent = seguir ? 'Seguir minha posição' : 'Parado (toque para seguir)'; }); return b; };
  bt.addTo(m);
  m.on('dragstart', () => { if (seguir) { seguir = false; const b = document.querySelector('.seg'); if (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = 'Parado (toque para seguir)'; } } });
  let primeiro = true;
  vigia = navigator.geolocation.watchPosition(p => {
    if (mapa !== m) return;
    const ll = [p.coords.latitude, p.coords.longitude];
    const ult = rastro[rastro.length - 1];
    if (!ult || dist(ult[0], ult[1], ll[0], ll[1]) > 10) { rastro.push(ll); if (rastro.length > 2000) rastro.shift(); trilha.setLatLngs(rastro); }
    halo.setLatLng(ll).setRadius(p.coords.accuracy || 1); azul.setLatLng(ll);
    if (!m.hasLayer(azul)) { halo.addTo(m); azul.addTo(m); }
    if (seguir) primeiro ? m.setView(ll, Math.max(m.getZoom(), 15)) : m.panTo(ll);
    primeiro = false;
  }, () => aviso('Não consegui ler o GPS. Confira se a localização do celular está ligada.'), { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
function pararPosicao() { if (vigia != null) { navigator.geolocation.clearWatch(vigia); vigia = null; } }
// ---------- ponto adicional (serviço sem OS prévia ou fora dos pontos da OS) ----------
let novoPonto = null;
function telaNovo() {
  const np = novoPonto, osList = (DADOS.os || []).map(o => o.id);
  tela.innerHTML = `<div class="vol"><button id="volta" aria-label="Voltar">‹</button><div><b>Novo ponto</b><span>Arraste o mapa ou toque para marcar o local</span></div></div>
    <div id="mapa-n" class="mapa-r"></div>
    <div class="card form" id="f-novo">
      <div class="dup"><label>Rodovia<select id="n-rod"></select></label><label>KM<input id="n-km" inputmode="decimal" placeholder="Ex.: 12,350"></label></div>
      <small class="mut" id="n-onde">Lendo a posição…</small>
      <label>Tipo de serviço<select id="n-lay">${LAYOUTS.map(l => `<option value="${esc(l[0])}">${esc(l[1])}</option>`).join('')}</select></label>
      <label>Serviço<input id="n-serv" maxlength="80" placeholder="Ex.: Placa R-19 60 km/h, seta de retorno"></label>
      <label>Descrição / local<textarea id="n-desc" rows="2" maxlength="300" placeholder="Ex.: Pedido do fiscal na vistoria, lado direito, antes da ponte"></textarea></label>
      <label>Material<input id="n-mat" maxlength="80" placeholder="Ex.: Película tipo III, termoplástico"></label>
      <label>OS<select id="n-os"><option value="">Sem OS (pedido da fiscalização)</option>${osList.map(o => `<option>${esc(o)}</option>`).join('')}</select></label>
      <label>Quem pediu<input id="n-sol" maxlength="80" placeholder="Nome do fiscal ou setor"></label>
      <button class="bt pri" id="n-ok" type="button">Criar ponto e tirar o ANTES</button>
    </div>`;
  $('#volta').onclick = () => { novoPonto = null; desenhar(); };
  mapa = L.map('mapa-n', { preferCanvas: true });
  if (navigator.onLine) L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagens Esri' }).addTo(mapa);
  const mk = L.marker([np.lat || -26.3, np.lon || -49.2], { draggable: true }).addTo(mapa);
  mapa.setView(mk.getLatLng(), np.lat ? 16 : 9);
  camadaKm(mapa);
  const selRod = $('#n-rod');
  carregarKm().then(k => { const rods = [...new Set(k.t.map(t => t.r))].sort(); selRod.innerHTML = '<option value="">Escolha</option>' + rods.map(r => `<option>${esc(r)}</option>`).join(''); atualiza(); });
  let pos = { lat: np.lat, lon: np.lon, acc: null }, trecho = '';
  function atualiza() {
    const ll = mk.getLatLng(); pos.lat = ll.lat; pos.lon = ll.lng;
    const r = kmDe(ll.lat, ll.lng, 300);
    if (r) { selRod.value = r.rod; $('#n-km').value = String(r.km.toFixed(3)).replace('.', ','); trecho = r.trecho; $('#n-onde').textContent = `${r.rod} km ${fmtKm(r.km)} · a ${Math.round(r.d)} m do eixo (km pela planilha de trechos)`; }
    else { trecho = ''; $('#n-onde').textContent = 'Fora das rodovias da CRNOR (mais de 300 m do eixo). Informe rodovia e km.'; }
  }
  mk.on('dragend', atualiza);
  mapa.on('click', ev => { mk.setLatLng(ev.latlng); atualiza(); });
  if (!np.doMapa) gps().then(g => { if (!g || !mapa) return; pos.acc = g.acc; mk.setLatLng([g.lat, g.lon]); mapa.setView([g.lat, g.lon], 17); atualiza(); });
  seguirPosicao(false);
  $('#n-ok').onclick = async () => {
    const km = Number($('#n-km').value.trim().replace(',', '.')), rod = selRod.value, serv = $('#n-serv').value.trim();
    if (!rod) { aviso('Escolha a rodovia.'); return; }
    if (!isFinite(km) || km < 0 || km > 1000 || $('#n-km').value.trim() === '') { aviso('Informe o km (ex.: 12,350).'); return; }
    if (!serv) { aviso('Descreva o serviço (ex.: Placa R-19).'); return; }
    const id = 'X' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
    const x = { id, rod, km, lat: pos.lat, lon: pos.lon, precisao: pos.acc, trecho, layout: $('#n-lay').value, serv, desc: $('#n-desc').value.trim(), mat: $('#n-mat').value.trim(),
      os: $('#n-os').value, solicitante: $('#n-sol').value.trim(), criado: new Date().toISOString(), por: USU.nome, enviado: '', erro: '' };
    await salvar('extras', x); await recarregar();
    abertos.add('XTR'); novoPonto = null; aviso('Ponto criado. Tire a foto do ANTES.'); abrirPonto(id); enviar();
  };
}
function telaEnvios() {
  const fs = [...FOTOS].sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const n = fs.filter(f => !f.enviado).length;
  const urls = [];
  tela.innerHTML = `<div class="pad"><h2 style="margin:0 0 4px;font-size:20px">Envios</h2>
    <p style="margin:0;color:var(--mute)">${n ? `${n} foto(s) guardadas no celular.` : 'Todas as fotos foram enviadas.'}${tem('retro') ? ` ${MED.filter(m => !m.enviado).length} medição(ões) de retro no celular.` : ''} ${CFG.API_URL ? '' : 'Modo demonstração: as fotos ficam só neste celular.'}</p>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="bt pri" id="mandar" ${!n || !navigator.onLine || !CFG.API_URL ? 'disabled' : ''}>Enviar agora</button><button class="bt" id="sair">Trocar usuário</button></div><p style="margin:10px 0 0;color:var(--mute);font-size:12px">Versão do app: ${VERSAO_APP}</p></div>
    ${fs.map(f => { const u = URL.createObjectURL(f.blob); urls.push(u);
      return `<div class="env"><img src="${u}" alt=""><div><b>${esc(f.rod)} km ${esc(f.km)}</b> · ${esc(f.rotulo)}<small>${esc(f.origem)} · ${fmtData(f.data)}${f.alertas.length ? ' · ' + esc(f.alertas.join('; ')) : ''}</small>${f.erro ? `<small style="color:#B83832">Falhou: ${esc(f.erro)}</small>` : ''}</div>
      <span class="tag ${f.enviado ? 'ok' : f.erro ? 'erro' : 'fila'}">${f.enviado ? 'Enviada' : f.erro ? 'Tentar de novo' : 'No celular'}</span></div>`; }).join('') || '<p class="vazio">Nenhuma foto ainda. Abra um ponto na aba Pontos para começar.</p>'}`;
  if (EXTRAS.length) tela.insertAdjacentHTML('beforeend', '<h3 class="h3">Pontos adicionais</h3>' + EXTRAS.map(x =>
    `<div class="env"><div class="rv" style="background:${COR_EXTRA};color:#fff">+</div><div><b>${esc(x.rod)} km ${esc(fmtKm(x.km))}</b> · ${esc(x.serv)}<small>${esc(x.os ? 'OS ' + x.os : 'Sem OS')} · ${fmtData(x.criado)}</small>${x.erro ? `<small style="color:#B83832">Falhou: ${esc(x.erro)}</small>` : ''}</div>
    <span class="tag ${x.enviado ? 'ok' : x.erro ? 'erro' : 'fila'}">${x.enviado ? 'Enviado' : x.erro ? 'Tentar de novo' : 'No celular'}</span></div>`).join(''));
  if (tem('retro') && MED.length) tela.insertAdjacentHTML('beforeend', '<h3 class="h3">Medições de retro</h3>' + [...MED].sort((a, b) => b.data.localeCompare(a.data)).map(m =>
    `<div class="env"><div class="rv">${esc(Math.round(m.media))}</div><div><b>${esc(m.rodovia)} km ${esc(m.km)}</b> · ${esc(m.marca)}<small>${esc(m.aval)} · ${m.leituras.length} leituras · ${fmtData(m.data)}</small>${m.erro ? `<small style="color:#B83832">Falhou: ${esc(m.erro)}</small>` : ''}</div>
    <span class="tag ${m.enviado ? 'ok' : m.erro ? 'erro' : 'fila'}">${m.enviado ? 'Enviada' : m.erro ? 'Tentar de novo' : 'No celular'}</span></div>`).join(''));
  $('#mandar').disabled = !(n || MED.some(m => !m.enviado) || EXTRAS.some(x => !x.enviado)) || !navigator.onLine || !CFG.API_URL;
  $('#mandar').onclick = enviar;
  $('#sair').onclick = () => { limparLocal(); USU = null; telaLogin(); };
}
// ---------- retrorrefletividade (perfil Retro) ----------
// NBR 14723:2020: estações sorteadas pelo escritório; >= 10 leituras por marca; média sem o maior e o menor valor (3.4.1.1).
let estAberta = null, mapaR = null;
const RMIN = () => CFG.RETRO_MIN || { INICIAL: { Branca: 250, Amarela: 150 }, RESIDUAL: { Branca: 100, Amarela: 80 } };
const RN = () => CFG.RETRO_LEITURAS || 10;
const mediaAparada = v => { if (v.length < 3) return null; const s = [...v].sort((a, b) => a - b).slice(1, -1); return s.reduce((t, x) => t + x, 0) / s.length; };
const num1 = v => v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('pt-BR');
function cfgRetro() { try { return JSON.parse(localStorage.getItem('retro_cfg') || '{}'); } catch (e) { return {}; } }
function salvarCfgRetro(c) { try { localStorage.setItem('retro_cfg', JSON.stringify(c)); } catch (e) {} }
const estacoes = () => (RETRO ? RETRO.trechos : []).flatMap(t => t.est.map(e => ({ ...e, t })));
function medEquipe(eid, k, aval) { // medição que outro técnico já mandou para o servidor
  const fe = RETRO && RETRO.feitos; if (!fe) return null;
  const e = estacoes().find(x => x.id === eid), m = e && e.t.marcas.find(x => x.k === k); if (!m) return null;
  const v = fe[`${eid}|${m.t} (${m.sentido.toLowerCase()})|${aval}`]; if (!v) return null;
  return { estacao: eid, mk: k, aval, cor: m.cor, media: Number(v[2]), data: v[1], leituras: String(v[4] || '').split(/\s+/).filter(Boolean).map(Number), enviado: 'servidor', por: v[0] };
}
const medDe = (eid, k, aval) => [...MED.filter(m => m.estacao === eid && m.mk === k && m.aval === aval), medEquipe(eid, k, aval)].filter(Boolean).sort((a, b) => String(b.data).localeCompare(String(a.data)))[0];
function sitEst(e, aval) {
  const ms = e.t.marcas.map(m => medDe(e.id, m.k, aval)).filter(Boolean);
  if (!ms.length) return 'sem';
  if (ms.some(m => m.media < RMIN()[aval][m.cor])) return 'abaixo';
  return ms.length === e.t.marcas.length ? 'ok' : 'parcial';
}
const SR = { sem: { t: 'Não medida', c: '#9A9A9A' }, parcial: { t: 'Em andamento', c: '#F6882A' }, ok: { t: 'Dentro do mínimo', c: '#2E7D32' }, abaixo: { t: 'Abaixo do mínimo', c: '#B83832' } };

function telaRetro() {
  const c = cfgRetro(), aval = c.aval || 'RESIDUAL';
  if (!RETRO || !RETRO.trechos.length) { tela.innerHTML = '<p class="vazio">Nenhuma estação de retro liberada. O escritório gera as estações quando a OS de pintura sai.</p>'; return; }
  const venc = c.validade && new Date(c.validade + 'T23:59:59') < new Date();
  const falta = !c.equip || !c.cert || !c.validade;
  let h = `<div class="pad rhead"><h2>Relatório de retrorrefletividade</h2><p>${esc(RETRO.norma || 'ABNT NBR 14723:2020')} · equipamento manual, geometria de 15 m</p>
    <div class="seg2" role="group" aria-label="Avaliação">${['INICIAL', 'RESIDUAL'].map(a => `<button data-av="${a}" aria-pressed="${a === aval}">${a === 'INICIAL' ? 'Inicial (até 15 dias)' : 'Residual'}</button>`).join('')}</div>
    <small class="mut">Mínimo ${aval.toLowerCase()}: branca ${RMIN()[aval].Branca} · amarela ${RMIN()[aval].Amarela} mcd/m²/lx</small></div>
    <details class="card equip"${falta || venc ? ' open' : ''}><summary><b>Equipamento</b> <span class="${falta || venc ? 'tag erro' : 'tag ok'}">${falta ? 'Preencher' : venc ? 'Calibração vencida' : esc(c.equip)}</span></summary>
      <div class="form"><label>Retrorrefletômetro (modelo e nº de série)<input id="q-eq" value="${esc(c.equip || '')}" maxlength="80"></label>
      <label>Nº do certificado de calibração<input id="q-ce" value="${esc(c.cert || '')}" maxlength="60"></label>
      <div class="dup"><label>Incerteza da medição<input id="q-in" value="${esc(c.incerteza || '')}" maxlength="30" placeholder="Ex.: ± 5%"></label>
      <label>Validade da calibração<input id="q-va" type="date" value="${esc(c.validade || '')}"></label></div>
      <small class="mut">A NBR 14723:2020 (3.1) exige certificado com no máximo 1 ano. Esses dados saem no relatório.</small></div></details>
    <div id="mapa-r" class="mapa-r"></div>
    <div class="legr pad">${Object.values(SR).map(x => `<div><i class="dot" style="background:${x.c}"></i>${x.t}</div>`).join('')}</div>`;
  RETRO.trechos.forEach(t => {
    const sts = t.est.map(e => sitEst({ ...e, t }, aval));
    const n = k => sts.filter(x => x === k).length, ab = abertos.has('R' + t.id);
    h += `<div class="tr${ab ? ' open' : ''}" data-it="R${esc(t.id)}"><button aria-expanded="${ab}">
      <span class="sv"><i style="background:#FFCC00"></i>${esc(t.serv)}</span><span class="ct">${n('ok') + n('abaixo')}/${sts.length}</span>
      <span class="lc"><b>${esc(t.rod)}</b> · km ${esc(fmtKm(t.ki))} a ${esc(fmtKm(t.kf))} · pista ${esc(t.pista.toLowerCase())} · OS ${esc(t.os)}<br>${esc(t.desc)}</span>
      <span class="bar"><span style="width:${n('ok') / sts.length * 100}%;background:${SR.ok.c}"></span><span style="width:${n('abaixo') / sts.length * 100}%;background:${SR.abaixo.c}"></span><span style="width:${n('parcial') / sts.length * 100}%;background:${SR.parcial.c}"></span></span>
    </button><div class="pts">${t.est.map((e, i) => `<button class="pt" data-e="${esc(e.id)}"><i class="dot" style="background:${SR[sts[i]].c}"></i><span><b>km ${esc(e.km)}</b> · segmento ${e.seg}<br><small>${SR[sts[i]].t}</small></span><span class="ch">›</span></button>`).join('')}</div></div>`;
  });
  tela.innerHTML = h;
  tela.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { salvarCfgRetro({ ...cfgRetro(), aval: b.dataset.av }); desenhar(); });
  const guarda = () => { salvarCfgRetro({ ...cfgRetro(), equip: $('#q-eq').value.trim(), cert: $('#q-ce').value.trim(), incerteza: $('#q-in').value.trim(), validade: $('#q-va').value }); };
  ['#q-eq', '#q-ce', '#q-in', '#q-va'].forEach(k => $(k).onchange = () => { guarda(); const d = tela.querySelector('.equip').open; desenhar(); tela.querySelector('.equip').open = d; });
  tela.querySelectorAll('.tr>button').forEach(b => b.onclick = () => {
    const id = b.parentElement.dataset.it; abertos.has(id) ? abertos.delete(id) : abertos.add(id);
    try { localStorage.setItem('abertos', JSON.stringify([...abertos])); } catch (e) {}
    b.parentElement.classList.toggle('open'); b.setAttribute('aria-expanded', abertos.has(id));
  });
  tela.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { estAberta = b.dataset.e; desenhar(); tela.scrollTop = 0; });
  // mapa das estações
  mapaR = L.map('mapa-r', { preferCanvas: true }); mapa = mapaR;
  if (navigator.onLine) L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagens Esri' }).addTo(mapaR);
  const g = [];
  RETRO.trechos.forEach(t => {
    g.push(L.polyline(t.g, { color: '#FFCC00', weight: 6 }).addTo(mapaR).bindTooltip(esc(`${t.serv} · ${t.rod}`)));
    t.est.forEach(e => L.circleMarker([e.lat, e.lon], { radius: 10, color: '#1E1E1E', weight: 2, fillColor: SR[sitEst({ ...e, t }, aval)].c, fillOpacity: 1 })
      .addTo(mapaR).bindTooltip(esc(`km ${e.km}`)).on('click', ev => { L.DomEvent.stop(ev); cartaoMapa(mapaR, `${t.rod} km ${e.km}`, `Estação de retro · ${SR[sitEst({ ...e, t }, aval)].t}`, SR[sitEst({ ...e, t }, aval)].c, () => { estAberta = e.id; desenhar(); }, e.lat, e.lon, 'Abrir estação'); }));
  });
  mapaR.fitBounds(L.featureGroup(g).getBounds(), { padding: [20, 20], animate: false });
  fetch('dados/rodovias.json').then(r => r.json()).then(rs => { if (mapa === mapaR) rs.forEach(t => L.polyline(t.g, { color: '#3C3C3C', weight: 2, opacity: .6 }).addTo(mapaR)); }).catch(() => {});
  camadaKm(mapaR);
  seguirPosicao(false); // na lista de estações o mapa fica no trecho; o técnico liga o seguir se quiser
}

function telaEstacao() {
  const e = estacoes().find(x => x.id === estAberta); if (!e) { estAberta = null; return desenhar(); }
  const c = cfgRetro(), aval = c.aval || 'RESIDUAL', min = RMIN()[aval];
  const card = m => {
    const ult = medDe(e.id, m.k, aval);
    const vals = ult ? ult.leituras : [];
    const n = Math.max(RN(), vals.length);
    return `<div class="card marca" data-k="${esc(m.k)}"><div class="mh"><b>${esc(m.t)}</b><span>${esc(m.cor)} · sentido ${esc(m.sentido.toLowerCase())} · mín. ${min[m.cor]}</span></div>
      <div class="leit">${Array.from({ length: n }, (_, i) => `<input inputmode="decimal" aria-label="Leitura ${i + 1}" placeholder="${i + 1}" value="${vals[i] != null ? esc(String(vals[i]).replace('.', ',')) : ''}">`).join('')}</div>
      <div class="mres"><button class="bt mais" type="button">+ leitura</button><span class="res" aria-live="polite"></span></div>
      <div class="fmed"><div class="fmh"><b>Anexar Fotos das Medições</b><button class="bt fadd" type="button" aria-label="Adicionar foto da medição" aria-expanded="false">+</button></div>
        <div class="fop" hidden><button class="bt" type="button" data-o="Câmera">${ICO.cam}Câmera</button><button class="bt" type="button" data-o="Galeria">${ICO.gal}Galeria</button></div>
        <div class="fth"></div></div>
      <div class="mres"><button class="bt pri salvar" type="button">Salvar ${esc(m.t.toLowerCase())}</button>${ult ? (ult.por ? `<small class="okeq">Medida por ${esc(ult.por)} · ${fmtData(ult.data)} · média ${num1(ult.media)}</small>` : `<small class="mut">Salvo ${fmtData(ult.data)} · ${ult.enviado ? 'enviado' : 'no celular'}</small>`) : ''}</div></div>`;
  };
  const falta = !c.equip || !c.cert || !c.validade;
  tela.innerHTML = `<div class="vol"><button id="volta" aria-label="Voltar">‹</button><div><b>${esc(e.t.rod)} km ${esc(e.km)}</b><span>Estação ${esc(e.id.split('-').pop())} · segmento ${e.seg} · ${aval === 'INICIAL' ? 'inicial' : 'residual'}</span></div></div>
    <div class="card pad rinfo"><span id="r-dist">Lendo o GPS…</span><small class="mut">Meça em local com sinalização típica do segmento (sem faixa de aceleração, dispositivo ou rotatória) e superfície seca. Mínimo de ${RN()} leituras por marca, espaçadas de 0,5 m.</small></div>
    ${falta ? '<div class="card pad" style="border-color:#B83832">Preencha os dados do equipamento na tela anterior antes de salvar.</div>' : ''}
    ${aval === 'INICIAL' ? `<div class="card form"><label>Data da aplicação da pintura<input id="r-apl" type="date" value="${esc((c.aplic || {})[e.t.id] || '')}"></label><small class="mut">Inicial vale até 15 dias após a aplicação (NBR 14723:2020, 2.8).</small></div>` : ''}
    ${e.t.marcas.map(card).join('')}
    <div class="card form"><label>Observação da estação<textarea id="r-ob" rows="2" placeholder="Desgaste, sujeira, reposicionamento da estação…"></textarea></label></div>`;
  let pos = null;
  gps().then(p => { pos = p; const el = $('#r-dist'); if (!el) return; el.textContent = p ? `Você está a ${dist(p.lat, p.lon, e.lat, e.lon)} m da estação (GPS ± ${p.acc} m)` : 'GPS indisponível. A medição será salva sem coordenada.'; });
  $('#volta').onclick = () => { estAberta = null; desenhar(); };
  if ($('#r-apl')) $('#r-apl').onchange = ev => { const cc = cfgRetro(); cc.aplic = { ...(cc.aplic || {}), [e.t.id]: ev.target.value }; salvarCfgRetro(cc); };
  tela.querySelectorAll('.marca').forEach(box => {
    const m = e.t.marcas.find(x => x.k === box.dataset.k);
    const leit = () => [...box.querySelectorAll('.leit input')].map(i => i.value.trim().replace(',', '.')).filter(v => v !== '').map(Number);
    const calc = () => {
      const v = leit(), r = box.querySelector('.res'), bad = v.some(x => !isFinite(x) || x < 0 || x > 2000);
      if (bad) { r.innerHTML = '<span class="tag erro">Leitura inválida</span>'; return; }
      const md = mediaAparada(v);
      r.innerHTML = `${v.length}/${RN()} leituras${md != null ? ` · média <b>${num1(md)}</b>` : ''}${md != null && v.length >= RN() ? ` <span class="tag ${md >= min[m.cor] ? 'ok' : 'erro'}">${md >= min[m.cor] ? 'OK' : 'Abaixo do mínimo'}</span>` : ''}`;
    };
    box.querySelector('.leit').addEventListener('input', calc); calc();
    fotosMedicao(box, e, m, aval);
    box.querySelector('.mais').onclick = () => { const i = document.createElement('input'); i.inputMode = 'decimal'; const k = box.querySelectorAll('.leit input').length + 1; i.placeholder = k; i.setAttribute('aria-label', 'Leitura ' + k); box.querySelector('.leit').append(i); i.focus(); };
    box.querySelector('.salvar').onclick = async ev => {
      const v = leit(), cc = cfgRetro();
      if (!cc.equip || !cc.cert || !cc.validade) { aviso('Preencha o equipamento e o certificado de calibração antes de salvar.'); return; }
      if (v.length < RN() || v.some(x => !isFinite(x) || x < 0 || x > 2000)) { aviso(`Faltam leituras: são no mínimo ${RN()} por marca (NBR 14723:2020).`); return; }
      if (aval === 'INICIAL' && !(cc.aplic || {})[e.t.id]) { aviso('Informe a data da aplicação da pintura (obrigatória na retro inicial).'); return; }
      ev.target.disabled = true;
      const p = pos || await gps();
      const md = mediaAparada(v);
      const reg = { id: uuid(), estacao: e.id, mk: m.k, marca: `${m.t} (${m.sentido.toLowerCase()})`, cor: m.cor, sentido: m.sentido, aval, leituras: v, media: Math.round(md * 10) / 10,
        os: e.t.os, rodovia: e.t.rod, km: e.km, seg: e.seg, lat: p ? p.lat : null, lon: p ? p.lon : null, precisao: p ? p.acc : null, data: new Date().toISOString(),
        equip: cc.equip, cert: cc.cert, incerteza: cc.incerteza || '', validade: cc.validade || '', data_aplic: aval === 'INICIAL' ? cc.aplic[e.t.id] : '', obs: ($('#r-ob') || {}).value || '', enviado: '', erro: '' };
      const velha = medDe(e.id, m.k, aval);
      if (velha && !velha.enviado) await tx('retro', 'readwrite', s => s.delete(velha.id)); // corrige a que ainda não subiu
      await salvar('retro', reg); await recarregar();
      aviso(`${m.t}: média ${num1(md)} mcd · ${md >= min[m.cor] ? 'dentro do mínimo' : 'ABAIXO do mínimo'}. ${navigator.onLine && CFG.API_URL ? 'Enviando.' : 'Guardado no celular.'}`, 5000);
      // não redesenha a tela: as leituras das outras marcas que estão sendo digitadas continuam lá
      ev.target.disabled = false; ev.target.textContent = 'Salvar de novo (corrigir)';
      const sm = ev.target.parentElement.querySelector('small') || ev.target.parentElement.appendChild(document.createElement('small'));
      sm.className = 'mut'; sm.textContent = 'Salvo agora · ' + (CFG.API_URL ? 'enviando' : 'no celular');
      enviar();
    };
  });
}
// Fotos das medições de retro: quantas o técnico quiser; não são exigidas para salvar a medição nem para o relatório
function fotosMedicao(box, e, m, aval) {
  const th = box.querySelector('.fth'), op = box.querySelector('.fop'), add = box.querySelector('.fadd');
  const mostra = () => {
    th.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
    const fs = FOTOS.filter(f => f.tipo === 'retro' && f.ponto === e.id && f.mk === m.k && f.aval === aval).sort((a, b) => a.data.localeCompare(b.data));
    th.innerHTML = fs.map(f => `<figure><img src="${URL.createObjectURL(f.blob)}" alt="Foto da medição"><figcaption>${f.enviado ? 'enviada' : 'no celular'}</figcaption>${f.enviado ? '' : `<button type="button" class="fx" data-id="${esc(f.id)}" aria-label="Remover foto">×</button>`}</figure>`).join('');
    th.querySelectorAll('img').forEach(i => i.onclick = () => verFoto('Foto da medição', i.src));
    th.querySelectorAll('.fx').forEach(b => b.onclick = async () => { await tx('fotos', 'readwrite', s => s.delete(b.dataset.id)); await recarregar(); mostra(); });
  };
  box._mostraFotos = mostra; mostra();
  add.onclick = () => { op.hidden = !op.hidden; add.setAttribute('aria-expanded', String(!op.hidden)); };
  op.querySelectorAll('button').forEach(b => b.onclick = () => {
    alvo = { retro: { e, m, aval, box }, origem: b.dataset.o };
    const inp = b.dataset.o === 'Câmera' ? $('#in-cam') : $('#in-gal'); inp.value = ''; inp.click();
  });
}
async function recebeuRetro(arq, ev) {
  const { retro: { e, m, aval, box }, origem } = alvo; alvo = null;
  let lat = null, lon = null, acc = null, data = null; const alertas = [];
  if (origem === 'Galeria') {
    const ex = await lerExif(arq); lat = ex.lat; lon = ex.lon; data = ex.data;
    if (lat == null) alertas.push('Foto da galeria sem GPS');
    if (!data) { alertas.push('Foto da galeria sem data'); data = new Date(arq.lastModified || Date.now()).toISOString(); }
  } else {
    const g = await alvo_gps(ev); data = new Date().toISOString();
    if (g) { lat = g.lat; lon = g.lon; acc = g.acc; } else alertas.push('GPS indisponível na hora da foto');
  }
  if (lat != null) { const d = dist(lat, lon, e.lat, e.lon); if (d > (CFG.RAIO_ALERTA_M || 150)) alertas.push(`Foto a ${d} m da estação`); }
  const blob = await reduzir(arq);
  await salvar('fotos', { id: uuid(), tipo: 'retro', ponto: e.id, mk: m.k, aval, slot: 'R', rotulo: `${m.t} (${m.sentido.toLowerCase()})`, origem, blob, data, lat, lon, acc, alertas,
    enviado: '', erro: '', os: e.t.os, rod: e.t.rod, km: e.km, serv: 'Retro ' + aval.toLowerCase(), encarregado: USU.nome });
  await recarregar();
  if (box.isConnected && box._mostraFotos) box._mostraFotos();
  aviso(alertas.length ? 'Foto guardada com alerta: ' + alertas.join('; ') : 'Foto da medição guardada.', 4000);
  enviar();
}
function sessaoVencida() {
  USU = null; limparLocal();
  aviso('Seu acesso venceu ou foi bloqueado pelo escritório. Entre de novo; as fotos guardadas continuam no celular.', 7000);
  telaLogin();
}
function marcarAba() { document.querySelectorAll('.abas button').forEach(b => b.dataset.a === aba ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); }
function desenhar() {
  if (mapa) { pararPosicao(); mapa.remove(); mapa = null; }
  if (aba === 'pontos') novoPonto ? telaNovo() : pontoAberto ? telaPonto() : telaPontos();
  else if (aba === 'mapa') telaMapa();
  else if (aba === 'retro') estAberta ? telaEstacao() : telaRetro();
  else telaEnvios();
}
document.querySelectorAll('.abas button').forEach(b => b.onclick = () => { aba = b.dataset.a; if (aba !== 'pontos') { pontoAberto = null; novoPonto = null; } if (aba !== 'retro') estAberta = null; marcarAba(); desenhar(); });

async function carregarPontos() {
  if (!CFG.API_URL) { DADOS = await (await fetch('dados/exemplo.json')).json(); return true; }
  try {
    const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'pontos', token: USU.token }) });
    const j = await r.json();
    if (j.erro === 'sessao') { sessaoVencida(); return false; }
    if (j.ok && j.dados) { DADOS = j.dados; try { localStorage.setItem('pontos', JSON.stringify(DADOS)); } catch (e) {} return true; }
  } catch (e) { /* sem sinal: usa a cópia local */ }
  try { DADOS = JSON.parse(localStorage.getItem('pontos') || 'null'); } catch (e) { DADOS = null; }
  if (!DADOS) { tela.innerHTML = '<p class="vazio">Não consegui carregar os pontos. Abra o app uma vez com sinal.</p>'; return false; }
  return true;
}
async function carregarRetro() {
  if (!tem('retro')) { RETRO = null; return true; }
  if (!CFG.API_URL) { RETRO = await (await fetch('dados/exemplo_retro.json')).json(); return true; }
  try {
    const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'retro_dados', token: USU.token }) });
    const j = await r.json();
    if (j.erro === 'sessao') { sessaoVencida(); return false; }
    if (j.erro === 'perfil') { USU.perfis = (USU.perfis || []).filter(p => p !== 'retro'); try { localStorage.setItem('usu', JSON.stringify(USU)); localStorage.removeItem('retro'); } catch (e) {} RETRO = null; return true; }
    if (j.ok && j.dados) { RETRO = j.dados; try { localStorage.setItem('retro', JSON.stringify(RETRO)); } catch (e) {} return true; }
  } catch (e) { /* sem sinal */ }
  try { RETRO = JSON.parse(localStorage.getItem('retro') || 'null'); } catch (e) { RETRO = null; }
  return true;
}
function limparLocal() { try { ['usu', 'pontos', 'retro'].forEach(k => localStorage.removeItem(k)); } catch (e) {} if (db) tx('cfg', 'readwrite', s => s.delete('envio')).catch(() => {}); }
async function iniciar() {
  $('#abas').hidden = false; $('#quem').textContent = USU.nome;
  // abas conforme o perfil do cadastro (o servidor também confere cada pedido)
  document.querySelectorAll('.abas button').forEach(b => { b.hidden = b.dataset.a === 'retro' ? !tem('retro') : (b.dataset.a !== 'envios' && !tem('campo')); });
  if (!tem('campo') && aba !== 'retro' && aba !== 'envios') aba = 'retro';
  if (aba === 'retro' && !tem('retro')) aba = 'pontos';
  marcarAba();
  if (tem('campo')) { if (!(await carregarPontos())) return; } else DADOS = { os: [] };
  if (!(await carregarRetro())) return;
  if (aba === 'retro' && !tem('retro')) { aba = 'pontos'; marcarAba(); }
  document.querySelector('.abas [data-a="retro"]').hidden = !tem('retro');
  ultimaAtualizacao = Date.now(); guardarCfgEnvio();
  await recarregar(); desenhar(); enviar();
}
(async () => {
  rede();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const tinha = !!navigator.serviceWorker.controller; let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (tinha && !recarregou && !alvo && performance.now() < 20000) { recarregou = true; location.reload(); } }); // versão nova: abre já atualizada
    navigator.serviceWorker.register('sw.js').then(r => { r.update(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); }); }).catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // pede ao Android para não apagar as fotos guardadas
  try { await abrirDB(); } catch (e) { tela.innerHTML = '<p class="vazio">Este celular não permitiu guardar dados. Abra o app pelo Chrome atualizado.</p>'; return; }
  if (USU && (!USU.expira || USU.expira < Date.now())) { USU = null; try { localStorage.removeItem('usu'); } catch (e) {} }
  USU ? iniciar() : telaLogin();
})();
}
