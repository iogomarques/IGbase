/* 1.10.113 (Iogo, 19/12/2026): a aba Créditos saiu do painel até o plano pago; este arquivo continua porque o robô
   (MONITORAMENTO/receber, preso a um commit) e os testes usam daFatura e resumir, e a aba volta com o plano pago.
   Solar Monitoring: aba Créditos. Lê as faturas da Equatorial em PDF (leitor do Solar Distribution) e mostra saldo, vencimento e rateio.
   daFatura() e resumir() são puras (tests/monitoring.test.cjs). Tabela monit_faturas e pasta privada monit-faturas:
   a equipe vê; só o administrador envia e apaga (o banco confere de novo). */
(function (raiz) {
  'use strict';
  const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const PASTA = 'monit-faturas';
  const TOLERANCIA = 15; // dias depois da leitura prevista até cobrar a fatura nova
  const digitos = (uc) => String(uc ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const soma = (lista) => lista.reduce((s, v) => s + Number(v ?? 0), 0);

  // Do leitor (parseInvoice) para a linha da tabela. Sem UC ou mês, não é fatura: devolve null.
  function daFatura(f) {
    const uc = digitos(f.uc);
    const [mes, ano] = String(f.referencia ?? '').split('/');
    const m = MESES.indexOf(mes) + 1;
    if (!/^\d{5,15}$/.test(uc) || !m || !/^\d{4}$/.test(ano)) return null;
    const anoMes = `${ano}-${String(m).padStart(2, '0')}`;
    const porUc = new Map((f.scee?.geradoras ?? []).map((g) => [digitos(g.uc), null]).filter(([u]) => u));
    for (const r of f.rateioCadastrado ?? []) if (digitos(r.uc)) porUc.set(digitos(r.uc), r.percentual);
    const recebidos = (f.scee?.geradoras ?? []).map((g) => g.excedenteRecebido).filter((v) => v !== null);
    return {
      uc, referencia: `${anoMes}-01`, titular: f.titular, endereco: f.endereco ?? null, cidade: f.cidade ?? null, geradora: !!f.ehGeradora,
      valor: f.valorFatura, consumo_kwh: f.consumoMes, injetada_kwh: f.geracaoMedida, nao_compensado_kwh: f.naoCompensado, minimo_kwh: f.minimo,
      credito_usado_kwh: f.scee?.creditoRecebido ?? null, recebido_kwh: recebidos.length ? Math.round(soma(recebidos) * 100) / 100 : null,
      saldo_kwh: f.scee?.saldo ?? null, vence30_kwh: f.scee?.saldoExpira30 ?? null, vence60_kwh: f.scee?.saldoExpira60 ?? null,
      origens: [...porUc].map(([u, percentual]) => ({ uc: u, percentual })), leitura: f.leituraAtual, proxima_leitura: f.proximaLeitura, arquivo: `${uc}/${anoMes}.pdf`,
    };
  }

  // A situação de cada unidade é a da fatura mais nova dela. hoje: AAAA-MM-DD
  function resumir(faturas, hoje) {
    const porUc = new Map();
    for (const f of [...faturas].sort((a, b) => (a.referencia < b.referencia ? 1 : -1))) porUc.set(f.uc, [...(porUc.get(f.uc) ?? []), f]);
    const limite = new Date(Date.parse(`${hoje}T00:00:00Z`) - TOLERANCIA * 86400000).toISOString().slice(0, 10);
    const unidades = [...porUc.values()].map((historico) => {
      const u = historico[0];
      const sabe = u.nao_compensado_kwh !== null && u.minimo_kwh !== null && u.saldo_kwh !== null;
      const alem = sabe ? Number(u.nao_compensado_kwh) - Number(u.minimo_kwh) : 0;
      return { ...u, historico, atrasada: !!u.proxima_leitura && u.proxima_leitura < limite, alem: alem > 0.5 ? alem : 0 };
    });
    const ucs = new Set(unidades.flatMap((u) => [...u.origens.map((o) => o.uc), ...(u.geradora ? [u.uc] : [])]));
    const grupos = [...ucs].map((uc) => {
      const recebem = unidades.map((u) => ({ u, origem: u.origens.find((o) => o.uc === uc) })).filter((x) => x.origem)
        .map(({ u, origem }) => ({ ...u, percentual: origem.percentual === null ? null : Number(origem.percentual) }))
        .sort((a, b) => Number(b.uc === uc) - Number(a.uc === uc) || (b.percentual ?? 0) - (a.percentual ?? 0));
      const total = Math.round(soma(recebem.map((u) => u.percentual)) * 100) / 100;
      const incompleto = total < 100 && !recebem.some((u) => u.percentual === null);
      return { uc, geradora: unidades.find((u) => u.uc === uc) ?? null, recebem, falta: incompleto ? Math.round((100 - total) * 100) / 100 : 0, saldo: soma(recebem.map((u) => u.saldo_kwh)) };
    }).sort((a, b) => b.saldo - a.saldo);
    return {
      unidades, grupos, sem: unidades.filter((u) => !u.geradora && !u.origens.length), saldo: soma(unidades.map((u) => u.saldo_kwh)),
      vence30: soma(unidades.map((u) => u.vence30_kwh)), vence60: soma(unidades.map((u) => u.vence60_kwh)), atrasadas: unidades.filter((u) => u.atrasada).length,
    };
  }

  raiz.SolarCreditos = { daFatura, resumir };
  if (typeof module !== 'undefined' && module.exports) module.exports = raiz.SolarCreditos;
  if (typeof document === 'undefined') return; // testes e robô de e-mail (MONITORAMENTO/receber) usam só as contas

  /* ---------- Tela ---------- */
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const n = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  const pct = (v) => `${Number(v).toLocaleString('pt-BR')}%`;
  const kwh = (v) => (v === null || v === undefined ? '<span class="suave">Sem dados</span>' : `${n(v)} kWh`);
  const reais = (v) => (v === null ? 'Valor não lido' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
  const mesAno = (ref) => `${MESES[Number(ref.slice(5, 7)) - 1].toLowerCase()}/${ref.slice(0, 4)}`;
  const dm = (d) => d.split('-').reverse().slice(0, 2).join('/');
  const formatar = (uc) => SolarDistribution.ucFormat(uc);
  const nome = (u) => u.titular || `Unidade ${formatar(u.uc)}`;
  const onde = (u) => [u.endereco, u.cidade].filter(Boolean).join(', ');
  const icone = (i) => `<svg class="i" aria-hidden="true"><use href="#i-${i}"/></svg>`;

  let leitor = null;
  async function carregarLeitor() {
    for (const base of ['https://cdn.jsdelivr.net/npm/pdfjs-dist@6.4.299/legacy/build/', 'https://unpkg.com/pdfjs-dist@6.4.299/legacy/build/']) {
      if (leitor) break;
      try {
        leitor = await import(`${base}pdf.mjs`);
        leitor.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.mjs`;
      } catch { /* tenta o outro endereço */ }
    }
    if (!leitor) throw new Error('O leitor de PDF não carregou. Confira sua internet e tente de novo.');
    return leitor;
  }

  async function lerPdf(arquivo) {
    if (arquivo.size > 15 * 1024 * 1024) throw new Error('Arquivo acima de 15 MB.');
    const pdfjs = await carregarLeitor();
    const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false, enableScripting: false, useSystemFonts: true });
    try {
      const pdf = await tarefa.promise.catch((e) => { throw new Error(e?.name === 'PasswordException' ? 'O PDF tem senha.' : 'O arquivo não abriu como PDF.'); });
      if (pdf.numPages > 10) throw new Error('PDF com mais de 10 páginas.');
      const paginas = [];
      for (let p = 1; p <= pdf.numPages; p += 1) paginas.push(SolarDistribution.linesFromItems((await (await pdf.getPage(p)).getTextContent()).items));
      const linha = daFatura(SolarDistribution.parseInvoice(paginas.join('\n')));
      if (!linha) throw new Error('Não achei a unidade e o mês. Confira se é uma fatura da Equatorial.');
      return linha;
    } finally { await tarefa.destroy(); }
  }

  raiz.montarCreditos = function (caixa, db, admin, usuario, hist) {
    const ficha = document.querySelector('#ficha');
    const vez = String(Math.random());
    const viva = () => caixa.dataset.vez === vez; // outra pessoa entrou: ignora o que ainda estava carregando
    caixa.dataset.vez = vez;
    let faturas = [];
    let r = null;
    let fila = []; // faturas lidas, esperando "Guardar"
    let novas = []; // PDFs do Solar Organization que ainda não estão aqui
    let recebidas = []; // chegaram por e-mail e esperam conferência: [{ arquivo, nome, remetente, motivo }]
    let ocupado = false;
    let busca = '';
    let recado = '';

    async function carregar() {
      const todas = [];
      for (let p = 0; ; p += 1) {
        const { data, error } = await db.from('monit_faturas').select('*').order('id').range(p * 1000, p * 1000 + 999);
        if (error) throw error;
        todas.push(...data);
        if (data.length < 1000) break;
      }
      if (!viva()) return;
      faturas = todas;
      r = resumir(faturas, SolarMonitoring.diaLocal(new Date()));
    }

    /* ---------- Desenho ---------- */
    function avisos(u) {
      return (u.atrasada ? `<small class="rede">Envie a fatura nova: a última é de ${mesAno(u.referencia)}</small>` : '')
        + (u.alem ? `<small class="falha">Pagou ${n(u.alem)} kWh além do mínimo: o crédito não cobriu tudo</small>` : '');
    }
    function vence(u) {
      if (Number(u.vence30_kwh) > 0) return `<b class="falha">${n(u.vence30_kwh)} kWh em 30 dias</b>`;
      if (Number(u.vence60_kwh) > 0) return `<b class="rede">${n(u.vence60_kwh)} kWh em 60 dias</b>`;
      return u.saldo_kwh === null ? '<span class="suave">Sem dados</span>' : 'Nada';
    }
    const linha = (u, uc) => `<tr data-uc="${u.uc}"><td><button type="button" class="nome">${u.uc === uc ? 'Fica na geradora' : esc(nome(u))}</button>
        <small>${esc(onde(u) || formatar(u.uc))}</small>${avisos(u)}</td>
      <td class="dir num" data-l="Rateio">${(u.percentual ?? null) === null ? '<span class="suave">Não informado</span>' : pct(u.percentual)}</td>
      <td class="dir num" data-l="Consumo">${kwh(u.consumo_kwh)}</td><td class="dir num" data-l="Crédito usado">${kwh(u.credito_usado_kwh)}</td>
      <td class="dir num" data-l="Saldo"><b>${kwh(u.saldo_kwh)}</b></td><td class="dir num" data-l="Vence">${vence(u)}</td><td class="seta">${icone('seta')}</td></tr>`;
    const tabela = (linhas) => `<table><thead><tr><th>Unidade</th><th class="dir">Rateio</th><th class="dir">Consumo</th><th class="dir">Crédito usado</th>
      <th class="dir">Saldo</th><th class="dir">Vence</th><th aria-label="Abrir"></th></tr></thead><tbody>${linhas.join('')}</tbody></table>`;

    function grupo(g) {
      const u = g.geradora;
      return `<section class="quadro geradora"><header><div><h3>${u ? esc(nome(u)) : `Geradora ${formatar(g.uc)}`}</h3>
          <p class="suave">${u ? `Unidade ${formatar(g.uc)}. Enviou <b class="num">${n(u.injetada_kwh ?? 0)} kWh</b> para a rede em ${mesAno(u.referencia)}.`
    : 'A fatura desta geradora ainda não foi enviada.'}</p></div>
        <div class="valor num"><span class="suave">Saldo somado</span><b>${n(g.saldo)} kWh</b></div></header>
        ${g.recebem.length ? tabela(g.recebem.map((x) => linha(x, g.uc))) : ''}
        ${g.falta ? `<p class="nota">Faltam as faturas das unidades que recebem os outros ${pct(g.falta)}.</p>` : ''}</section>`;
    }

    function itemLido({ nome: titulo, linha: f, erro, motivo, vindas = [] }, i) {
      const repetida = f && faturas.some((y) => y.uc === f.uc && y.referencia === f.referencia);
      const texto = erro ? esc(erro) : `${f.geradora ? 'Geradora' : 'Unidade'} ${formatar(f.uc)}. ${f.saldo_kwh === null ? 'Sem créditos nesta fatura' : `Saldo ${n(f.saldo_kwh)} kWh`}.${repetida ? ' Já existe: vai substituir.' : ''}`
        + (motivo ? ` Por e-mail: ${esc(motivo)}.` : '');
      return `<li class="${erro ? 'falha' : ''}"><div><b>${esc(f ? `${f.titular ?? 'Unidade'}, ${mesAno(f.referencia)}` : titulo)}</b><small>${texto}</small></div>
        <span class="acoes">${!erro && vindas.some((c) => c.startsWith('entrada/')) ? `<button type="button" class="botao" data-descartar="${i}" title="Marca a fatura do e-mail como descartada" ${ocupado ? 'disabled' : ''}>Descartar</button>` : ''}
        <button type="button" class="quadrado" data-tirar="${i}" aria-label="Tirar ${esc(titulo)} da lista (volta depois em Buscar)" title="Tirar da lista: a fatura do e-mail continua esperando" ${ocupado ? 'disabled' : ''}>${icone('fechar')}</button></span></li>`;
    }

    const atalho = (qual, forte, resto) => `<div class="do-organization"><p><b>${forte}</b> ${resto}</p>
      <button type="button" class="botao" data-${qual} ${ocupado ? 'disabled' : ''}>Buscar</button></div>`;
    function envio() {
      if (!admin) return '<h3>De onde vêm os números</h3><p class="suave">Das faturas da Equatorial enviadas pelo administrador. Vale sempre a mais nova de cada unidade.</p>';
      const boas = fila.filter((x) => x.linha).length;
      const trava = ocupado ? 'disabled' : '';
      return `<h3>Enviar faturas</h3><p class="suave">Escolha os PDFs da Equatorial, da geradora e das unidades que recebem. Pode marcar vários de uma vez.</p>
        <label class="soltar"><input type="file" accept="application/pdf,.pdf" multiple ${trava}><span><b>Escolher PDFs</b> ou soltar aqui</span></label>
        ${recebidas.length ? atalho('recebidas', `${recebidas.length} ${recebidas.length === 1 ? 'fatura chegou' : 'faturas chegaram'} por e-mail`, 'e precisam da sua conferência.') : ''}
        ${novas.length ? atalho('organization', `${novas.length} ${novas.length === 1 ? 'fatura guardada' : 'faturas guardadas'} no IG Base (Organization ou Distribution)`, 'ainda fora desta aba.') : ''}
        ${fila.length ? `<ul class="lidas">${fila.map(itemLido).join('')}</ul>` : ''}
        ${boas ? `<button type="button" class="botao cheio" data-guardar ${trava}>Guardar ${boas} ${boas === 1 ? 'fatura' : 'faturas'}</button>` : ''}
        <p class="resultado" role="status">${esc(recado)}</p>`;
    }
    function desenharEnvio() {
      const lado = caixa.querySelector('.detalhe');
      if (lado) lado.innerHTML = envio();
    }

    function listas() {
      const t = SolarMonitoring.semAcento(busca);
      const numero = digitos(busca);
      const bate = (u) => !t || SolarMonitoring.semAcento(`${u.titular} ${u.endereco} ${u.cidade}`).includes(t) || (numero && u.uc.includes(numero));
      const inteiro = (g) => !t || (g.geradora && bate(g.geradora)) || (numero && g.uc.includes(numero));
      const grupos = r.grupos.map((g) => (inteiro(g) ? g : { ...g, recebem: g.recebem.filter(bate), falta: 0 })).filter((g) => inteiro(g) || g.recebem.length);
      const sem = r.sem.filter(bate);
      const html = grupos.map(grupo).join('') + (sem.length ? `<section class="quadro geradora"><header><div><h3>Sem créditos de geração</h3>
        <p class="suave">A fatura não cita nenhuma geradora.</p></div></header>${tabela(sem.map((u) => linha(u)))}</section>` : '');
      return html || (t ? '<div class="quadro vazio"><h3>Nenhuma unidade encontrada</h3></div>' : '');
    }

    function abertura() {
      if (!faturas.length) return '<h2>Nenhuma fatura enviada ainda</h2><p>Os saldos, os vencimentos e o rateio aparecem aqui depois do primeiro envio.</p>';
      const geradoras = r.unidades.filter((u) => u.geradora).length;
      const vencem = [[r.vence30, 30], [r.vence60, 60]].filter(([v]) => v).map(([v, dias]) => `<b>${n(v)} kWh</b> vencem em ${dias} dias`).join(' e ');
      const numero = (rotulo, v) => `<div><dt>${rotulo}</dt><dd class="num">${v}</dd></div>`;
      const ultima = new Date(faturas.map((f) => f.enviada_em).sort().at(-1)).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      return `<h2>${n(r.saldo)} kWh de créditos guardados</h2><p>${vencem ? `${vencem}.` : 'Nenhum crédito vence nos próximos 60 dias.'}</p>
        <dl class="legenda">${numero('Geradoras', geradoras)}${numero('Outras unidades', r.unidades.length - geradoras)}${numero('Falta a fatura nova', r.atrasadas)}</dl>
        <p class="rodape">Último envio: ${ultima}.</p>`;
    }

    /* 1.10.101 (Iogo, 18/12/2026): aba Histórico no padrão do Solar Organization (shared/historico.js): todas as faturas em PDF
       guardadas, por cliente (titular), com busca, ordenar e mais filtros. "Ver unidade" abre a ficha (onde o administrador exclui). */
    function desenharHistorico() {
      if (!hist || !raiz.IGHistorico) return;
      const chave = (t) => SolarMonitoring.semAcento(String(t ?? '')).trim();
      const itens = faturas.map((f) => ({
        id: String(f.id), clienteId: chave(f.titular) || f.uc, clienteNome: f.titular || `Unidade ${formatar(f.uc)}`,
        busca: [f.uc, formatar(f.uc), f.endereco, f.cidade], referencia: String(f.referencia ?? '').slice(0, 7), salvoEm: f.enviada_em,
        tipo: f.geradora ? 'geradora' : 'unidade',
        titulo: `${f.titular || `Unidade ${formatar(f.uc)}`} — fatura ${mesAno(f.referencia)} — ${reais(f.valor)}`,
        linhas: [`UC ${esc(formatar(f.uc))}${f.geradora ? ' · geradora' : ''}${f.cidade ? ` · ${esc(f.cidade)}` : ''}`,
          `${f.saldo_kwh === null ? 'Sem créditos' : `Saldo ${n(f.saldo_kwh)} kWh`}${f.geradora && f.injetada_kwh !== null ? ` · enviou ${n(f.injetada_kwh)} kWh` : ''}${f.consumo_kwh !== null && f.consumo_kwh !== undefined ? ` · consumo ${n(f.consumo_kwh)} kWh` : ''}`],
        acoes: [{ rotulo: 'Abrir PDF', estilo: 'primary', attrs: { 'data-mon-pdf': f.arquivo } }, { rotulo: 'Ver unidade', attrs: { 'data-mon-uc': f.uc } }],
      }));
      raiz.IGHistorico.render(hist, { id: 'monitoring', itemNome: ['fatura', 'faturas', 'a'], cliente: null, itens, refRotulo: 'Mês da fatura',
        tipos: [['', 'Todas'], ['geradora', 'Geradoras'], ['unidade', 'Unidades que recebem']], buscaPlaceholder: 'Titular, UC, endereço ou cidade',
        vazio: 'Nenhuma fatura guardada ainda. Envie as faturas na aba Créditos.' });
    }
    if (hist) hist.onclick = async (e) => {
      const pdf = e.target.closest('[data-mon-pdf]'), uc = e.target.closest('[data-mon-uc]');
      if (uc) { abrir(uc.dataset.monUc); return; }
      if (!pdf || pdf.disabled) return;
      // Revisão R3: a janela abre no clique (o navegador não bloqueia), sem acesso de volta a esta página.
      const janela = window.open('', '_blank');
      if (janela) janela.opener = null;
      const rotulo = pdf.textContent;
      pdf.disabled = true; pdf.textContent = 'Abrindo…';
      let url = null;
      try {
        const { data, error } = await db.storage.from(PASTA).createSignedUrls([pdf.dataset.monPdf], 3600); // link privado, vale 1 hora
        url = !error && data && data[0] && data[0].signedUrl;
      } catch (e) { url = null; }
      pdf.disabled = false; pdf.textContent = rotulo;
      if (url && janela) { janela.location.href = url; return; }
      if (janela) janela.close();
      if (!url) { pdf.textContent = 'PDF indisponível'; pdf.disabled = true; return; }
      // Pop-up bloqueado: o link existe; vira um link comum para o usuário clicar.
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.className = pdf.className; a.textContent = 'Abrir PDF (o navegador bloqueou a janela)';
      pdf.replaceWith(a);
    };

    function desenhar() {
      desenharHistorico();
      caixa.innerHTML = `<div class="abertura"><div class="frase">${abertura()}</div><div class="detalhe">${envio()}</div></div>
        ${r.unidades.length > 8 ? `<label class="campo busca-uc"><span>Buscar unidade</span>
          <input type="search" placeholder="Titular, endereço, cidade ou número" value="${esc(busca)}"></label>` : ''}
        <div class="listas">${listas()}</div>`;
    }

    /* ---------- Envio ---------- */
    // itens: [{ nome, abrir() devolve o PDF, caminho (do Solar Organization ou do e-mail), motivo (do e-mail) }]
    async function receber(itens) {
      if (ocupado || !itens.length) return;
      ocupado = true;
      for (const [i, { nome: titulo, abrir: abrirPdf, caminho, motivo }] of itens.entries()) {
        recado = `Lendo ${i + 1} de ${itens.length}…`;
        desenharEnvio();
        const item = { nome: titulo, motivo, vindas: caminho ? [caminho] : [] };
        try {
          item.arquivo = await abrirPdf();
          item.linha = await lerPdf(item.arquivo);
        } catch (e) { item.erro = e.message || 'O PDF não pôde ser baixado.'; }
        const igual = item.linha && fila.find((x) => x.linha?.arquivo === item.linha.arquivo);
        if (igual) Object.assign(igual, item, { vindas: [...igual.vindas, ...item.vindas] }); // mesma unidade e mês: fica a última
        else fila.push(item);
      }
      ocupado = false;
      if (!viva()) return;
      recado = fila.some((x) => x.linha) ? 'Confira a lista e guarde.' : '';
      desenharEnvio();
    }
    const doComputador = (arquivos) => receber([...arquivos].map((a) => ({ nome: a.name, abrir: async () => a })));

    /* PDFs que o Solar Organization já guardou nesta mesma conta (o banco só deixa ver os próprios) */
    async function procurarNoOrganization() {
      const pasta = `${usuario}/equatorial`;
      const { data, error } = await db.storage.from('solar-organization').list(pasta, { limit: 1000, sortBy: { column: 'created_at', order: 'asc' } });
      if (error) return; // é só um atalho: sem ele, o envio pelo computador continua
      const conhecidas = new Set([...faturas.flatMap((f) => f.vindas ?? []), ...fila.flatMap((x) => x.vindas)]);
      novas = data.filter((a) => /\.pdf$/i.test(a.name)).map((a) => ({ balde: 'solar-organization', caminho: `${pasta}/${a.name}` })).filter((x) => !conhecidas.has(x.caminho));
      // 1.10.102 (revisão M1): faturas novas do Organization e do Distribution vão para a pasta comum; oferece as de UC e mês que ainda não estão aqui.
      try {
        const r = await db.rpc('igbase_faturas_recentes', { dias: 120 });
        if (!r.error) {
          const jaTem = new Set(faturas.map((f) => f.arquivo));
          for (const x of r.data ?? []) {
            const nome = typeof x === 'string' ? x : x?.igbase_faturas_recentes;
            const m = /^[^/]+\/([1-9][0-9]{4,14})\/([0-9]{4}-[0-9]{2})\.pdf$/.exec(nome || '');
            if (m && !jaTem.has(`${m[1]}/${m[2]}.pdf`) && !conhecidas.has(nome)) novas.push({ balde: 'faturas-equatorial', caminho: nome });
          }
        }
      } catch (e) { /* só um atalho */ }
    }
    const baixar = (balde, caminho) => async () => {
      const { data, error } = await db.storage.from(balde).download(caminho);
      if (error) throw new Error('O PDF não pôde ser baixado.');
      return data;
    };
    function buscarNoOrganization() {
      const itens = novas;
      novas = [];
      receber(itens.map((x, i) => ({ nome: `Fatura ${i + 1} guardada no IG Base`, caminho: x.caminho, abrir: baixar(x.balde, x.caminho) })));
    }

    /* Chegaram por e-mail, mas o robô não teve certeza (remetente, unidade ou leitura) */
    async function procurarRecebidas() {
      const { data, error } = await db.from('monit_recebidos').select('arquivo,nome,remetente,motivo').eq('situacao', 'conferir').order('id').limit(200);
      if (error) return;
      recebidas = data.filter((x) => x.arquivo && !fila.some((f) => f.vindas.includes(x.arquivo)));
    }
    function buscarRecebidas() {
      const lista = recebidas;
      recebidas = [];
      receber(lista.map((x) => ({ nome: x.nome || 'Fatura sem nome', caminho: x.arquivo, motivo: `de ${x.remetente}, ${x.motivo}`, abrir: baixar(PASTA, x.arquivo) })));
    }
    async function resolverRecebidas(vindas, situacao) {
      const caminhos = vindas.filter((c) => c.startsWith('entrada/'));
      if (!caminhos.length) return;
      const { error } = await db.from('monit_recebidos').update({ situacao }).in('arquivo', caminhos);
      if (error) throw error; // revisão 1.10.97 (R2): quem chama decide o que fazer com a falha
      if (situacao === 'guardada') await db.storage.from(PASTA).remove(caminhos); // a fatura aceita já tem a cópia dela; a descartada fica, para poder voltar atrás
    }

    async function guardarUma({ linha: dadosFatura, arquivo, vindas }) {
      const antes = faturas.find((f) => f.arquivo === dadosFatura.arquivo)?.vindas ?? [];
      const pdf = await db.storage.from(PASTA).upload(dadosFatura.arquivo, arquivo, { contentType: 'application/pdf', upsert: true });
      if (pdf.error) throw pdf.error;
      const { error } = await db.from('monit_faturas').upsert({ ...dadosFatura, vindas: [...new Set([...antes, ...vindas])], enviada_em: new Date().toISOString() }, { onConflict: 'uc,referencia' });
      if (error) throw error;
      await resolverRecebidas(vindas, 'guardada').catch(() => {});
    }

    async function guardar() {
      if (ocupado) return;
      ocupado = true;
      const boas = fila.filter((x) => x.linha);
      let certas = 0, motivo = '';
      for (const item of boas) {
        recado = `Guardando ${certas + 1} de ${boas.length}…`;
        desenharEnvio();
        try { await guardarUma(item); } catch (e) { motivo = e?.message || ''; break; }
        fila = fila.filter((x) => x !== item);
        certas += 1;
      }
      ocupado = false;
      if (!viva()) return;
      recado = certas < boas.length ? `${certas} de ${boas.length} guardadas.${motivo ? ` Erro: ${motivo}.` : ''} As outras continuam na lista: tente de novo.`
        : `${certas} ${certas === 1 ? 'fatura guardada' : 'faturas guardadas'}.`;
      try { await carregar(); } catch { recado += ' Atualize a página para ver os números novos.'; }
      if (viva()) desenhar();
    }

    /* ---------- Ficha da unidade ---------- */
    async function abrir(uc) {
      const u = r.unidades.find((x) => x.uc === uc);
      if (!u) return;
      const medida = (rotulo, valor, apoio) => `<div><dt>${rotulo}</dt><dd class="num">${valor}<small>${apoio}</small></dd></div>`;
      const vencem = (v, dias) => medida(`Vence em ${dias} dias`, Number(v) ? `${n(v)} kWh` : 'Nada', 'segundo a fatura');
      const origens = u.origens.filter((o) => o.uc !== u.uc).map((o) => {
        const g = r.unidades.find((x) => x.uc === o.uc);
        return `${g ? esc(nome(g)) : 'geradora'} (${formatar(o.uc)})${o.percentual === null ? '' : `, ${pct(o.percentual)}`}`;
      });
      const item = (f) => `<li><div><b>${mesAno(f.referencia)}</b><small>${reais(f.valor)}. ${f.saldo_kwh === null ? 'Sem créditos' : `Saldo ${n(f.saldo_kwh)} kWh`}${f.geradora && f.injetada_kwh !== null ? `, enviou ${n(f.injetada_kwh)} kWh` : ''}</small></div>
        <span class="acoes"><a class="botao" data-pdf="${esc(f.arquivo)}" hidden target="_blank" rel="noopener">Abrir PDF</a>
        ${admin ? `<button type="button" class="botao" data-apagar="${f.id}">Excluir</button>` : ''}</span></li>`;
      ficha.innerHTML = `<div class="barra-ficha"><p class="suave num">Unidade ${formatar(u.uc)}</p>
          <button type="button" class="quadrado" aria-label="Fechar" title="Fechar" data-fechar autofocus>${icone('fechar')}</button></div>
        <h2 id="ficha-nome">${esc(nome(u))}</h2><p class="suave">${esc(onde(u))}${u.geradora ? '. Geradora' : ''}</p>
        ${origens.length ? `<p class="nota">Recebe de ${origens.join(' e de ')}.</p>` : ''}<div class="lidas">${avisos(u)}</div>
        <dl class="medidas">${medida('Saldo', u.saldo_kwh === null ? 'Sem dados' : `${n(u.saldo_kwh)} kWh`, mesAno(u.referencia))}
          ${vencem(u.vence30_kwh, 30)}${vencem(u.vence60_kwh, 60)}${medida('Próxima leitura', u.proxima_leitura ? dm(u.proxima_leitura) : 'Sem dados', 'prevista')}</dl>
        <section><h3>Faturas guardadas</h3><ul class="lidas">${u.historico.map(item).join('')}</ul><p class="resultado falha" role="status"></p></section>`;
      if (!ficha.open) ficha.showModal();
      ficha.scrollTop = 0;
      const { data } = await db.storage.from(PASTA).createSignedUrls(u.historico.map((f) => f.arquivo), 3600); // links privados, valem 1 hora
      for (const link of data ?? []) {
        const a = [...ficha.querySelectorAll('[data-pdf]')].find((x) => x.dataset.pdf === link.path);
        if (a && link.signedUrl) { a.href = link.signedUrl; a.hidden = false; }
      }
    }

    async function apagar(botao) {
      if (!botao.dataset.certeza) { // o segundo clique confirma
        botao.dataset.certeza = '1';
        botao.textContent = 'Excluir de vez?';
        setTimeout(() => { delete botao.dataset.certeza; botao.textContent = 'Excluir'; }, 4000);
        return;
      }
      botao.disabled = true;
      const f = faturas.find((x) => x.id === Number(botao.dataset.apagar));
      if (!f) { botao.disabled = false; return; }
      try {
        const pdf = await db.storage.from(PASTA).remove([f.arquivo]); // o PDF primeiro: nunca sobra arquivo de cliente sem linha
        if (pdf.error) throw pdf.error;
        const { error } = await db.from('monit_faturas').delete().eq('id', f.id);
        if (error) throw error;
        await carregar();
        if (!viva()) return;
        desenhar();
        if (r.unidades.some((u) => u.uc === f.uc)) abrir(f.uc); else ficha.close();
      } catch {
        botao.disabled = false;
        ficha.querySelector('.resultado').textContent = 'Não foi possível excluir. Tente de novo.';
      }
    }

    /* ---------- Cliques ---------- */
    caixa.onclick = (e) => {
      const perto = (s) => e.target.closest(s);
      if (perto('[data-uc]')) abrir(perto('[data-uc]').dataset.uc);
      else if (perto('[data-guardar]')) guardar();
      else if (perto('[data-organization]')) buscarNoOrganization();
      else if (perto('[data-recebidas]')) buscarRecebidas();
      else if (perto('[data-tentar]')) iniciar();
      /* 1.10.92 (revisão R1): o "✕" só tira da lista; a fatura do e-mail continua esperando e volta em "Buscar".
         Descartar no banco é outro botão e pede um segundo clique. */
      else if (perto('[data-tirar]')) {
        fila.splice(Number(perto('[data-tirar]').dataset.tirar), 1);
        recado = '';
        desenharEnvio();
        procurarRecebidas().then(() => { if (viva()) desenharEnvio(); }).catch(() => {});
      } else if (perto('[data-descartar]')) {
        const b = perto('[data-descartar]');
        if (!b.dataset.certeza) {
          b.dataset.certeza = '1';
          b.textContent = 'Descartar de vez?';
          setTimeout(() => { if (b.isConnected) { delete b.dataset.certeza; b.textContent = 'Descartar'; } }, 4000);
          return;
        }
        const fora = fila[Number(b.dataset.descartar)];
        if (!fora || b.disabled) return;
        b.disabled = true;
        b.textContent = 'Descartando…';
        // Revisão 1.10.97 (R2): o item só sai da lista depois que o banco confirmar o descarte.
        resolverRecebidas(fora.vindas, 'descartada')
          .then(() => { const i = fila.indexOf(fora); if (i > -1) fila.splice(i, 1); recado = 'Fatura do e-mail descartada.'; })
          .catch(() => { recado = 'Não foi possível descartar. Tente de novo.'; })
          .finally(() => { if (viva()) desenharEnvio(); });
      }
    };
    caixa.onchange = (e) => { if (e.target.type === 'file') doComputador(e.target.files); };
    caixa.oninput = (e) => {
      if (e.target.type === 'search') { busca = e.target.value; caixa.querySelector('.listas').innerHTML = listas(); }
    };
    caixa.ondragover = (e) => { if (e.target.closest('.soltar')) e.preventDefault(); };
    caixa.ondrop = (e) => { if (e.target.closest('.soltar')) { e.preventDefault(); doComputador(e.dataTransfer.files); } };
    ficha.onclick = (e) => { const b = e.target.closest('[data-apagar]'); if (b) apagar(b); };

    async function iniciar() {
      caixa.innerHTML = '<div class="quadro vazio"><p>Buscando as faturas…</p></div>';
      try {
        await carregar();
        if (!viva()) return;
        desenhar();
        if (!admin) return;
        await Promise.allSettled([procurarRecebidas(), procurarNoOrganization()]);
        if (viva() && (novas.length || recebidas.length)) desenharEnvio();
      } catch {
        if (viva() && hist) hist.innerHTML = '<div class="quadro vazio"><h3>Não foi possível carregar as faturas</h3></div>';
        if (viva()) caixa.innerHTML = '<div class="quadro vazio"><h3>Não foi possível carregar as faturas</h3><button type="button" class="botao" data-tentar>Tentar de novo</button></div>';
      }
    }
    iniciar();
  };
})(globalThis);
