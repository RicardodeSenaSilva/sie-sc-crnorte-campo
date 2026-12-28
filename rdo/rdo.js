// Aba RDO (v21): foto da folha, preenchimento no celular, retificar, zerar e manual.
// Regras do Ricardo (26/12/2026): cada pessoa vê só os próprios RDOs (o servidor é quem separa); a data é a do dia da EXECUÇÃO; depois de
// emitido só se RETIFICA (pode acrescentar) ou ZERA; OS e película em branco nunca travam; com OS da fábrica, tamanho e película vêm dela.
// Tudo é guardado no IndexedDB a cada toque e sobe quando houver sinal. Pesos, áreas e itens seguem o TR e o edital do CT 071.
{
const PLACAS = window.RDO_PLACAS.nome, PIC = window.RDO_PLACAS.pic;
let C = null; // ligação com o app.js (banco, avisos, GPS, usuário)
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const n = v => Number(String(v ?? '').replace('+', '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) || 0;
const br = (v, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const dec = (v, x = 2) => n(v) ? n(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: x }) : '';
const cod = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); // código de cada linha do RDO
const clona = o => JSON.parse(JSON.stringify(o));

/* ---- dia da execução ---- */
const isoDe = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 6e4); return z.toISOString().slice(0, 10); };
const hoje = () => isoDe(new Date()), ontem = () => { const d = new Date(); d.setDate(d.getDate() - 1); return isoDe(d); };
const dma = s => s ? s.split('-').reverse().join('/') : '';
const dh = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };

/* ---- listas do contrato (as mesmas siglas da folha e da planilha da medição) ---- */
const MAT = [['AC', 'Acrílica 0,6 mm', 'fa'], ['TA', 'Termoplástico aspersão', 'f'], ['PF', 'Plástico a frio 0,6', 'f'], ['PC', 'Plást. a frio cerâmica', 'f'], ['AR', 'Alto relevo', 'f'], ['PE', 'Plást. a frio estrutura', 'f'], ['EX', 'Extrudado 3,0 mm', 'a'], ['PS', 'Plást. a frio extrudado', 'a'], ['PR', 'Pré-formado', 'a'], ['MF', 'Meio-fio / new jersey', 'a'], ['RF', 'Remoção fresagem', 'fa'], ['RJ', 'Remoção jateamento', 'fa']];
const DIS = [['TB', 'Tacha bidirecional'], ['TM', 'Tacha monodirecional'], ['TC', 'Tachão bidirecional'], ['TCM', 'Tachão monodirecional'], ['LED', 'Tacha LED solar'], ['RT', 'Remoção de tacha'], ['RTC', 'Remoção de tachão'], ['DF', 'Defensa simples', 'm'], ['AN', 'Ancoragem', 'm'], ['TE', 'Terminal absorvedor'], ['TAE', 'Terminal aéreo'], ['TR', 'Transição p/ barreira'], ['SNJ', 'Sinaliz. New Jersey'], ['SDF', 'Sinaliz. de defensa'], ['AD', 'Adesivo lima-limão'], ['RDF', 'Remoção de defensa', 'm']];
const POS = [['P8', 'Polimérico 8 cm'], ['P10', 'Polimérico 10 cm'], ['PC', 'Perfil C metálico'], ['EX', 'Estrutura que já existia'], ['SP', 'Semipórtico novo'], ['PO', 'Pórtico novo'], ['BD', 'Bandeira nova']];
const SER = [['I', 'Implantação'], ['S', 'Substituição'], ['R', 'Remoção'], ['RC', 'Recomposição'], ['L', 'Limpeza']];
const AR = { 'R1 L=0,414': .8276, 'R2 L=0,90': .3507, 'D=1,00': .7854, 'L=1,00': 1, '2,00x1,00': 2, '3,00x1,50': 4.5, '4,00x2,00': 8, '2,00x0,50': 1, '0,62x1,00': .62, '0,50x0,67': .335, '0,30x0,90': .27, '0,50x1,50': .75, '0,50x0,60': .3, '1,00x2,00': 2, '0,80x0,40': .32, 'R1 L=0,80': .5302 };
const OUT = 'OUTRA', CIC = { '1X1': [1, 2], '2X2': [2, 4], '2X4': [2, 6], '4X4': [4, 8], '4X12': [4, 16] };
const MATER = window.RDO_MAT, GMAT = { p: 'Tinta, microesfera e solvente', q: 'Termoplástico', f: 'Plástico a frio', t: 'Tachas e dispositivos' };
const COR_D = { TB: ['AM/AM', 'BR/VR'], TM: ['BR', 'AM'], TC: ['BR', 'AM', 'BR/VR', 'AM/AM'], TCM: ['BR', 'AM'], LED: ['BR', 'AM', 'BR/VR', 'AM/AM'] }; // TCM não tem item no contrato: fica anotado e não soma
const FOLHAS = ['Pintura', 'Tachas e Defensas', 'Placas'], KS = ['pint', 'disp', 'plac'], TIT = { pint: 'Pintura', disp: 'Tachas e defensas', plac: 'Placas' };
const CHUVA = { M: 'Choveu de manhã', T: 'Choveu à tarde', D: 'Choveu o dia todo', N: 'Não houve chuva nem parada' };

/* ---- estado ---- */
// S.R = registro aberto: { id, st: 'rasc' | 'rascf' | 'retif', d, dados, ... }; S.LOC/EV/FT = o que está no celular; S.SRV = o que o servidor devolveu
let S = { t: 'home', ed: null, k: '', ix: -1, m: '', z: 100, od: '', pc: 'R' }, LOC = [], EV = [], FT = [], SRV = { lista: [], cont: {} }, FAB = [], FUNC = [], FUNC_H = '', MAN = null, RODL = [];
const eu = () => (C.usu() || {}).nome || '', meu = x => x.por === eu();
const T = () => S.R.dados;
const vazio = () => ({ pint: [], disp: [], plac: [], mat: {}, ch: '', mot: '', obs: '', carro: '', maq: '', eq: [], h: ['', '', '', ''], fol: [] });
async function ler() {
  LOC = await C.todos('rdo'); EV = (await C.todos('rdoev')).sort((a, b) => a.criado.localeCompare(b.criado)); FT = await C.todos('rdofoto');
  const s = await C.pegar('cfg', 'rdo_srv'); SRV = s && s.por === eu() ? s : { lista: [], cont: {} };
  const o = await C.pegar('cfg', 'rdo_os'); FAB = (o && o.itens) || []; const fu = await C.pegar('cfg', 'rdo_func'); FUNC = (fu && fu.itens) || []; FUNC_H = (fu && fu.h) || ''; MAN = (await C.pegar('cfg', 'rdo_man')) || null;
}
// O que o encarregado vê: o servidor manda, menos quando há algo deste celular ainda por enviar
function meus() {
  const m = new Map(SRV.lista.map(x => [x.id, { ...x }]));
  LOC.filter(x => meu(x) && x.st === 'env').forEach(l => {
    const ev = EV.filter(e => e.rdo === l.id && !e.enviado), s = m.get(l.id), ft = FT.filter(f => f.rdo === l.id);
    if (s && !ev.length && !(l.sub && s.v < l.v) && !(l.zer && !s.zer)) { if (ft.some(f => !f.enviado)) s.pend = 1; return; }
    m.set(l.id, { ...(s || { por: l.por, h: [], fotos: [], exc: [], avisos: [], conf: [] }), id: l.id, d: l.d, via: l.via, dados: l.dados, res: l.res, em: l.em, zer: !!l.zer, mot: l.mot || '', zem: l.zem || '', v: l.v, sit: '', avisos: ev.length ? [] : (s || {}).avisos || [], pend: ev.length || ft.some(f => !f.enviado) ? 1 : 0, erro: (ev.find(e => e.erro && e.recusa) || {}).erro || '' });
  });
  return [...m.values()].sort((a, b) => b.d.localeCompare(a.d) || String(b.em).localeCompare(String(a.em)));
}
const achar = id => meus().find(x => x.id === id), outros = () => meus().filter(x => !x.zer && !(S.R && x.id === (S.R.de || S.R.id)));
const doDia = d => meus().filter(x => x.d === d && !x.zer), nDia = x => { const l = doDia(x.d); return l.length > 1 && l.indexOf(x) >= 0 ? `${l.length - l.indexOf(x)}º do dia` : ''; };
const rascunho = st => LOC.find(x => meu(x) && x.st === st);
// Guarda o que está aberto a cada toque. O lançamento em edição vai junto: se o celular fechar o app, ele continua de onde parou.
let tg = 0;
function guardar(ja) { clearTimeout(tg); if (!S.R) return Promise.resolve(); const R = S.R; if (S.ed && S.t.startsWith('ed:')) R.ed = { k: S.k, ix: S.ix, e: S.ed }; const f = () => C.salvar('rdo', clona(R)); if (ja) return f(); tg = setTimeout(() => f().catch(() => {}), 400); return Promise.resolve(); }

