// Nexus 3D — imagem → modelo 3D (etapa 1) → modelo com textura da foto (etapa 2).
// Usa somente Spaces gratuitos do Hugging Face (Hunyuan3D 2.1 / 2.0) com a chave HF já cadastrada em Provedores.
import { hfQuotaMessage, hfQuotaWaitSeconds } from "./hf-quota";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("@/lib/nexus/security.server");
  await requireAdmin(context);
}

// Fila de provedores 3D: junta todas as chaves Hugging Face cadastradas em Provedores (e env), sem pagos.
export async function hfTokens(admin: any): Promise<{ label: string; tok: string | null }[]> {
  const out: { label: string; tok: string | null }[] = [];
  const seen = new Set<string>();
  const add = (label: string, t?: string | null) => {
    const v = t?.trim();
    if (v && !seen.has(v)) {
      seen.add(v);
      out.push({ label, tok: v });
    }
  };
  add(
    "env",
    process.env.HUGGINGFACE_API_KEY || process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN,
  );
  const { data } = await admin
    .from("providers")
    .select("slug,secret_name,enabled")
    .or("slug.ilike.%hug%,name.ilike.%hug%,base_url.ilike.%huggingface%");
  for (const r of data ?? []) {
    // Chaves desativadas também entram: o failover descarta sozinho as que falharem.
    const s = String(r.secret_name ?? "").trim();
    add(r.slug, /^hf_[A-Za-z0-9]{20,}$/.test(s) ? s : process.env[s]);
  }
  out.push({ label: "anonimo", tok: null });
  return out;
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
  mime: z
    .string()
    .regex(/^image\/(png|jpeg|jpg|webp)$/)
    .optional(),
  fromModelId: z.string().uuid().optional(),
  name: z.string().max(120).optional(),
  steps: z.number().int().min(10).max(50).default(30),
  octree: z
    .number()
    .int()
    .refine((v) => [196, 256, 384].includes(v))
    .default(256),
  removeBackground: z.boolean().default(true),
  // Saída do preparo (mesh3dPrepare): foto original salva + foto limpa para o motor.
  imagePath: z
    .string()
    .regex(/^photos\/[\w.-]+$/)
    .optional(),
  enginePath: z
    .string()
    .regex(/^photos\/[\w.-]+$/)
    .optional(),
  label: z.string().max(80).optional(),
  // V61.2: cópia fiel — tipo, estilo e o que não pode faltar (vem do preparo)
  kind: z.enum(["character", "creature", "object"]).optional(),
  must: z.array(z.string().max(60)).max(8).optional(),
  style: z.string().max(60).optional(),
  seed: z.number().int().min(0).max(1_000_000).default(0),
  // V59.7: copiadora 3D do motor de construção — só motores grátis, nunca Meshy/Tripo
  freeOnly: z.boolean().optional(),
});

async function download(admin: any, path: string) {
  const dl = await admin.storage.from("mesh3d").download(path);
  if (dl.error || !dl.data) throw new Error("photo_not_found");
  return { bytes: new Uint8Array(await dl.data.arrayBuffer()), mime: dl.data.type || "image/png" };
}

// Etapa 0 (agentes grátis): salva a foto original, analisa o objeto, limpa a foto e confere a limpeza.
// O usuário continua vendo a própria foto; a versão limpa só alimenta o motor 3D.
export const mesh3dPrepareInput = z
      .object({
        imageBase64: z.string().min(100).max(14_000_000),
        mime: z.string().regex(/^image\/(png|jpeg|jpg|webp)$/),
      });

