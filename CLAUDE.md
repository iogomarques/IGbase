# IG Base — instruções para o Claude Code

> **Trabalho conjunto entre IAs (Claude, Antigravity e outras):** antes de alterar, leia a pasta local fora do Git `..\00 - TRABALHO CONJUNTO (CLAUDE + ANTIGRAVITY)\` (`ESTADO-ATUAL.md`, `RECADOS.md`) e siga a habilidade `cerebro-conjunto`. Registre ali o que fez, com prova, ao terminar.

## Comece aqui

Continue o projeto existente nesta pasta. Não crie outro projeto, não duplique o repositório e não reconstrua a aplicação. Faça as mudanças que o usuário pedir; não invente refatorações, troca de dependências ou funcionalidades não solicitadas. Publicação: ver regra 7 abaixo.

Leia só o que a tarefa pede (economia de leitura, pedido do Iogo em 18/12/2026). Este arquivo e o `ESTADO-ATUAL.md` da pasta conjunta bastam para começar; os demais são consulta:

- [ARCHITECTURE.md](ARCHITECTURE.md): módulos, integrações e persistência reais (leia a parte do módulo que vai mexer).
- [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md): decisões do usuário e histórico confirmado (41 KB; procure o assunto em vez de ler inteiro).
- [SETUP.md](SETUP.md): comandos, cuidados com produção e validação.
- [TODO.md](TODO.md): pendências. [AGENTS.md](AGENTS.md): orientações antigas de continuidade.

O levantamento detalhado anterior continua em [docs/CONTEXTO_IGBASE.md](docs/CONTEXTO_IGBASE.md). O [inventário original](docs/INVENTARIO_INICIAL.md) corresponde à versão 1.10.04, não é uma lista de hashes da versão atual.

## Objetivo e estado

IG Base reúne ferramentas para a operação de energia solar: faturamento de aluguel de usinas (Solar Organization), comparação de materiais/fornecedores (Solar Budget), empresas emissoras, conta e suporte. Interface e comunicação com o usuário em português brasileiro.

Versão atual: a de `shared/version.js` (no ar em `https://igbase.com.br/shared/version.js`). O estado mais recente, o que aguarda revisão e as publicações com prova ficam na pasta conjunta (`ESTADO-ATUAL.md` e `03 - REGISTRO DE ACOES/LOG-PUBLICACOES.md`), não neste arquivo.

Prioridade definida pelo usuário: **faturamento**; haverá ajustes visuais posteriores ainda sem especificação. Rascunhos podem continuar locais no navegador; não há requisito de sincronizá-los entre dispositivos.

## Arquitetura e convenções a respeitar

- HTML, CSS e JavaScript no navegador; sem framework, npm, bundler ou servidor de aplicação no repositório. Python serve apenas a prévia estática; Node executa os testes.
- `index.html`: Hub, login e configurações da conta.
- `solar-organization/`: aplicação de faturamento. Desde a 1.10.105: `index.html` (só a casca), `styles.css` (estilos) e `app.js` (estado, motor de fórmulas, telas, gravação e exportações, um script clássico com funções globais, carregado sem `defer`). Os testes leem trechos de `app.js` por marcadores. Preserve essa organização ao fazer correções pontuais.
- `solar-budget/`: módulos separados, expostos por globais e carregados em ordem pela página; alguns também exportam CommonJS para uso em Node.
- `solar-distribution/`: rateio de créditos entre usinas e unidades (motor `engine.js`, gravação `store.js`, tela `app.js`). Regras em `docs/SOLAR_DISTRIBUTION.md`.
- `solar-replacement/`: Solar Replacement (garantias, trocas, estoque de backup e ressarcimento), no Hub e no menu Sistemas como "Em teste" desde a 1.10.50 (22/11/2026), a pedido do usuário para testar. Desde a 1.10.122 usa a base compartilhada com o Monitoring (`monit_chamados` e tabelas `rep_*`), não mais a área da conta. Ver `docs/SOLAR_REPLACEMENT.md`.
- `shared/`: conta, login, empresas, apresentação e versão comuns.
- `empresas/`, `suporte/`, `assets/`, `CNAME` e imagens da raiz fazem parte do site existente.
- Preserve estilo do arquivo tocado: Organization usa predominantemente funções/`var` e delegação por `data-action`; Budget usa IIFE, `const`/`let`, globais e atributos `data-*`. Não acrescente imports de bundler ou uma etapa de build sem novo escopo.
- Preserve formatação pt-BR, distinção entre campos vazios/desconhecidos e zero confirmado, escape de dados inseridos no HTML e as verificações de sessão antes/depois de operações assíncronas.

## Regras e funcionalidades que devem permanecer

