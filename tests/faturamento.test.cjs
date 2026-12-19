const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
/* 1.10.105: o programa do Organization saiu do index.html para app.js (mesmo conteúdo). */
const html = fs.readFileSync(path.join(root, 'solar-organization/app.js'), 'utf8');
function engine() {
  const context = vm.createContext({ Intl, console });
  // Load the actual pure functions without starting authentication or contacting Supabase.
  vm.runInContext(html.slice(html.indexOf('function uid(){'), html.indexOf('var state = {')), context);
  vm.runInContext(html.slice(html.indexOf('function docConfigPadrao(){'), html.indexOf('async function loadAll(){')), context);
  return context;
}

test('condições lógicas ignoram o operando protegido e devolvem 0/1', () => {
  const e = engine();
  for (const [expression, expected] of [
    ['0 && (1 / 0)', 0], ['1 || (1 / 0)', 1],
    ['1 && 5', 1], ['0 || 5', 1], ['1 && 0', 0], ['0 || 0', 0],
    ['se(0, 1 / 0, 7)', 7], ['0 ? 1 / 0 : 7', 7],
  ]) assert.equal(e.runLine('valor = ' + expression, {}), expected, expression);
  assert.throws(() => e.runLine('valor = 1 && (1 / 0)', {}), /Divisão por zero/);
  assert.throws(() => e.runLine('valor = 0 || (1 / 0)', {}), /Divisão por zero/);
});

test('NaN e infinito não entram no escopo de faturamento', () => {
  const e = engine();
  for (const expression of ['0 % 0', '10 ^ 1000', '(-1) ^ 0.5', 'max()']) {
    const scope = { valor: 42 };
    assert.throws(() => e.runLine('valor = ' + expression, scope), /número finito/, expression);
    assert.equal(scope.valor, 42);
    assert.throws(() => e.runLine(expression, {}), /número finito/, expression);
  }
});

test('erro numérico do perfil informa a linha que falhou', () => {
  const result = engine().avaliarPerfil({ formulas: ['total = 0 % 0'] }, {}, null);
  assert.equal(result.ok, false);
  assert.equal(result.erro.linha, 1);
  assert.equal(result.erro.texto, 'total = 0 % 0');
});

test('modelos GD1 e GD2 mantêm os valores de referência', () => {
  const e = engine();
  for (const [preset, expected] of [['presetGD1', 110], ['presetGD2ComFioBUnico', 90]]) {
    const profile = e[preset]();
    const inputs = Object.fromEntries(profile.variaveis.map(v => [v.chave, v.valorPadrao]));
    Object.assign(inputs, { precoBase: 1, taxaBandeira: 0.2, desconto: 0.1, injecaoTotal: 100, saldoDelta: 0, fioB: 20, ajuste: 0 });
    const result = e.avaliarPerfil(profile, inputs, null);
    assert.equal(result.ok, true);
    assert.ok(Math.abs(result.scope[profile.chaveTotalFinal] - expected) < 1e-9);
  }
});

test('GD2 múltiplo aceita energia ativa zero sem avaliar divisão protegida', () => {
  const e = engine(), profile = e.presetGD2ComFioBMultiplos();
  const inputs = Object.fromEntries(profile.variaveis.map(v => [v.chave, v.valorPadrao]));
  Object.assign(inputs, { precoBase: 1, taxaBandeira: 0, desconto: 0.2, injecaoTotal: 100, consumoTotal: 100, injecaoNaConta: 100, energiaAtiva: 0, fioB: 0, ajuste: 0 });
  const result = e.avaliarPerfil(profile, inputs, [{ consumoKwh: 60, fioBPonto: 0 }, { consumoKwh: 40, fioBPonto: 0 }]);
  assert.equal(result.ok, true);
  assert.equal(result.scope.valorFioBPorKwh, 0);
  assert.equal(result.scope[profile.chaveTotalFinal], 80);
});

test('faturamento bloqueia total ausente e estouro após repasse da concessionária', () => {
  for (const overflow of [false, true]) {
    const e = engine(), messages = [];
    const profile = {
      chaveTotalFinal: 'total',
      formulas: overflow ? ['total = 10 ^ 308', 'valorFaturaInfo = total'] : ['outro = 1'],
    };
    Object.assign(e, {
      document: { querySelectorAll: () => [], getElementById: () => ({ checked: false }) },
      window: {}, avisoVaziosCalculo: '',
      modoLancamentoFormulario: 'manual', state: { lastDraft: null },
      completarVariacaoContaGd2: () => true,
      selectedClient: () => ({ locadorPagaFatura: overflow }), getProfile: () => profile,
      validarTransferenciaSaldo: () => true, validarConciliacaoSaldo: () => true,
      getReferenciaAtual: () => '10/2026', num: () => 0, txt: () => '',
      resolverTarifasPeriodo: () => ({ valores: {}, aplicadas: [] }),
      readMensaisFromForm: () => ({}), perfilConsumoGD1: () => false, clienteCobraEnviado: () => false,
      lerEnergiaDocumento: () => ({}), toast: message => messages.push(message),
      renderPreview: () => assert.fail('Não deve criar uma prévia para total inválido'),
    });
    vm.runInContext(html.slice(html.indexOf('function onCalcular(){'), html.indexOf('/* Grandezas físicas do documento.')), e);
    e.onCalcular();
    assert.equal(e.state.lastDraft, null);
    assert.equal(messages.length, 1);
    assert.match(messages[0], overflow ? /limite numérico/ : /valor final válido/);
  }
});

test('modelos padrão salvos no banco (chaves reordenadas) não contam como desatualizados', () => {
  const e = engine();
  const jsonb = v => Array.isArray(v) ? v.map(jsonb) : (v && typeof v === 'object')
    ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)).map(k => [k, jsonb(v[k])])) : v;
  for (const preset of e.presetsPadrao()) {
    const salvo = jsonb(JSON.parse(JSON.stringify(preset)));
    const novo = JSON.parse(JSON.stringify(Object.assign({}, e.presetsPadrao().find(p => p.nome === preset.nome), { id: preset.id })));
    assert.notEqual(JSON.stringify(salvo), JSON.stringify(novo), 'a ordem das chaves deve diferir no teste');
    assert.equal(e.assinaturaDados(salvo), e.assinaturaDados(novo), preset.nome);
    const alterado = JSON.parse(JSON.stringify(salvo)); alterado.descricao += ' (alterado)';
    assert.notEqual(e.assinaturaDados(alterado), e.assinaturaDados(novo), 'mudança real continua detectada');
  }
});

test('itens financeiros da conta: valor pela coluna, sem pegar o histórico de consumo ao lado (Aurélio 10/2026)', () => {
  const ctx = vm.createContext({ console });
  const grab = (name) => { const i = html.indexOf('function ' + name + '('); let d = 0; for (let k = html.indexOf('{', i); k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}') { d--; if (!d) return html.slice(i, k + 1); } } };
  vm.runInContext(grab('lancamentosFinanceirosPdf') + ';this.f=lancamentosFinanceirosPdf;', ctx);
  const it = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });
  const items = [it('MÊS/ANO', 677, 771.9), it('JUROS MORATÓRIA.', 19, 770.5), it('40,00', 248, 768.7), it('2,12', 373, 768.7), it('892,38', 810, 766.6),
    it('JUROS MORATÓRIA.', 19, 760.5), it('8,00', 250, 758.7), it('0,48', 372, 758.7), it('1090,46', 808, 761.6),
    it('MULTA - 08/2026.', 19, 750.5), it('40,00', 248, 748.7), it('3,18', 373, 748.7), it('959,00', 809, 749.6),
    it('MULTA - 09/2026.', 19, 740.5), it('8,00', 250, 738.7), it('3,58', 372, 738.7), it('1021,00', 808, 742.6),
    it('RELIGAÇÃO NORMAL DISJUNTOR', 19, 730.5), it('1,00', 251, 728.7), it('14,712000', 299, 728.7), it('14,71', 372, 728.7), it('904,00', 809, 731.6),
    it('VALOR CORREÇÃO IPCA.', 19, 720.5), it('40,00', 248, 718.7), it('0,86', 372, 718.7), it('792,00', 809, 719.6)];
  const linhas = ctx.f(items).trim().split('\n').map((l) => l.split(' | ')[2]);
  assert.deepEqual(linhas, ['2,12', '0,48', '3,18', '3,58', '14,71', '0,86']);
});

test('atualizar/recalcular fatura no histórico preserva registros anteriores de envios', async () => {
  const e = engine();
  const envioAnterior = [{ para: 'cliente@exemplo.com', em: '2026-12-03T12:00:00.000Z', id: 'em-1' }];
  let salvos = null;
  Object.assign(e, {
    salvandoHistorico: false,
    historicoAutomatico: { id: 'q-1' },
    state: {
      lastDraft: { clientId: 'c-1', referencia: '11/2026', total: 200 },
      quotes: [{ id: 'q-1', clientId: 'c-1', referencia: '11/2026', createdAt: '2026-12-01T10:00:00.000Z', envios: envioAnterior }],
    },
    guardarPdfEquatorialNaFatura: async () => '',
    saveQuotes: async (qs) => { salvos = qs; return true; },
    apagarPdfsEquatorialSemUso: () => {},
    limparRascunho: () => {},
    statusHistorico: () => {},
  });
  vm.runInContext(html.slice(html.indexOf('async function salvarHistoricoAutomatico(){'), html.indexOf('function statusHistorico(')), e);
  await e.salvarHistoricoAutomatico();
  assert.equal(salvos.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(salvos[0].envios)), envioAnterior);
  assert.equal(salvos[0].id, 'q-1');
  assert.equal(salvos[0].createdAt, '2026-12-01T10:00:00.000Z');
});

test('enviar-fatura preserva extensão .pdf ao truncar nomes com mais de 120 caracteres', () => {
  const fnSrc = fs.readFileSync(path.join(root, 'supabase/functions/enviar-fatura/index.ts'), 'utf8');
  assert.match(fnSrc, /if\s*\(!brutoNome\.toLowerCase\(\)\.endsWith\("\.pdf"\)\)/);
  assert.match(fnSrc, /brutoNome\.slice\(0,\s*-4\)\.slice\(0,\s*116\)/);
  const truncar = (n) => {
    const brutoNome = String(n ?? 'fatura.pdf').trim().replace(/[^\w.\- ()À-ÿ]/g, '_');
    if (!brutoNome.toLowerCase().endsWith('.pdf')) return null;
    return brutoNome.length > 120 ? (brutoNome.slice(0, -4).slice(0, 116) || 'fatura') + '.pdf' : brutoNome;
  };
  const longo = 'FATURA_EQUATORIAL_ENERGIA_GOIAS_' + 'A'.repeat(130) + '.pdf';
  const res = truncar(longo);
  assert.ok(res && res.length === 120 && res.endsWith('.pdf'), 'nome longo deve ter 120 chars e terminar em .pdf');
  assert.equal(truncar('arquivo.txt'), null, 'não-PDF deve ser rejeitado');
});

