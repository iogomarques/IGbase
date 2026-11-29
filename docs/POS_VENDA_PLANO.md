# Pós-venda de faturas no IG Base: plano por etapas

## Contexto
A IG Solar quer trocar a SolarZ por um pós-venda próprio dentro do IG Base, que é o site central da empresa e, por enquanto, de uso só da IG Solar. A ideia original tem cinco passos: receber a fatura da Equatorial por e-mail, ler os dados, encaminhar o PDF ao cliente, comparar com a geração do inversor e mandar um resumo mensal (primeiro por e-mail, depois pelo WhatsApp).

O usuário pediu para **resolver primeiro as pendências e as dúvidas** e só depois construir, uma etapa por vez. Decisões já tomadas:
- 1ª entrega: receber, ler e encaminhar.
- Clientes: todos do pós-venda.
- Acesso: só a IG Solar, com uma única conta.
- Domínio no Registro.br, e o usuário mexe no DNS.
- Ainda não sabemos como a fatura chega por e-mail (anexo, link ou senha).
- O serviço de e-mail será decidido na etapa 0.

## O que o IG Base já tem e será reaproveitado
- **Leitor da fatura sem dependência do navegador:** `solar-distribution/engine.js`.
  - `linesFromItems` (:18) e `parseInvoice` (:23-63) leem UC, titular, CPF/CNPJ, referência, valor da fatura, consumo, saldo, injetada, datas de leitura e rateio.
  - O arquivo é exportado por `module.exports` e `globalThis`, então funciona no servidor (Deno) sem reescrever.
  - **Falta:** vencimento, linha digitável (código de barras) e PIX.
- **Extração do texto do PDF:** `pdfText` em `solar-distribution/app.js:286` (pdf.js), que será reproduzida no servidor.
- **Testes do leitor:** `tests/distribuicao.test.cjs` (modelo `fatura(o)`).
- **Modelo de subsite:** `solar-replacement/` (`index.html`, `engine.js`, `store.js`, `app.js`, `styles.css`). O registro de um sistema novo passa por:
  - cartão no Hub: `index.html:204`;
  - texto do login: `index.html:253`;
  - lista de destinos depois do login: `index.html:303`;
  - menu Sistemas: `shared/navegacao.js:8`;
  - tutorial: `shared/como-usar.js:17,112`.
- **Armazenamento privado por conta:** `docs/solar-replacement-fotos.sql` (bucket + 4 políticas por `auth.uid()`).

## Etapa 0: pendências antes de construir (sem código do pós-venda)
| # | Pendência | Quem resolve | Como fica resolvida |
|---|---|---|---|
| 0.1 | **Fechar o cadastro do IG Base** | Claude no site; usuário no painel do Supabase | Desligar "Allow new users to sign up" no Supabase Auth. Tirar a aba "Criar conta" do Organization (`onSignUp`, `solar-organization/index.html:4677`) e os textos que falam em criar conta. A conta da IG Solar continua igual. |
| 0.2 | **Fatura real da Equatorial** | Usuário | Encaminhar 1 ou 2 e-mails da fatura como anexo (.eml) e os PDFs. Conferir se o PDF vem anexado, se tem senha, qual é o remetente e se o texto traz vencimento, linha digitável e PIX. |
| 0.3 | **E-mail por UC ou por CPF** | Usuário | Teste na Agência Virtual da Equatorial. Define se o endereço é um por UC (`uc-…@`) ou um por cliente, com a UC lida no PDF. |
| 0.4 | **Serviço de e-mail** | Usuário decide | Postmark (cerca de US$ 15/mês, só registros no Registro.br) ou Cloudflare + Resend (grátis, mas o DNS do domínio inteiro vai para a Cloudflare). Depois, criar o subdomínio (ex.: `faturas.igsolar.com.br`) e os registros de envio (SPF, DKIM, DMARC). |
| 0.5 | **Conector do Supabase** | Claude tenta; senão usuário | Hoje recusa a senha do banco. Reconectar ou seguir criando as tabelas pelo SQL Editor, como foi feito nas fotos. |
| 0.6 | **Lista de clientes e consentimento (LGPD)** | Usuário | Planilha com nome, UC(s), e-mail do cliente e se ele concorda com a troca do e-mail na Equatorial. Texto curto de aviso ao cliente. |
| 0.7 | **Remetente para o cliente** | Usuário | Ex.: `faturas@igsolar.com.br` e o texto padrão do e-mail. |