/* ---- contas e pendências ---- */
const ext = e => Math.abs(n(e.kf) - n(e.ki)), metros = e => e.un === 'm' ? n(e.q) : n(e.q) * (CIC[e.tt] ? CIC[e.tt][0] : 0);
const areaP = e => e.tipo === 'c' ? n(e.lg) * (n(e.be) + n(e.bd) + n(e.es) + 2 * n(e.ed)) : e.tipo === 't' ? n(e.lg) * metros(e) : n(e.m2);
const NOME = { rod: 'rodovia', ki: 'km inicial', kf: 'km final', mat: 'material', lg: 'largura', cor: 'cor', tt: 'tipo', tl: 'local', q: 'quantidade', m2: 'área', dsc: 'descrição', tx: 'o texto', sg: 'serviço', lado: 'lado', serv: 'serviço', poste: 'poste', cod: 'código', tam: 'tamanho', km: 'km', os: 'nº da OS', pel: 'película', np: 'nº de postes', cp: 'comprimento do poste', im: 'implantação', pr: 'perfil do poste', tr: 'tamanho da retirada', la: 'largura da placa', al: 'altura da placa', dm: 'diâmetro da placa', mdt: 'medida da placa', mdr: 'medida da retirada', rl: 'largura da retirada', rh: 'altura da retirada', rd: 'diâmetro da retirada', bra: 'braço', por: 'se estava em pórtico', cb: 'cor do bordo', ce: 'cor do eixo', be: 'bordo esquerdo', bd: 'bordo direito', es: 'eixo simples', ed: 'eixo duplo', un: 'medida em', vl: 'número da placa', obs: 'observação', tipo: 'tipo de pintura', it: 'item da OS' };
const PED = { Legenda: ['Qual legenda?', '40 km/h, PARE, ESCOLA…'], Outro: ['O que você fez?', 'Escreva o serviço'] };
const descP = e => PED[e.dsc] && e.tx ? (e.dsc === 'Outro' ? '' : 'Legenda: ') + e.tx : e.dsc || '';
function falta(k, e) {
  let r = k === 'pint' ? ['rod', 'ki', 'kf', 'mat', ...(e.tipo === 'c' ? ['lg'] : e.tipo === 't' ? ['lg', 'tt', 'tl', 'cor', 'q'] : ['dsc', ...(PED[e.dsc] ? ['tx'] : []), 'm2'])]
    : k === 'disp' ? ['rod', 'ki', 'kf', 'sg', 'lado', 'q']
    : ['rod', 'km', 'lado', 'serv', 'cod', 'tam', ...(e.tam === OUT && !n(e.dm) ? (n(e.la) || n(e.al) ? ['la', 'al'] : ['mdt']) : []), ...(['I', 'S'].includes(e.serv) ? ['poste'] : []), ...(['P8', 'P10', 'PC'].includes(e.poste) ? ['np', 'cp'] : []),
      ...(e.serv === 'S' ? ['tr', ...(e.tr === OUT && !n(e.rd) ? (n(e.rl) || n(e.rh) ? ['rl', 'rh'] : ['mdr']) : [])] : []), ...(temPrf(e) ? ['pr'] : []), ...(impAuto(e) ? ['im'] : []), ...(e.poste === 'BD' ? ['bra'] : []), ...(['R', 'RC'].includes(e.serv) ? ['por'] : [])];
  r = r.filter(c => !e[c] || (/^(ki|kf|km)$/.test(c) && !window.KM_LE(e[c]))); // km em dúvida conta como campo a completar
  if (k === 'pint' && e.tipo === 'c') { if (!areaP(e) && !r.includes('lg')) r.push('metros'); if ((n(e.be) || n(e.bd)) && !e.cb) r.push('cb'); if ((n(e.es) || n(e.ed)) && !e.ce) r.push('ce'); }
  return r.map(c => NOME[c] || c);
}
/* tamanho da placa. Outra Área: L x H, ou D para placa redonda. PARE (octógono) e R-2 (triângulo) têm conta própria no L x H */
const { PEL, LIV, nomeT, lisImp, temImp, impAuto, semImp, verImp, medF, tamF, nPel } = window.RDO_REGRA; // regras comuns ao painel, em folha.js
const forma = c => c === 'R-1' ? [2 * (Math.SQRT2 - 1), 'octógono'] : c === 'R-2' ? [.5, 'triângulo'] : [1, ''], redonda = c => /^R-\d+[a-d]?$/.test(c || '') && !/^R-[12]$/.test(c);
const areaT = (e, c) => { if (e[c] !== OUT) return AR[e[c]] || 0; const [a, b, d] = LIV[c], x = n(e[d]) ? Math.PI * n(e[d]) ** 2 / 4 : n(e[a]) * n(e[b]) * forma(e.cod)[0]; return Math.round(x * 1e4) / 1e4; };
const daFab = e => FAB.find(f => e.it && f.os === e.os && String(f.it) === String(e.it));
/* com OS da fábrica, tamanho e película vêm dela; se o encarregado marca outro, avisa e vale o da OS até conferir */
const difOS = e => window.RDO_REGRA.difOS(e, daFab(e));
const avDif = e => difOS(e) ? `Diferente da OS ${e.os}: ${difOS(e)}. A medição usa o da OS até o Ricardo conferir.` : '';
const semPel = () => T().plac.filter(e => ['I', 'S'].includes(e.serv) && !e.pel).length;
/* perfil C: o TR (5.3.4.2, pág. 46 de 129) dá o perfil de cada tamanho. C 150 tem duas chapas e outros tamanhos não estão no TR: o encarregado escolhe */
const PRF = [['PC38', '38', '38x38x10x2 mm'], ['PC75', '75', '75x40x22x2 mm'], ['PC110', '110', '110x70x25x2 mm'], ['PC150-2,7', '150, chapa 2,7', '150x85x25x2,7 mm'], ['PC150-3,4', '150, chapa 3,4', '150x85x25x3,4 mm'], ['PC250', '250', '250x85x25x2,7 mm']];
const TRP = { 'D=1,20': 'PC110', 'D=1,00': 'PC110', 'L=1,00': 'PC110', 'D=0,80': 'PC110', 'D=0,60': 'PC110', '2,00x1,00': 'PC110', '0,50x0,67': 'PC110', '0,30x0,90': 'PC75', '0,50x0,60': 'PC38', '4,00x2,00': 'PC250', '2,00x3,00': 'PC250' };
const temPrf = e => ['I', 'S'].includes(e.serv) && e.poste === 'PC' && !!nomeT(e, 'tam'), prAuto = e => temPrf(e) ? (e.pf === '110' ? 'PC110' : TRP[nomeT(e, 'tam')] || '') : '';
const is150 = e => e.pf === '150' || /^3,00x(1,50|2,00)$/.test(nomeT(e, 'tam'));
const ajPlaca = e => { let k = temPrf(e) ? (e.pf || '') + '|' + nomeT(e, 'tam') : ''; if ((e.prk || '') !== k) { e.prk = k; e.pr = prAuto(e); } k = temImp(e) ? e.poste + '|' + nomeT(e, 'tam') : ''; if ((e.imk || '') !== k) { e.imk = k; e.im = impAuto(e); } };
function alerta(k, e) {
  if (k === 'plac') { const c = n(e.cp); if (e.cp && (c < 1 || c > 9)) return `Poste de ${dec(c)} m. Confira a vírgula.`; for (const x of [areaT(e, 'tam'), areaT(e, 'tr')]) if (x > 24 || (x && x < .05)) return `Placa de ${dec(x, 4)} m². Confira se digitou em metros.`; return ''; }
  if (!e.ki || !e.kf || !ext(e)) return ''; const x = ext(e);
  if (k === 'pint' && e.tipo === 'c') { const m = Math.max(n(e.be), n(e.bd), n(e.es), n(e.ed)); if (m > x * 1.1) return `Você marcou ${br(m, 0)} m de linha em um trecho de ${br(x, 0)} m. Confira o km ou os metros.`; }
  if (k === 'pint' && e.tipo === 't' && CIC[e.tt] && n(e.q)) { const o = metros(e) / CIC[e.tt][0] * CIC[e.tt][1] / x * 100; if (o > 110 || o < 60) return `O tracejado cobre ${br(o, 0)}% do trecho. Confira se são faixas ou metros, e se o km está certo.`; }
  if (k === 'disp' && (DIS.find(d => d[0] === e.sg) || [])[2] && n(e.q) > x * 1.1) return `Você marcou ${br(n(e.q), 0)} m em um trecho de ${br(x, 0)} m.`;
  return '';
}
const faltas = D => KS.flatMap(k => (D[k] || []).flatMap((e, i) => falta(k, e).map(f => [k, i, f]))), pend = () => faltas(T()).concat(T().ch ? [] : [['fim', 0, 'chuva']]);
const nLin = D => KS.reduce((s, k) => s + (D[k] || []).length, 0);
const unD = e => (DIS.find(d => d[0] === e.sg) || [])[2] || 'un', noD = e => (DIS.find(d => d[0] === e.sg) || [])[1] || '?', trT = e => `${C.nomeRod(e.rod || '?')} · km ${e.ki || '?'} a ${e.kf || '?'}`;
// [linha 1, linha 2] em texto puro: quem mostra na tela passa pelo esc()
const resumo = (k, e) => k === 'pint' ? [trT(e), `${e.tipo === 'c' ? 'Contínua' : e.tipo === 't' ? `Tracejado ${e.tt || '?'} ${e.tl || ''}` : descP(e) || 'Área'} · ${e.mat || '?'} · ${br(areaP(e))} m²`]
  : k === 'disp' ? [trT(e), `${noD(e)} · ${e.q || '?'} ${unD(e)} · ${e.lado || '?'}`]
  : [`${e.cod || '?'} · ${C.nomeRod(e.rod || '?')} km ${e.km || '?'}`, [(SER.find(s => s[0] === e.serv) || [0, '?'])[1], e.poste === '"' ? 'mesma estrutura da linha de cima' : (POS.find(p => p[0] === e.poste) || [0, ''])[1], nomeT(e, 'tam') || '?'].filter(Boolean).join(' · ')];
const resRdo = D => { const s = KS.filter(k => (D[k] || []).length).map(k => TIT[k]), r = [...new Set(KS.flatMap(k => (D[k] || []).map(e => C.nomeRod(e.rod || ''))))].filter(Boolean); return (s.join(' e ') || 'Sem serviço lançado') + (r.length ? ' · ' + r.slice(0, 3).join(', ') : ''); };
/* serviço repetido: mesmo dia, rodovia, serviço e km que se cruza */
const mesma = (k, a, b) => { if (a.rod !== b.rod || !a.rod) return 0; if (k === 'plac') return a.cod === b.cod && (window.KM_LE(a.km) || a.km) === (window.KM_LE(b.km) || b.km) && a.lado === b.lado && !!a.km && a.serv === b.serv;
  const i = Math.max(Math.min(n(a.ki), n(a.kf)), Math.min(n(b.ki), n(b.kf))), f = Math.min(Math.max(n(a.ki), n(a.kf)), Math.max(n(b.ki), n(b.kf))); if (f <= i) return 0;
  return k === 'disp' ? a.sg === b.sg && a.lado === b.lado && !(a.cor && b.cor && a.cor !== b.cor) : a.tipo === b.tipo && (a.tipo === 't' ? a.tl === b.tl && a.cor === b.cor : a.tipo === 'a' ? a.dsc === b.dsc && (a.tx || '') === (b.tx || '') : ['be', 'bd', 'es', 'ed'].some(c => n(a[c]) && n(b[c]))); };
const repet = () => KS.flatMap(k => T()[k].flatMap((e, i) => { if (e.dok || (S.R.orig && S.R.orig.dados[k].some(o => o.u === e.u))) return [];
  const x = outros().find(x => x.d === S.R.d && (((x.via === 'FOTO' ? x.lido : x.dados) || {})[k] || []).some(b => !b.fora && mesma(k, e, b))); return x ? [[k, i, `em outro RDO seu desse dia, ${x.via === 'FOTO' ? 'por foto' : 'pelo app'}`]] : e.poste !== '"' && T()[k].slice(0, i).some(b => mesma(k, e, b)) ? [[k, i, 'neste mesmo RDO']] : []; }));
/* saldo da OS da fábrica: servidor + o que está neste celular e ainda não subiu */
const restam = f => { const k = f.os + '|' + f.it, na = new Set(SRV.lista.flatMap(x => x.zer ? [] : ((x.dados || {}).plac || []).map(p => p.u)));
  const aqui = [...LOC.filter(x => meu(x) && x.st === 'env' && !x.zer && !SRV.lista.some(s => s.id === x.id)).flatMap(x => x.dados.plac || []), ...(S.R ? S.R.dados.plac.filter((p, j) => !(S.k === 'plac' && j === S.ix)) : [])].filter(p => p.os === f.os && String(p.it) === String(f.it) && ['I', 'S'].includes(p.serv) && !na.has(p.u)).length;
  const dona = S.ed && S.ed.it && S.ed.os === f.os && String(S.ed.it) === String(f.it) && na.has(S.ed.u) ? 1 : 0; return (Number(f.q) || 1) - ((SRV.cont || {})[k] || 0) - aqui + dona; };

/* ---- retificação: o que mudou, com o valor antigo ---- */
const FORA = /^(u|dok|imk|prk|pf)$/, vt = v => v === '' || v == null ? 'vazio' : v;
function mudancas(a, b, da, db) {
  const o = []; if (da !== db) o.push(`Dia da execução: era ${dma(da)}, virou ${dma(db)}`);
  KS.forEach(k => (b[k] || []).forEach((e, i) => { const v = (a[k] || []).find(x => x.u === e.u), on = `${TIT[k]}, linha ${i + 1}`; if (!v) return o.push(`Acrescentado em ${TIT[k]}: ${resumo(k, e).join(', ')}`);
    [...new Set([...Object.keys(v), ...Object.keys(e)])].filter(c => !FORA.test(c) && String(v[c] || '') !== String(e[c] || '')).forEach(c => o.push(`${on}, ${NOME[c] || c}: era ${vt(v[c])}, virou ${vt(e[c])}`)); }));
  [['ch', 'Chuva'], ['mot', 'Motivo da paralisação'], ['obs', 'Observações'], ['carro', 'Carro apoio'], ['maq', 'Máquina']].forEach(([c, t]) => { if ((a[c] || '') !== (b[c] || '')) o.push(`${t}: era ${vt(CHUVA[a[c]] || a[c])}, virou ${vt(CHUVA[b[c]] || b[c])}`); });
  if ((a.eq || []).join() !== (b.eq || []).join()) o.push(`Equipe: era ${vt((a.eq || []).join(', '))}, virou ${vt((b.eq || []).join(', '))}`);
  if ((a.h || []).join() !== (b.h || []).join()) o.push(`Horário: era ${vt((a.h || []).filter(Boolean).join(' '))}, virou ${vt((b.h || []).filter(Boolean).join(' '))}`);
  MATER.forEach(([i, t]) => { const x = (a.mat || {})[i] || [], y = (b.mat || {})[i] || []; if ([0, 1, 2].some(j => (x[j] || '') !== (y[j] || ''))) o.push(`${t}: era recebeu ${vt(x[0])}, gastou ${vt(x[1])}; virou recebeu ${vt(y[0])}, gastou ${vt(y[1])}`); });
  return o;
}
const qtMat = g => MATER.filter(x => x[2] === g && (T().mat[x[0]] || []).some(Boolean)).length, txMat = g => qtMat(g) ? qtMat(g) + ' com valor' : 'nada anotado';
const retificando = () => !!S.R && S.R.st === 'retif', emitida = (k, u) => retificando() && S.R.orig.dados[k].some(o => o.u === u);

