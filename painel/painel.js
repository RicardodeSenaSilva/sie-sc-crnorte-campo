// Painel web SIE/SC CRNORTE – dados reais do app de campo (login pelo canal 'painel').
// O endereço do servidor não fica no repositório: vem do link (#s=...) ou do que o app já guardou neste navegador.
{
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uniq = a => [...new Set(a)].filter(Boolean);
const fmtKm = k => { const i = Math.floor(k), m = Math.round((k - i) * 1000); return i + '+' + String(m).padStart(3, '0'); };
const kmNum = s => { const m = String(s).match(/^(\d+)\+(\d{1,3})$/); return m ? Number(m[1]) + Number(m[2]) / 1000 : Number(String(s).replace(',', '.')); };
const dia = iso => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; const z = new Date(d.getTime() - 3 * 36e5); return z.toISOString().slice(0, 10); }; // data em Brasília
const fmtD = s => s ? s.split('-').reverse().join('/') : '';
const fmtDH = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const coord = v => v == null || v === '' ? '—' : Number(v).toFixed(6).replace('.', ',');
function toast(t, ms = 3500) { const a = $('toast'); a.textContent = t; a.hidden = false; clearTimeout(toast.h); if (ms) toast.h = setTimeout(() => a.hidden = true, ms); }

// ---------- servidor ----------
let API = '';
try {
  const m = location.hash.match(/(?:^#|&)s=([A-Za-z0-9_-]{20,120})/);
  if (m) { localStorage.setItem('api_id', m[1]); history.replaceState(null, '', location.pathname + '#mapa'); }
  const id = localStorage.getItem('api_id'); if (id) API = 'https://script.google.com/macros/s/' + id + '/exec';
} catch (e) {}
async function chamar(corpo) {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) });
  return r.json();
}
let USU = null;
try { USU = JSON.parse(localStorage.getItem('painel_usu') || 'null'); if (USU && Date.parse(USU.expira) < Date.now()) USU = null; } catch (e) {}

// ---------- estado ----------
const ST = { sem: { t: 'Sem fotos', s: 'Sem fotos', c: '#B83832' }, antes: { t: 'Com foto do ANTES', s: 'ANTES feito', c: '#F6882A' }, ok: { t: 'Executado (ANTES e DEPOIS)', s: 'Executado', c: '#2E7D32' } };
const COR_EXTRA = '#7B1FA2';
function medicoes() { // Medição 01 = 15/12 a 31/12/2026; depois mês a mês até o mês atual
  const l = [{ id: '01', t: 'Medição 01 · 15/12 a 31/12/2026', de: '2026-12-15', ate: '2026-12-31' }];
  const hoje = new Date(); let a = 2027, m = 1, n = 2;
  while (new Date(a, m - 1, 1) <= hoje) { const fim = new Date(a, m, 0).getDate(), mm = String(m).padStart(2, '0');
    l.push({ id: String(n).padStart(2, '0'), t: `Medição ${String(n).padStart(2, '0')} · 01/${mm} a ${fim}/${mm}/${a}`, de: `${a}-${mm}-01`, ate: `${a}-${mm}-${fim}` }); n++; m++; if (m > 12) { m = 1; a++; } }
  return l;
}
const MED = medicoes();
function slotsDe(layout) {
  if (/Vertical/.test(layout)) return ['ANTES', 'DEPOIS frente', 'DEPOIS verso'];
  if (/Longitudinal/.test(layout)) return ['ANTES 1', 'DEPOIS 1', 'ANTES 2', 'DEPOIS 2'];
  return ['ANTES', 'DEPOIS'];
}
let D = null, T = [], P = [];
function montar(d) {
  D = d; T = []; P = [];
  if (!D.pluv && D.diario) D.pluv = D.diario.pluv; // o diário usa as marcações do pluviométrico mesmo sem a seção dele
  const porPonto = {};
  (d.fotos || []).forEach(f => { (porPonto[f.ponto] = porPonto[f.ponto] || []).push(f); });
  const osList = ((d.pontos || {}).os || []);
  osList.forEach(o => o.itens.forEach(it => T.push({ ...it, os: o.id, osData: o.data })));
  (d.extras || []).forEach(x => T.push({ id: x.id, os: x.os || 'SEM OS', extra: x, rod: x.rod, serv: x.serv, layout: x.layout, cor: COR_EXTRA, desc: x.desc,
    qtd: 'Ponto adicional criado por ' + (x.por || '—') + (x.solicitante ? ' · pedido por ' + x.solicitante : ''), mat: x.mat, ki: x.km, kf: x.km, g: [],
    pts: [{ id: x.id, km: fmtKm(x.km), lat: x.lat, lon: x.lon, tr: x.trecho }] }));
  T.forEach(t => t.pts.forEach(p => {
    const fs = (porPonto[p.id] || []).sort((a, b) => String(a.data || a.recebido).localeCompare(String(b.data || b.recebido)));
    const ult = {}; fs.forEach(f => { ult[f.rotulo] = f; }); // a última foto de cada posição vale
    const temA = Object.keys(ult).some(r => /^ANTES/.test(r)), temD = Object.keys(ult).some(r => /^DEPOIS/.test(r));
    const st = temA && temD ? 'ok' : temA ? 'antes' : 'sem';
    const ref = fs.filter(f => /^DEPOIS/.test(f.rotulo)).pop() || fs[fs.length - 1];
    P.push({ id: p.id, t: t.id, os: t.os, rod: t.rod, serv: t.serv, layout: t.layout, mat: t.mat, km: p.km, k: kmNum(p.km), lat: p.lat, lon: p.lon, tr: p.tr,
      fotos: ult, st, dt: ref ? dia(ref.data || ref.recebido) : '', enc: ref ? ref.encarregado : '', extra: !!t.extra,
      alertas: fs.filter(f => f.alertas).map(f => f.rotulo + ': ' + f.alertas), qtd: (fs.filter(f => f.qtd).pop() || {}).qtd || '', obs: (fs.filter(f => f.obs).pop() || {}).obs || '' });
  }));
}

// ---------- fotos (servidor entrega só a quem tem a seção) ----------
// Foto no tamanho original dentro do próprio painel (sem nova aba: navegador não bloqueia)
function verFoto(arq, titulo) {
  const v = $('visor'); v.hidden = false; $('vis-t').textContent = titulo || 'Foto'; $('vis-img').removeAttribute('src'); $('vis-msg').textContent = 'Baixando a foto…'; $('vis-bx').removeAttribute('href');
  fotoURL(arq, false).then(u => { $('vis-img').src = u; $('vis-msg').textContent = ''; $('vis-bx').href = u; $('vis-bx').download = (titulo || 'foto').replace(/[^\w-]+/g, '_') + '.jpg'; })
    .catch(e => { $('vis-msg').textContent = 'Não consegui abrir a foto (' + (e.message || 'erro') + '). Use Atualizar dados e tente de novo.'; });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('visor').hidden = true; });
$('vis-x').onclick = () => { $('visor').hidden = true; };
const cacheFoto = new Map();
function fotoURL(arq, mini) {
  const k = arq + (mini ? ':m' : '');
  if (!cacheFoto.has(k)) cacheFoto.set(k, chamar({ acao: 'painel_foto', token: USU.token, arq, mini: !!mini }).then(j => {
    if (!j.ok) throw new Error(j.erro || 'foto');
    const bin = atob(j.b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([u], { type: j.tipo || 'image/jpeg' }));
  }).catch(e => { cacheFoto.delete(k); throw e; }));
  return cacheFoto.get(k);
}
async function emLote(itens, fn, n = 4) { let i = 0; const run = async () => { while (i < itens.length) { const k = i++; await fn(itens[k], k); } }; await Promise.all(Array.from({ length: n }, run)); }

// ---------- login ----------
function telaLogin(msg) {
  PRDO.limpar();
  $('nav').hidden = true; mostrar('login');
  $('l-msg').textContent = msg || (API ? '' : 'Abra o painel pelo link que recebeu do escritório (ele traz o endereço do servidor).');
}
$('flog').onsubmit = async e => {
  e.preventDefault();
  if (!API) { $('l-msg').textContent = 'Abra o painel pelo link que recebeu do escritório.'; return; }
  const bt = e.submitter || e.target.querySelector('button[type=submit],button:not([type])'); bt.disabled = true; bt.textContent = 'Conferindo…';
  try {
    const j = await chamar({ acao: 'login', canal: 'painel', nome: $('l-nome').value.trim(), codigo: $('l-cod').value.trim() });
    if (!j.ok) { $('l-msg').textContent = j.erro === 'bloqueado' ? 'Muitas tentativas. Espere 15 minutos.' : j.erro === 'sem_acesso_painel' ? 'Seu cadastro não libera o painel web. Peça ao escritório para marcar SIM em PAINEL WEB.' : 'Nome ou código não conferem.'; return; }
    USU = { nome: j.nome, token: j.token, expira: j.expira, perfis: j.perfis };
    try { localStorage.setItem('painel_usu', JSON.stringify(USU)); } catch (err) {}
    $('l-cod').value = ''; await carregar();
  } catch (err) { $('l-msg').textContent = 'Não consegui falar com o servidor. Confira a internet e tente de novo.'; }
  finally { bt.disabled = false; bt.textContent = 'Entrar'; }
};
$('sair').onclick = () => { try { localStorage.removeItem('painel_usu'); } catch (e) {} USU = null; telaLogin(); };
$('recarregar').onclick = () => carregar();

let gerando = false;
setInterval(() => { if (USU && D && !gerando && document.visibilityState === 'visible') carregar(true); }, 120000); // o que a equipe faz aparece sozinho a cada 2 min
async function carregar(silencioso) {
  if (!silencioso) toast('Carregando os dados do campo…', 0);
  let j;
  try { j = await chamar({ acao: 'painel_dados', token: USU.token }); } catch (e) { if (!silencioso) toast('Não consegui carregar. Confira a internet e use Atualizar dados.'); return; }
  if (!j.ok) { if (j.erro === 'sessao' || j.erro === 'perfil') { try { localStorage.removeItem('painel_usu'); } catch (e) {} USU = null; telaLogin(j.erro === 'perfil' ? 'Seu cadastro não libera o painel web.' : 'Sua sessão venceu. Entre de novo.'); } else toast('O servidor recusou: ' + j.erro); return; }
  if (!silencioso) $('toast').hidden = true;
  montar(j);
  $('nav').hidden = false; $('quem').textContent = j.nome;
  const temCampo = (j.perfis || []).includes('campo'), temRetro = (j.perfis || []).includes('retro'), temPluv = (j.perfis || []).includes('pluv'), temEsp = (j.perfis || []).includes('esp'), temDiario = (j.perfis || []).includes('diario'), temRdo = (j.perfis || []).includes('rdo');
  document.querySelectorAll('nav a').forEach(a => a.hidden = a.dataset.v === 'retro' ? !temRetro : a.dataset.v === 'pluv' ? !temPluv : a.dataset.v === 'esp' ? !temEsp : a.dataset.v === 'diario' ? !temDiario : a.dataset.v === 'rdo' ? !temRdo : !temCampo);
  $('atu').textContent = fmtDH(j.gerado);
  $('fonte').textContent = `Fonte: ${((j.pontos || {}).os || []).length} OS, ${(j.extras || []).length} pontos adicionais, ${(j.fotos || []).length} fotos e ${(j.retro || []).length} medições de retro${temPluv ? `, ${(j.pluv || []).length} marcações do pluviométrico` : ''}${temEsp ? `, ${(j.esp || []).length} medições de espessura` : ''} recebidas do app. Km pela planilha de trechos CRNOR.`;
  iniciarFiltros(); if (temCampo) { iniciarMapa(); tudo(); }
  if (temRetro) retro();
  if (temPluv && !document.querySelector('.pvdlg')) pluvio();
  if (temEsp) espessura();
  if (temDiario) diario();
  if (temRdo) PRDO.carregar(silencioso);
  if (!location.hash || location.hash === '#login') location.hash = temCampo ? '#mapa' : temRetro ? '#retro' : temPluv ? '#pluv' : temEsp ? '#esp' : temDiario ? '#diario' : '#rdo';
  rota();
}

// ---------- filtros ----------
const opt = (el, todos, arr) => { const v = $(el).value; $(el).innerHTML = `<option value="">${todos}</option>` + arr.map(x => `<option value="${esc(x[0])}">${esc(x[1])}</option>`).join(''); if (arr.some(x => x[0] === v)) $(el).value = v; };
function iniciarFiltros() {
  opt('f-med', 'Todas', MED.map(m => [m.id, m.t]));
  opt('f-os', 'Todas', uniq(T.map(t => t.os)).map(v => [v, v === 'SEM OS' ? 'Sem OS (adicionais)' : 'OS ' + v]));
  opt('f-serv', 'Todos', uniq(T.map(t => t.serv)).sort().map(v => [v, v]));
  opt('f-rod', 'Todas', uniq(T.map(t => t.rod)).sort().map(v => [v, v]));
  opt('f-st', 'Todas', Object.entries(ST).map(([k, v]) => [k, v.t]));
  opt('f-enc', 'Todos', uniq(P.map(p => p.enc)).sort().map(v => [v, v]));
}
const F = () => ({ med: $('f-med').value, de: $('f-de').value, ate: $('f-ate').value, os: $('f-os').value, serv: $('f-serv').value, rod: $('f-rod').value, st: $('f-st').value, enc: $('f-enc').value, q: $('busca').value.trim().toLowerCase().replace(/^0*(\d{1,3})[,.](\d{0,3})$/, '$1+$2') });
function passa(p, f) {
  if (f.os && p.os !== f.os) return false;
  if (f.serv && p.serv !== f.serv) return false;
  if (f.rod && p.rod !== f.rod) return false;
  if (f.st && p.st !== f.st) return false;
  if (f.enc && p.enc !== f.enc) return false;
  if (f.q && !(p.rod + ' ' + p.km + ' ' + p.serv + ' ' + p.id).toLowerCase().includes(f.q)) return false;
  if ((f.de || f.ate) && p.st !== 'sem') { if (!p.dt || (f.de && p.dt < f.de) || (f.ate && p.dt > f.ate)) return false; }
  return true;
}
['f-os', 'f-serv', 'f-rod', 'f-st', 'f-enc', 'f-de', 'f-ate', 'busca'].forEach(i => $(i).addEventListener('input', () => tudo()));
$('f-med').addEventListener('input', () => { const m = MED.find(x => x.id === $('f-med').value); $('f-de').value = m ? m.de : ''; $('f-ate').value = m ? m.ate : ''; tudo(); });
$('limpar').onclick = () => { ['f-med', 'f-de', 'f-ate', 'f-os', 'f-serv', 'f-rod', 'f-st', 'f-enc', 'busca'].forEach(i => $(i).value = ''); tudo(); };

