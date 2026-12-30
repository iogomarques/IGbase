/* 1.10.121: motivo das falhas da APsystems pelo e-mail diário do portal EMA. Dados fictícios. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const A = require('../solar-monitoring/alertas.js');
const M = require('../solar-monitoring/dados.js');
const app = fs.readFileSync(path.join(__dirname, '..', 'solar-monitoring', 'app.js'), 'utf8');

const AGORA = new Date('2026-12-29T15:00:00-03:00');
const usina = (id, situacao = 'alarme', extra = {}) => ({ id, fonte: 'apsystems', codigo: `C${id}`, nome: `Usina ${id}`, cidade: 'GOIANIA', potencia_kw: '10', ecus: [], situacao, situacao_desde: '2026-12-20T10:00:00Z', ...extra });
const linha = (usina_id, motivo, inversor = '700000000001', extra = {}) => ({ usina_id, data_relatorio: '2026-12-28', aba: 'inversor', ecu: '216200000001', inversor, motivo, ultimo_contato: null, ...extra });
const montar = (usinas, aps, extra = {}) => M.montar({ usinas, geracao: [], alertas: [], mudancas: [], execucoes: [], aps, apsData: '2026-12-28', ...extra }, AGORA).usinas;
const contato = (usina_id) => linha(usina_id, 'ECU sem comunicação há mais de 24 h', null, { aba: 'ecu', ultimo_contato: '2026-12-11' });

function ficha(u) {
  const parte = (de, ate) => { const i = app.indexOf(de), f = app.indexOf(ate, i); assert.ok(i >= 0 && f > i, de); return app.slice(i, f); };
  return new Function('M', 'u', `${parte('  const esc =', '  const icone')}${parte('  const dm =', '  const tipo')}${parte('  function diagnosticoAps(', '  function mensagemCliente')} return diagnosticoAps(u);`)(M, u);
}

test('traduções: todos os motivos conhecidos; motivo novo aparece como veio', () => {
  const titulo = (motivo, aba = 'inversor') => A.agruparAps([linha(1, motivo, '700000000001', { aba })])[0].titulo;
  assert.equal(titulo('AC voltage overvoltage'), 'Sobretensão CA na rede');
  assert.equal(titulo('Inverter off grid'), 'Microinversor fora da rede');
  assert.equal(titulo('Inverter not communicating'), 'Microinversor sem comunicação');
  assert.equal(titulo('Inverter not registered', 'registro'), 'Microinversor não registrado');
  assert.equal(titulo('Low power alarms'), 'Baixa potência no microinversor');
  assert.equal(titulo('channel 12 Low power alarms'), 'Baixa potência no canal 12');
  assert.equal(titulo('Channel input side short circuit'), 'Curto na entrada do canal');
  assert.equal(titulo('constructor'), 'constructor');
  const novo = A.agruparAps([linha(1, 'Brand new alarm')])[0];
  assert.deepEqual([novo.titulo, novo.fazer], ['Brand new alarm', 'Ver o diagnóstico da usina no portal da APsystems.']);
  for (const [t, fazer] of Object.values(A.APS)) assert.ok(t && fazer.endsWith('.'));
});

test('agrupa por motivo, junta os canais do mesmo micro e põe a falha antes do cadastro', () => {
  const g = A.agruparAps([linha(1, 'Inverter not registered', '700000000001', { aba: 'registro' }), linha(1, 'Inverter not registered', '700000000002', { aba: 'registro' }), linha(1, 'Inverter not registered', '700000000003', { aba: 'registro' }),
    linha(1, 'channel 2 Low power alarms'), linha(1, 'channel 1 Low power alarms'), linha(1, 'channel 1 Low power alarms', '700000000002'), linha(1, 'AC voltage overvoltage'),
    linha(1, 'Inverter not communicating', '700000000009', { aba: 'registro' }), linha(1, 'Inverter not communicating', '700000000009')]);
  assert.deepEqual(g.map((x) => [x.titulo, x.quantos]), [['Baixa potência nos canais 1 e 2', '2 micros'], ['Microinversor sem comunicação', '1 micro'], ['Sobretensão CA na rede', '1 micro'], ['Microinversor não registrado', '3 micros']]);
  assert.deepEqual(g[0].itens.map(A.textoItem), ['700000000001 (canais 1 e 2)', '700000000002 (canal 1)']);
  assert.deepEqual(A.agruparAps(undefined), []);
});

test('em alarme: motivo, quantidade e data; o "Desde" continua sendo o da leitura', () => {
  const [, u] = montar([usina(1, 'normal', { situacao_desde: '2026-12-01T10:00:00Z' }), usina(2)], [linha(2, 'Inverter off grid'), linha(2, 'Inverter off grid', '700000000002'), linha(2, 'AC voltage overvoltage')]);
  assert.deepEqual([u.problema.titulo, u.problema.curto, u.problema.desde, u.problema.peso], ['Microinversor fora da rede', '2 micros + 1 outro motivo · 28/12', '2026-12-20', 5]);
  assert.match(u.problema.fazer, /^O que a APsystems indica: Conferir se a ligação CA/);
  assert.ok(u.problema.aps, 'a data aparece também na lista do celular');
});

test('o e-mail nunca muda a situação: normal continua normal, com o aviso datado (1.10.123); sem internet ganha o último contato', () => {
  const [normal, rede] = montar([usina(1, 'normal'), usina(2, 'sem_rede')], [linha(1, 'Inverter off grid'), linha(1, 'AC voltage overvoltage'), contato(2)]);
  assert.deepEqual([normal.problema, normal.perda, normal.ha], [null, null, null]);
  assert.equal(normal.avisoAps, 'E-mail da APsystems de 28/12: Microinversor fora da rede (1 micro) + 1 outro aviso');
  assert.match(ficha(normal), /O que a APsystems indica: Conferir se a ligação CA/, 'o que fazer também no primeiro motivo');
  assert.deepEqual([rede.problema.titulo, rede.avisoAps], ['Sem internet', null]);
  assert.match(ficha(rede), /Último contato no e-mail da APsystems de 28\/12: <b class="num">11\/12\/2026</);
});

test('1.10.123: sem internet mostra o último contato e as falhas dos micros, sem repetir "ECU sem comunicação"', () => {
  const [u] = montar([usina(2, 'sem_rede')], [contato(2), linha(2, 'channel 1 Low power alarms')]), html = ficha(u);
  assert.match(html, /Último contato no e-mail/);
  assert.match(html, /<li>700000000001 \(canal 1\)<\/li>/);
  assert.ok(!html.includes('ECU sem comunicação'));
  assert.equal(u.problema.titulo, 'Sem internet');
});

test('1.10.123: usina normal com aviso continua valendo como referência do esperado', () => {
  const usinas = [usina(1, 'normal'), usina(2, 'normal'), usina(3, 'normal'), usina(4)];
  const geracao = [1, 2, 3, 4].map((id) => ({ usina_id: id, dia: '2026-12-28', kwh: 40 }));
  const esperado = (aps) => montar(usinas, aps, { geracao }).map((u) => u.esperado.at(-1));
  assert.deepEqual(esperado([linha(1, 'Inverter off grid')]), esperado([]));
  assert.equal(esperado([])[3], 40);
});

test('1.10.123: avisa quando o e-mail diário atrasa e diz se o último não foi lido', () => {
  const atraso = (apsData, apsUltimo) => M.montar({ usinas: [usina(1)], geracao: [], alertas: [], mudancas: [], execucoes: [], aps: [], apsData, apsUltimo }, AGORA).atrasoAps;
  assert.equal(atraso('2026-12-28'), null, '1 dia é o normal');
  assert.match(atraso('2026-12-27'), /lido é de 27\/12\. Os motivos/);
  assert.match(atraso('2026-12-27', { situacao: 'erro', recebido_em: '2026-12-28T23:24:00Z' }), /O de 28\/12 chegou, mas não pôde ser lido/);
  assert.match(atraso('2026-12-27', { situacao: 'ignorado', recebido_em: '2026-12-28T23:24:00Z' }), /foi ignorado/);
  assert.equal(atraso(null), null);
});

test('sem motivo: diz que não constava; foto velha, ausente ou sem tabela volta ao texto de antes', () => {
  const p = (extra, aps = []) => montar([usina(1)], aps, extra)[0].problema;
  assert.equal(p({}).curto, 'Não constava no e-mail da APsystems de 28/12');
  assert.equal(p({ apsData: '2026-12-22' }, [linha(1, 'Inverter off grid', undefined, { data_relatorio: '2026-12-22' })]).titulo, 'Microinversor fora da rede', '7 dias ainda vale');
  for (const x of [{ apsData: '2026-12-21' }, { apsData: null }, { aps: undefined, apsData: undefined }]) assert.equal(p(x, [linha(1, 'Inverter off grid')]).curto, 'Motivo só no portal do fabricante');
  const solar = montar([usina(1, 'alarme', { fonte: 'solaredge' })], [linha(1, 'Inverter off grid')])[0];
  assert.deepEqual([solar.problema.curto, solar.diagnostico], ['Motivo só no portal do fabricante', null]);
});

test('ficha: lista os micros e nunca deixa o texto do e-mail virar HTML', () => {
  const html = ficha(montar([usina(1)], [linha(1, 'channel 3 Low power alarms'), linha(1, '<img src=x onerror=alert(1)>', '<b>1</b>')])[0]);
  assert.match(html, /Diagnóstico da APsystems \(e-mail de 28\/12\)/);
  assert.match(html, /<li>700000000001 \(canal 3\)<\/li>/);
  assert.ok(!html.includes('<img') && !html.includes('<b>1</b>'));
});

test('carregar: lê todas as páginas do diagnóstico e abre sem as tabelas', async () => {
  const muitas = Array.from({ length: 1500 }, (_, i) => linha(1, 'Inverter off grid', String(700000000000 + i)));
  const db = (erro) => ({ from: (t) => {
    const q = { then: (ok) => ok(t.startsWith('monit_aps') && erro ? { data: null, error: erro } : { error: null, count: t === 'monit_aps_diagnostico' ? muitas.length : 0,
      data: t === 'monit_usinas' ? [usina(1)] : t === 'monit_aps_diagnostico' ? muitas.slice(q.de, q.ate + 1) : t === 'monit_aps_emails' ? [{ data_relatorio: '2026-12-28' }] : [] }) };
    for (const m of ['select', 'gte', 'order', 'limit', 'is', 'eq']) q[m] = () => q;
    q.range = (de, ate) => { Object.assign(q, { de, ate }); return q; };
    return q;
  } });
  assert.match((await M.carregar(db(null), AGORA)).usinas[0].problema.curto, /^1500 micros/);
  assert.equal((await M.carregar(db({ code: 'PGRST205', message: 'x' }), AGORA)).usinas[0].problema.curto, 'Motivo só no portal do fabricante');
  await assert.rejects(M.carregar(db({ code: '500', message: 'fora do ar' }), AGORA), /fora do ar/);
});
