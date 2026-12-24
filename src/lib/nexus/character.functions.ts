// V61 — Lê a foto de um personagem (IA de visão grátis: Gemini da aba Provedores, depois Pollinations)
// e devolve só a descrição: gênero, cabelo, olhos e roupa. A IA NÃO modela nada — quem monta é o criador
// por partes (character-parts.ts), com peças prontas do VRoid (CC0), por isso não deforma.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const CharacterLook = z.object({
  genero: z.enum(["feminino", "masculino"]).catch("feminino"),
  cabelo: z.object({
    cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).catch("#3a2a20"),
    comprimento: z.enum(["curto", "medio", "longo"]).catch("medio"),
    estilo: z.enum(["liso", "franja", "rabo", "coque", "cacheado", "espetado"]).catch("liso"),
  }),
  olhos: z.string().regex(/^#[0-9a-fA-F]{6}$/).catch("#5a3a20"),
  roupa: z.object({
    tipo: z.enum(["escolar", "vestido", "fantasia", "armadura", "casual", "manto"]).catch("casual"),
    cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).catch("#3050a0"),
  }),
  resumo: z.string().max(300).catch(""),
});
export type CharacterLookT = z.infer<typeof CharacterLook>;

const PROMPT = `Descreva o personagem da imagem para montar um avatar anime. Responda SÓ JSON:
{"genero":"feminino|masculino","cabelo":{"cor":"#rrggbb","comprimento":"curto|medio|longo","estilo":"liso|franja|rabo|coque|cacheado|espetado"},"olhos":"#rrggbb","roupa":{"tipo":"escolar|vestido|fantasia|armadura|casual|manto","cor":"#rrggbb"},"resumo":"frase curta em português"}
Use as cores que você VÊ (cabelo, íris, peça principal da roupa).`;

async function readGemini(admin: any, mime: string, b64: string): Promise<string> {
  const { data: row } = await admin.from("providers").select("enabled, status, default_model, secret_name").eq("slug", "gemini").maybeSingle();
  const key = row?.enabled && row.status !== "no_credit" ? process.env[row.secret_name] : undefined;
  if (!key) throw new Error("gemini indisponível");
  const model = String(row.default_model || "gemini-2.5-flash").replace(/-image.*$/, "");
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: b64 } }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 2048, thinkingConfig: { thinkingBudget: 256 } },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`gemini HTTP ${r.status}`);
  return ((await r.json()).candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
}

async function readPollinations(admin: any, mime: string, b64: string): Promise<string> {
  const { getPollinationsKey } = await import("./media/router");
  const key = await getPollinationsKey(admin);
  if (!key) throw new Error("pollinations sem chave");
  const r = await fetch("https://gen.pollinations.ai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "openai",
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } }] }],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`pollinations HTTP ${r.status}`);
  return String((await r.json()).choices?.[0]?.message?.content ?? "");
}

export function parseLook(text: string): CharacterLookT {
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  const raw = s >= 0 && e > s ? JSON.parse(text.slice(s, e + 1)) : {};
  return CharacterLook.parse({ cabelo: {}, roupa: {}, ...raw });
}

export const characterRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ mime: z.string().regex(/^image\/(png|jpe?g|webp)$/), base64: z.string().min(100).max(14_000_000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("@/lib/nexus/security.server");
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const errors: string[] = [];
    for (const [nome, fn] of [["gemini", readGemini], ["pollinations", readPollinations]] as const) {
      try {
        return { look: parseLook(await fn(supabaseAdmin, data.mime, data.base64)), reader: nome, errors };
      } catch (e: any) {
        errors.push(`${nome}: ${String(e?.message ?? e).slice(0, 120)}`);
      }
    }
    return { look: null, reader: "none", errors };
  });

/** Salva um personagem criado (por partes ou com esqueleto) na lista de modelos 3D. */
export const characterSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      name: z.string().min(1).max(120),
      glbBase64: z.string().min(100).max(40_000_000),
      engine: z.enum(["personagem-partes", "esqueleto-movimentos"]),
      parentId: z.string().uuid().nullable().optional(),
      photo: z.object({ mime: z.string().regex(/^image\/(png|jpe?g|webp)$/), base64: z.string().min(100).max(14_000_000) }).nullable().optional(),
      info: z.record(z.string(), z.any()).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { requireAdmin } = await import("@/lib/nexus/security.server");
    await requireAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const id = crypto.randomUUID();
    const fileName = data.engine === "personagem-partes" ? "personagem.glb" : "personagem-animado.glb";
    const modelPath = `models/${id}/${fileName}`;
    const up = await supabaseAdmin.storage.from("mesh3d").upload(modelPath, bytes(data.glbBase64), { contentType: "model/gltf-binary" });
    if (up.error) throw new Error(`save_model: ${up.error.message}`);
    let imagePath: string | null = null;
    if (data.photo) {
      imagePath = `models/${id}/foto.${data.photo.mime.split("/")[1]!.replace("jpeg", "jpg")}`;
      const ui = await supabaseAdmin.storage.from("mesh3d").upload(imagePath, bytes(data.photo.base64), { contentType: data.photo.mime });
      if (ui.error) imagePath = null;
    } else if (data.parentId) {
      const { data: src } = await supabaseAdmin.from("mesh3d_models").select("image_path").eq("id", data.parentId).maybeSingle();
      imagePath = src?.image_path ?? null;
    }
    const { data: row, error } = await supabaseAdmin
      .from("mesh3d_models")
      .insert({ user_id: context.userId, name: data.name, textured: true, engine: data.engine, faces: null, settings: { ...(data.info ?? {}), animado: true }, model_path: modelPath, file_name: fileName, image_path: imagePath, parent_id: data.parentId ?? null })
      .select("id")
      .single();
    if (error) throw new Error(`save_row: ${error.message}`);
    return { ok: true as const, id: row.id, fileName };
  });
