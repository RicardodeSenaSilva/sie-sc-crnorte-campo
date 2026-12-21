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
  const temCampo = (j.perfis || []).includes('campo'), temRetro = (j.perfis || []).includes('retro');
  document.querySelectorAll('nav a').forEach(a => a.hidden = a.dataset.v === 'retro' ? !temRetro : !temCampo);
  $('atu').textContent = fmtDH(j.gerado);
  $('fonte').textContent = `Fonte: ${((j.pontos || {}).os || []).length} OS, ${(j.extras || []).length} pontos adicionais, ${(j.fotos || []).length} fotos e ${(j.retro || []).length} medições de retro recebidas do app. Km pela planilha de trechos CRNOR.`;
  iniciarFiltros(); if (temCampo) { iniciarMapa(); tudo(); }
  if (temRetro) retro();
  if (!location.hash || location.hash === '#login') location.hash = temCampo ? '#mapa' : '#retro';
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
const F = () => ({ med: $('f-med').value, de: $('f-de').value, ate: $('f-ate').value, os: $('f-os').value, serv: $('f-serv').value, rod: $('f-rod').value, st: $('f-st').value, enc: $('f-enc').value, q: $('busca').value.trim().toLowerCase() });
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
USU ? carregar() : telaLogin();
}