export async function mesh3dPrepareCore(data: z.infer<typeof mesh3dPrepareInput>, userId: string | null = null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { analyzePhoto, cleanPhoto, verifyClean } = await import("./mesh3d/prepare.server");
  const { logActivity } = await import("./activity-log.server");
  const original = {
    bytes: b64ToBytes(data.imageBase64),
    mime: data.mime === "image/jpg" ? "image/jpeg" : data.mime,
  };
  const ext = (original.mime.split("/")[1] ?? "png").replace("jpeg", "jpg");
  const imagePath = `photos/${crypto.randomUUID()}.${ext}`;
  const up = await supabaseAdmin.storage
    .from("mesh3d")
    .upload(imagePath, original.bytes, { contentType: original.mime });
  if (up.error) throw new Error(`save_photo: ${up.error.message}`);
  const notes: string[] = [];
  let label = "objeto";
  let kind: "character" | "creature" | "object" = "object";
  let must: string[] = [];
  let style = "";
  let enginePath = imagePath;
  let cleaned = false;
  try {
    const t0 = Date.now();
    const a = await analyzePhoto(supabaseAdmin, original);
    label = a.label;
    kind = a.kind;
    must = a.must_have;
    style = a.style;
    await logActivity(supabaseAdmin, {
      queue: "midia",
      caller: "painel-3d",
      provider: "gemini",
      model: "analise-foto",
      success: true,
      latencyMs: Date.now() - t0,
      status: "prepare",
    });
    notes.push(`${a.kind === "character" ? "Personagem" : a.kind === "creature" ? "Criatura" : "Objeto"} identificado: ${a.label}${a.style ? ` · estilo ${a.style}` : ""}`);
    if (a.must_have.length) notes.push(`Não pode faltar: ${a.must_have.join(", ")}`);
    // personagem sempre passa pela folha de personagem (corpo inteiro em pose T): o 3D sai inteiro e aceita esqueleto
    if (a.needs_cleanup || a.kind === "character") {
      const t1 = Date.now();
      try {
        const tokens = await hfTokens(supabaseAdmin);
        const clean = await cleanPhoto(original, a, tokens, { admin: supabaseAdmin });
        await logActivity(supabaseAdmin, {
          queue: "midia",
          caller: "painel-3d",
          provider: `huggingface:${clean.key}`,
          model: "flux-kontext",
          success: true,
          latencyMs: Date.now() - t1,
          status: "prepare",
        });
        const v = await verifyClean(supabaseAdmin, original, clean, a);
        if (v.ok) {
          const cext = (clean.mime.split("/")[1] ?? "png").replace("jpeg", "jpg");
          enginePath = `photos/${crypto.randomUUID()}-clean.${cext}`;
          const cu = await supabaseAdmin.storage
            .from("mesh3d")
            .upload(enginePath, clean.bytes, { contentType: clean.mime });
          if (cu.error) {
            enginePath = imagePath;
            throw new Error(cu.error.message);
          }
          cleaned = true;
          notes.push(`Foto preparada para o 3D (conferência ${v.score}/10)`);
        } else
          notes.push(
            `Preparo recusado pela conferência (${v.score}/10: ${v.issues.join(", ")}); usando a foto original`,
          );
      } catch (e: any) {
        await logActivity(supabaseAdmin, {
          queue: "midia",
          caller: "painel-3d",
          provider: "huggingface",
          model: "flux-kontext",
          success: false,
          latencyMs: Date.now() - t1,
          error: String(e?.message ?? e),
          status: "prepare",
        });
        const m = String(e?.message ?? e);
        notes.push(
          /content filter/i.test(m)
            ? "A IA de imagem grátis recusou esta foto pelo filtro dela (também no pedido neutro e no Gemini); o 3D foi feito com a foto original, só sem o fundo"
            : `Preparo da foto indisponível agora (${m.slice(0, 120)}); usando a foto original`,
        );
      }
    }
  } catch {
    notes.push("Análise da foto indisponível; usando a foto original");
  }
  return { imagePath, enginePath, label, cleaned, notes, kind, must, style };
}

export const mesh3dPrepare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mesh3dPrepareInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return mesh3dPrepareCore(data, ((context as any)?.userId as string) ?? null);
  });

export const mesh3dGenerateInput = GenInput;

