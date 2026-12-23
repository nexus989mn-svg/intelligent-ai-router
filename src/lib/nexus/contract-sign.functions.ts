// V46 — assinatura do contrato pelo link (sem login): o cliente confere o texto, escreve o nome e assina
// com o dedo. A Nexus guarda os traços, data/hora, endereço de rede, aparelho e confere o código do texto.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
const Token = z.string().regex(/^[0-9a-f]{48}$/);
async function limited(scope: string) {
  const { getRequest } = await import("@tanstack/react-start/server");
  const { rateLimit } = await import("./security.server");
  const r = rateLimit(getRequest(), scope, 20);
  if (r) throw new Error("Muitas tentativas. Aguarde um minuto.");
}

export const contractView = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ token: Token }).parse(d))
  .handler(async ({ data }) => {
    await limited("contrato-ver");
    const d = await db();
    const { data: c } = await d.from("nexus_contracts").select("id, body, sha256, status, signer_name, signed_at, client_id").eq("sign_token", data.token).maybeSingle();
    if (!c || c.status === "cancelado" || c.status === "rascunho") return { found: false as const };
    const { data: client } = await d.from("nexus_clients").select("name").eq("id", c.client_id).maybeSingle();
    return { found: true as const, body: c.body as string, sha256: c.sha256 as string, status: c.status as string, signerName: c.signer_name as string | null, signedAt: c.signed_at as string | null, client: client?.name ?? "" };
  });

export const contractSign = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ token: Token, name: z.string().trim().min(3).max(120), doc: z.string().trim().max(30).default(""), sha256: z.string().regex(/^[0-9a-f]{64}$/), strokes: z.unknown(), agree: z.literal(true) }).parse(d),
  )
  .handler(async ({ data }) => {
    await limited("contrato-assinar");
    const { StrokesSchema, strokesLookReal, sha256Hex } = await import("./bots/contract");
    const strokes = StrokesSchema.parse(data.strokes);
    if (!strokesLookReal(strokes)) throw new Error("Faça a sua assinatura no quadro (um risco só não vale).");
    const d = await db();
    const { data: c } = await d.from("nexus_contracts").select("id, body, sha256, status").eq("sign_token", data.token).maybeSingle();
    if (!c || c.status === "cancelado" || c.status === "rascunho") throw new Error("Contrato não encontrado.");
    if (c.status === "assinado") throw new Error("Este contrato já foi assinado.");
    // o texto que a pessoa leu é o mesmo que está guardado (e não foi alterado desde o envio)
    if (data.sha256 !== c.sha256 || (await sha256Hex(c.body)) !== c.sha256) throw new Error("O contrato mudou desde que você abriu. Recarregue a página.");
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const { data: done, error } = await d
      .from("nexus_contracts")
      .update({ status: "assinado", signer_name: data.name, signer_doc: data.doc || null, signature: strokes, signer_ip: ip, signer_ua: (req.headers.get("user-agent") ?? "").slice(0, 300), signed_at: new Date().toISOString() })
      .eq("id", c.id)
      .eq("status", "enviado")
      .select("signed_at")
      .maybeSingle();
    if (error || !done) throw new Error("Não foi possível registrar a assinatura. Tente de novo.");
    return { ok: true, signedAt: done.signed_at as string };
  });
