# Solar Replacement — base do subsite

Pedido do usuário em 20/11/2026: começar um subsite de acompanhamento de garantias a partir de uma ideia do sócio
(texto "Pacote MVP" + parte de RMA, fora do repositório). A ideia foi escrita como sistema novo (Next.js, banco próprio,
Storage, API de OCR); aqui ela foi adaptada à estrutura do IG Base. Nome definido pelo usuário em 20/11/2026: **Solar Replacement**
(troca solar). Além dos chamados de garantia, o subsite cobre rastreabilidade dos seriais por usina, estoque de backup,
logística reversa/depósito, conferência pelo monitoramento, ressarcimento e documentos.

## Base compartilhada (1.10.122, 30/12/2026)

O Replacement usa os mesmos chamados e usinas do Solar Monitoring. Onde este bloco e o resto do arquivo divergirem, vale este bloco.

- **Quem usa:** a mesma equipe do Monitoring (`igbase_ve_monitoramento()`). Conta sem acesso vê um aviso e não carrega nada.
- **Banco:** `sql/16-replacement-unificado.sql` do MONITORAMENTO. Tabelas `rep_modelos`, `rep_config`, `rep_usinas`, `rep_chamados` (um para um com `monit_chamados`), `rep_visitas` e `rep_equipamentos`. A tela só lê; gravação só pelas funções `rep_*`.
- **Um registro só:** todo chamado de `monit_chamados` aparece aqui, e chamado criado aqui nasce lá. Usina, origem, número, serial e status ficam em `monit_chamados`; o resto, em `rep_chamados`, criado na primeira edição.
- **Gravação por campo, sozinha:** cada campo vai com o valor que a pessoa via. Se outra pessoa mudou o mesmo campo, nada é sobrescrito e a tela pergunta qual fica. Sem internet, o que foi digitado continua na tela e é enviado depois.
- **Usinas:** as do Monitoring têm id `m<número>`; as de fora dele, `x…`. Uma usina pode ter vários chamados abertos.
- **Visitas:** várias por chamado ou direto na usina, com linha do tempo. Não mudam as datas do chamado nem o ressarcimento.
- **Troca concluída encerra o chamado no Monitoring**, devolve o backup ao estoque e ativa os seriais novos, tudo junto ou nada. Encerrado no Monitoring sem troca aparece como "Encerrado no Monitoring" e o ressarcimento para nessa data.
- **Excluir apaga também do Monitoring.** O que veio do fabricante pede uma segunda confirmação; o normal é encerrar.
- **Fabricante:** a tela mostra o status e o texto do e-mail como vieram, sem interpretar. Observações são internas e não vão para o dossiê.
- **Sugestão de serial:** micros apontados pela APsystems (`monit_aps_diagnostico`), só para clicar e preencher. Serial já preenchido mostra o defeito que ela aponta, com a data do e-mail. Motivos em português pelo dicionário do Monitoring (`/solar-monitoring/alertas.js` e `dados.js`); sem ele, o texto original.
- **Alertas da SolarEdge (1.10.123):** todo chamado de usina SolarEdge, inclusive interno (1.10.124), mostra os alertas abertos dela (`monit_alertas`), com peça, série, erros e o que fazer.
- **Atualização automática (1.10.123):** a cada 5 minutos (`atualizarSozinho`; `store.atualizar` descarta a resposta se algo mudou durante a carga). Espera com gravação pendente, conflito aberto, fotos em envio, chamado novo, importação, rascunho, janela aberta ou uso nos últimos 15 segundos.
- **Fotos:** `equipe/<chamado>/<foto>.jpg` no mesmo bucket privado.
- **Links:** `/solar-replacement/#chamado-<id>`, `#nova-usina-<id>` e `/solar-monitoring/#usina-<id>`.
- **Dados antigos:** a área `solarReplacement` da conta não é lida nem alterada; fica como reserva.
- **Importar garantias:** cria os chamados na base compartilhada, depois do resumo e da confirmação.

## Onde está

- Pasta `solar-replacement/` (`index.html`, `engine.js`, `store.js`, `app.js`, `styles.css`), no modelo do Solar Distribution.
- Publicada em `/solar-replacement/`. Desde a 1.10.50 (22/11/2026) aparece no Hub (cartão "Em teste") e no menu Sistemas, a pedido do usuário, para os testes. A página segue com `meta robots noindex` até o lançamento oficial.
- Até a 1.10.121: dados na linha da conta (`configuracoes_documento`), área própria `solarReplacement`. A gravação relê a linha e preserva
  as demais áreas (empresas, Budget, Distribution etc.), como no `solar-distribution/store.js`. Grava sozinho ~1 s após cada mudança.
