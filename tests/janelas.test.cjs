/* 1.10.120: regra única de janelas do IG Base (shared/account.js). Página de mentira, sem navegador. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const ler = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function pagina({ dialogo = null, modal = null } = {}) {
  const ouvintes = {}, avisos = [];
  let agora = 1e6;
  const document = { readyState: 'complete', activeElement: null, body: { append: (el) => avisos.push(el) }, addEventListener: (t, f) => (ouvintes[t] ??= []).push(f),
    getElementById: () => null, createElement: () => ({ dataset: {}, setAttribute(k, v) { this[k] = v; }, remove() {} }),
    querySelector: (s) => (s.startsWith('#modal-root') ? modal?.fechar ?? null : s.startsWith('dialog[open]') ? dialogo : null),
    querySelectorAll: (s) => (s === 'dialog[open]' && dialogo?.open ? [dialogo] : []) };
  const window = {};
  if (dialogo) dialogo.append = (el) => avisos.push(el);
  vm.runInNewContext(ler('shared/account.js'), { window, document, location: {}, console, setTimeout: () => 0, clearTimeout() {}, Date: { now: () => agora }, get IGJanela() { return window.IGJanela; } });
  const disparar = (tipo, extra) => { const e = { evitado: false, preventDefault() { this.evitado = true; }, ...extra }; ouvintes[tipo].forEach((f) => f(e)); return e; };
  return { J: window.IGJanela, avisos, disparar, passar: (ms) => { agora += ms; }, esc: (x) => disparar('keydown', { key: 'Escape', ...x }).evitado };
}
const janela = (tagName = 'DIALOG', extra = {}) => ({ tagName, dataset: {}, open: true, clientWidth: 1000, clientHeight: 800, getBoundingClientRect: () => ({ left: 100, right: 500, top: 100, bottom: 500 }), ...extra });
const campo = (dona, semAviso = false) => ({ closest: (s) => (s === '[data-sem-aviso]' ? (semAviso ? {} : null) : dona) });

test('sem nada digitado, Esc fecha de primeira', () => {
  const d = janela(), p = pagina({ dialogo: d });
  assert.equal(p.esc(), false);
  assert.equal(p.avisos.length, 0);
});

test('com algo digitado, o 1º Esc avisa e só o 2º, com o aviso na tela, fecha', () => {
  const d = janela(), p = pagina({ dialogo: d });
  p.disparar('input', { target: campo(d) });
  assert.equal(p.esc(), true);
  assert.match(p.avisos[0].textContent, /alterações não salvas/);
  p.passar(200); assert.equal(p.esc(), true, 'toque duplo sem querer');
  p.passar(800); assert.equal(p.esc({ repeat: true }), true, 'tecla segurada');
  assert.equal(p.esc(), false, 'confirmou');
});

test('passou do prazo ou digitou de novo: volta a avisar', () => {
  const d = janela(), p = pagina({ dialogo: d });
  p.disparar('input', { target: campo(d) });
  p.esc(); p.passar(5500);
  assert.equal(p.esc(), true);
  p.passar(1000); p.disparar('input', { target: campo(d) });
  assert.equal(p.esc(), true);
});

test('fechar ou salvar limpa a marca; login e prévia não avisam; outro "cancel" não é janela', () => {
  const d = janela(), p = pagina({ dialogo: d });
  p.disparar('change', { target: campo(d, true) });
  assert.equal(d.dataset.alterado, undefined);
  p.disparar('input', { target: campo(d) });
  assert.equal(p.disparar('cancel', { target: { tagName: 'INPUT' } }).evitado, false, 'cancelar a escolha de um arquivo');
  assert.equal(p.disparar('cancel', { target: d }).evitado, true, 'botão Voltar do Android');
  p.disparar('close', { target: d });
  assert.equal(d.dataset.alterado, undefined);
  assert.equal(p.esc(), false);
});

test('janelas do Organization e do Hub seguem a mesma regra, e o envio em lote continua travado', () => {
  const fundo = janela('DIV');
  let fechou = 0;
  const fechar = { disabled: false, click() { fechou += 1; }, closest: () => fundo };
  const p = pagina({ modal: { fechar } });
  p.esc(); assert.equal(fechou, 1, 'sem alteração fecha');
  p.disparar('input', { target: campo(fundo) });
  p.esc(); assert.equal(fechou, 1);
  fechar.disabled = true; p.passar(1000);
  p.esc(); assert.equal(fechou, 1, 'enviando e-mails: não fecha nem no 2º Esc');
  fechar.disabled = false;
  p.esc(); assert.equal(fechou, 2);
});

test('clicar fora: precisa começar e terminar no fundo escuro', () => {
  const d = janela(), p = pagina({ dialogo: d }), dentro = {};
  const clique = (de, ate, alvoIni = d) => { p.disparar('pointerdown', { target: alvoIni, clientX: de, clientY: 50 }); return p.J.clicouFora(d, { target: d, clientX: ate, clientY: 50 }); };
  assert.equal(clique(20, 20), true);
  assert.equal(clique(20, 20, dentro), false, 'arrastou texto de dentro para fora');
  p.disparar('pointerdown', { target: d, clientX: 110, clientY: 110 });
  assert.equal(p.J.clicouFora(d, { target: d, clientX: 110, clientY: 110 }), false, 'margem branca interna');
  assert.equal(p.J.clicouFora(d, { target: d, clientX: 20, clientY: 20 }), false, 'começou na margem');
  const f = janela('DIV');
  p.disparar('pointerdown', { target: f, clientX: 1005, clientY: 10 });
  assert.equal(p.J.clicouFora(f, { target: f, clientX: 1005, clientY: 10 }), false, 'barra de rolagem');
});

test('Hub: com algo digitado, clicar no fundo nunca fecha as Configurações, nem na 2ª vez', () => {
  const hub = ler('index.html'), i = hub.indexOf("document.getElementById('settings-overlay').addEventListener('click', ");
  let ouvir, fechou = 0;
  const avisos = [], fundo = { dataset: { alterado: '1' }, addEventListener: (_, f) => { ouvir = f; } };
  new Function('document', 'IGJanela', 'closeSettings', hub.slice(i, hub.indexOf('\n', i)))({ getElementById: () => fundo }, { clicouFora: () => true, aviso: (t) => avisos.push(t) }, () => { fechou += 1; });
  ouvir.call(fundo, {}); ouvir.call(fundo, {});
  assert.deepEqual([fechou, avisos.length], [0, 2]);
  delete fundo.dataset.alterado; ouvir.call(fundo, {});
  assert.equal(fechou, 1);
});

test('toda página carrega a regra, e nenhuma janela fecha por conta própria no fundo', () => {
  for (const f of ['index.html', 'empresas/index.html', 'suporte/index.html', ...['budget', 'distribution', 'monitoring', 'organization', 'replacement'].map((m) => `solar-${m}/index.html`)]) {
    assert.match(ler(f), /shared\/account\.js/, f);
    assert.match(ler(f), /shared\/presentation\.css/, f);
  }
  for (const f of ['index.html', 'shared/account.js', 'shared/como-usar.js', 'solar-budget/app.js', 'solar-distribution/app.js', 'solar-organization/app.js'])
    assert.doesNotMatch(ler(f), /e\.target===d(?:ialog)?\)\{const r|e\.target === wrap\)|=== 'settings-overlay'\) closeSettings/, f);
});
