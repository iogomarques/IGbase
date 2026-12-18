# Solar Distribution — rateio dos créditos de energia

Subsite `/solar-distribution/`, publicado na versão 1.10.10 (30/10/2026). Organiza quanto da energia de cada usina geradora vai para cada unidade consumidora (UC). Em cada usina o rateio fecha 100%.

## Regras definidas pelo usuário

- **Fonte da verdade:** as faturas e a planilha de exemplo do usuário (dados reais ficam só no computador, nunca no repositório).
- **Geração base:** potência (kWp) × fator 115 kWh/kWp/mês, como na planilha (padrão). Opcional, escolhido por usina em "Fonte da geração": geração real do monitoramento (APsystems, SolarEdge ou outro), informada à mão, ou a energia injetada lida na fatura da geradora (`injecaoFatura`, guardada à parte). Dados antigos com `usarGeracaoReal` continuam valendo como "outro monitoramento". Confirmado pelo sócio do usuário em 30/10/2026.
- **Geração para rateio** (planilha, "GERAÇÃO PARA RATEIO" = geração − consumo da geradora): da geração sai o consumo do mês da própria geradora que passar do mínimo dela (30/50/100). Abaixo do mínimo a concessionária cobra o mínimo e não usa crédito (Lei 14.300/2022, art. 16 §1º; excedente = injetada − consumida, art. 1º). Ex.: geradora de exemplo consumiu 64 kWh, mínimo trifásico 100 → nada é descontado (planilha tem 0). O fator (115) é editável por usina: 95, 120, 130 etc., e a sugestão de ampliação usa o fator da usina (a do sistema usa a média dos fatores).
- **Método:** proporcional ao **consumo médio (consumo total)** de cada unidade, mais o ajuste manual em pontos percentuais.
- **Porcentagens inteiras**, fechando 100% pelo método dos maiores restos.
- **Geradora:** opção de reservar uma parte para a própria geradora; padrão 0%.
- **Várias usinas:** uma unidade pode receber de várias. As usinas atendem na ordem da lateral. Cada usina atende primeiro as unidades que só podem receber dela; a energia que sobra vai para as que também recebem de usinas seguintes, e o que faltar passa para a próxima usina. Se sobrar energia, ela é dividida na mesma proporção, para fechar 100%.
- **Mínimo não compensado:** 30 kWh (monofásico), 50 (bifásico), 100 (trifásico), lido do "Tipo de fornecimento" e editável. Na fatura, "CONSUMO NÃO COMPENSADO" acima do mínimo significa que a geração não cobriu o consumo, e o site avisa. Nesse caso aparece a **sugestão de ampliação**: kWh acima do mínimo ÷ 115 = kWp a ampliar, convertido em placas de 620 W, ou aumentar a porcentagem da unidade (confirmado pelo sócio em 30/10/2026: não compensado acima de 30/50/100 = geração menor que o consumo).

## O que as faturas da Equatorial trazem (confirmado nos exemplos)

- `RAMAL: 0% <UC>`, `Tipo de fornecimento`, linha de datas (leitura anterior, atual, dias, próxima), titular e CPF/CNPJ.
- `INFORMAÇÕES DO SCEE`: geração do ciclo da geradora, excedente recebido (= geração do ciclo × % da unidade), crédito recebido, saldo, saldo a expirar.
- `CADASTRO RATEIO GERAÇÃO: UC <geradora> = N%`: rateio vigente. O site usa esse campo para ligar a unidade à usina e mostrar o "rateio atual".
- Histórico de 13 meses com LIDA/MÉDIA. A média desses valores é a média impressa na fatura e vira o consumo médio. Na geradora o histórico mistura geração e consumo; usa-se `ENERGIA GERAÇÃO` (medida) e o consumo do mês.
- Unidade lida antes ou no mesmo dia da geradora recebe o crédito do ciclo anterior. O site avisa comparando os dias de leitura.

## Regras de distribuidora consideradas (fontes públicas)

Percentuais somando 100% (o titular pode reservar parte para a geradora); no autoconsumo remoto, todas as UCs com o mesmo CPF/CNPJ da geradora; alteração vale a partir do ciclo seguinte ao pedido (pedir com cerca de 30 dias de antecedência); créditos válidos por 60 meses. Fontes: cartilha de faturamento GD da Cemig e formulário de compensação da Energisa (mesma regulação ANEEL).

## Estrutura

| Arquivo | Função |
| --- | --- |
| `solar-distribution/engine.js` (`SolarDistribution`) | Leitura da fatura (`parseInvoice`), modelo, `sugerir` (cascata entre usinas), `calcular` (ajustes, projeção, alertas), `inteiros`. Exporta CommonJS |
| `solar-distribution/store.js` (`IGDistributionStore`) | Grava em `configuracoes_documento.data.solarDistribution` (versão 1), relendo a linha e conferindo `updated_at`; preserva empresas, Budget e demais áreas |
| `solar-distribution/app.js` | Tela: lateral Usinas/Unidades, abas Rateio (com o lançamento de faturas no topo, desde a 1.10.52), Usinas e Unidades (consulta, edição recolhida) e Histórico; leitura de PDF com pdf.js; formulário de rateio em PDF com jsPDF |
| `solar-distribution/index.html`, `styles.css` | Página no esqueleto do Budget/Organization (usa `/solar-budget/styles.css` e `/shared/presentation.css`) |
| `solar-distribution/report.js` (`IGDistributionReport`) | PDFs: relatório do cliente (empresa no cabeçalho) e formulário da Equatorial |
| `tests/distribuicao.test.cjs` | 29 testes com dados fictícios |

