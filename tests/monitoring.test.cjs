/* Solar Monitoring: preparação dos números da tela. Dados fictícios. */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../solar-monitoring/dados.js');

const AGORA = new Date('2026-12-17T15:00:00-03:00');
const INICIO = '2026-12-17T13:17:00-03:00';
const usina = (id, extra = {}) => ({ id, fonte: 'apsystems', codigo: `C${id}`, nome: `Usina ${id}`, cidade: 'GOIANIA', potencia_kw: '10', ecus: [], situacao: 'normal', situacao_desde: INICIO, ...extra });
const dias = (id, kwh, de = 10, ate = 16) => Array.from({ length: ate - de + 1 }, (_, i) => ({ usina_id: id, dia: `2026-12-${de + i}`, kwh: String(kwh) }));
const montar = (partes) => M.montar({ usinas: [], geracao: [], alertas: [], mudancas: [], execucoes: [], ...partes }, AGORA);
const normais = [1, 2, 3].map((id) => usina(id));
const geracaoNormais = [1, 2, 3].flatMap((id) => dias(id, 40));

test('cidades escritas de jeitos diferentes viram uma só, com acento', () => {
  const r = montar({ usinas: ['NOVA CRIXAS', 'Nova Crixás', 'nova crixas ', 'APARECIDA DE GOIANIA', 'Goiânia', null].map((cidade, i) => usina(i + 1, { cidade })) });
  assert.deepEqual(r.usinas.map((u) => u.cidade), ['Nova Crixás', 'Nova Crixás', 'Nova Crixás', 'Aparecida de Goiânia', 'Goiânia', 'Sem cidade']);
});

test('perda: compara com as usinas normais da mesma cidade, pelo tamanho', () => {
  const r = montar({ usinas: [...normais, usina(9, { situacao: 'alarme', potencia_kw: '20', cidade: 'Goiânia' })], geracao: [...geracaoNormais, ...dias(9, 50)] });
  const u = r.usinas[3];
  assert.equal(u.esperado.at(-1), 80); // 40/10 por kWp x 20 kWp
  assert.equal(u.perda, 30);
  assert.equal(u.ha, null); // a APsystems não diz desde quando: já estava assim na primeira leitura
});

test('perda: só conta os dias depois do início conhecido da falha', () => {
  const alerta = { usina_id: 9, tipo: 'INVERTER_BELOW_THRESHOLD_GENERAL', impacto: 6, componente: 'Inverter 2', erros: ['9', '8'], aberto_em: '2026-12-15T09:00:00-03:00' };
  const r = montar({ usinas: [...normais, usina(9, { situacao: 'alarme', fonte: 'solaredge' })], alertas: [alerta],
    geracao: [...geracaoNormais, ...dias(9, 40, 10, 14), ...dias(9, 10, 15, 16)] });
  assert.equal(r.usinas[3].perda, 30);
  assert.equal(r.usinas[3].ha, 2);
  assert.equal(r.usinas[3].problema.titulo, 'Inversor 2 com problema de geração');
  assert.equal(r.usinas[3].problema.curto, 'Erros 8 e 9');
});

test('sem internet: zero do fabricante é falta de dados, e a perda não é inventada', () => {
  const u = montar({ usinas: [usina(1, { situacao: 'sem_rede' })], geracao: dias(1, 0) }).usinas[0];
  assert.ok(u.dias.every((v) => v === null));
  assert.equal(u.perda, null);
  assert.equal(u.problema.tipo, 'rede');
});

test('portal diz normal, mas 3 ou mais leituras seguidas deram zero: continua normal, com a observação (1.10.119)', () => {
  const r = montar({ usinas: [...normais, usina(8), usina(9)], geracao: [...geracaoNormais, ...dias(8, 40, 10, 13), ...dias(8, 0, 14, 16), ...dias(9, 40, 10, 14), ...dias(9, 0, 15, 16)] });
  assert.equal(r.usinas[3].problema, null);
  assert.deepEqual(r.usinas[3].zerada, { leituras: 3, de: '2026-12-14', ate: '2026-12-16' });
  assert.equal(r.usinas[3].perda, null, 'sem falha no portal, não estima perda');
  assert.equal(r.usinas[4].problema, null);
  assert.equal(r.usinas[4].zerada, null, 'só 2 leituras em zero');
  const alarme = montar({ usinas: [usina(1, { situacao: 'alarme' }), usina(2, { situacao: 'sem_rede' })], geracao: [...dias(1, 0), ...dias(2, 0)] });
  assert.deepEqual(alarme.usinas.map((u) => u.zerada), [null, null], 'a observação é só para usina normal');
});

