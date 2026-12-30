# Arquitetura existente da IG Base

Descrição da base 1.10.05, em 23/10/2026. Estrutura real, sem proposta de reorganização. Decisões e histórico: [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md). Execução: [SETUP.md](SETUP.md).

## Árvore de referência

```text
.
├── index.html
├── CNAME
├── Logo_IG_Base.png
├── favicon-ig-base.png
├── setup-supabase[1].sql
├── assets/logo-ig-base.png
├── shared/
│   ├── account.js
│   ├── companies.js
│   ├── login.js
│   ├── presentation.css
│   └── version.js
├── solar-organization/index.html
├── solar-budget/
│   ├── index.html
│   ├── app.js
│   ├── engine.js
│   ├── import.js
│   ├── xlsx-reader.js
│   ├── document.js
│   ├── archive.js
│   ├── library.js
│   └── styles.css
├── solar-distribution/
│   ├── index.html
│   ├── engine.js
│   ├── store.js
│   ├── app.js
│   └── styles.css
├── empresas/
│   ├── index.html
│   └── app.js
├── suporte/index.html
├── tests/faturamento.test.cjs
├── docs/
│   ├── CONTEXTO_IGBASE.md
│   └── INVENTARIO_INICIAL.md
├── AGENTS.md
├── README.md
├── CLAUDE.md
├── PROJECT_CONTEXT.md
├── ARCHITECTURE.md
├── SETUP.md
└── TODO.md
```

O diretório `.git/` existente guarda o histórico; não é código do site. A pasta não contém backend próprio, configuração de containers, manifesto npm, lockfile ou workflow `.github/workflows/` versionado. A publicação observada usa o workflow gerenciado pelo Pages.

## Páginas e comunicação

O Hub (`index.html`) navega por links para `/solar-organization/`, `/solar-budget/`, `/empresas/` e `/suporte/`. Os caminhos absolutos exigem servir a raiz da pasta. O domínio de referência está em `CNAME`.

Cada página carrega scripts clássicos. Os módulos compartilhados expõem globais: `IGAccount`, `IGCompanies`, `IGLogin`, `IGBaseRelease`. Não há roteador SPA central. Budget usa fragmentos como `#arquivos`, `#arquivos/<id>` e `#configuracoes`; Hub usa `#entrar` e `#configuracoes`.

`shared/version.js` define versão/release e atualiza elementos `data-ig-version`. `presentation.css` unifica partes de conta, configurações, marcas e responsividade. Alterações compartilhadas têm impacto entre páginas.

## Organization

`solar-organization/index.html` contém CSS, estrutura e uma IIFE com utilitários, parser/interprete de fórmulas, modelos GD1/GD2, estado, adaptadores Supabase, formulários, leitura PDF/OCR, saldo, histórico, exportações e eventos delegados por `data-action`.

Fluxo de execução:

1. `init` carrega Supabase JS, cria o cliente e consulta a sessão.
2. `aoLogar` / `loadAll` carregam perfis, clientes, faturas e configuração documental. Podem inicializar/sincronizar modelos e migrar dados de empresas.
3. A seleção de cliente determina perfil, variáveis, tarifas e pontos. O formulário aceita entrada manual ou revisão de uma fatura Equatorial extraída localmente.
4. `onCalcular` valida saldo e vigência, avalia fórmulas e ajustes, valida o total e monta `state.lastDraft`, com cópias dos dados relevantes.
5. A prévia usa o resultado calculado. Alterações de entrada exigem novo cálculo para emissão/salvamento.
6. `onSalvarHistorico` grava um snapshot em `orcamentos`; abrir histórico usa o resultado salvo. Geradores produzem documentos no navegador.

O histórico pode manter versões internas de esquema/cálculo que diferem da versão pública. `fluxo-energia-v2`, `tarifas-por-periodo-v1` e `versaoCalculo` são metadados existentes; não os substitua automaticamente ao mudar a versão do site.

## Budget

| Arquivo / global | Responsabilidade |
| --- | --- |
| `engine.js` / `SolarBudget` | Modelo `solar-budget-v1`, validação, normalização, sugestões, custos e carrinhos |
| `import.js` / `SolarBudgetImport` | Listas agrupadas, tabelas de texto/PDF e sugestões editáveis |
| `xlsx-reader.js` / `SolarBudgetXlsx` | Leitura local de ZIP/XML de XLSX, DOCX e ODT, sem executar macros/fórmulas |
| `library.js` / `SolarBudgetLibrary` | Agrupamento de versões, filtros e nomes portáveis dos arquivos |
| `document.js` / `SolarBudgetDocument` | Modelo comum de prévia/PDF, comparação, limites e ZIP |
| `archive.js` / `IGBudgetArchive` | Persistência privada de versões e PDFs, com verificação da sessão e concorrência |
| `app.js` | Inicialização, DOM, carregamento das bibliotecas, revisão, eventos e integração dos serviços |
| `index.html`, `styles.css` | Ordem dos scripts, página e apresentação |

