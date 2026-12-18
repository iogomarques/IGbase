'use strict';
/* 1.10.101: histórico padrão (shared/historico.js) usado por Distribution, Budget, Replacement e Monitoring. */
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../shared/historico.js');

const itens = [
  { id: 'a', clienteId: 'c1', clienteNome: 'Bruno', referencia: 'OUT/2026', salvoEm: '2026-10-20T10:00:00Z', tipo: 'andamento', busca: ['UC 123'] },
  { id: 'b', clienteId: 'c1', clienteNome: 'Bruno', referencia: 'NOV/2026', salvoEm: '2026-11-05T10:00:00Z', tipo: 'concluido' },
  { id: 'c', clienteId: 'c2', clienteNome: 'Ana', referencia: '2026-09-01', salvoEm: '2026-12-01T10:00:00Z', tipo: 'andamento' },
  { id: 'd', clienteId: 'c1', clienteNome: 'Bruno', referencia: 'NOV/2026', salvoEm: '2026-11-20T10:00:00Z', tipo: 'concluido' },
];
const ids = (l) => l.map((x) => x.id).join(',');

test('referência em NOV/2026, 11/2026 e 2026-11-01 vira o mesmo mês', () => {
  assert.equal(H.refNum('NOV/2026'), 202611);
  assert.equal(H.refNum('11/2026'), 202611);
  assert.equal(H.refNum('2026-11-01'), 202611);
  assert.equal(H.refNum(''), null);
  assert.equal(H.refTexto('2026-09'), 'SET/2026');
});

test('cliente selecionado ou todos; mais recente pelo mês de referência (mesmo mês: o salvo por último primeiro)', () => {
  const cfg = { itens, cliente: { id: 'c1', nome: 'Bruno' } };
  assert.equal(ids(H.filtrar(cfg)), 'd,b,a');
  assert.equal(ids(H.filtrar(cfg, { escopo: 'todos' })), 'd,b,a,c');
  assert.equal(ids(H.filtrar({ itens, cliente: null })), 'd,b,a,c');
  assert.equal(ids(H.filtrar(cfg, { escopo: 'todos', ordem: 'antigos' })), 'c,a,b,d');
  assert.equal(ids(H.filtrar(cfg, { escopo: 'todos', ordem: 'cliente-az' })), 'c,d,b,a');
  assert.equal(ids(H.filtrar(cfg, { escopo: 'todos', baseData: 'salvamento' })), 'c,d,b,a');
});

test('busca, tipo, ano, período e referência; erro de período não lista nada', () => {
  const cfg = { itens, cliente: null };
  assert.equal(ids(H.filtrar(cfg, { busca: 'ana' })), 'c');
  assert.equal(ids(H.filtrar(cfg, { busca: 'uc 123' })), 'a');
  assert.equal(ids(H.filtrar(cfg, { tipo: 'concluido' })), 'd,b');
  assert.equal(ids(H.filtrar(cfg, { de: '2026-10-15', ate: '2026-10-31' })), 'a');
  assert.equal(ids(H.filtrar(cfg, { ref: 'nov/2026' })), 'd,b');
  assert.equal(ids(H.filtrar(cfg, { ano: '2026', baseData: 'salvamento', de: '2026-12-01' })), 'c');
  assert.equal(H.filtrar(cfg, { de: '2026-12-01', ate: '2026-01-01' }).length, 0);
  assert.equal(H.filtrar(cfg, { ano: '26' }).length, 0);
});

test('revisão M3/M2: "mais antigo" com data de salvamento ordena pelo salvamento; limpar existe',()=>{
 const cfg={itens:[{id:'a',referencia:'2026-01',salvoEm:'2026-12-10'},{id:'b',referencia:'2026-11',salvoEm:'2026-12-01'}]};
 assert.deepEqual(H.filtrar(cfg,{ordem:'antigos',baseData:'salvamento'}).map(i=>i.id),['b','a']);
 assert.deepEqual(H.filtrar(cfg,{ordem:'antigos'}).map(i=>i.id),['a','b']);
 assert.equal(typeof H.limpar,'function');});
