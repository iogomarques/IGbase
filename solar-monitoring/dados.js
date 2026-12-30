/* Solar Monitoring: lê as tabelas monit_* (só leitura) e prepara os números da tela.
   montar() é pura (testada em tests/monitoring.test.cjs); carregar() busca no Supabase. */
(function (raiz) {
  'use strict';
  const FUSO = 'America/Sao_Paulo';
  const JANELA = 30; // dias mostrados
  const HORAS = [8, 11, 14, 17]; // leituras da situação
  const FABRICANTES = { apsystems: 'APsystems', solaredge: 'SolarEdge', hoymiles: 'Hoymiles' };
  const DIA_MS = 86400000;

  const soma = (lista) => lista.reduce((s, v) => s + v, 0);
  const diaLocal = (momento) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(momento));
  const horaLocal = (momento) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hourCycle: 'h23' }).format(new Date(momento)));
  const somaDias = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
  const diasEntre = (de, ate) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA_MS);
  const semAcento = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const mediana = (lista) => [...lista].sort((a, b) => a - b)[Math.floor(lista.length / 2)];

  /* Os portais escrevem a mesma cidade de vários jeitos (NOVA CRIXAS, Nova Crixás). Junta tudo e usa a grafia com acento. */
  function arrumarCidades(nomes) {
    const palavras = new Map();
    for (const p of nomes.flatMap((c) => String(c ?? '').toLowerCase().split(/\s+/)).filter(Boolean)) {
      const chave = semAcento(p);
      if (!palavras.has(chave) || p !== chave) palavras.set(chave, p);
    }
    const menores = ['de', 'do', 'da', 'dos', 'das', 'e'];
    return (cidade) => semAcento(cidade ?? '').split(' ').filter(Boolean).map((chave) => {
      const p = palavras.get(chave) ?? chave;
      return menores.includes(p) ? p : p[0].toUpperCase() + p.slice(1);
    }).join(' ') || 'Sem cidade';
  }

  const peca = (nome) => String(nome ?? '').replace('Inverter', 'Inversor').replace('Optimizer', 'Otimizador').trim();
  const gravidade = (v) => `Gravidade ${v >= 7 ? 'alta' : v >= 4 ? 'média' : 'baixa'}`;

  /* Alertas da SolarEdge em português (alertas.js, a lista oficial de tipos resumida). Um tipo desconhecido aparece com o nome original.
     1.10.111: o dicionário saiu daqui para alertas.js, que o e-mail do robô também usa. */
  const ALERTAS = raiz.SolarAlertas ?? (typeof require === 'function' ? require('./alertas.js') : null);
  function traduzirAlerta(a) {
    const onde = peca(a.componente);
    const erros = a.erros?.length ? `${a.erros.length > 1 ? 'Erros' : 'Erro'} ${[...a.erros].sort((x, y) => x - y).join(' e ')}` : '';
    const [geral, fazer] = ALERTAS.explicar(a.tipo);
    const titulo = onde && a.tipo === 'INVERTER_BELOW_THRESHOLD_GENERAL' ? `${onde} com problema de geração` : geral; // diz qual inversor
    const curto = [titulo.startsWith(onde) ? '' : onde, erros].filter(Boolean).join(' · ') || gravidade(a.impacto ?? 0);
    // 1.10.123: na ficha, tudo o que a SolarEdge manda: peça, número de série, códigos de erro e gravidade
    const detalhes = [onde, a.serial && `Série ${a.serial}`, erros, gravidade(a.impacto ?? 0)].filter(Boolean).join(' · ');
    return { titulo, curto, detalhes, fazer, impacto: a.impacto ?? 0, desde: diaLocal(a.aberto_em), ultima: a.ultima_em ? diaLocal(a.ultima_em) : null };
  }

  /* 1.10.121: motivo das falhas da APsystems, do e-mail diário do portal dela (tabela monit_aps_diagnostico; nenhuma consulta às APIs).
     É uma foto do fim do dia: só explica quem está em alarme AGORA na API. Nunca muda a situação nem o "Desde".
     Foto com mais de 7 dias não explica mais nada (o e-mail parou de chegar). */
  const VALIDADE_APS = 7;
  const dm = (dia) => dia.split('-').reverse().slice(0, 2).join('/');
  function problemaAps(u, aps, desde) {
    const grupos = aps.vale ? ALERTAS.agruparAps(aps.linhas) : [];
    if (!grupos.length) {
      return { tipo: 'falha', peso: 5, titulo: 'Alarme no equipamento', desde,
        curto: aps.vale ? `Não constava no e-mail da APsystems de ${dm(aps.data)}` : 'Motivo só no portal do fabricante',
        fazer: aps.vale ? `Esta usina não constava no último e-mail diário da APsystems (${dm(aps.data)}). Para ver o motivo agora, abrir o portal da APsystems.`
          : 'Abrir o portal da APsystems para ver o motivo. Ele não envia essa informação para o painel.' };
    }
    const [g, ...outros] = grupos;
    return { tipo: 'falha', peso: 5, aps: true, titulo: g.titulo, desde, fazer: `O que a APsystems indica: ${g.fazer}`,
      curto: `${g.quantos}${outros.length ? ` + ${outros.length} ${outros.length === 1 ? 'outro motivo' : 'outros motivos'}` : ''} · ${dm(aps.data)}` };
  }

  function acharProblema(u, alertas, primeiraLeitura, aps) {
    const desdeLeitura = Date.parse(u.situacao_desde) > primeiraLeitura ? diaLocal(u.situacao_desde) : null; // null: já estava assim quando o robô começou
    if (u.situacao === 'sem_rede') {
      const aviso = alertas.find((a) => a.tipo === 'SITE_COMMUNICATION_FAULT');
      return { tipo: 'rede', peso: 4, titulo: 'Sem internet', curto: 'Pode estar gerando sem aparecer aqui', fazer: 'Pedir ao cliente para conferir o Wi-Fi.',
        desde: aviso ? diaLocal(aviso.aberto_em) : desdeLeitura };
    }
    if (u.situacao === 'sem_dados' || u.situacao === 'desconhecida') {
      return { tipo: 'rede', peso: 3.5, titulo: 'Fabricante não informou a situação', curto: 'Sem leitura do equipamento', fazer: 'Conferir no portal do fabricante.', desde: desdeLeitura };
    }
    if (u.situacao === 'alarme') {
      const aviso = alertas.filter((a) => a.tipo !== 'SITE_COMMUNICATION_FAULT').sort((a, b) => (b.impacto ?? 0) - (a.impacto ?? 0))[0];
      if (aviso) {
        const t = traduzirAlerta(aviso);
        return { tipo: 'falha', peso: t.impacto >= 5 ? 6 : 3, ...t, alerta: aviso };
      }
      if (u.fonte === 'apsystems') return problemaAps(u, aps, desdeLeitura);
      return { tipo: 'falha', peso: 5, titulo: 'Alarme no equipamento', curto: 'Motivo só no portal do fabricante', desde: desdeLeitura,
        fazer: `Abrir o portal da ${FABRICANTES[u.fonte]} para ver o motivo. Ele não envia essa informação para o painel.` };
    }
    return null;
  }

  /* 1.10.119 (Iogo, 29/12/2026): quem diz se há falha é o fabricante. Usina "normal" no portal com as 3 últimas leituras ou mais em 0 kWh
     continua normal e só ganha a observação com o dado dele (antes virava a falha "Geração zerada"). */
  function acharZerada(u, dias, datas) {
    if (u.situacao !== 'normal') return null;
    const lidos = dias.map((v, i) => [v, datas[i]]).filter(([v]) => v !== null);
    let zeros = 0;
    while (zeros < lidos.length && lidos[lidos.length - 1 - zeros][0] === 0) zeros += 1;
    return zeros >= 3 ? { leituras: zeros, de: lidos[lidos.length - zeros][1], ate: lidos.at(-1)[1] } : null;
  }

  /* 1.10.118: chamados abertos (monit_chamados), a mesma base para toda a equipe. Refaz a ligação com as usinas a cada mudança.
     chamados = null: a tabela não existe no banco, e a tela fica como era antes. */
  function ligarChamados(dados, chamados) {
    const abertos = (chamados ?? []).filter((c) => c.aberto !== false).sort((a, b) => String(b.atualizado_em).localeCompare(String(a.atualizado_em)));
    const porUsina = new Map(dados.usinas.map((u) => [u.id, []]));
    dados.chamadosLigado = chamados !== null;
    dados.chamados = abertos;
    dados.chamadosSemUsina = abertos.filter((c) => !porUsina.has(c.usina_id)); // usina apagada também volta para a fila
    for (const c of abertos) porUsina.get(c.usina_id)?.push(c);
    for (const u of dados.usinas) u.chamados = porUsina.get(u.id);
    return dados;
  }
  // O portal da Ecori mostra só os dígitos: LR-123456 vira #123456
  const rotuloChamado = (c) => (c.numero ? `Chamado #${c.origem === 'ecori' ? c.numero.replace(/^[A-Z]+-/, '') : c.numero}` : 'Chamado interno');

  /* O que a ficha mostra do e-mail da APsystems, em qualquer situação (1.10.123): os motivos e o último contato da ECU.
     Nunca muda a situação. Sem internet, a "ECU sem comunicação" já está dita: fica só a data do último contato. */
  function diagnosticoDaFicha(u, aps) {
    if (!aps.vale || !aps.linhas.length) return null;
    const semRede = u.situacao === 'sem_rede';
    const grupos = ALERTAS.agruparAps(semRede ? aps.linhas.filter((l) => l.aba !== 'ecu') : aps.linhas);
    const contatos = u.situacao === 'alarme' ? [] : aps.linhas.filter((l) => l.aba === 'ecu' && l.ultimo_contato).map((l) => ({ ecu: l.ecu, dia: l.ultimo_contato }));
    return grupos.length || contatos.length ? { data: aps.data, grupos, contatos } : null;
  }
  // Observação na lista para quem não está em alarme: o motivo principal do último e-mail, com a data
  function avisoDoEmail(u, d) {
    if (!d?.grupos.length || !['normal', 'sem_rede'].includes(u.situacao)) return null;
    const [g, ...outros] = d.grupos;
    return `E-mail da APsystems de ${dm(d.data)}: ${g.titulo} (${g.quantos})${outros.length ? ` + ${outros.length} ${outros.length === 1 ? 'outro aviso' : 'outros avisos'}` : ''}`;
  }
  // O e-mail diário chega à noite: no dia seguinte a foto tem 1 dia. Com 2 ou mais, algum não chegou ou não foi lido.
  function atrasoDoEmail(data, ultimo, hoje) {
    if (!data || diasEntre(data, hoje) < 2) return null;
    const falhou = ['erro', 'ignorado'].includes(ultimo?.situacao)
      ? ` O de ${dm(diaLocal(ultimo.recebido_em))} chegou, mas ${ultimo.situacao === 'erro' ? 'não pôde ser lido' : 'foi ignorado'}.` : '';
    return `O último e-mail diário da APsystems lido é de ${dm(data)}.${falhou} Os motivos das falhas dela podem estar desatualizados.`;
  }

  // bruto: { usinas, geracao, alertas, mudancas, execucoes, chamados, aps, apsData, apsUltimo } como vêm do banco
  function montar(bruto, agora = new Date()) {
    const hoje = diaLocal(agora);
    const ontem = somaDias(hoje, -1);
    const primeiro = bruto.geracao.reduce((m, g) => (g.dia < m ? g.dia : m), ontem);
    const inicio = [primeiro, somaDias(ontem, 1 - JANELA)].sort()[1];
    const datas = Array.from({ length: diasEntre(inicio, ontem) + 1 }, (_, i) => somaDias(inicio, i));
    const posicao = new Map(datas.map((d, i) => [d, i]));
    const agrupar = (lista) => lista.reduce((m, x) => m.set(x.usina_id, [...(m.get(x.usina_id) ?? []), x]), new Map());

    const leituras = new Map(bruto.usinas.map((u) => [u.id, datas.map(() => null)]));
    const semRede = new Set(bruto.usinas.filter((u) => u.situacao === 'sem_rede').map((u) => u.id));
    for (const g of bruto.geracao) {
      const i = posicao.get(g.dia);
      const kwh = Number(g.kwh);
      // sem internet, o fabricante manda zero: é falta de dados, não falta de geração
      if (i !== undefined && leituras.has(g.usina_id) && !(kwh === 0 && semRede.has(g.usina_id))) leituras.get(g.usina_id)[i] = kwh;
    }

    const cidade = arrumarCidades(bruto.usinas.map((u) => u.cidade));
    const primeiraLeitura = {};
    for (const u of bruto.usinas) { // data vazia ou inválida não conta (revisão R2: NaN apagava o "Desde" do fabricante todo)
      const ts = Date.parse(u.situacao_desde);
      if (Number.isFinite(ts)) primeiraLeitura[u.fonte] = Math.min(primeiraLeitura[u.fonte] ?? Infinity, ts);
    }
    const alertas = agrupar(bruto.alertas);
    const apsPorUsina = agrupar(bruto.aps ?? []);
    const apsData = bruto.apsData ?? null;
    const apsVale = !!apsData && diasEntre(apsData, hoje) <= VALIDADE_APS;
    const usinas = bruto.usinas.map((u) => {
      const dias = leituras.get(u.id);
      const avisos = alertas.get(u.id) ?? [];
      const aps = { vale: u.fonte === 'apsystems' && apsVale, data: apsData, linhas: (apsPorUsina.get(u.id) ?? []).filter((l) => l.data_relatorio === apsData) };
      const problema = acharProblema(u, avisos, primeiraLeitura[u.fonte], aps);
      const diagnostico = diagnosticoDaFicha(u, aps);
      return { id: u.id, nome: u.nome || `Usina ${u.codigo}`, cidade: cidade(u.cidade), fonte: u.fonte, ecus: u.ecus ?? [], kwp: Number(u.potencia_kw) || 0, dias, problema, zerada: acharZerada(u, dias, datas),
        prioritaria: !!u.prioritaria, nota: u.nota || null, notaPor: u.nota_por || null, notaEm: u.nota_em || null,
        avisos: avisos.filter((a) => a !== problema?.alerta).map(traduzirAlerta), diagnostico, avisoAps: avisoDoEmail(u, diagnostico), ha: problema?.desde ? Math.max(diasEntre(problema.desde, hoje), 0) : null };
    });

    /* Esperado do dia: quanto renderam, por kWp, as usinas normais da mesma cidade (pelo menos 3) ou, se forem poucas, de todas (pelo menos 5). */
    const boas = usinas.filter((u) => !u.problema && !u.zerada && u.kwp > 0);
    const rendeu = (lista, i) => lista.filter((u) => u.dias[i] > 0).map((u) => u.dias[i] / u.kwp);
    const geral = datas.map((_, i) => { const r = rendeu(boas, i); return r.length >= 5 ? mediana(r) : null; });
    const porCidade = new Map([...new Set(usinas.map((u) => u.cidade))].map((c) => {
      const daqui = boas.filter((u) => u.cidade === c);
      return [c, datas.map((_, i) => { const r = rendeu(daqui, i); return r.length >= 3 ? mediana(r) : geral[i]; })];
    }));
    for (const u of usinas) {
      u.esperado = porCidade.get(u.cidade).map((r) => (r === null || !u.kwp ? null : r * u.kwp));
      u.perda = perda(u, datas);
    }

    const entradas = bruto.mudancas.filter((m) => m.para === 'alarme').reduce((m, x) => m.set(x.usina_id, [...(m.get(x.usina_id) ?? []), x]), new Map());
    for (const u of usinas) u.pistas = pistas(u, entradas.get(u.id) ?? [], datas);

    const nomes = new Map(usinas.map((u) => [u.id, u.nome]));
    const mudancas = bruto.mudancas.filter((m) => nomes.has(m.usina_id)).map((m) => ({ ...m, nome: nomes.get(m.usina_id) }));
    return ligarChamados({ hoje, datas, usinas, mudancas, leituras: ultimasLeituras(bruto.execucoes, usinas, agora),
      atrasoAps: usinas.some((u) => u.fonte === 'apsystems') ? atrasoDoEmail(apsData, bruto.apsUltimo, hoje) : null }, bruto.chamados ?? null);
  }

  /* 1.10.111 (Iogo, 19/12/2026): "O que os dados mostram". Só fatos tirados dos dados dos fabricantes e contas sobre eles,
     sem adivinhar a causa (conferido com o banco em 19/12: as causas deduzidas não se sustentavam).
     - quantas vezes entrou em alarme em 7 dias e em que leitura (a APsystems sai do alarme à noite e volta na leitura das 11h);
     - quanto gerou desde a falha comparado com o esperado (usinas normais da mesma cidade); 60% é critério da IG Solar;
     - há quantos dias está sem internet. */
  const LIMITE = 0.6;
  function pistas(u, entradas, datas) {
    const lista = [];
    if (entradas.length >= 2) {
      const horas = [...new Set(entradas.map((m) => horaLocal(m.detectada_em)))]; // revisão R2: número 0-23 em qualquer navegador
      lista.push(`Entrou em alarme ${entradas.length} vezes nos últimos 7 dias${horas.length === 1 ? `, sempre na leitura das ${horas[0]}h` : ''}.`);
    }
    if (tipo(u) === 'falha') {
      const pares = u.dias.map((v, i) => [v, u.esperado[i], datas[i]])
        .filter(([v, e, d]) => v !== null && e && (!u.problema.desde || d >= u.problema.desde)).slice(-7);
      const esperado = soma(pares.map(([, e]) => e));
      if (pares.length >= 2 && esperado > 0) {
        const pct = Math.round((soma(pares.map(([v]) => v)) / esperado) * 100);
        // 1.10.112: diz o período (a APsystems só é lida no dia 2 de cada mês) e "não gerou nada" no lugar de "0%"
        const periodo = `de ${dm(pares[0][2])} a ${dm(pares.at(-1)[2])} (${pares.length} dias lidos${u.problema.desde ? ', desde a falha' : ''})`;
        lista.push(`${pct === 0 && soma(pares.map(([v]) => v)) === 0 ? `Não gerou nada ${periodo}.` : `Gerou ${pct}% do esperado ${periodo}.`}`
          + `${pct < LIMITE * 100 ? ' Abaixo de 60%, o critério da IG Solar para avisar.' : ''}`);
      }
    }
    if (u.problema?.titulo === 'Sem internet' && u.ha >= 1) lista.push( // revisão R2: "sem dados" também é tipo rede
      `Sem internet há ${u.ha} ${u.ha === 1 ? 'dia' : 'dias'}.`);
    return lista;
  }
  const tipo = (u) => u.problema?.tipo ?? 'ok';

  // kWh por dia que a usina com falha deixa de gerar: média dos últimos 7 dias lidos. null = não dá para saber.
  function perda(u, datas) {
    if (u.problema?.tipo !== 'falha') return null;
    const pares = u.dias.map((v, i) => [v, u.esperado[i], datas[i]])
      .filter(([v, e, d]) => v !== null && e !== null && (!u.problema.desde || d >= u.problema.desde)).slice(-7);
    return pares.length ? Math.max(soma(pares.map(([v, e]) => e - v)) / pares.length, 0) : null;
  }

  function ultimasLeituras(execucoes, usinas, agora) {
    return Object.keys(FABRICANTES).filter((f) => usinas.some((u) => u.fonte === f)).map((fonte) => {
      const boa = execucoes.filter((e) => e.fonte === fonte && e.tarefa === 'situacao' && e.ok).map((e) => e.inicio).sort().at(-1) ?? null;
      return { fonte, quando: boa, atrasada: !boa || agora - Date.parse(boa) > 16 * 3600000 }; // a maior pausa normal é das 17h às 8h
    });
  }

  function proximaLeitura(agora) {
    const h = HORAS.find((x) => x > horaLocal(agora));
    return h ? `às ${h}h` : 'amanhã às 8h';
  }

  const CAMPOS_CHAMADO = 'id,usina_id,origem,numero,painel,status,aberto,assunto,resumo,ecu,serial,aberto_em,atualizado_por,atualizado_em,ultimo_email_em';
  const semTabela = (erro) => ['42P01', 'PGRST205'].includes(erro?.code); // o SQL dos chamados (14) ou do diagnóstico da APsystems (15) não foi aplicado

  async function carregar(db, agora = new Date()) {
    const conferir = (r) => { if (r.error) throw new Error(r.error.message); return r; };
    const desde = somaDias(diaLocal(agora), -JANELA);
    const pagina = (n) => db.from('monit_geracao').select('usina_id,dia,kwh', n ? undefined : { count: 'exact' }).gte('dia', desde)
      .order('usina_id').order('dia').range(n * 1000, n * 1000 + 999); // o Supabase entrega no máximo 1.000 linhas por vez
    const paginaAps = (n) => db.from('monit_aps_diagnostico').select('usina_id,data_relatorio,aba,ecu,inversor,motivo,ultimo_contato', n ? undefined : { count: 'exact' })
      .order('id').range(n * 1000, n * 1000 + 999);
    const [usinas, alertas, mudancas, execucoes, primeira, chamados, aps, apsEmail, apsUltimo] = (await Promise.all([
      db.from('monit_usinas').select('id,fonte,codigo,nome,cidade,potencia_kw,ecus,situacao,situacao_desde,prioritaria,nota,nota_por,nota_em').order('id').limit(1000),
      db.from('monit_alertas').select('usina_id,tipo,impacto,componente,serial,erros,aberto_em,ultima_em').is('fechado_em', null).order('id').limit(1000),
      db.from('monit_mudancas').select('usina_id,de,para,detectada_em').gte('detectada_em', `${somaDias(diaLocal(agora), -7)}T00:00:00-03:00`).order('detectada_em', { ascending: false }).limit(1000), // 1.10.111: a conta das pistas precisa dos 7 dias inteiros
      db.from('monit_execucoes').select('fonte,tarefa,inicio,ok').eq('tarefa', 'situacao').order('inicio', { ascending: false }).limit(60),
      pagina(0),
      db.from('monit_chamados').select(CAMPOS_CHAMADO).eq('aberto', true).order('atualizado_em', { ascending: false }).limit(1000),
      paginaAps(0),
      db.from('monit_aps_emails').select('data_relatorio').eq('situacao', 'lido').order('data_relatorio', { ascending: false }).limit(1),
      db.from('monit_aps_emails').select('situacao,recebido_em').order('recebido_em', { ascending: false }).limit(1),
    ])).map((r, i) => (i >= 5 && semTabela(r.error) ? { data: null } : conferir(r)));
    const restante = async (r, buscar) => { // as outras páginas, quando passa de 1.000 linhas
      const faltam = Math.ceil((r.count ?? 0) / 1000) - 1;
      return faltam > 0 ? (await Promise.all(Array.from({ length: faltam }, (_, i) => buscar(i + 1)))).map(conferir) : [];
    };
    const [resto, restoAps] = await Promise.all([restante(primeira, pagina), restante(aps, paginaAps)]);
    return montar({ usinas: usinas.data, alertas: alertas.data, mudancas: mudancas.data, execucoes: execucoes.data, chamados: chamados.data,
      aps: [aps, ...restoAps].flatMap((r) => r.data ?? []), apsData: apsEmail.data?.[0]?.data_relatorio ?? null, apsUltimo: apsUltimo.data?.[0] ?? null,
      geracao: [primeira, ...resto].flatMap((r) => r.data) }, agora);
  }

  const api = { FABRICANTES, textoItemAps: ALERTAS.textoItem, montar, carregar, traduzirAlerta, ligarChamados, rotuloChamado, proximaLeitura, diaLocal, horaLocal, semAcento, soma, mediana };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.SolarMonitoring = api;
})(globalThis);