export async function mesh3dGenerateCore(data: z.infer<typeof mesh3dGenerateInput>, userId: string | null = null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { GradioSession, MESH3D_SPACES, pickFiles, runTrellis2 } =
    await import("./mesh3d/gradio.server");
  const { logActivity } = await import("./activity-log.server");
  const tokens = await hfTokens(supabaseAdmin);
  let bytes: Uint8Array;
  let mime = data.mime ?? "image/png";
  let imagePath: string | null = null;
  let baseName = data.name ?? "modelo";
  let engine: { bytes: Uint8Array; mime: string } | null = null;
  if (data.imagePath) {
    const o = await download(supabaseAdmin, data.imagePath);
    bytes = o.bytes;
    mime = o.mime;
    imagePath = data.imagePath;
    engine =
      data.enginePath && data.enginePath !== data.imagePath
        ? await download(supabaseAdmin, data.enginePath)
        : null;
  } else if (data.fromModelId) {
    const { data: row } = await supabaseAdmin
      .from("mesh3d_models")
      .select("image_path,name,settings")
      .eq("id", data.fromModelId)
      .single();
    if (!row?.image_path) throw new Error("photo_not_found");
    const dl = await supabaseAdmin.storage.from("mesh3d").download(row.image_path);
    if (dl.error || !dl.data) throw new Error("photo_not_found");
    bytes = new Uint8Array(await dl.data.arrayBuffer());
    mime = dl.data.type || mime;
    imagePath = row.image_path;
    baseName = row.name.replace(/ \(textura\)$/, "");
    const ep = (row.settings as any)?.engine_path;
    if (ep) engine = await download(supabaseAdmin, ep).catch(() => null);
  } else {
    if (!data.imageBase64) throw new Error("image_required");
    bytes = b64ToBytes(data.imageBase64);
  }
  // A foto original é salva e enviada inteira; o próprio motor separa o objeto internamente
  // (nenhum recorte é exibido ao usuário nem usado como textura).
  const engineRemoveBg = data.removeBackground;
  const ext = (mime.split("/")[1] ?? "png").replace("jpeg", "jpg");
  const inBytes = engine?.bytes ?? bytes;
  const inMime = engine?.mime ?? mime;
  const inExt = (inMime.split("/")[1] ?? "png").replace("jpeg", "jpg");
  if (!imagePath) {
    imagePath = `photos/${crypto.randomUUID()}.${ext}`;
    const up = await supabaseAdmin.storage
      .from("mesh3d")
      .upload(imagePath, bytes, { contentType: mime });
    if (up.error) throw new Error(`save_photo: ${up.error.message}`);
  }
  // Fila 3D gratuita: todos os motores Hunyuan3D × todas as chaves HF cadastradas em Provedores,
  // com rotação circular (cada chamada começa num motor/chave diferente) e failover automático.
  // TRELLIS.2 vem primeiro: gera geometria + textura da foto num passo só (como o Meshy).
  // Hunyuan3D fica de reserva; no modo "shape" a reserva entrega ao menos a malha, nunca volta vazio.
  const trellis = { base: MESH3D_SPACES.trellis2, v21: false, model: "trellis-2", trellis: true };
  const hunyuan = [
    { base: MESH3D_SPACES.hunyuan21, v21: true, model: "hunyuan3d-2.1", trellis: false },
    { base: MESH3D_SPACES.hunyuan20, v21: false, model: "hunyuan3d-2.0", trellis: false },
    {
      base: MESH3D_SPACES.hunyuan2mini,
      v21: false,
      model: "hunyuan3d-2mini-turbo",
      trellis: false,
    },
  ];
  const errors: string[] = [];
  const slot = Math.floor(Date.now() / 60000);
  const rot = <T>(a: T[], n: number) => {
    const k = n % Math.max(1, a.length);
    return [...a.slice(k), ...a.slice(0, k)];
  };
  // Textura: 2.1 é o motor mais fiel; mantém-no primeiro e usa os outros como reserva.
  const keyRing = rot(tokens, slot);
  // Textura: Hunyuan 2.1 (mais fiel) e 2.0 de reserva; TRELLIS.2 por último, porque no plano
  // grátis ele costuma pedir mais GPU do que o máximo permitido.
  const engRing =
    data.mode === "texture"
      ? [hunyuan[0]!, hunyuan[1]!, trellis]
      : [trellis, ...rot(hunyuan, slot)];
  const attempts = engRing.flatMap((e) =>
    keyRing.map((t) => ({ ...e, tok: t.tok, label: t.label })),
  );
  // Orçamento por chamada: evita que um pedido fique preso vários minutos e o servidor derrube a
  // conexão. O painel refaz a chamada sozinho (fila com espera) quando o erro é de cota/fila.
  const deadline =
    Date.now() +
    Math.min(270_000, Math.max(60_000, Number(process.env.MESH3D_CALL_BUDGET_MS || 240_000)));
  const deadEngines = new Set<string>();
  // Limites do ZeroGPU grátis aprendidos nas últimas 24 h: pula motor/conta que não vai rodar,
  // para a cota do dia ficar para quem cabe nela.
  const { blockedFromLogs, isBlocked, classifyHfError, pairKey } =
    await import("./mesh3d/free-limits");
  const { data: recent } = await supabaseAdmin
    .from("request_logs")
    .select("ts,provider_slug,model,error")
    .eq("caller", "painel-3d")
    .eq("success", false)
    .gte("ts", new Date(Date.now() - 24 * 3600_000).toISOString())
    .order("ts", { ascending: false })
    .limit(200);
  const blocked = blockedFromLogs((recent ?? []) as any[]);
  let skipped = 0;
  const isQuota = (m: string) =>
    /quota|gpu|exceeded|too many|429|runs limit|queue_join_5|busy|timeout|abort/i.test(m);
  for (const p of attempts) {
    if (Date.now() > deadline) {
      errors.push("tempo da chamada esgotado — a fila tenta de novo");
      break;
    }
    if (deadEngines.has(p.model)) continue;
    if (isBlocked(blocked, p.model, p.label)) {
      skipped++;
      continue;
    }
    // V91: modo "shape" — INSISTE no TRELLIS.2. Se ele já foi tentado e estava só OCUPADO (fila/cota do
    // momento), NÃO caímos no hunyuan (que entrega malha ruim): devolvemos "tente de novo" e o painel
    // reespera o TRELLIS.2. O reserva só entra se o TRELLIS.2 estiver fora do ar (erro de API/Space).
    if (
      data.mode === "shape" &&
      !p.trellis &&
      !deadEngines.has("trellis-2") &&
      errors.some((m) => /^trellis-2:/.test(m) && isQuota(m))
    ) {
      errors.push("TRELLIS.2 ocupado (busy) — insistindo nele, sem cair no modelo reserva");
      break;
    }
    const started = Date.now();
    const model = p.model;
    try {
      const g = new GradioSession(p.base, p.tok);
      await g.init();
      const img = {
        ...(await g.upload(inBytes, inMime, `input.${inExt}`)),
        meta: { _type: "gradio.FileData" },
      };
      let chosen: { path: string } | undefined;
      let stats: any = null;
      let textured = data.mode === "texture";
      if (p.trellis) {
        const res = data.octree >= 384 ? "1536" : data.octree >= 256 ? "1024" : "512";
        const files = await runTrellis2(g, img, {
          seed: data.seed,
          resolution: res,
          steps: Math.min(50, Math.max(8, Math.round(data.steps / 3))),
          faces: 200_000,
          texture: 2048,
        });
        chosen = files.find((f) => /\.glb$/i.test(f.path)) ?? files[0];
        textured = true;
      } else {
        const common = [
          img,
          null,
          null,
          null,
          null,
          data.steps,
          5,
          1234 + data.seed,
          data.octree,
          engineRemoveBg,
          8000,
          true,
        ];
        const args = [p.v21 ? null : "", ...common];
        const out = await g.run(
          data.mode === "texture" ? "generation_all" : "shape_generation",
          args,
        );
        const files = pickFiles(out);
        // generation_all devolve [malha, malha texturizada]; a textura é sempre o segundo arquivo.
        chosen =
          data.mode === "texture"
            ? (files[1] ?? files.find((f) => /textur/i.test(f.path)))
            : files[0];
        if (data.mode === "texture" && !chosen) throw new Error("texture_not_returned");
        stats =
          out.find((o: any) => o && typeof o === "object" && "number_of_faces" in o) ?? null;
      }
      if (!chosen) throw new Error("no_model_file");
      await logActivity(supabaseAdmin, {
        queue: "midia",
        caller: "painel-3d",
        provider: `huggingface:${p.label}`,
        model,
        success: true,
        latencyMs: Date.now() - started,
        status: data.mode,
      });
      const fileName = chosen.path.split("/").pop() ?? "model.glb";
      const fr = await fetch(g.fileUrl(chosen.path), {
        headers: p.tok ? { Authorization: `Bearer ${p.tok}` } : {},
      });
      if (!fr.ok) throw new Error(`download_${fr.status}`);
      const modelBytes = new Uint8Array(await fr.arrayBuffer());
      const modelPath = `models/${crypto.randomUUID()}/${fileName}`;
      const su = await supabaseAdmin.storage
        .from("mesh3d")
        .upload(modelPath, modelBytes, { contentType: "application/octet-stream" });
      if (su.error) throw new Error(`save_model: ${su.error.message}`);
      const { data: row, error: ie } = await supabaseAdmin
        .from("mesh3d_models")
        .insert({
          user_id: userId as string,
          name: data.mode === "texture" ? `${baseName} (textura)` : baseName,
          textured,
          engine: model,
          faces: stats?.number_of_faces ?? null,
          settings: {
            steps: data.steps,
            octree: data.octree,
            removeBackground: data.removeBackground,
            seed: data.seed,
            label: data.label ?? null,
            kind: data.kind ?? null,
            must: data.must ?? [],
            style: data.style ?? null,
            engine_path:
              data.enginePath && data.enginePath !== imagePath ? data.enginePath : null,
          },
          model_path: modelPath,
          file_name: fileName,
          image_path: imagePath,
          parent_id: data.fromModelId ?? null,
        })
        .select("id")
        .single();
      if (ie) throw new Error(`save_row: ${ie.message}`);
      const sig = await supabaseAdmin.storage.from("mesh3d").createSignedUrl(modelPath, 3600);
      const isig = await supabaseAdmin.storage.from("mesh3d").createSignedUrl(imagePath, 3600);
      return {
        ok: true as const,
        id: row.id,
        model,
        fileName,
        textured,
        url: sig.data?.signedUrl ?? "",
        imageUrl: isig.data?.signedUrl ?? "",
        faces: stats?.number_of_faces ?? null,
        seconds: Math.round((Date.now() - started) / 1000),
      };
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      errors.push(`${model}: ${msg}`);
      // Erro que não é de cota (Space fora do ar, API mudou): outra chave não resolve.
      if (!isQuota(msg)) deadEngines.add(model);
      const kind = classifyHfError(msg);
      if (kind === "too_long") {
        blocked.add(pairKey(model, p.label));
        // Nem a conta com chave cabe no máximo grátis: nenhuma outra conta vai caber.
        if (p.label !== "anonimo") deadEngines.add(model);
      } else if (kind === "quota" || kind === "runs_limit") {
        blocked.add(pairKey(model, p.label));
      }
      await logActivity(supabaseAdmin, {
        queue: "midia",
        caller: "painel-3d",
        provider: `huggingface:${p.label}`,
        model,
        success: false,
        latencyMs: Date.now() - started,
        error: msg,
        status: data.mode,
      });
    }
  }

  // Motor extra opcional (desligado por padrão): Meshy ou Tripo com créditos grátis mensais.
  if (data.mode === "shape") {
    const { extraEngineConfig, runExtraEngine } = await import("./mesh3d/extra-engines.server");
    const cfg = extraEngineConfig();
    if (cfg.active && !data.freeOnly) {
      const started = Date.now();
      try {
        const isig = await supabaseAdmin.storage.from("mesh3d").createSignedUrl(imagePath, 3600);
        const out = await runExtraEngine(
          cfg.active,
          isig.data?.signedUrl ?? "",
          Math.max(60_000, deadline + 120_000 - Date.now()),
        );
        const fileName = `${cfg.active}.glb`;
        const modelPath = `models/${crypto.randomUUID()}/${fileName}`;
        const su = await supabaseAdmin.storage
          .from("mesh3d")
          .upload(modelPath, out.bytes, { contentType: "application/octet-stream" });
        if (su.error) throw new Error(`save_model: ${su.error.message}`);
        const { data: row, error: ie } = await supabaseAdmin
          .from("mesh3d_models")
          .insert({
            user_id: userId as string,
            name: baseName,
            textured: true,
            engine: cfg.active,
            faces: null,
            settings: {
              steps: data.steps,
              octree: data.octree,
              removeBackground: data.removeBackground,
              seed: data.seed,
              label: data.label ?? null,
              kind: data.kind ?? null,
              must: data.must ?? [],
              style: data.style ?? null,
              extra_engine: cfg.active,
            },
            model_path: modelPath,
            file_name: fileName,
            image_path: imagePath,
            parent_id: null,
          })
          .select("id")
          .single();
        if (ie) throw new Error(`save_row: ${ie.message}`);
        await logActivity(supabaseAdmin, {
          queue: "midia",
          caller: "painel-3d",
          provider: cfg.active,
          model: cfg.active,
          success: true,
          latencyMs: Date.now() - started,
          status: data.mode,
        });
        const sig = await supabaseAdmin.storage.from("mesh3d").createSignedUrl(modelPath, 3600);
        return {
          ok: true as const,
          id: row.id,
          model: cfg.active,
          fileName,
          textured: true,
          url: sig.data?.signedUrl ?? "",
          imageUrl: isig.data?.signedUrl ?? "",
          faces: null,
          seconds: Math.round((Date.now() - started) / 1000),
        };
      } catch (e: any) {
        errors.push(`${cfg.active}: ${String(e?.message ?? e)}`);
      }
    }
  }

  if (skipped && !errors.length)
    errors.push(
      "ZeroGPU quota: todos os motores grátis estão sem cota ou acima do limite grátis agora",
    );
  const joined = errors.join(" | ");
  const wait = joined.match(/Try again in ([\d:]+)/)?.[1] ?? null;
  const waitSeconds = hfQuotaWaitSeconds(joined);
  const quotaMsg = hfQuotaMessage(joined);
  // Cota que só volta daqui a horas: não adianta o painel ficar tentando de novo.
  const longWait = waitSeconds != null && waitSeconds > 300;
  const retryable = !longWait && errors.some((m) => isQuota(m) || /tempo da chamada/.test(m));
  return {
    ok: false as const,
    error: quotaMsg ? `${quotaMsg} Detalhes: ${joined}` : joined,
    retryable,
    waitHint: wait,
    waitSeconds,
    quota: Boolean(quotaMsg) || skipped > 0,
    // Sem GPU grátis para textura: o painel oferece a textura pela foto (feita no aparelho).
    photoPaintable: data.mode === "texture",
  };
}

