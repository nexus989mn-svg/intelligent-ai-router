// Nexus 3D — imagem → modelo 3D (etapa 1) → modelo com textura da foto (etapa 2).
// Usa somente Spaces gratuitos do Hugging Face (Hunyuan3D 2.1 / 2.0) com a chave HF já cadastrada em Provedores.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function ensureAdmin(context: any) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("Forbidden");
}

// Fila de provedores 3D: junta todas as chaves Hugging Face cadastradas em Provedores (e env), sem pagos.
async function hfTokens(admin: any): Promise<{ label: string; tok: string | null }[]> {
  const out: { label: string; tok: string | null }[] = [];
  const seen = new Set<string>();
  const add = (label: string, t?: string | null) => { const v = t?.trim(); if (v && !seen.has(v)) { seen.add(v); out.push({ label, tok: v }); } };
  add("env", process.env.HUGGINGFACE_API_KEY || process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN);
  const { data } = await admin.from("providers").select("slug,secret_name,enabled").or("slug.ilike.%hug%,name.ilike.%hug%,base_url.ilike.%huggingface%");
  for (const r of data ?? []) {
    if (r.enabled === false) continue;
    const s = String(r.secret_name ?? "").trim();
    add(r.slug, /^hf_[A-Za-z0-9]{20,}$/.test(s) ? s : process.env[s]);
  }
  out.push({ label: "anonimo", tok: null });
  return out;
}

// Recorta o objeto da foto (remove o fundo) num Space gratuito; o 3D copia só o objeto.
async function cutout(bytes: Uint8Array, mime: string, tok: string | null): Promise<Uint8Array | null> {
  const { GradioSession, pickFiles } = await import("./mesh3d/gradio.server");
  try {
    const g = new GradioSession("https://not-lain-background-removal.hf.space", tok);
    await g.init();
    const img = { ...(await g.upload(bytes, mime, "input.png")), meta: { _type: "gradio.FileData" } };
    const out = await g.run("image", [img], 120_000);
    const files = pickFiles(Array.isArray(out[0]) ? out[0] : out);
    const f = files[1] ?? files[0];
    if (!f) return null;
    const r = await fetch(f.url ?? g.fileUrl(f.path));
    if (!r.ok) return null;
    return new Uint8Array(await r.arrayBuffer());
  } catch { return null; }
}

function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const GenInput = z.object({
  mode: z.enum(["shape", "texture"]),
  imageBase64: z.string().min(100).max(14_000_000).optional(),
  mime: z.string().regex(/^image\/(png|jpeg|jpg|webp)$/).optional(),
  fromModelId: z.string().uuid().optional(),
  name: z.string().max(120).optional(),
  steps: z.number().int().min(10).max(50).default(30),
  octree: z.number().int().refine((v) => [196, 256, 384].includes(v)).default(256),
  removeBackground: z.boolean().default(true),
});