/* 1.10.71: o mesmo cliente não pode ter duas faturas do mesmo mês no histórico. */
function historicoEngine(quotes, { confirma = true, historico = null, draft } = {}) {
  const e = engine();
  const grab = (name) => { const i = html.indexOf('function ' + name + '('); let d = 0; for (let k = html.indexOf('{', i); k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}') { d--; if (!d) return html.slice(i, k + 1); } } };
  vm.runInContext(['limparTextoExibicao', 'textoBusca', 'isoDia', 'referenciaPeriodo'].map(grab).join('\n'), e);
  const r = { salvos: null, perguntas: [], status: [], pdfsApagados: null };
  Object.assign(e, {
    salvandoHistorico: false,
    historicoAutomatico: historico,
    state: { lastDraft: draft || { clientId: 'c-1', referencia: '11/2026', scope: { total: 150 } }, quotes },
    confirm: (t) => { r.perguntas.push(t); return confirma; },
    clienteDoDocumento: () => ({ nome: 'Cliente Teste' }),
    totalDocumento: (d) => (d && d.scope ? d.scope.total : null),
    guardarPdfEquatorialNaFatura: async () => '',
    saveQuotes: async (qs) => { r.salvos = qs; return true; },
    apagarPdfsEquatorialSemUso: (rem) => { r.pdfsApagados = rem; },
    limparRascunho: () => {},
    statusHistorico: (t, erro) => { r.status.push([t, erro]); },
  });
  vm.runInContext(html.slice(html.indexOf('async function salvarHistoricoAutomatico(){'), html.indexOf('function statusHistorico(')), e);
  return { e, r };
}

test('mesmo mês em outra sessão: pergunta e a nova fatura substitui a anterior (mantém id e envios)', async () => {
  const antiga = { id: 'q-1', clientId: 'c-1', referencia: 'Novembro/2026', createdAt: '2026-12-01T10:00:00.000Z', scope: { total: 150 }, envios: [{ id: 'em-1', em: '2026-12-02T10:00:00.000Z', para: 'a@exemplo.com' }] };
  const outroMes = { id: 'q-2', clientId: 'c-1', referencia: '10/2026', createdAt: '2026-11-01T10:00:00.000Z' };
  const outroCliente = { id: 'q-3', clientId: 'c-2', referencia: '11/2026', createdAt: '2026-12-01T10:00:00.000Z' };
  const { e, r } = historicoEngine([antiga, outroMes, outroCliente]);
  await e.salvarHistoricoAutomatico();
  assert.equal(r.perguntas.length, 1);
  assert.match(r.perguntas[0], /Já existe uma fatura de Cliente Teste/);
  assert.match(r.perguntas[0], /\(igual\)/);
  assert.equal(r.salvos.length, 3, 'continua 1 fatura de 11/2026 do cliente, mais as outras');
  const nov = r.salvos.filter((q) => q.clientId === 'c-1' && /11|novembro/i.test(q.referencia));
  assert.equal(nov.length, 1);
  assert.equal(nov[0].id, 'q-1');
  assert.equal(nov[0].createdAt, '2026-12-01T10:00:00.000Z');
  assert.equal(nov[0].envios.length, 1);
});

test('mesmo mês: cancelar não salva nada', async () => {
  const antiga = { id: 'q-1', clientId: 'c-1', referencia: '11/2026', createdAt: '2026-12-01T10:00:00.000Z' };
  const { e, r } = historicoEngine([antiga], { confirma: false });
  await e.salvarHistoricoAutomatico();
  assert.equal(r.salvos, null);
  assert.equal(r.status.at(-1)[1], true);
});

test('faturas repetidas antigas do mesmo mês viram uma só, com os envios de todas', async () => {
  const a = { id: 'q-a', clientId: 'c-1', referencia: '11/2026', createdAt: '2026-12-01T10:00:00.000Z', envios: [{ id: 'e1', em: '2026-12-01T11:00:00.000Z', para: 'x' }] };
  const b = { id: 'q-b', clientId: 'c-1', referencia: '11/2026', createdAt: '2026-12-03T10:00:00.000Z', envios: [{ id: 'e2', em: '2026-12-03T11:00:00.000Z', para: 'x' }] };
  const { e, r } = historicoEngine([a, b]);
  await e.salvarHistoricoAutomatico();
  assert.match(r.perguntas[0], /Já existem 2 faturas/);
  assert.equal(r.salvos.length, 1);
  assert.equal(r.salvos[0].id, 'q-b', 'a mais recente é a que fica');
  assert.deepEqual([...r.salvos[0].envios.map((x) => x.id)], ['e1', 'e2']);
  assert.deepEqual([...r.pdfsApagados.map((x) => x.id)], ['q-b', 'q-a'], 'substituída e repetida vão para a limpeza (só apaga PDF sem uso)');
});

test('recalcular na mesma sessão substitui sem perguntar; mês diferente salva sem perguntar', async () => {
  const atual = { id: 'q-1', clientId: 'c-1', referencia: '11/2026', createdAt: '2026-12-01T10:00:00.000Z' };
  const mesma = historicoEngine([atual], { historico: { id: 'q-1' } });
  await mesma.e.salvarHistoricoAutomatico();
  assert.equal(mesma.r.perguntas.length, 0);
  assert.equal(mesma.r.salvos.length, 1);
  const outro = historicoEngine([atual], { draft: { clientId: 'c-1', referencia: '12/2026' } });
  await outro.e.salvarHistoricoAutomatico();
  assert.equal(outro.r.perguntas.length, 0);
  assert.equal(outro.r.salvos.length, 2);
});

test('bandeira é cobrada por kWh, sem desconto: 0,10 R$/kWh soma exatamente 0,10 × kWh (GD1 e GD2)', () => {
  const e = engine();
  const casos = [
    ['presetGD1', { injecaoTotal: 1234, saldoDelta: 0, fioB: 0 }, null, 1234],
    ['presetGD2ComFioBUnico', { injecaoTotal: 1234, saldoDelta: 0, fioB: 15 }, null, 1234],
    ['presetGD2ComFioBMultiplos', { injecaoTotal: 1234, consumoTotal: 1234, injecaoNaConta: 1234, energiaAtiva: 0, fioB: 0 }, [{ consumoKwh: 734, fioBPonto: 0 }, { consumoKwh: 500, fioBPonto: 0 }], 1234],
  ];
  for (const [preset, mensais, pontos, kwh] of casos) {
    const profile = e[preset]();
    const total = (bandeira) => {
      const inputs = Object.fromEntries(profile.variaveis.map(v => [v.chave, v.valorPadrao]));
      Object.assign(inputs, { precoBase: 1.185396, taxaBandeira: bandeira, desconto: 0.2, ajuste: 0 }, mensais);
      const r = e.avaliarPerfil(profile, inputs, pontos);
      assert.equal(r.ok, true, preset);
      return r.scope[profile.chaveTotalFinal];
    };
    const diferenca = total(0.1) - total(0);
    assert.ok(Math.abs(diferenca - 0.1 * kwh) < 1e-6, preset + ': bandeira somou ' + diferenca + ' em vez de ' + (0.1 * kwh));
  }
});

test('1.10.73 (R3): substituir 1 fatura do mesmo mês manda a antiga para a limpeza do PDF da Equatorial', async () => {
  const antiga = { id: 'q-1', clientId: 'c-1', referencia: '11/2026', createdAt: '2026-12-01T10:00:00.000Z', importacaoEquatorial: { pdfCaminho: 'u/antigo.pdf' } };
  const { e, r } = historicoEngine([antiga]);
  await e.salvarHistoricoAutomatico();
  assert.equal(r.salvos.length, 1);
  assert.deepEqual([...r.pdfsApagados.map((x) => x.id)], ['q-1']);
  assert.equal(r.pdfsApagados[0].importacaoEquatorial.pdfCaminho, 'u/antigo.pdf', 'vai a versão antiga, com o caminho antigo');
});

test('1.10.73 (M1): envios só para a empresa (sem id) não se perdem nem duplicam ao juntar', async () => {
  const soEmp1 = { em: '2026-12-01T11:00:00.000Z', para: '', soEmpresa: true, idEmpresa: 'emp-1' };
  const soEmp2 = { em: '2026-12-01T11:00:00.000Z', para: '', soEmpresa: true, idEmpresa: 'emp-2' };
  const a = { id: 'q-a', clientId: 'c-1', referencia: '11/2026', createdAt: '2026-12-01T10:00:00.000Z', envios: [soEmp1, soEmp2] };
  const b = { id: 'q-b', clientId: 'c-1', referencia: '11/2026', createdAt: '2026-12-03T10:00:00.000Z', envios: [soEmp1] };
  const { e, r } = historicoEngine([a, b]);
  await e.salvarHistoricoAutomatico();
  assert.deepEqual([...r.salvos[0].envios.map((x) => x.idEmpresa)], ['emp-1', 'emp-2']);
});

test('1.10.74: PDF de uso interno se chama "AAAA MM CLIENTE RESUMO", no mesmo padrão da fatura', () => {
  const e = engine();
  const ini = html.indexOf('function nomeArquivoDocumento(');
  vm.runInContext(html.slice(ini, html.indexOf('function hexToRgb(', ini)), e);
  assert.equal(e.nomeArquivoDocumento({ nome: 'Aurélio' }, 'Novembro/2026', 'RESUMO'), '2026 11 AURÉLIO RESUMO');
  assert.equal(e.nomeArquivoDocumento({ nome: 'Aurélio' }, 'Novembro/2026', 'FATURA'), '2026 11 AURÉLIO FATURA');
  assert.match(html, /interno\?'RESUMO':'FATURA'/);
  assert.doesNotMatch(html, /'FATURA COMPLETA'/);
});

function leitorFatura() {
  const e = engine();
  const cut = (a, b) => { const i = html.indexOf(a); return html.slice(i, html.indexOf(b, i)); };
  vm.runInContext(cut('function chaveUcSaldo(', 'function identidadeSaldo('), e);
  vm.runInContext(cut('function normalizarTextoConta(', 'function importacaoContaHtml('), e);
  vm.runInContext(cut('function ucEquivalenteConta(', 'function destinoUcConta('), e);
  vm.runInContext(cut('function conferirTributosConta(', 'function tributosConferenciaHtml('), e);
  vm.runInContext(cut('function dataFiltroValida(', '\n}\n') + '\n}', e);
  vm.runInContext(cut('function perfilConsumoGD1(', '\n}\n') + '\n}', e);
  return e;
}
const it = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });

test('1.10.76: número digitado aceita ponto ou vírgula como decimal', () => {
  const e = leitorFatura();
  for (const [t, n] of [['52.53', 52.53], ['52,53', 52.53], ['1.163773', 1.163773], ['8.086,97', 8086.97], ['8086.97', 8086.97], ['1.234.567', 1234567], ['0', 0], ['1500', 1500]]) assert.equal(e.numeroDigitado(t), n, t);
  for (const t of ['abc', '1.2.3', '12,3,4', '']) assert.equal(e.numeroDigitado(t), null, t);
  assert.equal(e.parseNumBR('52.53'), 52.53);
  assert.equal(e.parseNumBR('1.234.567'), 1234567);
  assert.equal(e.parseNumBR('1.234,5'), 1234.5);
  assert.equal(e.numeroConta('1.500'), 1500, 'o texto do PDF segue o padrão brasileiro');
});

test('1.10.76: iluminação pública lida pela posição quando o histórico cai na mesma linha', () => {
  const e = leitorFatura();
  const items = [
    it('CONTRIB. ILUM. PÚBLICA - MUNICIPAL', 20, 500), it('MÊS/ANO', 690, 500.5), it('CONSUMO FATURADO(kWh)', 720, 500.5),
    it('52,53', 370, 498.5), it('817,31', 790, 498.5),
  ];
  const texto = e.linhasPdfConta(items) + '\nEQUATORIAL GOIAS';
  assert.match(texto, /ILUMINACAO PUBLICA PDF \| 52,53/);
  const r = e.analisarContaEquatorial(texto, e.presetGD1());
  assert.equal(r.valores.iluminacao, 52.53);
});

test('1.10.76: tipo GD pela fatura e aviso quando não bate com o perfil', () => {
  const e = leitorFatura();
  assert.equal(e.tipoGdFatura('INJECAO SCEE - UC 0001 - GD I KWH 10,00 0,8 -8,00'), 'GD1');
  assert.equal(e.tipoGdFatura('INJECAO SCEE - GD II 2 KWH 938,00 0,8 -754,22'), 'GD2');
  assert.equal(e.tipoGdFatura('INJECAO SCEE - GD I KWH 1,00 1 -1\nINJECAO SCEE - GD II KWH 1,00 1 -1'), 'misto');
  assert.equal(e.tipoGdFatura('CONSUMO KWH KWH 307,00 1,16 359,11'), '');
  const gd2 = e.presetGD2ComFioBUnico();
  const r = e.analisarContaEquatorial('EQUATORIAL\nINJEÇÃO SCEE - UC 000111 - GD I kWh 10,00 0,800000 -8,00', gd2);
  assert.ok(r.avisos.some((a) => /indica usina GD1/.test(a)));
});

test('1.10.76: dados de cadastro e conta sem compensação', () => {
  const e = leitorFatura();
  const texto = ['EQUATORIAL GOIAS', 'CLIENTE EXEMPLO LTDA', 'CNPJ/CPF: 11.222.333/0001-44', '01/09/2026 01/10/2026 30 01/11/2026 RUA 1, Q. 2, L. 3', 'SETOR CENTRAL', 'CEP: 76000000 CIDADE GO BRASIL 123',
    'RAMAL: 0% 1.234.567.012-89', 'SET/2026 R$*******359,11', 'CONSUMO kWh kWh 307,00 1,169735 359,11 17,09 359,11 19% 68,23 0,891810',
    '1-1 ENERGIA ATIVA - KWH ÚNICO 100 407 1,000000 307'].join('\n');
  const d = e.dadosCadastroFatura(texto);
  assert.equal(d.titular, 'CLIENTE EXEMPLO LTDA');
  assert.equal(d.documento, '11.222.333/0001-44');
  assert.equal(d.endereco, 'RUA 1, Q. 2, L. 3, SETOR CENTRAL, CEP: 76000000 CIDADE GO');
  assert.equal(d.uc, '1.234.567.012-89');
  const r = e.analisarContaEquatorial(texto, e.presetGD1());
  assert.equal(r.valores.energiaAtiva, 307);
  assert.equal(r.valores.precoKwhFatura, 1.169735);
  assert.equal(r.valores.compensadoKwh, 0);
});

test('1.10.76 (revisão): geração GD2 digitada aceita ponto decimal, igual ao restante do formulário', () => {
  const e = leitorFatura();
  assert.match(html, /gen\.value\.split\('\+'\)\.map\(numeroDigitado\)/);
  assert.deepEqual('1234.56+10'.split('+').map(e.numeroDigitado), [1234.56, 10]);
  assert.equal(e.numeroDigitado('1.500'), e.parseNumBR('1.500'), 'a mesma digitação vale o mesmo nos dois leitores');
});

test('1.10.76 (revisão): conta toda compensada, avisos de crédito, UC fora do ciclo e GD', () => {
  const e = leitorFatura();
  const base = ['EQUATORIAL GOIAS', 'INFORMAÇÕES DO SCEE: GERAÇÃO CICLO (10/2026) KWH: UC 0001 : 100,00, CRÉDITO RECEBIDO KWH 150,00, SALDO KWH: 0,00,',
    'CONSUMO SCEE kWh 150,00 0,800000 120,00 1 120 19% 22,8 0,6',
    'INJEÇÃO SCEE - UC 0001 - GD II kWh 100,00 0,800000 -80,00 -1 -80 19% -15,2 0,6',
    'INJEÇÃO SCEE - UC 0002 - GD II kWh 50,00 0,800000 -40,00 -1 -40 19% -7,6 0,6',
    'OCH_00001: DUPLICIDADE DE PAGAMENTO. -10,00',
    '1-1 ENERGIA ATIVA - KWH ÚNICO 100 250 1,000000 150'].join('\n');
  const r = e.analisarContaEquatorial(base, e.presetGD1());
  assert.equal(r.valores.energiaAtiva, 0, 'medidor = compensado');
  assert.equal(r.valores.gastoNaoCompensado, 0);
  assert.ok(r.avisos.some((a) => /DUPLICIDADE DE PAGAMENTO/.test(a)));
  assert.ok(r.avisos.some((a) => /UC 0002 .*GERAÇÃO CICLO/.test(a)));
  assert.ok(!r.avisos.some((a) => /UC 0001 .*GERAÇÃO CICLO/.test(a)), 'a UC do ciclo não gera aviso');
  assert.ok(r.avisos.some((a) => /indica usina GD2.*perfil deste cliente é de GD1/.test(a)));
  assert.equal(r.valores.injecaoTotal, 150, '1.10.79: crédito da UC fora do ciclo soma à injeção do GD1');
  assert.equal(r.valores.injecaoCicloKwh, 100, 'injeção na rede (GD2) continua só a do ciclo');
  assert.equal(r.valores.injecaoTotal - r.valores.compensadoKwh, 0, 'sem saldo utilizado');
  const r2 = e.analisarContaEquatorial(base, e.presetGD2ComFioBUnico());
  assert.equal(r2.valores.injecaoTotal, undefined, 'GD2 não usa a injeção da conta como geração');
  const saldoAntigo = e.analisarContaEquatorial(base.replace('CRÉDITO RECEBIDO KWH 150,00', 'CRÉDITO RECEBIDO KWH 100,00'), e.presetGD1());
  assert.equal(saldoAntigo.valores.injecaoTotal, 100, 'R1: crédito recebido não cobre a outra usina → não soma (pode ser saldo antigo)');
  assert.ok(saldoAntigo.avisos.some((a) => /UC 0002 .*Não foi somado/.test(a)));
  const semCredito = e.analisarContaEquatorial(base.replace('CRÉDITO RECEBIDO KWH 150,00, ', ''), e.presetGD1());
  assert.equal(semCredito.valores.injecaoTotal, 100, 'R1: sem CRÉDITO RECEBIDO não soma');
  assert.ok(r.avisos.some((a) => /UC 0002 .*Somado à injeção do mês/.test(a)));
  assert.equal(JSON.stringify(r.fontesInjecao), JSON.stringify([{ uc: '0001', kwh: 100, origem: 'ciclo' }, { uc: '0002', kwh: 50, origem: 'outra' }]), '1.10.80: usinas de origem da injeção');
  assert.equal(saldoAntigo.fontesInjecao.length, 0, 'sem soma, sem lista de usinas');
  const misto = e.analisarContaEquatorial('EQUATORIAL\nINJEÇÃO SCEE - UC 1 - GD I kWh 1,00 1,000000 -1,00\nINJEÇÃO SCEE - UC 2 - GD II kWh 1,00 1,000000 -1,00', e.presetGD1());
  assert.ok(misto.avisos.some((a) => /GD1 \("GD I"\) e GD2/.test(a)));
});

test('1.10.76 (revisão): iluminação negativa vira aviso e CEP na mesma linha do bairro', () => {
  const e = leitorFatura();
  const r = e.analisarContaEquatorial('EQUATORIAL\nILUMINACAO PUBLICA PDF | -5,00', e.presetGD1());
  assert.equal(r.valores.iluminacao, undefined);
  assert.ok(r.avisos.some((a) => /Iluminação pública negativa/.test(a)));
  const d = e.dadosCadastroFatura('FULANO DE TAL\nCNPJ/CPF: 123.456.789-09\nRUA 2, Q. 1, L. 1\nCENTRO CEP: 76000000 CIDADE GO BRASIL\nOUTRA COISA');
  assert.equal(d.endereco, 'RUA 2, Q. 1, L. 1, CENTRO CEP: 76000000 CIDADE GO');
});

/* 1.10.77: quadro "Antes de calcular" com um DOM mínimo de mentira (só os elementos que a função lê ou escreve). */
function quadroChecagem(valores) {
  const e = engine();
  const cut = (a) => { const i = html.indexOf(a); return html.slice(i, html.indexOf('\n}\n', i)) + '\n}'; };
  const els = {};
  const el = (id, extra) => (els[id] = Object.assign({ id, value: '', checked: false, hidden: false, open: false, textContent: '', innerHTML: '' }, extra));
  ['chk-saldo', 'chk-cobrar-titulo', 'chk-avisos-leitura', 'chk-ajuste', 'lancamento-observacoes'].forEach((id) => el(id));
  el('confirmar-saldo-conta', { checked: !!valores.confirmado });
  el('f-ajuste', { value: valores.ajuste || '' }); el('f-observacoes');
  const radios = [{ value: 'sim', checked: false }, { value: 'nao', checked: false }];
  Object.assign(e, {
    document: { getElementById: (id) => els[id] || null, querySelectorAll: () => radios },
    importacaoFormulario: valores.importacao || null, getReferenciaAtual: () => '10/2026',
    lerEnergiaDocumento: () => Object.assign({ saldoDisponivelKwh: null, saldoUtilizadoKwh: null, creditoNovoKwh: null, saldoFinalContaKwh: null }, valores.energia),
    fmtKwh: (x) => x.toFixed(2) + ' kWh', fmtBRL: (x) => 'R$ ' + x.toFixed(2), escapeHtml: (x) => String(x),
  });
  vm.runInContext(cut('function parseNumBR('), e);
  vm.runInContext(cut('function atualizarQuadroChecagem('), e);
  e.atualizarQuadroChecagem(valores.uso, !!valores.ja);
  return { els, radios };
}

