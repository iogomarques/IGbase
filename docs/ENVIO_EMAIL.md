# Envio de faturas por e-mail (Solar Organization)

Desde a versão 1.10.62, a fatura conferida no Solar Organization pode ser enviada ao cliente por e-mail: botão **"Enviar ao cliente por e-mail"** na emissão. O PDF de uma página vai anexado, e o envio fica registrado na fatura do Histórico.

**Dois e-mails (1.10.68, pedido do usuário):** o botão **"Enviar e-mails"** manda, de uma vez:
- **para o cliente:** a fatura (resumo de 1 página) e o PDF original da fatura da Equatorial, quando houver;
- **para a empresa** (e-mail atual da empresa emissora em Empresas): a fatura do cliente e a fatura completa (uso interno). Dá para desmarcar.

O PDF da Equatorial importado fica guardado numa pasta privada do Supabase (`solar-organization`, uma subpasta por conta) quando a fatura é salva no histórico, e vai junto também ao reenviar. Script único: `docs/solar-organization-faturas.sql` (já aplicado em 04/12/2026 pelo conector do Supabase; conferido: pasta privada, só PDF, 4 regras). Fatura antiga sem o PDF guardado: a janela de envio deixa escolher o arquivo, que passa a ficar guardado. Ao excluir a fatura (ou o cliente), o PDF guardado também é apagado. Limites da função: até 12 PDFs por e-mail, cerca de 11 MB somados (PDF individual até cerca de 4 MB).

**Distribution e Budget (1.10.69, pedido do usuário):**
- **Solar Distribution:** no Histórico, cada rateio salvo tem **"Enviar e-mails"**. O cliente recebe só o relatório do cliente; a empresa recebe o relatório e os formulários da Equatorial (um por usina, mais o pedido de exclusão quando houver), para protocolar. O e-mail do cliente é o do próprio cliente do Distribution (cadastro separado do Organization); se faltar, digita-se na janela e dá para salvar no cadastro dele. O envio fica anotado no rateio.
- **Solar Budget:** os PDFs são material interno (carrinho de compras e um por fornecedor). Em "Orçamentos e PDFs salvos", **"Enviar PDFs à empresa por e-mail"** manda os PDFs daquela versão só para a empresa da cotação.
- A função aceita até 12 PDFs por e-mail (cerca de 11 MB somados).

**Cópia para a empresa (1.10.66, substituída na 1.10.68 pelo e-mail separado):** o e-mail cadastrado da empresa emissora (Empresas) recebe uma cópia oculta (bcc) de cada envio; o cliente não vê. A opção "Enviar cópia oculta para a empresa" vem marcada na janela de envio e pode ser desmarcada. Se a empresa não tiver e-mail cadastrado, a janela avisa e o envio segue só para o cliente. Desde a 1.10.67 vale sempre o e-mail atual da empresa em Empresas, mesmo ao reenviar uma fatura antiga. A cópia depende da função `enviar-fatura` publicada na versão 1.10.66 ou mais nova; a função antiga ignora a cópia.

O envio passa pela função `enviar-fatura` do Supabase (`supabase/functions/enviar-fatura/index.ts`). A chave do serviço de e-mail fica nos segredos do Supabase e nunca no site, que é aberto. A função só aceita quem está logado e liberado em `igbase_acessos`.

Serviço: **Resend**. O plano gratuito permite 3.000 e-mails por mês e 100 por dia, o suficiente para o uso da IG Solar, com custo zero.

## Configuração (uma vez)
1. **Conta no Resend** (resend.com). O usuário cria a conta.
2. **Domínio:** no Resend, em Domains → Add domain, usar um subdomínio só para envio (ex.: `envio.igsolar.com.br`), para não mexer no e-mail atual da IG Solar.
   - O Resend mostra os registros DNS: MX e TXT (SPF) do subdomínio, e TXT (DKIM) em `resend._domainkey…`.
   - Cadastrar cada um no **Registro.br → DNS** do `igsolar.com.br`, exatamente como aparecem, e clicar em Verify no Resend.
   - Opcional e recomendado: um TXT `_dmarc.igsolar.com.br` com `v=DMARC1; p=none;` (se ainda não existir).
3. **Chave de API:** em API Keys → Create API key, com permissão "Sending access". Copiar a chave (aparece uma vez).
4. **Segredos no Supabase:** no painel do projeto IG Base, Edge Functions → Secrets:
   - `RESEND_API_KEY` = a chave do passo 3;
   - `EMAIL_REMETENTE` = `IG Solar <faturas@envio.igsolar.com.br>` (o domínio do passo 2);
   - `EMAIL_RESPOSTA` = o e-mail real que recebe as respostas dos clientes (opcional).
5. **Publicar a função:** no painel, Edge Functions → Deploy a new function → editor.
   - Nome: `enviar-fatura`.
   - Colar o conteúdo de `supabase/functions/enviar-fatura/index.ts` e clicar em Deploy.
   - Deixar a verificação de JWT ligada (padrão).
6. **Teste:** no Organization, calcular uma fatura e enviar para o próprio e-mail. Conferir se chegou e se o PDF abre.

Antes de o domínio ser verificado, o Resend só deixa enviar para o e-mail do dono da conta, com o remetente `onboarding@resend.dev`. Serve para um primeiro teste.

## Mensagens de erro no site
- "O envio por e-mail ainda não está configurado no Supabase…": falta o passo 5.
- "…faltam os segredos RESEND_API_KEY e EMAIL_REMETENTE": falta o passo 4.
- "O serviço de e-mail recusou o envio: …": domínio não verificado (passo 2) ou chave errada (passo 3).
- "Seu acesso ao IG Base não está liberado.": a conta não está liberada em Acessos da IG Solar.

## Situação (29/11/2026)
- Configurado e testado: o domínio **igbase.com.br** já estava verificado no Resend. Remetente `IG Solar <faturas@igbase.com.br>`; segredos salvos no Supabase; função `enviar-fatura` publicada (verificação de JWT ligada). O primeiro envio real de teste, para o e-mail da conta principal, foi aceito pelo Resend.
- Enquanto o envio estiver em teste, `EMAIL_RESPOSTA` fica com o e-mail pessoal do usuário. **Antes de usar com clientes:** trocar `EMAIL_RESPOSTA` pelo e-mail profissional da IG Solar.
- A função tolera espaços e aspas sobrando no `EMAIL_REMETENTE` e avisa quando o formato é inválido.