- Testes: `tests/replacement.test.cjs`.

## O que a base faz

- **Usinas**: ID no monitoramento (âncora, ex.: IOGO/EMA), nome, cliente, marca, kWp, fator de geração (kWh/kWp/dia) e tarifa (R$/kWh).
- **Modelos** (Ajustes): marca, modelo, tipo, potência (kW) e número de entradas. Começa com DS3-D (2,0 kW, 2 entradas) e QS1-A (1,5 kW, 4 entradas).
- **Chamado**: usina, serial com defeito (12–15 dígitos), modelo, potência afetada (equipamento inteiro, 1 entrada ou outra),
  checklist 01–04 com a legenda da ideia, perda de geração confirmada, nº do caso no fabricante, link do vídeo, backup,
  depósito (destino garantia ou sucata) e troca final.
- **Etapas** pelo que já aconteceu: 1 visita e testes → 2 aguardando o fabricante (nº do caso) → 3 backup instalado (opcional)
  → 4 peça no depósito → 5 troca concluída.
- **Estoque de backup**: instalar backup marca "em uso" na usina; a troca final devolve o backup ao estoque, ativa o serial novo
  na usina e marca o defeituoso como em garantia (ou sucata).
- **Ressarcimento**: perda/dia = potência afetada × fator; dias parados = abertura → instalação do backup (padrão; sem backup, até a troca final;
  a opção "até a troca final" fica em Ajustes); dias indenizáveis = dias parados − carência (30 dias por padrão); valor = dias × perda/dia × tarifa, arredondado
  em centavos. Exemplo da ideia: 2,0 kW, fator 4,83, R$ 1,25, 45 dias indenizáveis = R$ 543,38 (0,5 kW = R$ 135,84).

## Próximas partes (ordem sugerida no plano)

1. Dossiê PDF para o fabricante (testes e fotos reduzidas; sem vídeo) e etiquetas térmica 100×50 mm e A4.
2. Leitura do serial pela câmera e conferência de prints do monitoramento por OCR no navegador (`situacaoSerial` já classifica
   ativo / em garantia / substituído / backup de outra usina).
3. Relatório por usina e período; preparação para outras integradoras.

## Decisões

Definidas em 20/11/2026: perda contada até a instalação do backup; carência de 30 dias para todos (pode mudar depois);
um login para a empresa toda no início.

Nome: Solar Replacement (20/11/2026).

Evidências por fotos, sem vídeo (20/11/2026: vídeo ocupa muito espaço e bagunça o lançamento). O campo "link do vídeo" da base sai quando as fotos entrarem.

Fotos: armazenamento do Supabase, pasta privada `solar-replacement` (autorizado em 20/11/2026). Cada conta só acessa a própria pasta (id do usuário); só imagens de até 2 MB; o site reduz cada foto para cerca de 100 a 300 KB e aceita até 20 por chamado. Script único: `docs/solar-replacement-fotos.sql` (rodar no SQL Editor do Supabase; o conector automático não conseguiu entrar no banco). O dossiê em PDF leva as fotos e é a cópia definitiva.

Espaço criado em 21/11/2026 pelo SQL Editor (projeto IG Base), com o usuário logado no painel. O SQL Editor avisa "operação destrutiva" por causa dos `drop policy if exists`: eles só apagam as quatro regras do próprio Solar Replacement, então pode confirmar. Testado na conta real: envio e leitura funcionam; pasta de outra conta, acesso sem login e arquivo que não é imagem são recusados.

Etiqueta: folha A4 adesiva 3 × 8 (70 × 37 mm), decisão do Iogo em 18/12/2026.

## 1.10.54 (22/11/2026)

Tela no mesmo modelo do Solar Distribution: abas sublinhadas, título por aba, linha discreta "Salvo na conta às HH:MM" com o botão "Salvar agora" só quando há alteração pendente ou erro (o site salva sozinho; 1.10.97), lateral com Chamados, Usinas e Estoque, filtros de chamados (Em andamento, Concluídos, Todos; ordem) e "+ Novo" conforme o modo.

## 1.10.105 (18/12/2026)

Dossiê PDF para o fabricante (equipamento, usina, testes, datas e fotos; sem anotações internas nem ressarcimento), etiqueta da peça e etiquetas dos backups (A4 3 × 8 com QR do serial, começando em qualquer posição da folha) e importação da planilha de garantias em Ajustes (XLSX/CSV, com resumo antes de gravar e modelo CSV). Tutorial atualizado. Continua "Em teste" até o Iogo decidir o lançamento.