/* ---- peças de tela ---- */
const chips = (c, l, o = 'ed') => `<div class="ch">${l.map(x => { const [v, t, s] = Array.isArray(x) ? x : [x, x], at = o === 'ed' ? S.ed[c] : T()[c]; return `<button type="button" data-ch="${o}.${c}" data-v="${esc(v)}" class="${at === v ? 's' : ''}" aria-pressed="${at === v}">${esc(t)}${s ? `<small>${esc(s)}</small>` : ''}</button>`; }).join('')}</div>`;
const lb = (t, h, a) => `<div class="lb"><span>${t}${a ? ` <span class="aj">${a}</span>` : ''}</span>${h}</div>`;
const inp = (c, t, ph = '', md = 'decimal', o = 'ed') => `<label><span>${t}</span><input id="i-${c}" data-in="${o}.${c}" inputmode="${md}" maxlength="${c === 'obs' ? 200 : 60}" autocomplete="off" placeholder="${esc(ph)}" value="${esc((o === 'ed' ? S.ed : T())[c] ?? '')}"></label>`;
const volta = (t, s, p) => `<div class="vol"><button type="button" data-ir="${p}" aria-label="Voltar">‹</button><div><b>${t}</b><span>${s}</span></div></div>`;
const campoRod = () => lb('Rodovia', `<select id="i-rod" data-in="ed.rod" aria-label="Rodovia"><option value="">Escolha</option>${RODL.map(r => `<option value="${esc(r)}" ${S.ed.rod === r ? 'selected' : ''}>${esc(C.nomeRod(r))}</option>`).join('')}</select>`);
const trecho = () => campoRod() + `<div class="d2">${inp('ki', 'Km inicial', '10+000', 'decimal')}${inp('kf', 'Km final', '11+000', 'decimal')}</div><div class="d2"><button type="button" class="gpsb" data-gps="ki">Estou no início</button><button type="button" class="gpsb" data-gps="kf">Estou no fim</button></div>`;
const campoOS = (t, l = []) => `<label><span>${t} <span class="aj">${S.ed.it ? 'preenchido pela placa' : 'se tiver'}</span></span><input id="i-os" data-in="ed.os" maxlength="30" autocomplete="off" placeholder="Deixe em branco se não souber" value="${esc(S.ed.os || '')}"></label>` + (l.length ? chips('os', l) : '') + '<p class="sub">Pedido direto da fiscalização não tem OS. Pode deixar em branco: o RDO segue e entra na medição.</p>';
const G = { foto: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>', pre: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6zM9 9h6M9 13h6M9 17h3"/></svg>', man: '<svg viewBox="0 0 24 24"><path d="M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zM12 6v14"/></svg>' };
/* escolha da placa pela figura */
const catP = c => /^r/i.test(c || '') ? 'R' : /^a/i.test(c || '') ? 'A' : S.pc || 'R', nu = c => c.toLowerCase().replace(/[-\s]/g, '');
function fita() {
  const e = S.ed, c = S.pc;
  if (c === 'F') { const l = FAB.map((f, i) => { const u = restam(f), s = daFab(e) === f; if (u < 1 && !s) return ''; return `<button type="button" data-fab="${i}" class="${s ? 's' : ''}" aria-pressed="${s}">${f.img ? `<img src="${esc(f.img)}" alt="${esc(f.cod)}">` : `<b>${esc(f.cod)}</b>`}<b>OS ${esc(f.os)}, item ${esc(f.it)}</b><small>${medF(f)} · ${u > 1 ? 'faltam ' + u : 'falta 1'}</small></button>`; }).join('');
    return l ? `<div class="fita fab" id="fita" tabindex="0">${l}</div><p class="sub">A placa sai daqui quando é implantada.</p>` : `<div id="fita"><p class="sub">${FAB.length ? 'Todas as placas das OS da fábrica já foram implantadas.' : 'Nenhuma OS da fábrica foi inserida ainda. Escolha a placa pelos outros botões ou escreva o nome abaixo.'}</p></div>`; }
  const q = PLACAS[e.cod] || e.it ? '' : nu(e.cod || ''), l = Object.keys(PLACAS).filter(k => k[0] === c && (!q || nu(k).startsWith(q) || nu(PLACAS[k]).includes(q)));
  return l.length ? `<div class="fita" id="fita" tabindex="0">${l.map(k => `<button type="button" data-pl="${k}" class="${e.cod === k ? 's' : ''}" aria-pressed="${e.cod === k}" aria-label="${k}, ${esc(PLACAS[k])}"><img src="${PIC[k]}" alt="" width="54" height="54">${k}</button>`).join('')}</div>` : '<div id="fita"><p class="sub">Nenhuma placa do manual com esse nome. Fica valendo o texto que você escreveu.</p></div>';
}
const escolhida = () => { const e = S.ed, f = daFab(e); return f ? `OS ${esc(f.os)}, item ${esc(f.it)}` : esc(PLACAS[e.cod] || ''); };
function daOs() {
  const e = S.ed, f = daFab(e); if (!f) { const i = e.cod ? FAB.findIndex(x => x.cod === e.cod && restam(x) > 0) : -1; return i < 0 ? '' : `<button type="button" class="bt" data-fab="${i}">Está na OS ${esc(FAB[i].os)}: usar medida e poste</button>`; }
  return (f.img ? `<div class="gran"><img src="${esc(f.img)}" alt="${esc(f.cod)}"></div>` : '') + ((f.loc || []).length ? lb('Local previsto na OS', `<div class="ch">${f.loc.map((l, i) => `<button type="button" data-loc="${i}" class="${e.rod === l[0] && e.km === (window.KM_LE(l[1]) || l[1]) && e.lado === l[2] ? 's' : ''}">km ${esc(l[1])} ${esc(l[2])}<small>${esc(l[0])}</small></button>`).join('')}</div>`, 'toque se foi colocada ali') : '');
}
const conta = c => { const e = S.ed, d = LIV[c][2], x = areaT(e, c), f = n(e[d]) ? 'placa redonda' : forma(e.cod)[1]; return (x ? `Área: <b>${dec(x, 4)} m²</b>, calculada` : 'A área sai sozinha.') + (f && x ? ` (${f})` : '') + (x && !n(e[d]) && redonda(e.cod) ? `<br><span class="fal">A ${esc(e.cod)} é redonda. Se não estiver em chapa retangular, use o diâmetro.</span>` : ''); };
const medida = (c, t) => { const e = S.ed, [a, b, d] = LIV[c], x = areaT(e, c); return lb(t, chips(c, [...Object.keys(AR), [OUT, 'Outra Área']]), x && e[c] !== OUT ? dec(x, 4) + ' m²' : '') + (e[c] === OUT ? `<div class="lxa">${inp(a, 'L, largura (m)', '2,50')}<b>X</b>${inp(b, 'H, altura (m)', '1,20')}</div><div class="lxa dia"><span>ou, se for redonda</span><b>D =</b>${inp(d, 'D, diâmetro (m)', '0,80')}</div><p class="sub" id="ca-${c}">${conta(c)}</p>` : ''); };
const fotoUrls = []; const urlDe = b => { const u = URL.createObjectURL(b); fotoUrls.push(u); return u; };

/* ---- dia da execução ---- */
const erroDia = () => { const d = S.R.d; return !d ? 'Escolha o dia em que o serviço foi feito.' : d > hoje() ? 'Esse dia ainda não chegou. Confira a data.' : d < '2026-12-01' ? 'Data anterior ao início do contrato. Confira.' : ''; };
function campoDia(t) {
  const d = S.R.d, h = hoje(), o0 = ontem(), o = S.od || (d && d !== h && d !== o0), e = d ? erroDia() : '', mais = d && !e ? outros().filter(x => x.d === d).length : 0;
  return lb(t, `<div class="ch">${[[h, 'Hoje, '], [o0, 'Ontem, ']].map(x => `<button type="button" data-dia="${x[0]}" class="${d === x[0] && !o ? 's' : ''}">${x[1] + dma(x[0]).slice(0, 5)}</button>`).join('')}<button type="button" data-dia="" class="${o ? 's' : ''}">Outro dia</button></div>${o ? `<input type="date" aria-label="Dia da execução" data-dt max="${h}" value="${d || ''}">` : ''}`) + (e ? `<div class="av ver m0">${e}</div>` : d && SRV.fechada && d <= SRV.fechada ? '<div class="av m0">A medição desse dia já fechou. O serviço entra na próxima, e o Ricardo é avisado.</div>' : '')
    + (mais ? `<div class="av m0">${S.R.st === 'rascf' ? 'Você já tem RDO desse dia. Mande a foto só do que ainda não lançou.' : S.R.st === 'retif' ? 'Você já tem outro RDO desse dia.' : `Você já tem ${mais} RDO desse dia. Este será mais um. Lance só o que falta.`}</div>` : '');
}
const quando = () => SRV.leitura ? `na próxima leitura (todo dia, às ${esc(SRV.leitura)})` : 'na próxima leitura';
// etiqueta de cada RDO na lista: [texto, cor, segunda linha]
function etiqueta(x) {
  const f = x.via === 'APP' && !x.zer ? faltas(x.dados || {}).length : 0, av = avisosDe(x).length;
  if (x.erro) return ['Não aceito', 'erro', textoErro(x.erro)]; if (x.zer) return ['Zerado', '', x.mot ? 'Motivo: ' + x.mot : '']; if (x.pend) return ['No celular', 'fila', 'Sobe sozinho quando houver sinal'];
  if (x.fec) return ['Medição fechada', '', x.res]; if (av) return ['Corrigir', 'erro', av === 1 ? '1 aviso para você resolver' : av + ' avisos para você resolver']; if (f) return ['Falta completar', 'erro', f === 1 ? '1 campo em branco' : f + ' campos em branco'];
  if (x.sit === 'med') return ['Na medição', 'ok', x.res]; if (x.sit === 'fora') return ['Lançado pelo app', '', x.res]; return x.via === 'FOTO' ? ['Foto recebida', '', x.res] : ['Recebido', '', x.res];
}
const avisosDe = x => x.zer || x.fec ? [] : [...(x.avisos || []).filter(a => !(x.conf || []).includes(a.c)), ...(x.exc || []).map(u => { const p = ((x.dados || {}).plac || []).find(e => e.u === u) || {}; return { tx: `A placa ${p.cod || ''} da OS ${p.os || ''}, item ${p.it || ''}, já tinha sido implantada em outro RDO. Vale a primeira. Se foi outra placa, corrija.`, so: 1 }; })];
const ERROS = { perfil: 'Seu acesso não tem a seção RDO liberada. Fale com o escritório.', data: 'O dia da execução não foi aceito. Confira a data e o relógio do celular.', zerado: 'Este RDO já tinha sido zerado.', fechada: 'A medição deste período já fechou. Avise o Ricardo.', linha_removida: 'Falta uma linha que já estava no RDO emitido.', grande: 'RDO grande demais. Divida em dois.', dados: 'O servidor não entendeu os dados deste RDO. Avise o escritório.', motivo: 'Faltou o motivo.', tamanho: 'A foto ficou grande demais. Tire outra.', formato: 'A foto não pôde ser lida. Tire outra.' };
const textoErro = e => ERROS[e] || 'O servidor não aceitou: ' + e;

