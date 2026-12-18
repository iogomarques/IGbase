'use strict';
/* 1.10.102: pasta comum das faturas da Equatorial (shared/faturas-equatorial.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../shared/faturas-equatorial.js');
const U = '11111111-2222-3333-4444-555555555555';
function dbFalso(arquivos = {}, rpc = {}) {
  const enviados = [], apagados = [];
  return { enviados, apagados,
    storage: { from: (balde) => ({
      list: async (pasta, { search }) => ({ data: Object.keys(arquivos).filter((k) => k === balde + ':' + pasta + '/' + search).map(() => ({ name: search })), error: null }),
      upload: async (cam, arq) => { enviados.push(balde + ':' + cam); arquivos[balde + ':' + cam] = arq; return { error: null }; },
      remove: async (nomes) => { apagados.push(...nomes); return { error: null }; },
      createSignedUrl: async (cam) => arquivos[balde + ':' + cam] ? { data: { signedUrl: 'https://x/' + balde + '/' + cam }, error: null } : { data: null, error: { message: 'Object not found' } },
    }) },
    rpc: async (nome) => rpc[nome] || { data: null, error: { message: 'sem' } } };
}
test('UC e mês viram a mesma chave do Monitoring (<UC só dígitos>/<AAAA-MM>.pdf)', () => {
  assert.equal(F.uc('4.032.168.012-06'), '403216801206');
  assert.equal(F.mes('NOV/2026'), '2026-11'); assert.equal(F.mes('Novembro/2026'), '2026-11'); assert.equal(F.mes('Março/2026'), '2026-03');
  assert.equal(F.mes('2026-02'), '2026-02'); assert.equal(F.mes('13/2026'), null);
  assert.equal(F.caminho(U, '4.032.168.012-06', 'DEZ/2026'), U + '/403216801206/2026-12.pdf');
  assert.equal(F.caminho(U, '', 'DEZ/2026'), null);
});
test('guarda uma vez só: a segunda vez, ou se o Monitoring já tem, não envia de novo', async () => {
  const db = dbFalso(), pdf = { size: 900000 };
  const a = await F.guardar(db, U, { uc: '4032168', referencia: 'NOV/2026', arquivo: pdf });
  assert.deepEqual([a.ok, a.jaTinha, a.balde], [true, false, 'faturas-equatorial']);
  const b = await F.guardar(db, U, { uc: '4032168', referencia: 'Novembro/2026', arquivo: pdf });
  assert.deepEqual([b.ok, b.jaTinha], [true, true]); assert.equal(db.enviados.length, 1);
  const db2 = dbFalso({ 'monit-faturas:4032168/2026-10.pdf': {} });
  const c = await F.guardar(db2, U, { uc: '4032168', referencia: 'OUT/2026', arquivo: pdf });
  assert.deepEqual([c.ok, c.jaTinha, c.balde, c.caminho], [true, true, 'monit-faturas', '4032168/2026-10.pdf']); assert.equal(db2.enviados.length, 0);
});
test('sem UC/mês, sem arquivo ou PDF grande demais: não guarda e não quebra', async () => {
  const db = dbFalso();
  assert.equal((await F.guardar(db, U, { uc: '', referencia: 'NOV/2026', arquivo: { size: 1 } })).ok, false);
  assert.equal((await F.guardar(db, U, { uc: '4032168', referencia: 'NOV/2026', arquivo: null })).ok, false);
  assert.equal((await F.guardar(db, U, { uc: '4032168', referencia: 'NOV/2026', arquivo: { size: 16 * 1024 * 1024 } })).ok, false);
  assert.equal(db.enviados.length, 0);
});
test('link: caminho guardado, depois a pasta comum, depois a do Monitoring', async () => {
  const db = dbFalso({ 'monit-faturas:4032168/2026-09.pdf': {} });
  assert.equal(await F.link(db, U, { uc: '4032168', referencia: 'SET/2026' }), 'https://x/monit-faturas/4032168/2026-09.pdf');
  assert.equal(await F.link(db, U, { uc: '4032168', referencia: 'AGO/2026' }), null);
});
test('manutenção: apaga as de mais de 3 anos e avisa a partir de 80% do espaço', async () => {
  const mem = {}; global.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const db = dbFalso({}, { igbase_faturas_antigas: { data: [U + '/4032168/2022-01.pdf'], error: null }, igbase_uso_arquivos: { data: 0.85 * F.LIMITE_BYTES, error: null } });
  const avisos = []; await F.manutencao(db, U, (t) => avisos.push(t));
  assert.deepEqual(db.apagados, [U + '/4032168/2022-01.pdf']); assert.equal(avisos.length, 1); assert.match(avisos[0], /85%/);
  await F.manutencao(db, U, (t) => avisos.push(t)); assert.equal(db.apagados.length, 1); assert.equal(avisos.length, 1); // no mesmo dia, não repete
  delete global.localStorage;
});
test('revisão R1: UC sem zeros à esquerda, igual ao Monitoring e ao Distribution', () => {
  assert.equal(F.uc('0403216801206'), '403216801206');
  assert.equal(F.caminho(U, '00.403.216.801.206', 'NOV/2026'), U + '/403216801206/2026-11.pdf');
  assert.equal(F.uc('0000'), null);
});
test('revisão M2: erro ao apagar as antigas não marca a limpeza como feita', async () => {
  const mem = {}; global.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const db = dbFalso({}, { igbase_faturas_antigas: { data: [U + '/4032168/2022-01.pdf'], error: null } });
  let chamadas = 0; const from = db.storage.from; db.storage.from = (b) => ({ ...from(b), remove: async () => { chamadas++; return { error: { message: 'falhou' } }; } });
  await F.manutencao(db, U); await F.manutencao(db, U);
  assert.equal(chamadas, 2); // tentou de novo
  delete global.localStorage;
});
