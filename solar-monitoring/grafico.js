// Gráfico de colunas por dia, com linha do esperado, dica ao passar o mouse (ou setas do teclado) e versão em tabela.
// pontos: [{ rotulo, valor (null = sem dados), esperado (null = sem base), ruim }]
function desenharColunas(caixa, pontos, altura = 190) {
  const num = (v, casas = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas });
  const teto = Math.max(...pontos.flatMap((p) => [p.valor ?? 0, p.esperado ?? 0]), 1);
  const base = 10 ** Math.floor(Math.log10(teto / 2));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * base).find((s) => s * 3 >= teto);
  const topo = passo * Math.ceil(teto / passo);
  let colunas = [];

  function pintar() {
    const largura = caixa.clientWidth;
    if (!largura) return;
    const esq = num(topo).length * 7 + 12;
    const [cima, baixo] = [10, altura - 24];
    const vao = (largura - esq) / pontos.length;
    const grossura = Math.max(2, Math.min(24, vao - 2));
    const y = (v) => baixo - (v / topo) * (baixo - cima);
    const meio = (i) => esq + vao * (i + 0.5);
    let s = '';
    for (let v = 0; v <= topo + passo / 2; v += passo) {
      s += `<line class="${v ? 'grade' : 'base'}" x1="${esq}" x2="${largura}" y1="${y(v)}" y2="${y(v)}"/><text x="${esq - 8}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`;
    }
    const cadaRotulo = Math.ceil(44 / vao);
    pontos.forEach((p, i) => {
      const x = meio(i) - grossura / 2;
      if (p.valor === null) s += `<rect class="coluna" x="${x}" y="${baixo - 3}" width="${grossura}" height="3" fill="#c3cdbf"/>`;
      else {
        const h = Math.max(baixo - y(p.valor), 1);
        const r = Math.min(4, h, grossura / 2);
        s += `<path class="coluna" fill="var(${p.ruim ? '--m-falha' : '--m-ok'})" d="M${x} ${baixo}v${-(h - r)}q0 ${-r} ${r} ${-r}h${grossura - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`;
      }
      if ((pontos.length - 1 - i) % cadaRotulo === 0) s += `<text x="${Math.min(meio(i), largura - 17)}" y="${altura - 5}" text-anchor="middle">${p.rotulo}</text>`;
    });
    const linha = pontos.map((p, i) => (p.esperado === null ? '' : `${i && pontos[i - 1].esperado !== null ? 'L' : 'M'}${meio(i)} ${y(p.esperado)}`)).join('');
    if (linha) s += `<path class="esperado" d="${linha}"/>`;
    pontos.forEach((p, i) => { s += `<rect class="alvo" data-i="${i}" x="${esq + vao * i}" y="0" width="${vao}" height="${altura}"/>`; });
    svg.setAttribute('viewBox', `0 0 ${largura} ${altura}`);
    svg.setAttribute('height', altura);
    svg.innerHTML = s;
    colunas = [...svg.querySelectorAll('.coluna')];
  }

  let ativo = -1;
  function mostrar(i) {
    colunas[ativo]?.classList.remove('ativa');
    ativo = i;
    dica.hidden = i < 0;
    if (i < 0) return;
    colunas[i].classList.add('ativa');
    const p = pontos[i];
    dica.innerHTML = `<b>${p.valor === null ? 'Sem dados' : `${num(p.valor)} kWh`}</b><span>${p.esperado === null ? '' : `Esperado ${num(p.esperado)} kWh<br>`}${p.rotulo}</span>`;
    const alvo = svg.querySelector(`[data-i="${i}"]`).getBBox();
    const x = Math.min(Math.max(alvo.x + alvo.width / 2 - dica.offsetWidth / 2, 0), caixa.clientWidth - dica.offsetWidth);
    dica.style.transform = `translate(${x}px, ${-dica.offsetHeight + 4}px)`;
  }

  caixa.className = 'grafico';
  caixa.tabIndex = 0;
  caixa.setAttribute('role', 'group');
  caixa.setAttribute('aria-label', 'Gráfico de geração por dia. Use as setas para ver cada dia.');
  caixa.innerHTML = '<svg aria-hidden="true"></svg><div class="dica" aria-live="polite" hidden></div>';
  const [svg, dica] = caixa.children;
  svg.addEventListener('pointermove', (e) => { if (e.target.dataset.i) mostrar(Number(e.target.dataset.i)); });
  svg.addEventListener('pointerleave', () => mostrar(-1));
  caixa.addEventListener('blur', () => mostrar(-1));
  caixa.addEventListener('keydown', (e) => {
    const anda = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!anda) return;
    e.preventDefault();
    mostrar(ativo < 0 ? pontos.length - 1 : Math.min(Math.max(ativo + anda, 0), pontos.length - 1));
  });
  new ResizeObserver(() => { mostrar(-1); pintar(); }).observe(caixa);

  const linhas = pontos.map((p) => `<tr><td>${p.rotulo}</td><td class="dir num">${p.valor === null ? 'Sem dados' : num(p.valor)}</td><td class="dir num">${p.esperado === null ? 'Sem base' : num(p.esperado)}</td></tr>`);
  caixa.insertAdjacentHTML('afterend', `<details class="tabela"><summary>Ver em tabela</summary><div tabindex="0"><table><thead><tr><th>Dia</th>
    <th class="dir">Geração (kWh)</th><th class="dir">Esperado (kWh)</th></tr></thead><tbody>${linhas.join('')}</tbody></table></div></details>`);
}
