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
    const r = indexedDB.open('campo-ct071', 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('fotos')) { const f = d.createObjectStore('fotos', { keyPath: 'id' }); f.createIndex('ponto', 'ponto'); }
      if (!d.objectStoreNames.contains('reg')) d.createObjectStore('reg', { keyPath: 'ponto' });
      if (!d.objectStoreNames.contains('retro')) d.createObjectStore('retro', { keyPath: 'id' }); // medições de retrorrefletividade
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
let RETRO = null, MED = []; // estações de retro (perfil Retro) e medições guardadas no celular
const tem = p => !!USU && (USU.perfis || ['campo']).includes(p);
try { USU = JSON.parse(localStorage.getItem('usu') || 'null'); abertos = new Set(JSON.parse(localStorage.getItem('abertos') || '[]')); } catch (e) {}
const pontos = () => DADOS.os.flatMap(o => o.itens.flatMap(it => it.pts.map(p => ({ ...p, it, os: o }))));
function situacao(pid, layout) {
  const fs = FOTOS.filter(f => f.ponto === pid);
  const temA = fs.some(f => f.slot[0] === 'A'), temD = fs.some(f => f.slot[0] === 'D');
  return temA && temD ? 'ok' : temA ? 'antes' : 'sem';
}
async function recarregar() { FOTOS = await todos('fotos'); REG = Object.fromEntries((await todos('reg')).map(r => [r.ponto, r])); MED = await todos('retro'); contarFila(); }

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
  const n = FOTOS.filter(f => !f.enviado).length + MED.filter(m => !m.enviado).length, i = $('#fila');
  i.hidden = !n; i.textContent = n;
}
let enviando = false;
async function enviar() {
  if (enviando || !navigator.onLine || !USU) return;
  const fila = FOTOS.filter(f => !f.enviado), filaR = MED.filter(m => !m.enviado);
  if (!fila.length && !filaR.length) return;
  if (!CFG.API_URL) { if (aba === 'envios') desenhar(); return; } // modo demonstração: fica no celular
  enviando = true;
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
      const corpo = { acao: 'foto', token: USU.token || '', id: f.id, ponto: f.ponto, slot: f.slot, rotulo: f.rotulo, origem: f.origem,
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
addEventListener('online', () => { rede(); aviso('Sinal de volta. Enviando as fotos guardadas.'); enviar(); });
addEventListener('offline', () => { rede(); aviso('Sem sinal. As fotos ficam guardadas no celular.'); });
setInterval(enviar, 60000);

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
async function recebeu(e) {
  const arq = e.target.files[0]; if (!arq || !alvo) return;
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
  let h = '';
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
}
let pontoAberto = null;
function abrirPonto(pid) { pontoAberto = pid; desenhar(); tela.scrollTop = 0; }
function telaPonto() {
  const p = pontos().find(x => x.id === pontoAberto); if (!p) { pontoAberto = null; return desenhar(); }
  const urls = [];
  const slot = ([k, rot]) => {
    const f = FOTOS.find(x => x.ponto === p.id && x.slot === k);
    let bg = ''; if (f) { const u = URL.createObjectURL(f.blob); urls.push(u); bg = `style="background-image:url(${u})"`; }
    const bloq = k[0] === 'D' && !FOTOS.some(x => x.ponto === p.id && x.slot === 'A' + k[1]);
    return `<div class="slot"><div class="ft" ${bg}><em>${esc(rot)}</em>${f ? `<small>${esc(f.origem)} · ${fmtData(f.data)}${f.enviado ? ' · enviada' : ' · no celular'}</small>` : ''}${f && f.alertas.length ? '<span class="al">alerta</span>' : ''}</div>
      <div class="bts"><button data-s="${k}" data-o="Câmera" ${bloq ? 'disabled' : ''}>${ICO.cam}Câmera</button><button data-s="${k}" data-o="Galeria" ${bloq ? 'disabled' : ''}>${ICO.gal}Galeria</button></div></div>`;
  };
  const reg = REG[p.id] || {};
  const als = FOTOS.filter(f => f.ponto === p.id).flatMap(f => f.alertas.map(a => `${f.rotulo}: ${a}`));
  tela.innerHTML = `<div class="vol"><button id="volta" aria-label="Voltar">‹</button><div><b>${esc(p.it.rod)} km ${esc(p.km)}</b><span>${esc(p.it.serv)} · ${ST[situacao(p.id)].t}</span></div></div>
   <div class="slots">${slotsDe(p.it.layout).map(slot).join('')}</div>
   ${als.length ? `<div class="card pad" style="margin:0 14px 14px;border-color:#F6882A"><b>Alertas para o escritório conferir</b><br>${als.map(esc).join('<br>')}</div>` : ''}
   <div class="card form"><label>Quantidade executada (opcional)<input id="r-qtd" inputmode="decimal" value="${esc(reg.qtd || '')}" placeholder="Ex.: 120 un ou 85,5 m²"></label>
   <label>Observação<textarea id="r-obs" rows="2" placeholder="Interferências, chuva, faltou material…">${esc(reg.obs || '')}</textarea></label></div>
   <h3 class="h3">Carimbo do relatório</h3>
   <dl class="card carimbo">${[['Local', p.it.rod], ['KM', p.km], ['Serviço', 'Implantação'], ['Material', p.it.mat], ['Coordenadas', coord(p.lat) + ' / ' + coord(p.lon)], ['Encarregado', USU.nome], ['OS', p.os.id], ['Trecho', p.tr]].map(r => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('')}</dl>`;
  $('#volta').onclick = () => { urls.forEach(URL.revokeObjectURL); pontoAberto = null; desenhar(); };
  tela.querySelectorAll('.bts button').forEach(b => b.onclick = () => escolher(p.id, b.dataset.s, b.dataset.o));
  const guarda = () => salvar('reg', { ponto: p.id, qtd: $('#r-qtd').value, obs: $('#r-obs').value, em: new Date().toISOString() }).then(recarregar);
  $('#r-qtd').onchange = guarda; $('#r-obs').onchange = guarda;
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
    it.pts.forEach(p => L.circleMarker([p.lat, p.lon], { radius: 9, color: '#fff', weight: 2, fillColor: ST[situacao(p.id)].c, fillOpacity: 1 }).addTo(mapa).on('click', () => { aba = 'pontos'; marcarAba(); abrirPonto(p.id); }));
  }));
  mapa.fitBounds(L.featureGroup(grupo).getBounds(), { padding: [30, 30], animate: false });
  seguirPosicao();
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
function telaEnvios() {
  const fs = [...FOTOS].sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const n = fs.filter(f => !f.enviado).length;
  const urls = [];
  tela.innerHTML = `<div class="pad"><h2 style="margin:0 0 4px;font-size:20px">Envios</h2>
    <p style="margin:0;color:var(--mute)">${n ? `${n} foto(s) guardadas no celular.` : 'Todas as fotos foram enviadas.'}${tem('retro') ? ` ${MED.filter(m => !m.enviado).length} medição(ões) de retro no celular.` : ''} ${CFG.API_URL ? '' : 'Modo demonstração: as fotos ficam só neste celular.'}</p>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="bt pri" id="mandar" ${!n || !navigator.onLine || !CFG.API_URL ? 'disabled' : ''}>Enviar agora</button><button class="bt" id="sair">Trocar usuário</button></div></div>
    ${fs.map(f => { const u = URL.createObjectURL(f.blob); urls.push(u);
      return `<div class="env"><img src="${u}" alt=""><div><b>${esc(f.rod)} km ${esc(f.km)}</b> · ${esc(f.rotulo)}<small>${esc(f.origem)} · ${fmtData(f.data)}${f.alertas.length ? ' · ' + esc(f.alertas.join('; ')) : ''}</small>${f.erro ? `<small style="color:#B83832">Falhou: ${esc(f.erro)}</small>` : ''}</div>
      <span class="tag ${f.enviado ? 'ok' : f.erro ? 'erro' : 'fila'}">${f.enviado ? 'Enviada' : f.erro ? 'Tentar de novo' : 'No celular'}</span></div>`; }).join('') || '<p class="vazio">Nenhuma foto ainda. Abra um ponto na aba Pontos para começar.</p>'}`;
  if (tem('retro') && MED.length) tela.insertAdjacentHTML('beforeend', '<h3 class="h3">Medições de retro</h3>' + [...MED].sort((a, b) => b.data.localeCompare(a.data)).map(m =>
    `<div class="env"><div class="rv">${esc(Math.round(m.media))}</div><div><b>${esc(m.rodovia)} km ${esc(m.km)}</b> · ${esc(m.marca)}<small>${esc(m.aval)} · ${m.leituras.length} leituras · ${fmtData(m.data)}</small>${m.erro ? `<small style="color:#B83832">Falhou: ${esc(m.erro)}</small>` : ''}</div>
    <span class="tag ${m.enviado ? 'ok' : m.erro ? 'erro' : 'fila'}">${m.enviado ? 'Enviada' : m.erro ? 'Tentar de novo' : 'No celular'}</span></div>`).join(''));
  $('#mandar').disabled = !(n || MED.some(m => !m.enviado)) || !navigator.onLine || !CFG.API_URL;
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
const medDe = (eid, k, aval) => MED.filter(m => m.estacao === eid && m.mk === k && m.aval === aval).sort((a, b) => b.data.localeCompare(a.data))[0];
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
      .addTo(mapaR).bindTooltip(esc(`km ${e.km}`)).on('click', () => { estAberta = e.id; desenhar(); }));
  });
  mapaR.fitBounds(L.featureGroup(g).getBounds(), { padding: [20, 20], animate: false });
  fetch('dados/rodovias.json').then(r => r.json()).then(rs => { if (mapa === mapaR) rs.forEach(t => L.polyline(t.g, { color: '#3C3C3C', weight: 2, opacity: .6 }).addTo(mapaR)); }).catch(() => {});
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
      <div class="mres"><button class="bt pri salvar" type="button">Salvar ${esc(m.t.toLowerCase())}</button>${ult ? `<small class="mut">Salvo ${fmtData(ult.data)} · ${ult.enviado ? 'enviado' : 'no celular'}</small>` : ''}</div></div>`;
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
        equip: cc.equip, cert: cc.cert, incerteza: cc.incerteza || '', data_aplic: aval === 'INICIAL' ? cc.aplic[e.t.id] : '', obs: ($('#r-ob') || {}).value || '', enviado: '', erro: '' };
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
function sessaoVencida() {
  USU = null; limparLocal();
  aviso('Seu acesso venceu ou foi bloqueado pelo escritório. Entre de novo; as fotos guardadas continuam no celular.', 7000);
  telaLogin();
}
function marcarAba() { document.querySelectorAll('.abas button').forEach(b => b.dataset.a === aba ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); }
function desenhar() {
  if (mapa) { pararPosicao(); mapa.remove(); mapa = null; }
  if (aba === 'pontos') pontoAberto ? telaPonto() : telaPontos();
  else if (aba === 'mapa') telaMapa();
  else if (aba === 'retro') estAberta ? telaEstacao() : telaRetro();
  else telaEnvios();
}
document.querySelectorAll('.abas button').forEach(b => b.onclick = () => { aba = b.dataset.a; if (aba !== 'pontos') pontoAberto = null; if (aba !== 'retro') estAberta = null; marcarAba(); desenhar(); });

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
function limparLocal() { try { ['usu', 'pontos', 'retro'].forEach(k => localStorage.removeItem(k)); } catch (e) {} }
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
  await recarregar(); desenhar(); enviar();
}
(async () => {
  rede();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  try { await abrirDB(); } catch (e) { tela.innerHTML = '<p class="vazio">Este celular não permitiu guardar dados. Abra o app pelo Chrome atualizado.</p>'; return; }
  if (USU && (!USU.expira || USU.expira < Date.now())) { USU = null; try { localStorage.removeItem('usu'); } catch (e) {} }
  USU ? iniciar() : telaLogin();
})();
}