/* ---- manual e modelos de RDO em PDF: salvar no celular ou imprimir, também sem sinal ---- */
function botoesPdf() {
  const l = MAN && MAN.pdfs || [], P = S.pdfs || {}, md = l.filter(p => p.k !== 'manual'), man = l.find(p => p.k === 'manual'), p = S.im === 'man' ? man : md.find(x => x.k === S.mod); if (!l.length) return '';
  const ac = x => !P[x.k] ? `<p class="sub">${C.online() ? 'Baixando o arquivo. Os botões aparecem quando terminar.' : 'Este arquivo ainda não está no celular. Abra esta tela uma vez com internet.'}</p>`
    : `<div class="d2"><a class="bt pri" href="${P[x.k]}" download="${esc(x.arq)}" data-salvo>Salvar no celular</a><button type="button" class="bt" data-imp="${esc(x.k)}">Imprimir ou enviar</button></div>${x.k === 'manual' ? '' : '<p class="sub">Imprima em A4, deitado (paisagem), uma folha por modelo.</p>'}`;
  return `<div class="pe pdfs"><div class="d2">${man ? `<button type="button" class="bt ${S.im === 'man' ? 'esc' : ''}" data-im="man" aria-expanded="${S.im === 'man'}">Salvar/Imprimir (Manual)</button>` : ''}${md.length ? `<button type="button" class="bt ${S.im === 'mod' ? 'esc' : ''}" data-im="mod" aria-expanded="${S.im === 'mod'}">Salvar/Imprimir (Modelo RDO)</button>` : ''}</div>`
    + (S.im ? `<div class="card f">${S.im === 'mod' ? lb('Qual modelo de RDO?', `<div class="ch">${md.map(x => `<button type="button" data-mod="${esc(x.k)}" class="${S.mod === x.k ? 's' : ''}" aria-pressed="${S.mod === x.k}">${esc(x.t)}</button>`).join('')}</div>`) : ''}${p ? ac(p) : S.im === 'mod' ? '<p class="sub">Toque no modelo que você quer.</p>' : ''}</div>` : '') + '</div>';
}
async function imprimir(k) { // celular: menu do Android (impressora, WhatsApp…); computador: abre o PDF em outra aba para imprimir
  const p = MAN.pdfs.find(x => x.k === k), g = (await C.todos('manual')).find(x => x.k === 'pdf:' + k); if (!p || !g) return;
  const f = new File([g.blob], p.arq, { type: 'application/pdf' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: p.t }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  if (!window.open(S.pdfs[k], '_blank')) C.aviso('Não consegui abrir. Use Salvar no celular e imprima pelo arquivo.', 6000);
}

/* ---- telas ---- */
const X = {
home() {
  const L = meus(), r = rascunho('rasc'), rf = rascunho('rascf'), rt = LOC.filter(x => meu(x) && x.st === 'retif'), o = ontem(), dom = new Date(o + 'T12:00:00').getDay() === 0;
  return `${L.length && !dom && !L.some(x => x.d === o && !x.zer) ? `<div class="av" style="margin-top:14px"><b>Ainda não há RDO de ontem, ${dma(o).slice(0, 5)}.</b> Se teve serviço, mande a foto ou preencha pelo app.</div>` : ''}<div class="duplo">
<button type="button" class="gb pri" data-ir="foto">${G.foto}<span><b>Foto do RDO preenchido</b><small>${rf ? 'Continuar a que você começou' : 'A folha é lida e entra na medição'}</small></span><i>›</i></button>
<button type="button" class="gb pri" data-ir="top">${G.pre}<span><b>Preencher RDO</b><small>${r ? 'Continuar o que você começou' : 'Começar um novo'}</small></span><i>›</i></button>
<button type="button" class="gb man" data-ir="man">${G.man}<span><b>Manual de instruções preenchimento RDO</b><small>${MAN && MAN.pronto ? 'Abre também sem sinal' : 'Baixa com internet e depois abre sem sinal'}</small></span><i>›</i></button></div>
<div class="sec">Meus RDOs</div>
${r ? `<button type="button" class="ln" data-ir="top"><span><b>${dma(r.d) || 'Dia a escolher'}</b> · pelo app<small>${esc(nLin(r.dados) ? resRdo(r.dados) : 'Guardado neste celular, ainda não enviado')}</small></span><span class="tag fila">Em preenchimento</span></button>` : ''}
${rt.map(x => `<button type="button" class="ln" data-rt="${esc(x.de)}"><span><b>${dma(x.orig.d)}</b> · retificação começada<small>Ainda não enviada. Toque para continuar.</small></span><span class="tag fila">Em alteração</span></button>`).join('')}
${L.map(x => { const [t, c, s] = etiqueta(x), d = nDia(x); return `<button type="button" class="ln" data-meu="${esc(x.id)}"><span><b>${dma(x.d)}</b> · ${x.via === 'FOTO' ? 'por foto' : 'pelo app'}${d ? ' · ' + d : ''}<small class="${c === 'erro' ? 'fal' : ''}">${esc(s || x.res)}</small></span><span class="tag ${c}">${t}</span></button>`; }).join('')}
${L.length || r ? '' : '<p class="vazio">Você ainda não tem RDO aqui.</p>'}
<p class="bn" style="margin:12px 14px 20px">Só aparecem os RDOs do seu código de acesso.</p>`;
},
foto() {
  const R = S.R, sel = FOLHAS.filter(x => T().fol.includes(x)), fs = FT.filter(f => f.rdo === R.id), pr = sel.length && sel.every(x => fs.some(f => f.folha === x));
  return volta('Foto do RDO preenchido', 'Folha de papel', 'home') + `<div class="av"><b>A folha é lida ${quando()}</b> e entra sozinha na medição. A linha que não der para ler com certeza volta para você como aviso. Vale o dia escrito na folha.</div><div class="card f">
${campoDia('Dia em que o serviço foi feito')}
${lb('Quais folhas você usou?', `<div class="ch">${FOLHAS.map(x => `<button type="button" data-ff="${x}" class="${sel.includes(x) ? 's' : ''}" aria-pressed="${sel.includes(x)}">${x}</button>`).join('')}</div>`)}
${sel.map(x => lb(x, `<div class="ft3">${fs.filter(f => f.folha === x).map(f => `<div class="ftm"><img src="${urlDe(f.blob)}" alt="Foto da folha ${x}"><button type="button" data-ftx="${f.id}">Tirar</button></div>`).join('')}<button type="button" data-fo="${x}" data-o="Câmera">+ Câmera</button><button type="button" data-fo="${x}" data-o="Galeria">+ Galeria</button></div>${fs.filter(f => f.folha === x && f.alertas.length).map(f => `<p class="sub fal">${esc(f.alertas.join('. '))}.</p>`).join('')}`, 'uma foto por folha')).join('')}
<p class="sub">Folha inteira, reta, sem sombra e sem dedo na frente.</p></div>
<div class="pe"><button type="button" class="bt pri" data-act="mandaf" ${pr && !erroDia() ? '' : 'disabled'}>Enviar RDO</button><p class="aj m0">${!R.d ? 'Escolha o dia para enviar.' : pr ? 'Sem sinal, a foto fica guardada e sobe quando a internet voltar.' : 'Falta a foto de cada folha marcada.'}</p></div>`;
},
meu() {
  const x = achar(S.m); if (!x) return X.home(); const av = avisosDe(x), f = x.via === 'APP' && !x.zer ? faltas(x.dados || {}).length : 0, D = (x.via === 'FOTO' ? x.lido : x.dados) || {}, vivo = !x.zer && !x.fec && !x.erro, h = (x.h || []).filter(y => y.op === 'retif' || y.op === 'confirma');
  const st = x.erro ? `<div class="av ver"><b>O servidor não aceitou.</b> ${esc(textoErro(x.erro))}</div>` : x.zer ? `<div class="av"><b>Zerado por você${x.zem ? ' em ' + dh(x.zem) : ''}.</b> Motivo: ${esc(x.mot)}. Não conta na medição, mas continua guardado, e o Ricardo vê.</div>`
    : x.fec ? '<div class="av"><b>A medição deste período já fechou.</b> Avise o Ricardo para o acerto entrar na próxima medição.</div>' : x.pend ? '<div class="av"><b>Guardado no celular.</b> Sobe sozinho quando houver sinal.</div>'
    : av.length ? `<div class="av ver"><b>${av.length === 1 ? 'Há 1 aviso' : `Há ${av.length} avisos`} para você resolver.</b></div>` : f ? `<div class="av ver"><b>Faltam campos.</b> As linhas incompletas ficam fora da medição até você completar. Toque em Retificar dados.</div>`
    : x.sit === 'med' ? '<div class="av vd"><b>Este RDO está na planilha da medição.</b></div>' : x.via === 'FOTO' ? (x.sit === 'fora' ? '<div class="av"><b>Esta folha ficou fora da medição.</b> Você informou que já lançou pelo app.</div>' : `<div class="av"><b>Foto recebida.</b> A folha é lida ${quando()} e entra na medição.</div>`) : `<div class="av vd"><b>RDO recebido pelo escritório.</b> Entra na planilha da medição ${quando()}.</div>`;
  const fl = FT.filter(q => q.rdo === x.id);
  return volta('RDO de ' + dma(x.d), (x.via === 'FOTO' ? 'por foto' : 'pelo app') + (nDia(x) ? ' · ' + nDia(x) : ''), 'home') + `<p class="bn" style="margin:12px 14px 0">Serviço feito em ${dma(x.d)}. Enviado em ${dh(x.em)}.</p>` + st
    + av.map(a => `<div class="card f"><p class="sub" style="color:var(--ink)">${esc(a.tx)}</p><div class="d2">${a.so && x.via === 'FOTO' ? `<button type="button" class="bt" data-ir="top">Lançar pelo app</button><button type="button" class="bt" data-conf="${esc(a.c)}">Já lancei</button>` : '<button type="button" class="bt" data-act="retif">Corrigir</button>'}${a.so ? '' : `<button type="button" class="bt" data-conf="${esc(a.c)}">Está certo assim</button>`}</div></div>`).join('')
    + KS.filter(k => (D[k] || []).length).map(k => `<div class="card f"><b>${TIT[k]}${x.via === 'FOTO' ? ', lido da foto' : ''}</b>${D[k].map(e => { const r = resumo(k, e); return `<p class="sub" style="color:var(--ink)"><b>${esc(r[0])}</b><br>${esc(r[1])}${e.fora ? '<br><b class="fal">Fora da medição.</b>' : ''}</p>`; }).join('')}</div>`).join('')
    + (fl.length || (x.fotos || []).length ? `<div class="card f"><b>Fotos da folha</b><div class="ft3">${fl.length ? fl.map(q => `<button type="button" class="ftv" data-ver="${q.id}"><img src="${urlDe(q.blob)}" alt="Foto da folha ${esc(q.folha)}"></button>`).join('') : x.fotos.map(q => `<button type="button" data-arq="${esc(q.arq)}">Ver ${esc(q.fol)}</button>`).join('')}</div></div>` : '')
    + (h.length ? `<div class="card f"><b>Retificações</b>${h.map(y => `<p class="sub" style="color:var(--ink)">${dh(y.em)}<br>${esc(y.tx).replace(/&#10;|\n/g, '<br>')}</p>`).join('')}</div>` : '')
    + `<div class="pe" style="padding-top:14px">${x.via === 'APP' ? '<button type="button" class="bt" data-act="folha">Ver a folha</button>' : ''}${x.erro ? '<button type="button" class="bt pri" data-act="reabre">Corrigir e enviar de novo</button>' : ''}${vivo ? (S.zr ? `<b>Por que zerar este RDO?</b><p class="aj m0">Ele inteiro deixa de contar na medição e não volta. Você faz outro no lugar.</p><div class="ch">${['Dia errado', 'Rodovia errada', 'Mandei duas vezes'].map(m => `<button type="button" data-mo="${m}">${m}</button>`).join('')}</div><div class="card f"><label><span>Outro motivo</span><input id="i-mo" maxlength="150"></label></div><button type="button" class="bt exc" data-act="zeroutro">Zerar com este motivo</button><button type="button" class="bt" data-act="desist">Cancelar</button>`
      : `<button type="button" class="bt pri" data-act="retif">${x.via === 'FOTO' ? 'Retificar o dia' : 'Retificar dados'}</button><button type="button" class="bt exc" data-act="zerar">Zerar relatório</button>`) : x.zer && !doDia(x.d).length ? '<button type="button" class="bt pri" data-ir="home">Fazer outro RDO deste dia</button>' : ''}</div>`;
},
top() {
  const r = T(), P = pend(), rt = retificando(), q = k => P.filter(x => x[0] === k), l = (k, t, s, ok) => { const p = q(k); return `<button type="button" class="ln tp" data-ir="${k}"><i class="${p.length ? 'pe' : ok ? 'ok' : ''}">${p.length ? '!' : ok ? '✓' : ''}</i><span><b>${t}</b><small>${s}</small>${p.length ? `<small class="fal">Falta: ${esc([...new Set(p.map(x => x[2]))].join(', '))}</small>` : ''}</span><span>›</span></button>`; };
  const sm = r.pint.reduce((a, e) => a + areaP(e), 0), ns = (k, u) => r[k].length ? `${r[k].length} ${u}${r[k].length > 1 ? 's' : ''}` : 'Nada lançado', gu = S.R.ed;
  return volta(rt ? 'Retificar RDO de ' + dma(S.R.orig.d) : S.R.d ? 'RDO de ' + dma(S.R.d) : 'Preencher RDO', 'Salva sozinho a cada toque', rt ? 'sairt' : 'home') + (rt ? '<div class="av">Altere o que está errado ou acrescente o serviço que faltou. O valor antigo fica guardado, com seu nome e a hora.</div>' : '')
    + `<div class="card f">${campoDia(rt ? 'Dia em que o serviço foi feito' : 'Em que dia o serviço foi feito?')}</div>` + (S.R.foto ? '' : (gu ? `<button type="button" class="ln" data-act="volta-ed"><span><b>Continuar o lançamento aberto</b><small>${TIT[gu.k]}, ainda não salvo</small></span><span>›</span></button>` : '')
    + `<div class="sec">Abra só o que você fez nesse dia</div>` + l('dia', 'Dia e equipe', r.eq.length ? `${r.eq.length} pessoa${r.eq.length > 1 ? 's' : ''}` : 'Equipe, carro e horário', r.eq.length) + l('pint', 'Pintura', r.pint.length ? `${ns('pint', 'serviço')} · ${br(sm)} m²` : 'Nada lançado', r.pint.length) + l('disp', 'Tachas e defensas', ns('disp', 'serviço'), r.disp.length) + l('plac', 'Placas', ns('plac', 'placa'), r.plac.length)
    + l('mat', 'Controle de material', Object.values(r.mat).some(m => m[0] || m[1]) ? 'Preenchido' : 'O que recebeu e gastou', Object.values(r.mat).some(m => m[0] || m[1])) + l('fim', 'Chuva, paralisação e observações', CHUVA[r.ch] || 'Obrigatório', r.ch))
    + `<div class="pe" style="padding-top:14px"><button type="button" class="bt pri" data-ir="rev">${rt ? 'Conferir e salvar a retificação' : 'Revisar e enviar'}</button>${rt || !nLin(r) ? '' : '<button type="button" class="bt exc" data-act="limpa">' + (S.lp ? 'Toque de novo para apagar este rascunho' : 'Apagar este rascunho') + '</button>'}</div>`;
},
dia() {
  const fn = new Map(FUNC), eq = T().eq, nm = [...new Set([...eq, ...(FUNC.length ? fn.keys() : meus().flatMap(x => (x.dados || {}).eq || []))])]; // relação do escritório; sem ela, os nomes dos seus últimos RDOs
  return volta('Dia e equipe', 'Vem igual ao último RDO', 'top') + `<div class="card f"><dl class="auto"><dt>Execução</dt><dd>${dma(S.R.d) || 'a escolher'}</dd><dt>Preenchido em</dt><dd>${dma(hoje())}</dd><dt>Encarregado</dt><dd>${esc(eu())}</dd></dl>
<div class="d2">${inp('carro', 'Carro apoio', 'Placa', 'text', 'R')}${inp('maq', 'Máquina', 'Placa', 'text', 'R')}</div>
${lb('Equipe do dia', `${nm.length > 12 ? `<input id="i-busca" type="search" autocomplete="off" placeholder="Buscar pelo nome" aria-label="Buscar pelo nome" value="${esc(S.bn || '')}">` : ''}<div class="ch eqp" id="eqp">${nm.map(x => `<button type="button" data-eq="${esc(x)}" class="${eq.includes(x) ? 's' : ''}" aria-pressed="${eq.includes(x)}" ${achaN(x) ? '' : 'hidden'}>${esc(x)}${fn.get(x) ? `<small>${esc(fn.get(x))}</small>` : ''}</button>`).join('')}</div><div class="addn"><input id="i-nome" maxlength="60" autocomplete="off" placeholder="Nome de quem não está na lista" aria-label="Nome de quem não está na lista"><button type="button" class="bt" data-act="maisnome">Incluir</button></div>`, nm.length ? 'toque em quem veio' : 'na primeira vez, escreva os nomes')}
${lb('Horário', `<div class="d2">${['Manhã, das', 'às', 'Tarde, das', 'às'].map((t, i) => `<label><span class="aj">${t}</span><input type="time" aria-label="${t}" data-h="${i}" value="${esc(T().h[i] || '')}"></label>`).join('')}</div>`)}</div><div class="pe"><button type="button" class="bt pri" data-ir="top">Pronto</button></div>`;
},
lista(k) {
  const l = T()[k]; return volta(TIT[k], 'Uma linha por serviço e trecho', 'top') + l.map((e, i) => { const [a, b] = resumo(k, e), f = falta(k, e); return `<button type="button" class="ln" data-ed="${k}.${i}"><span><b>${esc(a)}</b><small>${esc(b)}</small>${f.length ? `<small class="fal">Falta: ${esc(f.join(', '))}</small>` : ''}${alerta(k, e) ? '<small class="fal">Conferir a medida</small>' : ''}</span><span>›</span></button>`; }).join('') + (l.length ? '' : '<p class="vazio">Nada lançado ainda.</p>')
    + `<div class="pe" style="padding-top:14px"><button type="button" class="bt pri" data-nv="${k}">+ Adicionar ${k === 'plac' ? 'placa' : 'serviço'}</button>${l.length ? `<button type="button" class="bt" data-rp="${k}">Repetir a última, mudando o km</button>` : ''}<button type="button" class="bt" data-ir="top">Voltar aos tópicos</button></div>`;
},
edpint() {
  const e = S.ed, m = MAT.filter(x => x[2].includes(e.tipo === 'a' ? 'a' : 'f')), cor = [['BR', 'Branca'], ['AM', 'Amarela']];
  return `<div class="card f">${lb('O que você pintou?', chips('tipo', [['c', 'Faixa contínua'], ['t', 'Tracejado'], ['a', 'Seta, zebrado, legenda, meio-fio']]))}${trecho()}
${lb('Material', chips('mat', m.map(x => [x[0], x[0], x[1]])), 'só os que servem para este serviço')}${e.tipo !== 'a' ? lb('Largura (m)', chips('lg', ['0,10', '0,12', '0,15', '0,20'])) : ''}
${e.tipo === 'c' ? `<div class="d2">${inp('be', 'Bordo esq. (m)')}${inp('bd', 'Bordo dir. (m)')}</div>${n(e.be) || n(e.bd) ? lb('Cor do bordo', chips('cb', cor)) : ''}<div class="d2">${inp('es', 'Eixo simples (m)')}${inp('ed', 'Eixo duplo (m)', 'metros de via')}</div>${n(e.es) || n(e.ed) ? lb('Cor do eixo', chips('ce', cor)) : ''}`
    : e.tipo === 't' ? lb('Tipo', chips('tt', Object.keys(CIC))) + lb('Local', chips('tl', ['EIXO', 'BORDO', '3ª FAIXA'])) + lb('Cor', chips('cor', cor)) + lb('Como você mediu?', chips('un', [['f', 'Contei faixas'], ['m', 'Medi em metros']])) + inp('q', e.un === 'm' ? 'Metros pintados' : 'Nº de faixas')
    : lb('O que é', chips('dsc', ['Seta', 'Zebrado', 'Legenda', 'Faixa de pedestre', 'Meio-fio', 'Outro'])) + (PED[e.dsc] ? inp('tx', ...PED[e.dsc], 'text') : '') + inp('m2', 'Área (m²)')}
${campoOS('Nº da OS')}<div class="tot"><span>Total calculado</span><b id="c-tot"></b></div><div id="c-al"></div></div>`;
},
eddisp() { const u = unD(S.ed); return `<div class="card f">${lb('Serviço', chips('sg', DIS.map(d => [d[0], d[0], d[1]])))}${trecho()}${lb('Lado', chips('lado', [['LD', 'Direito'], ['LE', 'Esquerdo'], ['EIXO', 'Eixo']]))}${S.ed.sg === 'TCM' ? '<div class="av m0">O contrato não tem item para tachão monodirecional. Fica anotado, mas não soma na medição até o escritório definir o código.</div>' : ''}${COR_D[S.ed.sg] ? lb('Cor do refletivo', chips('cor', COR_D[S.ed.sg]), 'BR branca, AM amarela, VR vermelha') : ''}${inp('q', `Quantidade (${u === 'm' ? 'metros' : 'unidades'})`)}<div id="c-al"></div>${campoOS('Nº da OS')}${inp('obs', 'Observação', '', 'text')}</div>`; },
edplac() {
  const e = S.ed; ajPlaca(e); const nova = ['I', 'S'].includes(e.serv), mes = e.poste === '"', oss = [...new Set(FAB.map(f => f.os))], f = daFab(e);
  return `<div class="card f">${mes ? '<div class="av vd m0">Mais uma placa na <b>mesma estrutura</b> da linha de cima. Não conta outra estrutura.</div>' : ''}${campoRod()}<div class="d2">${inp('km', 'Km', '12+300', 'decimal')}<button type="button" class="gpsb" data-gps="km" style="align-self:end">Estou na placa</button></div>${lb('Lado', chips('lado', [['LD', 'Direito'], ['LE', 'Esquerdo']]))}
${lb('Serviço', chips('serv', SER))}
${lb('Placa', `<div class="ch seg3">${[['R', 'Regulamentação'], ['A', 'Advertência'], ['F', 'OS Fábrica']].map(x => `<button type="button" data-pc="${x[0]}" class="${S.pc === x[0] ? 's' : ''}" aria-pressed="${S.pc === x[0]}">${x[1]}</button>`).join('')}</div>${fita()}`, 'deslize para o lado e toque na figura')}
<label><span>Placa escolhida <span class="aj" id="c-pl">${escolhida()}</span></span><input id="i-cod" data-in="ed.cod" maxlength="60" autocomplete="off" placeholder="Toque na figura ou digite: R-19, curva…" value="${esc(e.cod || '')}"></label>${daOs()}${/^R-1[4-9]$/.test(e.cod || '') ? inp('vl', 'Número escrito na placa', e.cod === 'R-19' ? '60' : '') : ''}
${nova && !mes ? lb('Poste', chips('poste', POS), e.pf ? `perfil C ${esc(e.pf)}, pela OS` : '') : ''}${e.poste === 'BD' ? lb('Bandeira', chips('bra', ['Braço simples', 'Braço duplo'])) : ''}
${medida('tam', 'Tamanho (m)')}${/^(P8|P10|PC)$/.test(e.poste || '') && nova ? `<div class="d2">${lb('Postes por placa', chips('np', ['1', '2']))}${inp('cp', 'Compr. de um poste (m)', '3,5')}</div><p class="sub">Quebrado, use vírgula: 2,5 vira 2,50. Inteiro, só o número: 3 vira 3,00.</p>` : ''}
${temPrf(e) ? lb('Perfil C do poste', chips('pr', PRF)) + `<p class="sub" style="margin-top:6px">${prAuto(e) ? (e.pr === prAuto(e) ? `O app marcou o ${e.pf ? 'da OS' : 'do edital para este tamanho'}. Se instalou outro, troque.` : 'Diferente do edital para este tamanho. A medida segue o que você marcou, e o Ricardo vai ver.') : is150(e) ? 'O C 150 tem duas chapas, com pesos diferentes. Marque a que você instalou.' : 'O edital não diz o perfil deste tamanho. Marque o que você instalou.'}</p>` : ''}
${semImp(e) ? '<div class="av m0"><b>Implantação sem igual no contrato.</b> A placa e o poste entram na medição com o tamanho que você informou. A implantação espera o Ricardo definir o código.</div>' : temImp(e) ? lb('Implantação', chips('im', lisImp(e).map(i => [i[0], i[0], i[1]])) + `<p class="sub" style="margin-top:6px">${verImp(e) ? 'Você trocou a sugestão do app. O Ricardo vai ver.' : 'O app marcou a que combina com o poste e a placa. Confira e troque se precisar.'} <button type="button" class="lk" data-man="5">Ver no manual</button></p>`) : ''}
${e.serv === 'S' ? medida('tr', 'Tamanho da placa RETIRADA') : ''}${['R', 'RC'].includes(e.serv) ? lb('Estava em pórtico?', chips('por', ['Sim', 'Não'])) : ''}
${nova ? campoOS('Nº da OS da fábrica', oss) + lb('Película', chips('pel', PEL), f && f.pel ? 'na OS: ' + esc(nPel(f.pel)) : e.it ? 'a OS não diz qual: informe você' : 'sem OS, informe você') + (e.pel ? '' : '<p class="sub">Sem ela, o RDO segue, mas a área da placa fica fora da medição até você completar.</p>') : ''}${inp('obs', 'Observação', '', 'text')}<div id="c-al"></div></div>`;
},
ed(k) {
  const em = S.ix >= 0 && emitida(k, S.ed.u);
  return volta(S.ix < 0 ? 'Novo lançamento' : 'Alterar lançamento', TIT[k], k) + X['ed' + k]() + `<div class="pe"><p class="aj m0" id="c-f"></p><button type="button" class="bt pri" data-act="salvar">Salvar</button>${k === 'plac' && /^(PO|SP|BD|")$/.test(S.ed.poste || '') ? '<button type="button" class="bt esc" data-act="mesma">Salvar e pôr outra placa nesta estrutura</button>' : ''}${S.ix >= 0 && !em ? '<button type="button" class="bt exc" data-act="excluir">Excluir</button>' : ''}${em ? '<p class="aj m0">Esta linha já foi emitida. Dá para corrigir, mas não para apagar.</p>' : ''}</div>`;
},
mat() { // já abre o grupo do serviço lançado e o que tem saldo; os outros abrem com um toque
  const r = T(), tem = i => (r.mat[i] || []).some(Boolean), us = { p: /^(AC|MF)$/, q: /^(TA|EX|AR|PR)$/, f: /^(PF|PC|PE|PS)$/ }, usa = g => g === 't' ? r.disp.length : r.pint.some(e => us[g].test(e.mat || '')), qt = qtMat;
  const nada = !Object.keys(GMAT).some(g => usa(g) || qt(g));
  return volta('Controle de material', 'Digite só o que recebeu e gastou', 'top') + Object.keys(GMAT).map(g => `<details class="gm"${usa(g) || qt(g) || nada && g === 'p' ? ' open' : ''}><summary><span>${GMAT[g]}</span><small data-gm="${g}">${txMat(g)}</small></summary><div class="card f">${MATER.filter(x => x[2] === g && (!x[3] || tem(x[0]))).map(([i, t]) => { const m = r.mat[i] || ['', '', '']; return `<div class="lb"><span>${t}</span><div class="d4">${[['Tinha', 2], ['Recebeu', 0], ['Gastou', 1]].map(([r, j]) => `<label><span class="aj">${r}</span><input aria-label="${t}, ${r.toLowerCase()}" data-mt="${i}.${j}" inputmode="decimal" maxlength="8" value="${esc(m[j] || '')}"></label>`).join('')}<div class="tot"><small>Saldo</small><b data-sd="${i}">${saldo(m)}</b></div></div></div>`; }).join('')}</div></details>`).join('') + `<div class="pe"><button type="button" class="bt pri" data-ir="top">Pronto</button></div>`;
},
fim() { return volta('Chuva, paralisação e observações', '', 'top') + `<div class="card f">${lb('Choveu ou parou?', chips('ch', [['N', 'Não houve'], ['M', 'Manhã'], ['T', 'Tarde'], ['D', 'Dia todo']], 'R'))}${T().ch && T().ch !== 'N' ? inp('mot', 'Motivo da paralisação', '', 'text', 'R') : ''}<label><span>Observações</span><textarea id="i-obs" rows="4" maxlength="900" data-in="R.obs" placeholder="Serviço sem sigla, interferência, faltou material…">${esc(T().obs)}</textarea></label></div><div class="pe"><button type="button" class="bt pri" data-ir="top">Pronto</button></div>`; },
rev() {
  const rt = retificando(), D = repet(), P = pend(), er = erroDia(), nm = { pint: 'Pintura', disp: 'Tachas', plac: 'Placa', fim: 'Fim do dia' }, M = rt ? mudancas(S.R.orig.dados, T(), S.R.orig.d, S.R.d) : [], nada = rt ? !M.length : !nLin(T()) && !T().obs && (!T().ch || T().ch === 'N');
  return volta(rt ? 'Conferir a retificação' : 'Revisar e enviar', S.R.d ? 'Serviço feito em ' + dma(S.R.d) : 'Sem o dia da execução', 'top') + (er ? `<div class="av ver"><b>${er}</b></div><div class="pe"><button type="button" class="bt" data-ir="top">Escolher o dia</button></div>` : '')
    + (rt ? `<div class="card f"><b>${M.length ? 'O que vai mudar' : 'Nada foi alterado ainda.'}</b>${M.map(m => `<p class="sub" style="color:var(--ink)">${esc(m)}</p>`).join('')}</div>` : nada ? '<div class="av"><b>Este RDO está vazio.</b> Lance pelo menos um serviço, ou escreva em Observações o que aconteceu no dia.</div>' : '')
    + (S.R.foto ? '' : (P.length ? `<div class="av"><b>${P.length === 1 ? 'Falta 1 campo' : `Faltam ${P.length} campos`}.</b> Toque para completar. Se enviar assim, essas linhas ficam fora da medição até você completar. As outras entram.</div>` + P.map(x => `<button type="button" class="ln" ${x[0] === 'fim' ? 'data-ir="fim"' : `data-ed="${x[0]}.${x[1]}"`}><span class="fal">${nm[x[0]]}${x[0] === 'fim' ? '' : ' ' + (x[1] + 1)}: falta ${esc(x[2])}</span><span>›</span></button>`).join('') : D.length || nada ? '' : '<div class="av vd"><b>Tudo preenchido.</b></div>')
    + (semPel() ? `<div class="av"><b>${semPel() === 1 ? '1 placa' : semPel() + ' placas'} sem película.</b> Pode enviar. O poste e a implantação entram na medição. A área da placa entra quando você informar a película.</div>` : '')
    + T().plac.filter(difOS).map(e => `<div class="av"><b>${esc(e.cod)}.</b> ${esc(avDif(e))}</div>`).join('') + T().plac.filter(semImp).map(e => `<div class="av"><b>${esc(e.cod)}, ${esc(nomeT(e, 'tam'))}.</b> Não há implantação igual no contrato. A placa e o poste entram, e o Ricardo define o código da implantação.</div>`).join('')
    + KS.flatMap(k => T()[k].map((e, i) => [k, i, alerta(k, e)])).filter(x => x[2]).map(x => `<button type="button" class="ln" data-ed="${x[0]}.${x[1]}"><span class="fal">${nm[x[0]]} ${x[1] + 1}: ${esc(x[2])}</span><span>›</span></button>`).join('')
    + D.map(x => `<div class="av ver"><b>Serviço repetido?</b> ${esc(resumo(x[0], T()[x[0]][x[1]]).join(', '))}. Já existe um igual, no mesmo dia e trecho, ${x[2]}.</div><div class="pe" style="padding-top:6px"><button type="button" class="bt" data-dok="${x[0]}.${x[1]}">É outro serviço, manter</button><button type="button" class="bt exc" data-dex="${x[0]}.${x[1]}">Repetido, tirar daqui</button></div>`).join(''))
    + `<div class="pe" style="padding-top:14px">${S.R.foto ? '' : '<button type="button" class="bt" data-ir="folha">Ver a folha pronta</button>'}<button type="button" class="bt pri" data-act="enviar" ${er || nada ? 'disabled' : ''}>${rt ? 'Salvar retificação' : 'Enviar RDO'}</button><p class="aj m0">Vale como assinado pelo seu código de acesso.</p></div>`;
},
folha() {
  const x = S.fl ? achar(S.m) : null, r = x ? x.dados : T(), d = x ? x.d : S.R.d;
  return volta('Folha pronta', 'RDO de ' + (dma(d) || 'dia a escolher'), S.fl ? 'meu' : 'rev') + window.RDO_FOLHA(r, C.nomeRod);
},
man() {
  const pg = MAN && MAN.paginas || 0, ok = S.pgs || {}, tem = Object.keys(ok).length;
  return volta('Manual do RDO', pg ? `${pg} páginas` : 'Instruções de preenchimento', S.mv || 'home') + botoesPdf() + (tem ? `<div class="barra manb"><div class="zm" role="group" aria-label="Tamanho da página"><button type="button" data-zm="-1" aria-label="Diminuir" ${S.z <= ZM[0] ? 'disabled' : ''}>−</button><output id="zmv" aria-live="polite">${S.z}%</output><button type="button" data-zm="1" aria-label="Aumentar" ${S.z >= ZM[ZM.length - 1] ? 'disabled' : ''}>+</button></div><select id="i-pg" data-pg aria-label="Ir para a página">${(MAN.indice || []).map(x => `<option value="${Number(x[0])}">${esc(x[1])}</option>`).join('')}</select></div>` : '')
    + (tem < pg || !pg ? `<div class="av" id="man-st">${!C.online() ? 'Sem sinal agora. O manual baixa sozinho quando houver internet.' : pg ? `Baixando o manual: ${tem} de ${pg} páginas.` : S.semMan ? 'O manual ainda não foi colocado no sistema. Fale com o escritório.' : 'Buscando o manual…'}</div>` : '')
    + `<div class="man21" style="--z:${S.z}%">${Array.from({ length: pg }, (_, i) => ok[i + 1] ? `<img id="pg${i + 1}" src="${ok[i + 1]}" width="1111" height="785" style="height:auto" alt="Página ${i + 1} do manual">` : '').join('')}</div>`;
} };
const saldo = m => { const v = n(m[2]) + n(m[0]) - n(m[1]); return String(Math.round(v * 100) / 100).replace('.', ','); };

const lisa = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), achaN = x => !S.bn || lisa(x).includes(lisa(S.bn)) || T().eq.includes(x);
/* ---- desenhar ---- */
function calc() {
  const e = S.ed; if (!e || !S.t.startsWith('ed:')) return; const k = S.k, a = alerta(k, e), f = falta(k, e);
  if ($('#c-tot')) $('#c-tot').textContent = br(areaP(e)) + ' m²';
  if ($('#c-al')) $('#c-al').innerHTML = (a ? `<div class="av ver m0">${esc(a)}</div>` : '') + (k === 'plac' && avDif(e) ? `<div class="av m0">${esc(avDif(e))}</div>` : '');
  if ($('#c-f')) $('#c-f').textContent = f.length ? 'Ainda falta: ' + f.join(', ') + '. Dá para salvar e completar depois.' : 'Completo.';
}
function des(topo) {
  const tela = C.tela, y = tela.scrollTop, t = S.t, velhas = fotoUrls.splice(0);
  tela.innerHTML = t.startsWith('ed:') ? X.ed(S.k) : KS.includes(t) ? X.lista(t) : X[t](); tela.scrollTop = topo ? 0 : y; velhas.forEach(u => URL.revokeObjectURL(u));
  const fi = $('.fita'); if (fi) { if (S.fx == null) { const b = fi.querySelector('.s'); S.fx = b ? Math.max(0, b.offsetLeft - fi.clientWidth / 2 + b.offsetWidth / 2) : 0; } fi.scrollLeft = S.fx; }
  calc(); if (S.R && !['home', 'meu', 'man'].includes(t)) guardar();
}
function novoRasc(st) { // carro, máquina, equipe, horário e saldo de material vêm do último RDO preenchido no app
  const u = meus().find(x => x.via === 'APP' && !x.zer && x.dados), D = vazio(), d = u && u.dados;
  if (d && st === 'rasc') { Object.assign(D, { carro: d.carro || '', maq: d.maq || '', eq: [...(d.eq || [])], h: [...(d.h || D.h)] }); MATER.forEach(([i]) => { const m = (d.mat || {})[i]; if (m && (m[0] || m[1] || m[2])) D.mat[i] = ['', '', saldo(m)]; }); }
  return { id: C.uuid(), por: eu(), st, d: '', dados: D, criado: new Date().toISOString() };
}
async function ir(t) {
  C.fechaAviso(); S.bn = ''; S.od = ''; S.zr = 0; S.lp = 0;
  if (t === 'sairt') { S.R = null; S.ed = null; t = S.m ? 'meu' : 'home'; }
  if (t === 'home') { if (S.R) await guardar(1); S.R = null; S.ed = null; LOC = await C.todos('rdo'); }
  if (t === 'top' && !S.R || t === 'foto') { const st = t === 'foto' ? 'rascf' : 'rasc'; S.R = rascunho(st) || novoRasc(st); if (t === 'top' && S.R.ed && S.R.ed.e) S.ed = null; }
  if (t.startsWith('ed:')) { S.k = t.slice(3); if (S.k === 'plac') { S.pc = S.ed.it ? 'F' : catP(S.ed.cod); S.fx = null; } } else if (t !== 'man' && t !== 'top') { S.ed = null; if (S.R) S.R.ed = null; }
  if (t === 'man') { S.im = ''; S.mv = S.t === 'man' ? S.mv : S.t; abrirManual(); }
  if (t !== 'folha') S.fl = 0;
  S.t = t; des(1);
}
// Só algarismos: o app põe o + sozinho. Quem digita a vírgula, o ponto ou o + separa por conta própria.
const maskKm = (t, tecla) => {
  if (/^[+,.]$/.test(tecla || '') || /[,.]/.test(t.value)) t.dataset.sep = '1'; if (!/[+,.]/.test(t.value)) t.dataset.sep = '';
  if (!t.dataset.sep) return mask(t.value); const [a, ...r] = t.value.replace(/[^\d+,.]/g, '').split(/[+,.]/), s = /[+,.]/.exec(t.value)[0]; return a.slice(0, 3) + s + r.join('').slice(0, 3);
};
const mask = v => { const d = v.replace(/\D/g, '').slice(0, 6); return d.length > 3 ? d.slice(0, -3) + '+' + d.slice(-3) : d; };
function guarda(outra) {
  const k = S.k, l = T()[k], e = { ...S.ed }; if (!e.u) e.u = cod();
  if (S.ix < 0) l.push(e); else { const a = l[S.ix]; if (['ki', 'kf', 'km', 'rod'].some(c => e[c] !== a[c])) e.dok = ''; l[S.ix] = e; }
  if (outra) { const i = S.ix < 0 ? l.length : S.ix + 1; l.splice(i, 0, { u: cod(), os: e.it ? '' : e.os || '', serv: e.serv, poste: '"', rod: e.rod, km: e.km, lado: e.lado, tam: e.tam, la: e.la || '', al: e.al || '', dm: e.dm || '' }); S.ix = i; S.ed = { ...l[i] }; S.fx = 0; des(1); C.aviso('Agora só escolha a próxima placa da mesma estrutura.'); }
  else { ir(k); C.aviso(falta(k, e).length ? 'Salvo com pendência.' : 'Salvo.'); }
}

/* ---- emitir, retificar e zerar: cada um vira um pedido na fila, na ordem ---- */
async function pedir(op, rdo, corpo) { const e = { id: C.uuid(), op, rdo, por: eu(), criado: new Date().toISOString(), enviado: '', erro: '', corpo }; await C.salvar('rdoev', e); EV.push(e); }
async function emitir() {
  const R = S.R; clearTimeout(tg);
  if (R.st === 'retif') {
    const mud = mudancas(R.orig.dados, R.dados, R.orig.d, R.d), l = LOC.find(x => x.id === R.de && x.st === 'env'), res = R.foto ? 'Folha: ' + (R.dados.fol || []).join(', ') : resRdo(R.dados), v = (R.orig.v || 1) + 1;
    await C.salvar('rdo', { ...(l || { id: R.de, por: eu(), st: 'env', via: R.foto ? 'FOTO' : 'APP', em: R.orig.em }), d: R.d, dados: clona(R.dados), res, v, sub: 1 });
    await pedir('retif', R.de, { data: R.d, dados: clona(R.dados), resumo: res, mud }); await C.apagar('rdo', R.id); S.m = R.de; S.R = null; await ler(); await ir('meu'); C.aviso('Retificação salva. O valor antigo ficou guardado.'); return C.mandar();
  }
  const foto = R.st === 'rascf', res = foto ? 'Folha: ' + R.dados.fol.join(', ') : resRdo(R.dados), em = new Date().toISOString();
  await C.salvar('rdo', { id: R.id, por: R.por, st: 'env', d: R.d, via: foto ? 'FOTO' : 'APP', dados: clona(R.dados), res, em, v: 1, criado: R.criado });
  await pedir('novo', R.id, { data: R.d, via: foto ? 'FOTO' : 'APP', dados: clona(R.dados), resumo: res });
  if (foto) for (const f of FT.filter(f => f.rdo === R.id)) { if (R.dados.fol.includes(f.folha)) { f.pronto = 1; await C.salvar('rdofoto', f); } else await C.apagar('rdofoto', f.id); }
  const fp = foto ? 0 : faltas(R.dados).length; S.R = null; await ler(); await ir('home'); C.aviso(fp ? 'RDO guardado. As linhas incompletas ficam fora da medição até você completar.' : C.online() ? (foto ? 'Foto guardada. Enviando.' : 'RDO guardado. Enviando.') : 'Guardado no celular. Sobe quando houver sinal.'); C.mandar();
}
async function zerar(mo) {
  const x = achar(S.m), l = LOC.find(y => y.id === S.m && y.st === 'env'), em = new Date().toISOString();
  await C.salvar('rdo', { ...(l || { id: x.id, por: eu(), st: 'env', via: x.via, em: x.em, d: x.d, dados: x.dados, res: x.res, v: x.v }), zer: 1, mot: mo, zem: em }); await pedir('zerar', S.m, { motivo: mo });
  const rt = LOC.find(y => y.id === 'rt-' + S.m); if (rt) await C.apagar('rdo', rt.id); S.zr = 0; await ler(); des(1); C.aviso('RDO zerado. O Ricardo fica sabendo.'); C.mandar();
}
function retificar(id) {
  const x = achar(id); if (!x) return; S.m = id; const v = LOC.find(y => y.id === 'rt-' + id);
  S.R = v && v.orig.v === x.v ? v : { id: 'rt-' + id, de: id, por: eu(), st: 'retif', foto: x.via === 'FOTO' ? 1 : 0, d: x.d, dados: { ...vazio(), ...clona(x.dados || {}) }, orig: { d: x.d, v: x.v, em: x.em, dados: { ...vazio(), ...clona(x.dados || {}) } }, criado: new Date().toISOString() };
  S.ed = null; ir('top');
}
async function reabrir() { // recusado pelo servidor: volta a ser rascunho para corrigir
  const id = S.m, ev = EV.filter(e => e.rdo === id && !e.enviado), l = LOC.find(x => x.id === id && x.st === 'env'); if (!l) return;
  if (ev.some(e => e.op === 'novo')) {
    if (rascunho(l.via === 'FOTO' ? 'rascf' : 'rasc')) return C.aviso('Termine ou apague antes o RDO que você já começou.');
    for (const e of ev) await C.apagar('rdoev', e.id); for (const f of FT.filter(f => f.rdo === id)) { f.pronto = 0; await C.salvar('rdofoto', f); }
    const R = { id, por: l.por, st: l.via === 'FOTO' ? 'rascf' : 'rasc', d: l.d, dados: l.dados, criado: l.criado || l.em }; await C.salvar('rdo', R); await ler(); S.R = null; return ir(l.via === 'FOTO' ? 'foto' : 'top');
  }
  for (const e of ev) await C.apagar('rdoev', e.id); await C.apagar('rdo', id); await ler(); ir(achar(id) ? 'meu' : 'home'); C.aviso('Alteração recusada descartada. Está valendo o que o escritório tem.', 6000);
}

/* ---- foto da folha ---- */
// Folha manuscrita precisa de mais resolução que a foto do serviço: 2576 px no lado maior
async function prepararFoto(arq) {
  const bmp = await createImageBitmap(arq, { imageOrientation: 'from-image' }).catch(() => null); if (!bmp) return null;
  const pinta = lado => { const k = Math.min(1, lado / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return c; };
  const jpg = (c, q) => new Promise(ok => c.toBlob(ok, 'image/jpeg', q)), g = pinta(2576); let blob = null; for (const q of [.86, .75, .6, .45]) { blob = await jpg(g, q); if (blob && blob.size < 2.6e6) break; }
  const p = pinta(1000), w = p.width, h = p.height, px = p.getContext('2d').getImageData(0, 0, w, h).data, l = new Float32Array(w * h); let s = 0; for (let i = 0; i < l.length; i++) s += l[i] = .3 * px[i * 4] + .59 * px[i * 4 + 1] + .11 * px[i * 4 + 2];
  let a = 0, b = 0, m = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, v = 4 * l[i] - l[i - 1] - l[i + 1] - l[i - w] - l[i + w]; a += v; b += v * v; m++; }
  const luz = s / l.length, nit = b / m - (a / m) ** 2, al = []; if (Math.max(bmp.width, bmp.height) < 1400) al.push('Foto pequena demais para ler a letra. Tire outra'); if (luz < 75) al.push('A foto parece escura. Se der, tire outra com mais luz'); if (nit < 60) al.push('A foto parece tremida. Confira e tire outra se precisar');
  return { blob, alertas: al, luz, nit };
}
async function recebeuFoto(arq, folha, origem) {
  const R = S.R; if (!R || R.st !== 'rascf') return; C.aviso('Guardando a foto…', 2000); const p = await prepararFoto(arq); if (!p || !p.blob) return C.aviso('Não consegui abrir essa foto. Tire outra.');
  const f = { id: C.uuid(), rdo: R.id, por: eu(), folha, origem, blob: p.blob, data: new Date().toISOString(), alertas: p.alertas, pronto: 0, enviado: '', erro: '' }; await C.salvar('rdofoto', f); await C.salvar('rdo', clona(R)); FT.push(f);
  C.aviso(p.alertas.length ? p.alertas[0] + '.' : 'Foto guardada.', p.alertas.length ? 7000 : 3000); if (S.t === 'foto' && C.aba() === 'rdo') des();
}

/* ---- manual ---- */
const ZM = [50, 75, 100, 125, 150, 200, 250, 300]; let baixando = false;
async function abrirManual() { const p = {}; const q = {}; for (const x of await C.todos('manual')) { const f = MAN && (MAN.pdfs || []).find(y => 'pdf:' + y.k === x.k); if (f ? f.v === x.v : MAN && x.v === MAN.v) (f ? q : p)[f ? f.k : x.k] = URL.createObjectURL(x.blob); } [S.pgs, S.pdfs].forEach(o => Object.values(o || {}).forEach(u => URL.revokeObjectURL(u))); S.pgs = p; S.pdfs = q; if (S.t === 'man' && C.aba() === 'rdo') des(); baixarManual(); }
async function baixarManual() { // baixa uma vez, página por página; se o sinal cair, continua depois de onde parou
  if (baixando || !C.online() || !C.api() || !C.usu()) return; baixando = true;
  try {
    const j = await C.post({ acao: 'rdo_manual' }); if (!j.ok) { S.semMan = j.erro === 'sem_manual'; return; }
    const m = j.manual, gu = await C.todos('manual'), tem = new Set(gu.filter(x => x.v === m.v).map(x => x.k)), pdfs = JSON.stringify(m.pdfs || []);
    if (!MAN || MAN.v !== m.v) { MAN = { k: 'rdo_man', ...m, pronto: 0 }; await C.salvar('cfg', MAN); S.pgs = {}; } else if (JSON.stringify(MAN.pdfs || []) !== pdfs) { MAN.pdfs = m.pdfs || []; await C.salvar('cfg', MAN); if (S.t === 'man' && C.aba() === 'rdo') des(); }
    const falt = (m.pdfs || []).filter(p => !gu.some(x => x.k === 'pdf:' + p.k && x.v === p.v)), baixaPdf = async p => { const q = await C.post({ acao: 'rdo_manual', pdf: p.k }); if (!q.ok) return; const blob = b64blob(q.b64, 'application/pdf'); await C.salvar('manual', { k: 'pdf:' + p.k, v: p.v, blob }); (S.pdfs = S.pdfs || {})[p.k] = URL.createObjectURL(blob); if (S.t === 'man' && C.aba() === 'rdo') des(); };
    for (const p of falt.filter(p => p.k !== 'manual')) await baixaPdf(p); // modelos primeiro: são leves
    for (let i = 1; i <= m.paginas; i++) { if (tem.has(i)) continue; const q = await C.post({ acao: 'rdo_manual', pagina: i }); if (!q.ok) return; const blob = b64blob(q.b64);
      await C.salvar('manual', { k: i, v: m.v, blob }); if (S.t === 'man' && C.aba() === 'rdo') { (S.pgs = S.pgs || {})[i] = URL.createObjectURL(blob); des(); } }
    for (const p of falt.filter(p => p.k === 'manual')) await baixaPdf(p);
    if (!MAN.pronto) { MAN.pronto = 1; await C.salvar('cfg', MAN); if (S.t === 'man' && C.aba() === 'rdo') des(); }
  } catch (e) {} finally { baixando = false; }
}
const b64blob = (b, t) => new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: t || 'image/jpeg' });
function zoom(s) { // 100% = largura da tela; mantém no lugar o ponto que está no meio da tela
  const z = ZM[ZM.indexOf(S.z) + s]; if (!z) return; const t = C.tela, m = $('.man21'), b = t.getBoundingClientRect(), y = b.top + t.clientHeight / 2, im = [...m.children].find(i => i.getBoundingClientRect().bottom >= y) || m.lastElementChild; if (!im) return;
  const r = im.getBoundingClientRect(), fy = (y - r.top) / r.height, x = m.getBoundingClientRect().left + m.clientWidth / 2, fx = (x - r.left) / r.width; S.z = z; m.style.setProperty('--z', z + '%');
  const q = im.getBoundingClientRect(); t.scrollTop += q.top + fy * q.height - y; m.scrollLeft += q.left + fx * q.width - x; $('#zmv').textContent = z + '%'; $('[data-zm="-1"]').disabled = z === ZM[0]; $('[data-zm="1"]').disabled = z === ZM[ZM.length - 1];
}

/* ---- toques e digitação (só com a aba RDO aberta) ---- */
async function clique(ev) {
  if (C.aba() !== 'rdo') return; const b = ev.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
  if (d.ir) return ir(d.ir);
  if (d.act === 'salvar' || d.act === 'mesma') return guarda(d.act === 'mesma');
  if (d.act === 'excluir') { const k = S.k, l = T()[k]; if (emitida(k, l[S.ix].u)) return; if (k === 'plac' && /^(PO|SP|BD)$/.test(l[S.ix].poste) && l[S.ix + 1] && l[S.ix + 1].poste === '"') l[S.ix + 1].poste = l[S.ix].poste; l.splice(S.ix, 1); await ir(k); return C.aviso('Excluído.'); }
  if (d.act === 'volta-ed') { const g = S.R.ed; S.ix = g.ix; S.ed = g.e; return ir('ed:' + g.k); }
  if (d.act === 'enviar') { b.disabled = true; return emitir(); } if (d.act === 'mandaf') { b.disabled = true; return emitir(); }
  if (d.act === 'retif') return retificar(S.m); if (d.rt) return retificar(d.rt); if (d.act === 'reabre') return reabrir();
  if (d.act === 'zerar') { S.zr = 1; des(); C.tela.scrollTop = 1e6; return; } if (d.act === 'desist') { S.zr = 0; return des(); }
  if (d.mo) return zerar(d.mo.toLowerCase()); if (d.act === 'zeroutro') { const m = $('#i-mo').value.trim(); return m ? zerar(m) : C.aviso('Escreva o motivo.'); }
  if (d.act === 'folha') { S.fl = 1; S.t = 'folha'; return des(1); }
  if (d.act === 'limpa') { if (!S.lp) { S.lp = 1; return des(); } const id = S.R.id; clearTimeout(tg); S.R = null; await C.apagar('rdo', id); await ler(); await ir('home'); return C.aviso('Rascunho apagado.'); }
  if (d.act === 'maisnome') { const v = $('#i-nome').value.trim(); if (v && !T().eq.includes(v)) T().eq.push(v); return des(); }
  if (d.meu) { S.m = d.meu; return ir('meu'); }
  if (d.conf) { const x = achar(S.m), a = x.avisos.find(y => y.c === d.conf); await pedir('confirma', S.m, { aviso: d.conf, aviso_texto: a ? a.tx : '' }); const s = SRV.lista.find(y => y.id === S.m); if (s) { s.conf = [...(s.conf || []), d.conf]; await C.salvar('cfg', SRV); } des(); C.aviso('Confirmado.'); return C.mandar(); }
  if ('dia' in d) { if (d.dia) { S.od = ''; S.R.d = d.dia; } else { S.od = 1; S.R.d = ''; } return des(); }
  if (d.ff) { const f = T().fol, i = f.indexOf(d.ff); i < 0 ? f.push(d.ff) : f.splice(i, 1); return des(); }
  if (d.fo) return C.pegarFoto(d.o, arq => recebeuFoto(arq, d.fo, d.o));
  if (d.ftx) { await C.apagar('rdofoto', d.ftx); FT = FT.filter(f => f.id !== d.ftx); return des(); }
  if (d.ver) { const f = FT.find(x => x.id === d.ver); return C.verFoto('Folha ' + f.folha, URL.createObjectURL(f.blob)); }
  if (d.arq) return C.verFoto('Foto da folha', '', d.arq, 'rdo_foto_ver');
  if (d.nv) { const u = T()[d.nv].slice(-1)[0]; S.ix = -1; S.k = d.nv; S.ed = { tipo: 'c', un: 'f', serv: 'I', rod: u ? u.rod : '', lado: d.nv === 'plac' && u ? u.lado : '' }; return ir('ed:' + d.nv); }
  if (d.rp) { const u = T()[d.rp].slice(-1)[0]; S.ix = -1; S.k = d.rp; S.ed = { ...u, u: '', dok: '', ki: u.kf || '', kf: '', km: '' }; if (d.rp === 'plac' && u.it) Object.assign(S.ed, { it: '', cod: '' }); if (u.poste === '"') S.ed.poste = ''; return ir('ed:' + d.rp); }
  if (d.ed) { const [k, i] = d.ed.split('.'); S.ix = +i; S.k = k; S.ed = { ...T()[k][i] }; return ir('ed:' + k); }
  if (d.ch) {
    const [o, c] = d.ch.split('.'), q = o === 'ed' ? S.ed : T(); q[c] = q[c] === d.v && c !== 'tipo' && c !== 'un' ? '' : d.v;
    if (c === 'tipo') { if (!(MAT.find(m => m[0] === q.mat) || ['', '', ''])[2].includes(d.v === 'a' ? 'a' : 'f')) q.mat = ''; (d.v === 'c' ? ['tt', 'tl', 'cor', 'q', 'dsc', 'tx', 'm2'] : d.v === 't' ? ['be', 'bd', 'es', 'ed', 'cb', 'ce', 'dsc', 'tx', 'm2'] : ['be', 'bd', 'es', 'ed', 'cb', 'ce', 'tt', 'tl', 'cor', 'q', 'lg']).forEach(x => q[x] = ''); }
    if (c === 'sg' && !(COR_D[q.sg] || []).includes(q.cor)) q.cor = '';
    if (c === 'dsc') q.tx = ''; if (c === 'os' && q.it) q.it = ''; if (LIV[c] && q[c] !== OUT) LIV[c].forEach(x => q[x] = ''); if (c === 'poste') { if (!/^(P8|P10|PC)$/.test(q.poste)) q.np = q.cp = ''; if (q.poste !== 'BD') q.bra = ''; q.pf = ''; }
    if (c === 'serv') { if (!['I', 'S'].includes(q.serv)) q.poste = q.np = q.cp = q.bra = q.pel = ''; if (q.serv !== 'S') q.tr = q.rl = q.rh = q.rd = ''; if (!['R', 'RC'].includes(q.serv)) q.por = ''; }
    if (c === 'ch' && q.ch === 'N') q.mot = ''; return des();
  }
  if (d.dok) { const [k, i] = d.dok.split('.'); T()[k][i].dok = '1'; return des(); }
  if (d.dex) { const [k, i] = d.dex.split('.'); T()[k].splice(i, 1); return des(); }
  if (d.pc) { S.pc = d.pc; S.fx = 0; if (d.pc !== 'F' && !S.ed.it && !PLACAS[S.ed.cod]) S.ed.cod = ''; return des(); }
  if (d.pl) { const q = S.ed; if (q.it) q.it = q.pel = q.os = q.tam = q.la = q.al = q.dm = q.pf = ''; q.vl = ''; q.cod = q.cod === d.pl ? '' : d.pl; return des(); }
  if (d.fab) { const f = FAB[d.fab], q = S.ed, m = tamF(f); Object.assign(q, { vl: '', cod: f.cod, os: f.os, it: String(f.it), pf: '', pel: f.pel || '' }, AR[m] ? { tam: m, la: '', al: '', dm: '' } : /^D=/.test(m) ? { tam: OUT, la: '', al: '', dm: dec(f.w) } : { tam: OUT, la: dec(f.w), al: dec(f.h), dm: '' }); if (f.serv) q.serv = f.serv; if (q.poste !== '"') Object.assign(q, { poste: f.po || '', cp: f.cp || '', pf: f.pf || '', np: '' }); des(); return C.aviso(`Preenchido pela OS ${f.os}: medida ${medF(f)}${f.pel ? ', película ' + nPel(f.pel) : ''}${f.cp ? ` e poste de ${f.cp} m` : ''}.`); }
  if (d.loc) { [S.ed.rod, S.ed.km, S.ed.lado] = daFab(S.ed).loc[d.loc]; S.ed.km = window.KM_LE(S.ed.km) || S.ed.km; return des(); }
  if (d.gps) { const e = S.ed; b.disabled = true; b.textContent = 'Lendo o GPS…'; const g = await C.gps(), k = g && await C.kmDe(g.lat, g.lon); if (S.ed !== e) return; if (k) { if (e.rod && e.rod !== k.rod) C.aviso(`Rodovia trocada para ${C.nomeRod(k.rod)}, pelo GPS.`, 5000); else C.aviso(`${C.nomeRod(k.rod)} km ${k.km}, pelo GPS (precisão de ${g.acc} m).`); e.rod = k.rod; e[d.gps] = k.km; } else C.aviso(g ? 'Você está longe das rodovias da CRNOR. Digite o km.' : 'Não consegui ler o GPS. Digite o km.'); return des(); }
  if (d.eq) { const q = T().eq, i = q.indexOf(d.eq); i < 0 ? q.push(d.eq) : q.splice(i, 1); return des(); }
  if (d.man) { await guardar(1); await ir('man'); const p = $('#pg' + d.man); if (p) p.scrollIntoView(); return; }
  if (d.zm) return zoom(+d.zm);
  if (d.im) { S.im = S.im === d.im ? '' : d.im; return des(); } if (d.mod) { S.mod = d.mod; return des(); } if (d.imp) return imprimir(d.imp);
}
function digitou(ev) {
  if (C.aba() !== 'rdo') return; const t = ev.target, d = t.dataset;
  if (t.id === 'i-busca') { S.bn = t.value; document.querySelectorAll('[data-eq]').forEach(b => { b.hidden = !achaN(b.dataset.eq); }); return; }
  if (d.in) {
    const [o, c] = d.in.split('.'); if (o === 'ed' && /^(ki|kf|km)$/.test(c)) t.value = maskKm(t, ev.data); (o === 'ed' ? S.ed : T())[c] = o === 'ed' && /^(ki|kf|km)$/.test(c) ? window.KM_LE(t.value) || t.value : t.value;
    if (S.t === 'ed:plac' && c === 'os') { if (S.ed.it) { S.ed.it = ''; des(); const i = $('#i-os'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } document.querySelectorAll('[data-ch="ed.os"]').forEach(b => { const v = b.dataset.v === S.ed.os; b.classList.toggle('s', v); b.setAttribute('aria-pressed', v); }); }
    if (S.t === 'ed:plac' && o === 'ed') { const e = S.ed; if (c === 'cod') { e.it = e.vl = ''; if (/^[ra]-?\d/i.test(t.value) || S.pc === 'F') S.pc = catP(t.value) === 'F' ? 'R' : catP(t.value); S.fx = 0; $('#fita').outerHTML = fita(); $('#c-pl').textContent = PLACAS[e.cod] || ''; document.querySelectorAll('[data-pc]').forEach(b => b.classList.toggle('s', b.dataset.pc === S.pc)); }
      for (const m in LIV) { const [a, b, q] = LIV[m]; if ($('#ca-' + m)) { const z = c === q && t.value ? [a, b] : (c === a || c === b) && t.value ? [q] : []; z.forEach(x => { e[x] = ''; $('#i-' + x).value = ''; }); $('#ca-' + m).innerHTML = conta(m); } } }
    calc(); guardar();
  } else if (d.mt) { const [i, j] = d.mt.split('.').map(Number), m = T().mat[i] = T().mat[i] || ['', '', '']; m[j] = t.value; $(`[data-sd="${i}"]`).textContent = saldo(m); const g = MATER.find(x => x[0] === i)[2]; $(`[data-gm="${g}"]`).textContent = txMat(g); guardar(); }
  else if (d.h) { T().h[d.h] = t.value; guardar(); }
}
function mudou(ev) {
  if (C.aba() !== 'rdo') return; const t = ev.target, d = t.dataset;
  if ('dt' in d) { S.R.d = t.value; S.od = 1; return des(); } if ('pg' in d) { const p = $('#pg' + t.value); return p ? p.scrollIntoView() : C.aviso('Essa página ainda não baixou.'); }
  if (/^ed\.(ki|kf|km)$/.test(d.in || '') && t.value) { const k = window.KM_LE(t.value); if (k) { t.value = k; t.dataset.sep = ''; } else C.aviso(/[+]/.test(t.value) ? 'Escreva os metros com 3 números: 45+005 ou 45+500.' : 'Escreva o km e os metros: 45+300 ou 45,300.', 6000); }
  const m = /^ed\.(cp|la|al|dm|rl|rh|rd)$/.exec(d.in || ''); if (m) S.ed[m[1]] = t.value = dec(t.value);
  if (d.in === 'ed.cod') { const k = Object.keys(PLACAS).find(x => nu(x) === nu(S.ed.cod)); if (k) S.ed.cod = k; }
  if (/^ed\.(be|bd|es|ed|cod|cp|la|al|dm|rl|rh|rd)$/.test(d.in || '')) { const e = S.ed; setTimeout(() => { if (S.ed !== e || C.aba() !== 'rdo') return; const a = document.activeElement && document.activeElement.id; des(); if (a && $('#' + a)) $('#' + a).focus(); }, 120); }
}

/* ---- ligação com o app ---- */
window.RDO = {
  ligar(c) { C = c; C.tela.addEventListener('click', clique); C.tela.addEventListener('input', digitou); C.tela.addEventListener('change', mudou); C.tela.addEventListener('scroll', e => { if (e.target.id === 'fita') S.fx = e.target.scrollLeft; }, true); },
  async iniciar() { S = { ...S, t: 'home', R: null, ed: null, m: '', zr: 0 }; await ler(); C.rodovias().then(r => { RODL = r; }); if (C.tem()) setTimeout(baixarManual, 6000); },
  desenhar() { if (!C.tem()) return; des(); },
  naHome: () => S.t === 'home' || S.t === 'meu' && !S.zr,
  paraHome() { if (S.t !== 'home') return ir('home'); des(1); },
  sair() { if (S.R) guardar(1); Object.values(S.pgs || {}).forEach(u => URL.revokeObjectURL(u)); S = { ...S, t: 'home', R: null, ed: null, pgs: null }; SRV = { lista: [], cont: {} }; FUNC = []; FUNC_H = ''; },
  // o que falta enviar DESTA pessoa; o que é de outro usuário deste celular espera ele entrar de novo
  fila: () => ({ ev: EV.filter(e => !e.enviado && meu(e)), ft: FT.filter(f => f.pronto && !f.enviado && meu(f)), alheios: EV.filter(e => !e.enviado && !meu(e)).length + FT.filter(f => f.pronto && !f.enviado && !meu(f)).length }),
  hash: () => SRV.h || '', hashFunc: () => FUNC_H,
  async chegou(j) { // resposta do servidor na consulta leve
    if (!j || !C.usu()) return false; let mudou = false;
    if (j.lista) { SRV = { k: 'rdo_srv', por: eu(), h: j.h, lista: j.lista }; mudou = true; }
    if (JSON.stringify([SRV.cont, SRV.fechada, SRV.leitura]) !== JSON.stringify([j.cont, j.fechada, j.leitura])) mudou = true;
    Object.assign(SRV, { k: 'rdo_srv', por: eu(), cont: j.cont || {}, fechada: j.fechada || '', leitura: j.leitura || '' }); if (mudou) await C.salvar('cfg', SRV);
    const o = await C.pegar('cfg', 'rdo_os'); if (((o && o.v) || '') !== (j.os_v || '')) { const r = j.os_v ? await C.post({ acao: 'rdo_os' }) : { ok: true, v: '', itens: [] }; if (r.ok) { FAB = r.itens || []; await C.salvar('cfg', { k: 'rdo_os', v: r.v, itens: FAB }); mudou = true; } }
    if (Array.isArray(j.func)) { await C.salvar('cfg', { k: 'rdo_func', h: j.func_h, itens: j.func }); FUNC = j.func; FUNC_H = j.func_h; }
    return mudou;
  },
  async enviar(forca) { // na ordem em que foram feitos; se um RDO falha, os pedidos seguintes DELE esperam
    const trava = new Set(), f = this.fila();
    for (const e of f.ev) {
      if (trava.has(e.rdo)) continue;
      if (e.recusa && !forca && Date.now() - (e.tentou || 0) < 6e5) { trava.add(e.rdo); continue; } // recusado: tenta de novo só a cada 10 min
      e.tentou = Date.now();
      try { const j = await C.post({ acao: 'rdo', id: e.id, rdo: e.rdo, op: e.op, feito: e.criado, ...e.corpo }); if (j.erro === 'sessao') return 'sessao'; if (j.ok) { e.enviado = new Date().toISOString(); e.erro = ''; e.recusa = 0; } else { e.erro = j.erro || 'falha'; e.recusa = ERROS[j.erro] ? 1 : 0; trava.add(e.rdo); } } catch (x) { e.erro = 'sem resposta'; e.recusa = 0; trava.add(e.rdo); }
      await C.salvar('rdoev', e); if (!C.online()) break;
    }
    for (const p of f.ft) {
      if (EV.some(e => e.rdo === p.rdo && e.op === 'novo' && !e.enviado)) continue;
      try { const j = await C.post({ acao: 'rdo_foto', id: p.id, rdo: p.rdo, folha: p.folha, origem: p.origem, data_foto: p.data, alertas: p.alertas, imagem: await C.b64(p.blob) }); if (j.erro === 'sessao') return 'sessao'; if (j.ok) { p.enviado = new Date().toISOString(); p.erro = ''; } else p.erro = j.erro || 'falha'; } catch (x) { p.erro = 'sem resposta'; }
      await C.salvar('rdofoto', p); if (!C.online()) break;
    }
    return '';
  },
  recarregar: ler,
  htmlEnvios() { const f = this.fila(), t = f.ev.length + f.ft.length, OP = { novo: 'RDO novo', retif: 'Retificação', zerar: 'RDO zerado', confirma: 'Aviso confirmado' }, dia = id => { const x = achar(id); return x ? ' de ' + dma(x.d) : ''; };
    return (t || EV.some(meu) || f.alheios) ? '<h3 class="h3">RDO</h3>' + [...f.ev.map(e => [OP[e.op] + dia(e.rdo), dh(e.criado), e.recusa ? textoErro(e.erro) : e.erro]), ...f.ft.map(p => ['Foto da folha ' + p.folha + dia(p.rdo), dh(p.data), p.erro && ERROS[p.erro] || p.erro])].map(x => `<div class="env"><div class="rv">RDO</div><div><b>${esc(x[0])}</b><small>${esc(x[1])}</small>${x[2] ? `<small style="color:#B83832">Falhou: ${esc(x[2])}</small>` : ''}</div><span class="tag ${x[2] ? 'erro' : 'fila'}">${x[2] ? 'Tentar de novo' : 'No celular'}</span></div>`).join('')
      + (t ? '' : '<div class="env"><div class="rv">RDO</div><div><b>Seus RDOs foram enviados</b></div><span class="tag ok">Enviados</span></div>') + (f.alheios ? `<p class="bn" style="margin:10px 14px">Há ${f.alheios} envio(s) de RDO de outra pessoa neste celular. Sobem quando ela entrar com o código dela.</p>` : '') : ''; }
};
}
