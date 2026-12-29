/* Alertas da SolarEdge e motivos da APsystems em português (os da APsystems ficam no fim).
   SolarEdge: título e o que fazer, resumidos da lista oficial "Alert Types" da API V2
   (api-docs.solaredge.com, Basic Monitoring, versão "next 11/2026", conferida item a item em 19/12/2026). Sem acréscimos nossos:
   quando a SolarEdge não publica o texto, a tela manda ver no portal. Tipo fora da lista: o nome original e o portal, sem adivinhar.
   O mesmo arquivo é copiado para o robô (MONITORAMENTO/resumo/alertas.js); o teste de lá confere. explicar(tipo) devolve [título, o que fazer]. */
(function (raiz) {
  'use strict';
  const PORTAL = 'Ver a descrição e os passos no portal da SolarEdge.';
  const SEM_TEXTO = 'A SolarEdge não publica os passos na lista oficial: ver no portal.';
  const SUPORTE = 'Se o tempo estava bom, ver o registro de erros e abrir chamado no suporte da SolarEdge.';
  const ISOLAMENTO = 'Seguir o guia de falha de isolamento da SolarEdge (procurar fuga de corrente CC para o terra).';
  const ARCO = 'Se repetir, visitar a usina e procurar conexões frouxas, fios expostos ou outro defeito que possa causar arco.';
  const REDE_TENSAO = 'Conferir o país configurado no inversor, medir as tensões na saída CA, conferir a bitola do cabo pela distância e consultar a distribuidora.';
  const REDE_FREQ = 'Conferir a ligação CA do inversor e o país configurado nele.';
  const VENTILADOR = 'Conferir o cabo do ventilador, limpar e, se não resolver, trocar.';
  const SEM_INTERNET = 'Conferir se o roteador tem internet e está bem ligado, os cabos e a antena do inversor e, se o roteador foi trocado, a senha.';
  const INV_SEM_COM = 'Conferir o roteador, os cabos e a antena do inversor, a senha do Wi-Fi (se o roteador foi trocado) e se o disjuntor CA do inversor desarmou.';
  const PAREAR = 'Fazer o pareamento do inversor, achar no portal o otimizador sem comunicação e conferir as conexões.';
  const SERIE = 'Conferir polaridade e conectores das caixas de junção e se há interrupção nos cabos entre o inversor e a série.';
  const CONECTOR_QUENTE = 'Conferir se o inversor está com o firmware (CPU) mais novo e ver no portal como destravar. Avisa aquecimento no conector do otimizador.';
  const TIPOS = {
    SITE_COMMUNICATION_FAULT: ['Usina sem comunicação', SEM_INTERNET],
    RAPID_SITE_COMMUNICATION_FAULT: ['Usina sem comunicação há 3 horas', SEM_INTERNET],
    INVERTER_COMMUNICATION_FAULT: ['Inversor sem comunicação há um dia', INV_SEM_COM],
    RAPID_INVERTER_COMMUNICATION_FAULT: ['Inversor sem comunicação há 3 horas', INV_SEM_COM],
    PANEL_COMMUNICATION_FAULT: ['Otimizador sem comunicação', PAREAR],
    STRING_COMMUNICATION_FAULT: ['Série de placas sem comunicação há um dia', `${SERIE} Pode afetar a geração.`],
    OPTIMIZER_NOT_PRODUCING: ['Otimizador sem gerar', SEM_TEXTO],
    DEAD_OPTIMIZER: ['Otimizador sem funcionar', SEM_TEXTO],
    OPTIMIZER_NEVER_PAIRED: ['Otimizador nunca pareado', SEM_TEXTO],
    OPTIMIZER_REPLACEMENT: ['Troca de otimizador', SEM_TEXTO],
    STRING_NOT_PRODUCING: ['Série de placas gerando muito pouco', `${SERIE} Conferir as conexões CC do inversor.`],
    NEW_ALERTS_STRING_NOT_PRODUCING: ['Série de placas gerando muito pouco', `${SERIE} Conferir as conexões CC do inversor.`],
    STRING_BELOW_THRESHOLD: ['Série de placas gerando pouco', 'Conferir se os cabos da série estão inteiros, a ligação dos disjuntores e das caixas de junção, e fazer o pareamento.'],
    STRING_DISCONNECTION_SAFETY: ['Série de placas desligou com o inversor gerando', 'Conferir conectores e bornes da série (aquecimento, cor alterada, folga, corrosão), o fusível da série e os cabos. Pode ser conexão frouxa.'],
    VOLTAGE_MISMATCH: ['Tensão diferente em um ou mais módulos', 'Conferir no portal a tensão do módulo contra a ficha técnica e se há algo cobrindo parte dele. Pode ser diodo de bypass com defeito (falar com o fabricante do módulo).'],
    INVERTER_BELOW_THRESHOLD: ['Inversor com problema de geração', PORTAL],
    INVERTER_BELOW_THRESHOLD_GENERAL: ['Inversor com problema de geração', SUPORTE],
    INVERTER_BELOW_THRESHOLD_ERROR: ['Inversor com problema de geração (em erro)', SUPORTE],
    INVERTER_BELOW_THRESHOLD_OFF: ['Inversor desligado (modo OFF)', 'O inversor foi desligado. Se for o caso, ligar de novo.'],
    INVERTER_BELOW_THRESHOLD_STDBY: ['Inversor parado em modo de espera', 'O inversor foi posto em espera e precisa ser ativado (exige permissão no portal).'],
    INVERTER_BELOW_THRESHOLD_LIMIT: ['Inversor parado por limite de energia', 'Ver a nota técnica de limitação de injeção da SolarEdge para sair do modo de limite.'],
    INVERTER_BELOW_THRESHOLD_LOW_VOLTAGE: ['Inversor sem gerar: tensão baixa', 'Conferir se o projeto CC segue as regras da SolarEdge e se há otimizadores rendendo pouco (sombra, sujeira ou defeito).'],
    INVERTER_BELOW_THRESHOLD_DC_ISOLATION: ['Falha de isolamento CC', ISOLAMENTO],
    INVERTER_BELOW_THRESHOLD_RCD: ['Corrente residual alta', 'Seguir os passos do portal para achar a série com defeito (exige desligar o inversor).'],
    INVERTER_BELOW_THRESHOLD_SHUTDOWN: ['Inversor sem gerar (modo de desligamento)', `${PAREAR} Se estiverem certas, conferir a tensão de segurança.`],
    INVERTER_BELOW_THRESHOLD_SHUTDOWN_CODES: ['Inversor sem gerar (códigos de desligamento)', `${PAREAR} Se estiverem certas, conferir a tensão de segurança.`],
    INVERTER_FAULT: ['Falha no inversor', 'Falar com a SolarEdge pelo chat do suporte.'],
    AC_RELAY_FAULT: ['Falha no relé CA do inversor', 'Se só uma ou duas fases não geram, pedir troca (RMA). Se as três estão em zero, procurar problema na instalação.'],
    INVERTER_PRODUCTION_ISSUE_INTERNAL_COMMUNICATION_FAULT: ['Inversor parou por falha de comunicação interna', 'Atualizar o firmware do inversor e desligar e religar todo o sistema.'],
    INVERTER_PRODUCTION_ISSUE_LOW_TELEMETRIES: ['Inversor com problema de geração (poucos dados)', SUPORTE],
    INVERTER_PRODUCTION_PRODUCT_ISSUE_DC_ISOLATION: ['Isolamento que se repete: possível otimizador com defeito', 'Falar com a SolarEdge pelo chat do suporte.'],
    INVERTER_PRODUCTION_SITE_ISSUE_DC_ISOLATION: ['Isolamento que se repete: possível falha na instalação', 'Falar com a SolarEdge pelo chat do suporte.'],
    RECURRING_INVERTER_PRODUCTION_DC_ISOLATION: ['Falha de isolamento CC que se repete', ISOLAMENTO],
    RECURRING_INVERTER_PRODUCTION_ISSUE: ['Problema de geração que se repete', SUPORTE],
    DC_ISOLATION_DISRUPTION: ['Falha de isolamento CC, afetando a geração', ISOLAMENTO],
    DC_ISOLATION_SENSITIVE: ['Falha de isolamento CC (sensível)', ISOLAMENTO],
    ARC_DETECTION: ['Possível arco elétrico', PORTAL],
    ARC_DETECTION_LOCK: ['Inversor travado após 5 arcos em 24 horas', 'A geração para até alguém religar o inversor. Ver os passos no portal.'],
    INVERTER_HAS_DETECTED_AN_ARC_FAULT: ['Inversor detectou arco elétrico', ARCO],
    INVERTER_LOCKED_DUE_TO_MULTIPLE_ARC_FAULT_DETECTIONS: ['Inversor travado após 5 arcos em 24 horas', ARCO],
    LOCKOUT_INVERTER_ARC_DETECTED: ['Inversor travado por arco elétrico', 'Precisa do suporte da SolarEdge.'],
    LOCKOUT_INVERTER_TRIP: ['Inversor travado após desarme', 'Desarme sem causa informada. Precisa do suporte da SolarEdge.'],
    GRID_VOLTAGE: ['Tensão da rede irregular', REDE_TENSAO],
    RECURRING_GRID_VOLTAGE: ['Tensão da rede irregular várias vezes, afetando a geração', REDE_TENSAO],
    GRID_VOLTAGE_DISRUPTION: ['Tensão da rede irregular, afetando a geração', REDE_TENSAO],
    GRID_PEAK_VOLTAGE_ABNORMAL: ['Pico de tensão da rede anormal', 'Falar com o suporte da SolarEdge.'],
    GRID_FREQUENCY: ['Frequência da rede irregular', REDE_FREQ],
    RECURRING_GRID_FREQUENCY: ['Frequência da rede irregular várias vezes, afetando a geração', REDE_FREQ],
    FAN_ALERT: ['Ventilador do inversor', PORTAL],
    FAN_ALERT_1: ['Ventilador externo do inversor parado', VENTILADOR],
    FAN_ALERT_2: ['Ventilador interno do inversor parado', VENTILADOR],
    CLOGGED_FAN: ['Ventilador do inversor entupido', 'Manutenção urgente: limpar o ventilador externo com a energia CA desligada. A potência pode ser reduzida até lá.'],
    DC_TERMINAL_TEMP_CRITICAL: ['Temperatura crítica nos bornes CC: inversor parou', 'Conferir se os fios CC estão bem presos nos bornes, sem fios soltos, e a alavanca fechada; se forem de alumínio, ver oxidação. Depois, destravar o inversor.'],
    HIGH_TEMPERATURE_OPTIMIZER_OUTPUT_CONNECTOR: ['Aquecimento no conector do otimizador', CONECTOR_QUENTE],
    INVERTER_SHUT_OFF_HIGH_TEMPERATURE_OPTIMIZER_OUTPUT_CONNECTOR: ['Inversor travado por aquecimento no conector de um otimizador', CONECTOR_QUENTE],
    AC_SPD_FAILURE: ['Protetor de surto (DPS) CA sem funcionar', 'Conferir se a placa do DPS está instalada certo. Se continuar, ela pode ter absorvido um surto e precisa ser trocada.'],
    DC_SPD_FAILURE: ['Protetor de surto (DPS) CC sem funcionar', 'Conferir se a placa do DPS está instalada certo. Se continuar, ela pode ter absorvido um surto e precisa ser trocada.'],
    SITE_NOT_PRODUCING_HOMEOWNER: ['Usina com problema de geração', SUPORTE],
    INVERTER_NOT_PRODUCING_FIREFIGHTERS_SAFETY_MODE_ON: ['Inversor parado pelo modo de segurança de bombeiros', 'Conferir se o botão de emergência foi acionado e seguir o manual do equipamento para liberar.'],
  };

  function explicar(tipo) {
    const t = String(tipo ?? '').toUpperCase();
    return TIPOS[t] ?? [`Alerta da SolarEdge: ${t}`, PORTAL];
  }

  /* 1.10.121: motivos do e-mail diário da APsystems (portal EMA, "Intelligent Diagnosis"). Título e o que fazer traduzidos das
     recomendações que vêm na própria planilha dela (conferidas em 29/12/2026), sem acréscimos. Motivo fora da lista: o texto original.
     A ordem é a das recomendações e só desempata qual motivo aparece primeiro. */
  const PORTAL_APS = 'Ver o diagnóstico da usina no portal da APsystems.';
  const APS = {
    'inverter off grid': ['Microinversor fora da rede', 'Conferir se a ligação CA do microinversor está normal. Se forem vários no mesmo ramal, conferir a ligação CA do barramento e se o disjuntor do ramal desarmou.'],
    'channel input side short circuit': ['Curto na entrada do canal', 'Conferir se a ligação CC está certa, principalmente se houver extensão, ou trocar com um canal normal para confirmar. Se tudo estiver certo e o curto continuar, o microinversor está com defeito: contatar o suporte técnico da APsystems para a garantia (RMA).'],
    'low power alarms': ['Baixa potência no microinversor', 'Pode ser tempo nublado ou módulos sujos ou cobertos. Num canal só, conferir a ligação CC ou trocar com um canal normal para confirmar. Num canal ou em vários, conferir se a ligação CA está normal. Se estiver tudo certo, contatar o suporte técnico da APsystems.'],
    'inverter not communicating': ['Microinversor sem comunicação', 'Conferir se o número (UID) do microinversor está certo na ECU e no EMA, aproximar a ECU dos microinversores e digitar o UID de novo. Se não resolver, ver como pisca a luz do microinversor e contatar o suporte técnico da APsystems.'],
    'ac voltage overvoltage': ['Sobretensão CA na rede', 'Ajustar o limite superior de tensão pelo perfil de rede. Se depois disso a tensão ainda cair com frequência em dias de sol, com potência alta, conferir as conexões ou trocar o cabo do barramento por um mais grosso.'],
    'inverter not registered': ['Microinversor não registrado', 'Conferir o cadastro do microinversor no EMA e, se preciso, incluir ou retirar o microinversor na ECU pela opção "ECU Setting" do EMA.'],
    'ecu sem comunicação há mais de 24 h': ['ECU sem comunicação há mais de 24 h', 'Perguntar ao cliente se houve problema na rede local (troca de provedor, de senha ou de roteador) e conferir se a ECU está ligada e com "+WEB" na tela. Sem "+WEB", reiniciar a ECU e esperar 5 minutos.'],
  };
  const ORDEM_APS = Object.keys(APS);
  const e = (lista) => (lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista.at(-1)}` : `${lista[0]}`);

  /* linhas: [{ aba, ecu, inversor, motivo }] do último e-mail. Devolve um grupo por motivo, com os equipamentos e os canais de cada um.
     Primeiro as falhas do microinversor, depois o cadastro e por último a ECU; dentro disso, o motivo que pega mais equipamentos. */
  function agruparAps(linhas) {
    const PESO = { inversor: 0, registro: 1, ecu: 2 };
    const grupos = new Map();
    for (const l of linhas ?? []) {
      const original = String(l.motivo ?? '').trim();
      const canal = /^channel (\d+) (low power alarms)$/i.exec(original) ?? /^channel (\d+) (?:channel )?(input side short circuit)$/i.exec(original);
      const base = canal ? (/^low/i.test(canal[2]) ? 'low power alarms' : 'channel input side short circuit') : original.toLowerCase();
      const chave = `${base}${canal ? '|canal' : ''}`;
      const g = grupos.get(chave) ?? { original, base, porCanal: !!canal, peso: 9, itens: new Map() };
      g.peso = Math.min(g.peso, PESO[l.aba] ?? 9);
      const id = l.inversor ?? `ECU ${l.ecu}`;
      const canais = g.itens.get(id) ?? new Set();
      if (canal) canais.add(Number(canal[1]));
      g.itens.set(id, canais);
      grupos.set(chave, g);
    }
    const ordem = (g) => (ORDEM_APS.includes(g.base) ? ORDEM_APS.indexOf(g.base) : 99);
    return [...grupos.values()].sort((a, b) => a.peso - b.peso || b.itens.size - a.itens.size || ordem(a) - ordem(b)).map((g) => {
      const conhecido = Object.hasOwn(APS, g.base) ? APS[g.base] : null;
      const itens = [...g.itens].map(([id, canais]) => ({ id, canais: [...canais].sort((x, y) => x - y) }));
      const todos = [...new Set(itens.flatMap((i) => i.canais))].sort((x, y) => x - y);
      const nomeCanal = `${g.base === 'low power alarms' ? 'Baixa potência' : 'Curto na entrada'} ${todos.length === 1 ? `no canal ${todos[0]}` : `nos canais ${todos.length ? e(todos) : ''}`}`;
      return { titulo: g.porCanal ? nomeCanal : conhecido?.[0] ?? g.original, fazer: conhecido?.[1] ?? PORTAL_APS, itens,
        quantos: `${itens.length} ${g.base === 'ecu sem comunicação há mais de 24 h' ? (itens.length === 1 ? 'ECU' : 'ECUs') : itens.length === 1 ? 'micro' : 'micros'}` };
    });
  }
  const textoItem = (i) => `${i.id}${i.canais.length ? ` (${i.canais.length === 1 ? 'canal' : 'canais'} ${e(i.canais)})` : ''}`;

  const api = { TIPOS, explicar, APS, agruparAps, textoItem };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.SolarAlertas = api;
})(globalThis);
