// App de campo CT 071 (Sinasc) – registro fotográfico offline.
// Os pontos das OS vêm do servidor, só com login (cópia local para uso sem sinal); no modo demonstração, dados/exemplo.json (fictício); as fotos ficam no celular (IndexedDB)
// até serem enviadas ao Apps Script configurado em config.js.
{
const CFG = window.CFG || {};
const DEMO = /[?&]demo\b/.test(location.search); // modo demonstração só se pedido no endereço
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
const VERSAO_APP = '23 (27/12)'; // mudar junto com VERSAO do sw.js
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
    const r = indexedDB.open('campo-ct071', 6);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('fotos')) { const f = d.createObjectStore('fotos', { keyPath: 'id' }); f.createIndex('ponto', 'ponto'); }
      if (!d.objectStoreNames.contains('reg')) d.createObjectStore('reg', { keyPath: 'ponto' });
      if (!d.objectStoreNames.contains('retro')) d.createObjectStore('retro', { keyPath: 'id' }); // medições de retrorrefletividade
      if (!d.objectStoreNames.contains('extras')) d.createObjectStore('extras', { keyPath: 'id' }); // pontos criados no campo (com ou sem OS)
      if (!d.objectStoreNames.contains('cfg')) d.createObjectStore('cfg', { keyPath: 'k' }); // endereço e token para o envio em segundo plano
      if (!d.objectStoreNames.contains('pluv')) d.createObjectStore('pluv', { keyPath: 'id' }); // marcações do pluviométrico (v17)
      if (!d.objectStoreNames.contains('esp')) d.createObjectStore('esp', { keyPath: 'id' }); // medições de espessura com foto (v17)
      if (!d.objectStoreNames.contains('rdo')) d.createObjectStore('rdo', { keyPath: 'id' }); // RDO: rascunhos, emitidos e retificações em andamento (v21)
      if (!d.objectStoreNames.contains('rdoev')) d.createObjectStore('rdoev', { keyPath: 'id' }); // RDO: fila de envio (emitir, retificar, zerar, confirmar)
      if (!d.objectStoreNames.contains('rdofoto')) d.createObjectStore('rdofoto', { keyPath: 'id' }); // RDO: fotos da folha de papel
      if (!d.objectStoreNames.contains('manual')) d.createObjectStore('manual', { keyPath: 'k' }); // páginas do manual do RDO, para abrir sem sinal
    };
    r.onsuccess = () => { db = r.result; db.onversionchange = () => db.close(); ok(); }; // fecha para não travar a atualização de uma versão futura
    r.onblocked = () => aviso('Feche as outras janelas do app para terminar a atualização. Nada foi apagado.', 15000);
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
function verFoto(titulo, url, arq, acao = 'miniatura') {
  const v = $('#visor'), im = $('#vis-img'), msg = $('#vis-msg');
  v.hidden = false; $('#vis-t').textContent = titulo; msg.textContent = ''; im.removeAttribute('src');
  if (url) { im.src = url; }
  if (!arq) return;
  if (!CFG.API_URL || !USU || !navigator.onLine) { msg.textContent = url ? '' : 'Sem internet: a foto aparece quando o sinal voltar.'; return; }
  if (!url) msg.textContent = 'Baixando a foto…';
  const pedido = verFoto.n = (verFoto.n || 0) + 1;
  fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao, token: USU.token, arq, grande: 1 }) })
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
async function recarregar() { FOTOS = await todos('fotos'); REG = Object.fromEntries((await todos('reg')).map(r => [r.ponto, r])); MED = await todos('retro'); EXTRAS = await todos('extras'); PLUV = await todos('pluv'); ESP = await todos('esp'); await RDO.recarregar(); contarFila(); }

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
  const fr = RDO.fila();
  const pend = [...FOTOS.filter(f => !f.enviado).map(f => f.data), ...MED.filter(m => !m.enviado).map(m => m.data), ...EXTRAS.filter(x => !x.enviado).map(x => x.criado), ...PLUV.filter(x => !x.enviado).map(x => x.criado), ...ESP.filter(x => !x.enviado).map(x => x.criado), ...fr.ev.map(e => e.criado), ...fr.ft.map(f => f.data)];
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
  if (!USU || !CFG.API_URL || !navigator.onLine) return;
  if (Date.now() - ultimaAtualizacao > 300000 && (tem('campo') || tem('retro'))) { ultimaAtualizacao = Date.now(); const ok = (!tem('campo') || await carregarPontos()) && await carregarRetro(); if (ok) redesenharEquipe(); if (!(tem('pluv') || tem('esp') || tem('rdo'))) return; }
  try {
    const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'feitos', token: USU.token, rdo_h: RDO.hash(), rdo_f: RDO.hashFunc() }) });
    const j = await r.json();
    if (j.erro === 'sessao') return sessaoVencida();
    if (!j.ok) return;
    let mudou = false;
    if (Array.isArray(j.perfis) && j.perfis.length && JSON.stringify(j.perfis) !== JSON.stringify(USU.perfis)) { // seção liberada/retirada na planilha de Permissões
      USU.perfis = j.perfis; try { localStorage.setItem('usu', JSON.stringify(USU)); } catch (e) {} if (ajustarAbas()) { if (j.rdo) await RDO.chegou(j.rdo); return desenhar(); }
    }
    if (j.rdo && await RDO.chegou(j.rdo) && aba === 'rdo') mudou = true; // só os RDOs desta pessoa (o servidor separa)
    if (guardarEQ(j) && (aba === 'pluv' || aba === 'esp')) mudou = true;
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
  if (novoPonto || folhaAberta) return;
  if (aba === 'pluv') return desenhar();
  if (aba === 'rdo') { if (RDO.naHome()) desenhar(); return; } // não mexe em RDO sendo preenchido
  if (aba === 'esp') { if (!espNova) desenhar(); return; }
  if (aba === 'retro') { if (!estAberta) desenhar(); return; } // na estação aberta não redesenha: pode ter leitura sendo digitada
  if (aba === 'pontos' && !pontoAberto) return desenhar();
  if (aba === 'pontos' && pontoAberto && !tela.querySelector('input:focus,textarea:focus')) return desenhar();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { enviar(); atualizarPontos(); } });
