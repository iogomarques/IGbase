#!/usr/bin/env node
/* Conferência antes de publicar o IG Base: node scripts/checar.cjs
 *
 * 1. Sintaxe de todos os .js do site e dos <script> internos dos .html
 *    (só compila, não executa nada).
 * 2. Versão: todo "?v=", rodapé e fallback igual a shared/version.js, e a
 *    primeira novidade do IG_BASE_CHANGELOG começando pela versão atual.
 * 3. Testes automáticos (node --test tests/).
 *
 * Sai com código 1 se algo falhar. Use --sem-testes para pular o item 3.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const raiz = path.resolve(__dirname, '..');
const PASTAS_FORA = new Set(['.git', 'node_modules', 'tests', 'docs', 'scripts', 'supabase']);
const rel = p => path.relative(raiz, p).replace(/\\/g, '/');
const erros = [];

function arquivos(pasta = raiz, lista = []) {
  for (const item of fs.readdirSync(pasta, { withFileTypes: true })) {
    if (PASTAS_FORA.has(item.name)) continue;
    const p = path.join(pasta, item.name);
    if (item.isDirectory()) arquivos(p, lista);
    else if (/\.(html|js|css)$/i.test(item.name)) lista.push(p);
  }
  return lista;
}

function compilar(codigo, nome) {
  try { new vm.Script(codigo, { filename: nome }); }
  catch (e) { erros.push('Sintaxe: ' + nome + ' -> ' + e.message); }
}

const versao = (fs.readFileSync(path.join(raiz, 'shared', 'version.js'), 'utf8').match(/const version='([\d.]+)'/) || [])[1];
if (!versao) erros.push('Não achei a versão em shared/version.js');

let nJs = 0, nInline = 0;
for (const arq of arquivos()) {
  const texto = fs.readFileSync(arq, 'utf8');
  if (arq.endsWith('.js')) { compilar(texto, rel(arq)); nJs++; }
  if (arq.endsWith('.html')) {
    const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let m, i = 0;
    while ((m = re.exec(texto))) {
      i++;
      if (/\bsrc\s*=/i.test(m[1]) || !m[2].trim()) continue;
      if (/type\s*=\s*["']?(module|application\/(ld\+)?json|text\/template)/i.test(m[1])) continue;
      compilar(m[2], rel(arq) + ' <script #' + i + '>');
      nInline++;
    }
  }
  if (!versao) continue;
  const achados = [
    ...[...texto.matchAll(/\?v=(\d+\.\d+\.\d+)/g)].map(x => x[1]),
    ...[...texto.matchAll(/\bv(\d+\.\d+\.\d+)(?=<)/g)].map(x => x[1]),
    ...[...texto.matchAll(/IGBaseRelease\?\.(?:version|releaseId)\s*\|\|\s*'(\d+\.\d+\.\d+)/g)].map(x => x[1]),
    ...[...texto.matchAll(/\{\s*version\s*:\s*'(\d+\.\d+\.\d+)'\s*\}/g)].map(x => x[1]), // fallback do solar-budget/engine.js
  ];
  const outras = [...new Set(achados.filter(v => v !== versao))];
  if (outras.length) erros.push('Versão: ' + rel(arq) + ' ainda tem ' + outras.join(', ') + ' (esperado ' + versao + ')');
  const log = texto.match(/IG_BASE_CHANGELOG\s*=\s*\[\s*"([\d.]+):/);
  if (/IG_BASE_CHANGELOG\s*=\s*\[/.test(texto) && (!log || log[1] !== versao))
    erros.push('Novidades: ' + rel(arq) + ' — a primeira linha do IG_BASE_CHANGELOG deve começar com "' + versao + ': ..."');
}
console.log('Sintaxe: ' + nJs + ' arquivos .js e ' + nInline + ' scripts internos de HTML conferidos.');
console.log('Versão: ' + (versao || '?'));

if (!process.argv.includes('--sem-testes')) {
  const t = spawnSync(process.execPath, ['--test', 'tests/'], { cwd: raiz, encoding: 'utf8' });
  const resumo = (t.stdout || '').split('\n').filter(l => /^ℹ (tests|pass|fail) /.test(l)).join('  ');
  console.log('Testes: ' + (resumo || '(sem resumo)'));
  if (t.status !== 0) erros.push('Testes falharam:\n' + (t.stdout || '') + (t.stderr || ''));
}

if (erros.length) {
  console.error('\nFALHOU (' + erros.length + '):');
  erros.forEach(e => console.error(' - ' + e));
  process.exit(1);
}
console.log('\nOK: tudo certo para publicar.');