test('1.10.79 (revisão R2): aviso da outra usina não manda escolher "Não cobrar" quando já foi somado à injeção', () => {
  const avisos = ['A fatura compensou 50,00 kWh da UC 0002 (INJEÇÃO SCEE), que não aparece na GERAÇÃO CICLO: crédito de outra usina, confirmado pelo CRÉDITO RECEBIDO. Somado à injeção do mês, não ao saldo utilizado. Confira o rateio antes de faturar.',
    'A fatura compensou 50,00 kWh da UC 0003 (INJEÇÃO SCEE), que não aparece na GERAÇÃO CICLO: pode ser crédito de outra usina ou saldo acumulado. Não foi somado à injeção do mês: confira o rateio antes de faturar.'];
  const h = quadroChecagem({ uso: 50, importacao: { referencia: '10/2026', avisosLeitura: avisos } }).els['chk-avisos-leitura'].innerHTML;
  const [somado, naoSomado] = h.split('</li>');
  assert.match(somado, /ajuste "Geração\/injeção do ciclo"/);
  assert.doesNotMatch(somado, /Não cobrar/);
  assert.match(naoSomado, /escolha "Não cobrar" abaixo/);
});

test('1.10.77: quadro soma créditos novos, respeita uso conferido e saldo confirmado da Equatorial', () => {
  let r = quadroChecagem({ uso: 100, energia: { saldoDisponivelKwh: 500, creditoNovoKwh: 50 } });
  assert.match(r.els['chk-saldo'].innerHTML, /Créditos novos confirmados.*50\.00 kWh/);
  assert.match(r.els['chk-saldo'].innerHTML, /Fica para o próximo mês<\/dt><dd class="tabular">450\.00 kWh/);
  r = quadroChecagem({ uso: 100, energia: { saldoDisponivelKwh: 500, saldoUtilizadoKwh: 200 } });
  assert.match(r.els['chk-saldo'].innerHTML, /Usado neste mês<\/dt><dd class="tabular">200\.00 kWh/);
  r = quadroChecagem({ uso: 100, confirmado: true, energia: { saldoDisponivelKwh: 500, creditoNovoKwh: 50, saldoFinalContaKwh: 450 } });
  assert.match(r.els['chk-saldo'].innerHTML, /450\.00 kWh \(Equatorial\)/);
  assert.doesNotMatch(r.els['chk-saldo'].innerHTML, /Pelo cálculo seria/, 'sem falso alerta quando bate com os créditos novos');
});

test('1.10.77: Sim/Não espelha a caixa "já cobrado" e o ajuste em R$ aparece no quadro', () => {
  assert.equal(quadroChecagem({ uso: 10, ja: true }).radios.find((x) => x.checked).value, 'nao');
  assert.equal(quadroChecagem({ uso: 10, ja: false }).radios.find((x) => x.checked).value, 'sim');
  const r = quadroChecagem({ uso: 0, ajuste: '25,50' });
  assert.equal(r.els['chk-ajuste'].hidden, false);
  assert.match(r.els['chk-ajuste'].textContent, /R\$ 25\.50 de desconto/);
  assert.equal(r.els['lancamento-observacoes'].open, true, 'bloco do ajuste abre quando preenchido');
  assert.equal(quadroChecagem({ uso: 0 }).els['chk-ajuste'].hidden, true);
  // Os controles novos só repassam para os originais (mesmo dado salvo e mesma fórmula).
  assert.match(html, /t\.name==='chk-cobrar'\)\{var caixa=document\.querySelector\('#lancamento-condicao-saldo \.in-mensal'\);if\(caixa && caixa\.checked!==\(t\.value==='nao'\)\)/);
  assert.match(html, /case 'modo-lancamento': \{var sel=document\.getElementById\('lancamento-modo'\);/);
});

test('1.10.77 (revisão): campo obrigatório dentro de blocos recolhidos abre os blocos antes de destacar', () => {
  const i = html.indexOf('function faltaCampo(');
  const ctx = vm.createContext({});
  const fora = { tagName: 'DETAILS', open: false, parentElement: null };
  const dentro = { tagName: 'DETAILS', open: false, parentElement: { tagName: 'FIELDSET', parentElement: fora } };
  const campo = { tagName: 'INPUT', parentElement: { tagName: 'DIV', parentElement: dentro } };
  const marcados = [];
  Object.assign(ctx, { toast() {}, window: { IGFalta: true }, IGFalta: { marcar: (a) => marcados.push(a) }, document: { querySelector: () => campo } });
  vm.runInContext(html.slice(i, html.indexOf('\nvar avisoVaziosCalculo', i)), ctx);
  ctx.faltaCampo('#saldo-correcao-motivo', 'msg');
  assert.equal(dentro.open, true); assert.equal(fora.open, true); assert.deepEqual(marcados, ['#saldo-correcao-motivo']);
});

test('1.10.78: rascunho no modo fatura sem fatura aplicada não calcula sozinho ao abrir', () => {
  const i = html.indexOf('function restaurarRascunhoSeExistir(');
  const corpo = html.slice(i, html.indexOf('\n}\n', i));
  const guarda = corpo.indexOf("if(modoLancamentoFormulario==='fatura' && !importacaoFormulario){toast(");
  assert.ok(guarda > 0, 'guarda presente');
  assert.ok(guarda < corpo.lastIndexOf('onCalcular();'), 'a guarda vem antes do cálculo automático');
  assert.match(corpo.slice(guarda, corpo.indexOf('\n', guarda)), /return;\}$/);
});

test('1.10.80: resumo deixa claro que a injeção veio de usinas diferentes', () => {
  const e = engine();
  const cut = (a) => { const i = html.indexOf(a); return html.slice(i, html.indexOf('\n}\n', i)) + '\n}'; };
  vm.runInContext(cut('function energiaTexto('), e);
  vm.runInContext(cut('function notaResumoEnergia('), e);
  const base = { consumoRealKwh: 2000, injecaoMesKwh: 1500, injecaoMesUtilizadaKwh: 1500, saldoUtilizadoKwh: 0, saldoDisponivelKwh: null, energiaNaoCompensadaKwh: 500 };
  const nota = e.notaResumoEnergia(Object.assign({ fontesInjecao: [{ uc: '0001001', kwh: 1000 }, { uc: '0002002', kwh: 500 }] }, base));
  assert.match(nota, /veio de 2 usinas diferentes: UC 1001 \(1\.000,00 kWh\) \+ UC 2002 \(500,00 kWh\)/);
  assert.match(e.notaResumoEnergia(Object.assign({ fontesInjecao: [{ uc: '000', kwh: 1 }, { uc: '0002002', kwh: 1 }] }, base)), /UC 000 /, 'UC só de zeros não fica vazia');
  assert.doesNotMatch(e.notaResumoEnergia(base), /usinas diferentes/, 'uma usina só: texto de sempre');
});

test('1.10.80 (revisão): usinas do ciclo, UC repetida e ponte até o resumo', () => {
  const e = leitorFatura();
  const ciclo2 = ['EQUATORIAL GOIAS', 'INFORMAÇÕES DO SCEE: GERAÇÃO CICLO (10/2026) KWH: UC 0001 : 100,00, UC 0002 : 60,00, UC 0003 : 0,00, CRÉDITO RECEBIDO KWH 160,00, SALDO KWH: 0,00,',
    'CONSUMO SCEE kWh 160,00 0,800000 128,00 1 128 19% 24,3 0,6'].join('\n');
  const r = e.analisarContaEquatorial(ciclo2, e.presetGD1());
  assert.equal(JSON.stringify(r.fontesInjecao), JSON.stringify([{ uc: '0001', kwh: 100, origem: 'ciclo' }, { uc: '0002', kwh: 60, origem: 'ciclo' }]), 'M1: 2 usinas no ciclo, zerada fora');
  const repetida = ['EQUATORIAL GOIAS', 'INFORMAÇÕES DO SCEE: GERAÇÃO CICLO (10/2026) KWH: UC 0001 : 100,00, CRÉDITO RECEBIDO KWH 160,00, SALDO KWH: 0,00,',
    'CONSUMO SCEE kWh 160,00 0,800000 128,00 1 128 19% 24,3 0,6',
    'INJEÇÃO SCEE - UC 0001 - GD I kWh 100,00 0,800000 -80,00',
    'INJEÇÃO SCEE - UC 0009 - GD I kWh 40,00 0,800000 -32,00',
    'INJEÇÃO SCEE - UC 00009 - GD I kWh 20,00 0,800000 -16,00'].join('\n');
  const rr = e.analisarContaEquatorial(repetida, e.presetGD1());
  assert.equal(rr.valores.injecaoTotal, 160);
  assert.equal(JSON.stringify(rr.fontesInjecao), JSON.stringify([{ uc: '0001', kwh: 100, origem: 'ciclo' }, { uc: '0009', kwh: 60, origem: 'outra' }]), 'M2: mesma UC agrupada');
  assert.equal(e.analisarContaEquatorial(ciclo2, e.presetGD2ComFioBUnico()).fontesInjecao.length, 0, 'GD2 não lista usinas');
  /* M3: construirResumoEnergia só leva as usinas quando a injeção ainda é a soma delas. */
  const g = engine();
  const cutAte = (a, b) => { const i = html.indexOf(a); return html.slice(i, html.indexOf(b, i)); };
  vm.runInContext(cutAte('function valorEnergiaInformado(', '\n}\n') + '\n}', g);
  vm.runInContext(cutAte('function somaKwh(', '\n'), g);
  vm.runInContext(cutAte('function conciliarSaldoConfirmado(', 'function resumoEnergiaHtml('), g);
  const perfil = g.presetGD1();
  const fontes = [{ uc: '0001', kwh: 100 }, { uc: '0002', kwh: 60 }];
  const draft = (inj) => ({ scope: { injecaoTotal: inj, energiaAtiva: 0, saldoDelta: 0 }, energiaDocumentoInputs: { consumoRealKwh: 160 }, importacaoEquatorial: { fontesInjecao: fontes } });
  assert.equal(g.construirResumoEnergia(perfil, draft(160)).fontesInjecao.length, 2);
  assert.equal(g.construirResumoEnergia(perfil, draft(150)).fontesInjecao, null, 'injeção mudada à mão: sem a lista');
});