Scripts de módulos são deferidos na ordem declarada em `solar-budget/index.html`; os serviços/globais devem existir antes de sua utilização. O motor também exporta CommonJS em Node e obtém a versão compartilhada.

Fluxo: autenticar → restaurar rascunho local → carregar empresas e arquivo da conta → importar/conferir necessidades e ofertas → calcular seleção → salvar versão → preparar prévia a partir de snapshot → gerar e guardar PDFs na conta → oferecer download/ZIP. O texto-fonte importado fica registrado para revisão. Seleção automática é por material, com frete/desconto somados depois.

## Solar Distribution

Rateio de créditos entre usinas e unidades. Motor puro em `engine.js` (`SolarDistribution`, também CommonJS), gravação em `configuracoes_documento.data.solarDistribution` por `store.js` (`IGDistributionStore`, com verificação de `updated_at`), tela em `app.js`. Detalhes e regras em [docs/SOLAR_DISTRIBUTION.md](docs/SOLAR_DISTRIBUTION.md).

## Conta, empresas e suporte

`shared/login.js` usa `email_por_username` quando o identificador não é e-mail; Supabase Auth autentica com senha. Cadastro, confirmação OTP e gravação de username estão no Organization. Hub gerencia username e consulta `username_disponivel`. Não foi encontrado um fluxo completo de recuperação de senha, embora haja textos remetendo à recuperação.

`shared/companies.js` mantém empresas, emissora selecionada por aplicativo e migração legada dentro do JSON de configuração, preservando namespaces não relacionados. `empresas/app.js` fornece criação/edição e tratamento de logo. `shared/account.js` cuida de menus e configurações comuns; no Suporte também monta a conta. Suporte apenas abre Gmail/`mailto:` e copia e-mail; não há backend de chamados.

## Persistência e isolamento

| Dado | Destino observado no código |
| --- | --- |
| Sessão/conta | Supabase Auth, com sessão do SDK no navegador |
| Nome de usuário | `perfis_usuario`, campos `user_id`, `username`, `email` |
| Perfis Organization | `perfis_faturamento.data` |
| Clientes Organization | `clientes.data` |
| Faturas/resultados Organization | `orcamentos.data` |
| Configuração e empresas | `configuracoes_documento.data`, incluindo `empresasIGBase`, `empresasSelecionadas`, `migracaoEmpresasV1` |
| Versões/PDFs Budget | `configuracoes_documento.data.solarBudgetArquivo`, versão 1 |
| Usinas, unidades e rateios (Distribution) | `configuracoes_documento.data.solarDistribution`, versão 1 |
| Rascunho Distribution | `localStorage`, `igbase:solar-distribution:v1:<userId>` |
| Arquivo Budget legado | Tentativa de leitura em `solar_budget_cotacoes`, não o destino principal de gravação |
| Rascunho Organization | `localStorage`, `usinas:rascunho:<clientId>` |
| Rascunho Budget | `localStorage`, `igbase:solar-budget:v1:<userId>` |
| Novidades vistas | `localStorage`, `igbase_changelog_visto` |

Coleções Organization usam uma linha por usuário com JSON e `updated_at`. Empresas e arquivo Budget verificam concorrência por `updated_at`; Organization grava coleções inteiras por upsert e não tem a mesma proteção otimista. O arquivo Budget impõe 24 MB ao JSON completo da configuração e guarda PDFs em base64. Não há uso identificado de um bucket de Storage para esses PDFs.

O SQL disponível declara RLS para três tabelas. O estado real de permissões do banco não foi auditado. Detalhes faltantes para recriar o serviço estão em [SETUP.md](SETUP.md).

## Dependências e serviços externos

| Dependência | Uso / versão declarada |
| --- | --- |
| Supabase JS | Auth e tabelas/RPCs, CDN `@2` (major, não fixado em versão exata) |
| jsPDF | Geração PDF, `2.5.1` |
| PDF.js | Extração local de PDF, `pdfjs-dist@6.4.299` |
| Tesseract.js | OCR local, `7.0.0`, idioma português |
| html2canvas | PNG do Organization, `1.4.1` |
| qrcode-generator | Pix/QR do Organization, `1.4.4` |
| Google Fonts | Inter e Poppins |

