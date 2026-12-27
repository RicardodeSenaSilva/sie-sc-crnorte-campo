// Km escrito de qualquer jeito -> "45+300". O + e a vírgula (ou ponto) separam quilômetro e metros: 045+300 = 45,300.
// Depois da vírgula, 1 ou 2 algarismos são decimais (45,5 = 45+500). Devolve '' quando há dúvida: 45+5 (5 ou 500 m?) e 300 sozinho (km 300 ou metro 300?).
window.KM_LE = v => {
  const s = String(v ?? '').replace(/km|\s/gi, ''); let m;
  if ((m = /^(\d{1,3})[+,.](\d{3})$/.exec(s)) || (m = /^(\d{1,3})(\d{3})$/.exec(s))) return +m[1] + '+' + m[2];
  if ((m = /^(\d{1,3})[,.](\d{1,2})$/.exec(s))) return +m[1] + '+' + m[2].padEnd(3, '0');
  return /^(0?\d{1,2})$/.test(s) ? +s + '+000' : '';
};
// Regras que o app e o painel web usam iguais: itens de implantação do contrato e placa diferente da OS da fábrica.
window.RDO_REGRA = (() => {
const n = v => Number(String(v ?? '').replace('+', '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) || 0;
const dec = (v, x = 2) => n(v) ? n(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: x }) : '';
const OUT = 'OUTRA';
const PEL = [['III+SI', 'III + SI'], ['X+SI', 'X + SI'], ['X+X', 'X + X', 'placa aérea']]; // os três itens de placa do contrato
const LIV = { tam: ['la', 'al', 'dm'], tr: ['rl', 'rh', 'rd'] };
const nomeT = (e, c) => { const [a, b, m] = LIV[c]; return e[c] !== OUT ? e[c] || '' : n(e[m]) ? `D=${dec(e[m])}` : n(e[a]) && n(e[b]) ? `${dec(e[a])}x${dec(e[b])}` : ''; };
/* implantação: itens do contrato por suporte e tamanho. [nome, explicação, tamanhos que casam, código, poste] */
const IMP = { P: [['1,00 m', '1 poste, placa redonda ou losango', ['D=1,00', 'L=1,00'], 'CPU168531', 'P8'], ['2,00x1,00', '2 postes', ['2,00x1,00', '1,00x2,00'], 'CPU168533', 'P10'], ['3,00x1,50', '2 postes', ['3,00x1,50'], 'CPU168536', 'P10'], ['4,00x2,00', '2 postes', ['4,00x2,00'], 'CPU168538', 'P10']],
  M: [['R-1', 'PARE', ['R1 L=0,414', 'R1 L=0,80'], 'CPU168591'], ['R-2', 'triângulo', ['R2 L=0,90'], 'CPU169027'], ['1,00 m', 'placa redonda ou losango', ['D=1,00', 'L=1,00'], 'CPU168604'], ['2,00x1,00', '2 postes', ['2,00x1,00', '1,00x2,00'], 'CPU168652'], ['2,00x0,50', 'indicativa estreita', ['2,00x0,50'], 'CPU168650'], ['0,62x1,00', 'ponto de ônibus', ['0,62x1,00'], 'CPU168648'], ['0,50x0,67', 'marco de km', ['0,50x0,67'], 'CPU168646'], ['0,30x0,90', 'marcador de perigo', ['0,30x0,90'], 'CPU168645'], ['0,50x1,50', 'marcador de perigo', ['0,50x1,50'], 'CPU168649'], ['0,50x0,60', 'delineador', ['0,50x0,60'], 'CPU168606']] };
const temImp = e => ['I', 'S'].includes(e.serv) && /^(P8|P10|PC)$/.test(e.poste || '') && !!nomeT(e, 'tam'), lisImp = e => IMP[e.poste === 'PC' ? 'M' : 'P'];
const impAuto = e => { const i = temImp(e) && lisImp(e).find(i => i[2].includes(nomeT(e, 'tam')) && (!i[4] || i[4] === e.poste)); return i ? i[0] : ''; };
const semImp = e => temImp(e) && !impAuto(e), verImp = e => temImp(e) && !!impAuto(e) && !!e.im && e.im !== impAuto(e);
const medF = f => f.un ? dec(f.w) + ' m' : dec(f.w) + 'x' + dec(f.h), tamF = f => f.un ? 'R1 L=0,80' : Number(f.w) === Number(f.h) && /^R-(?![12]$)/.test(f.cod || '') ? 'D=' + dec(f.w) : Number(f.w) === 1 && Number(f.h) === 1 && /^A-/.test(f.cod || '') ? 'L=1,00' : medF(f), nPel = p => (PEL.find(x => x[0] === p) || ['', p])[1];
const difOS = (e, f) => { const t = nomeT(e, 'tam'); return f ? [t && t !== tamF(f) && `tamanho ${t}, e na OS está ${tamF(f)}`, f.pel && e.pel && e.pel !== f.pel && `película ${nPel(e.pel)}, e na OS está ${nPel(f.pel)}`].filter(Boolean).join('; ') : ''; };
return { PEL, LIV, nomeT, IMP, temImp, lisImp, impAuto, semImp, verImp, medF, tamF, nPel, difOS };
})();
// Controle de material: [número fixo guardado no RDO, nome, grupo]. Nunca reaproveitar um número. Com 1 no fim: nome de RDO antigo, só aparece se tiver valor.
window.RDO_MAT = [[0, 'Tinta branca (balde)', 'p'], [1, 'Tinta amarela (balde)', 'p'], [6, 'Microesfera DG-12 (saco)', 'p'], [7, 'Microesfera DG-04 (saco)', 'p'], [8, 'Microesfera Premix (saco)', 'p'], [40, 'Microesfera Cerâmica (saco)', 'p'], [2, 'Microesfera sem tipo (saco)', 'p', 1], [3, 'Solvente (L)', 'p'],
  [20, 'Termoplástico Aspersão BR (saco)', 'q'], [21, 'Termoplástico Aspersão AM (saco)', 'q'], [22, 'Termoplástico Extrusão BR (saco)', 'q'], [23, 'Termoplástico Extrusão AM (saco)', 'q'], [24, 'Termoplástico Alto Relevo BR (saco)', 'q'], [25, 'Termoplástico Alto Relevo AM (saco)', 'q'], [38, 'Termoplástico Pré-formado BR (m²)', 'q'], [39, 'Termoplástico Pré-formado AM (m²)', 'q'], [4, 'Termoplástico sem tipo (saco)', 'q', 1],
  // plástico a frio: os 4 tipos do contrato (CPU167902, CPU167909, 5213412 e CPU167953)
  [26, 'Plástico a frio Aspersão 0,6 mm BR (balde)', 'f'], [27, 'Plástico a frio Aspersão 0,6 mm AM (balde)', 'f'], [28, 'Plástico a frio Aspersão 0,6 mm VR (balde)', 'f'], [29, 'Plástico a frio Aspersão 1,0 mm c/ cerâmica BR (balde)', 'f'], [30, 'Plástico a frio Aspersão 1,0 mm c/ cerâmica AM (balde)', 'f'], [32, 'Plástico a frio Estrutura BR (balde)', 'f'], [33, 'Plástico a frio Estrutura AM (balde)', 'f'], [35, 'Plástico a frio Extrusão BR (balde)', 'f'], [36, 'Plástico a frio Extrusão AM (balde)', 'f'], [37, 'Plástico a frio Extrusão VR (balde)', 'f'], [5, 'Plástico a frio sem tipo (balde)', 'f', 1],
  [9, 'Tacha bidirecional AM/AM (un)', 't'], [17, 'Tacha bidirecional BR/VR (un)', 't'], [10, 'Tacha monodirecional (un)', 't'], [11, 'Tachão bidirecional (un)', 't'], [18, 'Tachão monodirecional BR (un)', 't'], [19, 'Tachão monodirecional AM (un)', 't'], [12, 'Tacha LED solar (un)', 't'], [13, 'Sinalizador New Jersey (un)', 't'], [14, 'Sinalizador de defensa (un)', 't'], [15, 'Adesivo lima-limão (un)', 't'], [16, 'Cola (kg)', 't']];
// Folha pronta do RDO, com as mesmas colunas da folha de papel. Usada pelo app e pelo painel web.
window.RDO_FOLHA = (r, nomeRod) => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const n = v => Number(String(v ?? '').replace('+', '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) || 0, br = (v, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const CIC = { '1X1': 1, '2X2': 2, '2X4': 2, '4X4': 4, '4X12': 4 }, UM = { DF: 'm', AN: 'm', RDF: 'm' }, CH = { N: 'Não houve', M: 'Manhã', T: 'Tarde', D: 'Dia todo' };
  const area = e => e.tipo === 'c' ? n(e.lg) * (n(e.be) + n(e.bd) + n(e.es) + 2 * n(e.ed)) : e.tipo === 't' ? n(e.lg) * (e.un === 'm' ? n(e.q) : n(e.q) * (CIC[e.tt] || 0)) : n(e.m2);
  const med = (e, t, a, b, d) => e[t] !== 'OUTRA' ? e[t] || '' : n(e[d]) ? 'D=' + e[d] : e[a] && e[b] ? `${e[a]}x${e[b]}` : '';
  const desc = e => e.dsc ? (e.tx ? (e.dsc === 'Outro' ? '' : e.dsc + ': ') + e.tx : e.dsc) : [e.cb && 'Bordo ' + e.cb, e.ce && 'Eixo ' + e.ce].filter(Boolean).join(', ');
  const tb = (t, h, l) => l.length ? `<div class="sec">${t}</div><div class="rolo" tabindex="0"><table><thead><tr>${h.split('|').map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${l.map(x => `<tr>${x.map(c => `<td>${esc(c || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  const mat = window.RDO_MAT.map(([i, t]) => [t, (r.mat || {})[i] || []]).filter(([, m]) => m.some(Boolean));
  return (tb('Pintura', 'RODOVIA|KM INI|KM FIM|MAT.|LARG.|BORDO E|BORDO D|EIXO S.|EIXO D.|TRAC.|LOCAL|COR|Nº FAIXAS|METROS|ÁREA m²|DESCRIÇÃO|OS|TOTAL m²', (r.pint || []).map(e => [nomeRod(e.rod || ''), e.ki, e.kf, e.mat, e.lg, e.be, e.bd, e.es, e.ed, e.tt, e.tl, e.cor, e.tipo === 't' && e.un !== 'm' ? e.q : '', e.tipo === 't' && e.un === 'm' ? e.q : '', e.m2, desc(e), e.os, br(area(e))]))
    + tb('Tachas e Defensas', 'RODOVIA|KM INI|KM FIM|LADO|SERVIÇO|COR|QUANT.|UNID.|OBS.', (r.disp || []).map(e => [nomeRod(e.rod || ''), e.ki, e.kf, e.lado, e.sg, e.cor, e.q, UM[e.sg] || 'un', [e.os && 'OS ' + e.os, e.obs].filter(Boolean).join(' · ')]))
    + tb('Placas', 'RODOVIA|KM|LADO|Nº OS FÁBRICA|QUANT.|CÓDIGO|TAMANHO|POSTE (sigla e perfil)|Nº POSTES|COMPR.|SERV.|OBS.', (r.plac || []).map(e => [nomeRod(e.rod || ''), e.km, e.lado, e.it ? e.os + '/' + e.it : e.os, '1', e.cod + (e.vl ? ` (${e.vl})` : ''), med(e, 'tam', 'la', 'al', 'dm'), e.poste === 'PC' && e.pr || e.poste, e.np, e.cp, e.serv, [e.tr && 'Retirada: ' + med(e, 'tr', 'rl', 'rh', 'rd'), e.im && 'IMPL. ' + e.im, e.pel && 'PELÍC. ' + e.pel, e.bra, e.por === 'Sim' && 'EM PÓRTICO', e.obs].filter(Boolean).join(' · ')])) || '<p class="vazio">Nenhum serviço lançado.</p>')
    + tb('Controle de material', 'MATERIAL|TINHA|RECEBEU|GASTOU|SALDO', mat.map(([t, m]) => [t, m[2], m[0], m[1], String(Math.round((n(m[2]) + n(m[0]) - n(m[1])) * 100) / 100).replace('.', ',')]))
    + tb('Dia', 'CARRO APOIO|MÁQUINA|EQUIPE|HORÁRIO|CHUVA OU PARADA|MOTIVO|OBSERVAÇÕES', [[r.carro, r.maq, (r.eq || []).join(', '), (r.h || []).filter(Boolean).join(' · '), CH[r.ch] || 'não informado', r.mot, r.obs]]);
};