export const mesh3dGenerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mesh3dGenerateInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return mesh3dGenerateCore(data, ((context as any)?.userId as string) ?? null);
  });

export const mesh3dList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { data, error } = await context.supabase
      .from("mesh3d_models")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const paths = rows.flatMap((r: any) =>
      [r.model_path, r.image_path, r.settings?.preview_path, r.settings?.engine_path].filter(
        Boolean,
      ),
    );
    const { data: signed } = paths.length
      ? await context.supabase.storage.from("mesh3d").createSignedUrls(paths, 3600)
      : { data: [] as any[] };
    const map = new Map((signed ?? []).map((x: any) => [x.path, x.signedUrl]));
    return rows.map((r: any) => ({
      ...r,
      url: map.get(r.model_path) ?? "",
      imageUrl: r.image_path ? (map.get(r.image_path) ?? "") : "",
      previewUrl: r.settings?.preview_path ? (map.get(r.settings.preview_path) ?? "") : "",
      engineUrl: r.settings?.engine_path ? (map.get(r.settings.engine_path) ?? "") : "",
    }));
  });

export const mesh3dDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { data: row } = await context.supabase
      .from("mesh3d_models")
      .select("model_path,settings")
      .eq("id", data.id)
      .single();
    const rm = [row?.model_path, (row?.settings as any)?.preview_path].filter(Boolean) as string[];
    if (rm.length) await context.supabase.storage.from("mesh3d").remove(rm);
    const { error } = await context.supabase.from("mesh3d_models").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Assistente 3D: usa a fila principal gratuita do Nexus (runGateway) para orientar e ajustar parâmetros.
