# Envio de faturas por e-mail (Solar Organization)

Desde a versão 1.10.62, a fatura conferida no Solar Organization pode ser enviada ao cliente por e-mail: botão **"Enviar ao cliente por e-mail"** na emissão. O PDF de uma página vai anexado, e o envio fica registrado na fatura do Histórico.

**Cópia para a empresa (1.10.66):** o e-mail cadastrado da empresa emissora (Empresas) recebe uma cópia oculta (bcc) de cada envio; o cliente não vê. A opção "Enviar cópia oculta para a empresa" vem marcada na janela de envio e pode ser desmarcada. Se a empresa não tiver e-mail cadastrado, a janela avisa e o envio segue só para o cliente. Desde a 1.10.67 vale sempre o e-mail atual da empresa em Empresas, mesmo ao reenviar uma fatura antiga. A cópia depende da função `enviar-fatura` publicada na versão 1.10.66 ou mais nova; a função antiga ignora a cópia.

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