Rascunho não salvo fica no navegador (`igbase:solar-distribution:v1:<userId>`) até ir para a conta (salvamento automático ou "Salvar agora"). Rateios salvos no histórico são cópias fixas: não mudam quando o cadastro muda.

## Validação desta versão

- Suíte Node: 11 testes do Solar Distribution e 7 de faturamento.
- Teste completo no navegador com Supabase simulado e as 6 faturas reais de exemplo (localmente): leitura de todas, ligação automática à usina pelo rateio cadastrado, rateio 22/21/38/19% para 4 unidades com 33,3 kWp, ajuste bloqueando 103% e liberando 100%, formulário PDF, histórico após recarregar, celular sem rolagem lateral.
- Pendente: teste com a conta de teste no site publicado; confirmar com o usuário os pontos em aberto da primeira versão.

## Modos de distribuição e placa (usuário, 30/10/2026)

- **Homogênea** (padrão, como a planilha): toda a energia na proporção do consumo médio.
- **Prioritária**: unidades marcadas como prioritárias (coluna "Prioritária" no rateio ou caixa na ficha da unidade) recebem primeiro o suficiente para todo o consumo; o resto é dividido proporcionalmente entre as demais. Se nem as prioritárias couberem, elas dividem a energia entre si. O modo fica salvo junto com cada rateio do histórico.
- **Potência da placa**: depende do projeto, então é um campo por usina, 620 W por padrão (planilha). Vazio = a sugestão de ampliação mostra só os kWp. Na falta total do sistema, as placas só aparecem se todas as usinas usam a mesma placa.
- Ao lançar faturas com uma única usina cadastrada, unidades sem vínculo pelo rateio cadastrado (ex.: unidade nova, ainda com 0%) são ligadas a ela automaticamente.

## Teste oficial no site publicado (30/10/2026, 1.10.13, conta de teste)

Usuário selecionou os 6 PDFs reais de exemplo no navegador do app; todos lidos. Aplicadas as faturas, 33,3 kWp × 115 = 3.829 kWh. Rateio homogêneo: 7 / 20 / 35 / 20 / 18% (100%); consumo 4.266 kWh, falta 437 kWh (~3,8 kWp, 7 placas de 620 W). Modo prioritário com uma unidade marcada: 7% → 8%, total 100%. Formulário PDF gerado (download no computador do usuário; conteúdo não aberto por Claude). Rateio salvo na conta, página recarregada: usina, 5 unidades e histórico voltaram. Console sem erros.

## Estrutura igual aos outros subsites (1.10.14)

- Lateral como no Solar Organization: busca, filtros (unidades: tipo de ligação, situação — não compensado acima do mínimo, sem usina, prioritárias), ordenação e "Limpar filtros". Filtros só mudam a lista exibida; a ordem do rateio continua a ordem das usinas.
- Clique no item da lateral leva ao rateio (usina ou linha da unidade, destacada); o lápis abre a ficha para editar, como "Editar cliente" no Organization. Unidade com não compensado acima do mínimo tem o ponto em laranja.
- Etapas no topo de "Lançar faturas": 1 Faturas · 2 Conferência · 3 Rateio · 4 Formulário (como "Lançamento do mês").
- Tela de carregamento comum (`.ig-startup` em `shared/presentation.css`) igual à do Organization, usada no Distribution, Budget e Empresas.

## Caso Silas, média de 3 meses e consumo da geradora (31/10/2026, 1.10.16)

Exemplos em `IG SOLAR\ARQUIVOS IG\RATEIO SILAS` (pastas GERADORA 01 e 02 = fonte; planilhas de fora = em análise, não 100%).

- Plano do usuário: geradora 1 (loja, UC 3.187.902.012-59) atende apartamento, chácara e casa do pai; geradora 2 (casa, UC 2.965.543.012-72) dá 100% à casa do pai. Produção média informada: geradora 1 = 1.200 kWh, geradora 2 = 890 kWh.
- **Regra do IG Base**: geração = média dos últimos 3 meses (90 dias), ou dos meses que a usina tiver. Campo "Geração dos últimos 3 meses" na usina; sem meses, usa kWp × fator.
- **Consumo da geradora** (planilha v7: consumo na geração = produção − injeção + consumo da rede): geração para rateio = produção − (produção − injetada) − consumo da rede acima do mínimo. A fatura da geradora traz o histórico mês a mês (consumo da rede e injeção alternados; as duas primeiras linhas são as médias impressas); o site guarda os últimos 3 meses. Conferido com setembro: loja injetou 639, consumiu 400 (mín. 30) → 269 de excedente, igual ao "GERAÇÃO CICLO" nas faturas das unidades. Com a média de 3 meses: loja 319 kWh, casa 236 kWh para o rateio. Sem esse desconto, 1.200/890 dariam sobra de ~533 kWh, o contrário das faturas.
- **Leitura**: UC ao lado do CEP, "CADASTRO / RATEIO GERAÇÃO" quebrado em duas linhas e SCEE com duas geradoras agora são lidos; a unidade é ligada a todas as geradoras que aparecem. As ligações seguem o cadastro atual da Equatorial: confira e ajuste para o plano novo.
- **Várias usinas**: o cálculo começa pela usina que atende menos unidades (a geradora 2, só a casa do pai, entrega 100%) e a outra cobre o que falta proporcionalmente.
- Resultado no navegador simulado (plano das pastas): geradora 2 → casa do pai 100%; geradora 1 → apartamento 46%, casa do pai 31%, chácara 23%; falta ~256 kWh/mês.

