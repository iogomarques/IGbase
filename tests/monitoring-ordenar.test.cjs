/* 1.10.117: ordenar a lista de situação do Solar Monitoring por Nome e por Desde (pedido do Iogo, 19/12/2026). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'solar-monitoring', 'app.js'), 'utf8');
const ini = app.indexOf('  const porPrioridade'), fim = app.indexOf('  function cabecalho(');
const { ORDENS_SIT: ORDENS, COLUNAS, proximaOrdem, SENTIDO } = new Function('tipo', app.slice(ini, fim) + '; return { ORDENS_SIT, COLUNAS, proximaOrdem, SENTIDO };')((u) => u.problema?.tipo ?? 'ok');
const falha = (peso) => ({ tipo: 'falha', peso, titulo: 'Alarme' }), rede = { tipo: 'rede', peso: 4, titulo: 'Sem internet' }, semDados = { tipo: 'rede', peso: 3.5, titulo: 'Fabricante não informou a situação' };
const usinas = [
  { nome: 'Bruno', problema: falha(5), ha: 10, perda: 5 },
  { nome: 'Ana', problema: null, ha: null, perda: null },
  { nome: 'Carla', problema: falha(3), ha: 2, perda: 9 },
  { nome: 'Davi', problema: rede, ha: 1, perda: null },
  { nome: 'Eva', problema: rede, ha: 30, perda: null },
  { nome: 'Fábio', problema: semDados, ha: 90, perda: null },
  { nome: 'Gil', problema: falha(5), ha: null, perda: 0 },
  { nome: 'Hugo', problema: null, zerada: { leituras: 3 }, ha: null, perda: null }];
const nomes = (chave) => [...usinas].sort(ORDENS[chave][1]).map((u) => u.nome).join(' ');
test('Gravidade (padrão): falhas graves, sem internet, sem dados, falha leve, zeradas e normais', () => {
  assert.equal(ORDENS.prioridade[0], 'Gravidade (padrão)');
  assert.equal(nomes('prioridade'), 'Bruno Gil Eva Davi Fábio Carla Hugo Ana');
});
test('Sem internet primeiro: antes de "sem dados", e a mais antiga na frente', () => {
  assert.equal(nomes('rede'), 'Eva Davi Fábio Bruno Gil Carla Hugo Ana');
});
test('Com falha primeiro: por gravidade; depois sem internet e normais', () => {
  assert.equal(nomes('falha'), 'Bruno Gil Carla Eva Davi Fábio Hugo Ana');
});
test('Maior perda: zero vale como número e quem não tem perda calculada vai para o fim', () => {
  assert.equal(nomes('perda'), 'Carla Bruno Gil Eva Davi Fábio Hugo Ana');
});
test('Desde: mais recente ou mais antiga; sem data e sem falha vão para o fim', () => {
  assert.equal(nomes('desde'), 'Davi Carla Bruno Eva Fábio Gil Ana Hugo');
  assert.equal(nomes('desde-antiga'), 'Fábio Eva Bruno Carla Davi Gil Ana Hugo');
});
test('Nome em ordem alfabética e invertida', () => {
  assert.equal(nomes('nome'), 'Ana Bruno Carla Davi Eva Fábio Gil Hugo');
  assert.equal(nomes('nome-za'), 'Hugo Gil Fábio Eva Davi Carla Bruno Ana');
});
test('o cabeçalho tem 4 colunas que ordenam, e o último clique volta ao padrão', () => {
  for (const c of ["'nome', 'Usina'", "'situacao', 'Situação'", "'desde', 'Desde'", "'perda', 'Perda estimada', 'dir'"]) assert.ok(app.includes('${cabecalho(' + c + ')}'), c);
  const ciclo = (coluna, n) => { let o = 'prioridade'; return Array.from({ length: n }, () => (o = proximaOrdem(coluna, o))).join(' '); };
  assert.equal(ciclo('nome', 3), 'nome nome-za prioridade');
  assert.equal(ciclo('situacao', 3), 'rede falha prioridade');
  assert.equal(ciclo('desde', 3), 'desde desde-antiga prioridade');
  assert.equal(ciclo('perda', 2), 'perda prioridade');
  assert.equal(proximaOrdem('perda', 'nome-za'), 'perda', 'trocar de coluna começa pela primeira ordem dela');
});
test('caixa e cabeçalho usam as mesmas ordens; a caixa aparece também no computador', () => {
  assert.deepEqual(['prioridade', ...Object.values(COLUNAS).flat()].sort(), Object.keys(ORDENS).sort());
  assert.deepEqual(Object.keys(SENTIDO).sort(), Object.keys(ORDENS).sort());
  assert.match(app, /k === tela\.ordemSit \? ' selected'/);
  const css = fs.readFileSync(path.join(__dirname, '..', 'solar-monitoring', 'styles.css'), 'utf8');
  assert.doesNotMatch(css, /ordenar-sit\{display:none/);
});
