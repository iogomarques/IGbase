# Solar Monitoring

Painel só de leitura com a situação e a geração das usinas dos clientes (APsystems e SolarEdge; a Hoymiles entra depois). No ar como "Em teste" desde a 1.10.85.

- **De onde vêm os dados:** um robô fora deste repositório grava as tabelas `monit_*` no Supabase. O site só lê e nunca comanda equipamentos.
- **Quem vê:** o administrador sempre vê. Os demais, só quem tem `igbase_acessos.monitoramento = true`, marcado em Configurações > Acessos da IG Solar. A regra está no banco (`igbase_ve_monitoramento()`), não só na tela.
- **Arquivos:** `solar-monitoring/dados.js` (busca e contas, testado em `tests/monitoring.test.cjs`), `app.js` (telas), `grafico.js` (colunas por dia).

- **Resumo diário:** às 11h30 (era 8h30 até 19/12/2026), a função `monit-resumo` (fora deste repositório) envia por e-mail o que mudou desde o último envio. Quem recebe fica em `monit_avisos`, que só o administrador lê e muda (aba Avisos, `avisos.js`).

- **Prioritárias e anotação (1.10.111):** na ficha, quem vê o painel marca a usina como prioritária e escreve uma anotação da equipe. A gravação é feita pelas funções `monit_marcar_prioritaria` e `monit_anotar` do banco, que conferem a permissão e guardam quem fez. Depois de cada leitura (8h20, 11h20, 14h20 e 17h20), `monit-resumo` envia um e-mail só com as prioritárias que mudaram: situação, alerta novo ou fechado, e geração zerada ou abaixo de 60% do esperado em 2 dias seguidos. Na APsystems, volta ao normal lida antes das 10h só conta se a leitura seguinte confirmar. Não gasta consulta das APIs.
- **Chamados de garantia (1.10.118):** uma base só para a equipe, `monit_chamados` (SQL 14 do MONITORAMENTO). Lê quem pode ver o painel; grava só pelas funções `monit_salvar_chamado`, `monit_vincular_chamado` e `monit_encerrar_chamado`, que conferem a permissão e guardam quem fez.
  - **Situação:** os botões ficam em linhas, uma pergunta por linha (1.10.119), e as contas fecham: todas = normais + precisam de atenção; precisam de atenção = com falha + sem internet = "Com problema, sem chamado" + "Com problema, com chamado". "Normais, com chamado" são as que têm o selo "Normalizou · chamado aberto". Uma frase abaixo diz o que a lista mostra. Sem nenhum chamado aberto, a tela fica como era. Se a tabela não existir, também.
  - **Vincular à usina:** aparece só quando chega chamado sem dar para saber a usina (o robô não chuta).
  - **Entrada automática:** e-mails da Ecori, SolarEdge, APsystems e WM Trading são encaminhados ao endereço de recebimento (fica só no MONITORAMENTO, que é privado) e a função `monit-receber` cria ou atualiza. Resposta do fabricante reabre chamado encerrado. O e-mail nunca troca a usina já ligada.
  - **Encerrar é sempre de uma pessoa:** a usina voltar ao normal não encerra nada. Registrar de novo o número de um chamado encerrado reabre o mesmo.
  - **Número da Ecori:** o prefixo muda com o painel (ST-, TG-, LR-) e os dígitos não; o banco compara pelos dígitos.
  - **Texto de fora** (assunto e corpo de e-mail) sempre passa por `esc()`.
- **Alertas da SolarEdge (`alertas.js`):** título e o que fazer resumidos da lista oficial "Alert Types" (conferidos item a item em 19/12/2026), sem acréscimos. Tipo fora da lista: nome original e "ver no portal". O robô usa uma cópia (`resumo/alertas.js` no MONITORAMENTO): **ao mudar, copiar para lá e publicar `monit-resumo`** (o teste de lá avisa).

- **Link do e-mail:** `/solar-monitoring/#usina-<id>` abre a ficha da usina, inclusive depois do login.
- **Celular (até 760px):** a ordem muda por CSS (números, o que mudou, lista de 10, mapa) e a busca fica atrás do botão Buscar.

## Regras dos números
- **Esperado do dia:** mediana de kWh por kWp das usinas normais da mesma cidade (pelo menos 3); se forem poucas, de todas (pelo menos 5). É estimativa.
- **Perda:** média de `esperado - gerado` nos últimos 7 dias lidos, só para usinas com falha. Sem dados, não inventa número.
- **Zero em usina sem internet** é falta de dados, não geração zero.
- **0 kWh em usina normal (1.10.119):** se o portal diz normal e as 3 últimas leituras ou mais deram zero, a usina continua em "Normais", com a observação "0 kWh nas últimas N leituras". Quem diz se há falha é o fabricante. Ela não entra na conta do esperado.
- **O que os dados mostram (ficha):** só fatos e contas, sem adivinhar causa: quantas vezes entrou em alarme em 7 dias e em que leitura, quanto gerou desde a falha comparado com o esperado (abaixo de 60% é critério da IG Solar) e há quantos dias está sem internet. Conferido no banco em 19/12/2026: as causas deduzidas antes (intermitência, roteador trocado, falha pequena) não se sustentavam; a APsystems sai do alarme à noite e volta na leitura das 11h.
- **Desde quando:** a SolarEdge informa. Na APsystems só há data se o robô viu a mudança acontecer.
- **1.10.113 (19/12/2026):** as abas Créditos e Histórico saíram do painel (pedido do Iogo: só o que dá para usar agora; comparar créditos é do plano pago). `creditos.js`, `monit_faturas` e a pasta `monit-faturas` continuam (o robô `monit-receber` e os testes usam). Para voltar: abas e `<script>` em `index.html` e a chamada `montarCreditos` em `app.js` (ver o commit da 1.10.113).
- **Créditos (`creditos.js`):** o administrador envia os PDFs da Equatorial; `solar-distribution/engine.js` lê (**mudar o `parseInvoice` afeta os dois sistemas**). Uma linha por unidade e mês em `monit_faturas`, PDF na pasta privada `monit-faturas`; CPF/CNPJ não é gravado. Vale a fatura mais nova de cada unidade; "falta a fatura nova" aparece 15 dias depois da leitura prevista. O botão Buscar traz os PDFs que o Solar Organization guardou na mesma conta (`<user_id>/equatorial/`, só leitura); a coluna `vindas` lembra quais já entraram. Faturas recebidas por e-mail (função `monit-receber`, fora deste repositório) entram sozinhas quando o remetente é confirmado e a unidade é conhecida; as outras ficam em `monit_recebidos` para o administrador conferir. O robô usa `engine.js` e `creditos.js` desta pasta, presos a uma versão do GitHub: **ao mudar um deles, publicar a função de novo**.