## Respostas do Ivoney (sócio, 31/10/2026) e versão 1.10.20

- A geradora envia o **excedente** às beneficiadas; as porcentagens seguem o **consumo médio de cada fatura** incluída no rateio (já era assim; confirma a base "consumo total", sem tirar o mínimo).
- **Geração**: vem das unidades geradoras — é informada a geração esperada de cada UFV. O campo virou "Geração esperada da UFV (kWh/mês)", até 3 meses com média.
- **Formulário**: é a etapa final, onde se imprime ou gera o arquivo para a distribuidora. Agora segue o modelo da aba RATEIO da planilha (cabeçalho Equatorial, identificação da UC com classe, endereço, bairro, CEP, cidade, e-mail, telefone e celular; inclusão/alteração/exclusão; compensação normal/consórcio; lista UC · CNPJ/CPF · %; IMPORTANTE; assinatura) e abre na própria página, numa prévia desenhada com o mesmo leitor de PDF das faturas (funciona em qualquer navegador e no celular), com "Baixar PDF" e "Abrir em outra aba" (1.10.21: o navegador do app bloqueava a nova aba). Classe, endereço, bairro, CEP e cidade vêm da fatura da geradora; e-mail e telefones são informados na usina. CEP da Equatorial corrigido para 74805-180 (a planilha tem "704805-18"); a citação da REN 482/2012 foi mantida como no modelo.
- **Saldo**: meses de saldo = saldo ÷ consumo médio; a tabela mostra "saldo dura ~N meses · novo rateio em mês/ano".
- Ainda em aberto: mínimo da geradora e período (3 ou 13 meses) para injeção/consumo da geradora; saldo não reduz a porcentagem sozinho.

## Respostas finais do Ivoney (31/10/2026, versão 1.10.23)

- **Mínimo da geradora não é considerado:** o consumo da rede da geradora sai inteiro da geração (como a planilha v7). O campo "Mínimo da geradora" saiu da tela. Os mínimos 30/50/100 continuam valendo para as **unidades** (alerta de não compensado e sugestão de ampliação).
- **Média de 3 meses:** a geração considerada é a média dos últimos 3 meses; se a usina tiver menos, a média dos meses que existirem. Vale para a geração esperada informada e para a injeção e o consumo da rede lidos do histórico da fatura da geradora.
- Caso Silas com a regra final: geradora 1 = 1.200 − 566 (consumida na hora) − 346 (rede) = 289 kWh; geradora 2 = 890 − 223 − 531 = 136 kWh. Rateio: geradora 2 → casa do pai 100%; geradora 1 → apartamento 39%, casa do pai 42%, chácara 19%. Faltam ~386 kWh/mês.

## Correção do entendimento sobre o mínimo (31/10/2026, versão 1.10.24)

O usuário explicou que "o mínimo não é considerado" quer dizer: **o mínimo nunca é compensado**, então ninguém recebe crédito para ele. Exemplo dele: mínimo 100 e consumo 200 → só 100 precisam ser enviados à unidade. A 1.10.23 tinha entendido o contrário para a geradora; foi corrigido.

- **Unidades:** a base do rateio é o que cada unidade precisa compensar = consumo médio − mínimo (30/50/100). Coluna "A compensar" na tabela; o resumo mostra "A compensar (sem o mínimo)" e a falta do sistema usa essa soma.
- **Geradora:** desconta o consumo da rede acima do mínimo dela (como as faturas mostram: loja consumiu 400 e usou 370 de crédito). Campo "Mínimo da geradora" de volta.
- **Média de 3 meses:** mantida (geração esperada e histórico da fatura da geradora; com menos meses, a média dos que existirem).
- **Saldo (1.10.25, usuário):** meses de saldo = saldo ÷ (consumo médio − mínimo), a parte que realmente usa crédito. Chácara do Silas: 1.283 ÷ 99 ≈ 13 meses.
- Silas: a compensar 234 (apartamento) + 386 (casa do pai) + 99 (chácara) = 720 kWh; sobra geradora 1 = 319, geradora 2 = 236. Rateio: geradora 2 → casa do pai 100%; geradora 1 → apartamento 48%, casa do pai 31%, chácara 21%. Faltam ~166 kWh/mês.

