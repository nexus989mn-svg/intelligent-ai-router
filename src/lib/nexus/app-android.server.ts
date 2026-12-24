// V59.8 — App Android do projeto (opcional, só quando o dono pede). Grátis: APK para baixar e instalar.
// Play Store: o AAB assinado sai quando a chave do dono estiver nos Secrets (ANDROID_KEYSTORE_B64,
// ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD). Roda na mesma máquina do GitHub dos projetos.

export const wantsAndroid = (text: string) => {
  const t = text.trim();
  if (/\?\s*$/.test(t)) return false; // pergunta ("dá pra virar app?") a conversa responde
  return /\b(apk|aab|play ?store|google play|android)\b/i.test(t) || /\b(vira(r)?|transforma(r)?)\b.{0,15}\b(app|aplicativo)\b/i.test(t) || /\bbaixar o app\b/i.test(t);
};

export const packageId = (name: string, id: string) =>
  `com.nexus.${(name || "app").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "").replace(/^\d+/, "").slice(0, 24) || "app"}${id.replace(/-/g, "").slice(0, 6)}`;

/** cria o pedido do app a partir de um projeto ENTREGUE */
export async function startAndroidApp(db: any, p: { sourceId: string; conversationId: string; userId: string | null }) {
  const { data: src } = await db.from("mq_jobs").select("id, kind, status, meta, created_by").eq("id", p.sourceId).maybeSingle();
  if (!src || src.kind !== "build") return { ok: false as const, message: "Não achei o projeto desta conversa para virar app." };
  if (src.status !== "succeeded" || !src.meta?.zip_path) return { ok: false as const, message: "O projeto ainda está sendo construído. Assim que ficar pronto, me peça o app de novo que eu gero o APK." };
  const name = String(src.meta?.plan?.name ?? "App").slice(0, 40);
  const { count } = await db.from("mq_jobs").select("id", { count: "exact", head: true }).eq("kind", "app_android").contains("meta", { root_id: src.meta?.root_id ?? src.id });
  const { createGhJob } = await import("./gh-jobs.server");
  const job = await createGhJob(db, {
    kind: "app_android",
    prompt: `App Android: ${name}`,
    model: "capacitor",
    source: "build",
    workflow: "nexus-build.yml",
    createdBy: p.userId,
    meta: { source_id: src.id, root_id: src.meta?.root_id ?? src.id, name, package: packageId(name, src.meta?.root_id ?? src.id), version: (count ?? 0) + 1, conversation_id: p.conversationId, type: src.meta?.type ?? "landing" },
  });
  return { ok: true as const, id: job.id, name };
}

/** assinatura da Play Store: só se o dono colocou a chave nos Secrets (e só para o projeto do admin) */
export function androidSigning(isAdmin: boolean) {
  const e = process.env;
  if (!isAdmin || !e.ANDROID_KEYSTORE_B64 || !e.ANDROID_KEYSTORE_PASSWORD || !e.ANDROID_KEY_ALIAS) return null;
  return { keystore: e.ANDROID_KEYSTORE_B64, storePassword: e.ANDROID_KEYSTORE_PASSWORD, alias: e.ANDROID_KEY_ALIAS, keyPassword: e.ANDROID_KEY_PASSWORD || e.ANDROID_KEYSTORE_PASSWORD };
}
