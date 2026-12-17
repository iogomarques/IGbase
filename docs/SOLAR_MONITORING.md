# Solar Monitoring

Painel só de leitura com a situação e a geração das usinas dos clientes (APsystems e SolarEdge; a Hoymiles entra depois). No ar como "Em teste" desde a 1.10.85.

- **De onde vêm os dados:** um robô fora deste repositório grava as tabelas `monit_*` no Supabase. O site só lê e nunca comanda equipamentos.
- **Quem vê:** o administrador sempre vê. Os demais, só quem tem `igbase_acessos.monitoramento = true`, marcado em Configurações > Acessos da IG Solar. A regra está no banco (`igbase_ve_monitoramento()`), não só na tela.
- **Arquivos:** `solar-monitoring/dados.js` (busca e contas, testado em `tests/monitoring.test.cjs`), `app.js` (telas), `grafico.js` (colunas por dia).

- **Resumo diário:** às 8h30, a função `monit-resumo` (fora deste repositório) envia por e-mail o que mudou desde o último envio. Quem recebe fica em `monit_avisos`, que só o administrador lê e muda (aba Avisos, `avisos.js`).

- **Link do e-mail:** `/solar-monitoring/#usina-<id>` abre a ficha da usina, inclusive depois do login.
- **Celular (até 760px):** a ordem muda por CSS (números, o que mudou, lista de 10, mapa) e a busca fica atrás do botão Buscar.

## Regras dos números
- **Esperado do dia:** mediana de kWh por kWp das usinas normais da mesma cidade (pelo menos 3); se forem poucas, de todas (pelo menos 5). É estimativa.
- **Perda:** média de `esperado - gerado` nos últimos 7 dias lidos, só para usinas com falha. Sem dados, não inventa número.
- **Zero em usina sem internet** é falta de dados, não geração zero.
- **"Geração zerada":** o portal diz normal, mas as 3 últimas leituras ou mais deram zero.
- **Desde quando:** a SolarEdge informa. Na APsystems só há data se o robô viu a mudança acontecer.
- **Créditos (`creditos.js`):** o administrador envia os PDFs da Equatorial; `solar-distribution/engine.js` lê (**mudar o `parseInvoice` afeta os dois sistemas**). Uma linha por unidade e mês em `monit_faturas`, PDF na pasta privada `monit-faturas`; CPF/CNPJ não é gravado. Vale a fatura mais nova de cada unidade; "falta a fatura nova" aparece 15 dias depois da leitura prevista. O botão Buscar traz os PDFs que o Solar Organization guardou na mesma conta (`<user_id>/equatorial/`, só leitura); a coluna `vindas` lembra quais já entraram. Faturas recebidas por e-mail (função `monit-receber`, fora deste repositório) entram sozinhas quando o remetente é confirmado e a unidade é conhecida; as outras ficam em `monit_recebidos` para o administrador conferir. O robô usa `engine.js` e `creditos.js` desta pasta, presos a uma versão do GitHub: **ao mudar um deles, publicar a função de novo**.