## Duas formas de calcular: com ou sem o saldo (31/10/2026, versão 1.10.26)

Pedido do usuário: o usuário decide em "Saldo das unidades", na aba Rateio.

- **Não considerar (padrão):** a necessidade de cada unidade é consumo médio − mínimo. O saldo guardado não muda a porcentagem; serve para deixar o rateio muito tempo (ex.: um ano) sem mexer.
- **Considerar o saldo:** informa-se em quantos meses o rateio será refeito (padrão 3). Necessidade = consumo médio − mínimo − saldo ÷ meses (nunca abaixo de zero). A energia vai para quem não tem saldo; o rateio deve ser refeito nesse prazo.
- Silas com saldo (3 meses): chácara 0% (saldo de 1.283 kWh cobre); geradora 1 → apartamento 61%, casa do pai 39%; geradora 2 → casa do pai 100%. Sem saldo: 48% / 31% / 21%.
- O histórico guarda qual forma foi usada em cada rateio salvo.

## Mínimo de 1% e saldo de 3 meses (31/10/2026, versão 1.10.27)

Regras explicadas pelo usuário:
- **A Equatorial exige no mínimo 1%** para cada unidade do rateio, sempre em números inteiros (nada de 0% ou 0,1%). Vale em todos os modos (homogêneo, prioritário, com ou sem saldo). Quem daria menos de 1% fica com 1% e o restante é dividido em inteiros entre as demais; ajuste manual abaixo de 1% é erro.
- **Com o saldo:** prazo fixo de 3 meses (90 dias). A unidade cujo saldo cobre 3 meses do que ela usa (consumo − mínimo) fica com 1%; as demais, mesmo com algum saldo, recebem normalmente pelo consumo − mínimo. O campo de meses saiu da tela.
- Exemplo do usuário (usina de 10.000 kWh, 4 unidades de 2.500 kWh, 2 com saldo para mais de 3 meses): 49% / 49% / 1% / 1%.
- Silas com saldo: geradora 1 → apartamento 60%, casa do pai 39%, chácara 1%; geradora 2 → casa do pai 100%.

## Testes e melhorias de usabilidade (03/11/2026, versão 1.10.29)

Testado localmente com banco simulado (nada gravado no Supabase real): 12 faturas reais lidas sem erro; fluxo lançar → rateio → ajuste → formulário → salvar → recarregar → formulário do histórico; caso Silas confere com o documentado (G1 48/31/21%, G2 100%); celular sem rolagem lateral; console sem erros. Suíte: 26 testes do Distribution e 8 de faturamento passando.

Corrigido:
- Depois de lançar as faturas, a usina sem potência/geração aparecia como **"Nenhuma unidade ligada"**, mesmo com unidades ligadas. Agora mostra "Falta a geração", as unidades ligadas e os campos de potência e geração esperada ali mesmo, mais o botão "Usar a energia injetada da fatura" (troca a fonte da usina para a injeção lida; continua editável em Usinas).
- Ao digitar um ajuste (ou qualquer campo) e apertar Tab, a tela era redesenhada e o cursor sumia. Agora o foco passa para o campo seguinte.
- Formulário gerado pelo **Histórico** saía sem classe, endereço, bairro, CEP, cidade, e-mail e telefones. Os rateios salvos agora guardam esses dados; os antigos usam os dados atuais da usina só nesses campos (porcentagens e UCs continuam as do histórico).
- UF da cidade no formulário vem da fatura (antes fixo "GO"). Classe da fatura sem o traço sobrando no fim. Texto longo no formulário diminui a letra para caber antes de cortar.
- Mínimo vazio usa o da fase (30/50/100) em todo o cálculo; antes a projeção de saldo usava 100 fixo.

Melhorado:
- Soma ao vivo enquanto digita o ajuste (selo "x% de 100%" e coluna Final).
- Cabeçalho da usina mostra a energia que de fato vai para o rateio (ex.: "1.200 kWh → 319 kWh para o rateio, descontado o consumo da geradora").
- Avisos de cada unidade ficam na linha dela (botão "N avisos"); em cima ficam só os gerais e um resumo.
- Tabela de conferência das faturas com UC, tipo e nome legíveis.

## Clientes, lançamento guiado e relatório do cliente (05/11/2026, versão 1.10.30)

Pedido do usuário: com 50–60 clientes, achar as usinas e unidades de cada um (ex.: "as do Silas"), deixar claro o que precisa ser feito no lançamento e entregar ao cliente um PDF único, no estilo da fatura do Solar Organization, mostrando a situação da usina e a empresa que presta o serviço.