/* 1.10.81: cobrança por usina. */
function motorUsinas() {
  const g = engine();
  const cutAte = (a, b) => { const i = html.indexOf(a); return html.slice(i, html.indexOf(b, i)); };
  vm.runInContext(cutAte('function valorEnergiaInformado(', '\n}\n') + '\n}', g);
  vm.runInContext(cutAte('function saldoDeltaUsinas(', 'function linhasExcedenteRecebido('), g);
  vm.runInContext(cutAte('function linhasExcedenteRecebido(', 'function renderExcedenteRecebido('), g);
  vm.runInContext(cutAte('function conciliarSaldoConfirmado(', 'function resumoEnergiaHtml('), g);
  g.escapeHtml = (x) => String(x);
  return g;
}

test('1.10.81: usina não cobrada sai da injeção cobrada e não vira saldo utilizado', () => {
  const g = motorUsinas();
  const fontes = [{ uc: '0001001', kwh: 1000, origem: 'ciclo', cobrar: true }, { uc: '0002002', kwh: 500, origem: 'outra', cobrar: false }];
  /* Conta: compensado 1.500 (= 1.000 + 500), não compensado 400. Aplicada: injeção cobrada 1.000, variação 0. */
  const draft = { scope: { injecaoTotal: 1000, energiaAtiva: 400, saldoDelta: 0 }, energiaDocumentoInputs: { consumoRealKwh: 1900, consumoCompensadoKwh: 1500 },
    importacaoEquatorial: { fontesInjecao: fontes, injecaoUsinasTotalKwh: 1500, injecaoNaoCobradaKwh: 500, camposConferidos: { compensadoKwh: 1500 } } };
  const r = g.construirResumoEnergia(g.presetGD1(), draft);
  assert.equal(r.injecaoMesKwh, 1000);
  assert.equal(r.injecaoNaoCobradaKwh, 500);
  assert.equal(r.saldoUtilizadoKwh, 0, 'a usina não cobrada não é saldo');
  assert.equal(r.consumoNaoCobertoKwh, 0);
  assert.equal(r.dadosDivergemDoCalculo, false, 'compensado da leitura confere descontando a usina não cobrada');
  const nota = g.notaResumoEnergia(r);
  assert.match(nota, /1\.000,00 kWh do mês \(usinas cobradas\) \+ 500,00 kWh de usina não cobrada \+ 0,00 kWh de saldo/);
  assert.match(nota, /UC 1001 \(1\.000,00 kWh, cobrada\) \+ UC 2002 \(500,00 kWh, não cobrada\)/);
  assert.equal(g.linhasResumoEnergia(r)[1].rotulo, 'Injeção cobrada do mês (kWh)');
  assert.equal(g.linhasResumoEnergia(r).length, 4, 'o PDF do cliente desenha 4 métricas');
  const painel = g.linhasExcedenteRecebido(draft.importacaoEquatorial).map((l) => l.rotulo + ': ' + l.valor);
  assert.equal(JSON.stringify(painel), JSON.stringify(['Energia enviada pelas 2 usinas (kWh): 1.500,00 kWh', 'UC 1001 · cobrada: 1.000,00 kWh', 'UC 2002 · não cobrada: 500,00 kWh', 'Compensado na conta (kWh): 1.500,00 kWh']));
  /* Injeção mudada à mão: some a divisão por usina. */
  draft.scope.injecaoTotal = 900;
  assert.equal(g.construirResumoEnergia(g.presetGD1(), draft).fontesInjecao, null);
});

test('1.10.81: escolha por usina mostra o que falta e o total de cada lado', () => {
  const g = motorUsinas();
  const fontes = [{ uc: '0001', kwh: 1000, origem: 'ciclo' }, { uc: '0002', kwh: 500, origem: 'outra' }];
  let h = g.usinasCobrancaHtml(fontes, 1500, 'eq-usina');
  assert.equal((h.match(/type="radio"/g) || []).length, 4);
  assert.doesNotMatch(h, /checked/, 'nada vem marcado: o usuário precisa escolher');
  assert.match(h, /Falta escolher/);
  assert.match(h, /Total enviado pelas usinas<\/dt><dd class="tabular">1\.500,00 kWh/);
  fontes[0].cobrar = true; fontes[1].cobrar = false;
  h = g.usinasTotaisHtml(fontes, 1500);
  assert.match(h, /Entra na cobrança<\/dt><dd class="tabular">1\.000,00 kWh/);
  assert.match(h, /Não cobrado<\/dt><dd class="tabular">500,00 kWh/);
});

test('1.10.81: janela só fecha pelo fundo com clique inteiro no fundo e sem dados digitados', () => {
  const g = engine();
  const i = html.indexOf('function fecharPeloFundo(');
  vm.runInContext('var inicioCliqueFundo=null;var avisos=[];function toast(m){avisos.push(m);}' + html.slice(i, html.indexOf('\n}\n', i)) + '\n}', g);
  const fundo = { dataset: {}, clientWidth: 1000, clientHeight: 800 };
  const clique = (alvo, x = 10, y = 10) => ({ target: alvo, clientX: x, clientY: y });
  g.inicioCliqueFundo = fundo;
  assert.equal(g.fecharPeloFundo(fundo, clique(fundo)), true);
  g.inicioCliqueFundo = { dentro: true };
  assert.equal(g.fecharPeloFundo(fundo, clique(fundo)), false, 'arrastou de dentro para fora');
  g.inicioCliqueFundo = fundo;
  assert.equal(g.fecharPeloFundo(fundo, clique(fundo, 1005)), false, 'barra de rolagem');
  fundo.dataset.alterado = '1';
  assert.equal(g.fecharPeloFundo(fundo, clique(fundo)), false, 'dados digitados');
  assert.equal(g.avisos.length, 1);
});

test('1.10.81 (revisão R1): sobra no mês com usina não cobrada nunca dá cobrança negativa', () => {
  const g = motorUsinas();
  const perfil = g.presetGD1();
  const cobrar = (injecaoTotal, saldoDelta) => {
    const inputs = Object.fromEntries(perfil.variaveis.map((v) => [v.chave, v.valorPadrao]));
    Object.assign(inputs, { precoBase: 1, taxaBandeira: 0, desconto: 0.1, injecaoTotal, saldoDelta, ajuste: 0 });
    const r = g.avaliarPerfil(perfil, inputs, null);
    assert.equal(r.ok, true);
    return Math.round(r.scope.injecaoEfetiva * 1e6) / 1e6;
  };
  /* Cobrada 800 + não cobrada 1.500, compensado 1.200: a não cobrada cobre tudo. */
  assert.equal(g.saldoDeltaUsinas(2300, 1500, 1200), 800);
  assert.equal(cobrar(800, g.saldoDeltaUsinas(2300, 1500, 1200)), 0);
  /* Cobrada 2.000 + não cobrada 1.000, compensado 2.500: cobra 1.500 (compensado − não cobrada). */
  assert.equal(cobrar(2000, g.saldoDeltaUsinas(3000, 1000, 2500)), 1500);
  /* Todas não cobradas, com sobra: zero. */
  assert.equal(cobrar(0, g.saldoDeltaUsinas(1000, 1000, 600)), 0);
  /* Uso de saldo (compensado maior que o total): continua a variação da conta. */
  assert.equal(g.saldoDeltaUsinas(1500, 500, 1800), -300);
  /* Resumo e nota não passam do consumo. */
  const draft = { scope: { injecaoTotal: 800, energiaAtiva: 0, saldoDelta: 800 }, energiaDocumentoInputs: { consumoRealKwh: 1200, consumoCompensadoKwh: 1200 },
    importacaoEquatorial: { fontesInjecao: [{ uc: '0001', kwh: 800, cobrar: true }, { uc: '0002', kwh: 1500, cobrar: false }], injecaoUsinasTotalKwh: 2300, injecaoNaoCobradaKwh: 1500 } };
  const r = g.construirResumoEnergia(perfil, draft);
  assert.equal(r.dadosDivergemDoCalculo, false);
  assert.equal(r.injecaoNaoCobradaCompensadaKwh, 1200);
  assert.match(g.notaResumoEnergia(r), /0,00 kWh do mês \(usinas cobradas\) \+ 1\.200,00 kWh de usina não cobrada/);
});

test('1.10.81 (revisão R2): usinas de registro da 1.10.80 contam como cobradas', () => {
  const g = motorUsinas();
  const legado = [{ uc: '0001', kwh: 100 }, { uc: '0002', kwh: 50 }];
  assert.equal(JSON.stringify(g.fontesComEscolha(legado).map((f) => f.cobrar)), '[true,true]');
  assert.doesNotMatch(g.usinasTotaisHtml(g.fontesComEscolha(legado), 150), /Falta escolher/);
  const novo = [{ uc: '0001', kwh: 100 }, { uc: '0002', kwh: 50, cobrar: false }];
  assert.equal(g.fontesComEscolha(novo), novo, 'lista com escolha não muda');
});

test('1.10.82: cliente cobrado pelo enviado paga toda a injeção, inclusive a sobra, e não paga o saldo usado', () => {
  const g = motorUsinas();
  if (typeof g.clienteCobraEnviado !== 'function') vm.runInContext(cut('function clienteCobraEnviado('), g);
  if (typeof g.perfilConsumoGD1 !== 'function') vm.runInContext(cut('function perfilConsumoGD1('), g);
  const perfil = g.presetGD1();
  assert.equal(g.clienteCobraEnviado({ modoCobranca: 'enviado' }, perfil), true);
  assert.equal(g.clienteCobraEnviado({ modoCobranca: 'consumido' }, perfil), false);
  assert.equal(g.clienteCobraEnviado({}, perfil), false, 'padrão continua pelo consumido');
  const efetiva = (injecaoTotal, saldoDelta, enviado) => {
    const inputs = Object.fromEntries(perfil.variaveis.map((v) => [v.chave, v.valorPadrao]));
    Object.assign(inputs, { precoBase: 1, taxaBandeira: 0, desconto: 0.1, injecaoTotal, saldoDelta, ajuste: 0 });
    if (enviado) Object.assign(inputs, { saldoDelta: Math.min(saldoDelta, 0), saldoJaCobrado: 1 });
    const r = g.avaliarPerfil(perfil, inputs, null);
    assert.equal(r.ok, true);
    return Math.round(r.scope.injecaoEfetiva * 1e6) / 1e6;
  };
  /* Enviou 2.000, compensou 1.500 (sobra 500). */
  assert.equal(efetiva(2000, 500, false), 1500);
  assert.equal(efetiva(2000, 500, true), 2000);
  /* Enviou 1.000, usou 300 de saldo: pelo consumido cobra 1.300; pelo enviado, 1.000. */
  assert.equal(efetiva(1000, -300, false), 1300);
  assert.equal(efetiva(1000, -300, true), 1000);
  const draft = { scope: { injecaoTotal: 2000, energiaAtiva: 0, saldoDelta: 500, saldoJaCobrado: 1, cobrancaPeloEnviado: 1 }, energiaDocumentoInputs: { consumoRealKwh: 1500 } };
  const r = g.construirResumoEnergia(perfil, draft);
  assert.equal(r.cobrancaPeloEnviado, true);
  assert.match(g.notaResumoEnergia(r), /Cobrança pelo total enviado no mês, incluindo 500,00 kWh que foram para o saldo/);
});

