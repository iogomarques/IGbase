/* Solar Monitoring: telas. Não mexe nas usinas. Só grava, pelas funções do banco, a marca de prioritária, a anotação da equipe (1.10.111)
   e os chamados de garantia (1.10.118).
   Os números são preparados em dados.js; o gráfico fica em grafico.js. */
(function () {
  'use strict';
  const M = SolarMonitoring;
  const { FABRICANTES, soma, semAcento } = M;
  const $ = (seletor) => document.querySelector(seletor);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icone = (nome, classe = '') => `<svg class="i ${classe}" aria-hidden="true"><use href="#i-${nome}"/></svg>`;
  const n = (v, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  const dm = (dia) => dia.split('-').reverse().slice(0, 2).join('/');
  const dma = (dia) => dia.split('-').reverse().join('/');
  const tipo = (u) => u.problema?.tipo ?? 'ok';
  const tela = { filtro: 'atencao', ordem: 'rendimento', ordemSit: 'prioridade', fila: [], tudo: false, vincular: false };
  const NO_CELULAR = 10; // linhas antes do botão "Mostrar mais" (só no celular)
  let dados = null;

  const GRUPOS = {
    todas: ['Todas', () => true],
    ok: ['Normais', (u) => !u.problema],
    atencao: ['Precisam de atenção', (u) => u.problema],
    falha: ['Com falha', (u) => tipo(u) === 'falha'],
    rede: ['Sem internet', (u) => tipo(u) === 'rede'],
    semchamado: ['Com problema, sem chamado', (u) => u.problema && !u.chamados.length],
    probchamado: ['Com problema, com chamado', (u) => u.problema && u.chamados.length > 0],
    okchamado: ['Normais, com chamado', (u) => !u.problema && u.chamados.length > 0],
    prioritarias: ['Prioritárias', (u) => u.prioritaria],
  };
  /* 1.10.119 (Iogo, 29/12/2026): cada linha de botões responde a uma pergunta, e as contas fecham:
     todas = normais + atenção; atenção = falha + sem internet = sem chamado + com chamado. */
  const LINHAS_FILTRO = [['Como a usina está agora', ['todas', 'ok', 'atencao', 'falha', 'rede']], ['Tem chamado aberto?', ['semchamado', 'probchamado', 'okchamado']], ['Escolhidas pela equipe', ['prioritarias']]];
  const doChamado = (chave) => ['semchamado', 'probchamado', 'okchamado'].includes(chave);
  // Frase abaixo dos botões: diz em palavras o que a lista mostra
  function explicarFiltro(filtro, lista, comChamados) {
    const q = (chave) => lista.filter(GRUPOS[chave][1]).length;
    const us = (x) => `${x} ${x === 1 ? 'usina' : 'usinas'}`;
    const das = () => `${q('atencao') === 1 ? 'Da' : 'Das'} ${us(q('atencao'))} com problema`;
    return {
      todas: () => `${us(q('todas'))}: ${q('ok')} ${q('ok') === 1 ? 'normal' : 'normais'} e ${q('atencao')} com problema.`,
      ok: () => `${us(q('ok'))} sem alarme no portal do fabricante.${comChamados && q('okchamado') ? ` Dessas, ${q('okchamado')} ainda ${q('okchamado') === 1 ? 'tem' : 'têm'} chamado aberto.` : ''}`,
      atencao: () => `${us(q('atencao'))} com problema: ${q('falha')} com falha e ${q('rede')} sem internet.${comChamados ? ` Dessas, ${q('semchamado')} sem chamado e ${q('probchamado')} com chamado aberto.` : ''}`,
      falha: () => `${us(q('falha'))} com alarme no portal do fabricante.`,
      rede: () => `${us(q('rede'))} sem enviar dados ao fabricante.`,
      semchamado: () => `${das()}, ${q('semchamado')} sem nenhum chamado aberto.`,
      probchamado: () => `${das()}, ${q('probchamado')} com chamado aberto.`,
      okchamado: () => `${us(q('okchamado'))} sem alarme no portal, mas com chamado ainda aberto. Confira se já dá para encerrar.`,
      prioritarias: () => `${us(q('prioritarias'))} que a equipe marcou para acompanhar de perto.`,
    }[filtro]();
  }

  const haTexto = (d) => (d === 0 ? 'Hoje' : d === 1 ? 'Ontem' : `Há ${n(d)} dias`);
  const desdeData = (u) => (u.problema.desde.slice(0, 4) === dados.hoje.slice(0, 4) ? dm(u.problema.desde) : dma(u.problema.desde));
  function desdeFrase(u) {
    if (u.ha === null) return 'O fabricante não informa desde quando.';
    return `${haTexto(u.ha)}${u.ha > 1 ? `, desde ${desdeData(u)}` : ''}.`;
  }
  function quando(momento) {
    const dia = M.diaLocal(momento);
    const hora = new Date(momento).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
    const dias = Math.round((Date.parse(dados.hoje) - Date.parse(dia)) / 86400000);
    return `${dias === 0 ? 'Hoje' : dias === 1 ? 'Ontem' : dm(dia)}, ${hora}`;
  }

  function visiveis() {
    const texto = semAcento($('#busca').value);
    const fontes = [...document.querySelectorAll('#fontes input:checked')].map((c) => c.value);
    const cidade = $('#cidade').value;
    return dados.usinas.filter((u) => fontes.includes(u.fonte) && (!cidade || u.cidade === cidade)
      && semAcento(`${u.nome} ${u.cidade} ${u.ecus.join(' ')}`).includes(texto));
  }

  const vazio = `<div class="vazio"><h3>Nada encontrado com esses filtros</h3>
    <button type="button" class="botao" data-limpar>Limpar filtros</button></div>`;
  const estrela = (u) => (u.prioritaria ? `<span class="estrela" title="Prioritária">${icone('estrela')}<span class="so-leitor">Prioritária: </span></span>` : '');
  const celulaUsina = (u) => `<td>${estrela(u)}<button type="button" class="nome">${esc(u.nome)}</button><small>${esc(u.cidade)}, ${FABRICANTES[u.fonte]}</small></td>`;
  const eRuim = (u, d) => tipo(u) === 'falha' && u.dias[d] !== null && u.esperado[d] !== null && u.dias[d] < u.esperado[d] * 0.8
    && (!u.problema.desde || dados.datas[d] >= u.problema.desde);

  /* ---------- Situação ---------- */
  function linhaCidade({ cidade, usinas, ruins }) {
    const ordem = { falha: 0, rede: 1, ok: 2 };
    const casas = [...usinas].sort((a, b) => ordem[tipo(a)] - ordem[tipo(b)]).map((u) => {
      const texto = esc(`${u.nome}: ${u.problema?.titulo ?? 'Normal'}`);
      return `<button type="button" class="casa ${tipo(u)}" data-id="${u.id}" title="${texto}" aria-label="${texto}">${u.problema ? icone(tipo(u)) : ''}</button>`;
    });
    return `<div><dt>${esc(cidade)}</dt><dd class="casas">${casas.join('')}</dd><dd class="suave num">${ruins ? `${ruins} de ${usinas.length}` : usinas.length}</dd></div>`;
  }

  function mapaCidades(lista) {
    const grupos = new Map();
    for (const u of lista) grupos.set(u.cidade, [...(grupos.get(u.cidade) ?? []), u]);
    const cidades = [...grupos].map(([cidade, usinas]) => ({ cidade, usinas, ruins: usinas.filter((u) => u.problema).length }))
      .sort((a, b) => b.ruins - a.ruins || b.usinas.length - a.usinas.length || a.cidade.localeCompare(b.cidade));
    const resto = cidades.slice(7);
    const classe = `cidades${lista.length > 60 ? ' densa' : ''}`;
    return `<dl class="${classe}">${cidades.slice(0, 7).map(linhaCidade).join('')}</dl>${resto.length
      ? `<details class="mais-cidades"><summary>Ver mais ${resto.length} ${resto.length === 1 ? 'cidade' : 'cidades'}</summary><dl class="${classe}">${resto.map(linhaCidade).join('')}</dl></details>` : ''}`;
  }

  /* ---------- Chamados de garantia (1.10.118) ----------
     Uma base só para a equipe (monit_chamados). Os e-mails dos fabricantes atualizam; só uma pessoa encerra. Texto de fora: sempre com esc(). */
  const ORIGENS = { ecori: 'Ecori', solaredge: 'SolarEdge', apsystems: 'APsystems', interno: 'Interno' };
  const STATUS = ['Aberto', 'Em Atendimento', 'Aguardando Retorno do Cliente', 'Aguardando Retorno do Fabricante', 'Troca em garantia aprovada', 'Aguardando equipamento', 'Equipamento enviado', 'Novo Logística Reversa'];
  function seloChamado(u) {
    if (!u.chamados.length) return '';
    const [c] = u.chamados;
    const mais = u.chamados.length > 1 ? ` e mais ${u.chamados.length - 1}` : '';
    return `<span class="selo-chamado${u.problema ? '' : ' normalizou'}">${u.problema ? `${esc(M.rotuloChamado(c))} · ${esc(c.status)}${mais}` : `Normalizou · chamado aberto${u.chamados.length > 1 ? ` (${u.chamados.length})` : ''}`}</span>`;
  }
  const opcoesUsina = (atual) => [...dados.usinas].sort((a, b) => a.nome.localeCompare(b.nome))
    .map((u) => `<option value="${u.id}"${u.id === atual ? ' selected' : ''}>${esc(u.nome)} (${FABRICANTES[u.fonte]})</option>`).join('');
  const tituloChamado = (c) => `<b>${esc(M.rotuloChamado(c))}</b> <span class="suave">${esc([ORIGENS[c.origem], c.painel].filter(Boolean).join(', '))}</span>`;
  const botaoEncerrar = (c) => `<button type="button" class="botao" data-encerrar="${c.id}">Encerrar chamado</button>`;

  // Chamados que chegaram sem dar para saber a usina. Só existe quando há algum; a lista só é montada quando aberta.
  function quadroVincular() {
    const fila = dados.chamadosSemUsina;
    if (!fila.length) return '';
    return `<details class="vincular quadro" ${tela.vincular ? 'open' : ''}><summary>Chamados para vincular à usina <span class="num">${fila.length}</span></summary>${tela.vincular ? `<ul>${fila.map((c) => `<li data-caixa>
      <div>${tituloChamado(c)}<p>${esc(c.status)}${c.assunto ? `. ${esc(c.assunto)}` : ''}</p>${c.ecu || c.serial ? `<p class="suave">${esc([c.ecu && `ECU ${c.ecu}`, c.serial && `Série ${c.serial}`].filter(Boolean).join('. '))}</p>` : ''}</div>
      <form data-vincular="${c.id}"><select name="usina" required aria-label="Usina do ${esc(M.rotuloChamado(c))}"><option value="" selected>Escolha a usina</option>${opcoesUsina()}</select>
        <button type="submit" class="botao cheio">Vincular</button>${botaoEncerrar(c)}</form></li>`).join('')}</ul>` : ''}</details>`;
  }

  // O status que veio do portal e não está na lista entra como opção, para nunca se perder
  const OUTRO = '__outro__';
  function campoStatus(atual) {
    const lista = STATUS.includes(atual) ? STATUS : [atual, ...STATUS];
    return `<label class="campo"><span>Status</span><select name="status">${lista.map((s) => `<option${s === atual ? ' selected' : ''}>${esc(s)}</option>`).join('')}<option value="${OUTRO}">Outro status…</option></select></label>
      <label class="campo" data-outro hidden><span>Escreva o status</span><input name="outro" maxlength="120" required disabled autocomplete="off"></label>`;
  }

  function chamadosDaFicha(u) {
    if (!dados.chamadosLigado) return '';
    const cancelar = '<button type="button" class="botao" data-cancelar>Cancelar</button>';
    const campos = (c) => `${campoStatus(c?.status ?? 'Aberto')}
      <label class="campo"><span>Resumo</span><textarea name="resumo" rows="3" maxlength="1000">${esc(c?.resumo ?? '')}</textarea></label>`;
    const itens = u.chamados.map((c) => `<li data-caixa>${tituloChamado(c)}
      <p><b>${esc(c.status)}</b> <span class="suave">Aberto em ${dma(M.diaLocal(c.aberto_em))}. Atualizado ${quando(c.atualizado_em).toLowerCase()}${c.atualizado_por ? ` por ${esc(c.atualizado_por)}` : ''}.</span></p>
      ${c.ultimo_email_em ? `<p class="suave">Última mensagem do fabricante em ${dma(M.diaLocal(c.ultimo_email_em))}.</p>` : ''}${c.resumo || c.assunto ? `<p class="resumo">${esc(c.resumo || c.assunto)}</p>` : ''}${c.serial ? `<p class="suave">Série ${esc(c.serial)}</p>` : ''}
      <div class="acoes-chamado">${c.origem === 'ecori' ? '<a class="botao" href="https://chat.mousemate.app/ecori-chamados" target="_blank" rel="noopener noreferrer">Abrir portal da Ecori</a>' : ''}<a class="botao" href="/solar-replacement/#chamado-${c.id}">Abrir no Replacement</a>${botaoEncerrar(c)}</div>
      <details><summary>Atualizar</summary><form data-chamado="${c.id}"><label class="campo"><span>Número</span><input name="numero" maxlength="40" autocomplete="off" value="${esc(c.numero ?? '')}"${c.numero ? ' required' : ''}></label>${campos(c)}<label class="campo"><span>Usina</span><select name="usina">${opcoesUsina(u.id)}</select></label>
        <div class="acoes-chamado"><button type="submit" class="botao cheio">Salvar chamado</button>${cancelar}</div></form></details></li>`);
    return `<section class="chamados" data-usina="${u.id}"><h3>Chamados</h3>${!u.problema && u.chamados.length ? '<p class="atraso">Esta usina voltou ao normal. Confira se o chamado já pode ser encerrado.</p>' : ''}
      ${itens.length ? `<ul>${itens.join('')}</ul>` : '<p class="suave">Nenhum chamado aberto para esta usina.</p>'}
      <details data-caixa><summary>+ Registrar chamado</summary><form data-chamado=""><label class="campo"><span>Origem</span><select name="origem">${Object.entries(ORIGENS).map(([k, t]) =>
        `<option value="${k}"${k === (u.fonte === 'solaredge' ? 'solaredge' : 'ecori') ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="campo"><span>Número (se já tiver)</span><input name="numero" maxlength="40" autocomplete="off"></label>${campos()}
        <div class="acoes-chamado"><button type="submit" class="botao cheio">Registrar chamado</button>${cancelar}</div></form></details>
      <p class="garantia"><a href="/solar-replacement/#nova-usina-${u.id}">Abrir garantia/troca no Replacement</a></p></section>`;
  }

  /* ---------- Rascunhos da ficha (1.10.120) ----------
     Salvar uma parte redesenha a ficha; o que estava digitado nas outras partes volta para o lugar. */
  const linhasIguais = (t) => t.replace(/\r\n?/g, '\n');
  const mudou = (campo) => (campo.options ? [...campo.options].some((o) => o.selected !== o.defaultSelected) : linhasIguais(campo.value) !== linhasIguais(campo.defaultValue));
  const digitados = (form) => [...form.elements].filter((c) => c.name && mudou(c));
  const chaveForm = (form) => (form.dataset.anotar ? 'nota' : `chamado ${form.dataset.chamado}`);
  const formsDaFicha = () => [...document.querySelectorAll('#ficha form')];
  const podeSairDaFicha = () => IGJanela.sair($('#ficha'), 'Há alterações não salvas nesta usina. Salve, ou clique de novo para sair sem salvar.');
  function conferirRascunho() {
    if (formsDaFicha().some((f) => digitados(f).length)) $('#ficha').dataset.alterado = '1';
    else IGJanela.limpar($('#ficha'));
  }
  function mostrarOutro(form, focar) {
    const caixa = form.querySelector('[data-outro]');
    if (!caixa) return;
    const campo = caixa.querySelector('input');
    caixa.hidden = campo.disabled = form.elements.status.value !== OUTRO;
    if (focar && !campo.disabled) campo.focus();
  }
  function redesenharFicha(id, salvo) {
    const ficha = $('#ficha'), altura = ficha.scrollTop, ativo = document.activeElement;
    const antes = formsDaFicha().filter((f) => f !== salvo).map((f) => ({ chave: chaveForm(f), aberto: f.closest('details')?.open,
      campos: digitados(f).map((c) => [c.name, c.value]), foco: f.contains(ativo) && ativo.name, cursor: ativo?.selectionStart }));
    abrirFicha(id);
    for (const { chave, aberto, campos, foco, cursor } of antes) {
      const form = formsDaFicha().find((f) => chaveForm(f) === chave);
      if (!form) continue; // chamado encerrado ou levado para outra usina
      if (aberto) form.closest('details').open = true;
      for (const [nome, valor] of campos) form.elements[nome].value = valor;
      mostrarOutro(form);
      if (!foco) continue;
      form.elements[foco].focus({ preventScroll: true });
      if (typeof cursor === 'number') form.elements[foco].setSelectionRange(cursor, cursor);
    }
    conferirRascunho();
    ficha.scrollTop = altura; // continua onde a pessoa estava
  }

  async function gravarChamado(funcao, parametros, botao) {
    const form = botao.closest('form');
    salvos += 1;
    const minha = vez, caixa = botao.closest('[data-caixa]'), naFicha = botao.closest('.chamados')?.dataset.usina;
    botao.disabled = true;
    if (form) form.inert = true; // nada é digitado no que já está sendo salvo
    let data, error;
    try {
      ({ data, error } = await db.rpc(funcao, parametros));
    } catch (falha) { error = falha; } // queda de rede
    if (minha !== vez || !dados) return; // trocou de conta enquanto salvava
    if (error) {
      const texto = error.code === '42501' ? 'Sem permissão para alterar.' : error.code === '22023' ? 'Número de chamado inválido. Confira e tente de novo.'
        : error.code === '23505' ? (/já está registrado/.test(error.message) ? `Este${error.message.slice(4)}.` : 'Este número já está registrado em outro chamado.')
          : 'Não foi possível salvar. Confira a internet e tente de novo.';
      IGJanela.aviso(texto, true);
      botao.disabled = false;
      if (form) form.inert = false;
      caixa.querySelector('.erro')?.remove();
      caixa.insertAdjacentHTML('beforeend', `<p class="erro" role="alert">${esc(texto)}</p>`);
      return;
    }
    const salvo = Array.isArray(data) ? data[0] : data;
    salvos += 1;
    M.ligarChamados(dados, [...dados.chamados.filter((c) => c.id !== salvo.id), salvo]);
    desenhar();
    // a pessoa pode ter fechado a ficha ou passado para outra usina enquanto salvava
    if (naFicha && $('#ficha').open && $('#ficha .chamados')?.dataset.usina === naFicha) redesenharFicha(naFicha, form);
    IGJanela.aviso(salvo.aberto ? 'Chamado salvo ✓' : 'Chamado encerrado');
  }

  // Encerrar pede dois cliques; o segundo só vale por 5 segundos
  function encerrar(botao) {
    clearTimeout(botao.relogio);
    if (botao.dataset.certeza) {
      delete botao.dataset.certeza;
      botao.textContent = 'Encerrar chamado'; // se a gravação falhar, volta a pedir os dois cliques
      gravarChamado('monit_encerrar_chamado', { p_chamado: Number(botao.dataset.encerrar), p_aberto: false }, botao);
      return;
    }
    botao.dataset.certeza = '1';
    botao.textContent = 'Clique de novo para encerrar';
    botao.relogio = setTimeout(() => { delete botao.dataset.certeza; botao.textContent = 'Encerrar chamado'; }, 5000);
  }

  // Dado do fabricante, sem dizer que é falha
  const textoZerada = (z) => `0 kWh nas últimas ${z.leituras} leituras de geração (${dm(z.de)} a ${dm(z.ate)})`;
  // Normal no portal, mas com um dado que merece ser visto (geração em zero ou aviso no e-mail da APsystems). Não é falha.
  const comObservacao = (u) => !u.problema && !!(u.zerada || u.avisoAps);
  const tituloEstado = (u) => (u.problema ? u.problema.titulo : comObservacao(u) ? `Normal no portal da ${FABRICANTES[u.fonte]}` : 'Funcionando normalmente');

  function linhaSituacao(u) {
    const p = u.problema;
    const maior = Math.max(...u.dias, 1);
    const mini = u.dias.map((v, d) => (v === null ? '<i class="sem"></i>' : `<i class="${eRuim(u, d) ? 'ruim' : ''}" style="height:${(v / maior) * 100}%"></i>`));
    const textoPerda = u.perda !== null ? (u.perda >= 0.5 ? `<div>${n(u.perda, 1)} kWh <small>por dia</small></div>` : '<span class="suave">Quase nada</span>')
      : `<span class="suave">${!p ? (comObservacao(u) ? 'Não calculada' : 'Nenhuma') : tipo(u) === 'rede' ? 'Sem como saber' : 'Ainda sem dados'}</span>`;
    const desde = !p ? '<span class="suave">Sem falhas</span>' : u.ha === null ? '<span class="suave">Início não informado</span>'
      : `<div>${haTexto(u.ha)} <small class="num">${desdeData(u)}</small></div>`;
    return `<tr data-id="${u.id}">${celulaUsina(u)}
      <td><div class="prob"><span class="selo ${tipo(u)}">${icone(tipo(u))}</span><div><b>${esc(tituloEstado(u))}</b>${p ? `<small${p.aps ? ' class="aps"' : ''}>${esc(p.curto)}</small>` : u.zerada ? `<small class="zerada">${textoZerada(u.zerada)}</small>` : ''}${u.avisoAps ? `<small class="zerada">${esc(u.avisoAps)}</small>` : ''}${seloChamado(u)}</div></div></td>
      <td data-l="Desde">${desde}</td>
      <td data-l="Geração"><div class="mini" aria-hidden="true">${mini.join('')}</div></td>
      <td class="dir num" data-l="Perda estimada">${textoPerda}</td><td class="seta">${icone('seta')}</td></tr>`;
  }

  function mudancasRecentes(lista) {
    const ids = new Set(lista.map((u) => u.id));
    const textos = { normal: ['ok', 'voltou ao normal'], alarme: ['falha', 'entrou em alarme'], sem_rede: ['rede', 'ficou sem internet'] };
    const itens = dados.mudancas.filter((m) => ids.has(m.usina_id)).slice(0, 6).map((m) => {
      const [t, frase] = textos[m.para] ?? ['rede', 'deixou de informar a situação'];
      return `<li data-id="${m.usina_id}"><span class="selo ${t}">${icone(t)}</span><span><button type="button" class="nome">${esc(m.nome)}</button> ${frase}.<br>
        <span class="suave">${quando(m.detectada_em)}</span></span></li>`;
    });
    return `<section class="mudou"><h2>O que mudou nos últimos 7 dias</h2>${itens.length ? `<ol>${itens.join('')}</ol>`
      : '<p class="nota">Nenhuma usina mudou de situação.</p>'}</section>`;
  }

  /* Ordenar a lista de situação (pedidos do Iogo, 19 e 29/12/2026): pela caixa "Ordenar por" ou clicando no cabeçalho.
     Cada clique passa para a próxima ordem da coluna; depois da última, volta ao padrão, por gravidade. */
  const porPrioridade = (a, b) => (b.problema?.peso ?? 0) - (a.problema?.peso ?? 0) || observada(b) - observada(a)
    || (b.perda ?? -1) - (a.perda ?? -1) || (b.ha ?? -1) - (a.ha ?? -1) || a.nome.localeCompare(b.nome);
  const observada = (u) => !u.problema && !!(u.zerada || u.avisoAps); // as normais com observação vêm antes das outras normais
  const inicioFalha = (u) => (u.problema && u.ha !== null ? u.ha : null); // dias desde o início; null = sem falha ou sem data
  const porDesde = (recente) => (a, b) => {
    const x = inicioFalha(a), y = inicioFalha(b);
    if (x === null || y === null) return (x === null) - (y === null) || !!b.problema - !!a.problema || a.nome.localeCompare(b.nome);
    return (recente ? x - y : y - x) || a.nome.localeCompare(b.nome);
  };
  const primeiro = (...tipos) => (a, b) => tipos.indexOf(tipo(a)) - tipos.indexOf(tipo(b));
  const semRede = (u) => u.problema?.titulo === 'Sem internet';
  const ORDENS_SIT = {
    prioridade: ['Gravidade (padrão)', porPrioridade],
    rede: ['Sem internet primeiro', (a, b) => primeiro('rede', 'falha', 'ok')(a, b)
      || (tipo(a) === 'rede' ? semRede(b) - semRede(a) || (b.ha ?? -1) - (a.ha ?? -1) || a.nome.localeCompare(b.nome) : porPrioridade(a, b))],
    falha: ['Com falha primeiro', (a, b) => primeiro('falha', 'rede', 'ok')(a, b) || porPrioridade(a, b)],
    perda: ['Maior perda estimada', (a, b) => (a.perda === null) - (b.perda === null) || (b.perda ?? 0) - (a.perda ?? 0) || porPrioridade(a, b)],
    desde: ['Desde: mais recente', porDesde(true)],
    'desde-antiga': ['Desde: mais antiga', porDesde(false)],
    nome: ['Nome: A a Z', (a, b) => a.nome.localeCompare(b.nome)],
    'nome-za': ['Nome: Z a A', (a, b) => b.nome.localeCompare(a.nome)],
  };
  const COLUNAS = { nome: ['nome', 'nome-za'], situacao: ['rede', 'falha'], desde: ['desde', 'desde-antiga'], perda: ['perda'] };
  const proximaOrdem = (coluna, atual) => { const c = [...COLUNAS[coluna], 'prioridade']; return c[(c.indexOf(atual) + 1) % c.length]; };
  const SENTIDO = { nome: 'ascending', 'nome-za': 'descending', desde: 'descending', 'desde-antiga': 'ascending', perda: 'descending', prioridade: 'descending', rede: 'other', falha: 'other' };
  function cabecalho(chave, rotulo, classe = '') {
    const ordem = tela.ordemSit;
    const atual = COLUNAS[chave].includes(ordem) || (chave === 'situacao' && ordem === 'prioridade') ? SENTIDO[ordem] : null;
    const seta = !atual ? '↕' : ['nome-za', 'desde-antiga'].includes(ordem) ? '↑' : '↓';
    return `<th${classe ? ` class="${classe}"` : ''}${atual ? ` aria-sort="${atual}"` : ''}><button type="button" class="ordenar-col" data-ordenar="${chave}">${rotulo} <span aria-hidden="true">${seta}</span></button></th>`;
  }

  function desenharSituacao(lista) {
    const conta = (t) => lista.filter((u) => tipo(u) === t).length;
    const ruins = lista.length - conta('ok');
    const titulo = !lista.length ? 'Nenhuma usina encontrada' : ruins === 0 ? 'Todas as usinas estão normais'
      : `${ruins} de ${lista.length} ${lista.length === 1 ? 'usina' : 'usinas'} ${ruins === 1 ? 'precisa' : 'precisam'} de atenção`;
    const comChamados = dados.chamados.length > 0; // sem nenhum chamado aberto, a tela fica como sempre foi
    const abertos = lista.filter(GRUPOS.semchamado[1]).length;
    const quebra = comChamados && ruins ? `<p class="quebra"><b class="num">${abertos}</b> sem chamado · <b class="num">${ruins - abertos}</b> com chamado aberto</p>` : '';
    const comPerda = lista.filter((u) => u.perda !== null);
    const perdido = soma(comPerda.map((u) => u.perda));
    const partes = [['falha', 'Com falha'], ['rede', 'Sem internet'], ['ok', 'Normais']];
    // Quem busca uma usina normal estando em "Precisam de atenção" deve achá-la
    const escolhido = !comChamados && doChamado(tela.filtro) ? 'atencao' : tela.filtro;
    const filtro = $('#busca').value.trim() && !lista.some(GRUPOS[escolhido][1]) ? 'todas' : escolhido;
    const linhas = lista.filter(GRUPOS[filtro][1]).sort(ORDENS_SIT[tela.ordemSit][1]);
    tela.fila = linhas.map((u) => u.id);
    const botao = (chave) => `<button type="button" data-filtro="${chave}" aria-pressed="${chave === filtro}">
      ${['falha', 'rede', 'ok'].includes(chave) ? icone(chave, chave) : chave === 'prioritarias' ? icone('estrela', 'estrela') : ''}${GRUPOS[chave][0]} <span class="num">${lista.filter(GRUPOS[chave][1]).length}</span></button>`;
    const botoes = LINHAS_FILTRO.filter(([, chaves]) => comChamados || !chaves.some(doChamado)).map(([pergunta, chaves]) =>
      `<div class="grupo-filtro"><p aria-hidden="true">${pergunta}</p><div class="filtros" role="group" aria-label="${pergunta}">${chaves.map(botao).join('')}</div></div>`);
    const ultima = dados.leituras.map((l) => l.quando).filter(Boolean).sort().at(-1);

    $('#situacao').innerHTML = `<div class="abertura"><div class="frase"><h2>${titulo}</h2>${quebra}
        ${perdido >= 1 ? `<p>${comPerda.length === 1 ? 'A que tem' : 'As que têm'} falha ${comPerda.length === 1 ? 'deixa' : 'deixam'} de gerar cerca de <b class="num">${n(perdido)} kWh por dia</b>.</p>` : ''}
        <div class="partes" aria-hidden="true">${partes.map(([t]) => (conta(t) ? `<i style="flex:${conta(t)};background:var(--m-${t})"></i>` : '')).join('')}</div>
        <dl class="legenda">${partes.map(([t, nome]) => `<div><dt><i style="background:var(--m-${t})"></i>${nome}</dt><dd class="num">${conta(t)}</dd></div>`).join('')}</dl>
        <p class="rodape">${ultima ? `Última leitura: ${quando(ultima).toLowerCase()}. ` : ''}Próxima ${M.proximaLeitura(new Date())}.</p></div>
      <div class="detalhe"><h3>Usinas por cidade</h3><p class="suave">Cada quadrado é uma usina. Clique para abrir.</p>${mapaCidades(lista)}</div></div>
      <div class="linha-titulo"><div class="grupos-filtro">${botoes.join('')}</div></div>
      <div class="linha-explica"><p class="explica" role="status">${explicarFiltro(filtro, lista, comChamados)}</p>
        <label class="ordenar ordenar-sit"><span>Ordenar por</span><select id="ordem-sit">${Object.entries(ORDENS_SIT).map(([k, [t]]) =>
          `<option value="${k}"${k === tela.ordemSit ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="quadro${tela.tudo ? '' : ' curta'}">${linhas.length ? `<table><thead><tr>${cabecalho('nome', 'Usina')}${cabecalho('situacao', 'Situação')}${cabecalho('desde', 'Desde')}<th>Geração por dia</th>${cabecalho('perda', 'Perda estimada', 'dir')}
        <th aria-label="Abrir"></th></tr></thead><tbody>${linhas.map(linhaSituacao).join('')}</tbody></table>${!tela.tudo && linhas.length > NO_CELULAR
    ? `<button type="button" class="mostrar-mais" data-tudo>Mostrar mais ${linhas.length - NO_CELULAR}</button>` : ''}` : vazio}</div>
      ${quadroVincular()}${mudancasRecentes(lista)}`;
  }

  /* ---------- Geração ---------- */
  const ORDENS = {
    rendimento: ['Menor rendimento', (a, b) => a.rende - b.rende || a.nome.localeCompare(b.nome)],
    total: ['Maior geração', (a, b) => b.total - a.total],
    nome: ['Nome', (a, b) => a.nome.localeCompare(b.nome)],
  };

  function desenharGeracao(lista) {
    const ultimoDia = dados.datas.at(-1);
    const mes = ultimoDia.slice(0, 7);
    const doMes = dados.datas.map((d, i) => i).filter((i) => dados.datas[i].startsWith(mes));
    const nomeMes = new Date(`${mes}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long' });
    const linhasDados = lista.map((u) => {
      const lidos = doMes.map((i) => u.dias[i]).filter((v) => v !== null);
      const total = soma(lidos);
      return { ...u, total, lidos: lidos.length, rende: lidos.length && u.kwp ? total / lidos.length / u.kwp : Infinity };
    }).sort(ORDENS[tela.ordem][1]);
    const comDados = linhasDados.filter((u) => u.rende < Infinity);
    const normal = comDados.length ? M.mediana(comDados.map((u) => u.rende)) : 0;
    const maior = Math.max(...comDados.map((u) => u.rende), normal, 0.01);
    const baixa = (u) => u.rende < normal * 0.85;
    const fracas = linhasDados.filter(baixa).length;
    const linhas = linhasDados.map((u) => `<tr data-id="${u.id}" class="${baixa(u) ? 'baixa' : ''}">${celulaUsina(u)}
      <td class="dir num" data-l="Potência">${n(u.kwp, 1)} kWp</td>
      <td class="dir num" data-l="Geração">${u.lidos ? `${n(u.total)} kWh` : '<span class="suave">Sem dados</span>'}</td>
      <td class="dir num" data-l="Dias lidos">${u.lidos} de ${doMes.length}</td>
      <td data-l="kWh por kWp">${u.rende < Infinity ? `<div class="barra"><div><i style="width:${(u.rende / maior) * 100}%"></i><u style="left:${(normal / maior) * 100}%"></u></div><span class="num">${n(u.rende, 2)}</span></div>`
    : `<span class="suave">${tipo(u) === 'rede' ? 'Sem internet no período' : 'Aguardando a leitura'}</span>`}</td></tr>`);

    // Só os dias em que quase todas as usinas já enviaram os dados: os outros pareceriam uma queda
    const lidasNoDia = doMes.map((i) => lista.filter((u) => u.dias[i] !== null));
    const maisLidas = Math.max(...lidasNoDia.map((l) => l.length), 0);
    const pontos = doMes.map((i, k) => {
      const comparaveis = lidasNoDia[k].filter((u) => u.esperado[i] !== null);
      return { completo: lidasNoDia[k].length > 0 && lidasNoDia[k].length >= maisLidas * 0.8, rotulo: dm(dados.datas[i]), valor: soma(lidasNoDia[k].map((u) => u.dias[i])),
        esperado: comparaveis.length >= lidasNoDia[k].length * 0.9 ? soma(comparaveis.map((u) => u.esperado[i])) : null };
    }).filter((p) => p.completo);
    const fontes = new Set(lista.map((u) => u.fonte));

    $('#geracao').innerHTML = `<div class="abertura"><div class="frase"><h2>${n(soma(linhasDados.map((u) => u.total)))} kWh gerados em ${nomeMes}</h2>
        <p>De 1º a ${dma(ultimoDia)}, somando ${n(linhasDados.filter((u) => u.lidos).length)} de ${n(lista.length)} usinas com dados.</p>
        ${fracas ? `<p><b>${fracas} ${fracas === 1 ? 'usina rendeu' : 'usinas renderam'}</b> pelo menos 15% menos que o normal do grupo.</p>` : ''}
        <p class="rodape">${[fontes.has('solaredge') && 'SolarEdge: atualizada todo dia.', fontes.has('apsystems') && 'APsystems: todo dia 2.'].filter(Boolean).join(' ')}</p></div>
      <div class="detalhe"><h3>Geração por dia, em kWh</h3>${pontos.length ? `<p class="chave"><span><i style="background:var(--m-ok)"></i>Geração</span><span><i class="traco"></i>Esperado para o sol do dia</span></p>
        <div id="grafico-frota"></div>` : '<p class="nota">Ainda não há geração lida neste mês para estas usinas.</p>'}</div></div>
      <div class="linha-titulo"><h2>Rendimento de cada usina</h2><label class="ordenar"><span>Ordenar por</span><select id="ordem">${Object.entries(ORDENS).map(([k, [t]]) =>
    `<option value="${k}"${k === tela.ordem ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="quadro">${linhas.length ? `<table><thead><tr><th>Usina</th><th class="dir">Potência</th><th class="dir">Geração no mês</th>
        <th class="dir">Dias lidos</th><th class="rendimento">kWh por kWp, por dia</th></tr></thead><tbody>${linhas.join('')}</tbody></table>` : vazio}</div>
      <p class="nota">Dividir a geração pelo tamanho da usina permite comparar uma pequena com uma grande. A linha tracejada marca o normal do grupo: ${n(normal, 2)} kWh por kWp.
        O esperado é uma estimativa: quanto renderam, no mesmo dia, as usinas normais da mesma cidade.</p>`;
    if (pontos.length) desenharColunas($('#grafico-frota'), pontos, 230);
  }

  /* ---------- Ficha da usina ---------- */
  /* 1.10.121: o que veio no último e-mail diário da APsystems (portal EMA). Texto dela traduzido, sem causa deduzida.
     1.10.123: também para usina normal ou sem internet. O "o que fazer" do 1º motivo só fica de fora quando já está no quadro da falha. */
  function diagnosticoAps(u) {
    const d = u.diagnostico;
    if (!d) return '';
    const contato = d.contatos.length ? `<p class="contato-aps">${d.contatos.map((c) => `Último contato${d.contatos.length > 1 ? ` da ECU ${esc(c.ecu)}` : ''} no e-mail da APsystems de ${dm(d.data)}: <b class="num">${dma(c.dia)}</b>.`).join('<br>')}</p>` : '';
    if (!d.grupos.length) return contato;
    return `${contato}<section class="diagnostico"><h3>Diagnóstico da APsystems (e-mail de ${dm(d.data)})</h3>
      <ul>${d.grupos.map((g, i) => `<li><b>${esc(g.titulo)}</b> <span class="suave">${esc(g.quantos)}</span>
        <ul class="micros num">${g.itens.map((item) => `<li>${esc(M.textoItemAps(item))}</li>`).join('')}</ul>${i || !u.problema?.aps ? `<p>O que a APsystems indica: ${esc(g.fazer)}</p>` : ''}</li>`).join('')}</ul>
      <p class="suave">É a foto do fim daquele dia, enviada pela APsystems. A situação da usina vem da última leitura e pode já ter mudado.</p></section>`;
  }

  // Alerta da SolarEdge: peça, número de série, erros e quando aconteceu pela última vez
  const detalhesAlerta = (a) => `<span class="detalhes-alerta">${esc(a.detalhes)}${a.ultima ? ` · Última ocorrência em ${dma(a.ultima)}` : ''}</span>`;

  function mensagemCliente(u) {
    const p = u.problema;
    if (p.titulo === 'Sem internet') {
      return `Olá! Aqui é da IG Solar. ${p.desde ? `Desde ${desdeData(u)} o` : 'O'} monitoramento da usina de ${u.nome} está sem internet, e não conseguimos acompanhar a geração. `
        + 'O Wi-Fi foi trocado ou desligado? Se a senha mudou, nos avise que ajudamos a reconectar.';
    }
    return `Olá! Aqui é da IG Solar. Nosso monitoramento encontrou um aviso na usina de ${u.nome}${p.desde ? `, desde ${desdeData(u)}` : ''}. `
      + 'Vamos verificar e gostaríamos de combinar uma visita. Qual o melhor dia e horário?';
  }

  function abrirFicha(id) {
    const u = dados.usinas.find((x) => x.id === Number(id));
    if (!u) return;
    const p = u.problema;
    const ultimo = u.dias.reduce((m, v, i) => (v === null ? m : i), -1);
    const validos = u.dias.filter((v) => v !== null);
    const media = validos.length ? soma(validos) / validos.length : null;
    const medida = (nome, valor, apoio) => `<div><dt>${nome}</dt><dd class="num">${valor}<small>${apoio}</small></dd></div>`;
    const fila = tela.fila.includes(u.id) ? tela.fila : dados.usinas.map((x) => x.id);
    const pos = fila.indexOf(u.id);
    const vizinha = (passo, nome, desenho) => `<button type="button" class="quadrado" data-vai="${fila[pos + passo] ?? ''}" aria-label="${nome}" title="${nome}" ${fila[pos + passo] === undefined ? 'disabled' : ''}>${icone(desenho)}</button>`;
    const outros = u.avisos; // sem a ocorrência principal, que já é o título do quadro
    const perda = u.perda !== null ? (u.perda >= 0.5 ? [`${n(u.perda, 1)} kWh`, 'por dia'] : ['Quase nada', 'por dia'])
      : !p ? (comObservacao(u) ? ['Não calculada', 'normal no portal'] : ['Nenhuma', 'tudo certo']) : ['Sem dados', tipo(u) === 'rede' ? 'sem internet' : 'aguardando leitura'];
    $('#ficha').innerHTML = `<div class="barra-ficha"><p><b title="${esc(u.nome)}">${esc(u.nome)}</b><span class="suave num">${pos + 1} de ${fila.length}</span></p>${vizinha(-1, 'Usina anterior', 'volta')}${vizinha(1, 'Próxima usina', 'seta')}
        <button type="button" class="quadrado" aria-label="Fechar" title="Fechar" data-fechar>${icone('fechar')}</button></div>
      <h2 id="ficha-nome" tabindex="-1" autofocus>${esc(u.nome)}</h2><p class="suave">${esc(u.cidade)}. ${FABRICANTES[u.fonte]}, ${n(u.kwp, 1)} kWp${u.ecus.length ? `. ECU ${esc(u.ecus.join(', '))}` : ''}.</p>
      <div class="estado ${tipo(u)}">${icone(tipo(u))}<div><b>${esc(tituloEstado(u))}</b>${p?.detalhes ? detalhesAlerta(p) : ''}${p ? `${desdeFrase(u)} ${esc(p.fazer)}` : `Nenhuma falha aberta na última leitura.${u.zerada ? ` ${textoZerada(u.zerada)}.` : ''}${u.avisoAps ? ' O último e-mail da APsystems trouxe os avisos abaixo.' : ''}`}
        ${outros.length ? `<p class="outros-alertas">${p?.detalhes ? 'Outros alertas abertos na SolarEdge' : 'Alertas abertos na SolarEdge'}:</p><ul>${outros.map((a) => `<li><b>${esc(a.titulo)}</b>, desde ${dma(a.desde)}${detalhesAlerta(a)}${esc(a.fazer)}</li>`).join('')}</ul>` : ''}</div></div>
      ${diagnosticoAps(u)}
      ${u.pistas.length ? `<section class="pistas"><h3>O que os dados mostram</h3><ul>${u.pistas.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <p class="suave">Contas feitas com os dados da APsystems e da SolarEdge. O esperado vem das usinas normais da mesma cidade no mesmo dia.</p></section>` : ''}
      ${acompanhamento(u)}${chamadosDaFicha(u)}
      <dl class="medidas">${medida('Última geração', ultimo < 0 ? 'Sem dados' : `${n(u.dias[ultimo], 1)} kWh`, ultimo < 0 ? 'no período' : dm(dados.datas[ultimo]))}
        ${medida('Média por dia', media === null ? 'Sem dados' : `${n(media, 1)} kWh`, `${validos.length} ${validos.length === 1 ? 'dia lido' : 'dias lidos'}`)}
        ${medida('Rendimento', media === null || !u.kwp ? 'Sem dados' : n(media / u.kwp, 2), 'kWh por kWp')}
        ${medida('Perda estimada', ...perda)}</dl>
      <section><h3>Geração por dia, em kWh</h3>${validos.length ? `<p class="chave"><span><i style="background:var(--m-ok)"></i>Geração</span>
        ${u.dias.some((v, d) => eRuim(u, d)) ? '<span><i style="background:var(--m-falha)"></i>Abaixo do esperado</span>' : ''}<span><i class="traco"></i>Esperado</span></p><div id="grafico-usina"></div>`
    : '<p class="nota">Nenhum dia lido nesse período.</p>'}</section>
      ${p ? `<section><h3>Mensagem para o cliente</h3><div class="mensagem"><p id="texto-cliente">${esc(mensagemCliente(u))}</p>
        <button type="button" class="botao" data-copiar><span class="copia-icone" aria-hidden="true"><svg class="clipe" viewBox="0 0 20 20"><rect x="6.5" y="6.5" width="10" height="10" rx="2.5"/>
        <path d="M13.5 6.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v7A1.5 1.5 0 0 0 5 13.5h1.5"/></svg><svg class="certo" viewBox="0 0 20 20"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg></span>
        <span>Copiar mensagem</span></button></div></section>` : ''}`;
    IGJanela.limpar($('#ficha'));
    if (!$('#ficha').open) $('#ficha').showModal();
    $('#ficha').scrollTop = 0;
    if (validos.length) desenharColunas($('#grafico-usina'), u.dias.map((valor, d) => ({ rotulo: dm(dados.datas[d]), valor, esperado: u.esperado[d], ruim: eRuim(u, d) })));
  }

  /* 1.10.111: prioritária (e-mail a cada mudança, depois de cada leitura) e anotação que a equipe vê na ficha e nos e-mails */
  function acompanhamento(u) {
    const autor = u.notaPor ? ` Por ${esc(u.notaPor)}${u.notaEm ? `, ${quando(u.notaEm).toLowerCase()}` : ''}.` : '';
    return `<section class="acompanha"><div class="linha-prioritaria"><div><h3>Usina prioritária</h3>
        <p class="suave">${u.prioritaria ? 'Cada mudança desta usina vai por e-mail, depois de cada leitura.' : 'Marque para receber um e-mail a cada mudança, como numa usina recém-instalada.'}</p></div>
        <button type="button" class="botao${u.prioritaria ? ' cheio' : ''}" data-prioritaria="${u.id}" aria-pressed="${u.prioritaria}">${icone('estrela')}${u.prioritaria ? 'Prioritária' : 'Marcar como prioritária'}</button></div>
      <form class="anotar" data-anotar="${u.id}"><label for="nota-texto"><b>Anotação da equipe</b> <span class="suave">(o que já se sabe, visita marcada, peça trocada)</span></label>
        <textarea id="nota-texto" name="texto" maxlength="500" rows="2">${esc(u.nota ?? '')}</textarea>
        <div><button type="submit" class="botao">Salvar anotação</button><small class="suave">${u.nota ? autor : 'Aparece no e-mail junto com o aviso.'}</small></div></form></section>`;
  }

  async function gravar(funcao, parametros, u, mudar, form) {
    salvos += 1;
    if (form) form.inert = true;
    let error;
    try {
      ({ error } = await db.rpc(funcao, parametros));
    } catch (falha) { // revisão M1: queda de rede lança em vez de devolver { error }
      error = falha;
    }
    // revisão M1: a pessoa pode ter fechado a ficha ou passado para outra usina enquanto salvava
    const mesma = $('#ficha').open && $('#ficha [data-prioritaria]')?.dataset.prioritaria === String(u.id);
    if (error) {
      const texto = error.code === '42501' ? 'Sem permissão para alterar.' : 'Não foi possível salvar. Confira a internet e tente de novo.';
      IGJanela.aviso(texto, true);
      if (form) form.inert = false;
      if (!mesma) return;
      const caixa = $('#ficha .acompanha');
      caixa.querySelectorAll('[disabled]').forEach((b) => { b.disabled = false; });
      caixa.querySelector('.erro')?.remove();
      caixa.insertAdjacentHTML('beforeend', `<p class="erro" role="alert">${texto}</p>`);
      return;
    }
    salvos += 1;
    Object.assign(dados.usinas.find((x) => x.id === u.id) ?? u, mudar);
    desenhar(); // revisão M1: a estrela aparece nas abas Situação e Geração
    if (mesma) redesenharFicha(u.id, form);
    IGJanela.aviso('Salvo ✓');
  }

  async function copiar(botao) {
    const rotulo = botao.lastElementChild;
    try {
      await navigator.clipboard.writeText($('#texto-cliente').textContent);
      botao.dataset.feito = '';
      rotulo.textContent = 'Mensagem copiada';
    } catch {
      getSelection().selectAllChildren($('#texto-cliente'));
      rotulo.textContent = 'Texto selecionado: use Ctrl+C';
    }
    IGJanela.aviso(rotulo.textContent);
    setTimeout(() => { delete botao.dataset.feito; rotulo.textContent = 'Copiar mensagem'; }, 2200);
  }

  /* ---------- Montagem ---------- */
  function desenhar() {
    const lista = visiveis();
    $('#abrir-filtros span').textContent = lista.length === dados.usinas.length ? 'Buscar' : 'Filtro ligado';
    desenharSituacao(lista);
    desenharGeracao(lista);
  }

  function prepararFiltros() {
    const escolhida = $('#cidade').value;
    const desligadas = [...document.querySelectorAll('#fontes input:not(:checked)')].map((c) => c.value);
    $('#cidade').innerHTML = `<option value="">Todas</option>${[...new Set(dados.usinas.map((u) => u.cidade))].sort((a, b) => a.localeCompare(b)).map((c) => `<option>${esc(c)}</option>`).join('')}`;
    $('#cidade').value = escolhida;
    if ($('#cidade').selectedIndex < 0) $('#cidade').value = '';
    $('#fontes').innerHTML = `<legend>Fabricante</legend>${dados.leituras.map(({ fonte }) => `<label><input type="checkbox" value="${fonte}" ${desligadas.includes(fonte) ? '' : 'checked'}>
      ${FABRICANTES[fonte]}<span class="num">${dados.usinas.filter((u) => u.fonte === fonte).length}</span></label>`).join('')}`;
    $('#leituras').innerHTML = `<b>Última leitura</b><dl>${dados.leituras.map((l) => `<dt>${FABRICANTES[l.fonte]}</dt><dd class="num">${l.quando ? quando(l.quando) : 'Nenhuma'}</dd>`).join('')}</dl>`;
    const atrasadas = dados.leituras.filter((l) => l.atrasada).map((l) => FABRICANTES[l.fonte]);
    const recados = [atrasadas.length && `A leitura da ${atrasadas.join(' e da ')} está atrasada. A situação abaixo pode estar desatualizada.`, dados.atrasoAps].filter(Boolean);
    $('#atraso').hidden = !recados.length;
    $('#atraso').textContent = recados.join(' ');
  }

  const semFiltro = (aba) => aba.id === 't-avisos'; // 1.10.113: Créditos e Histórico saíram (dependem das faturas, parte do plano pago)
  function trocarAba(aba) {
    for (const b of document.querySelectorAll('[role=tab]')) {
      const ativa = b === aba;
      b.setAttribute('aria-selected', ativa);
      b.tabIndex = ativa ? 0 : -1;
      $(`#${b.getAttribute('aria-controls')}`).hidden = !ativa;
    }
    $('#filtros').hidden = semFiltro(aba);
  }

  document.addEventListener('input', (e) => {
    if (!dados) return;
    if (e.target.id === 'ordem-sit') {
      tela.ordemSit = e.target.value;
      desenharSituacao(visiveis());
      $('#ordem-sit').focus();
    } else if (e.target.id === 'ordem') {
      tela.ordem = e.target.value;
      desenharGeracao(visiveis());
      $('#ordem').focus();
    } else if (e.target.closest('#filtros')) desenhar();
    else if (e.target.closest('#ficha')) conferirRascunho();
  });
  document.addEventListener('change', (e) => {
    if (!e.target.closest('#ficha form')) return;
    if (e.target.name === 'status') mostrarOutro(e.target.form, true);
    conferirRascunho();
  });
  // Arrastar para copiar o nome ou a cidade termina num clique na linha: não é para abrir a ficha
  function selecionando(linha, e) {
    const s = getSelection();
    return !e.target.closest('button') && !!s.toString().trim() && s.containsNode(linha, true);
  }
  document.addEventListener('click', (e) => {
    const perto = (seletor) => e.target.closest(seletor);
    if (perto('[data-ordenar]')) {
      const chave = perto('[data-ordenar]').dataset.ordenar;
      tela.ordemSit = proximaOrdem(chave, tela.ordemSit);
      desenharSituacao(visiveis());
      $(`[data-ordenar=${chave}]`).focus();
    } else if (perto('[data-filtro]')) {
      tela.filtro = perto('[data-filtro]').dataset.filtro;
      tela.tudo = false;
      desenharSituacao(visiveis());
      $(`[data-filtro=${tela.filtro}]`).focus();
    } else if (perto('[data-tudo]')) {
      tela.tudo = true;
      desenharSituacao(visiveis());
      document.querySelectorAll('#situacao tbody .nome')[NO_CELULAR].focus({ preventScroll: true });
    } else if (perto('#abrir-filtros')) {
      const aberto = $('.lateral').classList.toggle('buscando');
      $('#abrir-filtros').setAttribute('aria-expanded', aberto);
      if (aberto) $('#busca').focus();
    } else if (perto('[data-id]')) {
      if (!selecionando(perto('[data-id]'), e)) abrirFicha(perto('[data-id]').dataset.id);
    } else if (perto('[data-vai]')) {
      if (!podeSairDaFicha()) return;
      const rotulo = perto('[data-vai]').getAttribute('aria-label');
      abrirFicha(perto('[data-vai]').dataset.vai);
      $(`#ficha [aria-label="${rotulo}"]:enabled`)?.focus(); // dá para seguir de usina em usina pelo teclado
    } else if (perto('[data-cancelar]')) {
      const form = perto('form'), caixa = form.closest('details');
      form.reset();
      mostrarOutro(form);
      caixa.querySelector('.erro')?.remove();
      caixa.open = false;
      caixa.querySelector('summary').focus();
      conferirRascunho();
    }
    else if (perto('[data-copiar]')) copiar(perto('[data-copiar]'));
    else if (perto('[data-prioritaria]')) {
      const botao = perto('[data-prioritaria]');
      const u = dados.usinas.find((x) => x.id === Number(botao.dataset.prioritaria));
      botao.disabled = true;
      gravar('monit_marcar_prioritaria', { p_usina: u.id, p_valor: !u.prioritaria }, u, { prioritaria: !u.prioritaria });
    }
    else if (perto('[data-encerrar]')) encerrar(perto('[data-encerrar]'));
    else if (perto('.vincular>summary')) {
      e.preventDefault(); // a lista é montada só ao abrir
      tela.vincular = !tela.vincular;
      desenharSituacao(visiveis());
      $('.vincular>summary').focus();
    } else if (perto('[role=tab]')) trocarAba(perto('[role=tab]'));
    else if (perto('#ficha a[data-ig-href^="/solar-replacement/"]')) { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !podeSairDaFicha()) e.preventDefault(); } // 1.10.122: sai da página (shared/navegacao.js guarda o endereço em data-ig-href)
    else if (perto('[data-fechar]')) { if (podeSairDaFicha()) $('#ficha').close(); }
    else if (perto('[data-limpar]')) {
      $('#busca').value = '';
      $('#cidade').value = '';
      document.querySelectorAll('#fontes input').forEach((c) => { c.checked = true; });
      tela.filtro = 'todas';
      desenhar();
    }
  });
  document.addEventListener('submit', (e) => {
    const chamado = e.target.closest('[data-chamado],[data-vincular]');
    if (chamado) {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(chamado)), botao = chamado.querySelector('[type=submit]');
      const status = v.status === OUTRO ? v.outro : v.status;
      if (chamado.dataset.vincular) gravarChamado('monit_vincular_chamado', { p_chamado: Number(chamado.dataset.vincular), p_usina: Number(v.usina) }, botao);
      else if (chamado.dataset.chamado) {
        const numero = mudou(chamado.elements.numero) ? { p_numero: v.numero } : {}; // sem mexer, o número do portal fica como está
        gravarChamado('monit_salvar_chamado', { p_id: Number(chamado.dataset.chamado), p_usina: Number(v.usina), p_status: status, p_resumo: v.resumo, ...numero }, botao);
      }
      else gravarChamado('monit_salvar_chamado', { p_usina: Number(chamado.closest('.chamados').dataset.usina), p_origem: v.origem, p_numero: v.numero, p_status: status, p_resumo: v.resumo }, botao);
      return;
    }
    const form = e.target.closest('[data-anotar]');
    if (!form) return;
    e.preventDefault();
    const u = dados.usinas.find((x) => x.id === Number(form.dataset.anotar));
    const texto = form.querySelector('textarea').value.trim();
    form.querySelector('[type=submit]').disabled = true;
    gravar('monit_anotar', { p_usina: u.id, p_texto: texto }, u,
      { nota: texto || null, notaPor: texto ? pessoa?.email ?? null : null, notaEm: texto ? new Date().toISOString() : null }, form);
  });
  $('.abas').addEventListener('keydown', (e) => {
    const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!passo) return;
    const abas = [...document.querySelectorAll('[role=tab]:not([hidden])')];
    const nova = abas[(abas.indexOf(document.activeElement) + passo + abas.length) % abas.length];
    nova.focus();
    trocarAba(nova);
  });

  /* ---------- Sessão (a mesma conta do IG Base) ---------- */
  let db = null;
  let pessoa = null;
  let vez = 0; // descarta respostas de uma sessão ou carga antiga
  let carregadoEm = 0, salvos = 0; // salvos: muda a cada gravação

  function mostrar(parte, texto = '') { // carregando | entrar | recado | painel
    for (const id of ['carregando', 'entrar', 'recado', 'painel']) $(`#${id}`).hidden = id !== parte;
    $('#filtros').hidden = parte !== 'painel' || semFiltro($('[role=tab][aria-selected=true]'));
    $('.abas').hidden = parte !== 'painel';
    if (parte === 'recado') $('#recado p').textContent = texto;
  }

  // Link do e-mail: /solar-monitoring/#usina-12 abre a ficha da usina 12
  function abrirDoLink() {
    const id = /^#usina-(\d+)$/.exec(location.hash)?.[1];
    if (!id || !dados) return;
    history.replaceState(null, '', location.pathname);
    if (podeSairDaFicha()) abrirFicha(id);
  }
  window.addEventListener('hashchange', abrirDoLink);

  // sozinho: atualização automática. Se a pessoa começou a mexer ou salvou algo enquanto carregava, o que chegou é descartado.
  async function carregarPainel(sozinho = false) {
    const minha = vez, antes = salvos;
    try {
      const novos = await M.carregar(db);
      if (minha !== vez || (sozinho && (antes !== salvos || ocupado()))) return;
      const linha = sozinho && document.activeElement?.matches('#painel .nome') ? document.activeElement.closest('[data-id]') : null;
      const secao = linha?.closest('[role=tabpanel]')?.id, cidades = sozinho && !!$('.mais-cidades')?.open;
      dados = novos;
      carregadoEm = Date.now();
      if (!dados.usinas.length) { // revisão M4: a aba Avisos continua aberta
        mostrar('painel');
        for (const id of ['situacao', 'geracao']) $(`#${id}`).innerHTML = '<div class="quadro vazio"><p>Nenhuma usina foi lida ainda.</p></div>';
        $('#filtros').hidden = true;
        return;
      }
      prepararFiltros();
      mostrar('painel');
      desenhar();
      if (cidades && $('.mais-cidades')) $('.mais-cidades').open = true;
      if (secao) $(`#${secao} tr[data-id="${linha.dataset.id}"] .nome`)?.focus({ preventScroll: true });
      abrirDoLink();
    } catch (erro) {
      if (minha !== vez || dados) return; // numa atualização que falhou, mantém o que já está na tela
      $('#tentar').hidden = false;
      mostrar('recado', `Não foi possível carregar as usinas. Confira sua internet e tente de novo. (${erro.message})`);
    }
  }

  async function entrou(user) {
    if (user && await IGAccount.bloquearSemAcesso(db, user)) return;
    vez += 1;
    const minha = vez;
    pessoa = user;
    if (!user) { try { localStorage.removeItem('igbase:ve-monitoramento'); } catch { /* sem armazenamento */ } }
    dados = null;
    if ($('#ficha').open) $('#ficha').close();
    $('#conta').innerHTML = '';
    $('#t-avisos').hidden = true;
    $('#avisos').innerHTML = '';
    trocarAba($('#t-situacao'));
    $('#tentar').hidden = true;
    if (!user) {
      $('#entrar a').href = `/?voltar=${encodeURIComponent(`/solar-monitoring/${location.hash}`)}#entrar`; // volta para a mesma usina
      mostrar('entrar');
      return;
    }
    mostrar('carregando');
    const [perfil, acesso] = await Promise.all([
      db.from('perfis_usuario').select('username').eq('user_id', user.id).maybeSingle(),
      db.from('igbase_acessos').select('admin,monitoramento').eq('email', String(user.email).trim().toLowerCase()).maybeSingle(),
    ]);
    if (minha !== vez) return;
    const nome = perfil.data?.username || user.user_metadata?.username;
    $('#conta').innerHTML = IGAccount.html(nome, '<button type="button" id="ajustes">Configurações</button><button type="button" id="sair">Sair da conta</button>');
    $('#ajustes').onclick = () => IGAccount.openSettings(nome, 'solar-monitoring');
    $('#sair').onclick = () => db.auth.signOut();
    if (acesso.error) { // revisão R4: sem resposta da permissão, não monta o painel
      $('#tentar').hidden = false;
      mostrar('recado', 'Não foi possível conferir sua permissão. Confira sua internet e tente de novo.');
      return;
    }
    const ve = !!(acesso.data && (acesso.data.admin || acesso.data.monitoramento));
    try { localStorage.setItem('igbase:ve-monitoramento', (ve ? '1' : '0') + ':' + user.id); } catch { /* sem armazenamento: o menu mostra o link */ }
    if (!ve) {
      mostrar('recado', 'Sua conta ainda não pode ver o Solar Monitoring. Peça ao administrador da IG Solar para liberar.');
      return;
    }
    $('#t-avisos').hidden = !acesso.data?.admin;
    if (acesso.data?.admin) montarAvisos($('#avisos'), db);
    await carregarPainel();
  }

  async function carregarBiblioteca() {
    for (const url of ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js', 'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js']) {
      if (window.supabase?.createClient) return;
      await new Promise((ok) => { const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = ok; document.head.append(s); });
    }
    if (!window.supabase?.createClient) throw new Error('sem conexão com o IG Base');
  }

  async function iniciar() {
    mostrar('carregando');
    try {
      await carregarBiblioteca();
      if (!db) {
        db = supabase.createClient('https://zhkolwskpqhlovvdrbmv.supabase.co', 'sb_publishable_3bqhMMM6CndF6MKl5N1FoA_GaS_mq7E');
        db.auth.onAuthStateChange((evento, s) => {
          if (evento === 'SIGNED_OUT') { window.IGHistorico?.limpar(); setTimeout(() => entrou(null), 0); }
          else if (evento === 'SIGNED_IN' && pessoa && s?.user?.id !== pessoa.id) setTimeout(() => entrou(s.user), 0);
        });
      }
      const { data, error } = await db.auth.getSession();
      if (error) throw error;
      await entrou(data.session?.user ?? null);
    } catch (erro) {
      $('#tentar').hidden = false;
      mostrar('recado', `Não foi possível conectar. Confira sua internet e tente de novo. (${erro.message})`);
    }
  }

  $('#tentar').onclick = iniciar;
  /* 1.10.123: o painel aberto se atualiza sozinho a cada 5 minutos, só lendo o banco (nenhuma consulta às APIs dos fabricantes).
     Nunca com a aba escondida, com uma janela aberta (ficha), com uma usina escolhida para vincular ou enquanto a pessoa mexe na tela. */
  const ESPERA = 5 * 60000;
  let atualizando = false, tentadoEm = 0, usoEm = 0;
  for (const evento of ['pointerdown', 'keydown']) document.addEventListener(evento, () => { usoEm = Date.now(); }, true);
  function ocupado() {
    return document.hidden || !!document.querySelector('dialog[open]') || Date.now() - usoEm < 15000
      || [...document.querySelectorAll('#painel form')].some((f) => f.inert || digitados(f).length);
  }
  async function atualizarSozinho() {
    if (atualizando || !dados || Date.now() - Math.max(carregadoEm, tentadoEm) < ESPERA || ocupado()) return;
    atualizando = true;
    const antes = carregadoEm;
    try { await carregarPainel(true); } finally { atualizando = false; }
    if (carregadoEm === antes) tentadoEm = Date.now() - ESPERA + 60000; // não deu: tenta de novo em 1 minuto
  }
  document.addEventListener('visibilitychange', atualizarSozinho);
  setInterval(atualizarSozinho, 30000);
  if (matchMedia('(max-width:1010px)').matches) $('#mais').open = false;
  iniciar();
})();