// ---------- mapa ----------
let map = null, osL, ptL, kmL, lines = {}, KM = null;
function iniciarMapa() {
  if (!map) {
    map = L.map('map', { zoomControl: true, preferCanvas: true });
    const ruas = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; colaboradores do OpenStreetMap' });
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagens Esri' });
    const rodC = L.layerGroup();
    fetch('../dados/rodovias.json').then(r => r.json()).then(rs => rs.forEach(t => L.polyline(t.g, { color: '#3C3C3C', weight: 3, opacity: .8 }).bindTooltip(`${esc(t.rod)} · ${esc(t.cod)}`, { sticky: true }).addTo(rodC))).catch(() => {});
    ruas.addTo(map); rodC.addTo(map);
    kmL = L.layerGroup().addTo(map);
    L.control.layers({ 'Mapa de ruas': ruas, 'Satélite': sat, 'Sem fundo': L.layerGroup() }, { 'Rodovias do contrato': rodC, 'Estaqueamento (km)': kmL }, { position: 'topright', collapsed: true }).addTo(map);
    osL = L.layerGroup().addTo(map); ptL = L.layerGroup().addTo(map);
    fetch('../dados/km.json').then(r => r.json()).then(k => { KM = k; desenhaKm(); }).catch(() => {});
    map.on('zoomend moveend', desenhaKm);
  }
  osL.clearLayers(); lines = {};
  T.filter(t => t.g && t.g.length > 1).forEach(t => {
    const pl = L.polyline(t.g, { color: t.cor, weight: 7, opacity: .9 }).addTo(osL);
    L.tooltip({ permanent: true, direction: 'top', className: 'lbl', offset: [0, -6] }).setLatLng(t.g[Math.floor(t.g.length / 2)]).setContent(`${esc(t.serv)} · ${esc(t.rod)}`).addTo(osL);
    pl.on('click', () => abrirTr(t.id, true)); lines[t.id] = pl;
  });
  const g = Object.values(lines).concat(P.filter(p => p.lat != null).map(p => L.marker([p.lat, p.lon])));
  const primeira = map._fitB === undefined; map._fitB = g.length ? L.featureGroup(g).getBounds() : null; if (primeira) map._fitOk = false; enquadrar(map); // atualização automática não mexe no zoom
  $('leg').innerHTML = '<b>Situação do ponto</b>' + Object.values(ST).map(s => `<div><i class="dot" style="background:${s.c}"></i>${s.t}</div>`).join('') +
    '<b style="margin-top:4px">Serviço da OS</b>' + uniq(T.filter(t => !t.extra).map(t => t.serv + '|' + t.cor)).map(s => { const [a, c] = s.split('|'); return `<div><i class="ln" style="background:${esc(c)}"></i>${esc(a)}</div>`; }).join('') +
    `<div><i class="dot" style="background:#fff;border:3px solid ${COR_EXTRA}"></i>Ponto adicional (campo)</div><div><i class="ln" style="background:#3C3C3C"></i>Rodovias do contrato</div>`;
}
const nomeRod = r => /^(SC|BR)-/.test(r) ? r : /^CONTORNO/.test(r) ? 'Contorno Garuva' : r.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()).replace(/\b(Do|Da|De|Dos)\b/g, s => s.toLowerCase());
const rotKm = (r, k) => `${nomeRod(r)} - Km ${Math.round(k)}`;
// zoom 13: rótulo a cada 5 km (os traços continuam km a km); zoom 14 em diante: rótulo em todo km
const mostraRot = (k, z) => z >= 14 || Math.round(k) % 5 === 0;
function desenhaKm() {
  if (!kmL || !map.hasLayer(kmL)) return;
  kmL.clearLayers(); if (!KM || map.getZoom() < 13) return;
  const bb = map.getBounds().pad(0.15), so1 = map.getZoom() < 14;
  KM.t.forEach(t => t.p.forEach((q, i) => {
    const k = q[0], inteiro = Math.abs(k - Math.round(k)) < 1e-6, meio = Math.abs(k * 2 - Math.round(k * 2)) < 1e-6;
    if (!meio || (!inteiro && so1) || !bb.contains([q[1], q[2]])) return;
    const a = t.p[Math.max(i - 1, 0)], b = t.p[Math.min(i + 1, t.p.length - 1)];
    const kx = Math.cos(q[1] * Math.PI / 180), vx = (b[2] - a[2]) * kx, vy = b[1] - a[1], n = Math.hypot(vx, vy) || 1;
    const half = (inteiro ? 28 : 14) / 111320, px = -vy / n * half / kx, py = vx / n * half, tr = [[q[1] - py, q[2] - px], [q[1] + py, q[2] + px]];
    L.polyline(tr, { color: '#1E1E1E', weight: inteiro ? 7 : 5, interactive: false }).addTo(kmL);
    L.polyline(tr, { color: '#FFCC00', weight: inteiro ? 4 : 2.5, interactive: false }).addTo(kmL);
    if (inteiro && mostraRot(k, map.getZoom()) && !(i > 0 && t.p[i - 1][0] === k)) L.marker([q[1], q[2]], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'kml', html: `<span>${rotKm(t.r, k)}</span>`, iconSize: null }) }).addTo(kmL);
  }));
}
const mk = {};
function desenha(f) {
  ptL.clearLayers();
  P.filter(p => p.lat != null && passa(p, f)).forEach(p => {
    const m = L.circleMarker([p.lat, p.lon], { radius: 7, color: p.extra ? COR_EXTRA : '#fff', weight: p.extra ? 3 : 2, fillColor: ST[p.st].c, fillOpacity: 1 }).addTo(ptL);
    m.bindTooltip(`<b>${esc(p.rod)} km ${esc(p.km)}</b><br>${esc(p.serv)}<br>${esc(ST[p.st].t)}`); m.on('click', () => ficha(p.id)); mk[p.id] = m;
  });
}
const abertos = new Set();
function arvore(f) {
  let h = '';
  uniq(T.map(t => t.os)).forEach(os => {
    const ts = T.filter(t => t.os === os), ps = P.filter(p => p.os === os);
    const o = (D.pontos && D.pontos.os || []).find(x => x.id === os);
    h += `<div class="os"><b>${os === 'SEM OS' ? 'Pontos adicionais sem OS' : 'OS ' + esc(os)}</b><span>${o ? esc(o.data) + ' · ' : ''}${ps.length} pontos</span></div>`;
    ts.forEach(t => {
      const all = P.filter(p => p.t === t.id), vis = all.filter(p => passa(p, f));
      if (!vis.length && (f.q || f.serv || f.rod || f.st || f.enc || f.os || f.de || f.ate)) return;
      const n = s => all.filter(p => p.st === s).length, pc = s => all.length ? n(s) / all.length * 100 : 0;
      h += `<div class="tr${abertos.has(t.id) ? ' open' : ''}" data-t="${esc(t.id)}"><button aria-expanded="${abertos.has(t.id)}" type="button">
        <span class="car">&#9654;</span><span class="sv"><i style="background:${esc(t.cor)}"></i>${esc(t.serv)}</span><span class="ct">${n('ok')}/${all.length}</span>
        <span class="lc"><b>${esc(t.rod)}</b> · km ${esc(t.pts[0].km)}${t.extra ? '' : ' a ' + esc(fmtKm(t.kf))}<br>${esc(t.desc)}<br>${esc(t.qtd)}</span>
        <span class="bar"><span style="width:${pc('ok')}%;background:${ST.ok.c}"></span><span style="width:${pc('antes')}%;background:${ST.antes.c}"></span></span>
      </button><div class="pts">${vis.map(p => `<button class="pt" data-p="${esc(p.id)}" type="button"><i style="background:${ST[p.st].c}"></i><b>km ${esc(p.km)}</b><small>${esc(ST[p.st].s)}</small><small>${fmtD(p.dt)}</small></button>`).join('')}</div></div>`;
    });
  });
  $('tree').innerHTML = h || '<p class="note" style="padding:14px">Nenhum trecho com esses filtros. Use Limpar filtros.</p>';
}
function abrirTr(id, zoom) { abertos.add(id); if (zoom && lines[id]) map.fitBounds(lines[id].getBounds(), { padding: [50, 50] }); tudo(); document.querySelector(`.tr[data-t="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }); }
$('tree').addEventListener('click', e => {
  const pb = e.target.closest('.pt'); if (pb) { ficha(pb.dataset.p); return; }
  const tb = e.target.closest('.tr>button'); if (tb) { const id = tb.parentElement.dataset.t; abertos.has(id) ? abertos.delete(id) : abertos.add(id); if (abertos.has(id) && lines[id]) map.fitBounds(lines[id].getBounds(), { padding: [50, 50] }); tudo(); }
});
$('abrir').onclick = () => { T.forEach(t => abertos.add(t.id)); tudo(); };
$('fechar').onclick = () => { abertos.clear(); tudo(); };
$('menu').onclick = () => $('side').classList.toggle('fech');
if (innerWidth < 900) { $('side').classList.add('fech'); $('legd').open = false; }
$('ftg').onclick = () => { const o = $('filtros').classList.toggle('on'); $('ftg').setAttribute('aria-expanded', o); setTimeout(() => map && map.invalidateSize(), 30); };
function kpis(f) {
  const v = P.filter(p => passa(p, f)), n = s => v.filter(p => p.st === s).length, pc = v.length ? Math.round(n('ok') / v.length * 100) : 0;
  $('kpis').innerHTML = `<div class="k big"><b>${pc}%</b><span>pontos executados</span></div><div class="k"><b>${v.length}</b><span>pontos no filtro</span></div>` +
    Object.entries(ST).map(([k, s]) => `<div class="k"><b>${n(k)}</b><span><i class="dot" style="background:${s.c}"></i>${s.t}</span></div>`).join('') +
    `<div class="k"><b>${v.filter(p => p.extra).length}</b><span>pontos adicionais</span></div><div class="k"><b>${v.filter(p => p.alertas.length).length}</b><span>com alerta para conferir</span></div>`;
}
// ficha do ponto com as fotos reais
function ficha(id) {
  const p = P.find(x => x.id === id); if (!p) return; const t = T.find(x => x.id === p.t);
  document.querySelectorAll('.pt.sel').forEach(b => b.classList.remove('sel')); document.querySelector(`.pt[data-p="${CSS.escape(id)}"]`)?.classList.add('sel');
  if (p.lat != null) map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15));
  const fotoBox = rot => { const f = p.fotos[rot];
    return `<div class="foto${f ? ' ok' : ''}" data-arq="${f ? esc(f.arq) : ''}"><b>${esc(rot)}</b><span class="fs">${f ? 'Carregando…' : 'Sem foto'}</span>${f ? `<span class="cap"><b>${esc(f.origem)}</b> · ${esc(fmtDH(f.data))}<br>${esc(f.encarregado)}${f.alertas ? `<br><span style="color:#FFB3AD">${esc(f.alertas)}</span>` : ''}</span>` : ''}</div>`; };
  const rows = [['Local', p.rod], ['KM', p.km], ['Serviço', t.extra ? p.serv : 'Implantação'], ['Material', p.mat || '—'], ['Coordenadas', `${coord(p.lat)} / ${coord(p.lon)}`], ['Data da execução', fmtD(p.dt) || '—'],
    ['Encarregado', p.enc || '—'], ['Ordem de serviço', p.os], ['Código do trecho', p.tr || '—'], ['Quantidade informada', p.qtd || '—'], ['Observação', p.obs || '—']];
  if (t.extra) rows.push(['Descrição', t.extra.desc || '—'], ['Pedido por', t.extra.solicitante || '—'], ['Criado por', t.extra.por || '—']);
  $('ficha').innerHTML = `<div class="fh"><div><h2>${esc(p.rod)} km ${esc(p.km)}</h2><p>${esc(p.serv)} · ${esc(ST[p.st].t)}</p></div><button class="x" id="fx" aria-label="Fechar ficha" type="button">&times;</button></div>
    <div class="fotos">${slotsDe(p.layout).map(fotoBox).join('')}</div>
    ${p.alertas.length ? `<p class="note al" style="margin:0 16px 10px">Alertas: ${p.alertas.map(esc).join('; ')}</p>` : ''}
    <h3 class="fh2">Carimbo do relatório</h3><dl class="carimbo">${rows.map(r => `<div><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('')}</dl>
    <p class="note" style="margin:0 16px 16px">Clique numa foto para abrir no tamanho original.</p>`;
  $('ficha').classList.add('on'); $('fx').onclick = () => $('ficha').classList.remove('on');
  $('ficha').querySelectorAll('.foto[data-arq]:not([data-arq=""])').forEach(box => {
    fotoURL(box.dataset.arq, true).then(u => { const i = new Image(); i.src = u; i.alt = 'Foto ' + box.querySelector('b').textContent; box.prepend(i); box.querySelector('.fs').remove(); })
      .catch(() => { box.querySelector('.fs').textContent = 'Não consegui abrir a foto'; });
    box.style.cursor = 'zoom-in';
    box.onclick = () => verFoto(box.dataset.arq, box.querySelector('b').textContent);
  });
  setTimeout(() => map.invalidateSize(), 50);
}

// ---------- relatórios fotográficos (layout PROSEG, SIE/SC + Sinasc) ----------
const porPag = l => /Vertical|Longitudinal/.test(l) && !/Tachas/.test(l) ? 1 : 2;
function relatorios(f) {
  const v = P.filter(p => passa(p, f) && p.st !== 'sem'); // entra a partir da primeira foto (ANTES), para conferir durante a execução
  const g = {}; v.forEach(p => { const k = p.rod + '|' + p.layout; (g[k] = g[k] || []).push(p); });
  const med = MED.find(m => m.id === f.med);
  const linhas = Object.entries(g).map(([k, ps]) => { const [r, l] = k.split('|'); return { k, r, l, n: ps.length, ok: ps.filter(p => p.st === 'ok').length, pg: Math.ceil(ps.length / porPag(l)) }; });
  $('rel').innerHTML = `<div><h2>Relatórios fotográficos</h2><p class="sub">${med ? esc(med.t) : 'Todas as medições'} · o ponto entra a partir da primeira foto; os que ainda não têm o DEPOIS saem marcados como em andamento. Um relatório por rodovia e tipo de serviço. Use os filtros do mapa (medição, período, OS, serviço, rodovia, encarregado).</p></div>
    <div class="card"><div class="scroll"><table class="stack"><thead><tr><th>Rodovia</th><th>Layout</th><th class="n">Pontos</th><th class="n">Concluídos</th><th class="n">Em andamento</th><th class="n">Páginas</th><th></th></tr></thead><tbody>
    ${linhas.map(x => `<tr><td>${esc(x.r)}</td><td>${esc(x.l)}</td><td class="n">${x.n}</td><td class="n">${x.ok}</td><td class="n">${x.n - x.ok}</td><td class="n">${x.pg}</td><td><button class="bt pri" type="button" data-k="${esc(x.k)}">Gerar e imprimir (PDF)</button></td></tr>`).join('') || '<tr><td colspan="7">Nenhum ponto com foto nesses filtros.</td></tr>'}
    </tbody></table></div><p class="note">O botão monta as páginas A4 com as fotos originais e abre a impressão. Para PDF, escolha "Salvar como PDF" no destino da impressão.</p></div>`;
  $('rel').querySelectorAll('[data-k]').forEach(b => b.onclick = () => gerarRelatorio(g[b.dataset.k], med, b));
}
// Nome do PDF: o Chrome usa o título da página como nome do arquivo ao "Salvar como PDF"
const TITULO_PAG = document.title;
window.addEventListener('afterprint', () => { document.title = TITULO_PAG; });
function nomePdf(rods, titulo) { document.title = ['SIE CRNORTE', uniq(rods.map(r => String(r || '').replace(/-/g, ' ').trim()).filter(Boolean)).join(' e '), titulo].filter(Boolean).join(' · ').replace(/[\\/:*?"<>|]/g, ' '); }
function cabPagina(titulo) {
  return `<div class="cab"><img src="../sie.png" alt="SIE/SC"><div class="t">ESTADO DE SANTA CATARINA<br>SECRETARIA DE ESTADO DA INFRAESTRUTURA E MOBILIDADE – SIE<br>COORDENADORIA REGIONAL NORTE (CRNOR)</div><img src="../logo.png" alt="Sinasc"></div><h3>${esc(titulo)}</h3>`;
}
async function gerarRelatorio(ps, med, bt) {
  ps = [...ps].sort((a, b) => a.k - b.k);
  const fotos = ps.flatMap(p => Object.values(p.fotos).filter(f => f.arq));
  bt.disabled = true; gerando = true; let feitas = 0; toast(`Baixando ${fotos.length} fotos…`, 0);
  const url = {};
  await emLote(fotos, async f => { try { url[f.arq] = await fotoURL(f.arq, false); } catch (e) { url[f.arq] = ''; } toast(`Baixando fotos… ${++feitas}/${fotos.length}`, 0); });
  const lay = ps[0].layout, n = porPag(lay), pags = [];
  for (let i = 0; i < ps.length; i += n) pags.push(ps.slice(i, i + n));
  const gerado = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const os = uniq(ps.map(p => p.os)).join(', ');
  $('print').innerHTML = pags.map((grupo, gi) => `<div class="pp">${cabPagina('REGISTRO FOTOGRÁFICO DIGITAL – ' + lay.toUpperCase())}
    <div class="id"><span><b>EMPRESA:</b> SINASC</span><span><b>CONTRATO:</b> CT 071/2026</span><span><b>OS:</b> ${esc(os)}</span><span><b>MEDIÇÃO:</b> ${esc(med ? med.t : '—')}</span><span><b>RODOVIA:</b> ${esc(ps[0].rod)}</span></div>
    ${grupo.map(p => { const sl = slotsDe(p.layout), cols = sl.length === 4 ? 2 : sl.length;
      return `<div class="bl"><div class="ph" style="grid-template-columns:repeat(${cols},1fr)">${sl.map(r => { const f = p.fotos[r]; return `<figure><div class="im">${f && url[f.arq] ? `<img src="${url[f.arq]}" alt="">` : `<span>${p.st === 'ok' ? 'sem foto' : 'aguardando foto'}</span>`}</div><figcaption>${esc(r)}${f ? ' · ' + esc(fmtDH(f.data)) : ''}</figcaption></figure>`; }).join('')}</div>
      <table><tr><td class="k">Local</td><td>${esc(p.rod)}</td><td class="k">KM</td><td>${esc(p.km)}</td></tr>
      <tr><td class="k">Serviço</td><td>${esc(p.serv)}</td><td class="k">Material</td><td>${esc(p.mat || '—')}</td></tr>
      <tr><td class="k">Coordenadas</td><td>${coord(p.lat)} / ${coord(p.lon)}</td><td class="k">Data da execução</td><td>${fmtD(p.dt)}</td></tr>
      <tr><td class="k">Encarregado</td><td>${esc(p.enc)}</td><td class="k">OS / Trecho</td><td>${esc(p.os)} / ${esc(p.tr || '—')}</td></tr>
      ${p.st === 'ok' ? '' : '<tr><td class="k">Situação</td><td colspan="3"><b>EM ANDAMENTO</b> · falta a foto do DEPOIS</td></tr>'}</table></div>`; }).join('')}
    <div class="rp"><span>Sinasc · Contrato CT 071/2026 · gerado em ${esc(gerado)}</span><span>Página ${gi + 1} de ${pags.length}</span></div></div>`).join('');
  await Promise.all([...$('print').querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  toast('Abrindo a impressão…'); bt.disabled = false; gerando = false;
  nomePdf(ps.map(p => p.rod), 'REGISTRO FOTOGRÁFICO DIGITAL – ' + lay.toUpperCase());
  setTimeout(() => window.print(), 300);
}
function lista(f) {
  const v = P.filter(p => passa(p, f));
  $('lista').innerHTML = `<div><h2>Lista de pontos</h2><p class="sub">${v.length} pontos com os filtros do mapa</p></div><div class="card"><div class="scroll"><table class="stack"><thead><tr><th>Ponto</th><th>OS</th><th>Rodovia</th><th>KM</th><th>Serviço</th><th>Situação</th><th>Data</th><th>Encarregado</th><th>Alertas</th></tr></thead><tbody>
    ${v.map(p => `<tr><td>${esc(p.id)}</td><td>${esc(p.os)}</td><td>${esc(p.rod)}</td><td>${esc(p.km)}</td><td>${esc(p.serv)}</td><td><i class="dot" style="background:${ST[p.st].c}"></i> ${esc(ST[p.st].t)}</td><td>${fmtD(p.dt)}</td><td>${esc(p.enc)}</td><td class="al">${esc(p.alertas.join('; '))}</td></tr>`).join('')}</tbody></table></div></div>`;
}
function tudo() { if (!map) return; const f = F(); { const m = MED.find(x => x.id === f.med); $('per').textContent = m ? m.t : 'Todas as medições'; } arvore(f); kpis(f); desenha(f); relatorios(f); lista(f); }

// ---------- retrorrefletividade ----------
let avalR = 'INICIAL', mapR = null;
function retro() {
  const est = ((D.retro_estacoes || {}).trechos || []).flatMap(t => t.est.map(e => ({ ...e, t })));
  const med = {}; (D.retro || []).filter(m => m.aval === avalR).forEach(m => { const k = m.estacao + '|' + m.marca.toLowerCase(); if (!med[k] || String(m.data) > String(med[k].data)) med[k] = m; });
  const fr = (D.fotos_retro || []).filter(f => f.aval === avalR);
  const linhas = est.flatMap(e => e.t.marcas.map(mk_ => { const r = med[e.id + '|' + `${mk_.t} (${mk_.sentido.toLowerCase()})`.toLowerCase()]; return { e, m: mk_, r }; }));
  const sitE = e => { const ls = linhas.filter(l => l.e.id === e.id); const feitos = ls.filter(l => l.r); if (!feitos.length) return 'sem'; if (feitos.some(l => l.r.situacao === 'ABAIXO')) return 'abaixo'; return feitos.length === ls.length ? 'ok' : 'parcial'; };
  const SR = { sem: ['Não medida', '#9A9A9A'], parcial: ['Em andamento', '#F6882A'], ok: ['Dentro do mínimo', '#2E7D32'], abaixo: ['Abaixo do mínimo', '#B83832'] };
  const cont = k => est.filter(e => sitE(e) === k).length;
  $('retro').innerHTML = `<div><h2>Retrorrefletividade</h2><p class="sub">ABNT NBR 14723:2020 · estações sorteadas pelo escritório · vale a última medição de cada marca</p></div>
    <div class="seg2" role="group" aria-label="Avaliação">${['INICIAL', 'RESIDUAL'].map(a => `<button type="button" data-av="${a}" aria-pressed="${a === avalR}">${a === 'INICIAL' ? 'Inicial' : 'Residual'}</button>`).join('')}</div>
    <div class="kpis" style="border:1px solid var(--line);border-radius:8px"><div class="k big"><b>${est.length ? Math.round((cont('ok') + cont('abaixo')) / est.length * 100) : 0}%</b><span>estações medidas</span></div>
    ${Object.entries(SR).map(([k, v]) => `<div class="k"><b>${cont(k)}</b><span><i class="dot" style="background:${v[1]}"></i>${v[0]}</span></div>`).join('')}<div class="k"><b>${fr.length}</b><span>fotos das medições</span></div></div>
    <div id="mapr" class="mapr"></div>
    <div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><b class="raleway">Medições por estação e marca</b><button class="bt pri" id="pr-retro" type="button" ${linhas.some(l => l.r) ? '' : 'disabled'}>Imprimir relatório com anexo fotográfico</button></div>
    <div class="scroll"><table class="stack"><thead><tr><th>Rodovia</th><th>Estação</th><th>km</th><th>Seg.</th><th>Marca</th><th>Cor</th><th class="n">Leit.</th><th class="n">Média</th><th class="n">Mín.</th><th>Situação</th><th>Data</th><th>Técnico</th><th class="n">Fotos</th></tr></thead><tbody>
    ${linhas.map(l => `<tr><td>${esc(l.e.t.rod)}</td><td>${esc(l.e.id.split('-').pop())}</td><td>${esc(l.e.km)}</td><td>${l.e.seg}</td><td>${esc(l.m.t)} (${esc(l.m.sentido.toLowerCase())})</td><td>${esc(l.m.cor)}</td><td class="n">${l.r ? l.r.n : ''}</td><td class="n">${l.r ? String(l.r.media).replace('.', ',') : ''}</td><td class="n">${l.r ? l.r.minimo : ''}</td>
      <td>${l.r ? `<span class="tag ${l.r.situacao === 'OK' ? 'ok' : 'nok'}">${l.r.situacao === 'OK' ? 'Conforme' : 'Não conforme'}</span>` : '<span class="tag pend">Pendente</span>'}</td><td>${l.r ? esc(fmtDH(l.r.data)) : ''}</td><td>${l.r ? esc(l.r.tecnico) : ''}</td><td class="n">${fr.filter(f => f.estacao === l.e.id && f.marca.toLowerCase() === `${l.m.t} (${l.m.sentido.toLowerCase()})`.toLowerCase()).length || ''}</td></tr>`).join('') || '<tr><td colspan="13">Nenhuma estação de retro liberada.</td></tr>'}
    </tbody></table></div><p class="note">O relatório oficial em Excel (mesmo layout da planilha de retro, com o anexo fotográfico) sai do mesmo conjunto de dados.</p></div>`;
  $('retro').querySelectorAll('[data-av]').forEach(b => b.onclick = () => { avalR = b.dataset.av; retro(); });
  const vista = mapR && mapR._fitOk ? [mapR.getCenter(), mapR.getZoom()] : null; // mantém o zoom do usuário na atualização automática
  if (mapR) { mapR.remove(); mapR = null; }
  mapR = L.map('mapr', { preferCanvas: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; colaboradores do OpenStreetMap' }).addTo(mapR);
  const g = [];
  ((D.retro_estacoes || {}).trechos || []).forEach(t => { if (t.g && t.g.length > 1) g.push(L.polyline(t.g, { color: '#FFCC00', weight: 6 }).addTo(mapR).bindTooltip(esc(`${t.serv} · ${t.rod}`))); });
  est.forEach(e => g.push(L.circleMarker([e.lat, e.lon], { radius: 9, color: '#1E1E1E', weight: 2, fillColor: SR[sitE(e)][1], fillOpacity: 1 }).addTo(mapR).bindTooltip(esc(`${e.t.rod} km ${e.km} · ${SR[sitE(e)][0]}`))));
  mapR._fitB = g.length ? L.featureGroup(g).getBounds() : null; mapR._fitOk = false; if (vista) { mapR.setView(vista[0], vista[1]); mapR._fitOk = true; } setTimeout(() => enquadrar(mapR), 50);
  $('pr-retro').onclick = ev => imprimirRetro(linhas.filter(l => l.r), fr, ev.target);
}
async function imprimirRetro(ls, fr, bt) {
  bt.disabled = true; const url = {}; let k = 0; toast(`Baixando ${fr.length} fotos…`, 0);
  await emLote(fr, async f => { try { url[f.arq] = await fotoURL(f.arq, false); } catch (e) { url[f.arq] = ''; } toast(`Baixando fotos… ${++k}/${fr.length}`, 0); });
  const ult = ls.map(l => l.r).sort((a, b) => String(b.data).localeCompare(String(a.data)))[0] || {};
  const gerado = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const tab = [], porPg = 26; for (let i = 0; i < ls.length; i += porPg) tab.push(ls.slice(i, i + porPg));
  const anexo = []; const frs = [...fr].sort((a, b) => (a.estacao + a.marca + a.data).localeCompare(b.estacao + b.marca + b.data)); for (let i = 0; i < frs.length; i += 2) anexo.push(frs.slice(i, i + 2));
  const total = tab.length + anexo.length;
  const rodape = n => `<div class="rp"><span>Sinasc · Contrato CT 071/2026 · ABNT NBR 14723:2020 · gerado em ${esc(gerado)}</span><span>Página ${n} de ${total}</span></div>`;
  const id = `<div class="id"><span><b>CONTRATO:</b> CT 071/2026</span><span><b>AVALIAÇÃO:</b> ${esc(avalR)}</span><span><b>EQUIPAMENTO:</b> ${esc(ult.equip || '—')}</span><span><b>CERTIFICADO:</b> ${esc(ult.cert || '—')}${ult.incerteza ? ' · ±' + esc(ult.incerteza) : ''}${ult.validade ? ' · válido até ' + esc(fmtD(ult.validade)) : ''}</span><span><b>TÉCNICO:</b> ${esc(ult.tecnico || '—')}</span></div>`;
  $('print').innerHTML = tab.map((g, i) => `<div class="pp">${cabPagina('RELATÓRIO DE RETRORREFLETIVIDADE HORIZONTAL – ' + avalR)}${id}
    <table><tr><th>Rodovia</th><th>Estação / km</th><th>Seg.</th><th>Marca</th><th>Cor</th><th>Leituras (mcd/m².lx)</th><th>Média*</th><th>Mín.</th><th>Situação</th><th>Data</th></tr>
    ${g.map(l => `<tr><td>${esc(l.e.t.rod)}</td><td>${esc(l.e.id.split('-').pop())} · ${esc(l.e.km)}</td><td>${l.e.seg}</td><td>${esc(l.m.t)} (${esc(l.m.sentido.toLowerCase())})</td><td>${esc(l.m.cor)}</td><td>${esc(l.r.leituras)}</td><td><b>${String(l.r.media).replace('.', ',')}</b></td><td>${l.r.minimo}</td><td>${l.r.situacao === 'OK' ? 'Conforme' : 'Não conforme'}</td><td>${esc(fmtD(dia(l.r.data)))}</td></tr>`).join('')}</table>
    <p style="font-size:8px;color:#666;margin:0">* Média sem o maior e o menor valor (NBR 14723:2020, 3.4.1.1). Mínimos: residual TR 4.6 a); inicial definido em 19/12/2026.</p>${rodape(i + 1)}</div>`).join('') +
    anexo.map((g, i) => `<div class="pp">${cabPagina('ANEXO FOTOGRÁFICO DAS MEDIÇÕES – ' + avalR)}
    ${g.map(f => `<div class="bl"><div class="ph" style="grid-template-columns:1fr"><figure><div class="im">${url[f.arq] ? `<img src="${url[f.arq]}" alt="">` : 'sem foto'}</div></figure></div>
      <table><tr><td class="k">Estação</td><td>${esc(f.estacao)}</td><td class="k">Rodovia / km</td><td>${esc(f.rod)} km ${esc(f.km)}</td></tr>
      <tr><td class="k">Marca</td><td>${esc(f.marca)}</td><td class="k">Data e hora</td><td>${esc(fmtDH(f.data))}</td></tr>
      <tr><td class="k">Coordenadas</td><td>${coord(f.lat)} / ${coord(f.lon)}</td><td class="k">Técnico / origem</td><td>${esc(f.tecnico)} · ${esc(f.origem)}</td></tr></table></div>`).join('')}${rodape(tab.length + i + 1)}</div>`).join('');
  await Promise.all([...$('print').querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  nomePdf(tab.flat().map(l => l.e.t.rod), 'RELATÓRIO DE RETRORREFLETIVIDADE HORIZONTAL – ' + avalR);
  bt.disabled = false; toast('Abrindo a impressão…'); setTimeout(() => window.print(), 300);
}

// ---------- abas ----------
// Leaflet só calcula o enquadramento com o mapa visível: enquadra na primeira vez que a aba aparece
function enquadrar(m) {
  m.invalidateSize();
  if (m._fitOk || !m.getContainer().offsetWidth) return;
  if (m._fitB) m.fitBounds(m._fitB, { padding: [40, 40] }); else m.setView([-26.4, -49.3], 9);
  m._fitOk = true;
}
function mostrar(v) { document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v)); }
function rota() {
  if (!USU || !D) return;
  const vis = [...document.querySelectorAll('nav a')].filter(a => !a.hidden).map(a => a.dataset.v);
  const v = (location.hash || '#mapa').slice(1), ok = vis.includes(v) ? v : vis[0];
  mostrar(ok); document.querySelectorAll('nav a').forEach(a => a.dataset.v === ok ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (ok === 'mapa' && map) setTimeout(() => enquadrar(map), 30);
  if (ok === 'retro' && mapR) setTimeout(() => enquadrar(mapR), 30);
}
addEventListener('hashchange', rota);
// SIE CRNORTE · painel: Pluviométrico e Controle de Espessura (seções próprias na planilha de Permissões)
// ---------- Excel (.xlsx) sem biblioteca: zip sem compressão + planilha XML ----------
const XL = (() => {
  const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const enc = new TextEncoder();
  function zip(files) { // [{nome, txt | bin}]
    const partes = [], central = []; let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    files.forEach(f => {
      const nome = enc.encode(f.nome), dados = f.bin || enc.encode(f.txt), c = crc32(dados);
      const loc = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(dados.length), ...u32(dados.length), ...u16(nome.length), ...u16(0)]);
      partes.push(loc, nome, dados);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(dados.length), ...u32(dados.length), ...u16(nome.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nome);
      off += loc.length + nome.length + dados.length;
    });
    const tamC = central.reduce((t, x) => t + x.length, 0);
    const fim = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(tamC), ...u32(off), ...u16(0)]);
    return new Blob([...partes, ...central, fim], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const x = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const col = n => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  // estilos: 0 normal, 1 cabeçalho escuro, 2 B, 3 IN, 4 C, 5 IM, 6 título, 7 link, 8 rótulo cinza, 9 negrito
  const ST = { cab: 1, B: 2, IN: 3, C: 4, IM: 5, tit: 6, link: 7, rot: 8, neg: 9 };
  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="13"/><name val="Arial"/></font><font><u/><sz val="10"/><color rgb="FF0563C1"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts>
<fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3C3C3C"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F1E9"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF6CC"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDE7D3"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF6D6D4"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF4F4F4"/></patternFill></fill></fills>
<borders count="2"><border/><border><left style="thin"><color rgb="FFCFCFCF"/></left><right style="thin"><color rgb="FFCFCFCF"/></right><top style="thin"><color rgb="FFCFCFCF"/></top><bottom style="thin"><color rgb="FFCFCFCF"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10">
<xf xfId="0" fillId="0" fontId="0" numFmtId="0" borderId="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
<xf xfId="0" numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf xfId="0" numFmtId="0" fontId="4" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center"/></xf>
<xf xfId="0" numFmtId="0" fontId="4" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center"/></xf>
<xf xfId="0" numFmtId="0" fontId="4" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center"/></xf>
<xf xfId="0" numFmtId="0" fontId="4" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center"/></xf>
<xf xfId="0" borderId="0" fillId="0" numFmtId="0" fontId="2" applyFont="1"/>
<xf xfId="0" fillId="0" numFmtId="0" fontId="3" borderId="1" applyFont="1" applyBorder="1"><alignment horizontal="center"/></xf>
<xf xfId="0" numFmtId="0" fontId="4" fillId="7" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf xfId="0" borderId="0" fillId="0" numFmtId="0" fontId="4" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  function aba(linhas, larg) { // linhas: [[valor | {v, s, f(link)}]]
    const rows = linhas.map((l, i) => `<row r="${i + 1}">${(l || []).map((c, j) => {
      if (c == null || c === '') return '';
      const o = typeof c === 'object' ? c : { v: c }, ref = col(j) + (i + 1), s = o.s ? ` s="${o.s}"` : '';
      if (o.link) return `<c r="${ref}" s="${ST.link}" t="str"><f>HYPERLINK("${x(o.link).replace(/"/g, '""')}","${x(o.v)}")</f><v>${x(o.v)}</v></c>`;
      if (typeof o.v === 'number' && isFinite(o.v)) return `<c r="${ref}"${s}><v>${o.v}</v></c>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${x(o.v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData></worksheet>`;
  }
  function arquivo(abas) { // [{nome, linhas, larg}]
    const nomes = abas.map(a => a.nome.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
    return zip([
      { nome: '[Content_Types].xml', txt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${abas.map((a, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { nome: '_rels/.rels', txt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { nome: 'xl/workbook.xml', txt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomes.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
      { nome: 'xl/_rels/workbook.xml.rels', txt: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas.map((a, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${abas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { nome: 'xl/styles.xml', txt: estilos },
      ...abas.map((a, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, txt: aba(a.linhas, a.larg) }))]);
  }
  function baixar(nome, abas) { const u = URL.createObjectURL(arquivo(abas)); const a = document.createElement('a'); a.href = u; a.download = nome.replace(/[\\/:*?"<>|]/g, ' ') + '.xlsx'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  return { baixar, arquivo, zip, ST };
})();

// ---------- comum ----------
const PE_SEM = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const PE_TURNOS = [['MANHA', 'MANHÃ (06h-12h)', 'MANHÃ'], ['TARDE', 'TARDE (12h-18h)', 'TARDE'], ['NOITE', 'NOITE (18h-24h)', 'NOITE']];
const PE_COND = { B: 'Bom', IN: 'Instável', C: 'Chuvoso', IM: 'Impraticável' }, PE_RANK = { B: 1, IN: 2, C: 3, IM: 4 };
const peISO = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(s || '').slice(0, 10); };
const peHoje = () => { const d = new Date(Date.now() - 3 * 36e5); return d.toISOString().slice(0, 10); };
function peDias(m) { const out = [], d = new Date(m.de + 'T12:00:00'); while (d.toISOString().slice(0, 10) <= m.ate) { out.push(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); } return out; }
const peMedAtual = () => { const h = peHoje(); return (MED.find(m => m.de <= h && h <= m.ate) || MED[MED.length - 1]).id; };
const peIns = k => { try { return JSON.parse(localStorage.getItem('painel_ins_' + k) || '[]'); } catch (e) { return []; } };
let PE_RODS = [];
fetch('../dados/km.json').then(r => r.json()).then(k => { PE_RODS = [...new Set(k.t.map(t => t.r))]; if (document.getElementById('pv-ins') && D) pluvio(); }).catch(() => {});
function peRodovias() { return [...new Set(PE_RODS.concat((D.blocos || []).map(b => b.rod)))]; }
let pvMed = null, pvRod = '', esMed = null, esRod = '', esMat = '';

// ---------- pluviométrico ----------
function pvGrade(rod) { // mesma regra da medição: última de cada pessoa; entre equipes vale o MELHOR cenário (Ricardo 21/12)
  const ult = {};
  (D.pluv || []).filter(r => r.rod === rod).forEach(r => { ult[peISO(r.data) + '|' + r.turno + '|' + r.por] = r; });
  const g = {};
  Object.values(ult).forEach(r => {
    if (!PE_RANK[r.cond]) return; const k = peISO(r.data) + '|' + r.turno, c = g[k] || (g[k] = { cond: r.cond, mm: '', quem: [] });
    const temMm = r.mm !== '' && r.mm != null;
    if (!c.quem.length) c.mm = temMm ? +r.mm : '';
    else if (PE_RANK[r.cond] < PE_RANK[c.cond]) { c.cond = r.cond; c.mm = temMm ? +r.mm : ''; }
    else if (PE_RANK[r.cond] === PE_RANK[c.cond] && temMm && (c.mm === '' || +r.mm < +c.mm)) c.mm = +r.mm;
    if (!c.quem.includes(r.por)) c.quem.push(r.por);
  });
  return g;
}
function pvBlocos() {
  const m = new Map();
  (D.blocos || []).forEach(b => { const x = m.get(b.rod) || { rod: b.rod, os: [] }; if (!x.os.includes(b.os)) x.os.push(b.os); m.set(b.rod, x); });
  [...(D.pluv || []).map(r => r.rod), ...peIns('pluv')].forEach(r => { if (r && !m.has(r)) m.set(r, { rod: r, os: [], ins: peIns('pluv').includes(r) }); });
  return [...m.values()];
}
function pluvio() {
  if (!pvMed) pvMed = peMedAtual();
  const med = MED.find(m => m.id === pvMed) || MED[0], dias = peDias(med), hoje = peHoje();
  const todos = pvBlocos(), bs = todos.filter(b => !pvRod || b.rod === pvRod);
  const grades = Object.fromEntries(bs.map(b => [b.rod, pvGrade(b.rod)]));
  let diasApp = 0, ruins = 0;
  bs.forEach(b => dias.forEach(d => { const t = PE_TURNOS.map(([k]) => grades[b.rod][d + '|' + k]).filter(Boolean); if (t.length) diasApp++; ruins += t.filter(c => c.cond === 'C' || c.cond === 'IM').length; }));
  const cab = `<tr><th class="k">DIA</th>${dias.map(d => `<th class="${d === hoje ? 'hj' : ''}">${d.slice(8)}/${d.slice(5, 7)}</th>`).join('')}</tr>
    <tr><td class="k">DIA DA SEMANA</td>${dias.map(d => `<td class="ws">${PE_SEM[new Date(d + 'T12:00:00').getDay()]}</td>`).join('')}</tr>`;
  $('pluv').innerHTML = `<div><h2>Relatório pluviométrico por rodovia</h2><p class="sub">Um bloco para cada rodovia, no mesmo formato da aba PLUVIOMÉTRICO da medição. O que os encarregados marcam no app aparece aqui sozinho (atualiza a cada 2 min).</p></div>
    <div class="pr"><b>Qual dado vale em cada dia:</b> 1º o que o encarregado marcou no app (APP) · 2º o RDO · 3º a busca automática nos sites de chuva (API). Se duas equipes lançarem a mesma rodovia no mesmo turno, vale o melhor tempo. Este painel mostra o APP; a planilha da medição puxa estes dados sozinha e completa com RDO e API, com a linha ORIGEM.</div>
    <div class="fbar"><label>Medição<select id="pv-med">${MED.map(m => `<option value="${m.id}"${m.id === pvMed ? ' selected' : ''}>${esc(m.t)}</option>`).join('')}</select></label>
    <label>Rodovia<select id="pv-rod"><option value="">Todas (${todos.length})</option>${todos.map(b => `<option value="${esc(b.rod)}"${b.rod === pvRod ? ' selected' : ''}>${esc(nomeRod(b.rod))}</option>`).join('')}</select></label>
    <button class="bt pri" id="pv-xls" type="button">Baixar (Excel)</button></div>
    <div class="kpis kp2"><div class="k"><b>${bs.length}</b><span>rodovias</span></div><div class="k"><b>${diasApp}</b><span>dias informados no APP</span></div><div class="k"><b>${ruins}</b><span>turnos C ou IM</span></div></div>
    <div class="lgp">${Object.entries(PE_COND).map(([k, t]) => `<span><i class="${k}">${k}</i>${t}</span>`).join('')}<span>Dia de hoje em amarelo · clique num turno para marcar pelo escritório</span></div>
    ${bs.map(b => { const g = grades[b.rod];
      return `<div class="blkp" data-rod="${esc(b.rod)}"><h3>${esc(nomeRod(b.rod))}<span>${esc(b.os.length ? 'OS ' + b.os.join(', ') : 'Sem OS')}</span>${b.ins ? `<button class="bt pvdel" type="button" data-del="${esc(b.rod)}">Excluir rodovia</button>` : ''}</h3><div class="scroll"><table class="pv"><colgroup><col style="width:150px"></colgroup>${cab}
      ${PE_TURNOS.map(([k, tn]) => `<tr><td class="k">${tn}</td>${dias.map(d => { const c = g[d + '|' + k], fu = d > hoje; return `<td class="${c ? c.cond : ''}${fu ? ' fu' : ' ed'}"${fu ? '' : ` data-d="${d}" data-t="${k}" title="${c ? esc(c.quem.join(', ')) : 'Clique para marcar'}"`}>${c ? c.cond : ''}</td>`; }).join('')}</tr>`).join('')}
      <tr class="sp"><td class="k">PRECIPITAÇÃO (mm)</td><td colspan="${dias.length}"></td></tr>
      ${PE_TURNOS.map(([k, , tc]) => `<tr><td class="k">${tc}</td>${dias.map(d => { const c = g[d + '|' + k]; return `<td>${c && c.mm !== '' ? String(c.mm).replace('.', ',') : ''}</td>`; }).join('')}</tr>`).join('')}
      <tr class="org"><td class="k">ORIGEM</td>${dias.map(d => PE_TURNOS.some(([k]) => g[d + '|' + k]) ? '<td><span class="or">APP</span></td>' : `<td class="fu">${d > hoje ? '—' : ''}</td>`).join('')}</tr>
      <tr><td class="k">INFORMADO POR</td>${dias.map(d => `<td class="en">${esc([...new Set(PE_TURNOS.flatMap(([k]) => (g[d + '|' + k] || { quem: [] }).quem))].join(', '))}</td>`).join('')}</tr></table></div></div>`; }).join('') || '<p class="sub">Nenhuma rodovia ainda.</p>'}
    <div class="insp"><b>Inserir rodovia</b><select id="pv-ins"><option value="">Escolha a rodovia…</option>${peRodovias().filter(r => !todos.some(b => b.rod === r)).sort((a, b) => nomeRod(a).localeCompare(nomeRod(b), 'pt-BR', { numeric: true })).map(r => `<option value="${esc(r)}">${esc(nomeRod(r))}</option>`).join('')}</select><button class="bt pri" id="pv-insb" type="button">+ Inserir rodovia</button><span>O bloco entra abaixo do último. Serviço sem OS (emergencial).</span></div>`;
  $('pv-med').onchange = e => { pvMed = e.target.value; pluvio(); };
  $('pv-rod').onchange = e => { pvRod = e.target.value; pluvio(); };
  $('pv-xls').onclick = () => pvExcel(bs, med, dias, grades);
  $('pv-insb').onclick = () => { const r = $('pv-ins').value; if (!r) { toast('Escolha a rodovia.'); return; } const l = peIns('pluv'); if (!l.includes(r)) l.push(r); try { localStorage.setItem('painel_ins_pluv', JSON.stringify(l)); } catch (e) {} pvRod = ''; pluvio(); document.querySelector(`.blkp[data-rod="${CSS.escape(r)}"]`)?.scrollIntoView({ block: 'center' }); };
  $('pluv').querySelectorAll('[data-del]').forEach(bt => bt.onclick = () => { const r = bt.dataset.del, n = (D.pluv || []).filter(x => x.rod === r && x.cond).length;
    if (n) { toast(`Não dá para excluir: ${nomeRod(r)} já tem ${n} lançamento(s). Os dados ficam guardados.`); return; }
    try { localStorage.setItem('painel_ins_pluv', JSON.stringify(peIns('pluv').filter(x => x !== r))); } catch (e) {} pvRod = ''; pluvio(); toast(`${nomeRod(r)} saiu da lista.`); });
  $('pluv').querySelectorAll('td.ed').forEach(td => td.onclick = () => pvMarcar(td.closest('.blkp').dataset.rod, td.dataset.d, td.dataset.t));
}
function pvMarcar(rod, d, t) {
  const meu = [...(D.pluv || [])].reverse().find(r => r.rod === rod && peISO(r.data) === d && r.turno === t && r.por === USU.nome);
  let sel = meu && meu.cond || '';
  const v = document.createElement('div'); v.className = 'pvdlg'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true');
  v.innerHTML = `<div class="cx"><h3>${esc(nomeRod(rod))} · ${d.slice(8)}/${d.slice(5, 7)} · ${PE_TURNOS.find(x => x[0] === t)[2]}</h3><p class="sub">Marcação pelo escritório (fica com origem APP e seu nome).</p>
    <div class="op">${Object.entries(PE_COND).map(([k, tx]) => `<button type="button" class="${k}${k === sel ? ' s' : ''}" data-c="${k}">${k}<span>${tx}</span></button>`).join('')}</div>
    <label class="mm">Chuva (mm)<input id="pvd-mm" inputmode="decimal" value="${meu && meu.mm !== '' && meu.mm != null ? String(meu.mm).replace('.', ',') : ''}"></label>
    <div class="row"><button class="bt" type="button" id="pvd-x">Cancelar</button><button class="bt" type="button" id="pvd-l">Limpar</button><button class="bt pri" type="button" id="pvd-ok">Salvar</button></div></div>`;
  document.body.appendChild(v);
  const fecha = () => v.remove();
  v.onclick = e => { if (e.target === v) fecha(); };
  v.querySelectorAll('.op button').forEach(b => b.onclick = () => { sel = b.dataset.c; v.querySelectorAll('.op button').forEach(x => x.classList.toggle('s', x === b)); });
  const grava = async cond => {
    const t1 = $('pvd-mm').value.trim().replace(',', '.'), mm = t1 === '' || !cond ? '' : +t1;
    if (mm !== '' && !(mm >= 0 && mm <= 500)) { toast('Chuva em mm: número entre 0 e 500.'); return; }
    const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
    try {
      const j = await chamar({ acao: 'pluv', token: USU.token, id, data: d, rodovia: rod, km_ini: '', km_fim: '', turno: t, condicao: cond, mm, obs: '', canal: 'PAINEL' });
      if (!j.ok) { toast(j.erro === 'perfil' ? 'Seu cadastro não libera marcar o pluviométrico (SEÇÃO PLUVIOMÉTRICO e APP).' : 'O servidor recusou: ' + j.erro); return; }
      (D.pluv = D.pluv || []).push({ data: `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`, rod, turno: t, cond, mm, por: USU.nome, em: '', obs: '', id, canal: 'PAINEL' });
      fecha(); pluvio(); toast(cond ? `${PE_COND[cond]} marcado.` : 'Marcação limpa.');
    } catch (e) { toast('Não consegui falar com o servidor. Confira a internet.'); }
  };
  $('pvd-x').onclick = fecha; $('pvd-l').onclick = () => grava('');
  $('pvd-ok').onclick = () => { if (!sel) { toast('Escolha B, IN, C ou IM.'); return; } grava(sel); };
  v.querySelector('.op button').focus();
}
function pvExcel(bs, med, dias, grades) {
  const S = XL.ST, L = [];
  L.push([{ v: 'SIE/SC CRNORTE · RELATÓRIO PLUVIOMÉTRICO POR RODOVIA', s: S.tit }]);
  L.push([{ v: 'Contrato CT 071/2026 · ' + med.t, s: S.neg }]);
  L.push(['Tempo: B Bom · IN Instável · C Chuvoso · IM Impraticável. Vale o que o encarregado marcou no app (APP); dias em branco: RDO ou API na planilha da medição.']);
  bs.forEach(b => { const g = grades[b.rod];
    L.push([]); L.push([{ v: nomeRod(b.rod) + (b.os.length ? ' · OS ' + b.os.join(', ') : ' · Sem OS'), s: S.tit }]);
    L.push([{ v: 'DIA', s: S.cab }, ...dias.map(d => ({ v: d.slice(8) + '/' + d.slice(5, 7), s: S.cab }))]);
    L.push([{ v: 'DIA DA SEMANA', s: S.rot }, ...dias.map(d => PE_SEM[new Date(d + 'T12:00:00').getDay()])]);
    PE_TURNOS.forEach(([k, tn]) => L.push([{ v: tn, s: S.rot }, ...dias.map(d => { const c = g[d + '|' + k]; return c ? { v: c.cond, s: S[c.cond] } : ''; })]));
    L.push([{ v: 'PRECIPITAÇÃO (mm)', s: S.rot }]);
    PE_TURNOS.forEach(([k, , tc]) => L.push([{ v: tc, s: S.rot }, ...dias.map(d => { const c = g[d + '|' + k]; return c && c.mm !== '' ? +c.mm : ''; })]));
    L.push([{ v: 'ORIGEM', s: S.rot }, ...dias.map(d => PE_TURNOS.some(([k]) => g[d + '|' + k]) ? 'APP' : '')]);
    L.push([{ v: 'INFORMADO POR', s: S.rot }, ...dias.map(d => [...new Set(PE_TURNOS.flatMap(([k]) => (g[d + '|' + k] || { quem: [] }).quem))].join(', '))]);
  });
  const rods = new Set(bs.map(b => b.rod));
  const lanc = (D.pluv || []).filter(r => rods.has(r.rod) && peISO(r.data) >= med.de && peISO(r.data) <= med.ate);
  const L2 = [['data_execucao', 'rodovia', 'turno', 'condicao', 'mm', 'informado_por', 'registrado_em', 'canal', 'id'].map(v => ({ v, s: S.cab })),
    ...lanc.map(r => [r.data, r.rod, r.turno, r.cond, r.mm === '' ? '' : +r.mm, r.por, r.em, r.canal, r.id])];
  XL.baixar(`SIE CRNORTE · PLUVIOMÉTRICO · MEDIÇÃO ${med.id}`, [{ nome: 'Pluviométrico', linhas: L, larg: [22, ...dias.map(() => 8)] }, { nome: 'Lançamentos do app', linhas: L2, larg: [13, 14, 9, 9, 7, 22, 20, 9, 38] }]);
}

// ---------- controle de espessura ----------
function esLinhas() {
  const med = MED.find(m => m.id === esMed) || MED[0];
  return (D.esp || []).filter(e => { const d = peISO(e.data); return d >= med.de && d <= med.ate && (!esRod || e.rod === esRod) && (!esMat || e.cod === esMat); })
    .sort((a, b) => (a.rod + peISO(a.data) + String(1e6 + kmNum(a.km)).padStart(12, '0')).localeCompare(b.rod + peISO(b.data) + String(1e6 + kmNum(b.km)).padStart(12, '0')));
}
function espessura() {
  if (!esMed) esMed = peMedAtual();
  const med = MED.find(m => m.id === esMed) || MED[0], ls = esLinhas(), todas = D.esp || [];
  const rods = [...new Set(todas.map(e => e.rod))].sort(), mats = [...new Set(todas.map(e => e.cod))].sort();
  const blocosOS = (D.blocos || []).filter(b => !esRod || b.rod === esRod).length, emerg = new Set(ls.filter(e => !e.os).map(e => e.rod)).size;
  $('esp').innerHTML = `<div><h2>Controle de Espessura</h2><p class="sub">Medições de espessura feitas no app, por rodovia. Clique na foto para ver inteira. No Excel, a foto vira o link "Abrir Foto" (abre para qualquer pessoa com o arquivo).</p></div>
    <div class="fbar"><label>Medição<select id="es-med">${MED.map(m => `<option value="${m.id}"${m.id === esMed ? ' selected' : ''}>${esc(m.t)}</option>`).join('')}</select></label>
    <label>Rodovia<select id="es-rod"><option value="">Todas</option>${rods.map(r => `<option value="${esc(r)}"${r === esRod ? ' selected' : ''}>${esc(nomeRod(r))}</option>`).join('')}</select></label>
    <label>Material<select id="es-mat"><option value="">Todos</option>${mats.map(c => `<option value="${esc(c)}"${c === esMat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <button class="bt" id="es-pr" type="button"${ls.length ? '' : ' disabled'}>Imprimir / PDF</button><button class="bt pri" id="es-xls" type="button"${ls.length ? '' : ' disabled'}>Baixar (Excel)</button></div>
    <div class="kpis kp2"><div class="k"><b>${ls.length}</b><span>medições${esRod ? ' na rodovia' : ''}</span></div><div class="k"><b>${blocosOS}</b><span>blocos de OS</span></div><div class="k"><b>${emerg}</b><span>bloco(s) emergencial(is) sem OS</span></div></div>
    <div class="card esrel">${esCab(med)}<div class="scroll">${esTabela(ls, true)}</div></div>`;
  $('es-med').onchange = e => { esMed = e.target.value; espessura(); };
  $('es-rod').onchange = e => { esRod = e.target.value; espessura(); };
  $('es-mat').onchange = e => { esMat = e.target.value; espessura(); };
  $('es-xls').onclick = () => esExcel(ls, med);
  $('es-pr').onclick = ev => esImprimir(ls, med, ev.target);
  $('esp').querySelectorAll('[data-arq]').forEach(b => { b.onclick = () => verFoto(b.dataset.arq, 'Espessura ' + b.dataset.t);
    fotoURL(b.dataset.arq, true).then(u => { b.style.backgroundImage = `url("${u}")`; }).catch(() => { b.textContent = 'sem foto'; }); });
}
const esCab = med => `<div class="id"><span><b>EMPRESA:</b> SINASC</span><span><b>CONTRATO:</b> CT 071/2026</span><span><b>MEDIÇÃO:</b> ${esc(med.t)}</span><span><b>RODOVIA:</b> ${esc(esRod ? nomeRod(esRod) : 'Todas')}</span></div>`;
function esTabela(ls, tela) {
  return `<table class="estab"><thead><tr><th rowspan="2">LINHA</th><th rowspan="2">DATA</th><th rowspan="2">RODOVIA</th><th rowspan="2">KM</th><th colspan="2">COORDENADAS</th><th rowspan="2">CÓD. AUXILIAR</th><th rowspan="2">MATERIAL APLICADO</th><th rowspan="2">ESPESSURA MÍN. CONTRATO (mm)</th><th rowspan="2">COR</th><th rowspan="2">ELEMENTO</th><th rowspan="2">LOCAL</th><th rowspan="2">ENCARREGADO</th><th rowspan="2">REGISTRO FOTOGRÁFICO</th></tr><tr><th>LATITUDE</th><th>LONGITUDE</th></tr></thead><tbody>
    ${ls.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.data)}</td><td>${esc(e.rod)}</td><td>${esc(e.km)}</td><td>${coord(e.lat)}</td><td>${coord(e.lon)}</td><td><b>${esc(e.cod)}</b></td><td class="l">${esc(e.mat)}</td><td>${esc(e.esp)}</td><td>${esc(String(e.cor).toUpperCase())}</td><td>${esc(String(e.elem || '').toUpperCase())}</td><td>${esc(String(e.local || '').toUpperCase())}</td><td>${esc(e.por)}</td>
      <td class="ft">${tela ? (e.arq ? `<button type="button" class="fte" data-arq="${esc(e.arq)}" data-t="${esc(e.rod + ' km ' + e.km)}" aria-label="Ver foto"></button>` : '—') : `${e.url ? `<a href="${esc(e.url)}">` : ''}<div class="im">${e._u ? `<img src="${e._u}" alt="">` : 'sem foto'}</div>${e.url ? '<small>Abrir Foto</small></a>' : ''}`}</td></tr>`).join('') || `<tr><td colspan="14">Nenhuma medição de espessura nesta medição${esRod ? ' e rodovia' : ''}.</td></tr>`}</tbody></table>`;
}
function esExcel(ls, med) {
  const S = XL.ST;
  const L = [[{ v: 'SIE/SC CRNORTE · CONTROLE DE ESPESSURA', s: S.tit }], [{ v: 'Contrato CT 071/2026 · ' + med.t + ' · Rodovia: ' + (esRod ? nomeRod(esRod) : 'Todas'), s: S.neg }], [],
    ['LINHA', 'DATA', 'RODOVIA', 'KM', 'LATITUDE', 'LONGITUDE', 'CÓD. AUXILIAR', 'MATERIAL APLICADO', 'ESPESSURA MÍN. CONTRATO (mm)', 'COR', 'ELEMENTO', 'LOCAL', 'ENCARREGADO', 'REGISTRO FOTOGRÁFICO', 'OS', 'OBS'].map(v => ({ v, s: S.cab })),
    ...ls.map((e, i) => [i + 1, e.data, e.rod, e.km, e.lat == null ? '' : e.lat, e.lon == null ? '' : e.lon, e.cod, e.mat, e.esp, String(e.cor).toUpperCase(), String(e.elem || '').toUpperCase(), String(e.local || '').toUpperCase(), e.por, e.url ? { v: 'Abrir Foto', link: e.url } : '', e.os, e.obs])];
  XL.baixar(`SIE CRNORTE · ${esRod ? esRod.replace(/-/g, ' ') + ' · ' : ''}CONTROLE DE ESPESSURA · MEDIÇÃO ${med.id}`, [{ nome: 'Controle de Espessura', linhas: L, larg: [7, 11, 11, 9, 11, 11, 13, 44, 16, 12, 16, 18, 16, 18, 10, 30] }]);
}
async function esImprimir(ls, med, bt) {
  bt.disabled = true; gerando = true; let k = 0; toast(`Baixando ${ls.length} fotos…`, 0);
  const ls2 = ls.map(e => ({ ...e }));
  await emLote(ls2.filter(e => e.arq), async e => { try { e._u = await fotoURL(e.arq, false); } catch (x) { e._u = ''; } toast(`Baixando fotos… ${++k}/${ls.length}`, 0); });
  const pags = []; for (let i = 0; i < ls2.length; i += 6) pags.push(ls2.slice(i, i + 6));
  const gerado = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  $('print').innerHTML = pags.map((g, i) => `<div class="pp esp">${cabPagina('RELATÓRIO DE ESPESSURAS')}${esCab(med)}${esTabela(g.map((e, j) => ({ ...e })), false).replace(/<tr><td>(\d+)<\/td>/g, (m, n) => `<tr><td>${i * 6 + +n}</td>`)}
    <div class="rp"><span>Sinasc · Contrato CT 071/2026 · gerado em ${esc(gerado)}</span><span>Página ${i + 1} de ${pags.length}</span></div></div>`).join('');
  await Promise.all([...$('print').querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  nomePdf(ls.map(e => e.rod), 'CONTROLE DE ESPESSURA');
  bt.disabled = false; gerando = false; toast('Abrindo a impressão…'); setTimeout(() => window.print(), 300);
}

// ---------- Diário de Obras - Fiscalização (seção própria nas Permissões) ----------
// Um diário por dia, somando todas as rodovias. O RDO manda (lançamentos da medição); fotos e espessuras do app só adiantam o dia como provisório.
const DO_GR = [['PROJ', 'PROJETO EXECUTIVO', 'Projeto'], ['SH', 'SINALIZAÇÃO HORIZONTAL', 'Horizontal'], ['AUX', 'DISPOSITIVOS AUXILIARES', 'Disp. auxiliares'], ['SEG', 'DISPOSITIVOS DE SEGURANÇA', 'Disp. segurança'],
  ['SV', 'SINALIZAÇÃO VERTICAL', 'Vertical'], ['TEMP', 'SINALIZAÇÃO TEMPORÁRIA', 'Temporária'], ['SEMAF', 'SINALIZAÇÃO SEMAFÓRICA', 'Semafórica'], ['OUTROS', 'OUTROS', 'Outros']];
const DO_FRASE = { PROJ: 'ELABORAÇÃO DE PROJETO DE SINALIZAÇÃO', SH: 'EXECUÇÃO DA SINALIZAÇÃO HORIZONTAL', AUX: 'EXECUÇÃO DE DISPOSITIVOS AUXILIARES', SEG: 'EXECUÇÃO DE DISPOSITIVOS DE SEGURANÇA',
  SV: 'EXECUÇÃO DA SINALIZAÇÃO VERTICAL', SEMAF: 'EXECUÇÃO DA SINALIZAÇÃO SEMAFÓRICA', OUTROS: 'EXECUÇÃO DE SERVIÇOS' };
// Código do item do contrato -> grupo e nome curto do serviço
const DO_COD = {};
[['PROJ', '', 'CPU168790'],
  ['SH', 'PINTURA 0,6 MM', '5213356'], ['SH', 'TERMOPLÁSTICO ASPERSÃO', 'CPU167901'], ['SH', 'PLÁSTICO A FRIO', 'CPU167902 CPU167909 5213412'], ['SH', 'TERMOPLÁSTICO ALTO RELEVO', 'CPU167933'],
  ['SH', 'SETAS E ZEBRADOS', '5213405 5213409 CPU167953'], ['SH', 'PRÉ-FORMADO', '5214000'], ['SH', 'PINTURA DE MEIO-FIO/CONCRETO', 'CPU167952'], ['SH', 'REMOÇÃO DE PINTURA', '5213830 CPU167954'],
  ['AUX', 'TACHAS', '5219621 5219629'], ['AUX', 'TACHÕES', '5219643'], ['AUX', 'TACHAS DE LED', 'CPU167955'], ['AUX', 'REMOÇÃO DE TACHAS/TACHÕES', 'CPU167960 CPU167961'],
  ['SEG', 'DEFENSAS', '3713604 3713605'], ['SEG', 'TERMINAIS DE DEFENSA', 'CPU167963 3713689 3713873'], ['SEG', 'SINALIZADORES REFLETIVOS', 'CPU167989 CPU167992 CPU168006'], ['SEG', 'REMOÇÃO DE DEFENSAS', '3713705'],
  ['SV', 'INSTALAÇÃO DE PLACAS', 'CPU171951 CPU171696 CPU168280 CPU168315 CPU168317 CPU168531 CPU168533 CPU168536 CPU168538 CPU168590 CPU168591 CPU169027 CPU168604 CPU168652 CPU168650 CPU168648 CPU168646 CPU168645 CPU168649 CPU168606'],
  ['SV', 'PÓRTICOS E SEMIPÓRTICOS', '5213769 5213776 CPU169036 CPU168655 CPU169041'], ['SV', 'MANUTENÇÃO DE PLACAS', '4915718 4915719 CPU168663'], ['SV', 'REMOÇÃO DE PLACAS', '5213364 CPU168665'],
  ['SV', 'REMOÇÃO DE PÓRTICOS', '5213660 5213667'], ['SV', 'PAINEL DE MENSAGEM VARIÁVEL', 'CPU169043'],
  ['TEMP', '', '5212558 5212557 5212560 CPU168672 CPU168673 CPU168674 CPU168675 5213835 5213838 5213383 5213850 5213846'],
  ['SEMAF', 'SISTEMA SEMAFÓRICO', 'CPU169525 CPU169535 CPU169536 CPU169537 CPU169538 CPU169539 CPU169540 CPU169541 CPU169542']]
  .forEach(([g, n, cs]) => cs.split(' ').forEach(c => { DO_COD[c] = [g, n]; }));
const DO_FORA = ['CPU169523', 'CPU169522', 'CPU169521']; // adm. local, base e mobilização são proporcionais: não são serviço do dia
const DO_CLIMA = [['B', 'BOM'], ['IN', 'INSTÁVEL'], ['C', 'CHUVOSO'], ['IM', 'IMPRATICÁVEL']];
const DO_FERIADO = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']; // nacionais de data fixa
const DO_AGUARDA = 'AGUARDANDO RDO', DO_SEMATIV = 'SEM ATIVIDADE';
let doMed = null, doSel = '', DO_KM = null;
const doChuva = new Map(); // 'rodovia|medição' -> null (buscando) | {} (falhou) | { 'dia|TURNO': condição }
const doRod = s => { const t = String(s || '').trim().toUpperCase().replace(/\s+/g, ' '); return t.replace(/^(SC|BR)[\s.-]*0*(\d+)/, (m, a, n) => a + '-' + n.padStart(3, '0')); };
const doRodTxt = r => r.replace(/^(SC|BR)-/, '$1 ');
const doBase = r => (r.match(/^(SC|BR)-\d+/) || [r])[0]; // 'SC-480 / ACESSO OESTE' usa o clima da SC-480
function doServApp(x) { // foto do app -> grupo e serviço pelo layout da OS e pelo nome do serviço
  const l = x.layout || '', s = String(x.serv || '').toUpperCase(), t = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/Cilindros/.test(l)) return ['AUX', 'CILINDROS'];
  if (/Tachas/.test(l) || /TACHA|TACHAO|TACHOES/.test(t)) return ['AUX', /TACHAO|TACHOES/.test(t) ? 'TACHÕES' : 'TACHAS'];
  if (/Segurança/.test(l) || /DEFENSA/.test(t)) return ['SEG', 'DEFENSAS'];
  if (/Vertical/.test(l) || /PLACA|VERTICAL/.test(t)) return ['SV', 'INSTALAÇÃO DE PLACAS'];
  if (/Horizontal/.test(l) || /PINTURA|TERMOPL|PLASTICO/.test(t)) return ['SH', /ACRILICA/.test(t) ? 'PINTURA 0,6 MM' : /Inscri/.test(l) ? 'SETAS E ZEBRADOS' : s];
  return ['OUTROS', s];
}
function doTempo(d, rods, med) { // melhor cenário do dia; por rodovia, a marcação do app vale mais que a busca automática
  let best = '', org = '', buscando = false;
  uniq(rods.map(doBase)).forEach(r => {
    const g = pvGrade(r), app = PE_TURNOS.map(([t]) => g[d + '|' + t]).filter(Boolean).map(c => c.cond);
    let cs = app, o = 'APP';
    if (!cs.length) { const a = doChuva.get(r + '|' + med.id); if (a === null) buscando = true; o = 'API'; cs = a ? ['MANHA', 'TARDE'].map(t => a[d + '|' + t]).filter(Boolean) : []; } // sem a noite: madrugada seca não vira tempo BOM
    cs.forEach(c => { if (!best || PE_RANK[c] < PE_RANK[best]) { best = c; org = o; } });
  });
  return { best, org, buscando };
}
function doDias(med) {
  const X = D.diario || {}, hoje = peHoje(), rdos = X.rdo || [];
  const lanc = rdos.flatMap(f => f.lanc || []), ate = rdos.map(f => f.ate || '').filter(a => a <= med.ate).sort().pop() || '';
  const osRods = uniq((X.blocos || []).map(b => doRod(b.rod)));
  return peDias(med).filter(d => d <= hoje).map(d => {
    const rdo = lanc.filter(l => l.data === d && !DO_FORA.includes(String(l.cod)));
    const fotos = (X.app || []).filter(a => a.data === d), exec = fotos.filter(a => a.fase === 'D').map(a => [doRod(a.rod), ...doServApp(a)])
      .concat((X.esp || []).filter(e => peISO(e.data) === d).map(e => [doRod(e.rod), ...(DO_COD[e.cod] || ['SH', ''])]));
    const itens = rdo.length ? rdo.map(l => [doRod(l.rod), ...(DO_COD[String(l.cod)] || ['OUTROS', 'CÓDIGO ' + l.cod])]) : exec;
    const st = rdo.length ? 'rdo' : exec.length || fotos.length ? 'prov' : d <= ate ? 'sem' : 'pend';
    const grupos = new Set(), lin = new Map();
    itens.forEach(([r, g, s]) => { grupos.add(g); if (g === 'TEMP') return; const k = r + '|' + g, v = lin.get(k) || []; if (s && !v.includes(s)) v.push(s); lin.set(k, v); });
    const textos = [...lin].map(([k, v]) => { const [r, g] = k.split('|'), no = /^(ACESSO|CONTORNO|ENTR)/.test(r); return `${DO_FRASE[g]} ${g === 'PROJ' ? (no ? 'DO' : 'DA') : no ? 'NO' : 'NA'} ${doRodTxt(r)}${v.length ? ' - ' + v.join(' / ') : ''}`; });
    const rods = uniq(itens.map(i => i[0])), marc = uniq((D.pluv || []).filter(p => peISO(p.data) === d).map(p => p.rod));
    const usar = rods.length ? rods : uniq(osRods.concat(marc.map(doRod))), tp = doTempo(d, usar, med), al = [];
    if (st === 'prov') al.push(exec.length ? 'Provisório pelo app: falta lançar o RDO' : 'Só foto do ANTES no app: falta o RDO');
    if (st === 'pend' && d < hoje) al.push('Sem RDO lançado');
    if (rdo.length) { const fora = uniq(exec.map(e => e[0])).filter(r => !rods.some(x => doBase(x) === doBase(r))); if (fora.length) al.push('App tem execução na ' + fora.map(doRodTxt).join(', ') + ' sem RDO neste dia'); }
    if (rods.length && tp.best === 'IM') al.push('Serviço executado com tempo IMPRATICÁVEL: conferir');
    const sem = new Date(d + 'T12:00:00').getDay();
    if (st === 'sem' && tp.best === 'B' && sem > 0 && sem < 6 && !DO_FERIADO.includes(d.slice(5))) al.push('Dia útil sem atividade com tempo BOM: conferir');
    if (!tp.best && !tp.buscando) al.push('Sem registro de clima');
    const naoFinal = st === 'prov' || st === 'pend';
    return { d, st, tempo: tp.best, org: tp.org, buscando: tp.buscando, usar, al, grupos, textos: textos.length ? textos : [st === 'sem' ? DO_SEMATIV : st === 'rdo' ? 'SINALIZAÇÃO TEMPORÁRIA' : DO_AGUARDA],
      final: naoFinal ? { grupos: new Set(), textos: [DO_AGUARDA] } : null };
  });
}
// Chuva automática (Open-Meteo, a mesma fonte e os mesmos limites da medição): só para rodovia sem marcação no app
function doPonto(r) {
  const ts = (DO_KM || []).filter(t => t.r === r), ps = ts.flatMap(t => t.p); if (!ps.length) return null;
  const b = ((D.diario || {}).blocos || []).find(x => doRod(x.rod) === r), alvo = b && b.ki !== '' ? (+b.ki + +b.kf) / 2 : ps[Math.floor(ps.length / 2)][0];
  return ps.reduce((m, p) => Math.abs(p[0] - alvo) < Math.abs(m[0] - alvo) ? p : m);
}
async function doBuscarChuva(dias, med) {
  if (!DO_KM) { try { DO_KM = (await (await fetch('../dados/km.json')).json()).t; } catch (e) { return; } }
  const falta = uniq(dias.filter(x => !x.tempo || x.org === 'API' || x.usar.length > 1).flatMap(x => x.usar.map(doBase))).filter(r => !doChuva.has(r + '|' + med.id));
  if (!falta.length) return;
  falta.forEach(r => doChuva.set(r + '|' + med.id, null));
  const hoje = peHoje(), agora = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 13), fim = med.ate < hoje ? med.ate : hoje;
  await Promise.all(falta.map(async r => {
    const k = r + '|' + med.id, p = doPonto(r); if (!p) { doChuva.set(k, {}); return; }
    try {
      const q = `latitude=${p[1].toFixed(4)}&longitude=${p[2].toFixed(4)}&start_date=${med.de}&end_date=${fim}&hourly=precipitation&timezone=America%2FSao_Paulo`;
      const j = await (await fetch('https://historical-forecast-api.open-meteo.com/v1/forecast?' + q)).json(), t = {}, o = {};
      j.hourly.time.forEach((h, i) => { const hr = +h.slice(11, 13), v = j.hourly.precipitation[i], tu = hr >= 6 && hr < 12 ? 'MANHA' : hr >= 12 && hr < 18 ? 'TARDE' : ''; if (!tu) return; const c = h.slice(0, 10) + '|' + tu; (t[c] = t[c] || []).push(h.slice(0, 13) < agora ? v : null); });
      Object.entries(t).forEach(([c, v]) => { if (v.some(x => x == null)) return; const mm = v.reduce((a, b) => a + b, 0); o[c] = mm >= 5 ? 'IM' : mm >= 1 ? 'C' : mm >= .5 ? 'IN' : 'B'; }); // turno incompleto não conta
      doChuva.set(k, o);
    } catch (e) { doChuva.set(k, {}); setTimeout(() => doChuva.delete(k), 60000); }
  }));
  diario();
}
function diario() {
  if (!doMed) doMed = peMedAtual();
  const med = MED.find(m => m.id === doMed) || MED[0], dias = doDias(med), falta = dias.filter(x => x.final).length;
  if (!dias.some(x => x.d === doSel)) doSel = (dias.filter(x => x.st === 'rdo' || x.st === 'prov').pop() || dias[dias.length - 1] || {}).d || '';
  const ST_DO = { rdo: ['RDO', 'rdo'], prov: ['Provisório', 'prov'], sem: ['Sem atividade', 'sem'], pend: ['Aguardando RDO', 'pend'] }, atual = dias.find(x => x.d === doSel);
  $('diario').innerHTML = `<div><h2>Diário de Obras - Fiscalização</h2><p class="sub">Um diário por dia, somando todas as rodovias do contrato. Atualiza sozinho a cada 2 min.</p></div>
    <div class="pr"><b>Como preenche:</b> o RDO lançado na medição manda. Até ele chegar, as fotos do app adiantam o dia como provisório, só aqui na tela. O tempo é o melhor cenário do dia entre as rodovias com serviço (1º marcação do app, 2º busca automática de chuva).</div>
    <div class="fbar"><label>Medição<select id="do-med">${MED.map(m => `<option value="${m.id}"${m.id === med.id ? ' selected' : ''}>${esc(m.t)}</option>`).join('')}</select></label>
    <button class="bt pri" id="do-xls" type="button"${dias.length ? '' : ' disabled'}>Baixar Excel (uma aba por dia)</button><button class="bt pri" id="do-pdf" type="button"${dias.length ? '' : ' disabled'}>Gerar PDF</button></div>
    ${falta ? `<p class="note al">${falta} dia(s) ainda sem RDO. No Excel e no PDF eles saem como "${DO_AGUARDA}": não envie à fiscalização antes de completar.</p>` : ''}
    <div class="dog"><div class="card doc"><div class="scroll"><table class="dotb"><thead><tr><th>Dia</th><th>Tempo</th><th>Situação</th>${DO_GR.map(g => `<th>${g[2]}</th>`).join('')}<th class="t">5- Considerações</th></tr></thead><tbody>
    ${dias.map(x => `<tr data-d="${x.d}" class="${x.d === doSel ? 'sel' : ''} s-${x.st}" tabindex="0"><td class="d">${x.d.slice(8)}/${x.d.slice(5, 7)}<small>${PE_SEM[new Date(x.d + 'T12:00:00').getDay()].toLowerCase()}</small></td>
      <td>${x.tempo ? `<span class="tp ${x.tempo}">${PE_COND[x.tempo]}</span><small>${x.org}</small>` : x.buscando ? '<small>buscando…</small>' : '—'}</td><td><span class="dos ${ST_DO[x.st][1]}">${ST_DO[x.st][0]}</span></td>
      ${DO_GR.map(g => `<td class="mx">${x.grupos.has(g[0]) ? 'X' : ''}</td>`).join('')}<td class="t">${x.textos.map(esc).join('<br>')}${x.al.map(a => `<div class="al">&#9888; ${esc(a)}</div>`).join('')}</td></tr>`).join('') || '<tr><td colspan="12">A medição ainda não começou.</td></tr>'}
    </tbody></table></div></div>
    <div class="card dov">${atual ? `<h3>Folha do dia ${fmtD(atual.d)}</h3><div class="dofw">${doHtml(atual, .345)}</div>${atual.final ? '<p class="note">A folha final só é preenchida quando o RDO do dia for lançado.</p>' : ''}` : ''}</div></div>`;
  $('do-med').onchange = e => { doMed = e.target.value; doSel = ''; diario(); };
  $('do-xls').onclick = e => doExcel(dias, med, e.currentTarget); $('do-pdf').onclick = e => doPdf(dias, med, e.currentTarget);
  $('diario').querySelectorAll('tr[data-d]').forEach(t => { const f = () => { doSel = t.dataset.d; diario(); }; t.onclick = f; t.onkeydown = e => { if (e.key === 'Enter') f(); }; });
  doBuscarChuva(dias, med);
}
// ---------- folha: um único desenho (linhas e colunas do modelo) para tela, PDF e Excel ----------
const DO_L = [4.8, 4.8, 6, 6, 4.8, 4.8, 6.8, 6.6, 8.4, 6, 7.6, 6.6, 7.2, 5.2, 6.2, 9.8, 5.2, 8.8, 8.8, 8.8, 11.2, 11.2, 8.8, 10.8];
const DO_A = Array.from({ length: 86 }, (_, i) => ({ 5: 33, 14: 22.8, 17: 18, 24: 39.75, 25: 56.25, 29: 45, 30: 65.25, 84: 22, 85: 22, 86: 22 }[i + 1] || (i < 30 ? 15.6 : 13.2)));
const DO_X = DO_L.reduce((a, w) => a.concat(a[a.length - 1] + Math.round(w * 7)), [0]), DO_Y = DO_A.reduce((a, h) => a.concat(a[a.length - 1] + h * 4 / 3), [0]);
const DO_IMG = [{ src: '../sie.png', x: 64, y: 2, h: 118 }, { src: '../logo.png', x: DO_X[20] + 36, y: 27, h: 54 }];
const DO_MES = 'JANEIRO FEVEREIRO MARÇO ABRIL MAIO JUNHO JULHO AGOSTO SETEMBRO OUTUBRO NOVEMBRO DEZEMBRO'.split(' ');
function doCaixas(x) {
  const f = x.final || x, c = [], C8 = [[1, 4], [5, 7], [8, 10], [11, 13], [14, 16], [17, 19], [20, 22], [23, 24]];
  const p = (r1, c1, r2, c2, v = '', o = {}) => c.push({ r1, c1, r2, c2, v, sz: 12, b: 1, h: 'center', vt: 'center', bd: 'ltrb', un: 1, ...o });
  const tit = (r, v) => p(r, 1, r, 24, v, { h: 'left', bd: '' });
  p(2, 9, 4, 20, 'DIÁRIO DE OBRAS', { sz: 26 });
  p(7, 2, 14, 16, 'EXECUÇÃO DOS SERVIÇOS DE SINALIZAÇÃO HORIZONTAL E VERTICAL NA MALHA RODOVIÁRIA SOB JURISDIÇÃO DA COORDENADORIA REGIONAL NORTE - SIE/CRNOR', { sz: 11.5 });
  p(8, 19, 8, 20, 'DATA:'); p(8, 21, 8, 23, `${x.d.slice(8)}.${DO_MES[+x.d.slice(5, 7) - 1]}.${x.d.slice(2, 4)}`);
  p(11, 19, 12, 20, 'CONTRATO:'); p(11, 21, 12, 23, 'CT 071/2026');
  p(16, 1, 16, 12, 'EMPRESA'); p(17, 1, 17, 12, 'SINASC SINALIZAÇÃO E CONSTRUÇÃO DE RODOVIAS LTDA.', { sz: 11 }); p(16, 18, 16, 24, 'SUPERVISORA'); p(17, 18, 17, 24);
  p(19, 1, 19, 12, 'TEMPO (clima)'); DO_CLIMA.forEach(([k, n], i) => p(20, 1 + 3 * i, 20, 3 + 3 * i, n, { am: x.tempo === k, sz: 11 }));
  const sem = new Date(x.d + 'T12:00:00').getDay(); p(19, 18, 19, 24, 'DIA DA SEMANA'); [...'DSTQQSS'].forEach((s, i) => p(20, 18 + i, 20, 18 + i, s, { am: i === sem }));
  tit(23, '1- SERVIÇOS DESENVOLVIDOS NO PERÍODO'); DO_GR.forEach(([g, n], i) => { p(24, C8[i][0], 24, C8[i][1], n, { sz: 11 }); p(25, C8[i][0], 25, C8[i][1], f.grupos.has(g) ? 'X' : '', { sz: 16 }); });
  tit(28, '2- EVENTOS COM REGISTROS'); ['EQUIPAMENTO', 'PESSOAL', 'INSTALAÇÕES', 'CRONOGRAMA FÍSICO', 'QUALIDADE', 'ATENDIMENTO À FISCALIZAÇÃO', 'ADMINISTRAÇÃO DA OBRA', 'MEIO AMBIENTE'].forEach((n, i) => { p(29, C8[i][0], 29, C8[i][1], n, { sz: 11 }); p(30, C8[i][0], 30, C8[i][1]); });
  p(33, 1, 33, 24, '3- COMENTÁRIOS DA SUPERVISORA', { h: 'left', bd: 'b' }); p(46, 1, 46, 24, '4- COMENTÁRIOS DA FISCALIZAÇÃO DO SIE/CRNOR', { h: 'left', bd: 'b' });
  tit(60, '5- CONSIDERAÇÕES DA CONSTRUTORA'); p(61, 1, 83, 24, '', { un: 0 });
  let ts = f.textos; if (ts.length > 22) ts = [...ts.slice(0, 21), ts.slice(21).join('; ')]; // cabe sempre em uma folha
  ts.forEach((t, i) => { const r = 62 + i * (ts.length <= 11 ? 2 : 1); p(r, 1, r, 24, t, { sz: 11, b: 0, h: 'left', bd: '', ind: 1 }); });
  [[1, 9, 'Eng.º da Construtora'], [10, 17, 'Eng.º da Supervisora'], [18, 24, 'Eng.º Fiscal do SIE/CRNOR']].forEach(([a, b, n]) => p(84, a, 86, b, n, { sz: 10, vt: 'top' }));
  return c;
}
function doHtml(x, k) { // desenha no tamanho natural e reduz: a letra não desalinha
  const n = v => v.toFixed(2) + 'px', j = { left: 'flex-start', center: 'center' };
  return `<div class="dofx" style="width:${n(DO_X[24] * k + 1)};height:${n(DO_Y[86] * k + 1)}"><div class="dof" style="transform:scale(${k.toFixed(5)});width:${n(DO_X[24])};height:${n(DO_Y[86])}">${DO_IMG.map(i => `<img src="${i.src}" alt="" style="left:${n(i.x)};top:${n(i.y)};height:${n(i.h)}">`).join('')}${doCaixas(x).map(c => {
    const L0 = DO_X[c.c1 - 1], T0 = DO_Y[c.r1 - 1], bl = ['l:left', 't:top', 'r:right', 'b:bottom'].filter(s => c.bd.includes(s[0])).map(s => `border-${s.slice(2)}:${n(1.4)} solid #000`).join(';');
    return `<div style="left:${n(L0)};top:${n(T0)};width:${n(DO_X[c.c2] - L0 + (c.bd ? 1.4 : 0))};height:${n(DO_Y[c.r2] - T0 + (c.bd ? 1.4 : 0))};font-size:${n(c.sz * 4 / 3)};font-weight:${c.b ? 700 : 400};justify-content:${j[c.h]};text-align:${c.h};align-items:${c.vt === 'top' ? 'flex-start' : 'center'};padding:${c.vt === 'top' ? '4px' : 0} ${n(c.ind ? 10 : 3)} 0;${bl}${c.am ? ';background:#FFFF00' : ''}"><span>${esc(c.v)}</span></div>`; }).join('')}</div></div>`;
}
const doNome = med => `SIE CRNORTE · DIÁRIO DE OBRAS - FISCALIZAÇÃO · MEDIÇÃO ${med.id}`;
async function doPdf(dias, med, bt) {
  bt.disabled = true; gerando = true;
  $('print').innerHTML = dias.map(x => `<div class="pp dob">${doHtml(x, Math.min(188 / DO_X[24], 272 / DO_Y[86]) * 96 / 25.4)}</div>`).join('');
  await Promise.all([...$('print').querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  document.title = doNome(med); bt.disabled = false; gerando = false; toast('Abrindo a impressão… em Destino, escolha "Salvar como PDF".'); setTimeout(() => window.print(), 300);
}
async function doExcel(dias, med, bt) {
  bt.disabled = true;
  try {
    const x = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', col = n => String.fromCharCode(64 + n);
    const imgs = await Promise.all(DO_IMG.map(async i => { const b = await (await fetch(i.src)).blob(), m = await createImageBitmap(b); return { bin: new Uint8Array(await b.arrayBuffer()), w: i.h * m.width / m.height }; }));
    const reg = () => { const l = []; return { l, id: s => { let i = l.indexOf(s); if (i < 0) i = l.push(s) - 1; return i; } }; };
    const fontes = reg(), bordas = reg(), xfs = reg();
    fontes.id('<font><sz val="11"/><name val="Calibri"/></font>') /* 1ª fonte define a largura das colunas */; bordas.id('<border><left/><right/><top/><bottom/><diagonal/></border>'); xfs.id('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');
    const folhas = dias.map(dd => {
      const g = {}, uns = []; const cel = (r, c) => g[r + ',' + c] || (g[r + ',' + c] = { bd: '' });
      doCaixas(dd).forEach(b => {
        for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { const q = cel(r, c); if (c === b.c1 && b.bd.includes('l')) q.bd += 'l'; if (c === b.c2 && b.bd.includes('r')) q.bd += 'r'; if (r === b.r1 && b.bd.includes('t')) q.bd += 't'; if (r === b.r2 && b.bd.includes('b')) q.bd += 'b'; if (b.un) q.e = b; }
        if (b.un) { cel(b.r1, b.c1).v = b.v; if (b.r1 !== b.r2 || b.c1 !== b.c2) uns.push(`${col(b.c1)}${b.r1}:${col(b.c2)}${b.r2}`); }
      });
      const linhas = DO_A.map((h, i) => { const r = i + 1; let s = '';
        for (let c = 1; c <= 24; c++) { const q = g[r + ',' + c]; if (!q || (!q.e && !q.bd)) continue; const e = q.e || {};
          const fo = fontes.id(`<font>${e.b ? '<b/>' : ''}<sz val="${e.sz || 11}"/><name val="Arial"/></font>`), lado = (k, n) => q.bd.includes(k) ? `<${n} style="thin"><color rgb="FF000000"/></${n}>` : `<${n}/>`;
          const bo = bordas.id(`<border>${lado('l', 'left')}${lado('r', 'right')}${lado('t', 'top')}${lado('b', 'bottom')}<diagonal/></border>`);
          const st = xfs.id(`<xf numFmtId="0" fontId="${fo}" fillId="${e.am ? 2 : 0}" borderId="${bo}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${e.h || 'left'}" vertical="${e.vt || 'center'}"${e.ind ? ' indent="1" shrinkToFit="1"' : ' wrapText="1"'}/></xf>`);
          s += q.v ? `<c r="${col(c)}${r}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${x(q.v)}</t></is></c>` : `<c r="${col(c)}${r}" s="${st}"/>`; }
        return `<row r="${r}" ht="${h}" customHeight="1">${s}</row>`; }).join('');
      return `${H}<worksheet xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" zoomScale="80" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="13.2"/><cols>${DO_L.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${linhas}</sheetData><mergeCells count="${uns.length}">${uns.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.35" right="0.35" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="1"/><drawing r:id="rId1"/></worksheet>`;
    });
    const emu = v => Math.round(v * 9525), ancora = i => { const I = DO_IMG[i]; let c = 0, r = 0; while (DO_X[c + 1] <= I.x) c++; while (DO_Y[r + 1] <= I.y) r++;
      return `<xdr:oneCellAnchor><xdr:from><xdr:col>${c}</xdr:col><xdr:colOff>${emu(I.x - DO_X[c])}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>${emu(I.y - DO_Y[r])}</xdr:rowOff></xdr:from><xdr:ext cx="${emu(imgs[i].w)}" cy="${emu(I.h)}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="Logo ${i + 1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${i + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`; };
    const des = `${H}<xdr:wsDr xmlns:xdr="${NS}drawingml/2006/spreadsheetDrawing" xmlns:a="${NS}drawingml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships">${ancora(0)}${ancora(1)}</xdr:wsDr>`;
    const RT = NS + 'officeDocument/2006/relationships/', CT = 'application/vnd.openxmlformats-', rels = l => `${H}<Relationships xmlns="${NS}package/2006/relationships">${l.map(([t, a], i) => `<Relationship Id="rId${i + 1}" Type="${RT}${t}" Target="${a}"/>`).join('')}</Relationships>`;
    const n = dias.length, seq = dias.map((_, i) => i + 1);
    const blob = XL.zip([
      { nome: '[Content_Types].xml', txt: `${H}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="${CT}package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="${CT}officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}officedocument.spreadsheetml.styles+xml"/>${seq.map(i => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="${CT}officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/drawing${i}.xml" ContentType="${CT}officedocument.drawing+xml"/>`).join('')}</Types>` },
      { nome: '_rels/.rels', txt: rels([['officeDocument', 'xl/workbook.xml']]) },
      { nome: 'xl/workbook.xml', txt: `${H}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${dias.map((q, i) => `<sheet name="D.O ${q.d.slice(8)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${dias.map((q, i) => `<definedName name="_xlnm.Print_Area" localSheetId="${i}">'D.O ${q.d.slice(8)}'!$A$1:$X$86</definedName>`).join('')}</definedNames></workbook>` },
      { nome: 'xl/_rels/workbook.xml.rels', txt: rels([...seq.map(i => ['worksheet', `worksheets/sheet${i}.xml`]), ['styles', 'styles.xml']]) },
      { nome: 'xl/styles.xml', txt: `${H}<styleSheet xmlns="${NS}spreadsheetml/2006/main"><fonts count="${fontes.l.length}">${fontes.l.join('')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="${bordas.l.length}">${bordas.l.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.l.length}">${xfs.l.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
      { nome: 'xl/media/image1.png', bin: imgs[0].bin }, { nome: 'xl/media/image2.png', bin: imgs[1].bin },
      ...folhas.flatMap((t, i) => [{ nome: `xl/worksheets/sheet${i + 1}.xml`, txt: t }, { nome: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, txt: rels([['drawing', `../drawings/drawing${i + 1}.xml`]]) },
        { nome: `xl/drawings/drawing${i + 1}.xml`, txt: des }, { nome: `xl/drawings/_rels/drawing${i + 1}.xml.rels`, txt: rels([['image', '../media/image1.png'], ['image', '../media/image2.png']]) }])]);
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = doNome(med) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  } catch (e) { console.error(e); toast('Não consegui montar o Excel. Atualize a página e tente de novo.'); } finally { bt.disabled = false; }
}

PRDO.ligar({ $, esc, fmtD, fmtDH, toast, chamar, verFoto, nomeRod, XL, MED, usu: () => USU });
USU ? carregar() : telaLogin();
}