test('1.10.82 (revisão M1/M3): pelo enviado, faturado = injeção e a sobra não se repete na nota', () => {
  const g = motorUsinas();
  const perfil = g.presetGD1();
  const r = g.construirResumoEnergia(perfil, { scope: { injecaoTotal: 2000, energiaAtiva: 0, saldoDelta: 500, saldoJaCobrado: 1, cobrancaPeloEnviado: 1 }, energiaDocumentoInputs: { consumoRealKwh: 1500 } });
  assert.equal(r.faturadoKwh, 2000);
  assert.doesNotMatch(g.notaResumoEnergia(r), /Injeção do mês não utilizada/);
});

test('1.10.83: fatura sem linha de bandeira propõe bandeira zero (não há mais bandeira mínima)', () => {
  const g = vm.createContext({ resolverTarifasPeriodo: () => ({ valores: { precoBase: 1.1 } }), getReferenciaAtual: () => 'Outubro/2026' });
  const i = html.indexOf('var BANDEIRA_SEM_LINHA_PADRAO');
  vm.runInContext(html.slice(i, html.indexOf('function renderRevisaoConta(', i)), g);
  const out = g.tarifasPropostasConta({ gd2: false, valores: { precoKwhFatura: 1.2 } }, {}, {});
  assert.equal(out.taxaBandeiraFatura.valor, 0);
  assert.match(out.taxaBandeiraFatura.texto, /sem bandeira/);
  assert.equal(g.tarifasPropostasConta({ gd2: false, valores: { precoKwhFatura: 1.2, taxaBandeiraFatura: 0.03 } }, {}, {}).taxaBandeiraFatura, undefined, 'bandeira lida da fatura não é trocada');
});

test('1.10.84: pelo enviado sem sobra nem saldo usado não repete a frase da cobrança', () => {
  const g = motorUsinas();
  const r = g.construirResumoEnergia(g.presetGD1(), { scope: { injecaoTotal: 2979, energiaAtiva: 0, saldoDelta: 0, saldoJaCobrado: 1, cobrancaPeloEnviado: 1 }, energiaDocumentoInputs: { consumoRealKwh: 2979 } });
  assert.doesNotMatch(g.notaResumoEnergia(r), /Cobrança pelo total enviado/);
});

/* 1.10.103: logo da empresa gravada uma vez (logos_documento); o histórico guarda só logoRef e volta igual ao abrir. */
function logosCtx(falharUpsert) {
  const banco = {}, chamadas = [];
  const supabaseClient = { from: (t) => ({
    upsert: async (linhas) => { chamadas.push(linhas.length); if (falharUpsert) return { error: { message: 'sem tabela' } }; linhas.forEach((l) => { banco[l.user_id + ':' + l.hash] = l.data; }); return { error: null }; },
    select: () => ({ eq: (_k, uid) => ({ in: async (_c, hs) => ({ data: hs.filter((h) => banco[uid + ':' + h]).map((h) => ({ hash: h, data: banco[uid + ':' + h] })), error: null }) }) }),
  }) };
  const ctx = vm.createContext({ console, crypto: globalThis.crypto, TextEncoder, supabaseClient, currentUser: { id: 'u1' }, esperarComLimite: (p) => p });
  vm.runInContext(html.slice(html.indexOf('var logosGuardadas'), html.indexOf('async function storageGet(')), ctx);
  return { ctx, banco, chamadas };
}
test('histórico do Organization: logo gravada uma vez e remontada igual (1.10.103)', async () => {
  const { ctx, banco, chamadas } = logosCtx(false);
  const logo = 'data:image/png;base64,' + 'A'.repeat(5000), outra = 'data:image/png;base64,' + 'B'.repeat(5000);
  const hist = [1, 2, 3].map((i) => ({ id: 'q' + i, referencia: 'Mês ' + i, docConfigSnapshot: { nomeEmpresa: 'E', logoBase64: logo, corPrimaria: '#123' } }))
    .concat([{ id: 'q4', docConfigSnapshot: { logoBase64: outra } }, { id: 'q5', docConfigSnapshot: { logoBase64: null } }, { id: 'q6' }]);
  const gravado = await ctx.separarLogosHistorico(JSON.parse(JSON.stringify(hist)));
  assert.equal(chamadas.length, 1); assert.equal(Object.keys(banco).length, 2);
  assert.ok(gravado.slice(0, 4).every((q) => q.docConfigSnapshot.logoRef && !('logoBase64' in q.docConfigSnapshot)));
  assert.ok(JSON.stringify(gravado).length < 2000);
  assert.deepEqual(gravado[4], hist[4]); assert.deepEqual(gravado[5], hist[5]);
  const aberto = await ctx.juntarLogosHistorico(JSON.parse(JSON.stringify(gravado)));
  assert.deepEqual(aberto.map((q) => q.docConfigSnapshot && q.docConfigSnapshot.logoBase64), hist.map((q) => q.docConfigSnapshot && q.docConfigSnapshot.logoBase64));
  assert.equal(aberto[0].docConfigSnapshot.corPrimaria, '#123');
  assert.ok(!('logoRef' in aberto[0].docConfigSnapshot)); // M1
  await ctx.separarLogosHistorico(JSON.parse(JSON.stringify(aberto))); assert.equal(chamadas.length, 1); // já gravadas: não reenvia
});
test('histórico do Organization: sem a tabela de logos grava inteiro; logo ausente não abre o histórico', async () => {
  const a = logosCtx(true), logo = 'x'.repeat(5000), hist = [{ id: 'q1', docConfigSnapshot: { logoBase64: logo } }];
  assert.equal((await a.ctx.separarLogosHistorico(hist))[0].docConfigSnapshot.logoBase64, logo);
  const b = logosCtx(false);
  await assert.rejects(b.ctx.juntarLogosHistorico([{ id: 'q1', docConfigSnapshot: { logoRef: 'f'.repeat(64) } }]), /não encontrada/);
});

test('histórico do Organization: outra conta na mesma aba grava a própria logo (revisão R1 da 1.10.103)', async () => {
  const { ctx, banco, chamadas } = logosCtx(false), logo = 'L'.repeat(5000);
  await ctx.separarLogosHistorico([{ id: 'a', docConfigSnapshot: { logoBase64: logo } }]);
  ctx.currentUser = { id: 'u2' };
  const g = await ctx.separarLogosHistorico([{ id: 'b', docConfigSnapshot: { logoBase64: logo } }]);
  assert.equal(chamadas.length, 2, 'a conta u2 envia a logo para a linha dela');
  assert.ok(g[0].docConfigSnapshot.logoRef && Object.keys(banco).length === 2);
  assert.equal((await ctx.juntarLogosHistorico(g))[0].docConfigSnapshot.logoBase64, logo, 'u2 reabre o próprio histórico');
});
test('histórico do Organization: falha ou tempo esgotado ao gravar a logo mantém a fatura inteira (revisão M2)', async () => {
  const { ctx } = logosCtx(false), logo = 'T'.repeat(5000);
  ctx.esperarComLimite = () => Promise.reject(new Error('Tempo de carregamento excedido.'));
  const g = await ctx.separarLogosHistorico([{ id: 'a', docConfigSnapshot: { logoBase64: logo } }]);
  assert.equal(g[0].docConfigSnapshot.logoBase64, logo);
});

/* 1.10.109: duas abas (ou dois aparelhos) na mesma conta. A segunda não sobrescreve o que a primeira gravou. */
function bancoAbas() {
  const tabelas = {}; let relogio = 0;
  const client = { from: (t) => {
    const rows = tabelas[t] || (tabelas[t] = []); let op = 'select', payload = null; const f = [];
    const b = {
      select: () => b, eq: (k, v) => { f.push([k, v]); return b; }, maybeSingle: () => b,
      upsert: (p) => { op = 'upsert'; payload = p; return b; }, insert: (p) => { op = 'insert'; payload = p; return b; }, update: (p) => { op = 'update'; payload = p; return b; },
      then: (ok, no) => Promise.resolve().then(() => {
        const casa = (r) => f.every(([k, v]) => r[k] === v);
        if (op === 'select') { const r = rows.find(casa); return { data: r ? { data: JSON.parse(JSON.stringify(r.data)), updated_at: r.updated_at } : null, error: null }; }
        const carimbo = 't' + (++relogio); /* o banco guarda o valor que chega; aqui um carimbo único por gravação */
        if (op === 'insert') { if (rows.some((r) => r.user_id === payload.user_id)) return { data: null, error: { code: '23505' } }; rows.push({ ...payload, updated_at: carimbo }); return { data: [{ updated_at: carimbo }], error: null }; }
        if (op === 'upsert') { const i = rows.findIndex((r) => r.user_id === payload.user_id); const n = { ...payload, updated_at: carimbo }; if (i >= 0) rows[i] = n; else rows.push(n); return { data: [{ updated_at: carimbo }], error: null }; }
        const m = rows.filter(casa); m.forEach((r) => Object.assign(r, payload, { updated_at: carimbo })); return { data: m.map(() => ({ updated_at: carimbo })), error: null };
      }).then(ok, no),
    };
    return b;
  } };
  return { tabelas, client };
}
function abaOrganization(banco) {
  const avisos = [];
  const ctx = vm.createContext({ console, JSON, Promise, Date, supabaseClient: banco.client, currentUser: { id: 'u1' }, esperarComLimite: (p) => p,
    document: { getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, addEventListener() {} }), body: { appendChild: () => avisos.push('conflito') } },
    toast: (m) => avisos.push(m), renderInicio: (m) => avisos.push('inicio:' + m), copiarDados: (x) => JSON.parse(JSON.stringify(x)), atualizarListaClientes() {}, setTimeout });
  vm.runInContext(html.slice(html.indexOf('var TABLE_FOR_KEY'), html.indexOf('/* Mantém a MESMA interface')), ctx);
  vm.runInContext(html.slice(html.indexOf('var versaoGravada'), html.indexOf('function docConfigPadrao(){')), ctx);
  vm.runInContext('var state={clients:[],profiles:[]};', ctx);
  return { ctx, avisos };
}
test('1.10.109: segunda aba não sobrescreve o que a primeira gravou; depois de recarregar grava normalmente', async () => {
  const banco = bancoAbas();
  const A = abaOrganization(banco), B = abaOrganization(banco);
  assert.equal(await A.ctx.storageGet('usinas:v2:clients'), null);
  assert.equal(await B.ctx.storageGet('usinas:v2:clients'), null);
  assert.equal(await A.ctx.storageSet('usinas:v2:clients', JSON.stringify([{ id: 'c1', nome: 'Cliente da aba A' }])), true);
  assert.equal(await B.ctx.storageSet('usinas:v2:clients', JSON.stringify([{ id: 'c2', nome: 'Cliente da aba B' }])), false, 'linha criada pela outra aba: conflito');
  assert.equal(B.avisos.filter((x) => x === 'conflito').length, 1);
  assert.equal(await A.ctx.storageSet('usinas:v2:clients', JSON.stringify([{ id: 'c1', nome: 'A de novo' }])), true, 'a mesma aba grava várias vezes');
  await B.ctx.storageGet('usinas:v2:clients'); /* recarregou */
  assert.equal(await B.ctx.storageSet('usinas:v2:clients', JSON.stringify([{ id: 'c1', nome: 'A de novo' }, { id: 'c2', nome: 'B' }])), true);
  assert.equal(await A.ctx.storageSet('usinas:v2:clients', JSON.stringify([])), false, 'agora é a aba A que está desatualizada');
  assert.deepEqual(banco.tabelas.clientes[0].data.map((c) => c.id), ['c1', 'c2'], 'nada da aba B foi apagado');
});
test('1.10.109: em conflito, salvarColecoesEstado desfaz só o que gravou e não regrava a coleção em conflito', async () => {
  const banco = bancoAbas();
  const A = abaOrganization(banco), B = abaOrganization(banco);
  for (const aba of [A, B]) { await aba.ctx.storageGet('usinas:v2:clients'); await aba.ctx.storageGet('usinas:v2:profiles'); }
  assert.equal(await A.ctx.storageSet('usinas:v2:profiles', JSON.stringify([{ id: 'p-A' }])), true);
  const ok = await B.ctx.salvarColecoesEstado([
    { campo: 'clients', chave: 'usinas:v2:clients', valor: [{ id: 'c-B' }] },
    { campo: 'profiles', chave: 'usinas:v2:profiles', valor: [{ id: 'p-B' }] },
  ]);
  assert.equal(ok, false);
  assert.deepEqual(banco.tabelas.perfis_faturamento[0].data, [{ id: 'p-A' }], 'perfil da aba A ficou');
  assert.deepEqual(banco.tabelas.clientes[0].data, [], 'clientes gravados por B foram desfeitos');
  assert.ok(!B.avisos.some((x) => String(x).startsWith('inicio:')), 'restauração confirmada');
  assert.ok(B.avisos.some((x) => /outra aba/.test(String(x))), 'revisão M2: mensagem fala da outra aba, não da conexão');
});

