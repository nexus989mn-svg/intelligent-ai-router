// Biblioteca e aprendizado da Nexus (aba Biblioteca + 👍/👎 no chat).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function ensureAdmin(context: any) {
  const { requireAdmin } = await import("./security.server");
  await requireAdmin(context);
}
async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
const TEXT_EXT = /\.(md|txt|csv|json|html?|css|js|jsx|ts|tsx|py|sql|ya?ml|xml|sh|env\.example)$/i;
const SKIP_PATH = /(^|\/)(node_modules|\.git|dist|build|\.next|\.output|coverage|vendor)\//;

/** 👍 / 👎 numa resposta do chat. */
export const chatFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ messageId: z.number().int().positive(), vote: z.enum(["up", "down"]) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const db = await admin();
    const { vote } = await import("./study.server");
    const ok = await vote(db, data.messageId, data.vote);
    await db
      .from("nexus_messages")
      .update({ meta: { ...((await db.from("nexus_messages").select("meta").eq("id", data.messageId).maybeSingle()).data?.meta ?? {}), vote: data.vote } })
      .eq("id", data.messageId);
    return { ok };
  });

export const knowledgeList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const db = await admin();
    const k = await db.from("nexus_knowledge").select("source, ref, title, chunk").order("created_at", { ascending: false }).limit(5000);
    if (k.error) return { ready: false, error: k.error.message, docs: [], examples: { total: 0, good: 0 } };
    const docs = new Map<string, { source: string; ref: string; title: string; chunks: number }>();
    for (const r of k.data ?? []) {
      const key = `${r.source}:${r.ref}`;
      const d = docs.get(key) ?? { source: r.source, ref: r.ref, title: r.title, chunks: 0 };
      d.chunks++;
      docs.set(key, d);
    }
    const ex = await db.from("nexus_examples").select("score", { count: "exact" });
    const good = (ex.data ?? []).filter((r: any) => r.score >= 1).length;
    return { ready: true, error: null, docs: [...docs.values()], examples: { total: ex.count ?? 0, good } };
  });

/** Sobe um arquivo (texto, PDF, Word…) ou um ZIP de projeto para a biblioteca. */
export const knowledgeAddInput = z.object({ name: z.string().min(1).max(200), mime: z.string().max(120).default(""), base64: z.string().max(14_000_000) });

export async function knowledgeAddCore(data: z.infer<typeof knowledgeAddInput>, userId: string | null = null) {
  const db = await admin();
  const { indexDoc, fileToText } = await import("./study.server");
  const { looksSecret } = await import("./study");
  const bytes = Uint8Array.from(atob(data.base64.replace(/^data:[^,]+,/, "")), (c) => c.charCodeAt(0));
  const files: { name: string; text: string }[] = [];
  // Alguns Androids/navegadores enviam ZIP sem extensão ou com MIME genérico.
  const zipMagic = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06) || (bytes[2] === 0x07 && bytes[3] === 0x08));
  const isZip = /\\.zip$/i.test(data.name) || /application\\/(?:zip|x-zip-compressed)/i.test(data.mime) || zipMagic;
  if (isZip) {
    let all: Record<string, Uint8Array>;
    try {
      const { unzipSync } = await import("fflate");
      all = unzipSync(bytes);
    } catch {
      throw new Error("O ZIP não pôde ser aberto. Verifique se o arquivo está completo e não protegido por senha.");
    }
    for (const [rawPath, b] of Object.entries(all)) {
      const path = rawPath.replace(/\\\\/g, "/").replace(/^\\/+/, "");
      if (!path || path.endsWith("/") || SKIP_PATH.test(`/${path}`) || !TEXT_EXT.test(path) || b.length > 400_000 || /(^|\\/)\\.env/i.test(path)) continue;
      files.push({ name: `${data.name}/${path}`, text: new TextDecoder("utf-8", { fatal: false }).decode(b) });
      if (files.length >= 120) break;
    }
    if (!files.length) {
      throw new Error("O ZIP abriu, mas não encontrei arquivos de texto/código compatíveis. Envie um ZIP com arquivos como .html, .css, .js, .ts, .tsx, .json, .md ou .txt.");
    }
  } else if (TEXT_EXT.test(data.name) || data.mime.startsWith("text/")) {
    files.push({ name: data.name, text: new TextDecoder("utf-8", { fatal: false }).decode(bytes) });
  } else {
    const t = await fileToText(data.name, bytes, data.mime);
    if (!t) throw new Error("Não consegui ler esse arquivo. Tente PDF, Word, texto ou ZIP.");
    files.push({ name: data.name, text: t });
  }
  let chunks = 0;
  let skipped = 0;
  let semantic = true;
  for (const f of files) {
    if (looksSecret(f.text)) {
      skipped++;
      continue;
    }
    const indexed = await indexDoc(db, { source: "upload", ref: f.name, title: f.name, text: f.text });
    chunks += indexed.chunks;
    semantic = semantic && indexed.semantic;
  }
  return { files: files.length - skipped, skipped, chunks, semantic };
}

export const knowledgeAdd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => knowledgeAddInput.parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    return knowledgeAddCore(data, ((context as any)?.userId as string) ?? null);
  });

export const knowledgeDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ source: z.string().max(40), ref: z.string().max(500) }).parse(d))
  .handler(async ({ context, data }) => {
    await ensureAdmin(context);
    const db = await admin();
    const q = db.from("nexus_knowledge").delete().eq("source", data.source);
    // ZIP: apaga todos os arquivos que vieram dele
    const { error } = data.ref.endsWith(".zip") ? await q.like("ref", `${data.ref}/%`) : await q.eq("ref", data.ref);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Estuda tudo de uma vez: todas as skills + as conversas antigas. */
export const knowledgeStudyAll = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureAdmin(context);
    const { studyEverything } = await import("./study.server");
    return studyEverything(await admin());
  });