Ao fim da etapa 0 o desenho da etapa 1 é confirmado ou ajustado (por exemplo, se a fatura vier só com link, a leitura automática muda).

## Etapa 1: receber, ler e encaminhar (1ª entrega)
1. **Banco (Supabase), com script SQL idempotente em `docs/`:**
   - tabela `posvenda_clientes`: nome, UCs, e-mail do cliente, endereço de recebimento, ativo;
   - tabela `posvenda_faturas`: UC, referência, valor, vencimento, linha digitável, caminho do PDF, situação (recebida / lida / encaminhada / erro), datas;
   - bucket privado `posvenda-faturas`;
   - RLS só para a conta da IG Solar.
2. **Leitor:** acrescentar vencimento e linha digitável ao `parseInvoice`, com testes em `tests/distribuicao.test.cjs` usando o texto real da etapa 0.2. Os campos atuais não mudam.
3. **Edge Function `receber-fatura` (Deno):**
   - recebe o e-mail do serviço escolhido, com chave secreta;
   - pega o PDF e extrai o texto (pdf.js + `linesFromItems`);
   - roda o `parseInvoice` e acha o cliente pela UC ou pelo endereço;
   - guarda o PDF e a linha da fatura;
   - encaminha o PDF original ao cliente.
   Se a leitura falhar, **encaminha mesmo assim** e marca "conferir".
4. **Aviso de fatura que não chegou:** função diária agendada (pg_cron) que manda e-mail para a IG Solar listando as UCs sem fatura até o dia X do mês.
5. **Subsite novo** no modelo do Solar Replacement (nome a definir; pasta provisória `solar-posvenda/`):
   - abas Faturas do mês (situação, baixar PDF, reenviar), Clientes e UCs, Histórico e Ajustes (dia do aviso, texto do e-mail);
   - registrado no Hub, no menu Sistemas, no login e no "Como usar".

## Atualização de 29/11/2026: ordem das entregas
Decisão do usuário: o plano principal é o **texto original** (receber, ler, encaminhar, confrontar com o inversor e mandar o resumo). A cobrança de mensalidade fica para depois e **não é o plano principal**.

Entrega nova, a primeira: **enviar ao cliente, por e-mail, a fatura feita no Solar Organization**, depois de conferida. Ela usa o mesmo serviço de envio da etapa 1.
- Cadastro do cliente ganha o campo de e-mail (hoje não existe).
- Botão "Enviar ao cliente" depois da prévia: o PDF do cliente (`criarPdfClienteUmaPagina`) vai anexado.
- Uma Edge Function `enviar-fatura` envia o e-mail. A chave do serviço fica nos segredos do Supabase, nunca no site.
- O envio fica registrado na fatura do histórico (data e destinatário).

Ordem: A) envio do Organization → B) etapa 1 (receber, ler e encaminhar) → C) confronto com o inversor e resumo por e-mail → D) WhatsApp.

A pendência 0.1 está resolvida: acesso só da IG Solar, com administrador (1.10.61).

## Etapas seguintes (planejar depois da 1ª entrega)
- **Etapa 2:** resumo mensal por e-mail (consumo, créditos, economia), com a geração digitada a partir do monitoramento. Liga as faturas recebidas ao Organization e ao Distribution, sem importar o PDF à mão.
- **Etapa 3:** APIs dos inversores (APsystems, Growatt, Deye/Solarman) para comparar a geração sozinho.
- **Etapa 4:** WhatsApp (API oficial da Meta: verificação da empresa, modelos de mensagem aprovados e custo por mensagem).

## Verificação (etapa 1)
- Testes do leitor com o texto real da Equatorial: os 47 atuais mais os novos de vencimento e linha digitável.
- Edge Function testada com o .eml real da etapa 0.2.
- Ponta a ponta: mandar a fatura de teste para um endereço de teste. Ela aparece no subsite como "encaminhada" e chega à caixa de teste do "cliente" com o PDF anexado.
- Aviso de fatura atrasada disparado com uma data simulada.
- Conferir que o cadastro novo está fechado (tentar criar conta) e que os outros sistemas continuam funcionando.
