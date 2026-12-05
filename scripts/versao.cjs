#!/usr/bin/env node
/* Troca a versão do IG Base em todos os arquivos do site de uma vez.
 *
 *   node scripts/versao.cjs            -> mostra a versão atual e a próxima
 *   node scripts/versao.cjs 1.10.71    -> troca para 1.10.71
 *   node scripts/versao.cjs proxima    -> soma 1 no último número
 *
 * Troca só os lugares que marcam a versão atual: shared/version.js, cache "?v=",
 * rodapés "vX.Y.Z<", fallbacks 'X.Y.Z' e 'X.Y.Z-AAAA-MM-DD'. Não mexe nas
 * novidades ("X.Y.Z: ...") nem em comentários de versões antigas: a linha de
 * novidade da nova versão continua sendo escrita à mão (index.html e
 * solar-organization/index.html). Depois rode: node scripts/checar.cjs
 */
'use strict';
const fs = require('fs');
const path = require('path');
const raiz = path.resolve(__dirname, '..');
const arquivoVersao = path.join(raiz, 'shared', 'version.js');
const PASTAS_FORA = new Set(['.git', 'node_modules', 'tests', 'docs', 'scripts', 'supabase']);

function versaoAtual() {
  const m = fs.readFileSync(arquivoVersao, 'utf8').match(/const version='(\d+\.\d+\.\d+)'/);
  if (!m) throw new Error('Não achei a versão em shared/version.js');
  return m[1];
}

function proxima(v) {
  const p = v.split('.').map(Number);
  p[2] += 1;
  return p.join('.');
}

function arquivosDoSite(pasta = raiz, lista = []) {
  for (const item of fs.readdirSync(pasta, { withFileTypes: true })) {
    if (PASTAS_FORA.has(item.name)) continue;
    const p = path.join(pasta, item.name);
    if (item.isDirectory()) arquivosDoSite(p, lista);
    else if (/\.(html|js|css)$/i.test(item.name)) lista.push(p);
  }
  return lista;
}

function trocar(texto, de, para) {
  const d = de.replace(/\./g, '\\.');
  return texto
    .replace(new RegExp('\\?v=' + d + '(?![\\d.])', 'g'), '?v=' + para)
    .replace(new RegExp('\\bv' + d + '(?=<)', 'g'), 'v' + para)
    .replace(new RegExp("'" + d + "(?=['-])", 'g'), "'" + para);
}

function main() {
  const atual = versaoAtual();
  const arg = process.argv[2];
  if (!arg) {
    console.log('Versão atual: ' + atual + '  |  próxima: ' + proxima(atual));
    console.log('Uso: node scripts/versao.cjs <nova versão | proxima>');
    return;
  }
  const nova = arg === 'proxima' ? proxima(atual) : arg;
  if (!/^\d+\.\d+\.\d+$/.test(nova)) throw new Error('Versão inválida: ' + nova + ' (use o formato 1.10.71)');
  if (nova === atual) { console.log('Já está em ' + atual + '. Nada a fazer.'); return; }

  let total = 0;
  const tocados = [];
  for (const arq of arquivosDoSite()) {
    const antes = fs.readFileSync(arq, 'utf8');
    let depois = trocar(antes, atual, nova);
    if (arq === arquivoVersao) {
      depois = depois
        .replace("const version='" + atual + "'", "const version='" + nova + "'")
        .replace(/increment the last counter: [\d.]+ -> [\d.]+/, 'increment the last counter: ' + nova + ' -> ' + proxima(nova));
    }
    if (depois !== antes) {
      fs.writeFileSync(arq, depois, 'utf8');
      const n = (antes.split(atual).length - 1) - (depois.split(atual).length - 1);
      total += n;
      tocados.push(path.relative(raiz, arq).replace(/\\/g, '/') + ' (' + n + ')');
    }
  }
  console.log('Versão ' + atual + ' -> ' + nova + ': ' + total + ' trocas em ' + tocados.length + ' arquivos');
  tocados.forEach(t => console.log('  ' + t));
  console.log('\nFalta à mão: a linha de novidade "' + nova + ': ..." no IG_BASE_CHANGELOG de index.html e solar-organization/index.html.');
  console.log('Depois: node scripts/checar.cjs');
}

try { main(); } catch (e) { console.error('ERRO: ' + e.message); process.exit(1); }