export const mesh3dGenerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => GenInput.parse(d))
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { GradioSession, MESH3D_SPACES, pickFiles } = await import("./mesh3d/gradio.server");
    const { logActivity } = await import("./activity-log.server");
    const tokens = await hfTokens(supabaseAdmin);
    let bytes: Uint8Array;
    let mime = data.mime ?? "image/png";
    let imagePath: string | null = null;
    let baseName = data.name ?? "modelo";
    let cutDone = false;
    if (data.fromModelId) {
      const { data: row } = await supabaseAdmin.from("mesh3d_models").select("image_path,name").eq("id", data.fromModelId).single();
      if (!row?.image_path) throw new Error("photo_not_found");
      const dl = await supabaseAdmin.storage.from("mesh3d").download(row.image_path);
      if (dl.error || !dl.data) throw new Error("photo_not_found");
      bytes = new Uint8Array(await dl.data.arrayBuffer());
      mime = dl.data.type || mime;
      imagePath = row.image_path;
      baseName = row.name.replace(/ \(textura\)$/, "");
    } else {
      if (!data.imageBase64) throw new Error("image_required");
      bytes = b64ToBytes(data.imageBase64);
      if (data.removeBackground) {
        const cut = await cutout(bytes, mime, tokens[0]?.tok ?? null);
        if (cut) { bytes = cut; mime = "image/png"; cutDone = true; }
      }
    }
    // A foto salva já é o recorte; o motor não precisa remover o fundo de novo.
    const engineRemoveBg = !cutDone && data.removeBackground;
    const ext = (mime.split("/")[1] ?? "png").replace("jpeg", "jpg");
    if (!imagePath) {
      imagePath = `photos/${crypto.randomUUID()}.${ext}`;
      const up = await supabaseAdmin.storage.from("mesh3d").upload(imagePath, bytes, { contentType: mime });
      if (up.error) throw new Error(`save_photo: ${up.error.message}`);
    }
    // Fila 3D gratuita: todos os motores Hunyuan3D × todas as chaves HF cadastradas em Provedores,
    // com rotação circular (cada chamada começa num motor/chave diferente) e failover automático.
    const engines = [
      { base: MESH3D_SPACES.hunyuan21, v21: true, model: "hunyuan3d-2.1" },
      { base: MESH3D_SPACES.hunyuan20, v21: false, model: "hunyuan3d-2.0" },
      { base: MESH3D_SPACES.hunyuan2mini, v21: false, model: "hunyuan3d-2mini-turbo" },
    ];
    const errors: string[] = [];
    const slot = Math.floor(Date.now() / 60000);
    const rot = <T,>(a: T[], n: number) => { const k = n % Math.max(1, a.length); return [...a.slice(k), ...a.slice(0, k)]; };
    // Textura: 2.1 é o motor mais fiel; mantém-no primeiro e usa os outros como reserva.
    const engRing = data.mode === "texture" ? engines : rot(engines, slot);
    const keyRing = rot(tokens, slot);
    const attempts = engRing.flatMap((e) => keyRing.map((t) => ({ ...e, tok: t.tok, label: t.label })));
    for (const p of attempts) {
      const started = Date.now();
      const model = p.model;
      try {
        const g = new GradioSession(p.base, p.tok);
        await g.init();
        const img = { ...(await g.upload(bytes, mime, `input.${ext}`)), meta: { _type: "gradio.FileData" } };
        const common = [img, null, null, null, null, data.steps, 5, 1234, data.octree, engineRemoveBg, 8000, true];
        const args = [p.v21 ? null : "", ...common];
        const out = await g.run(data.mode === "texture" ? "generation_all" : "shape_generation", args);
        const files = pickFiles(out);
        // generation_all devolve [malha, malha texturizada]; a textura é sempre o segundo arquivo.
        const chosen = data.mode === "texture" ? (files[1] ?? files.find((f) => /textur/i.test(f.path))) : files[0];
        if (data.mode === "texture" && !chosen) throw new Error("texture_not_returned");
        if (!chosen) throw new Error("no_model_file");
        const stats = out.find((o: any) => o && typeof o === "object" && "number_of_faces" in o) ?? null;
        await logActivity(supabaseAdmin, { queue: "midia", caller: "painel-3d", provider: `huggingface:${p.label}`, model, success: true, latencyMs: Date.now() - started, status: data.mode });
        const fileName = chosen.path.split("/").pop() ?? "model.glb";
        const fr = await fetch(g.fileUrl(chosen.path), { headers: p.tok ? { Authorization: `Bearer ${p.tok}` } : {} });
        if (!fr.ok) throw new Error(`download_${fr.status}`);
        const modelBytes = new Uint8Array(await fr.arrayBuffer());
        const modelPath = `models/${crypto.randomUUID()}/${fileName}`;
        const su = await supabaseAdmin.storage.from("mesh3d").upload(modelPath, modelBytes, { contentType: "application/octet-stream" });
        if (su.error) throw new Error(`save_model: ${su.error.message}`);
        const { data: row, error: ie } = await supabaseAdmin.from("mesh3d_models").insert({
          user_id: context.userId, name: data.mode === "texture" ? `${baseName} (textura)` : baseName,
          textured: data.mode === "texture", engine: model, faces: stats?.number_of_faces ?? null,
          settings: { steps: data.steps, octree: data.octree, removeBackground: data.removeBackground },
          model_path: modelPath, file_name: fileName, image_path: imagePath, parent_id: data.fromModelId ?? null,
        }).select("id").single();
        if (ie) throw new Error(`save_row: ${ie.message}`);
        const sig = await supabaseAdmin.storage.from("mesh3d").createSignedUrl(modelPath, 3600);
        const isig = await supabaseAdmin.storage.from("mesh3d").createSignedUrl(imagePath, 3600);
        return {
          ok: true as const, id: row.id, model, fileName, url: sig.data?.signedUrl ?? "", imageUrl: isig.data?.signedUrl ?? "", cut: cutDone,
          faces: stats?.number_of_faces ?? null,
          seconds: Math.round((Date.now() - started) / 1000),
        };
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        errors.push(`${model}: ${msg}`);
        await logActivity(supabaseAdmin, { queue: "midia", caller: "painel-3d", provider: `huggingface:${p.label}`, model, success: false, latencyMs: Date.now() - started, error: msg, status: data.mode });
      }
    }
    return { ok: false as const, error: errors.join(" | ") };
  });

