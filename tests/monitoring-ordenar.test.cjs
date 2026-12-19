/* 1.10.117: ordenar a lista de situação do Solar Monitoring por Nome e por Desde (pedido do Iogo, 19/12/2026). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'solar-monitoring', 'app.js'), 'utf8');
const ini = app.indexOf('  const porPrioridade'), fim = app.indexOf('  function cabecalho(');
const ORDENS = new Function(app.slice(ini, fim) + '; return ORDENS_SIT;')();
const usinas = [
  { nome: 'Bruno', problema: { peso: 2 }, ha: 10, perda: 5 },
  { nome: 'Ana', problema: null, ha: null, perda: null },
  { nome: 'Carla', problema: { peso: 1 }, ha: 2, perda: 1 },
  { nome: 'Davi', problema: { peso: 1 }, ha: null, perda: null }];
const nomes = (chave) => [...usinas].sort(ORDENS[chave][1]).map((u) => u.nome);
test('Desde: mais recente primeiro; sem data e sem falha vão para o fim', () => {
  assert.deepEqual(nomes('desde'), ['Carla', 'Bruno', 'Davi', 'Ana']);
  assert.deepEqual(nomes('desde-antiga'), ['Bruno', 'Carla', 'Davi', 'Ana']);
});
test('Nome em ordem alfabética e invertida; o padrão continua por prioridade', () => {
  assert.deepEqual(nomes('nome'), ['Ana', 'Bruno', 'Carla', 'Davi']);
  assert.deepEqual(nomes('nome-za'), ['Davi', 'Carla', 'Bruno', 'Ana']);
  assert.deepEqual(nomes('prioridade'), ['Bruno', 'Carla', 'Davi', 'Ana']);
});
test('o cabeçalho tem botões de ordenar em Usina e Desde', () => {
  assert.match(app, /\$\{cabecalho\('nome', 'Usina'\)\}<th>Situação<\/th>\$\{cabecalho\('desde', 'Desde'\)\}/);
  assert.match(app, /if \(perto\('\[data-ordenar\]'\)\)/);
  assert.match(app, /tela\.ordemSit === inverso \? 'prioridade' : chave/, 'revisão M1: 3º clique volta ao padrão');
});