/* 1.10.114: lateral só com cidade/UF; fechamento no mês anterior; envio só à empresa conta como enviado; aba Faturas do mês. */
function trecho(ini, fim) { const i = html.indexOf(ini); assert.ok(i >= 0, ini); return html.slice(i, html.indexOf(fim, i)); }
test('1.10.114: cidade e estado saem do cadastro ou do fim do endereço da Equatorial', () => {
  const e = engine();
  vm.runInContext(trecho('function limparTextoExibicao(', '\n}\n') + '\n}', e);
  vm.runInContext(trecho('function localCliente(c)', 'function situacoesDoMes('), e);
  assert.equal(e.cidadeUfTexto({ local: 'RUA DAS FLORES, Q. 1, L. 2, SETOR CENTRAL, CEP: 74000000 SAO LUIS DE MONTES BELOS GO' }), 'Sao Luis de Montes Belos/GO');
  assert.equal(e.cidadeUfTexto({ local: 'Rua X, Residencial Y' }), '', 'sem CEP e cidade: não inventa local');
  assert.equal(e.cidadeUfTexto({ local: 'Rua X, CEP: 74000000 CIDADE ZZ' }), '', 'UF inexistente');
  assert.equal(e.cidadeUfTexto({ local: 'Rua X, CEP: 74000000 ANAPOLIS GO', cidade: 'Goiânia', uf: 'go' }), 'Goiânia/GO', 'o cadastro vale mais que o endereço');
});
test('1.10.114: fechamento abre no mês anterior e envio só para a empresa conta como enviado', () => {
  const e = engine();
  vm.runInContext(trecho('function mesAnteriorRef(', 'function situacoesDoMes(') + trecho('function situacoesDoMes(', 'var TEXTO_SITUACAO_MES'), e);
  const hoje = new Date(), ant = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
  e.state = { quotes: [] };
  assert.equal(e.mesFechamento(), e.MESES_PT[ant.getMonth()] + '/' + ant.getFullYear());
  e.state = { mesFechamento: 'Novembro/2026', quotes: [
    { clientId: 'a', referencia: 'Novembro/2026', envios: [{ em: 'x', para: '', empresa: 'emp@ex.com', soEmpresa: true }] },
    { clientId: 'b', referencia: 'Novembro/2026' }] };
  e.referenciaPeriodo = (r) => r === 'Novembro/2026' ? { ano: 2026, mes: 11 } : null;
  assert.deepEqual({ ...e.situacoesDoMes() }, { a: 'enviado', b: 'calculado' });
});
test('1.10.114: Faturas do mês — conferida só vale para a fatura como estava ao conferir', () => {
  const ctx = vm.createContext({ window: {}, console });
  vm.runInContext(fs.readFileSync(path.join(root, 'solar-organization/faturas-mes.js'), 'utf8'), ctx);
  const estado = { quotes: [] };
  const T = ctx.window.FaturasMesCriar({ state: estado, usuario: () => null, perfilDoDocumento: () => ({ chaveTotalFinal: 'valorFinal' }), mesmoMesReferencia: (a, b) => a === b })._teste;
  const q = { id: 'q1', clientId: 'a', referencia: 'Novembro/2026', createdAt: '2026-12-01T10:00:00Z', scope: { valorFinal: 100 } };
  assert.equal(T.situacao(q), 'conferir');
  q.conferencia = { por: 'Iogo', em: '2026-12-01T11:00:00Z', assinatura: T.assinatura(q) };
  assert.equal(T.situacao(q), 'conferida');
  q.updatedAt = '2026-12-02T09:00:00Z'; /* recalculada depois da conferência */
  assert.equal(T.situacao(q), 'conferir');
  q.conferencia.assinatura = T.assinatura(q);
  q.envios = [{ em: 'x', para: '', empresa: 'emp@ex.com' }];
  assert.equal(T.situacao(q), 'enviada');
  estado.quotes = [q, { id: 'q0', clientId: 'a', referencia: 'Novembro/2026', createdAt: '2026-11-30T10:00:00Z' }, { id: 'q2', clientId: 'b', referencia: 'Outubro/2026' }];
  assert.deepEqual(Object.keys(T.faturasDoMes('Novembro/2026')), ['a']);
  assert.equal(T.faturasDoMes('Novembro/2026').a.id, 'q1', 'a mais recente do mês');
});