export const mesh3dList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase.from("mesh3d_models").select("*").order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const paths = rows.flatMap((r: any) => [r.model_path, r.image_path].filter(Boolean));
    const { data: signed } = paths.length ? await context.supabase.storage.from("mesh3d").createSignedUrls(paths, 3600) : { data: [] as any[] };
    const map = new Map((signed ?? []).map((x: any) => [x.path, x.signedUrl]));
    return rows.map((r: any) => ({ ...r, url: map.get(r.model_path) ?? "", imageUrl: r.image_path ? map.get(r.image_path) ?? "" : "" }));
  });

export const mesh3dDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { data: row } = await context.supabase.from("mesh3d_models").select("model_path").eq("id", data.id).single();
    if (row?.model_path) await context.supabase.storage.from("mesh3d").remove([row.model_path]);
    const { error } = await context.supabase.from("mesh3d_models").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Assistente 3D: usa a fila principal gratuita do Nexus (runGateway) para orientar e ajustar parâmetros.
export const mesh3dAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).min(1).max(30),
    settings: z.object({ steps: z.number(), octree: z.number(), removeBackground: z.boolean() }),
    state: z.string().max(400),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runGateway } = await import("./gateway");
    const system = `Você é a Assistente 3D do Nexus. Ajuda a gerar modelos 3D a partir de fotos (motor Hunyuan3D: etapa 1 gera a malha, etapa 2 aplica a textura da mesma foto) e a preparar para impressão 3D (STL).
Responda SEMPRE no idioma do usuário, curto e prático. Ajustes possíveis: steps (10-50; mais = mais detalhe), octree (196, 256 ou 384; 384 = malha mais completa e detalhada, gasta mais cota), removeBackground (true remove o fundo da foto; use false se o objeto está sendo cortado).
Dicas para modelo incompleto: foto de frente, objeto inteiro visível, fundo limpo, subir octree para 384 e steps para 40-50, ou desligar removeBackground se partes somem.
Configuração atual: ${JSON.stringify(data.settings)}. Estado: ${data.state}.
Termine a resposta com uma linha JSON exatamente assim quando quiser aplicar algo: {"settings":{"steps":40,"octree":384,"removeBackground":true},"action":"shape"} — action pode ser "shape", "texture" ou null. Só inclua campos que mudam.`;
    const r = await runGateway(supabaseAdmin, { messages: [{ role: "system", content: system }, ...data.messages] as any, temperature: 0.3 });
    if (!r.ok) return { ok: false as const, error: r.error };
    let text = r.text ?? "";
    let patch: any = null;
    const m = text.match(/\{[^{}]*"(?:settings|action)"[\s\S]*\}\s*$/);
    if (m) { try { patch = JSON.parse(m[0]); text = text.slice(0, m.index).trim(); } catch { /* ignora */ } }
    const st = patch?.settings ?? {};
    const settings = {
      ...(typeof st.steps === "number" ? { steps: Math.min(50, Math.max(10, Math.round(st.steps))) } : {}),
      ...([196, 256, 384].includes(st.octree) ? { octree: st.octree } : {}),
      ...(typeof st.removeBackground === "boolean" ? { removeBackground: st.removeBackground } : {}),
    };
    const action = patch?.action === "shape" || patch?.action === "texture" ? patch.action : null;
    return { ok: true as const, text: text || "Ajustes aplicados.", settings, action };
  });