test('mudança vista pelo robô tem data; alerta desconhecido não quebra; poucas usinas = sem esperado', () => {
  const r = montar({ usinas: [usina(1), usina(2, { situacao: 'alarme', situacao_desde: '2026-12-17T14:00:00-03:00' }), usina(3, { fonte: 'solaredge', situacao: 'alarme' })],
    geracao: dias(2, 5), alertas: [{ usina_id: 3, tipo: 'NEW_THING', impacto: null, componente: null, erros: null, aberto_em: '2026-12-01T00:00:00Z' }] });
  assert.equal(r.usinas[1].ha, 0);
  assert.equal(r.usinas[1].perda, null);
  assert.match(r.usinas[2].problema.titulo, /NEW_THING/);
});

test('janela: no máximo 30 dias, terminando ontem; sem geração nenhuma não quebra', () => {
  const r = montar({ usinas: normais, geracao: [{ usina_id: 1, dia: '2026-10-01', kwh: 5 }] });
  assert.equal(r.datas.length, 30);
  assert.equal(r.datas.at(-1), '2026-12-16');
  assert.equal(montar({ usinas: normais }).usinas[0].dias[0], null);
});

test('leitura atrasada e próxima leitura, no horário de Brasília', () => {
  const r = montar({ usinas: [usina(1), usina(2, { fonte: 'solaredge' })], execucoes: [
    { fonte: 'apsystems', tarefa: 'situacao', ok: true, inicio: '2026-12-17T17:00:00Z' },
    { fonte: 'apsystems', tarefa: 'situacao', ok: false, inicio: '2026-12-17T17:30:00Z' },
    { fonte: 'solaredge', tarefa: 'situacao', ok: true, inicio: '2026-12-16T11:00:00Z' }] });
  assert.deepEqual(r.leituras.map((l) => l.atrasada), [false, true]);
  assert.equal(M.proximaLeitura(AGORA), 'às 17h');
  assert.equal(M.proximaLeitura(new Date('2026-12-17T22:00:00-03:00')), 'amanhã às 8h');
});

test('carregar: busca todas as páginas da geração (limite de 1.000 linhas) e repassa o erro do banco', async () => {
  const geracao = Array.from({ length: 2300 }, (_, i) => ({ usina_id: 1 + (i % 100), dia: `2026-12-${String(1 + (i % 16)).padStart(2, '0')}`, kwh: 1 }));
  const faixas = [];
  const db = (falha) => ({ from: (tabela) => {
    const q = { then: (ok) => ok(falha ? { error: { message: 'negado' } } : { data: tabela === 'monit_geracao' ? geracao.slice(q.de, q.ate + 1) : tabela === 'monit_usinas' ? normais : [], count: tabela === 'monit_geracao' ? geracao.length : 0 }) };
    for (const m of ['select', 'gte', 'order', 'limit', 'is', 'eq']) q[m] = () => q;
    q.range = (de, ate) => { q.de = de; q.ate = ate; if (tabela === 'monit_geracao') faixas.push(de); return q; };
    return q;
  } });
  const r = await M.carregar(db(false), AGORA);
  assert.deepEqual(faixas, [0, 1000, 2000]);
  assert.equal(r.usinas.length, 3);
  await assert.rejects(M.carregar(db(true), AGORA), /negado/);
});

/* creditos.js (fora do painel desde a 1.10.113; o robô monit-receber usa) */
const C = require('../solar-monitoring/creditos.js');
const lida = (extra = {}) => ({ uc: '9.876.543.012-10', referencia: 'SET/2026', titular: 'FULANO', documento: '111.222.333-44', ehGeradora: false, valorFatura: 35.1,
  consumoMes: 832, geracaoMedida: null, naoCompensado: 30, minimo: 30, leituraAtual: '2026-09-28', proximaLeitura: '2026-10-29', rateioCadastrado: [], scee: null, ...extra });
const scee = (uc, saldo, extra = {}) => ({ geradoras: [{ uc, excedenteRecebido: 10 }], creditoRecebido: 5, saldo, saldoExpira30: 0, saldoExpira60: 0, ...extra });

test('créditos: fatura vira linha da tabela, sem CPF; o que não é fatura é recusado', () => {
  const l = C.daFatura(lida({ scee: scee('000987654301210', 100), rateioCadastrado: [{ uc: '9.876.543.012-10', percentual: 14 }] }));
  assert.equal(l.uc, '987654301210');
  assert.equal(l.referencia, '2026-09-01');
  assert.equal(l.arquivo, '987654301210/2026-09.pdf');
  assert.deepEqual(l.origens, [{ uc: '987654301210', percentual: 14 }]);
  assert.ok(!JSON.stringify(l).includes('111.222'));
  assert.equal(C.daFatura(lida()).saldo_kwh, null); // sem créditos na fatura não é saldo zero
  assert.equal(C.daFatura(lida({ uc: null })), null);
  assert.equal(C.daFatura(lida({ referencia: null })), null);
});

