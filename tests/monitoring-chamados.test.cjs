/* 1.10.118: chamados de garantia no Solar Monitoring. Dados fictícios. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../solar-monitoring/dados.js');
const app = fs.readFileSync(path.join(__dirname, '..', 'solar-monitoring', 'app.js'), 'utf8');

const AGORA = new Date('2026-12-29T15:00:00-03:00');
const usina = (id, situacao = 'normal', extra = {}) => ({ id, fonte: 'apsystems', codigo: `C${id}`, nome: `Usina ${id}`, cidade: 'GOIANIA', potencia_kw: '10', ecus: [], situacao, situacao_desde: '2026-12-20T10:00:00Z', ...extra });
const chamado = (id, usina_id, extra = {}) => ({ id, usina_id, origem: 'ecori', numero: `LR-10000${id}`, painel: 'Logística Reversa', status: 'Novo Logística Reversa', aberto: true, assunto: null, resumo: null,
  aberto_em: '2026-12-01T12:00:00Z', atualizado_em: `2026-12-2${id}T12:00:00Z`, atualizado_por: 'e-mail', ...extra });
const montar = (chamados, usinas = [usina(1, 'alarme'), usina(2, 'alarme'), usina(3)]) => M.montar({ usinas, geracao: [], alertas: [], mudancas: [], execucoes: [], chamados }, AGORA);

// Partes da tela que são só texto: tiradas de app.js pelos marcadores
function tela(dados, vincular = false) {
  const parte = (de, ate) => { const i = app.indexOf(de), f = app.indexOf(ate, i); assert.ok(i >= 0 && f > i, de); return app.slice(i, f); };
  const codigo = [parte('  const esc =', '  const icone'), parte('  const dm =', '  let dados = null'), parte('  const GRUPOS =', '  const haTexto'), parte('  function quando(', '  function visiveis'), parte('  const ORIGENS =', '  async function gravarChamado')].join('\n');
  return new Function('M', 'FABRICANTES', 'dados', `${codigo}\n tela.vincular = ${vincular}; return { GRUPOS, LINHAS_FILTRO, explicarFiltro, seloChamado, quadroVincular, chamadosDaFicha };`)(M, M.FABRICANTES, dados);
}

test('liga cada chamado aberto à usina; sem usina ou com usina que sumiu vai para a fila', () => {
  const d = montar([chamado(1, 1), chamado(2, 1), chamado(3, null), chamado(4, 99), chamado(5, 2, { aberto: false })]);
  assert.deepEqual(d.usinas.map((u) => u.chamados.map((c) => c.id)), [[2, 1], [], []], 'o mais novo primeiro');
  assert.deepEqual(d.chamadosSemUsina.map((c) => c.id), [4, 3]);
  M.ligarChamados(d, [chamado(3, 3)]); // vinculado pela tela
  assert.equal(d.usinas[2].chamados.length, 1);
  assert.equal(d.chamadosSemUsina.length, 0);
});

test('1.10.119: os botões fecham a conta e a frase explica a lista', () => {
  const d = montar([chamado(1, 1), chamado(2, 3), chamado(4, 3)], [usina(1, 'alarme'), usina(2, 'alarme'), usina(3), usina(4), usina(5, 'sem_rede'), usina(6, 'sem_dados')]);
  const { GRUPOS, LINHAS_FILTRO, explicarFiltro } = tela(d);
  const ids = (g) => d.usinas.filter(GRUPOS[g][1]).map((u) => u.id);
  const q = (g) => ids(g).length;
  assert.deepEqual(ids('semchamado'), [2, 5, 6]);
  assert.deepEqual(ids('probchamado'), [1]);
  assert.deepEqual(ids('okchamado'), [3], 'usina com dois chamados conta uma vez');
  assert.equal(q('todas'), q('ok') + q('atencao'));
  assert.equal(q('atencao'), q('falha') + q('rede'));
  assert.equal(q('atencao'), q('semchamado') + q('probchamado'));
  assert.deepEqual(LINHAS_FILTRO.flatMap(([, g]) => g).sort(), Object.keys(GRUPOS).sort(), 'todo filtro tem botão');
  assert.equal(explicarFiltro('atencao', d.usinas, true), '4 usinas com problema: 2 com falha e 2 sem internet. Dessas, 3 sem chamado e 1 com chamado aberto.');
  assert.equal(explicarFiltro('atencao', d.usinas, false), '4 usinas com problema: 2 com falha e 2 sem internet.');
  for (const g of Object.keys(GRUPOS)) for (const lista of [d.usinas, []]) assert.match(explicarFiltro(g, lista, true), /\d.*\.$/);
});

test('selo: número como no portal, status e aviso de que normalizou', () => {
  const d = montar([chamado(1, 1), chamado(2, 3)]);
  const { seloChamado, chamadosDaFicha } = tela(d);
  assert.match(seloChamado(d.usinas[0]), /Chamado #100001 · Novo Logística Reversa</);
  assert.equal(seloChamado(d.usinas[1]), '');
  assert.match(seloChamado(d.usinas[2]), /normalizou">Normalizou · chamado aberto</);
  assert.match(chamadosDaFicha(d.usinas[2]), /Esta usina voltou ao normal\. Confira se o chamado já pode ser encerrado\./);
  assert.doesNotMatch(chamadosDaFicha(d.usinas[0]), /voltou ao normal/);
  assert.match(chamadosDaFicha(d.usinas[0]), /href="https:\/\/chat\.mousemate\.app\/ecori-chamados" target="_blank" rel="noopener noreferrer"/);
  assert.equal(M.rotuloChamado({ origem: 'solaredge', numero: 'CASE-1234567' }), 'Chamado #CASE-1234567');
  assert.equal(M.rotuloChamado({ origem: 'interno', numero: null }), 'Chamado interno');
});

test('sem chamados, nada novo aparece; sem a tabela, nem o registro', () => {
  const vazio = montar([]);
  assert.equal(tela(vazio, true).quadroVincular(), '');
  assert.match(tela(vazio).chamadosDaFicha(vazio.usinas[0]), /Nenhum chamado aberto/);
  assert.match(app, /filter\(\(\[, chaves\]\) => comChamados \|\| !chaves\.some\(doChamado\)\)/);
  const antigo = montar(undefined);
  assert.deepEqual(antigo.usinas[0].chamados, []);
  assert.equal(tela(antigo).chamadosDaFicha(antigo.usinas[0]), '');
});

test('texto vindo de e-mail nunca vira HTML', () => {
  const mau = '"><img src=x onerror=alert(1)>';
  const campos = { numero: mau, status: mau, painel: mau, assunto: mau, resumo: mau, atualizado_por: mau, ecu: mau, serial: mau };
  const d = montar([chamado(1, 1, campos), chamado(2, null, campos), chamado(3, 1, { ...campos, resumo: null })]);
  const t = tela(d, true);
  for (const html of [t.seloChamado(d.usinas[0]), t.chamadosDaFicha(d.usinas[0]), t.quadroVincular()]) {
    assert.ok(html.length > 50);
    assert.ok(!html.includes('<img') && !html.includes(mau));
  }
});

test('carregar: sem a tabela dos chamados o painel abre; outro erro aparece', async () => {
  const banco = (erro) => ({ from: (t) => {
    const r = t === 'monit_chamados' ? { data: null, error: erro } : { data: t === 'monit_usinas' ? [usina(1)] : [], error: null, count: 0 };
    const p = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok) => ok(r) : () => p) });
    return p;
  } });
  assert.equal((await M.carregar(banco({ code: 'PGRST205', message: 'x' }), AGORA)).chamadosLigado, false);
  assert.equal((await M.carregar(banco(null), AGORA)).usinas.length, 1);
  await assert.rejects(M.carregar(banco({ code: '500', message: 'fora do ar' }), AGORA), /fora do ar/);
});

test('1.10.120: status em lista guarda o que veio do portal, e o número pode ser corrigido', () => {
  const d = montar([chamado(1, 1, { status: 'Emissão de Nota de Entrada' }), chamado(2, 2, { status: 'Em Atendimento', numero: null })]);
  const { chamadosDaFicha } = tela(d);
  const [fora, dentro] = d.usinas.map(chamadosDaFicha);
  assert.match(fora, /<option selected>Emissão de Nota de Entrada<\/option><option>Aberto<\/option>/);
  assert.equal(fora.match(/Emissão de Nota de Entrada<\/option>/g).length, 1, 'só no chamado dele');
  assert.match(dentro, /<option>Aberto<\/option><option selected>Em Atendimento<\/option>/);
  assert.match(fora, /<option value="__outro__">Outro status…<\/option>/);
  assert.match(fora, /data-outro hidden>.*name="outro"[^>]* required disabled/);
  assert.match(fora, /name="numero"[^>]*value="LR-100001" required/);
  assert.match(dentro, /name="numero"[^>]*value="">/);
  assert.equal(fora.match(/data-cancelar/g).length, 2, 'Atualizar e Registrar têm Cancelar');
  assert.doesNotMatch(app, /datalist/);
  assert.match(app, /mudou\(chamado\.elements\.numero\) \? \{ p_numero: v\.numero \}/);
});

test('1.10.120: a ficha só fecha ou troca de usina pelos botões e sem perder o que foi digitado', () => {
  assert.doesNotMatch(app, /e\.target\.id === 'ficha'/);
  assert.doesNotMatch(app, /data-fechar autofocus/);
  assert.match(app, /perto\('\[data-fechar\]'\)\) \{ if \(podeSairDaFicha\(\)\) \$\('#ficha'\)\.close\(\); \}/);
  assert.match(app, /perto\('\[data-vai\]'\)\) \{\s+if \(!podeSairDaFicha\(\)\) return;/);
  assert.equal(app.match(/redesenharFicha\((?:naFicha|u\.id), form\)/g).length, 2, 'salvar uma parte guarda o rascunho das outras');
});

test('1.10.120: só conta como alterado o que está diferente do que foi carregado', () => {
  const i = app.indexOf('  const linhasIguais'), f = app.indexOf('  const chaveForm', i);
  const { mudou, digitados } = new Function(`${app.slice(i, f)}; return { mudou, digitados };`)();
  assert.equal(mudou({ value: 'a\nb', defaultValue: 'a\r\nb' }), false, 'quebra de linha do Windows não é alteração');
  assert.equal(mudou({ value: 'ab ', defaultValue: 'ab' }), true);
  const opcoes = (marcada) => ({ name: 'status', options: [0, 1].map((k) => ({ selected: k === marcada, defaultSelected: k === 0 })) });
  assert.equal(mudou(opcoes(0)), false);
  assert.equal(digitados({ elements: [opcoes(1), { name: '', value: 'x', defaultValue: '' }] }).length, 1, 'botões não contam');
});

test('1.10.122: a ficha leva ao Solar Replacement, sem perder o que foi digitado', () => {
  const d = montar([chamado(1, 1), chamado(2, 1)]);
  const { chamadosDaFicha } = tela(d);
  const html = chamadosDaFicha(d.usinas[0]);
  for (const id of [1, 2]) assert.ok(html.includes(`<a class="botao" href="/solar-replacement/#chamado-${id}">Abrir no Replacement</a>`));
  for (const u of d.usinas.slice(0, 2)) assert.ok(chamadosDaFicha(u).includes(`<a href="/solar-replacement/#nova-usina-${u.id}">Abrir garantia/troca no Replacement</a>`));
  assert.match(app, /a\[data-ig-href\^="\/solar-replacement\/"\]'\)\) \{ if \(!e\.ctrlKey && !e\.metaKey && !e\.shiftKey && !podeSairDaFicha\(\)\) e\.preventDefault\(\); \}/);
});