- **Clientes** (`data.clientes`, `clienteId` em usinas e unidades): a lateral abre em "Clientes" (busca por nome, UC ou CPF/CNPJ; filtros por situação). Escolhido um cliente, as abas Rateio, Usinas, Unidades e Histórico mostram só o que é dele. Sem cliente escolhido, o Rateio é um painel geral com um cartão por cliente (pendências, falta de geração, pronto). Dados antigos são organizados sozinhos pelo CPF/CNPJ do titular da usina (`organizarClientes`, ids derivados do documento ou da usina, sem gravação automática).
- **Lançamento guiado** ("Lançar faturas"): 1 escolher as faturas de um cliente; 2a cliente (achado pelo CPF/CNPJ ou novo pelo titular); 2b faturas lidas; 2c geração esperada (ou kWp) de cada geradora, pedida antes de aplicar; 2d tabela "quem recebe de qual usina", marcada pelo cadastro atual da Equatorial e editável; 3 aplicar e abrir o rateio do cliente.
- **Etapas e "O que falta"** no topo do rateio do cliente (`pendencias`): faturas, geração, ligações, consumo, 100%. O relatório e o "Salvar no histórico" só liberam com a lista vazia. **Mapa do rateio**: uma barra colorida por usina com a porcentagem de cada unidade.
- **Relatório do cliente (PDF)** (`solar-distribution/report.js`): cabeçalho com a empresa do cadastro do IG Base (logo, dados, cor, rodapé), cliente, resumo (energia para o rateio, a compensar, falta/ampliação), uma seção por usina (geração, consumo da geradora, barra e tabela das unidades com rateio atual e novo, crédito, saldo), pontos de atenção e próximos passos. Os formulários da Equatorial vão no fim do mesmo arquivo (opção marcada por padrão). Empresa: a escolhida no relatório, senão a do Organization. **1.10.34:** logo centralizado e maior na metade direita do cabeçalho; sem "próximos passos"; formulários da Equatorial fora do relatório, um PDF por usina.
- **Histórico** por cliente: cada rateio salvo guarda o cliente, o modelo do relatório (refeito igual, sem recalcular) e os dados da empresa sem o logo (o logo vem do cadastro; ~6 KB por rateio).

Testado localmente (banco simulado): caso Silas pelo fluxo guiado em duas escolhas de faturas (marcações vindas da Equatorial: apartamento → casa; casa do pai → loja e casa; chácara → loja), plano novo aplicado → 48/31/21% e 100%; segundo cliente (exemplos) com 33,3 kWp; painel geral; relatório com empresa e logo (4 páginas, 468 KB); histórico e relatório refeito; celular sem rolagem lateral; console sem erros. Suíte: 29 testes do Distribution e 8 de faturamento.

## Classificação GD, "a compensar" explicado e ampliação só em kWp (05/11/2026, versão 1.10.37)

Diretrizes do usuário:
- **Classificação GD (Lei 14.300):** lida da fatura — "INJEÇÃO SCEE - UC <geradora> - GD I" nas faturas das unidades e "INJEÇÃO SCEE - GD I" na da própria geradora (I/II/III → GD1/GD2/GD3). Campo `gd` na usina (editável na ficha); a unidade mostra a classificação de cada usina que manda crédito ("recebe como GD1"). Aparece no rateio, na ficha da unidade e no relatório.
- **"A compensar" = consumo médio − mínimo não compensado** (custo de disponibilidade: 30/50/100). A coluna mostra a conta embaixo do valor (ex.: "264 − 30 (mínimo mono)"), o resumo diz "consumo médio − mínimo" e o relatório explica.
- **Ampliação só em kWp:** o site informa quantos kWp de geração faltam e nunca sugere placas, inversores ou como executar (dimensionamento do instalador). O campo "Potência da placa" saiu (substitui a seção de 30/10 sobre placa).

## Consumo médio igual ao impresso na fatura (05/11/2026, versão 1.10.38)

Conferência do Silas: a média do site deixava de fora os meses marcados "MÍNIMO" e a Equatorial os inclui (chácara: site 129,43 × fatura 121,25). Agora entram todos os 13 meses, igual à fatura. Silas: a compensar 712 kWh (era 720), faltam 158 kWh/mês (era 166), rateio da loja 49/32/19% (era 48/31/21%); casa continua 100%. A fatura "casa do seu pai 100%" (pasta GERADORA 02) é idêntica, byte a byte, à da pasta GERADORA 01: o site a ignora como repetida, corretamente.

## Período da média das geradoras: 3 ou 13 meses (06/11/2026, versão 1.10.40)

Comparação com a planilha v7 do sócio (aba "relatorio"): ela calcula "CONSUMO NA GERAÇÃO" = geração − média de injeção + média de consumo (médias de 13 meses impressas na fatura) e a falta = consumo da geradora + consumo das unidades − geração, **sem descontar os mínimos**. Para o Silas isso dá ≈ 479 kWh. Diferença para o site: mínimos (≈ 220 kWh, que as faturas mostram não serem compensados: loja abateu 370 de 400, casa 448 de 548) e período (≈ 100 kWh).

Opção nova na aba Rateio, "Período da média das geradoras": últimos 3 meses (padrão, regra do Ivoney de 31/10) ou 13 meses (média impressa na fatura). Vale para injeção e consumo da rede das geradoras; o consumo das unidades é sempre a média da fatura. As médias de 13 meses (`mediaInjecao13`, `mediaRede13`) passam a ser guardadas ao lançar a fatura da geradora; usinas lançadas antes usam 3 meses e o site avisa para lançar de novo. Silas: 3 meses → 554 kWh, faltam 158 (49/32/19%); 13 meses → 454 kWh, faltam 258 (37/48/15%). Os mínimos continuam descontados nos dois casos.

