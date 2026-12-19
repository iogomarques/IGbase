/* Alertas da SolarEdge em português: título e o que fazer, resumidos da lista oficial "Alert Types" da API V2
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

  const api = { TIPOS, explicar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.SolarAlertas = api;
})(globalThis);