export const mesh3dAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        messages: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) }))
          .min(1)
          .max(30),
        settings: z.object({
          steps: z.number(),
          octree: z.number(),
          removeBackground: z.boolean(),
        }),
        state: z.string().max(400),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runGateway } = await import("./gateway");
    const system = `Você é a Assistente 3D do Nexus. Ajuda a gerar modelos 3D a partir de fotos. Fluxo: um agente analisa a foto e identifica o objeto, outro prepara uma versão limpa só do objeto para o motor (a foto do usuário nunca é recortada), o motor TRELLIS.2 gera forma + textura num passo só (Hunyuan3D de reserva), e um revisor compara 4 vistas do modelo com a foto e gera de novo se ficar deformado e a preparar para impressão 3D (STL).
Responda SEMPRE no idioma do usuário, curto e prático. Ajustes possíveis: steps (10-50; mais = mais detalhe), octree (196, 256 ou 384; 384 = malha mais completa e detalhada, gasta mais cota), removeBackground (true remove o fundo da foto; use false se o objeto está sendo cortado).
Dicas para modelo incompleto: foto de frente, objeto inteiro visível, fundo limpo, subir octree para 384 e steps para 40-50, ou desligar removeBackground se partes somem.
Configuração atual: ${JSON.stringify(data.settings)}. Estado: ${data.state}.
Termine a resposta com uma linha JSON exatamente assim quando quiser aplicar algo: {"settings":{"steps":40,"octree":384,"removeBackground":true},"action":"shape"} — action pode ser "shape", "texture" ou null. Só inclua campos que mudam.`;
    const r = await runGateway(supabaseAdmin, {
      messages: [{ role: "system", content: system }, ...data.messages] as any,
      temperature: 0.3,
    });
    if (!r.ok) return { ok: false as const, error: r.error };
    let text = r.text ?? "";
    let patch: any = null;
    const m = text.match(/\{[^{}]*"(?:settings|action)"[\s\S]*\}\s*$/);
    if (m) {
      try {
        patch = JSON.parse(m[0]);
        text = text.slice(0, m.index).trim();
      } catch {
        /* ignora */
      }
    }
    const st = patch?.settings ?? {};
    const settings = {
      ...(typeof st.steps === "number"
        ? { steps: Math.min(50, Math.max(10, Math.round(st.steps))) }
        : {}),
      ...([196, 256, 384].includes(st.octree) ? { octree: st.octree } : {}),
      ...(typeof st.removeBackground === "boolean"
        ? { removeBackground: st.removeBackground }
        : {}),
    };
    const action = patch?.action === "shape" || patch?.action === "texture" ? patch.action : null;
    return { ok: true as const, text: text || "Ajustes aplicados.", settings, action };
  });