## Ajuste de consumo por unidade (06/11/2026, versão 1.10.41)

Pedido do usuário: a média da fatura não mostra mudanças futuras (Silas: dois ares-condicionados novos na casa do pai; a planilha do sócio usa 750 kWh contra 416 da fatura). Na ficha da unidade, "Ajuste do consumo (previsão)": kWh/mês a somar ou tirar e o motivo (`consumoAjuste`, `consumoAjusteMotivo`). Consumo considerado = média da fatura + ajuste (nunca abaixo de zero); vale para o "a compensar", a falta, o saldo e o relatório (coluna com "fatura 416 + 334" e nota em Pontos de atenção). O ajuste fica guardado ao lançar faturas novas. Silas com o plano do sócio (loja → casa do pai 99% / chácara 1%; casa → apartamento 100%) e +334: faltam 493 kWh/mês (≈ 4,3 kWp), contra 532 da planilha, que não desconta os mínimos.

## Revisão de uso (06/11/2026, versão 1.10.42)

Revisão de UX pedida pelo usuário, percorrendo o fluxo como um usuário novo (tela vazia → lançar faturas do Silas → rateio → ajustes → relatório), no computador e no celular. Nada muda no cálculo.

- **Consumo previsto no lançamento:** no passo 2d, cada unidade tem "+ consumo previsto" embaixo do nome (kWh/mês a somar ou tirar e o motivo). Só altera o ajuste se o usuário mexer no campo; senão o ajuste guardado continua.
- **Consumo previsto no rateio:** o mesmo "+ consumo previsto" (ou "mudar ajuste") fica embaixo do nome da unidade na tabela de cada usina, sem sair da tela; o rateio recalcula ao sair do campo. Vazio ou 0 tira o ajuste e o motivo. A ficha da unidade continua com o mesmo campo.
- **Aplicar já salva na conta:** "Aplicar e ver o rateio" grava na conta e leva ao título do rateio (no celular a lateral fica em cima). Se a gravação falhar, fica o rascunho do navegador e o erro.
- **Avisos:** mensagens de sucesso somem sozinhas em 7 s; avisos e erros ficam; clique fecha. Mensagens de leitura sem "fatura(s)"; textos "1 mês"/"N meses" e "geração esperada informada" no lugar de "média de 1 mês(es)".
- **Barra de salvar** mais baixa e amarela quando há alterações não salvas.
- Depois de ler faturas, a tela desce até o passo 2a.

## Retirada de unidade e pedido de exclusão (15/11/2026, versão 1.10.45)

Caso real de um cliente (residência, loja nova e loja antiga; a loja antiga sai do rateio). Modelos do usuário: formulários "A RETIRAR" e "ALTERAR E INCLUIR" (fora do repositório).

- **Tirar do rateio:** botão "tirar do rateio" embaixo do nome da unidade na tabela da usina (ou "Fora do rateio" na ficha). Campo `foraDoRateio` na unidade; as ligações continuam, então "Voltar ao rateio" desfaz. O motor (`noRateio`) tira a unidade de `sugerir`, `calcular` (sem avisos de falta), da falta total, dos sistemas e das pendências.
- **Pedido à Equatorial (`pedidoEquatorial`):** compara o rateio novo com o cadastrado hoje (fatura da unidade, "CADASTRO RATEIO GERAÇÃO"). Formulário principal: marca **Inclusão** se alguma UC não tem % hoje e **Alteração** se alguma muda de %; lista só quem fica. **Pedido de exclusão** (PDF separado): marca Exclusão e lista as UCs com % hoje que saem (marcadas fora do rateio ou desligadas da usina), com o % de hoje, sem linha de total. O seletor manual "Tipo de solicitação" da usina saiu.
- Histórico guarda o pedido (`pedido`) para emitir os dois formulários de novo; o relatório mostra "Sai do rateio desta usina (pedido de exclusão à Equatorial)".
- Caso testado no simulado (3 meses): sem a loja antiga e com +1.921 kWh previstos na loja nova (herda o consumo), residência 25% e loja nova 75% (planilha do usuário: 24,02/75,98; o site usa inteiros).

Também: "Geração considerada" no resumo (tela e relatório, quadro em 3 colunas); a nota "valores estimados" foi para junto do resumo (o relatório do caso deixava uma página 2 só com ela); tabela "Faturas lidas" com o que foi lido embaixo do arquivo e o nome novo sem invadir a coluna ao lado; faturas com nome só de números viram "Unidade UC …"; tamanho do logo (Empresas, `logoEscala` 50–150%) vale no relatório.

## Relatório do cliente em uma folha (15/11/2026, versão 1.10.46)