test('créditos: vale a fatura mais nova, o saldo não soma em dobro e o rateio incompleto aparece', () => {
  const [G, H, U] = ['1.111.111.011-11', '2.222.222.022-22', '3.333.333.033-33'];
  const linhas = [
    lida({ uc: G, ehGeradora: true, geracaoMedida: 3707, scee: scee(G, 1000), rateioCadastrado: [{ uc: G, percentual: 29 }], proximaLeitura: '2026-12-20' }),
    lida({ uc: U, referencia: 'AGO/2026', scee: scee(G, 9999), rateioCadastrado: [{ uc: G, percentual: 50 }] }),
    lida({ uc: U, naoCompensado: 130, scee: scee(G, 200, { saldoExpira30: 40 }), rateioCadastrado: [{ uc: G, percentual: 51 }, { uc: H, percentual: 100 }] }),
    lida({ uc: '4.444.444.044-44' }),
  ].map(C.daFatura);
  const r = C.resumir(linhas, '2026-12-17');
  assert.equal(r.saldo, 1200);
  assert.equal(r.vence30, 40);
  assert.equal(r.unidades.length, 3);
  const g = r.grupos.find((x) => x.geradora);
  assert.deepEqual(g.recebem.map((u) => u.percentual), [29, 51]);
  assert.equal(g.falta, 20);
  assert.equal(r.grupos.find((x) => !x.geradora).falta, 0);
  assert.equal(r.sem.length, 1);
  assert.equal(r.atrasadas, 2);
  assert.equal(g.recebem[1].alem, 100);
});

test('usina com data de início vazia não apaga o "desde" das outras do mesmo fabricante (revisão R2)', () => {
  const r = montar({ usinas: [usina(1), usina(2, { situacao: 'alarme', situacao_desde: '2026-12-17T14:00:00-03:00' }), usina(3, { situacao_desde: null })], geracao: dias(2, 5) });
  assert.equal(r.usinas[1].ha, 0);
});

/* 1.10.111: alertas em português, prioritária, anotação e o que os dados mostram (sem gastar consulta das APIs) */
const A = require('../solar-monitoring/alertas.js');

test('alertas: textos da lista oficial; tipo fora da lista mostra o nome e manda ao portal, sem adivinhar', () => {
  assert.equal(A.explicar('VOLTAGE_MISMATCH')[0], 'Tensão diferente em um ou mais módulos');
  assert.match(A.explicar('VOLTAGE_MISMATCH')[1], /diodo de bypass/);
  assert.match(A.explicar('DEAD_OPTIMIZER')[1], /não publica/);
  assert.deepEqual(A.explicar('NOVO_ALERTA_DE_ISOLATION'), ['Alerta da SolarEdge: NOVO_ALERTA_DE_ISOLATION', 'Ver a descrição e os passos no portal da SolarEdge.']);
  for (const [titulo, fazer] of Object.values(A.TIPOS)) assert.ok(titulo && fazer.endsWith('.'));
  const u = montar({ usinas: [usina(1, { situacao: 'alarme', fonte: 'solaredge' })],
    alertas: [{ usina_id: 1, tipo: 'INVERTER_BELOW_THRESHOLD_GENERAL', impacto: 3, componente: 'Inverter 1', erros: [], aberto_em: '2026-12-16T10:00:00-03:00' }] }).usinas[0];
  assert.equal(u.problema.titulo, 'Inversor 1 com problema de geração');
  assert.match(u.problema.fazer, /suporte da SolarEdge/);
});

test('prioritária e anotação chegam à tela', () => {
  const u = montar({ usinas: [usina(1, { prioritaria: true, nota: 'Visita dia 22', nota_por: 'a@x.com', nota_em: INICIO })] }).usinas[0];
  assert.deepEqual([u.prioritaria, u.nota, u.notaPor], [true, 'Visita dia 22', 'a@x.com']);
  assert.equal(montar({ usinas: [usina(2)] }).usinas[0].prioritaria, false);
});

