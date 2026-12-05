// IG Base — função "enviar-fatura" (Supabase Edge Function, Deno).
// Envia por e-mail a fatura (PDF) que o Solar Organization gerou e o usuário conferiu.
// Só aceita quem está logado e liberado em igbase_acessos (docs/igbase-acessos.sql).
//
// Segredos (Supabase > Edge Functions > Secrets), nunca no site:
//   RESEND_API_KEY   chave do Resend (https://resend.com), plano gratuito: 3.000 e-mails/mês
//   EMAIL_REMETENTE  ex.: "IG Solar <faturas@igsolar.com.br>" (domínio verificado no Resend)
//   EMAIL_RESPOSTA   opcional: para onde vão as respostas do cliente
// SUPABASE_URL e SUPABASE_ANON_KEY já existem em toda Edge Function.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const MAX_PDF_BASE64 = 6_000_000; // cerca de 4,5 MB por PDF; a fatura de uma página tem bem menos
const MAX_TOTAL_BASE64 = 15_000_000; // cerca de 11 MB somando todos os anexos de um e-mail
const MAX_ANEXOS = 12; // 1.10.69: Distribution (relatório + formulários) e Budget (carrinho + fornecedores)

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return resposta({ erro: "Entre na sua conta do IG Base para enviar." }, 401);
    const { data: liberado, error: erroAcesso } = await sb.rpc("igbase_acesso_ativo");
    if (erroAcesso || liberado !== true) return resposta({ erro: "Seu acesso ao IG Base não está liberado." }, 403);

    const chave = Deno.env.get("RESEND_API_KEY")?.trim();
    // Aceita o remetente com espaços ou aspas sobrando (erro comum ao colar no painel).
    const remetente = (Deno.env.get("EMAIL_REMETENTE") ?? "").trim().replace(/^["'`]+|["'`]+$/g, "").trim();
    if (!chave || !remetente) return resposta({ erro: "O envio por e-mail ainda não foi configurado (faltam os segredos RESEND_API_KEY e EMAIL_REMETENTE)." }, 500);
    if (!/^([^<>]+<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>|[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+)$/.test(remetente))
      return resposta({ erro: "O segredo EMAIL_REMETENTE está num formato inválido. Use exatamente: IG Solar <faturas@igbase.com.br>" }, 500);

    const b = await req.json().catch(() => ({}));
    const para = String(b.para ?? "").trim().toLowerCase();
    // 1.10.66: cópia oculta opcional para o e-mail da empresa emissora (o cliente não vê).
    const copia = String(b.copia ?? "").trim().toLowerCase();
    const assunto = String(b.assunto ?? "").trim().slice(0, 150);
    const mensagem = String(b.mensagem ?? "").slice(0, 3000);
    // 1.10.68: "anexos" = lista de PDFs [{ nomeArquivo, pdfBase64 }] (fatura, fatura da Equatorial, fatura interna).
    // Continua aceitando o formato antigo de um PDF só (nomeArquivo + pdfBase64).
    const brutos: Array<{ nomeArquivo?: unknown; pdfBase64?: unknown }> = Array.isArray(b.anexos)
      ? b.anexos
      : [{ nomeArquivo: b.nomeArquivo, pdfBase64: b.pdfBase64 }];
    if (!EMAIL.test(para)) return resposta({ erro: "E-mail do destinatário inválido." }, 400);
    if (copia && !EMAIL.test(copia)) return resposta({ erro: "E-mail da empresa (cópia) inválido." }, 400);
    if (!assunto) return resposta({ erro: "Informe o assunto." }, 400);
    if (!brutos.length || brutos.length > MAX_ANEXOS) return resposta({ erro: `Envie de 1 a ${MAX_ANEXOS} PDFs.` }, 400);
    const anexos: Array<{ filename: string; content: string }> = [];
    let total = 0;
    for (const a of brutos) {
      const brutoNome = String(a?.nomeArquivo ?? "fatura.pdf").trim().replace(/[^\w.\- ()À-ÿ]/g, "_");
      if (!brutoNome.toLowerCase().endsWith(".pdf")) return resposta({ erro: "Os anexos precisam ser PDF." }, 400);
      const nomeArquivo = brutoNome.length > 120 ? (brutoNome.slice(0, -4).slice(0, 116) || "fatura") + ".pdf" : brutoNome;
      const pdf = String(a?.pdfBase64 ?? "");
      if (!pdf || pdf.length > MAX_PDF_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(pdf)) return resposta({ erro: `PDF inválido ou grande demais: ${nomeArquivo}` }, 400);
      total += pdf.length;
      anexos.push({ filename: nomeArquivo, content: pdf });
    }
    if (total > MAX_TOTAL_BASE64) return resposta({ erro: "Os anexos somados passam do limite de cerca de 11 MB." }, 400);

    const envio = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: remetente,
        to: [para],
        ...(copia && copia !== para ? { bcc: [copia] } : {}),
        ...(Deno.env.get("EMAIL_RESPOSTA") ? { reply_to: Deno.env.get("EMAIL_RESPOSTA") } : {}),
        subject: assunto,
        text: mensagem,
        attachments: anexos,
      }),
    });
    const saida = await envio.json().catch(() => ({}));
    if (!envio.ok) return resposta({ erro: `O serviço de e-mail recusou o envio: ${saida?.message ?? envio.status}` }, 502);
    return resposta({ ok: true, id: saida?.id ?? null });
  } catch (e) {
    return resposta({ erro: e instanceof Error ? e.message : "Erro inesperado no envio." }, 500);
  }
});