Pedido do usuário: duas folhas ficam cheias demais e a segunda com poucas linhas fica feia. `relatorio()` desenha no nível normal e, se passar de uma folha, tenta níveis compactos (`NIVEIS`: letra ×0,94…×0,78, espaços ×0,86…×0,55, logo até 30/24/18/15 mm de altura; letra mínima 6 pt). Distâncias usam `dm()` (sem piso) e letras `fs()` (piso de 6 pt). Cliente e CPF/CNPJ na mesma linha. Pontos de atenção agrupados: uma linha para "a geração não cobre todo o consumo" e uma para "não compensado acima do mínimo", com as unidades listadas. Medido: 3 unidades no nível normal; 8 e 12 unidades (logo 150% inclusive) cabem em 1 folha nos níveis compactos. Se nem o mais compacto couber, sai em mais folhas e o site avisa.

## 1.10.52 (22/11/2026, pedido do usuário)

- "Lançar faturas" deixou de ser aba: fica no topo do Rateio (`#dist-lancar`). Com um cliente aberto, as faturas sem CPF conhecido vão para ele. Depois de aplicar, "Editar dados do cliente" abre logo abaixo para conferir. O endereço antigo `#faturas` abre o Rateio no lançamento.
- Usinas e Unidades são telas de consulta (ficha com geração, energia para o rateio, contato e % de cada unidade). A edição fica em "Editar dados desta usina/unidade". Depois de mudar, um aviso verde confirma que o rateio, o relatório e os formulários já usam os dados novos, com o botão "Ver o rateio".
- Salvamento automático: cada alteração vai para a conta 1,5 s depois da última (`salvarAuto`). Desde a 1.10.97 (UX8) a barra é uma linha discreta ("Salvo na conta às HH:MM") e o botão "Salvar agora" só aparece com alteração pendente ou erro.
- Histórico: marcar vários e "Excluir marcados".

## Faturas do mesmo mês e aviso "Atualizar" (17/12/2026, versão 1.10.91)

Pedido do usuário: faturas de meses diferentes estavam sendo aplicadas juntas, mesmo com a leitura falha. Decisão dele: **bloquear até resolver**.

- **Mês do lançamento** = o mês mais comum entre as faturas lidas (empate: o mais recente). Aparece no passo 2b.
- Fica **desmarcada e em vermelho**, e só entra com "Aplicar mesmo assim": fatura de outro mês; leitura incompleta (sem UC, mês, consumo médio ou tipo de fornecimento; na geradora, sem energia gerada); fatura mais antiga que a já aplicada naquela UC (substituiria dados mais novos).
- Duas faturas da **mesma UC marcadas** nunca entram juntas (a última sobrescreveria a outra).
- Motor: `mesRef`, `mesTexto`, `faltasLeitura`, `conferirLeitura` em `engine.js` (teste em `tests/distribuicao.test.cjs`).
- **Aviso "Atualizar"** (`shared/atualizar.js`, comum aos subsites): barra fixa no rodapé com o botão que refaz o processo. No Distribution: faturas lidas e não aplicadas ("Aplicar faturas") e rateio do histórico diferente do rateio atual do cliente ou mais velho que faturas aplicadas depois ("Atualizar o histórico"). No Organization: fatura calculada e dados mudados depois ("Atualizar cálculo"). No Budget: cotação mudada e não salva ("Salvar cotação"). Monitoring (só leitura) e Replacement (grava sozinho e não tem cálculo pronto) não precisam.

## 1.10.98 — cliente primeiro e autoconsumo explicado (18/12/2026)

- **Cliente obrigatório:** sem cliente aberto, o lançamento começa por "de quem é o rateio": escolher um cliente que já existe ou criar um novo com nome (CPF/CNPJ opcional). Só depois aparece o botão das faturas. "+ Novo cliente" leva a essa escolha (não cria mais "Cliente N" sem nome); "+ Nova usina" e "+ Nova unidade" sem cliente aberto pedem o cliente primeiro. Nome ou CPF/CNPJ igual a um cliente existente abre o existente. O cliente aberto tem prioridade sobre o palpite pelo CPF/CNPJ das faturas.
- **Autoconsumo (sem mudança de cálculo, confirmado pelo usuário com faturas de uma geradora real, NOV/2026):** a leitura "ENERGIA GERAÇÃO" da fatura é a energia **injetada** na rede, não a produção. Ex.: APsystems 3.150 kWh, injetada 79 kWh → autoconsumo 3.071 kWh; consumo total da geradora = autoconsumo + consumo da rede (2.240). Com a média de 3 meses o site desconta autoconsumo 3.081 + rede acima do mínimo 2.211 e sobra 0 kWh para as unidades. A tela agora diz "Injetada na rede" (antes "Geração"), explica a conta no passo 2c e detalha o desconto na linha da usina.
- Rateios já salvos não mudam: o cálculo é o mesmo e o histórico guarda cópias fixas.

## 1.10.99 — falta da própria geradora (18/12/2026)

- Pedido do usuário com print do caso real: o rateio mostrava "Faltam 125 kWh" e "cerca de 1,1 kWp" quando a geradora consumia mais do que gerava. A geradora usa a própria energia primeiro (autoconsumo + rede acima do mínimo); o que ela consome além da geração (`energiaUsina().faltaGeradora`) agora entra no `deficit` do sistema, na situação, no aviso (que separa unidades e geradora) e na sugestão de kWp. O rateio entre as unidades não muda.
- Ex. (média de 13 meses): geração 3.150, autoconsumo 3.054, rede acima do mínimo 1.661 → a geradora consome 1.566 a mais; com 125 das unidades, faltam 1.691 kWh/mês. Teste em `tests/distribuicao.test.cjs`.