Fontes incluem jsDelivr, unpkg e cdnjs, conforme o carregador de cada fluxo; não pressupor fallback em todas as páginas. As bibliotecas são baixadas pelo navegador, não instaladas por npm. APsystems é uma fonte de consulta manual de geração mencionada na interface, não uma API integrada encontrada no código. Gmail é um link de composição; Pix gera payload e QR, não inicia pagamento nem concilia recebimento automaticamente.

## Como usar (1.10.15)

`shared/como-usar.js` guarda o passo a passo de cada sistema (texto fixo, sem dados do usuário) e expõe `window.IGHelp.open(area)`. `shared/account.js` coloca o botão **Como usar** no topo do menu Minha conta (em `IGAccount.html`) e carrega o arquivo só no primeiro clique; o Solar Budget tem o botão direto no HTML do menu. Estilos em `shared/presentation.css` (`.ig-help`, `.help-*`). Ao mudar um fluxo de tela, atualize o texto correspondente nesse arquivo.

## Histórico padrão (1.10.101)
`shared/historico.js` + `shared/historico.css`: histórico no modelo do Solar Organization (busca por cliente, "Cliente selecionado / Todos", ordenar, "Mais filtros", marcar e excluir marcados, cartões com ações). Usado por Distribution (rateios), Budget (cotações), Replacement (chamados) e Monitoring (faturas em PDF). O Organization mantém o próprio código, que é o modelo. Cada subsite monta os itens e trata os cliques pelo próprio `data-action`. Testes em `tests/historico.test.cjs`.

## Pasta comum das faturas da Equatorial (1.10.102)
`shared/faturas-equatorial.js` (global `IGFaturasEquatorial`): guarda o PDF original no balde privado `faturas-equatorial` em `<usuário>/<UC só dígitos>/<AAAA-MM>.pdf` (uma cópia por UC e mês; se o Monitoring já tem `monit-faturas/<UC>/<AAAA-MM>.pdf`, usa esse). Distribution guarda ao aplicar faturas (`faturaPdf` na usina/unidade, `faturasPdf` no rateio salvo); Organization em `subirPdfEquatorial` (`importacaoEquatorial.pdfBalde`; faturas antigas seguem no balde `solar-organization`). Supabase (migração `faturas_equatorial_pasta_comum`, 18/12/2026): balde de até 15 MB só PDF, políticas por pasta do usuário + trava `igbase_acesso_ativo()`, funções `igbase_faturas_antigas(meses)` e `igbase_uso_arquivos()`. Guarda por 3 anos (decisão do Iogo): `manutencao()` apaga as antigas pela API de arquivos uma vez por mês e avisa a partir de 80% de 1 GB (plano gratuito). Nunca impede salvar. Testes em `tests/faturas-equatorial.test.cjs`.

## Logo única no histórico do Organization (1.10.103)
Em `storageSet('usinas:v2:quotes')` cada `docConfigSnapshot.logoBase64` vira `logoRef` (SHA-256) e a logo vai uma vez para `public.logos_documento` (user_id, hash, data; RLS própria + `igbase_acesso_ativo()`); em `storageGet` ela volta para a memória (`juntarLogosHistorico`), então PDF/prévia/Word não mudaram. Se a tabela falhar ao gravar, a fatura vai inteira como antes; se uma logo referida faltar ao abrir, o histórico não carrega (não emite PDF sem a logo da época nem regrava vazio). Faturas antigas convertem no próximo salvamento. Mesma migração (`logos_documento_e_ajustes_revisao`): `anon` sem execute em `igbase_bloquear_cadastro/igbase_acesso_ativo/igbase_eh_admin` e 19 políticas com `(select auth.uid())`. SQL em `docs/supabase/2026-12-18-logos-documento.sql`.

## Login por nome de usuário (1.10.104)
`shared/login.js` chama `email_para_login(p_username, p_senha)` (security definer, search_path vazio): devolve o e-mail de `auth.users` só se a senha bater com o hash bcrypt (`extensions.crypt`); 8 falhas em 15 min por conta (tabela `igbase_login_tentativas`, RLS sem políticas) geram `IGBASE_MUITAS_TENTATIVAS`. Depois o login segue normal pelo Supabase Auth com o e-mail. `email_por_username` (entregava o e-mail a qualquer um) teve o execute retirado de anon/authenticated depois da publicação. SQL em `docs/supabase/2026-12-18-login-usuario.sql`.

