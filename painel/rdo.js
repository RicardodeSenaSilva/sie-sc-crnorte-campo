// Aba RDO do painel web: o que sai do app aparece aqui sozinho. O servidor decide o que cada pessoa vê
// (o escritório vê todos; encarregado com painel vê só os próprios). Regras de placa em ../rdo/folha.js, as mesmas do app.
window.PRDO = (() => {
let $, esc, fmtD, fmtDH, toast, chamar, verFoto, nomeRod, XL, MED, usu; // vêm do painel.js por ligar()
const ST = { med: ['Na medição', 'ok'], agu: ['Aguardando leitura', ''], av: ['Com aviso', 'av'], fec: ['Medição fechada', ''], zer: ['Zerado', 'ze'], fora: ['Lançado pelo app', ''] };
const VIA = { FOTO: ['Foto', 'por foto'], PDF: ['PDF', 'por PDF na pasta 02 RDOs'], APP: ['App', 'pelo app'] }, via = x => VIA[x.via] || VIA.APP;
const AB = [['rdos', 'Todos os RDOs'], ['avisos', 'Avisos'], ['retif', 'Retificações'], ['zer', 'Zerados'], ['imp', 'Placas para conferir'], ['os', 'OS de placas']];
const UM = { DF: 'm', AN: 'm', RDF: 'm' }, POS = { P8: 'Polimérico 8 cm', P10: 'Polimérico 10 cm', PC: 'Perfil C metálico' };
const R = window.RDO_REGRA;
let J = null, A = 'rdos', F = { med: '', q: '', st: '', r: '' }, SEL = '', falha = '', MODS = null; // MODS = modelos de RDO à mostra para imprimir
const el = () => $('rdo'), num = v => Number(String(v ?? '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) || 0;
const daOS = e => e.it ? (J.os || []).find(f => String(f.os) === String(e.os) && String(f.it) === String(e.it)) : null;
const sit = x => x.zer ? 'zer' : avisos(x).length ? 'av' : x.fec ? 'fec' : x.sit === 'med' || x.sit === 'fora' ? x.sit : 'agu';
function avisos(x) { // o que o encarregado ainda não resolveu
  if (x.zer) return [];
  return [...x.avisos.filter(a => !x.conf.includes(a.c)).map(a => a.tx), ...x.exc.map(u => { const p = (x.dados.plac || []).find(e => e.u === u) || {}; return `A placa ${p.cod || ''} da OS ${p.os || ''}, item ${p.it || ''}, já tinha sido implantada em outro RDO. Vale a primeira.`; })];
}
const rods = x => [...new Set(['pint', 'disp', 'plac'].flatMap(k => (x.dados[k] || []).map(e => e.rod)).filter(Boolean))];
function vis() {
  const m = MED.find(y => y.id === F.med);
  return J.rdos.filter(x => (!m || (x.d >= m.de && x.d <= m.ate)) && (!F.q || x.por === F.q) && (!F.st || sit(x) === F.st) && (!F.r || rods(x).includes(F.r))).sort((a, b) => b.d.localeCompare(a.d) || String(b.em).localeCompare(String(a.em)));
}
// placas que pedem uma decisão do escritório
function conferir(l) {
  return l.filter(x => !x.zer).flatMap(x => (x.dados.plac || []).filter(e => !e.fora).flatMap(e => {
    const f = daOS(e), o = [], base = { x, e, tam: R.nomeT(e, 'tam') }, d = R.difOS(e, f), mede = d && dec(`os|${x.id}|${e.u}`) !== 'RDO' ? { ...e, tam: R.tamF(f) } : e; // mede = tamanho que vai para a medição
    if (R.semImp(mede)) o.push({ ...base, tam: R.nomeT(mede, 'tam'), tipo: 'impl', chave: `impl|${e.poste}|${R.nomeT(mede, 'tam')}`, tx: 'Não há implantação igual no contrato. Placa e poste entram; falta definir o código.' });
    if (d) o.push({ ...base, tipo: 'os', chave: `os|${x.id}|${e.u}`, tx: `Diferente da OS ${e.os}: ${d}. Enquanto não decidir, vale o da OS.` });
    if (R.verImp(e)) o.push({ ...base, tipo: '', tx: `O encarregado escolheu a implantação ${e.im}; o app sugeria ${R.impAuto(e)}.` });
    if (['I', 'S'].includes(e.serv) && !e.pel && !(f || {}).pel) o.push({ ...base, tipo: '', tx: 'Sem película na OS e no RDO. A área da placa espera; poste e implantação entram.' });
    return o;
  }));
}
const dec = c => (J.decisoes[c] || {}).v || '';
const IMPS = [...R.IMP.P.map(i => [i[3], `${i[3]} · polimérico ${i[4] === 'P8' ? '8' : '10'} cm, ${i[0]}`]), ...R.IMP.M.map(i => [i[3], `${i[3]} · metálico, ${i[0]}`])];
function seletor(c) {
  const op = c.tipo === 'impl' ? [['', 'A definir'], ...IMPS, ['NENHUM', 'Não medir a implantação']] : [['', 'A conferir (vale a OS)'], ['OS', 'Vale o da OS'], ['RDO', 'Vale o do encarregado']], v = dec(c.chave), q = J.decisoes[c.chave];
  const nome = (op.find(o => o[0] === v) || op[0])[1], quem = q && v ? `<br><span class="note">${esc(q.por)}, ${esc(fmtDH(q.em))}</span>` : '';
  return (J.decide ? `<select data-dec="${esc(c.chave)}" aria-label="Decisão">${op.map(o => `<option value="${esc(o[0])}"${o[0] === v ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>` : esc(nome)) + quem;
}
const tag = x => `<span class="tg ${ST[sit(x)][1]}">${ST[sit(x)][0]}</span>`, bt = (id, t) => `<button class="lk" type="button" data-id="${esc(id)}">${esc(t)}</button>`;
const tab = (h, l) => l.length ? `<div class="scroll"><table class="stack"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${l.map(([id, c]) => `<tr class="${id ? 'cl' : ''} ${id && id === SEL ? 'sel' : ''}"${id ? ` data-id="${esc(id)}"` : ''}>${c.map((x, i) => `<td data-l="${h[i]}">${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nada neste filtro.</p>';
const OP = { retif: 'Retificou', zerar: 'Zerou', confirma: 'Confirmou que está certo' };
const alter = x => x.h.filter(h => !/^zer/.test(h.op));
const V = {
  rdos: l => tab(['Execução', 'Encarregado', 'Serviços', 'Veio por', 'Enviado', 'Alterações', 'Situação'], l.map(x => [x.id, [bt(x.id, fmtD(x.d)), esc(x.por), esc(x.res), via(x)[0], x.em ? esc(fmtDH(x.em)) : '', alter(x).length || '', tag(x)]])),
  avisos: l => tab(['Execução', 'Encarregado', 'O que falta resolver'], l.filter(x => avisos(x).length).map(x => [x.id, [bt(x.id, fmtD(x.d)), esc(x.por), avisos(x).map(esc).join('<br>')]])),
  retif: l => tab(['Quem e quando', 'RDO de', 'O que mudou'], l.flatMap(x => alter(x).map(h => [h.em, [x.id, [bt(x.id, `${x.por}, ${fmtDH(h.em)}`), fmtD(x.d), esc(h.tx).replace(/\n/g, '<br>')]]])).sort((a, b) => String(b[0]).localeCompare(String(a[0]))).map(y => y[1])),
  zer: l => tab(['Quem e quando', 'RDO de', 'Motivo'], l.filter(x => x.zer).map(x => [x.id, [bt(x.id, `${x.por}, ${fmtDH(x.zem)}`), fmtD(x.d), esc(x.mot)]])),
  imp: l => tab(['RDO', 'Local', 'Placa', 'Poste', 'Por que conferir', 'Decisão'], conferir(l).map(c => [c.x.id, [bt(c.x.id, `${fmtD(c.x.d)} · ${c.x.por}`), esc(`${nomeRod(c.e.rod || '')} km ${c.e.km || ''} ${c.e.lado || ''}`), esc(`${c.e.cod || ''} · ${c.tam}`), esc(POS[c.e.poste] || c.e.poste || ''), esc(c.tx), c.tipo ? seletor(c) : 'O encarregado corrige no Retificar']])),
  os: () => tab(['OS da fábrica', 'Item', 'Placa', 'Tamanho', 'Local', 'Quantidade', 'Implantadas', 'Faltam'], (J.os || []).map(f => { const q = Number(f.q) || 1, i = Math.min(q, J.cont[f.os + '|' + f.it] || 0); return ['', [esc(f.os), esc(f.it), esc(f.cod), esc(R.medF(f)), esc((f.loc || []).map(o => `${nomeRod(o[0] || '')} km ${o[1] || ''} ${o[2] || ''}`).join('; ')), q, i, q - i ? `<b>${q - i}</b>` : '<span class="tg ok">Completa</span>']]; })),
};
const sel = (k, t, o) => `<label>${t}<select data-f="${k}"><option value="">${/Medição|Rodovia|Situação/.test(t) ? "Todas" : "Todos"}</option>${o.map(x => `<option value="${esc(x[0])}"${F[k] === x[0] ? ' selected' : ''}>${esc(x[1])}</option>`).join('')}</select></label>`;
function linhasDe(x) { // resumo de cada serviço para a ficha
  const D = x.dados, km = e => `${nomeRod(e.rod || '')} km ${e.ki || e.km || ''}${e.kf ? ' a ' + e.kf : ''} ${e.lado || ''}`.trim();
  return [...(D.pint || []).map(e => [`Pintura ${e.mat || ''}${e.tt ? ', ' + e.tt : ''}`, km(e), [e.be && `bordo E ${e.be} m`, e.bd && `bordo D ${e.bd} m`, e.es && `eixo simples ${e.es} m`, e.ed && `eixo duplo ${e.ed} m`, e.tipo === 't' && e.q && `${e.q} ${e.un === 'm' ? 'm' : 'faixas'}`, e.m2 && `${e.m2} m²`, e.dsc && (e.tx || e.dsc)].filter(Boolean).join(' · '), e.fora]),
    ...(D.disp || []).map(e => [`${e.sg || 'Dispositivo'}, ${e.q || ''} ${UM[e.sg] || 'un'}`, km(e), [e.cor && 'refletivo ' + e.cor, e.sg === 'TCM' && 'sem item no contrato, não soma', e.obs].filter(Boolean).join(' · '), e.fora]),
    ...(D.plac || []).map(e => [`${e.cod || 'Placa'}, ${R.nomeT(e, 'tam') || R.nomeT(e, 'tr')}`, km(e), [POS[e.poste] || e.poste, e.np && `${e.np} poste(s)`, e.cp && `${e.cp} m`, e.pel ? R.nPel(e.pel) : '', e.os ? 'OS ' + e.os : 'Sem OS da fábrica'].filter(Boolean).join(' · '), e.fora])];
}
function ficha(x) {
  const av = avisos(x), l = linhasDe(x);
  return `<div class="ficha on" role="region" aria-label="RDO escolhido"><div class="fh"><div><h2>RDO de ${fmtD(x.d)}</h2><p>${esc(x.por)} · ${via(x)[1]}${x.em ? ` · enviado ${esc(fmtDH(x.em))}` : ''}</p></div><button class="x" type="button" data-x aria-label="Fechar">×</button></div>
  <div class="bloco">${tag(x)}${av.map(a => `<p>${esc(a)}</p>`).join('')}${x.zer ? `<p>Zerado em ${esc(fmtDH(x.zem))}. Motivo: ${esc(x.mot)}. Não conta na medição, mas continua guardado.</p>` : ''}</div>
  <div class="bloco"><h3>${x.via === 'APP' ? 'Serviços' : 'O que foi lido da folha'}</h3>${l.length ? l.map(y => `<p><b>${esc(y[0])}</b><br>${esc(y[1])}${y[2] ? `<br><span class="note">${esc(y[2])}</span>` : ''}${y[3] ? `<br><span class="tg av" style="white-space:normal">${esc(y[3])}</span>` : ''}</p>`).join('') : `<p>${x.via === 'FOTO' && !x.sit ? 'Foto recebida. A folha é lida na próxima leitura para a medição.' : x.via === 'APP' ? 'Nenhum serviço lançado.' : 'Nenhum serviço lido desta folha.'}</p>`}</div>
  ${x.h.length ? `<div class="bloco"><h3>Alterações</h3>${x.h.map(h => `<div class="hist"><b>${esc(OP[h.op] || h.op)}, ${esc(fmtDH(h.em))}</b>\n${esc(h.tx)}</div>`).join('')}</div>` : ''}
  <div class="bloco"><div class="ac">${l.length ? '<button class="bt pri" type="button" data-folha>Ver a folha</button>' : ''}${x.link ? `<a class="bt" href="${esc(x.link)}" target="_blank" rel="noopener">Abrir original</a>` : ''}${x.fotos.map((f, i) => `<button class="bt" type="button" data-foto="${i}">Foto: ${esc(f.fol || 'folha')}</button>`).join('')}</div>${x.fotos.some(f => f.al) ? `<p class="note">${x.fotos.filter(f => f.al).map(f => esc(f.al)).join('; ')}</p>` : ''}</div></div>`;
}
function des() {
  if (!J) { el().innerHTML = `<div class="card"><h2>RDO</h2><p>${esc(falha || 'Carregando os RDOs…')}</p></div>`; return; }
  const l = vis(), n = s => l.filter(x => sit(x) === s).length, x = J.rdos.find(y => y.id === SEL), uni = a => [...new Set(a)].sort().map(v => [v, v]);
  const topo = document.querySelector('#v-rdo .pg').scrollTop;
  el().className = 'wrap rdow' + (x ? ' ab' : '');
  el().innerHTML = `<div class="rdol"><div class="topo"><div><h2>RDO</h2><p class="sub">${J.decide ? 'Todos os encarregados.' : 'Só os seus RDOs.'} O que sai do app aparece aqui sozinho.${J.gerado ? ` Última leitura para a medição: ${esc(fmtDH(J.gerado))}.` : ' Ainda não houve leitura para a medição.'}</p></div><div class="bts"><button class="bt" type="button" data-xl>Baixar (Excel)</button><button class="bt" type="button" data-pdf="manual">Salvar/Imprimir (Manual)</button><button class="bt" type="button" data-pdf="modelo" aria-expanded="${MODS ? 'true' : 'false'}">Salvar/Imprimir (Modelo RDO)</button>${MODS ? `<div class="mods" role="group" aria-label="Qual modelo de RDO">${MODS.map(p => `<button class="bt pri" type="button" data-pdf="${esc(p.k)}">${esc(p.t)}</button>`).join('')}</div>` : ''}</div></div>
  <div class="filtros">${sel('med', 'Medição', MED.map(m => [m.id, m.t]))}${sel('q', 'Encarregado', uni(J.rdos.map(y => y.por)))}${sel('st', 'Situação', Object.entries(ST).map(([k, y]) => [k, y[0]]))}${sel('r', 'Rodovia', uni(J.rdos.flatMap(rods)).map(([v]) => [v, nomeRod(v)]))}</div>
  <div class="kpis"><div class="k big"><b>${l.length}</b><span>RDOs no filtro</span></div><div class="k"><b>${n('med')}</b><span>na medição</span></div><div class="k"><b>${n('agu')}</b><span>aguardando leitura</span></div><div class="k"><b>${n('av')}</b><span>com aviso</span></div><div class="k"><b>${n('zer')}</b><span>zerados</span></div></div>
  <div class="chips" role="group" aria-label="O que ver">${AB.map(a => { const q = a[0] === 'avisos' ? n('av') : a[0] === 'imp' ? conferir(l).filter(c => !c.tipo || !dec(c.chave)).length : 0; return `<button class="chip" type="button" data-a="${a[0]}" aria-pressed="${A === a[0]}">${a[1]}${q ? ` (${q})` : ''}</button>`; }).join('')}</div>
  <div class="card" style="padding:0;overflow:hidden">${V[A](l)}</div>
  <p class="note">A medição oficial depende da aprovação da fiscalização (TR 7.1, pág. 68). Aqui, “na medição” quer dizer que já entrou na nossa planilha.</p></div>${x ? ficha(x) : ''}`;
  document.querySelector('#v-rdo .pg').scrollTop = topo;
}
async function carregar(quieto) {
  let j; try { j = await chamar({ acao: 'painel_rdo', token: usu().token }); } catch (e) { j = { ok: false, erro: 'sem conexão' }; }
  if (!j.ok) { falha = `Não consegui carregar os RDOs (${j.erro}). Use Atualizar dados.`; if (!J) des(); return; }
  const mudou = JSON.stringify(j) !== JSON.stringify(J); J = j;
  if (!quieto || (mudou && !(document.activeElement && document.activeElement.closest('#rdo select')))) des(); // não fecha a lista que a pessoa está usando
}
function folha(x) {
  fechaFolha(); const d = document.createElement('div'); d.className = 'rfl'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Folha do RDO');
  const h = `<div class="rfd"><h2>RDO de ${fmtD(x.d)}${x.zer ? ' · ZERADO' : ''}</h2><p>Contrato CT 071/2026 · Encarregado: ${esc(x.por)} · ${x.em ? `Enviado em ${esc(fmtDH(x.em))}` : 'Lido do PDF'}</p>${window.RDO_FOLHA(x.dados, nomeRod)}</div>`;
  d.innerHTML = `<div class="vh"><b>Folha do RDO</b><span><button class="bt" type="button" data-imp>Imprimir ou salvar em PDF</button> <button class="bt" type="button" data-fecha>Fechar</button></span></div><div class="rfb">${h}</div>`;
  d.onclick = e => { if (e.target.closest('[data-fecha]')) fechaFolha(); else if (e.target.closest('[data-imp]')) { $('print').innerHTML = h; const t = document.title; document.title = `RDO ${fmtD(x.d).replace(/\//g, '.')} ${x.por}`; window.print(); document.title = t; } };
  document.body.appendChild(d); d.querySelector('[data-fecha]').focus();
}
async function abrirPdf(k) { // a aba abre já no clique, senão o navegador bloqueia; de lá a pessoa salva ou imprime
  if (k === 'modelo' && MODS) { MODS = null; return des(); }
  const ped = o => chamar({ acao: 'painel_rdo_manual', token: usu().token, ...o }).catch(() => ({ ok: false, erro: 'sem conexão' }));
  if (k === 'modelo') { const j = await ped({}), l = j.ok ? (j.manual.pdfs || []).filter(p => p.k !== 'manual') : []; if (!l.length) return toast(j.ok ? 'Os modelos ainda não foram colocados no sistema.' : `Não consegui abrir (${j.erro}).`); MODS = l; return des(); }
  const w = window.open('', '_blank'); if (w) w.document.body.textContent = 'Abrindo o PDF…'; const j = await ped({ pdf: k });
  if (!j.ok) { if (w) w.close(); return toast(`Não consegui abrir (${j.erro}).`); }
  const u = URL.createObjectURL(new Blob([Uint8Array.from(atob(j.b64), c => c.charCodeAt(0))], { type: 'application/pdf' })); if (w) w.location = u; else toast('O navegador bloqueou a nova aba. Libere pop-ups para este site.');
}
const fechaFolha = () => document.querySelectorAll('.rfl').forEach(d => d.remove());
function excel() {
  const l = vis(), c = a => a.map(v => ({ v, s: XL.ST.cab })), k = (x, e) => [fmtD(x.d), x.por, nomeRod(e.rod || '')], ok = l.filter(x => !x.zer), g = v => v === '' || v == null ? '' : isNaN(num(v)) || !/^[\d.,]+$/.test(String(v)) ? v : num(v);
  XL.baixar(`SIE CRNORTE · RDO${F.med ? ' · MEDIÇÃO ' + F.med : ''}`, [
    { nome: 'RDOs', larg: [12, 24, 50, 10, 18, 20, 60], linhas: [c(['EXECUÇÃO', 'ENCARREGADO', 'SERVIÇOS', 'VEIO POR', 'ENVIADO', 'SITUAÇÃO', 'AVISOS OU MOTIVO']), ...l.map(x => [fmtD(x.d), x.por, x.res, via(x)[0], x.em ? fmtDH(x.em) : '', ST[sit(x)][0], x.zer ? x.mot : avisos(x).join(' ')])] },
    { nome: 'Pintura', larg: [12, 24, 16, ...Array(15).fill(11), 30, 50], linhas: [c(['EXECUÇÃO', 'ENCARREGADO', 'RODOVIA', 'KM INI', 'KM FIM', 'MATERIAL', 'LARGURA', 'BORDO E', 'BORDO D', 'EIXO S.', 'EIXO D.', 'TRACEJADO', 'LOCAL', 'COR', 'Nº FAIXAS', 'METROS', 'ÁREA m²', 'OS', 'DESCRIÇÃO', 'FORA DA MEDIÇÃO']), ...ok.flatMap(x => (x.dados.pint || []).map(e => [...k(x, e), e.ki, e.kf, e.mat, g(e.lg), g(e.be), g(e.bd), g(e.es), g(e.ed), e.tt, e.tl, e.cor, e.tipo === 't' && e.un !== 'm' ? g(e.q) : '', e.tipo === 't' && e.un === 'm' ? g(e.q) : '', g(e.m2), e.os, [e.dsc, e.tx].filter(Boolean).join(': '), e.fora]))] },
    { nome: 'Tachas e defensas', larg: [12, 24, 16, 11, 11, 8, 10, 10, 10, 8, 10, 40, 50], linhas: [c(['EXECUÇÃO', 'ENCARREGADO', 'RODOVIA', 'KM INI', 'KM FIM', 'LADO', 'SERVIÇO', 'COR', 'QUANT.', 'UNID.', 'OS', 'OBS.', 'FORA DA MEDIÇÃO']), ...ok.flatMap(x => (x.dados.disp || []).map(e => [...k(x, e), e.ki, e.kf, e.lado, e.sg, e.cor, g(e.q), UM[e.sg] || 'un', e.os, e.obs, e.fora]))] },
    { nome: 'Placas', larg: [12, 24, 16, 11, 8, 14, 8, 12, 14, 12, 22, 10, 10, 10, 14, 40, 50], linhas: [c(['EXECUÇÃO', 'ENCARREGADO', 'RODOVIA', 'KM', 'LADO', 'Nº OS FÁBRICA', 'ITEM', 'CÓDIGO', 'TAMANHO', 'PELÍCULA', 'POSTE', 'Nº POSTES', 'COMPR.', 'SERVIÇO', 'IMPLANTAÇÃO', 'OBS.', 'FORA DA MEDIÇÃO']), ...ok.flatMap(x => (x.dados.plac || []).map(e => [...k(x, e), e.km, e.lado, e.os, e.it, e.cod, R.nomeT(e, 'tam'), e.pel ? R.nPel(e.pel) : '', POS[e.poste] || e.poste, g(e.np), g(e.cp), e.serv, e.im, e.obs, e.fora]))] },
    { nome: 'Alterações', larg: [12, 24, 18, 22, 80], linhas: [c(['EXECUÇÃO', 'ENCARREGADO', 'QUANDO', 'O QUE FEZ', 'DETALHE']), ...l.flatMap(x => x.h.map(h => [fmtD(x.d), x.por, fmtDH(h.em), OP[h.op] || h.op, h.tx]))] }]);
}
document.addEventListener('click', e => {
  if (!e.target.closest('#rdo') || !J || e.target.closest('select')) return; const b = e.target.closest('[data-a],[data-id],[data-x],[data-xl],[data-folha],[data-foto],[data-pdf]'); if (!b) return; const d = b.dataset, x = J.rdos.find(y => y.id === SEL);
  if (d.a) { A = d.a; des(); } else if (d.id) { SEL = d.id; des(); } else if ('x' in d) { SEL = ''; des(); } else if ('xl' in d) excel(); else if (d.pdf) abrirPdf(d.pdf); else if ('folha' in d) folha(x); else if (d.foto) verFoto(x.fotos[d.foto].arq, `RDO ${fmtD(x.d)} ${x.por}`);
});
document.addEventListener('change', async e => {
  const t = e.target; if (!t.closest('#rdo')) return;
  if (t.dataset.f) { F[t.dataset.f] = t.value; if (SEL && !vis().some(x => x.id === SEL)) SEL = ''; return des(); }
  if (t.dataset.dec) {
    t.disabled = true; let j; try { j = await chamar({ acao: 'painel_rdo_decidir', token: usu().token, chave: t.dataset.dec, valor: t.value }); } catch (x) { j = { ok: false, erro: 'sem conexão' }; }
    toast(j.ok ? 'Decisão guardada. Vale na próxima leitura para a medição.' : `Não consegui guardar (${j.erro}). Tente de novo.`); if (j.ok) await carregar(false); else des();
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') fechaFolha(); });
return { ligar: o => { ({ $, esc, fmtD, fmtDH, toast, chamar, verFoto, nomeRod, XL, MED, usu } = o); }, carregar, limpar() { J = null; SEL = ''; falha = ''; MODS = null; A = 'rdos'; F = { med: '', q: '', st: '', r: '' }; fechaFolha(); if ($) el().textContent = ''; } };
})();