test('1.10.116: fatura marcada como enviada por fora (WhatsApp ou em mãos) conta como enviada e pode ser desfeita', async () => {
  const e = engine();
  vm.runInContext(trecho('function mesAnteriorRef(', 'function situacoesDoMes(') + trecho('function situacoesDoMes(', 'var TEXTO_SITUACAO_MES'), e);
  e.state = { mesFechamento: 'Novembro/2026', quotes: [{ clientId: 'h', referencia: 'Novembro/2026', envios: [{ id: 'fora-1', em: 'x', fora: true, por: 'Iogo' }] }] };
  e.referenciaPeriodo = (r) => r === 'Novembro/2026' ? { ano: 2026, mes: 11 } : null;
  assert.deepEqual({ ...e.situacoesDoMes() }, { h: 'enviado' }, 'fechamento conta como enviado');
  const ctx = vm.createContext({ window: {}, console, document: { getElementById: () => null } });
  vm.runInContext(fs.readFileSync(path.join(root, 'solar-organization/faturas-mes.js'), 'utf8'), ctx);
  const estado = { quotes: [{ id: 'q1', clientId: 'h', referencia: 'Novembro/2026', envios: [{ em: 'antigo', para: '' }] }] };
  const toasts = [];
  const mod = ctx.window.FaturasMesCriar({ state: estado, usuario: () => null, perfilDoDocumento: () => null, mesmoMesReferencia: (a, b) => a === b,
    saveQuotes: async () => true, toast: (m) => toasts.push(m), renderTabs: () => {}, atualizarListaClientes: () => {}, handleConfirmClick: (el, f) => f() });
  assert.equal(mod._teste.situacao(estado.quotes[0]), 'conferir', 'registro sem destino não conta');
  mod.acao('fm-marcar-fora', { dataset: { id: 'q1' } }); await new Promise((r) => setTimeout(r, 0));
  assert.equal(mod._teste.situacao(estado.quotes[0]), 'enviada');
  assert.equal(estado.quotes[0].envios.length, 2, 'acrescenta, não apaga o que havia');
  mod.acao('fm-desmarcar-fora', { dataset: { id: 'q1' } }); await new Promise((r) => setTimeout(r, 0));
  assert.equal(mod._teste.situacao(estado.quotes[0]), 'conferir');
  assert.deepEqual(estado.quotes[0].envios, [{ em: 'antigo', para: '' }], 'desfazer só tira a marcação por fora');
  assert.match(fs.readFileSync(path.join(root, 'solar-organization/app.js'), 'utf8'), /if\(u\.fora\) return ' <span class="envio-historico"><strong>Enviada por fora/);
});
test('1.10.114 (revisão R1–R3): envio em lote não sai incompleto, não reenvia e não grava duas vezes', async () => {
  const ctx = vm.createContext({ window: {}, console });
  vm.runInContext(fs.readFileSync(path.join(root, 'solar-organization/faturas-mes.js'), 'utf8'), ctx);
  const q = { id: 'q1', clientId: 'a', referencia: 'Novembro/2026', createdAt: '2026-12-01T10:00:00Z', scope: { valorFinal: 100 }, conferencia: { por: 'Iogo', em: '2026-12-01T11:00:00Z' } };
  const estado = { quotes: [q], clients: [{ id: 'a', nome: 'Cliente A', email: 'a@ex.com' }], lastDraft: { id: 'tela' } };
  const enviados = [], gravacoes = [];
  let salvar = true, falharEq = false, draftsRecebidos = [];
  const A = { state: estado, usuario: () => null, perfilDoDocumento: () => ({ chaveTotalFinal: 'valorFinal' }), mesmoMesReferencia: (a, b) => a === b,
    emailValidoEnvio: (e) => /@/.test(e), emailEmpresaDoDocumento: () => 'emp@ex.com', configDoDocumento: () => ({ nomeEmpresa: 'IG Solar' }),
    fmtBRL: (v) => 'R$ ' + v, limparTextoExibicao: (x) => x, toast: () => {}, copiarDados: (x) => JSON.parse(JSON.stringify(x)),
    baixarPdf: async (modo, op) => { draftsRecebidos.push(op.draft.id); await new Promise((r) => setTimeout(r, 5)); return { blob: modo, nome: modo + '.pdf' }; },
    pdfEquatorialParaEnvio: async () => { if (falharEq) throw new Error('download falhou'); return { blob: 'eq', nome: 'eq.pdf' }; },
    anexoDe: async (b, n) => ({ nomeArquivo: n }), chamarEnvio: async (m) => { enviados.push(m.para); return 'id'; },
    saveQuotes: async (qs) => { gravacoes.push(qs); await new Promise((r) => setTimeout(r, 5)); return salvar; } };
  const T = ctx.window.FaturasMesCriar(A)._teste;
  /* R1: tem PDF da Equatorial guardado e o download falha: nada sai. */
  q.importacaoEquatorial = { pdfCaminho: 'x/y.pdf' }; falharEq = true;
  await assert.rejects(T.enviarUma(q), /download falhou/);
  assert.equal(enviados.length, 0, 'nenhum e-mail sem a conta da Equatorial');
  /* Lançamento manual (sem PDF guardado): segue sem o anexo. */
  delete q.importacaoEquatorial;
  await T.enviarUma(q);
  assert.deepEqual(enviados, ['a@ex.com', 'emp@ex.com']);
  /* R2: e-mail saiu mas o histórico não gravou: avisa (naoSalvou) para o lote parar. */
  salvar = false;
  const r = await T.enviarUma(q);
  assert.equal(r.naoSalvou, true);
  /* R3a: dois cliques seguidos gravam uma vez só. */
  salvar = true; gravacoes.length = 0;
  const [g1, g2] = await Promise.all([T.gravar('q1', (x) => x), T.gravar('q1', (x) => x)]);
  assert.deepEqual([g1, g2], [true, false]);
  assert.equal(gravacoes.length, 1);
  /* R3b: dois PDFs juntos usam cada um a sua fatura e não mexem no rascunho da tela. */
  draftsRecebidos = [];
  await Promise.all([T.pdfDe({ id: 'f1' }, 'cliente'), T.pdfDe({ id: 'f2' }, 'interno')]);
  assert.deepEqual(draftsRecebidos, ['f1', 'f2']);
  assert.equal(estado.lastDraft.id, 'tela');
  assert.match(html, /var draftFixo=opcoes && opcoes\.draft, d=draftFixo \|\| state\.lastDraft/);
});

test('1.10.115: faturas recebidas por e-mail ligam ao cliente pela UC e saem da lista depois de lançadas', () => {
  const ctx = vm.createContext({ window: {}, console });
  vm.runInContext(fs.readFileSync(path.join(root, 'solar-organization/faturas-mes.js'), 'utf8'), ctx);
  const estado = { quotes: [], clients: [{ id: 'a', nome: 'Cliente A', uc: '1.234.567.012-89' }, { id: 'b', nome: 'Arquivado', uc: '999999', arquivado: true }] };
  const T = ctx.window.FaturasMesCriar({ state: estado, usuario: () => null, perfilDoDocumento: () => ({}), mesmoMesReferencia: (a, b) => a === b })._teste;
  /* Formato real do assunto da Equatorial e do caminho da fatura guardada pelo robô (números inventados). */
  assert.equal(T.ucDaRecebida({ assunto: 'Fatura da Equatorial Energia em arquivo = UC 000123456701289 - 2/2' }), '123456701289');
  assert.equal(T.ucDaRecebida({ assunto: 'outro', arquivo: '123456701289/2026-11.pdf' }), '123456701289');
  T.definirRecebidas([
    { id: 1, nome: 'f1.pdf', uc: '123456701289', recebido_em: '2026-12-02T04:27:00Z' },
    { id: 2, nome: 'f2.pdf', uc: '555', recebido_em: '2026-12-02T04:27:00Z' },
    { id: 3, nome: 'f3.pdf', uc: '999999', recebido_em: '2026-12-02T04:27:00Z' }]);
  let p = T.pendentesRecebidas();
  assert.deepEqual(p.map((x) => [x.r.id, x.c ? x.c.id : null]), [[1, 'a'], [2, null], [3, null]], 'UC sem cliente ativo fica ignorada');
  estado.quotes = [{ id: 'q', clientId: 'a', createdAt: '2026-12-03T10:00:00Z', importacaoEquatorial: { arquivo: 'f1.pdf' } }];
  p = T.pendentesRecebidas();
  assert.deepEqual(p.map((x) => x.r.id), [2, 3], 'lançada sai da lista');
  /* R2: mesmo nome de arquivo numa fatura salva antes de esta chegar (a Equatorial pode repetir nomes) não esconde a nova. */
  estado.quotes = [{ id: 'q', clientId: 'a', createdAt: '2026-11-03T10:00:00Z', importacaoEquatorial: { arquivo: 'f1.pdf', leituraFim: '2026-10-26' } }];
  assert.deepEqual(T.pendentesRecebidas().map((x) => x.r.id), [1, 2, 3], 'nome repetido de outro mês não conta');
  /* Lançada à mão com outro arquivo: a leitura de 26/11 e o e-mail de 02/12 são a mesma conta; a leitura de 26/10 não. */
  estado.quotes = [{ id: 'q', clientId: 'a', importacaoEquatorial: { arquivo: '2026 10 A.pdf', leituraFim: '2026-10-26' } }];
  assert.deepEqual(T.pendentesRecebidas().map((x) => x.r.id), [1, 2, 3], 'conta do mês anterior não esconde a nova');
  estado.quotes.push({ id: 'q2', clientId: 'a', importacaoEquatorial: { arquivo: '2026 11 A.pdf', leituraFim: '2026-11-26' } });
  assert.deepEqual(T.pendentesRecebidas().map((x) => x.r.id), [2, 3], 'lançada à mão também sai da lista');
  /* R1: fatura de UC cadastrada o robô guarda em monit_faturas (arquivo <uc>/<AAAA-MM>.pdf e leitura atual). */
  const f = T.daFatura({ id: 9, uc: '123456701289', leitura: '2026-12-24', arquivo: '123456701289/2026-12.pdf', enviada_em: '2026-12-28T10:00:00Z' });
  assert.deepEqual([f.id, f.uc, f.leitura, f.nome], ['f9', '123456701289', '2026-12-24', 'equatorial-123456701289-2026-12.pdf']);
  assert.equal(T.doRecebido({ id: 2, assunto: 'Fatura ... = UC 000555000001 - 2/2', arquivo: 'entrada/x.pdf', recebido_em: 'x' }).uc, '555000001');
  T.definirRecebidas([f]);
  assert.deepEqual(T.pendentesRecebidas().map((x) => [x.r.id, x.c && x.c.id]), [['f9', 'a']], 'aparece ligada ao cliente');
  estado.quotes.push({ id: 'q3', clientId: 'a', importacaoEquatorial: { arquivo: 'outro.pdf', leituraFim: '2026-12-24' } });
  assert.deepEqual(T.pendentesRecebidas(), [], 'com a mesma leitura atual já está lançada');
});

test('1.10.115: geração do GD2 soma do dia seguinte à leitura anterior até a leitura atual (mesmos dias da fatura)', () => {
  const codigo = trecho('function diaIso(', 'async function lerGeracaoMonit(');
  const f = new Function(codigo + '; return { periodoGeracao, mesesFaltando, mesesBuscaveis };')();
  /* Revisão R3: os mesmos limites do banco (1–2 meses, últimos 13 meses). Agora = 28/12/2026. */
  const agora = Date.parse('2026-12-28T15:00:00Z');
  assert.equal(f.mesesBuscaveis(['2026-11', '2026-12'], agora), true);
  assert.equal(f.mesesBuscaveis(['2026-01', '2026-02', '2026-03'], agora), false, '3 meses');
  assert.equal(f.mesesBuscaveis(['2025-10'], agora), false, 'mais de 13 meses');
  assert.equal(f.mesesBuscaveis(['2027-01'], agora), false, 'mês futuro');
  /* Datas de leitura reais das faturas do Aurélio: 30, 33 e 29 dias, como a Equatorial mostra. */
  const p1 = f.periodoGeracao({ leituraInicio: '2026-08-24', leituraFim: '2026-09-23' });
  assert.deepEqual([p1.de, p1.ate, p1.dias.length], ['2026-08-25', '2026-09-23', 30]);
  assert.equal(f.periodoGeracao({ leituraInicio: '2026-09-23', leituraFim: '2026-10-26' }).dias.length, 33);
  assert.equal(f.periodoGeracao({ leituraInicio: '2026-10-26', leituraFim: '2026-11-24' }).dias.length, 29);
  assert.deepEqual(f.mesesFaltando(['2026-11-25', '2026-11-30', '2026-12-17']), ['2026-11', '2026-12']);
  assert.equal(f.periodoGeracao({ leituraInicio: '2026-11-24', leituraFim: '2026-11-24' }), null, 'período vazio');
  assert.equal(f.periodoGeracao({ leituraInicio: '24/11/2026', leituraFim: '2026-12-24' }), null, 'data fora do formato');
  assert.match(html, /if\(gen\.value\.trim\(\) && !forcar\)return;/, 'nunca troca um valor já digitado');
  assert.match(html, /case 'gd2-buscar-geracao': handleConfirmClick\(/, 'gastar consulta da API só depois de confirmar');
  assert.match(html, /monit_mes_pode_buscar/, 'só oferece mês que ainda vale buscar (economia de consultas)');
  assert.match(html, /if\(Number\(p\.data\)===0\)return statusGeracaoAuto\(/, 'banco recusou repetir: não insiste');
});

test('1.10.114: app.js entrega ao módulo Faturas do mês todas as funções que ele usa (app.js é uma função fechada)', () => {
  const modulo = fs.readFileSync(path.join(root, 'solar-organization/faturas-mes.js'), 'utf8');
  const pedidas = [...modulo.match(/var state = A\.state;\n  var ([\s\S]*?);\n/)[1].matchAll(/(\w+) = A\.\w+/g)].map((m) => m[1]);
  const entrega = html.slice(html.indexOf('var FaturasMes = window.FaturasMesCriar'), html.indexOf('/* ============================================================\n   INIT'));
  for (const n of pedidas) {
    assert.match(entrega, new RegExp('\\b' + n + ':' + n + '\\b'), 'falta entregar ' + n);
    assert.match(html, new RegExp('function ' + n + '\\('), n + ' existe no app.js');
  }
  const ordem = fs.readFileSync(path.join(root, 'solar-organization/index.html'), 'utf8');
  assert.ok(ordem.indexOf('faturas-mes.js') < ordem.indexOf('src="app.js'), 'faturas-mes.js carrega antes do app.js');
});