## 1.10.105
- **Esqueci minha senha:** diálogo do Hub (modos `esqueci`/`novasenha`, hash `#esqueci-senha`), `IGLogin.requestReset` (resetPasswordForEmail, volta para a raiz) e `IGLogin.finishReset` (verifyOtp recovery + updateUser; pelo link o evento PASSWORD_RECOVERY abre a nova senha sem código). Organization e Budget têm o link para `/?voltar=...#esqueci-senha`.
- **Organization em arquivos:** `solar-organization/index.html` (casca), `styles.css` e `app.js` (mesmo conteúdo que era inline; o changelog está em `app.js`).
- **Faturas do mês (1.10.114):** `solar-organization/faturas-mes.js`, carregado **antes** do `app.js`. Como o `app.js` é uma função fechada, ele chama `window.FaturasMesCriar(A)` entregando o estado, `usuario()` e as funções usadas (lista conferida por teste). A conferência fica no lançamento (`q.conferencia = { por, em, assinatura }`); a assinatura é `updatedAt|total` e cai se a fatura for recalculada. O botão "Enviar as conferidas" gera os PDFs do histórico com o mesmo gerador e usa a função `enviar-fatura` (empresa sempre; cliente quando tem e-mail), anotando o envio em `q.envios` com `lote:true` e `conferidoPor`. Sem mudança de banco: cada conta só vê as próprias faturas.
- **Organization:** quadro "clientes sem e-mail" no Histórico (`emailsFaltandoHtml`, `salvarEmailsClientes` via `salvarColecoesEstado`).
- **Distribution:** `fonteGeracao` sem escolha gravada = `media3` (geração real; sem meses reais cai em kWp × fator).
- **Replacement:** desde a 1.10.122, `store.js` lê `monit_*` e `rep_*` e grava só pelas funções `rep_*` do banco (não usa mais o JSON da conta). `documentos.js` (dossiê jsPDF, etiquetas A4 3×8 70×37 mm com QR via qrcode-generator), `importarGarantias` no engine (cabeçalhos reconhecidos, datas dd/mm/aaaa, ISO ou número do Excel, serial repetido fica de fora), leitura XLSX pelo `/solar-budget/xlsx-reader.js`.

## 1.10.109 — Organization: duas abas salvando
`storageGet` guarda o `updated_at` lido de `clientes`, `perfis_faturamento` e `orcamentos` (`versaoGravada["<user_id>|<chave>"]`). `storageSet` grava com `update ... eq(updated_at, lido)`; sem linha antes, `insert` (23505 = conflito). Em conflito não grava, devolve false, mostra `#aviso-conflito-gravacao` (Recarregar) e `salvarColecoesEstado` desfaz só as coleções já gravadas. Sem leitura anterior, grava como antes (upsert). Configurações do documento seguem pelo serviço de empresas. Sem mudança no banco. Testes em `tests/faturamento.test.cjs` (1.10.109).

## 1.10.110 — revisão M1–M3 da 1.10.109
Linha com `updated_at` nulo fica sem versão (upsert único). Carimbo novo sempre maior que o lido. Em conflito, `salvarColecoesEstado` guarda `foiConflito` antes de restaurar e a mensagem fala da outra aba.

### Faturas recebidas por e-mail e geração do GD2 (1.10.115)
- `faturas-mes.js` lê `monit_recebidos` (robô `monit-receber`, repositório MONITORAMENTO) e baixa o PDF de `monit-faturas`; `abrirFaturaRecebida()` no `app.js` anexa e lê. Nada é salvo sem conferência. Só o administrador lê essas tabelas (RLS).
- Cliente com `usinaMonitId` (cadastro: "Usina no Solar Monitoring"): ao ler a fatura GD2, `geracaoDoMonitoramento()` soma `monit_geracao` do dia seguinte à leitura anterior até a leitura atual. Falta de dia → botão (com confirmação) chama `monit_pedir_geracao(usina, meses)`, que aciona a tarefa `periodo` do `monit-robo` (1 consulta por mês, máximo 2, dentro do limite mensal). Economia: cada mês buscado fica em `monit_geracao_buscas`; mês já buscado depois de fechado, ou buscado nas últimas 20 h, não é consultado de novo (`monit_mes_pode_buscar`). Falha → a pessoa digita. Nunca troca valor já digitado.