- Organization: modelos GD1/GD2, perfis personalizáveis, clientes/UCs/pontos, vigências tarifárias, leitura Equatorial/PDF/OCR com revisão, saldo rastreável, histórico, prévia, Pix/QR e exportações PDF cliente/interno, PNG e Word.
- Não recalcule um registro histórico ao abri-lo. Preserve resultado e snapshots de cliente, perfil, tarifas e empresa. Registros antigos sem snapshots têm limitações; não invente os dados ausentes.
- Fio B e repasse dependem de quem paga a fatura da concessionária. Não altere a regra financeira como efeito colateral de um ajuste visual.
- Novos créditos de energia precisam de confirmação; geração/excedente estimado não vira crédito novo automaticamente. Saldo anterior é vinculado à identidade da UC e ao histórico.
- Tarifas por competência só entram quando confirmadas. Não invente impostos/tarifas de 2027 nem multiplique novamente o Fio B já informado em reais.
- Fórmulas devem respeitar avaliação condicional e rejeitar resultados não finitos. Não reverta as proteções da versão 1.10.05; mantenha os seis testes de regressão.
- PDF do cliente Organization deve caber em uma página ou bloquear a emissão; não cortar conteúdo silenciosamente.
- Budget: materiais/ofertas editáveis e conferidos, unidades/embalagens/mínimos/estoque, comparação de cobertura equivalente, kits explícitos, escolha manual ou automática, versões, backup JSON, PDFs/ZIP/CSV e recortes explícitos.
- Sugestão não é confirmação de equivalência; quantidade cotada não comprova estoque. A seleção automática por material não otimiza globalmente fretes, descontos ou kits.
- PDFs Budget têm até oito páginas por arquivo. Recortes não podem dividir kits nem ratear silenciosamente fretes/descontos.
- Conta e empresas são compartilhadas entre aplicativos. Preserve namespaces e dados não relacionados ao salvar o JSON compartilhado da configuração da conta.

## Comandos essenciais

Na raiz do projeto:

```sh
git status --short
node scripts/checar.cjs          # sintaxe de todos os JS/HTML + versão/?v=/novidades + testes
node scripts/versao.cjs proxima  # nova release: troca a versão em todos os arquivos de uma vez
git diff --check
python3 -m http.server 8000 --bind 127.0.0.1
```

No Windows, se `python3` não existir, use `py -3 -m http.server 8000 --bind 127.0.0.1`. Abra `http://127.0.0.1:8000`. Não execute `npm install`: não há manifesto npm. Não abra o HTML por `file://`.

## Segurança, testes e alterações futuras

1. Confira `git status` e leia o diff antes de editar. Preserve alterações locais; não use reset destrutivo nem sobrescreva documentos existentes.
2. O código aponta para o Supabase existente. **Login/carregamento pode gravar dados reais**, criar modelos ou migrar empresas. A prévia local não isola o banco. Para testes autenticados, confirme a conta e o destino apropriados com o usuário.
3. Não execute `setup-supabase[1].sql` como receita completa ou migração automática; faltam tabelas/RPCs e políticas reais não foram auditadas. Não recrie o banco para viabilizar a transferência.
4. Não copie chaves, tokens, senhas, credenciais do Codex ou arquivos de autenticação para documentação. Não existe `.env` consumido pelo site atual; a configuração pública está no código cliente.
5. Faça alterações pequenas no módulo solicitado. Execute os testes existentes e valide o fluxo afetado; teste mudanças compartilhadas nos cinco caminhos do site. Não descreva teste de cálculo como teste completo de login, banco ou PDFs.
6. Release funcional: rode `node scripts/versao.cjs proxima` (troca `shared/version.js`, fallbacks, cache `?v=` e rodapés), escreva à mão a linha `"X.Y.Z: ..."` no `IG_BASE_CHANGELOG` de `index.html` e `solar-organization/app.js`, e só publique com `node scripts/checar.cjs` em OK. Mudança só de documentação não muda a versão.
7. **Publicação automática autorizada (23/10/2026).** O usuário autorizou publicar na `main` as atualizações que ele pedir, sem nova confirmação: implementar de forma completa, testar, versionar, fazer push, acompanhar o Pages até o resultado final e conferir o site no ar. **Pergunte antes** quando houver dúvida sobre o pedido ou quando a mudança envolver banco/Supabase, cálculos ou regras de cobrança do faturamento, ou risco de apagar dados. Nunca use force push. Não publique mudanças que o usuário não pediu. O **Solar Distribution está em beta** (31/10/2026): mudanças de cálculo nele podem ser publicadas sem pedir antes, explicando o que mudou.
8. Registre novos alinhamentos e evidências nos documentos pertinentes. Não presuma acesso às conversas de outro bot; todo o contexto recuperável está descrito nos arquivos de transferência.