async function mergeSettings(admin: any, id: string, patch: Record<string, unknown>) {
  const { data: row } = await admin.from("mesh3d_models").select("settings").eq("id", id).single();
  await admin
    .from("mesh3d_models")
    .update({ settings: { ...((row?.settings as any) ?? {}), ...patch } })
    .eq("id", id);
}

// Prévia 3D leve (≈15 mil faces, textura 512) gerada no aparelho para a aba Modelos girar em 3D.
export const mesh3dSavePreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), glbBase64: z.string().min(100).max(8_000_000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `previews/${data.id}.glb`;
    const up = await supabaseAdmin.storage
      .from("mesh3d")
      .upload(path, b64ToBytes(data.glbBase64), { contentType: "model/gltf-binary", upsert: true });
    if (up.error) throw new Error(up.error.message);
    await mergeSettings(supabaseAdmin, data.id, { preview_path: path });
    const sig = await supabaseAdmin.storage.from("mesh3d").createSignedUrl(path, 3600);
    return { ok: true, url: sig.data?.signedUrl ?? "" };
  });

// Textura pela foto (sem GPU): o aparelho projeta a foto no modelo e manda o GLB pintado.
// Salva como um modelo novo, ligado ao original; o original fica intacto.
export const mesh3dSavePainted = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ fromId: z.string().uuid(), glbBase64: z.string().min(100).max(40_000_000) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: src } = await supabaseAdmin
      .from("mesh3d_models")
      .select("name,image_path,settings,faces")
      .eq("id", data.fromId)
      .single();
    if (!src) throw new Error("model_not_found");
    const fileName = "textura-foto.glb";
    const modelPath = `models/${crypto.randomUUID()}/${fileName}`;
    const up = await supabaseAdmin.storage
      .from("mesh3d")
      .upload(modelPath, b64ToBytes(data.glbBase64), { contentType: "model/gltf-binary" });
    if (up.error) throw new Error(`save_model: ${up.error.message}`);
    const { data: row, error } = await supabaseAdmin
      .from("mesh3d_models")
      .insert({
        user_id: context.userId,
        name: `${String(src.name).replace(/ \((textura|textura pela foto)\)$/, "")} (textura pela foto)`,
        textured: true,
        engine: "textura-foto",
        faces: null,
        settings: {
          ...((src.settings as any) ?? {}),
          preview_path: null,
          painted_from: data.fromId,
        },
        model_path: modelPath,
        file_name: fileName,
        image_path: src.image_path,
        parent_id: data.fromId,
      })
      .select("id")
      .single();
    if (error) throw new Error(`save_row: ${error.message}`);
    return { ok: true as const, id: row.id, fileName };
  });

// Agente revisor: compara 4 vistas renderizadas do modelo com a foto original (Gemini grátis).
export const mesh3dReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), viewsBase64: z.string().min(100).max(6_000_000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { reviewModel } = await import("./mesh3d/prepare.server");
    const { data: row } = await supabaseAdmin
      .from("mesh3d_models")
      .select("image_path,settings,name")
      .eq("id", data.id)
      .single();
    if (!row?.image_path) return { ok: false as const, error: "photo_not_found" };
    try {
      const photo = await download(supabaseAdmin, row.image_path);
      const r = await reviewModel(
        supabaseAdmin,
        photo,
        { bytes: b64ToBytes(data.viewsBase64), mime: "image/jpeg" },
        `${String((row.settings as any)?.label ?? row.name)}${await refBar(supabaseAdmin)}`,
        ((row.settings as any)?.must as string[] | undefined) ?? [],
      );
      await mergeSettings(supabaseAdmin, data.id, { review: r });
      return { ok: true as const, ...r };
    } catch (e: any) {
      return { ok: false as const, error: String(e?.message ?? e) };
    }
  });