test('o que os dados mostram: só fatos (entradas em alarme e hora, geração comparada, dias sem internet)', () => {
  const mud = (id, k) => Array.from({ length: k }, (_, i) => ({ usina_id: id, de: 'normal', para: 'alarme', detectada_em: `2026-12-1${i + 1}T11:02:00-03:00` }))
    .concat([{ usina_id: id, de: 'alarme', para: 'normal', detectada_em: '2026-12-15T08:02:00-03:00' }]);
  const desde = '2026-12-12T10:00:00-03:00';
  const r = montar({ usinas: [...normais, usina(7, { situacao: 'alarme', situacao_desde: desde }), usina(8, { situacao: 'alarme', situacao_desde: desde }), usina(9, { situacao: 'sem_rede', situacao_desde: '2026-12-13T10:00:00-03:00' })],
    geracao: [...geracaoNormais, ...dias(7, 38), ...dias(8, 10)], mudancas: mud(7, 3) });
  const [p7, p8, p9] = [7, 8, 9].map((id) => r.usinas.find((u) => u.id === id).pistas);
  assert.equal(p7[0], 'Entrou em alarme 3 vezes nos últimos 7 dias, sempre na leitura das 11h.');
  assert.equal(p7[1], 'Gerou 95% do esperado de 10/12 a 16/12 (7 dias lidos).');
  assert.doesNotMatch(p7.join(' '), /provavelmente|falha pequena|mau contato/);
  assert.match(p8[0], /^Gerou 25% do esperado de 10\/12 a 16\/12 \(7 dias lidos\)\. Abaixo de 60%, o critério da IG Solar/);
  assert.equal(p9[0], 'Sem internet há 4 dias.');
  assert.deepEqual(r.usinas[0].pistas, []);
});

test('revisão R2: usina "sem dados" não vira "sem internet"; hora da leitura sempre é número', () => {
  const r = montar({ usinas: [usina(1, { situacao: 'sem_dados', situacao_desde: '2026-12-13T10:00:00-03:00' }), usina(2, { situacao: 'alarme' })],
    mudancas: [1, 2].map((d) => ({ usina_id: 2, de: 'normal', para: 'alarme', detectada_em: `2026-12-1${d}T08:01:00-03:00` })) });
  assert.deepEqual(r.usinas[0].pistas, []);
  assert.equal(r.usinas[1].pistas[0], 'Entrou em alarme 2 vezes nos últimos 7 dias, sempre na leitura das 8h.');
});

test('1.10.112: geração zerada diz "não gerou nada" com o período', () => {
  const r = montar({ usinas: [...normais, usina(7, { situacao: 'alarme', situacao_desde: '2026-12-12T10:00:00-03:00' })], geracao: [...geracaoNormais, ...dias(7, 0)] });
  assert.match(r.usinas[3].pistas[0], /^Não gerou nada de 10\/12 a 16\/12 \(7 dias lidos\)\. Abaixo de 60%/);
});

test('1.10.113: o painel mostra só as abas que dá para usar agora (Créditos e Histórico saíram)', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '../solar-monitoring/index.html'), 'utf8');
  const abas = [...html.matchAll(/role="tab" id="t-(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(abas, ['situacao', 'geracao', 'avisos']);
  assert.doesNotMatch(html, /creditos\.js|historico\.js/);
});

/* 1.10.123: tudo o que a SolarEdge informa, à vista na ficha */
test('alertas da SolarEdge: peça, série, erros e última ocorrência; só a ocorrência principal sai da lista', () => {
  const alerta = (tipo, extra) => ({ usina_id: 1, tipo, impacto: 3, componente: null, serial: null, erros: [], aberto_em: '2026-12-10T12:00:00Z', ultima_em: '2026-12-16T01:00:00Z', ...extra });
  const u = montar({ usinas: [usina(1, { fonte: 'solaredge', situacao: 'alarme' })], alertas: [alerta('INVERTER_BELOW_THRESHOLD_ERROR', { impacto: 9, componente: 'Inverter 1', serial: 'ABC-1' }),
    alerta('VOLTAGE_MISMATCH'), alerta('VOLTAGE_MISMATCH'), alerta('INVERTER_BELOW_THRESHOLD_ERROR', { componente: 'Inverter 2', erros: ['9', '8'] })] }).usinas[0];
  assert.deepEqual([u.problema.curto, u.problema.detalhes, u.problema.ultima], ['Inversor 1', 'Inversor 1 · Série ABC-1 · Gravidade alta', '2026-12-15']);
  assert.deepEqual(u.avisos.map((a) => a.detalhes), ['Gravidade baixa', 'Gravidade baixa', 'Inversor 2 · Erros 8 e 9 · Gravidade baixa'], 'os de mesmo título continuam');
  assert.ok(u.avisos.every((a) => a.fazer));
});
test('sem internet: o alerta da SolarEdge continua na ficha, com o que ela indica', () => {
  const u = montar({ usinas: [usina(1, { fonte: 'solaredge', situacao: 'sem_rede' })], alertas: [{ usina_id: 1, tipo: 'SITE_COMMUNICATION_FAULT', impacto: 0, componente: null, erros: null, aberto_em: '2026-12-10T12:00:00Z' }] }).usinas[0];
  assert.deepEqual([u.problema.titulo, u.avisos.length, u.avisos[0].ultima], ['Sem internet', 1, null]);
});