## 1.10.100 — geração de 1 ou 2 meses alinhada com a fatura (18/12/2026)
- Pedido do usuário. O autoconsumo (geração − injetada) só faz sentido no mesmo período. Antes, com só 1 mês de geração do monitoramento, o site subtraía a injeção média de 3 ou 13 meses. Agora, quando a geração tem 1 ou 2 meses, a injeção e o consumo da rede da geradora vêm desses mesmos meses mais recentes da fatura (`mesesFaturaGeradora`), nos dois períodos (3 e 13). Com 3 meses de geração, nada muda.
- A fatura da geradora passa a guardar os 3 meses mais recentes do histórico (`historicoGeradora`, mês a mês: consumo da rede e injetada). Usina lançada antes não tem esses meses: fica a média de antes e a linha da usina pede para lançar de novo a fatura da geradora.
- A linha da usina diz "injetada e rede do mesmo mês da fatura". Teste em `tests/distribuicao.test.cjs`.
- Correções da revisão do Antigravity (18/12): R1 o PDF do cliente mostra o consumo real da geradora (`consumoGeradora`, com fallback para relatórios antigos) e quanto ela consome a mais do que gera; R2 a falta do sistema é a das unidades + a da geradora quando a geradora consome mais do que gera (a sobra de outra usina não cobre o consumo da geradora, que fica com 0%); M1 fatura sem a tabela de histórico guarda o mês atual (injetada e consumo do mês); M3 o lápis do cliente na lateral sai da escolha de cliente.
- M2 (decisão do Iogo, 18/12): ao lançar a fatura da geradora com geração nova, o valor vira o mês mais recente e empurra os antigos (`empurrarGeracao`); relançar a fatura do mesmo mês (mesma referência) só troca o mês mais recente.

## 1.10.101 — base do consumo por cliente e histórico que guarda tudo (18/12/2026)
- Pedido do usuário: o rateio pode partir do **consumo do mês da fatura** ("a partir deste mês o cliente consome isso todo mês") ou da **média de 3, 6 ou 13 meses**. A escolha é por cliente (`cliente.baseConsumo`: `mes`, `3`, `6`, `13`), obrigatória ao aplicar faturas e alterável em "Configurações do rateio". Vale para as unidades (`consumoNaBase`) e para a geradora (injeção e consumo da rede pelos mesmos meses, `periodoUsina`); a geração do monitoramento entra pelos meses informados (até 3; no modo mês, só o mais recente).
- A fatura da unidade passa a guardar o histórico mensal de consumo (`historicoConsumo`, mais recente primeiro: conferido com a fatura real da QD 19 LT 21, 648 = consumo do mês) e a da geradora os 13 meses (`historicoGeradora`). Fatura lançada antes usa a média da fatura e a tela pede para lançar de novo.
- Cliente sem escolha (rateios de antes) segue igual: unidades pela média da fatura e geradoras pelo período da conta.
- Caso real (QD 19 LT 21 + Jacanã, geração 3.150): mês → faltam 2.609 kWh (548 da unidade + 2.061 da geradora); 13 meses → 2.186.
- Histórico: todo rateio salvo fica guardado (acabou a substituição do mesmo mês da 1.10.71), com a base do consumo, o mês do rateio, a situação na época e os envios; o mais recente de cada cliente aparece "em vigor". Tela no padrão do Solar Organization (`shared/historico.js`).

## 1.10.102 — PDF original das faturas (18/12/2026)
- Pedido do Iogo: guardar as faturas da Equatorial usadas. Ao aplicar as faturas, o PDF vai para a pasta comum da conta (ver ARCHITECTURE.md), depois do lançamento e sem impedi-lo. O rateio salvo guarda a lista (`faturasPdf`) e o histórico mostra "Faturas originais (PDF)". Rateios de antes desta versão não têm os PDFs.

## 1.10.106 (18/12/2026, pedido do Iogo)
Lateral só de clientes (os botões Clientes/Usinas/Unidades saíram; escolha antiga guardada no navegador é ignorada). A contagem mostra só os ativos e cita os arquivados à parte. As abas Usinas e Unidades mostram só as do cliente escolhido (`seletorItens`, `nova-usina-cliente`, `nova-unidade-cliente`); sem cliente, pedem para escolher. Cliente único automático passa a considerar só os ativos.

## 1.10.107 (18/12/2026, melhorias M1–M3 da revisão 1.10.106)
"Todos os clientes" no cabeçalho só com outro cliente ativo (ou cliente arquivado aberto). Rótulos iniciais do HTML já dizem Clientes / + Novo cliente. Ordem no rateio e mover-usina contam só as usinas do cliente (troca com a vizinha do mesmo cliente na lista geral).

## 1.10.108 (18/12/2026, N1–N2 da revisão 1.10.107)
"↓ Depois" desligado na última usina do cliente (`lista.length-1`); rótulo inicial da lateral "Clientes".