/** Quais motores 3D estão disponíveis (gratuitos + opcionais com créditos grátis). */
export const mesh3dEngines = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { extraEngineConfig } = await import("./mesh3d/extra-engines.server");
    const tokens = await hfTokens(supabaseAdmin);
    return {
      free: ["TRELLIS.2", "Hunyuan3D 2.1", "Hunyuan3D 2.0", "Hunyuan3D 2 mini"],
      hfKeys: tokens.filter((t) => t.tok).length,
      extra: extraEngineConfig(),
    };
  });

/** Padrão de qualidade das referências 3D (estudo), usado na revisão do modelo. */
async function refBar(admin: any) {
  try {
    const { mediaRefs } = await import("./media-ref.server");
    const ref = (await mediaRefs(admin, "3d")).find((r) => r.active && r.style);
    return ref ? `\n\nQuality bar from the owner's reference study "${ref.name}": ${ref.style}` : "";
  } catch {
    return "";
  }
}

// V59.9 — vistas do mesmo objeto (costas, direita, esquerda) pela IA de imagem grátis (Kontext no Hugging Face),
// para a textura de várias vistas feita no aparelho (sem GPU). A frente continua sendo a foto real.
const VIEW_PROMPTS: Record<1 | 2 | 3, string> = {
  2: "Show this exact same object from directly behind (rotated 180 degrees), orthographic straight-on back view, same shape, proportions, colors, materials, symbols and fine details on the back side; whole object centered and fully visible on a plain pure white background, soft even light, no shadows, nothing added.",
  1: "Show this exact same object from its right side (rotated 90 degrees), orthographic straight-on side view, same shape, proportions, colors, materials and fine details; whole object centered and fully visible on a plain pure white background, soft even light, no shadows, nothing added.",
  3: "Show this exact same object from its left side (rotated 90 degrees the other way), orthographic straight-on side view, same shape, proportions, colors, materials and fine details; whole object centered and fully visible on a plain pure white background, soft even light, no shadows, nothing added.",
};