setInterval(() => { if (document.visibilityState === 'visible') atualizarPontos(); }, 120000); // com o app aberto, busca as fotos da equipe a cada 2 min (pedido do Ricardo)
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { if (ev.data === 'enviar') enviar(); });
let enviando = false;
async function enviar(forca) {
  if (enviando || !navigator.onLine || !USU) return;
  const fila = FOTOS.filter(f => !f.enviado), filaR = MED.filter(m => !m.enviado), filaX = EXTRAS.filter(x => !x.enviado);
  const filaP = PLUV.filter(x => !x.enviado).sort((a, b) => a.criado.localeCompare(b.criado)), filaE = ESP.filter(x => !x.enviado), fr = RDO.fila(), filaD = fr.ev.length + fr.ft.length;
  if (!fila.length && !filaR.length && !filaX.length && !filaP.length && !filaE.length && !filaD) return;
  if (!CFG.API_URL) { if (aba === 'envios') desenhar(); return; } // modo demonstração: fica no celular
  enviando = true;
  if (filaD && await RDO.enviar(forca === true) === 'sessao') { sessaoVencida(); enviando = false; return; }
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
  for (const x of filaP) { // pluviométrico: linhas pequenas, em ordem de marcação
    try {
      const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'pluv', token: USU.token || '', id: x.id, data: x.data, rodovia: x.rodovia, km_ini: x.km_ini, km_fim: x.km_fim, turno: x.turno, condicao: x.condicao, mm: x.mm, obs: x.obs, canal: 'APP' }) });
      const j = await r.json();
      if (j.erro === 'sessao') { sessaoVencida(); enviando = false; return; }
      if (!j.ok) throw new Error(j.erro === 'perfil' ? 'sem permissão do pluviométrico' : j.erro || 'recusado');
      x.enviado = new Date().toISOString(); x.erro = '';
    } catch (e) { x.erro = String(e.message || e); }
    await salvar('pluv', x);
    if (!navigator.onLine) break;
  }
  for (const x of filaE) {
    try {
      const b64 = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(x.blob); });
      const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'esp', token: USU.token || '', id: x.id, cod: x.cod, cor: x.cor, elemento: x.elem || '', local: x.loc || '', espessura: x.esp || '', lat: x.lat, lon: x.lon, precisao: x.acc, data_foto: x.data, origem: x.origem, rodovia: x.rod, km: x.km, os: x.os, obs: x.obs, alertas: x.alertas, imagem: b64, canal: 'APP' }) });
      const j = await r.json();
      if (j.erro === 'sessao') { sessaoVencida(); enviando = false; return; }
      if (!j.ok) throw new Error(j.erro === 'perfil' ? 'sem permissão da espessura' : j.erro || 'recusado');
      x.enviado = new Date().toISOString(); x.erro = '';
    } catch (e) { x.erro = String(e.message || e); }
    await salvar('esp', x);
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
  enviando = false; await recarregar(); if (filaD) atualizarPontos(); if (aba === 'envios' || (aba === 'rdo' && RDO.naHome()) || (aba === 'retro' && !estAberta) || (aba === 'esp' && !espNova) || (aba === 'pluv' && !folhaAberta)) desenhar();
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
  if (alvo.rdo) { const cb = alvo.rdo; alvo = null; return cb(arq); }
  if (alvo.retro) return recebeuRetro(arq, e);
  if (alvo.esp) return recebeuEsp(arq, e);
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
    if (!CFG.API_URL) { USU = { nome, token: '', expira: Date.now() + 30 * 864e5, perfis: ['campo', 'retro', 'pluv', 'esp', 'rdo'] }; } // demonstração: vê tudo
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
// Pontos ficam dentro da aba Mapa (v21): "+ Novo ponto" em cima e a escolha Mapa ou Lista, que o celular lembra
let visao = ''; try { visao = localStorage.getItem('mapa_modo') || ''; } catch (e) {}
const barraMapa = () => `<div class="barra"><button class="bt pri" id="b-novo" type="button">+ Novo ponto</button><div class="seg2" role="group" aria-label="Como ver os pontos">${[['mapa', 'Mapa'], ['pontos', 'Lista']].map(x => `<button type="button" data-vis="${x[0]}" aria-pressed="${aba === x[0]}">${x[1]}</button>`).join('')}</div></div>`;
function ligarBarra(novo) {
  $('#b-novo').onclick = () => { novoPonto = novo(); aba = 'pontos'; marcarAba(); desenhar(); };
  tela.querySelectorAll('[data-vis]').forEach(b => b.onclick = () => { aba = visao = b.dataset.vis; try { localStorage.setItem('mapa_modo', visao); } catch (e) {} marcarAba(); desenhar(); });
}
function telaPontos() {
  visao = 'pontos'; let h = barraMapa();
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
  ligarBarra(() => ({}));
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
  $('#volta').onclick = () => { urls.forEach(URL.revokeObjectURL); pontoAberto = null; aba = visao || 'pontos'; desenhar(); };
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
  visao = 'mapa';
  tela.innerHTML = barraMapa() + '<div class="mw"><div id="mapa" class="mapa"></div><div class="leg">' + Object.values(ST).map(s => `<div><i class="dot" style="background:${s.c}"></i>${s.t}</div>`).join('') + '<div><i class="dot" style="background:#1A73E8"></i>Você (ao vivo)</div></div></div>';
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
  ligarBarra(() => { const c = mapa.getCenter(); return { lat: c.lat, lon: c.lng, doMapa: true }; });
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
      <div class="dup"><label>Rodovia<select id="n-rod"></select></label><label>KM<input id="n-km" inputmode="decimal" placeholder="Ex.: 12,350 ou 12+350"></label></div>
      <small class="mut" id="n-onde">Lendo a posição…</small>
      <label>Tipo de serviço<select id="n-lay">${LAYOUTS.map(l => `<option value="${esc(l[0])}">${esc(l[1])}</option>`).join('')}</select></label>
      <label>Serviço<input id="n-serv" maxlength="80" placeholder="Ex.: Placa R-19 60 km/h, seta de retorno"></label>
      <label>Descrição / local<textarea id="n-desc" rows="2" maxlength="300" placeholder="Ex.: Pedido do fiscal na vistoria, lado direito, antes da ponte"></textarea></label>
      <label>Material<input id="n-mat" maxlength="80" placeholder="Ex.: Película tipo III, termoplástico"></label>
      <label>OS<select id="n-os"><option value="">Sem OS (pedido da fiscalização)</option>${osList.map(o => `<option>${esc(o)}</option>`).join('')}</select></label>
      <label>Quem pediu<input id="n-sol" maxlength="80" placeholder="Nome do fiscal ou setor"></label>
      <button class="bt pri" id="n-ok" type="button">Criar ponto e tirar o ANTES</button>
    </div>`;
  $('#volta').onclick = () => { novoPonto = null; aba = visao || 'pontos'; desenhar(); };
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
    const km = kmNum($('#n-km').value.trim()), rod = selRod.value, serv = $('#n-serv').value.trim();
    if (!rod) { aviso('Escolha a rodovia.'); return; }
    if ($('#n-km').value.includes('+') && !window.KM_LE($('#n-km').value)) { aviso('Escreva os metros com 3 números: 45+005 ou 45+500.'); return; }
    if (!isFinite(km) || km < 0 || km > 1000 || $('#n-km').value.trim() === '') { aviso('Informe o km (ex.: 12,350 ou 12+350).'); return; }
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
    <p style="margin:0;color:var(--mute)">${n ? `${n} foto(s) guardadas no celular.` : 'Todas as fotos foram enviadas.'}${tem('retro') ? ` ${MED.filter(m => !m.enviado).length} medição(ões) de retro no celular.` : ''}${RDO.fila().ev.length + RDO.fila().ft.length ? ` ${RDO.fila().ev.length + RDO.fila().ft.length} envio(s) de RDO no celular.` : ''} ${CFG.API_URL ? '' : 'Modo demonstração: as fotos ficam só neste celular.'}</p>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="bt pri" id="mandar" ${!n || !navigator.onLine || !CFG.API_URL ? 'disabled' : ''}>Enviar agora</button><button class="bt" id="sair">Trocar usuário</button></div><button class="bt atu" id="atualizar" type="button">⟳ Atualizar trechos, pontos e app</button><p class="atu-st" id="atu-st">${esc(ATU_MSG)}</p><p style="margin:10px 0 0;color:var(--mute);font-size:12px">Versão do app: ${VERSAO_APP}</p></div>
    ${fs.map(f => { const u = URL.createObjectURL(f.blob); urls.push(u);
      return `<div class="env"><img src="${u}" alt=""><div><b>${esc(f.rod)} km ${esc(f.km)}</b> · ${esc(f.rotulo)}<small>${esc(f.origem)} · ${fmtData(f.data)}${f.alertas.length ? ' · ' + esc(f.alertas.join('; ')) : ''}</small>${f.erro ? `<small style="color:#B83832">Falhou: ${esc(f.erro)}</small>` : ''}</div>
      <span class="tag ${f.enviado ? 'ok' : f.erro ? 'erro' : 'fila'}">${f.enviado ? 'Enviada' : f.erro ? 'Tentar de novo' : 'No celular'}</span></div>`; }).join('') || '<p class="vazio">Nenhuma foto ainda. Abra um ponto na aba Mapa para começar.</p>'}`;
  tela.insertAdjacentHTML('beforeend', RDO.htmlEnvios());
  if (EXTRAS.length) tela.insertAdjacentHTML('beforeend', '<h3 class="h3">Pontos adicionais</h3>' + EXTRAS.map(x =>
    `<div class="env"><div class="rv" style="background:${COR_EXTRA};color:#fff">+</div><div><b>${esc(x.rod)} km ${esc(fmtKm(x.km))}</b> · ${esc(x.serv)}<small>${esc(x.os ? 'OS ' + x.os : 'Sem OS')} · ${fmtData(x.criado)}</small>${x.erro ? `<small style="color:#B83832">Falhou: ${esc(x.erro)}</small>` : ''}</div>
    <span class="tag ${x.enviado ? 'ok' : x.erro ? 'erro' : 'fila'}">${x.enviado ? 'Enviado' : x.erro ? 'Tentar de novo' : 'No celular'}</span></div>`).join(''));
  if (tem('retro') && MED.length) tela.insertAdjacentHTML('beforeend', '<h3 class="h3">Medições de retro</h3>' + [...MED].sort((a, b) => b.data.localeCompare(a.data)).map(m =>
    `<div class="env"><div class="rv">${esc(Math.round(m.media))}</div><div><b>${esc(m.rodovia)} km ${esc(m.km)}</b> · ${esc(m.marca)}<small>${esc(m.aval)} · ${m.leituras.length} leituras · ${fmtData(m.data)}</small>${m.erro ? `<small style="color:#B83832">Falhou: ${esc(m.erro)}</small>` : ''}</div>
    <span class="tag ${m.enviado ? 'ok' : m.erro ? 'erro' : 'fila'}">${m.enviado ? 'Enviada' : m.erro ? 'Tentar de novo' : 'No celular'}</span></div>`).join(''));
  if (ESP.length) tela.insertAdjacentHTML('beforeend', '<h3 class="h3">Controle de espessura</h3>' + [...ESP].sort((a, b) => b.criado.localeCompare(a.criado)).map(x => { const u = URL.createObjectURL(x.blob); urls.push(u);
    return `<div class="env"><img src="${u}" alt=""><div><b>${esc(nomeRod(x.rod))} km ${esc(x.km || '—')}</b> · ${esc(x.cod)} · ${esc(x.cor)} · ${esc(x.elem || '')} · ${esc(x.loc || '')}<small>${esc(x.os ? 'OS ' + x.os : 'Sem OS')} · ${fmtData(x.data)}${x.alertas.length ? ' · ' + esc(x.alertas.join('; ')) : ''}</small>${x.erro ? `<small style="color:#B83832">Falhou: ${esc(x.erro)}</small>` : ''}</div>
    <span class="tag ${x.enviado ? 'ok' : x.erro ? 'erro' : 'fila'}">${x.enviado ? 'Enviada' : x.erro ? 'Tentar de novo' : 'No celular'}</span></div>`; }).join(''));
  if (PLUV.length) { const np = PLUV.filter(x => !x.enviado), er = np.find(x => x.erro);
    tela.insertAdjacentHTML('beforeend', `<h3 class="h3">Pluviométrico</h3><div class="env"><div class="rv">${PLUV.length}</div><div><b>${PLUV.length} marcação(ões) de tempo</b><small>${np.length ? np.length + ' ainda no celular' : 'Todas enviadas'}</small>${er ? `<small style="color:#B83832">Falhou: ${esc(er.erro)}</small>` : ''}</div><span class="tag ${np.length ? (er ? 'erro' : 'fila') : 'ok'}">${np.length ? (er ? 'Tentar de novo' : 'No celular') : 'Enviadas'}</span></div>`); }
  $('#mandar').disabled = !(n || MED.some(m => !m.enviado) || EXTRAS.some(x => !x.enviado) || PLUV.some(x => !x.enviado) || ESP.some(x => !x.enviado) || RDO.fila().ev.length || RDO.fila().ft.length) || !navigator.onLine || !CFG.API_URL;
  $('#mandar').onclick = () => enviar(true);
  $('#sair').onclick = () => { limparLocal(); USU = null; telaLogin(); };
  $('#atualizar').onclick = atualizarTudo;
}
// Botão Atualizar (Envios): busca de novo trechos, pontos, retro e lançamentos da equipe e procura versão nova do app.
// Não apaga nada do celular: fotos e medições ainda não enviadas continuam guardadas e seguem para o envio.
let ATU_MSG = '';
async function atualizarTudo() {
  const b = $('#atualizar'), st = $('#atu-st');
  if (!CFG.API_URL) { aviso('Falta o endereço do servidor. Abra o link do app que o escritório enviou.'); return; }
  if (!navigator.onLine) { aviso('Sem sinal agora. Tente de novo quando tiver internet; nada foi apagado.'); return; }
  b.disabled = true; b.textContent = 'Atualizando…'; st.textContent = '';
  let nova = false;
  try {
    const r = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (r) { await r.update().catch(() => {}); nova = !!(r.installing || r.waiting); }
  } catch (e) {}
  ultimaAtualizacao = Date.now(); const okP = !tem('campo') || await carregarPontos(), okR = await carregarRetro();
  await atualizarPontos(); enviar();
  const its = DADOS ? DADOS.os.reduce((s, o) => s + o.itens.length, 0) : 0, pts = DADOS ? DADOS.os.reduce((s, o) => s + o.itens.reduce((t, it) => t + it.pts.length, 0), 0) : 0;
  const h = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  ATU_MSG = !(okP && okR) ? `Não consegui falar com o servidor às ${h}. Usando a última cópia do celular.` : nova ? `Versão nova encontrada às ${h}. O app vai reabrir sozinho em instantes.` : `Atualizado às ${h}: ${its} trecho(s) de OS, ${pts} pontos. Versão ${VERSAO_APP} é a mais nova.`;
  if (nova) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  if (aba === 'envios') desenhar();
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
// ---------- Pluviométrico e Controle de Espessura (seções próprias na planilha de Permissões) ----------
// Pluviométrico: um bloco por rodovia (das OS ou inserido pelo encarregado); cada toque num turno vira uma linha enviada ao servidor.
// Regras combinadas com a medição: vale a marcação mais recente de cada pessoa; entre equipes vale o MELHOR tempo (Ricardo 21/12); vazio = turno limpo.
let PLUV = [], ESP = []; // lançamentos guardados neste celular (IndexedDB)
let EQ = { pluv: [], esp: [], blocos: [] }; // o que a equipe já mandou e os blocos das OS (vem do servidor)
try { EQ = Object.assign(EQ, JSON.parse(localStorage.getItem('eq_pe') || '{}')); } catch (e) {}
function guardarEQ(j) {
  let mudou = false;
  ['pluv', 'esp', 'blocos'].forEach(k => { if (Array.isArray(j[k]) && JSON.stringify(j[k]) !== JSON.stringify(EQ[k])) { EQ[k] = j[k]; mudou = true; } });
  if (mudou) try { localStorage.setItem('eq_pe', JSON.stringify(EQ)); } catch (e) {}
  return mudou;
}
const MAT_ESP = [ // mesma tabela do servidor (itens 01.02 do contrato; espessura do edital)
  ['5213356', 'Pintura de faixa com tinta acrílica', '0,6'], ['CPU167901', 'Pintura de faixa com termoplástico por aspersão', '1,5'],
  ['CPU167902', 'Pintura de faixa com plástico a frio tricomponente por aspersão', '0,6'], ['CPU167909', 'Pintura de faixa com plástico a frio tricomponente por aspersão, com elemento cerâmico', '1,0'],
  ['CPU167933', 'Termoplástico em alto relevo tipo I por extrusão (relevo duplo com base)', ''], ['5213412', 'Plástico a frio bicomponente por dispersão (estrutura)', ''],
  ['5213405', 'Setas e zebrados com tinta acrílica', '0,6'], ['5213409', 'Setas e zebrados com termoplástico por extrusão', '3,0'],
  ['CPU167953', 'Setas e zebrados com plástico a frio bicomponente por extrusão', ''], ['5214000', 'Termoplástico pré-formado', '2,0']];
const matDe = c => MAT_ESP.find(m => m[0] === c);
const espTxt = (m, dig) => m && m[2] ? m[2] + ' mm' : dig ? String(dig).replace('.', ',') + ' mm (digitada)' : 'digitar';
const ELEMENTOS = ['Eixo', 'Bordo', 'Legenda', 'Seta', 'Zebrado', 'Outro'], LOCAIS = ['LD', 'LE', 'Eixo', 'Rotatória', 'Acostamento', 'Outro'];
const ISO = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const hojeISO = () => ISO(new Date());
const dmyISO = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(s || '').slice(0, 10); };
const ddmm = s => s.slice(8, 10) + '/' + s.slice(5, 7);
const SEM = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const TURNOS = [['MANHA', 'Manhã'], ['TARDE', 'Tarde'], ['NOITE', 'Noite']];
const COND = { B: 'Bom', IN: 'Instável', C: 'Chuvoso', IM: 'Impraticável' }, RANK = { B: 1, IN: 2, C: 3, IM: 4 };
const kmNum = s => { s = window.KM_LE(s) || s; const m = /^(\d+)\+(\d{1,3})$/.exec(String(s || '').trim()); return m ? +m[1] + (+m[2]) / 1000 : parseFloat(String(s || '').replace(',', '.')); };
const fmtKmFaixa = (a, b) => isFinite(a) && isFinite(b) && a !== '' && b !== '' ? `km ${String(a).replace('.', ',')} a ${String(b).replace('.', ',')}` : '';
// Medições: a 1ª vem do config (15 a 31/12/2026); as seguintes vão do dia seguinte ao fim da anterior até o fim do mês
function periodos() {
  const out = (CFG.MEDICOES || [{ n: 1, ini: '2026-12-15', fim: '2026-12-31' }]).map(p => ({ ...p })), hoje = hojeISO();
  let u = out[out.length - 1];
  while (u.fim < hoje && out.length < 120) { const f = new Date(u.fim + 'T12:00:00'); f.setDate(f.getDate() + 1); u = { n: u.n + 1, ini: ISO(f), fim: ISO(new Date(f.getFullYear(), f.getMonth() + 1, 0)) }; out.push(u); }
  return out;
}
function diasDe(p) { const out = []; const d = new Date(p.ini + 'T12:00:00'); while (ISO(d) <= p.fim) { out.push(ISO(d)); d.setDate(d.getDate() + 1); } return out; }
let perSel = null; // medição escolhida na tela do pluviométrico
const insLista = k => { try { return JSON.parse(localStorage.getItem('ins_' + k) || '[]'); } catch (e) { return []; } };
const insDel = (k, rod) => { try { localStorage.setItem('ins_' + k, JSON.stringify(insLista(k).filter(r => r !== rod))); } catch (e) {} };
// Espessura só para OS de pintura (sinalização horizontal); tachas, placas, defensas etc. ficam fora (Ricardo 21/12)
const ehPintura = s => { const t = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  return !/TACHA|TACHAO|PLACA|DEFENSA|CILINDRO|BALIZ|PRISMA|SEMAFOR|PORTICO|SUPORTE|POSTE/.test(t) && /PINTUR|TINTA|TERMOPL|PLASTICO A FRIO|PRE-?FORMAD|SETA|ZEBRAD|FAIXA|LEGENDA|INSCRI|HORIZONTAL|DEMARCA/.test(t); };
// Botão Excluir rodovia nos blocos inseridos à mão (só se o bloco estiver vazio: nada lançado é apagado)
function botaoExcluir(k, rod, qtd) {
  return `<button class="bt exc" type="button" data-del="${esc(rod)}" data-k="${k}" data-n="${qtd}">Excluir rodovia</button>`;
}
function ligarExcluir() {
  tela.querySelectorAll('[data-del]').forEach(bt => bt.onclick = () => {
    const n = +bt.dataset.n, r = bt.dataset.del;
    if (n) { aviso(`Não dá para excluir: ${nomeRod(r)} já tem ${n} lançamento(s). Os dados ficam guardados.`, 5000); return; }
    insDel(bt.dataset.k, r); desenhar(); aviso(`${nomeRod(r)} saiu da lista.`);
  });
}
const insAdd = (k, rod) => { const l = insLista(k); if (!l.includes(rod)) { l.push(rod); try { localStorage.setItem('ins_' + k, JSON.stringify(l)); } catch (e) {} } };
async function rodoviasCRNOR() { const k = await carregarKm(); return [...new Set(k.t.map(t => t.r))].sort((a, b) => nomeRod(a).localeCompare(nomeRod(b), 'pt-BR', { numeric: true })); }
function caixaInserir(k, jaTem) {
  const box = document.createElement('div'); box.className = 'ins';
  box.innerHTML = `<b>Inserir rodovia</b><p>Para serviço sem OS (emergencial). O bloco entra abaixo do último.</p><div class="flt"><select aria-label="Rodovia"><option value="">Escolha a rodovia…</option></select><button class="bt pri" type="button">+ Inserir rodovia</button></div>`;
  rodoviasCRNOR().then(rs => { box.querySelector('select').insertAdjacentHTML('beforeend', rs.filter(r => !jaTem.includes(r)).map(r => `<option value="${esc(r)}">${esc(nomeRod(r))}</option>`).join('')); });
  box.querySelector('button').onclick = () => { const r = box.querySelector('select').value; if (!r) { aviso('Escolha a rodovia.'); return; } insAdd(k, r); desenhar(); setTimeout(() => { const b = tela.querySelector(`[data-rod="${CSS.escape(r)}"]`); if (b) b.scrollIntoView({ block: 'center' }); }, 50); };
  return box;
}
// ----- pluviométrico -----
function blocosPluv() {
  const m = new Map();
  EQ.blocos.forEach(b => { const x = m.get(b.rod) || { rod: b.rod, ki: Infinity, kf: -Infinity, os: [] };
    if (isFinite(+b.ki) && b.ki !== '') x.ki = Math.min(x.ki, +b.ki); if (isFinite(+b.kf) && b.kf !== '') x.kf = Math.max(x.kf, +b.kf); if (!x.os.includes(b.os)) x.os.push(b.os); m.set(b.rod, x); });
  [...EQ.pluv.map(r => r.rod), ...PLUV.map(r => r.rodovia), ...insLista('pluv')].forEach(r => { if (r && !m.has(r)) m.set(r, { rod: r, ki: '', kf: '', os: [], ins: true }); });
  return [...m.values()].map(x => ({ ...x, ki: isFinite(x.ki) ? x.ki : '', kf: isFinite(x.kf) ? x.kf : '' }));
}
function gradePluv(rod) { // { 'data|turno': { cond, mm, quem: [...], local } } e minhas marcações
  const rows = EQ.pluv.filter(r => r.rod === rod).map(r => ({ data: dmyISO(r.data), turno: r.turno, cond: r.cond, mm: r.mm, por: r.por, id: r.id }));
  const ids = new Set(rows.map(r => r.id));
  PLUV.filter(x => x.rodovia === rod && !ids.has(x.id)).sort((a, b) => a.criado.localeCompare(b.criado))
    .forEach(x => rows.push({ data: x.data, turno: x.turno, cond: x.condicao, mm: x.mm, por: USU.nome, id: x.id, local: !x.enviado }));
  const ult = {}; rows.forEach(r => { ult[r.data + '|' + r.turno + '|' + r.por] = r; });
  const g = {}, meu = {};
  Object.values(ult).forEach(r => {
    const k = r.data + '|' + r.turno; if (r.por === USU.nome) meu[k] = r;
    if (!r.cond || !RANK[r.cond]) return;
    const temMm = r.mm !== '' && r.mm != null;
    const c = g[k] || (g[k] = { cond: r.cond, mm: temMm ? +r.mm : '', quem: [], local: false });
    // entre equipes diferentes vale o MELHOR cenário (Ricardo 21/12); a chuva acompanha o lançamento escolhido
    if (RANK[r.cond] < RANK[c.cond]) { c.cond = r.cond; c.mm = temMm ? +r.mm : ''; }
    else if (RANK[r.cond] === RANK[c.cond] && temMm && (c.mm === '' || +r.mm < +c.mm)) c.mm = +r.mm;
    c.quem.push(`${r.por}: ${r.cond}`); if (r.local) c.local = true;
  });
  return { g, meu };
}
function telaPluv() {
  const ps = periodos(), hoje = hojeISO();
  if (!perSel || !ps.some(p => p.n === perSel)) perSel = (ps.find(p => p.ini <= hoje && hoje <= p.fim) || ps[ps.length - 1]).n;
  const p = ps.find(x => x.n === perSel), dias = diasDe(p), bs = blocosPluv();
  const cab = `<tr><th class="k">DIA</th>${dias.map(d => `<th class="${d === hoje ? 'hj' : ''}">${+d.slice(8)}<small>${SEM[new Date(d + 'T12:00:00').getDay()]}</small></th>`).join('')}</tr>`;
  tela.innerHTML = `<div class="t2"><h2>Pluviométrico</h2><p>Um bloco por rodovia. Vá marcando o tempo de cada turno no dia da execução. Turno sem marcação: o escritório preenche pelo RDO.</p>
    <label class="per">Medição<select id="pv-per">${ps.map(x => `<option value="${x.n}"${x.n === perSel ? ' selected' : ''}>Medição ${String(x.n).padStart(2, '0')} · ${ddmm(x.ini)} a ${ddmm(x.fim)}</option>`).join('')}</select></label></div>
    <div class="lg">${Object.entries(COND).map(([k, t]) => `<span><i class="${k}">${k}</i>${t}</span>`).join('')}</div>
    ${bs.map(b => { const { g } = gradePluv(b.rod);
      return `<div class="blk" data-rod="${esc(b.rod)}"><div class="bh"><b>${esc(nomeRod(b.rod))}</b><span>${esc([fmtKmFaixa(b.ki, b.kf), b.os.length ? 'OS ' + b.os.join(', ') : 'Sem OS'].filter(Boolean).join(' · '))}</span></div>
      <div class="tw"><table>${cab}${TURNOS.map(([t, tn]) => `<tr><td class="k">${tn}</td>${dias.map(d => { const c = g[d + '|' + t], fu = d > hoje;
        return `<td class="${c ? c.cond : ''}${d === hoje ? ' hj' : ''}${fu ? ' fu' : ''}${c && c.local ? ' lc' : ''}"${fu ? '' : ` data-d="${d}" data-t="${t}" role="button" tabindex="0" aria-label="${tn} ${ddmm(d)}${c ? ': ' + COND[c.cond] : ''}"`}>${c ? c.cond + (c.mm !== '' ? `<small>${String(c.mm).replace('.', ',')}</small>` : '') : ''}</td>`; }).join('')}</tr>`).join('')}</table></div>
      <p class="bn">Toque no turno do dia para marcar. Ponto amarelo no canto = ainda no celular.</p>${b.ins ? botaoExcluir('pluv', b.rod, EQ.pluv.filter(r => r.rod === b.rod && r.cond).length + PLUV.filter(r => r.rodovia === b.rod && r.condicao).length) : ''}</div>`; }).join('') || '<p class="vazio">Nenhuma OS com rodovia ainda. Use Inserir rodovia abaixo.</p>'}`;
  tela.appendChild(caixaInserir('pluv', bs.map(b => b.rod))); ligarExcluir();
  $('#pv-per').onchange = e => { perSel = +e.target.value; telaPluv(); };
  tela.querySelectorAll('td[data-d]').forEach(td => { const ab = () => folhaPluv(bs.find(b => b.rod === td.closest('.blk').dataset.rod), td.dataset.d, td.dataset.t);
    td.onclick = ab; td.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ab(); } }; });
  const h = tela.querySelector('th.hj'); if (h) tela.querySelectorAll('.tw').forEach(w => { w.scrollLeft = Math.max(0, h.offsetLeft - 120); });
}
let folhaAberta = false;
function folhaPluv(b, d, t) {
  const { g, meu } = gradePluv(b.rod), k = d + '|' + t, mine = meu[k], c = g[k], outros = c ? c.quem.filter(q => !q.startsWith(USU.nome + ':')) : [];
  let sel = mine && mine.cond || '';
  const v = document.createElement('div'); v.className = 'vel';
  const f = document.createElement('div'); f.className = 'sheet'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
  f.innerHTML = `<h3>${esc(nomeRod(b.rod))} · ${ddmm(d)} (${SEM[new Date(d + 'T12:00:00').getDay()].toLowerCase()}) · ${TURNOS.find(x => x[0] === t)[1]}</h3>
    <p>Como estava o tempo neste turno?${outros.length ? ` Equipe: ${esc(outros.join(', '))}.` : ''}</p>
    <div class="op">${Object.entries(COND).map(([k2, tx2]) => `<button type="button" class="${k2}${k2 === sel ? ' s' : ''}" data-c="${k2}">${k2}<span>${tx2}</span></button>`).join('')}</div>
    <label class="mm">Chuva (mm), se souber<input id="pv-mm" type="text" inputmode="decimal" value="${mine && mine.mm !== '' && mine.mm != null ? String(mine.mm).replace('.', ',') : ''}"></label>
    <div class="sb"><button type="button" class="bt" id="pv-limpa">Limpar</button><button type="button" class="bt pri" id="pv-ok">Salvar</button></div>`;
  document.body.append(v, f); folhaAberta = true;
  const fecha = () => { v.remove(); f.remove(); folhaAberta = false; };
  v.onclick = fecha;
  f.querySelectorAll('.op button').forEach(bt => bt.onclick = () => { sel = bt.dataset.c; f.querySelectorAll('.op button').forEach(x => x.classList.toggle('s', x === bt)); });
  const grava = async cond => {
    const t1 = $('#pv-mm').value.trim().replace(',', '.'), mm = t1 === '' ? '' : +t1;
    if (cond && mm !== '' && !(mm >= 0 && mm <= 500)) { aviso('Chuva em mm: número entre 0 e 500.'); return; }
    if (!cond && !mine) { fecha(); return; }
    await salvar('pluv', { id: uuid(), data: d, rodovia: b.rod, km_ini: b.ki, km_fim: b.kf, turno: t, condicao: cond, mm: cond ? mm : '', obs: '', criado: new Date().toISOString(), por: USU.nome, enviado: '', erro: '' });
    await recarregar(); fecha(); telaPluv(); aviso(cond ? `${COND[cond]} marcado.` : 'Marcação limpa.', 2500); enviar();
  };
  $('#pv-ok').onclick = () => { if (!sel) { aviso('Escolha B, IN, C ou IM.'); return; } grava(sel); };
  $('#pv-limpa').onclick = () => grava('');
  f.querySelector('.op button').focus();
}
// ----- controle de espessura -----
function blocosEsp() {
  const bs = EQ.blocos.filter(b => ehPintura(b.serv)).map(b => ({ k: 'os|' + b.os + '|' + b.item, rod: b.rod, ki: +b.ki, kf: +b.kf, os: b.os, serv: b.serv }));
  const add = r => { if (r && !bs.some(b => b.k === 'ins|' + r)) bs.push({ k: 'ins|' + r, rod: r, ki: '', kf: '', os: '', serv: '' }); };
  insLista('esp').forEach(add);
  [...EQ.esp, ...ESP.map(e => ({ rod: e.rod, os: e.os, km: e.km, bloco: e.bloco }))].forEach(e => { if (!blocoDaMed(e, bs)) add(e.rod); });
  return bs;
}
function blocoDaMed(e, bs) {
  if (e.bloco && bs.some(b => b.k === e.bloco)) return e.bloco;
  const km = kmNum(e.km), c = bs.filter(b => b.rod === e.rod && (b.os || '') === (e.os || ''));
  const b = c.find(x => isFinite(km) && x.ki !== '' && km >= x.ki - 0.5 && km <= x.kf + 0.5) || c[0];
  return b ? b.k : null;
}
function medsEsp() { // locais (com foto) + equipe (sem repetir o que este celular já tem)
  const ids = new Set(ESP.map(e => e.id));
  return [...ESP.map(e => ({ ...e, local: true })), ...EQ.esp.filter(e => !ids.has(e.id)).map(e => ({ id: e.id, rod: e.rod, km: e.km, os: e.os, cod: e.cod, cor: e.cor, elem: e.elem, loc: e.local, esp: e.esp, data: dmyISO(e.data), por: e.por, url: e.url }))];
}
let espNova = null; // formulário de nova medição aberto
function telaEsp() {
  const bs = blocosEsp(), ms = medsEsp(), urls = [];
  ms.forEach(m => { m._b = blocoDaMed(m, bs); });
  tela.innerHTML = `<div class="t2"><h2>Controle de Espessura</h2><p>Os blocos das OS de pintura já vêm prontos. Para serviço emergencial sem OS, use Inserir rodovia.</p></div>
    ${bs.map(b => { const lst = ms.filter(m => m._b === b.k).sort((x, y) => String(y.data).localeCompare(String(x.data)));
      return `<div class="bk" data-rod="${esc(b.rod)}"><div class="bh"><b>${esc(nomeRod(b.rod))}${b.ki !== '' ? ' · ' + esc(fmtKmFaixa(b.ki, b.kf)) : ''}</b><span>${esc(b.os ? 'OS ' + b.os + (b.serv ? ' · ' + b.serv.toLowerCase() : '') : 'Sem OS · emergencial')}</span></div>
      ${lst.map(m => { const mt = matDe(m.cod); let im = '<div class="im eq" aria-hidden="true"></div>';
        if (m.local && m.blob) { const u = URL.createObjectURL(m.blob); urls.push(u); im = `<button type="button" class="im" style="background-image:url('${u}')" data-u="${u}" aria-label="Ver foto"></button>`; }
        else if (m.url) im = `<a class="im eq" href="${esc(m.url)}" target="_blank" rel="noopener" aria-label="Abrir foto no Drive"></a>`;
        return `<div class="r">${im}<div><b>km ${esc(m.km || '—')} · ${esc(m.cor)}${m.elem ? ' · ' + esc(m.elem) : ''}${m.loc ? ' · ' + esc(m.loc) : ''}</b><small>${esc(m.cod)} · ${esc(mt ? mt[1].toLowerCase() : '')} · ${esc(mt && mt[2] ? espTxt(mt) : m.esp ? String(m.esp).replace('.', ',') + ' mm' : '')} · ${m.data ? esc(ddmm(String(m.data).slice(0, 10))) : ''} ${esc(m.por || '')}</small>${m.erro ? `<small style="color:#B83832">Falhou: ${esc(m.erro)}</small>` : ''}</div>
        <span class="tag ${m.local ? (m.enviado ? 'ok' : m.erro ? 'erro' : 'fila') : 'ok'}">${m.local ? (m.enviado ? 'Enviado' : m.erro ? 'Tentar de novo' : 'No celular') : 'Enviado'}</span></div>`; }).join('') || '<p class="nada">Nenhuma medição ainda.</p>'}
      <button class="bt pri add" type="button" data-b="${esc(b.k)}">+ Nova medição de espessura</button>${b.os ? '' : botaoExcluir('esp', b.rod, lst.length)}</div>`; }).join('') || '<p class="vazio">Nenhuma OS ainda. Use Inserir rodovia abaixo.</p>'}`;
  tela.appendChild(caixaInserir('esp', bs.filter(b => !b.os).map(b => b.rod))); ligarExcluir();
  tela.querySelectorAll('.add').forEach(bt => bt.onclick = () => { const b = bs.find(x => x.k === bt.dataset.b); espNova = { b, foto: null, cod: '', cor: '', outra: '', elem: '', elemOutro: '', local: '', localOutro: '', esp: '', obs: '' }; telaEspNova(); tela.scrollTop = 0; });
  tela.querySelectorAll('.r button.im').forEach(bt => bt.onclick = () => verFoto('Espessura', bt.dataset.u));
}
function telaEspNova() {
  const n = espNova, b = n.b, ft = n.foto, mt = matDe(n.cod);
  const CORES = [['Branco', '#fff'], ['Amarelo', '#FFF3B0'], ['Vermelho', '#F6D6D4'], ['Azul', '#D6E2F6'], ['Outras', '#fff']];
  if (n._u) URL.revokeObjectURL(n._u); n._u = ft ? URL.createObjectURL(ft.blob) : '';
  tela.innerHTML = `<div class="f card"><div><h2>Nova medição de espessura</h2><p class="sub">Foto do paquímetro sobre a sinalização. Data, coordenadas, rodovia e km entram sozinhos pela foto.</p></div>
    <div class="lb">Foto da medição<div class="foto"><button type="button" class="im" id="e-ver" ${ft ? `style="background-image:url('${n._u}')"` : 'disabled'} aria-label="${ft ? 'Ver foto' : 'Sem foto'}">${ft ? '' : 'Sem foto'}</button><div class="bts"><button type="button" id="e-cam">Câmera</button><button type="button" id="e-gal">Galeria</button>
      ${ft ? `<dl class="auto"><dt>Data</dt><dd>${esc(fmtData(ft.data))}</dd><dt>Latitude</dt><dd>${coord(ft.lat)}</dd><dt>Longitude</dt><dd>${coord(ft.lon)}</dd><dt>Rodovia</dt><dd>${esc(nomeRod(ft.rod || '—'))}</dd><dt>KM</dt><dd>${esc(ft.km || '—')}</dd>${ft.alertas.length ? `<span class="al">${esc(ft.alertas.join('; '))}</span>` : '<span class="ok">GPS da foto conferido</span>'}</dl>` : ''}</div></div></div>
    <div class="lb">Material aplicado<button type="button" class="mat" id="e-mat">${mt ? `<span class="c">${esc(mt[0])}</span><span>${esc(mt[1])}</span><span class="e">${mt[2] ? esc(mt[2]) + ' mm' : '<span class="q">digitar</span>'}<small>do contrato</small></span>` : '<span class="c">Cód.</span><span>Toque para escolher o material</span><span class="e">mm<small>do contrato</small></span>'}</button></div>
    ${mt && !mt[2] ? `<label>Espessura do contrato (mm)<input id="e-esp" inputmode="decimal" maxlength="5" placeholder="Ex.: 3,0" value="${esc(n.esp)}"><small class="sub">Este material não tem espessura no edital. Digite a combinada até a fiscalização definir.</small></label>` : ''}
    <div class="lb">Bloco<div class="mat um"><span><b>${esc(nomeRod(b.rod))}${b.ki !== '' ? ' · ' + esc(fmtKmFaixa(b.ki, b.kf)) : ''}</b> · ${esc(b.os ? 'OS ' + b.os : 'Sem OS')}</span></div></div>
    <div class="lb">Cor<div class="cor5">${CORES.map(([c, bg]) => `<button type="button" data-c="${c}" style="background:${bg}"${n.cor === c ? ' class="s"' : ''}>${c}</button>`).join('')}</div>
      <div class="outra"${n.cor === 'Outras' ? '' : ' hidden'}><input id="e-outra" maxlength="22" placeholder="Digite a cor" value="${esc(n.outra)}"></div></div>
    ${[['Elemento', 'elem', ELEMENTOS, 'Digite o elemento'], ['Local', 'local', LOCAIS, 'Digite o local']].map(([t, f, ops, ph]) => `<div class="lb">${t}<div class="ops6" data-f="${f}">${ops.map(o => `<button type="button" data-v="${o}"${n[f] === o ? ' class="s"' : ''}>${o}</button>`).join('')}</div>
      <div class="outra"${n[f] === 'Outro' ? '' : ' hidden'}><input id="e-${f}-o" maxlength="30" placeholder="${ph}" value="${esc(n[f + 'Outro'])}"></div></div>`).join('')}
    <label>Observação<textarea id="e-obs" rows="2" maxlength="200" placeholder="Opcional">${esc(n.obs)}</textarea></label>
    <div class="two"><button type="button" class="bt" id="e-volta">Cancelar</button><button type="button" class="bt pri" id="e-salva">Salvar no celular e enviar</button></div></div>`;
  const lerCampos = () => { n.outra = $('#e-outra').value; n.obs = $('#e-obs').value; n.elemOutro = $('#e-elem-o').value; n.localOutro = $('#e-local-o').value; if ($('#e-esp')) n.esp = $('#e-esp').value; };
  $('#e-cam').onclick = () => { lerCampos(); alvo = { esp: true, origem: 'Câmera' }; const i = $('#in-cam'); i.value = ''; i.click(); };
  $('#e-gal').onclick = () => { lerCampos(); alvo = { esp: true, origem: 'Galeria' }; const i = $('#in-gal'); i.value = ''; i.click(); };
  if (ft) $('#e-ver').onclick = () => verFoto('Espessura', n._u);
  $('#e-mat').onclick = () => { lerCampos(); folhaMaterial(); };
  tela.querySelectorAll('.cor5 button').forEach(bt => bt.onclick = () => { lerCampos(); n.cor = bt.dataset.c; tela.querySelectorAll('.cor5 button').forEach(x => x.classList.toggle('s', x === bt)); tela.querySelector('.outra').hidden = n.cor !== 'Outras'; if (n.cor === 'Outras') $('#e-outra').focus(); });
  tela.querySelectorAll('.ops6').forEach(g => g.querySelectorAll('button').forEach(bt => bt.onclick = () => { lerCampos(); const f = g.dataset.f; n[f] = bt.dataset.v;
    g.querySelectorAll('button').forEach(x => x.classList.toggle('s', x === bt)); const o = g.nextElementSibling; o.hidden = n[f] !== 'Outro'; if (!o.hidden) o.querySelector('input').focus(); }));
  $('#e-volta').onclick = () => { espNova = null; telaEsp(); };
  $('#e-salva').onclick = async () => {
    lerCampos();
    const cor = n.cor === 'Outras' ? n.outra.trim() : n.cor;
    if (!ft) { aviso('Tire a foto do paquímetro (Câmera ou Galeria).'); return; }
    if (!n.cod) { aviso('Escolha o material aplicado.'); return; }
    if (!cor) { aviso(n.cor === 'Outras' ? 'Digite a cor.' : 'Escolha a cor.'); return; }
    let esp = '';
    if (!mt[2]) { const e = parseFloat(String(n.esp).replace(',', '.')); if (!(e > 0 && e <= 20)) { aviso('Digite a espessura do contrato em mm (ex.: 3,0).'); return; } esp = String(e); }
    const elem = n.elem === 'Outro' ? n.elemOutro.trim() : n.elem, local = n.local === 'Outro' ? n.localOutro.trim() : n.local;
    if (!elem) { aviso(n.elem === 'Outro' ? 'Digite o elemento.' : 'Escolha o elemento.'); return; }
    if (!local) { aviso(n.local === 'Outro' ? 'Digite o local.' : 'Escolha o local.'); return; }
    await salvar('esp', { id: uuid(), bloco: b.k, os: b.os || '', rod: ft.rod || b.rod, km: ft.km || '', lat: ft.lat, lon: ft.lon, acc: ft.acc, data: ft.data, origem: ft.origem, alertas: ft.alertas,
      cod: n.cod, cor: n.cor === 'Outras' ? 'Outras: ' + cor : cor, elem: n.elem === 'Outro' ? 'Outro: ' + elem : elem, loc: n.local === 'Outro' ? 'Outro: ' + local : local, esp, obs: n.obs.trim(), blob: ft.blob, criado: new Date().toISOString(), por: USU.nome, enviado: '', erro: '' });
    if (n._u) URL.revokeObjectURL(n._u);
    espNova = null; await recarregar(); telaEsp(); aviso(navigator.onLine && CFG.API_URL ? 'Medição guardada. Enviando.' : 'Medição guardada no celular.'); enviar();
  };
}
function folhaMaterial() {
  const v = document.createElement('div'); v.className = 'vel';
  const f = document.createElement('div'); f.className = 'sheet alta'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
  f.innerHTML = `<h3>Material aplicado</h3><p>Espessura do contrato à direita.</p><div class="lh"><span>CÓD. AUXILIAR</span><span>MATERIAL</span><span style="text-align:right">ESP.</span></div>
    ${MAT_ESP.map(m => `<button type="button" class="li${m[0] === espNova.cod ? ' s' : ''}" data-c="${m[0]}"><span class="c">${m[0]}</span><span>${esc(m[1])}</span><span class="e${m[2] ? '' : ' q'}">${m[2] ? m[2] + ' mm' : 'digitar'}</span></button>`).join('')}`;
  document.body.append(v, f);
  const fecha = () => { v.remove(); f.remove(); };
  v.onclick = fecha;
  f.querySelectorAll('.li').forEach(bt => bt.onclick = () => { espNova.cod = bt.dataset.c; fecha(); telaEspNova(); });
  const s = f.querySelector('.li.s') || f.querySelector('.li'); s.focus();
}
async function recebeuEsp(arq, ev) {
  const { origem } = alvo; alvo = null; if (!espNova) return;
  aviso('Lendo a foto…', 2000);
  let lat = null, lon = null, acc = null, data = null; const alertas = [];
  if (origem === 'Galeria') {
    const ex = await lerExif(arq); lat = ex.lat; lon = ex.lon; data = ex.data;
    if (lat == null) alertas.push('Foto da galeria sem GPS');
    if (!data) { alertas.push('Foto da galeria sem data'); data = new Date(arq.lastModified || Date.now()).toISOString(); }
  } else {
    const g = await alvo_gps(ev); data = new Date().toISOString();
    if (g) { lat = g.lat; lon = g.lon; acc = g.acc; } else alertas.push('GPS indisponível na hora da foto');
  }
  let rod = '', km = '';
  if (lat != null) {
    await carregarKm(); const k = kmDe(lat, lon, 500);
    if (k) { rod = k.rod; km = fmtKm(k.km); const b = espNova.b;
      if (rod !== b.rod) alertas.push(`Foto na ${nomeRod(rod)}, bloco é ${nomeRod(b.rod)}`);
      else if (b.ki !== '' && (k.km < b.ki - 0.5 || k.km > b.kf + 0.5)) alertas.push('Foto fora do trecho da OS'); }
    else alertas.push('Foto longe das rodovias da CRNOR');
  }
  const blob = await reduzir(arq);
  espNova.foto = { blob, data, lat, lon, acc, origem, alertas, rod, km };
  if (aba === 'esp') telaEspNova();
}
function sessaoVencida() {
  USU = null; limparLocal();
  aviso('Seu acesso venceu ou foi bloqueado pelo escritório. Entre de novo; as fotos guardadas continuam no celular.', 7000);
  telaLogin();
}
function marcarAba() { const at = aba === 'pontos' ? 'mapa' : aba; document.querySelectorAll('.abas button').forEach(b => b.dataset.a === at ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); }
function desenhar() {
  if (mapa) { pararPosicao(); mapa.remove(); mapa = null; }
  if (aba === 'pontos') novoPonto ? telaNovo() : pontoAberto ? telaPonto() : telaPontos();
  else if (aba === 'mapa') telaMapa();
  else if (aba === 'rdo') RDO.desenhar();
  else if (aba === 'retro') estAberta ? telaEstacao() : telaRetro();
  else if (aba === 'pluv') telaPluv();
  else if (aba === 'esp') espNova ? telaEspNova() : telaEsp();
  else telaEnvios();
}
document.querySelectorAll('.abas button').forEach(b => b.onclick = () => { if (b.dataset.a === 'rdo' && aba === 'rdo') return RDO.paraHome(); aba = b.dataset.a; pontoAberto = null; novoPonto = null; if (aba === 'mapa') { let v = ''; try { v = localStorage.getItem('mapa_modo'); } catch (e) {} aba = v === 'pontos' ? 'pontos' : 'mapa'; } if (aba !== 'retro') estAberta = null; if (aba !== 'esp') espNova = null; marcarAba(); desenhar(); });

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
function limparLocal() { RDO.sair(); abriu = false; aba = 'pontos'; pontoAberto = null; novoPonto = null; if (db) tx('cfg', 'readwrite', s => { s.delete('rdo_srv'); s.delete('rdo_os'); s.delete('rdo_func'); }).catch(() => {}); try { ['usu', 'pontos', 'retro', 'eq_pe'].forEach(k => localStorage.removeItem(k)); EQ = { pluv: [], esp: [], blocos: [] }; } catch (e) {} if (db) tx('cfg', 'readwrite', s => s.delete('envio')).catch(() => {}); }
// Abas conforme o perfil do cadastro (o servidor também confere cada pedido). Devolve true se a aba atual mudou.
function ajustarAbas() {
  const ve = a => a === 'envios' || (a === 'retro' ? tem('retro') : a === 'pluv' ? tem('pluv') : a === 'esp' ? tem('esp') : a === 'rdo' ? tem('rdo') : tem('campo'));
  document.querySelectorAll('.abas button').forEach(b => { b.hidden = !ve(b.dataset.a); });
  const antes = aba;
  if (!ve(aba)) aba = ['rdo', 'pontos', 'retro', 'esp', 'pluv', 'envios'].find(ve);
  marcarAba();
  return aba !== antes;
}
// v19: o endereço do servidor fica guardado em dois lugares (localStorage e IndexedDB). Se faltar nos dois, o app NÃO entra no modo
// demonstração (que mostrava um trecho fictício da SC-108): pede para abrir o link de instalação. Demonstração só com ?demo no endereço.
async function garantirServidor() {
  try {
    if (CFG.API_URL) { const id = (CFG.API_URL.match(/\/s\/([A-Za-z0-9_-]{20,120})\//) || [])[1]; if (id) await salvar('cfg', { k: 'api', id }); return; }
    const a = await pegar('cfg', 'api'), e = await pegar('cfg', 'envio');
    const id = (a && a.id) || ((e && e.api || '').match(/\/s\/([A-Za-z0-9_-]{20,120})\//) || [])[1];
    if (id) { CFG.API_URL = 'https://script.google.com/macros/s/' + id + '/exec'; try { localStorage.setItem('api_id', id); } catch (x) {} }
  } catch (x) {}
}
function semServidor() {
  $('#abas').hidden = true; window.addEventListener('hashchange', () => { if (/(?:^#|&)s=/.test(location.hash)) location.reload(); });
  tela.innerHTML = `<div class="vazio" style="padding:24px 18px;text-align:left;line-height:1.5"><b style="font-size:17px">Falta o endereço do servidor neste celular</b><br><br>Abra no Chrome o link do app que o escritório enviou (o que termina com <b>#s=</b>…). Ele grava o endereço e o app volta a funcionar com os trechos e pontos das OS.<br><br><b>Não desinstale o app e não limpe os dados do Chrome</b>: as fotos que estiverem guardadas continuam no celular e sobem depois.</div>`;
}
// Aba RDO (rdo/rdo.js): recebe daqui o banco do celular, o GPS, a câmera e a conversa com o servidor
const RDO = window.RDO;
RDO.ligar({
  tela, aviso, fechaAviso: () => { $('#aviso').hidden = true; }, salvar, pegar, todos, uuid, gps, nomeRod, verFoto,
  apagar: (st, k) => tx(st, 'readwrite', s => { s.delete(k); }), usu: () => USU, tem: () => tem('rdo'), aba: () => aba, api: () => CFG.API_URL, online: () => navigator.onLine,
  post: async corpo => (await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...corpo, token: (USU || {}).token || '' }) })).json(),
  b64: blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(blob); }),
  mandar: () => { contarFila(); enviar(); }, rodovias: rodoviasCRNOR,
  kmDe: async (lat, lon) => { await carregarKm(); const k = kmDe(lat, lon, 500); return k && { rod: k.rod, km: fmtKm(k.km) }; },
  pegarFoto: (origem, cb) => { alvo = { rdo: cb, origem }; const i = origem === 'Câmera' ? $('#in-cam') : $('#in-gal'); i.value = ''; i.click(); }
});
let abriu = false;
async function iniciar() {
  $('#abas').hidden = false; $('#quem').textContent = USU.nome;
  // abas conforme o perfil do cadastro (o servidor também confere cada pedido)
  ajustarAbas();
  if (tem('campo')) { if (!(await carregarPontos())) return; } else DADOS = { os: [] };
  if (!(await carregarRetro())) return;
  ajustarAbas();
  ultimaAtualizacao = Date.now(); guardarCfgEnvio();
  if (!abriu && tem('rdo')) aba = 'rdo'; else if (!abriu && visao && tem('campo')) aba = visao; // quem tem RDO abre na aba RDO; os demais, onde pararam
  abriu = true; marcarAba();
  await RDO.iniciar(); await recarregar(); desenhar(); enviar();
  if (CFG.API_URL) setTimeout(atualizarPontos, 1500); // seções novas da planilha de Permissões, blocos das OS e lançamentos da equipe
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
  await garantirServidor();
  if (!CFG.API_URL && !DEMO) { semServidor(); return; }
  if (USU && (!USU.expira || USU.expira < Date.now())) { USU = null; try { localStorage.removeItem('usu'); } catch (e) {} }
  USU ? iniciar() : telaLogin();
})();
}