export const mesh3dViews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ modelId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { GradioSession, pickFiles } = await import("./mesh3d/gradio.server");
    const { KONTEXT_SPACE } = await import("./mesh3d/prepare.server");
    const { data: row } = await (supabaseAdmin as any).from("mesh3d_models").select("image_path, settings, parent_id").eq("id", data.modelId).single();
    const enginePath = (row?.settings?.engine_path as string | undefined) ?? row?.image_path;
    if (!enginePath) throw new Error("photo_not_found");
    const photo = await download(supabaseAdmin, enginePath);
    const tokens = await hfTokens(supabaseAdmin);
    const one = async (side: 1 | 2 | 3, t: { label: string; tok: string | null }) => {
      const g = new GradioSession(KONTEXT_SPACE, t.tok);
      await g.init();
      const up = { ...(await g.upload(photo.bytes, photo.mime, "in.jpg")), meta: { _type: "gradio.FileData" } };
      const out = await g.run("infer", [up, VIEW_PROMPTS[side], 0, true, 2.5, 28], 150_000);
      const f = pickFiles(out)[0];
      if (!f) throw new Error("no_image");
      const r = await fetch(g.fileUrl(f.path), { headers: t.tok ? { Authorization: `Bearer ${t.tok}` } : {} });
      if (!r.ok) throw new Error(`download_${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { side, mime: r.headers.get("content-type")?.split(";")[0] || "image/webp", base64: btoa(bin) };
    };
    // uma vista por token em paralelo (cota grátis de cada um); quem falhar tenta o próximo token
    const sides: (1 | 2 | 3)[] = [2, 1, 3];
    const results = await Promise.all(
      sides.map(async (side, i) => {
        const order = [...tokens.slice(i % Math.max(1, tokens.length)), ...tokens.slice(0, i % Math.max(1, tokens.length))];
        const errs: string[] = [];
        for (const t of order.length ? order : [{ label: "anônimo", tok: null }]) {
          try {
            return await one(side, t);
          } catch (e: any) {
            errs.push(`${t.label}: ${String(e?.message ?? e).slice(0, 100)}`);
          }
        }
        return { side, error: errs.join(" | ") };
      }),
    );
    const views = results.filter((r): r is { side: 1 | 2 | 3; mime: string; base64: string } => "base64" in r);
    return { views, errors: results.filter((r) => "error" in r).map((r: any) => `${r.side}: ${r.error}`) };
  });

// ===================================================================================
// V92: Gerador 3D em SEGUNDO PLANO (roda na máquina do GitHub, não no Worker da Nexus).
// O agente SEGURA a fila do TRELLIS.2 o tempo que precisar e o pedido SOBREVIVE a você
// sair da tela. O painel enfileira aqui e fica checando o status; o runner devolve o .glb
// por /api/public/film/job (ver nexus-mesh3d.yml + tools/nexus-build/mesh3d-run.mjs).
const mesh3dEnqueueInput = z
  .object({
    mode: z.enum(["shape", "texture"]).default("shape"),
    imagePath: z.string().optional(),
    enginePath: z.string().optional(),
    imageBase64: z.string().optional(),
    mime: z.string().optional(),
    name: z.string().max(120).optional(),
    label: z.string().optional(),
    kind: z.string().optional(),
    must: z.array(z.string()).optional(),
    style: z.string().optional(),
    steps: z.number().optional(),
    octree: z.number().optional(),
    removeBackground: z.boolean().optional(),
    seed: z.number().optional(),
    fromModelId: z.string().optional(),
  })
  .passthrough();

export async function mesh3dEnqueueCore(data: z.infer<typeof mesh3dEnqueueInput>, userId: string | null = null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  let imagePath = data.imagePath;
  let enginePath = data.enginePath ?? data.imagePath;
  if (!imagePath && data.imageBase64) {
    const bytes = Uint8Array.from(atob(data.imageBase64), (c) => c.charCodeAt(0));
    const ext = (data.mime?.split("/")[1] || "png").replace("jpeg", "jpg");
    imagePath = `photos/${crypto.randomUUID()}.${ext}`;
    const up = await db.storage.from("mesh3d").upload(imagePath, bytes, { contentType: data.mime || "image/png" });
    if (up.error) throw new Error(`save_photo: ${up.error.message}`);
    enginePath = imagePath;
  }
  if (!imagePath) throw new Error("Sem imagem para gerar o 3D.");
  const jobToken = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const { sha256Hex } = await import("@/routes/api/public/film/job");
  const { data: job, error } = await db
    .from("mq_jobs")
    .insert({
      kind: "mesh3d",
      status: "queued",
      provider_slug: "github-actions",
      model: "trellis-2",
      source: "painel-3d",
      created_by: userId,
      meta: {
        mode: data.mode ?? "shape",
        imagePath,
        enginePath,
        name: (data.name ?? "modelo").slice(0, 120),
        label: data.label ?? null,
        kind: data.kind ?? null,
        must: data.must ?? [],
        style: data.style ?? null,
        settings: {
          steps: data.steps ?? 30,
          octree: data.octree ?? 256,
          removeBackground: data.removeBackground ?? true,
          seed: data.seed ?? 0,
        },
        stage: "na fila",
        token_hash: await sha256Hex(jobToken),
      },
    })
    .select("id, created_at")
    .single();
  if (error || !job) throw new Error(error?.message || "Não consegui criar o pedido 3D.");
  const { dispatchFilm } = await import("./film.functions");
  const d = await dispatchFilm(job.id, jobToken, process.env, fetch, "nexus-mesh3d.yml");
  if (!d.ok) {
    await db
      .from("mq_jobs")
      .update({ status: "failed", error: String(d.error ?? "").slice(0, 300), finished_at: new Date().toISOString() })
      .eq("id", job.id);
    throw new Error(d.error || "Não disparei o runner do GitHub (confira o GITHUB_FILM_TOKEN e o workflow nexus-mesh3d.yml).");
  }
  return { jobId: job.id as string, createdAt: job.created_at as string };
}

export async function mesh3dStatusCore(jobId: string, userId: string | null = null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: job } = await db
    .from("mq_jobs")
    .select("id, status, error, created_by, meta")
    .eq("id", jobId)
    .eq("kind", "mesh3d")
    .maybeSingle();
  if (!job) return { status: "not_found" as const };
  if (userId && job.created_by && job.created_by !== userId) return { status: "not_found" as const };
  const stage = String(job.meta?.stage ?? "");
  if (job.status === "failed") return { status: "failed" as const, error: job.error ?? "falhou", stage };
  if (job.status === "succeeded" && job.meta?.model_id) {
    const { data: row } = await db
      .from("mesh3d_models")
      .select("id, name, textured, engine, faces, model_path, image_path")
      .eq("id", job.meta.model_id)
      .maybeSingle();
    if (row?.model_path) {
      const sig = await db.storage.from("mesh3d").createSignedUrl(row.model_path, 3600);
      return {
        status: "succeeded" as const,
        stage,
        id: row.id as string,
        name: row.name as string,
        textured: Boolean(row.textured),
        engine: row.engine as string,
        faces: (row.faces ?? null) as number | null,
        url: sig.data?.signedUrl ?? "",
        fileName: (row.model_path.split("/").pop() ?? "model.glb") as string,
      };
    }
  }
  return { status: String(job.status) as any, stage };
}

export const mesh3dEnqueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mesh3dEnqueueInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return mesh3dEnqueueCore(data, ((context as any)?.userId as string) ?? null);
  });

export const mesh3dStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ jobId: z.string().min(10) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return mesh3dStatusCore(data.jobId, ((context as any)?.userId as string) ?? null);
  });
