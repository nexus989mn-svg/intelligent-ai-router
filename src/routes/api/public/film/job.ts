// Ponte com o GitHub Actions que faz os filmes em código (tools/nexus-film/agent.mjs).
//   GET  /api/public/film/job?id=  → o pedido (estilo, tema, duração)
//   POST /api/public/film/job?id=  → etapa ({ stage, attempt?, error? })
//   POST /api/public/film/job?id=  com { op: "ai", messages } → resposta da IA da Nexus
//   PUT  /api/public/film/job?id=  → o MP4 pronto
// Autenticação: Authorization: Bearer <token do pedido> (criado pela Nexus, só vale para aquele filme)
// ou o NEXUS_GATEWAY_TOKEN. Assim o GitHub não precisa de segredo nenhum.
import { createFileRoute } from "@tanstack/react-router";

const BUCKET = "nexus-media";
const MAX_BYTES = 90 * 1024 * 1024;
const SIGNED_TTL = 60 * 60 * 24 * 365;

export function filmAuthorized(header: string | null, token: string | undefined) {
  if (!token || token.length < 16) return false;
  const want = `Bearer ${token}`;
  const got = header ?? "";
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Token do pedido: só vale para esse filme e enquanto ele não terminou. */
export async function jobTokenOk(header: string | null, job: any) {
  const m = /^Bearer (\S{32,})$/.exec(header ?? "");
  if (!m || !job?.meta?.token_hash || ["succeeded", "failed"].includes(job.status)) return false;
  return filmAuthorized(`Bearer ${await sha256Hex(m[1]!)}`, job.meta.token_hash);
}

async function load(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: json({ error: "id inválido" }, 400) };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: job } = await db.from("mq_jobs").select("*").eq("id", id).in("kind", ["film", "voice_gh", "voice_prep", "sec_deep", "build", "app_android", "mesh3d", "video_agent", "image_agent", "kaggle_start"]).maybeSingle();
  const header = request.headers.get("authorization");
  const ok = filmAuthorized(header, process.env.NEXUS_GATEWAY_TOKEN) || (job && (await jobTokenOk(header, job)));
  if (!ok) return { error: json({ error: "unauthorized" }, 401) };
  if (!job) return { error: json({ error: "pedido não encontrado" }, 404) };
  return { db, job };
}

export const Route = createFileRoute("/api/public/film/job")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        // Criar projeto: projeto aprovado que serve de ponto de partida, e imagens do cliente
        const asset = new URL(request.url).searchParams.get("asset");
        // V58: remix — o código inteiro do site estudado (ZIP/GitHub guardado no estudo)
        if (r.job.kind === "build" && asset === "remix") {
          // V62.7: o id do ESTUDO vem em "ref" (o "id" da URL é sempre o do job; dois "id" colidiam e davam 404)
          const refId = new URL(request.url).searchParams.get("ref") ?? new URL(request.url).searchParams.get("id") ?? "";
          const { data: ref } = await r.db.from("mq_jobs").select("kind, meta").eq("id", refId).maybeSingle();
          const zip = ref?.kind === "build_ref" ? (ref.meta?.source_zip as string | undefined) : undefined;
          if (!zip) return json({ error: "estudo sem o código inteiro" }, 404);
          const dl = await r.db.storage.from(BUCKET).download(zip);
          if (dl.error || !dl.data) return json({ error: "ZIP do estudo indisponível" }, 502);
          return new Response(dl.data, { headers: { "Content-Type": "application/zip" } });
        }
        // Gerador 3D do painel (roda na máquina do GitHub): o runner pega a foto e os dados do pedido.
        if (r.job.kind === "mesh3d" && asset === "mesh3d-spec") {
          const m = r.job.meta ?? {};
          const imgp = String(m.enginePath || m.imagePath || "");
          const ext = (imgp.split(".").pop() || "png").toLowerCase();
          let hfToken = "";
          try {
            const { hfTokens } = await import("@/lib/nexus/mesh3d.functions");
            const t: any = await hfTokens(r.db);
            hfToken = (Array.isArray(t) ? t.find((x: any) => x?.tok)?.tok : t) || "";
          } catch {
            /* sem chave HF: runner roda anônimo (cota menor) */
          }
          return json({ name: m.name ?? "modelo", ext, hfToken });
        }
        if (r.job.kind === "mesh3d" && asset === "mesh3d-image") {
          const imgp = String(r.job.meta?.enginePath || r.job.meta?.imagePath || "");
          if (!imgp) return json({ error: "sem imagem" }, 404);
          const dl = await r.db.storage.from("mesh3d").download(imgp);
          if (dl.error || !dl.data) return json({ error: "imagem indisponível" }, 502);
          return new Response(dl.data, { headers: { "Content-Type": "application/octet-stream" } });
        }
        if (r.job.kind === "build" && (asset === "base" || asset === "file")) {
          let path: string | null = null;
          if (asset === "base") {
            const baseId = r.job.meta?.base_job_id;
            if (baseId) {
              const { data: b } = await r.db.from("mq_jobs").select("kind, meta").eq("id", baseId).maybeSingle();
              path = b?.kind === "build" ? (b.meta?.zip_path ?? null) : null;
            }
          } else {
            const name = new URL(request.url).searchParams.get("name") ?? "";
            path = ((r.job.meta?.assets ?? []) as { name: string; path: string }[]).find((a) => a.name === name)?.path ?? null;
          }
          if (!path) return json({ error: "arquivo não encontrado" }, 404);
          const dl = await r.db.storage.from(BUCKET).download(path);
          if (dl.error || !dl.data) return json({ error: "arquivo indisponível" }, 502);
          return new Response(dl.data, { headers: { "Content-Type": "application/octet-stream" } });
        }
        // V59.8: app Android — o ZIP do projeto entregue que vira app
        if (r.job.kind === "app_android" && asset === "source") {
          const { data: src } = await r.db.from("mq_jobs").select("kind, meta").eq("id", r.job.meta?.source_id).maybeSingle();
          const zip = src?.kind === "build" ? (src.meta?.zip_path as string | undefined) : undefined;
          if (!zip) return json({ error: "projeto sem ZIP" }, 404);
          const dl = await r.db.storage.from(BUCKET).download(zip);
          if (dl.error || !dl.data) return json({ error: "ZIP indisponível" }, 502);
          return new Response(dl.data, { headers: { "Content-Type": "application/zip" } });
        }
        // ZIP do projeto auditado (varredura profunda)
        if (new URL(request.url).searchParams.get("asset") === "zip") {
          if (r.job.kind !== "sec_deep" || !r.job.meta?.zip_path) return json({ error: "sem ZIP" }, 404);
          const dl = await r.db.storage.from(BUCKET).download(r.job.meta.zip_path);
          if (dl.error || !dl.data) return json({ error: "ZIP indisponível" }, 502);
          return new Response(dl.data, { headers: { "Content-Type": "application/zip" } });
        }
        // amostra de voz passa pela Nexus: o armazenamento recusa downloads diretos da máquina do GitHub (403)
        if (new URL(request.url).searchParams.get("asset") === "ref") {
          const url = r.job.meta?.ref_url;
          if (!["voice_gh", "voice_prep"].includes(r.job.kind) || !url) return json({ error: "sem amostra" }, 404);
          const { freshVoiceSampleUrl } = await import("@/lib/nexus/media/voice-sample.server");
          const a = await fetch(await freshVoiceSampleUrl(r.db, url));
          if (!a.ok) return json({ error: `amostra indisponível (${a.status})` }, 502);
          return new Response(a.body, { headers: { "Content-Type": a.headers.get("content-type") ?? "application/octet-stream" } });
        }
        await r.db
          .from("mq_jobs")
          .update({ status: "running", started_at: new Date().toISOString(), meta: { ...r.job.meta, stage: "começando" } })
          .eq("id", r.job.id);
        if (r.job.kind === "voice_prep") return json({ id: r.job.id, mode: "prep" });
        if (r.job.kind === "app_android") {
          const { gatewayAccessForOwner } = await import("@/lib/nexus/access.server");
          const own = await gatewayAccessForOwner(r.db, (r.job as any).created_by ?? null);
          const { androidSigning } = await import("@/lib/nexus/app-android.server");
          return json({ id: r.job.id, kind: "app_android", name: r.job.meta?.name, package: r.job.meta?.package, version: r.job.meta?.version ?? 1, type: r.job.meta?.type, signing: androidSigning(own.isAdmin) });
        }
        if (r.job.kind === "build") {
          const { lessonsFor, buildSkills, allStudies, kitComponents, agentSkills, techniqueNotes } = await import("@/lib/nexus/build.server");
          // chave da prévia (o endereço da prévia não dá para adivinhar)
          const previewKey: string =
            r.job.meta?.preview_key ?? [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, "0")).join("");
          if (!r.job.meta?.preview_key) {
            const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
            await r.db.from("mq_jobs").update({ meta: { ...(fresh?.meta ?? r.job.meta), preview_key: previewKey } }).eq("id", r.job.id);
          }
          const type = r.job.meta?.type;
          const all = await allStudies(r.db, type);
          const ids: string[] = r.job.meta?.study_ids ?? [];
          const fp = new Set<string>();
          for (const st of all) for (const h of st.fingerprint) if (fp.size < 20_000) fp.add(h);
          // V61.1: a chave do Hugging Face vem da aba Provedores da Nexus (não precisa de segredo no GitHub);
          // só para pedido do dono, e a máquina esconde a chave no log
          const { hfTokens } = await import("@/lib/nexus/mesh3d.functions");
          const { gatewayAccessForOwner } = await import("@/lib/nexus/access.server");
          const owner = await gatewayAccessForOwner(r.db, (r.job as any).created_by ?? null);
          const hfToken = owner.isAdmin ? ((await hfTokens(r.db).catch(() => [])).find((t) => t.tok)?.tok ?? null) : null;
          return json({
            hf_token: hfToken,
            preview_base: `/api/public/preview/${r.job.id}/${previewKey}/`,
            // V51: composições já usadas em outros sites (o novo site tem que ser diferente, não a mesma "cara")
            recent_layouts: r.job.meta?.base_job_id
              ? []
              : await (async () => {
                  const { data } = await r.db
                    .from("mq_jobs")
                    .select("prompt, meta")
                    .eq("kind", "build")
                    .neq("id", r.job.id)
                    .not("meta->layout", "is", null)
                    .order("created_at", { ascending: false })
                    .limit(6);
                  return ((data ?? []) as any[]).map((j) => ({ name: j.prompt, ...(j.meta?.layout ?? {}) }));
                })().catch(() => []),
            skills: await buildSkills(r.db, "build", type),
            // V38: skills por etapa (correção de erro e revisão), usadas pelo runner só nessas horas
            skills_fix: await buildSkills(r.db, "fix", type),
            // V39: o que a Biblioteca tem sobre este pedido (documentos que você subiu + exemplos aprovados)
            library: await (async () => {
              try {
                const { recall } = await import("@/lib/nexus/study.server");
                const q = `${r.job.meta?.brief ?? r.job.prompt ?? ""}\n${r.job.meta?.changes ?? ""}`;
                // projeto de membro: a busca roda no escopo dele (sem a conta Cloudflare do admin; cai na busca por palavras)
                const { gatewayAccessForOwner, runWithGatewayAccess } = await import("@/lib/nexus/access.server");
                const own = await gatewayAccessForOwner(r.db, (r.job as any).created_by ?? null);
                const go = () => recall(r.db, q.slice(0, 2000));
                const res = own.isAdmin || !own.access ? await go() : await runWithGatewayAccess(own.access, go);
                return res.text.slice(0, 6000);
              } catch {
                return "";
              }
            })(),
            skills_review: await buildSkills(r.db, "review", type),
            // V55: equipe por trás (cada agente com as skills da sua função) e as técnicas de todos os estudos
            agent_skills: type === "landing" ? await agentSkills(r.db).catch(() => null) : null,
            // V58: "no estilo do X" / "copia o site X" → a construção parte do código inteiro de X (remix)
            remix: (await import("@/lib/nexus/build.server")).remixRefFor(all as any, `${r.job.meta?.brief ?? r.job.prompt ?? ""}\n${r.job.meta?.changes ?? ""}`),
            technique_notes: type === "landing" ? techniqueNotes(all) : "",
            // V55: o programador de cena pode estudar o CÓDIGO de qualquer referência (estilo/montagem, não informação)
            study_code: type === "landing" ? all.filter((st) => (st.techniques ?? "").length > 200).slice(0, 12).map((st) => ({ name: st.name, code: st.techniques.slice(0, 6000) })) : [],
            study_names: all.map((st) => st.name).filter((n) => String(n ?? "").length >= 4).slice(0, 60),
            studies: all.filter((st) => ids.includes(st.id)).map((st) => ({ name: st.name, study: st.study.slice(0, 5000), techniques: (st.techniques ?? "").slice(0, 7000) })),
            fingerprint: [...fp],
            id: r.job.id,
            // V39: peças aprendidas do kit e, no modo aprender, a referência que vira peça nova
            components: await kitComponents(r.db, r.job.meta?.type).catch(() => []),
            learn:
              r.job.meta?.mode === "learn"
                ? await (async () => {
                    const ref = all.find((st) => st.id === r.job.meta?.ref_id);
                    const { data: row } = await r.db.from("mq_jobs").select("prompt, meta").eq("id", r.job.meta?.ref_id).maybeSingle();
                    return {
                      name: row?.prompt ?? ref?.name ?? "Referência",
                      ref_name: row?.prompt ?? ref?.name ?? null,
                      study: String(row?.meta?.study ?? ref?.study ?? "").slice(0, 6000),
                      techniques: String(row?.meta?.techniques ?? ref?.techniques ?? "").slice(0, 8000),
                      source_url: typeof row?.meta?.source_url === "string" ? row.meta.source_url : null,
                    };
                  })()
                : null,
            mode: r.job.meta?.mode === "learn" ? "learn" : "build",
            type: r.job.meta?.type,
            brief: r.job.meta?.brief ?? r.job.prompt,
            plan: r.job.meta?.plan ?? null,
            changes: r.job.meta?.changes ?? null,
            base: Boolean(r.job.meta?.base_job_id),
            strong: Boolean(r.job.meta?.strong),
            assets: ((r.job.meta?.assets ?? []) as { name: string; mode?: string }[]).filter((a) => a.mode !== "ref").map((a) => a.name),
            references: ((r.job.meta?.assets ?? []) as { name: string; mode?: string }[]).filter((a) => a.mode === "ref").map((a) => a.name),
            // V45: qual foto é a logo (o motor põe no cabeçalho e as cenas podem usar)
            logo: ((r.job.meta?.assets ?? []) as { name: string; mode?: string; logo?: boolean }[]).find((a) => a.logo && a.mode !== "ref")?.name ?? null,
            // V47: o pedido de imagem leva o assunto do site (antes "Imagem do produto 1" virava qualquer coisa)
            images: ((r.job.meta?.plan?.images ?? []) as any[]).slice(0, 6).map((im) => ({ ...im, prompt: `${[r.job.meta?.plan?.name, r.job.meta?.plan?.summary].filter(Boolean).join(" — ").slice(0, 300)}. ${im.prompt ?? ""}`.trim() })),
            visual: r.job.meta?.visual ?? null,
            lessons: await lessonsFor(r.db, r.job.meta?.type),
          });
        }
        if (r.job.kind === "sec_deep")
          return json({
            id: r.job.id,
            mode: "security",
            url: r.job.meta?.url ?? null,
            exposed: Boolean(r.job.meta?.exposed),
            ai_attack: Boolean(r.job.meta?.ai_attack),
            link_only: Boolean(r.job.meta?.link_only),
            routes: r.job.meta?.routes ?? [],
            scanner: Boolean(r.job.meta?.scanner),
          });
        if (r.job.kind === "voice_gh")
          return json({
            id: r.job.id,
            text: r.job.prompt,
            language: r.job.meta?.language ?? "pt",
            engine: r.job.meta?.engine ?? "base",
            ref_text: r.job.meta?.ref_text ?? "",
            clean: r.job.meta?.clean ?? true,
          });
        if (r.job.kind === "image_agent")
          return json({
            id: r.job.id,
            topic: r.job.prompt,
            style: r.job.meta?.style,
            count: r.job.meta?.count ?? 4,
            imodel: r.job.meta?.imodel ?? "sdxl",
            has_ref: Boolean(r.job.meta?.ref),
          });
        if (r.job.kind === "kaggle_start") {
          // Robô que clica Run All: devolve as contas com seus cookies (do secret) e a URL do notebook.
          const parse = (s?: string) => {
            try {
              const v = JSON.parse(s ?? "");
              return Array.isArray(v) ? v : Array.isArray(v?.cookies) ? v.cookies : [];
            } catch {
              return [];
            }
          };
          const accounts: any[] = [];
          const u1 = (process.env.KAGGLE_USER || "").trim();
          const c1 = parse(process.env.KAGGLE_COOKIES);
          if (u1 && c1.length)
            accounts.push({
              slug: "kaggle",
              user: u1,
              editUrl: `https://www.kaggle.com/code/${u1}/nexus-gpu/edit`,
              cookies: c1,
            });
          const u2 = (process.env.KAGGLE_HD_USER || "").trim();
          const c2 = parse(process.env.KAGGLE_HD_COOKIES);
          if (u2 && c2.length)
            accounts.push({
              slug: "kaggle-hd",
              user: u2,
              editUrl: `https://www.kaggle.com/code/${u2}/nexus-gpu-hd/edit`,
              cookies: c2,
            });
          return json({ id: r.job.id, accounts });
        }
        return json({ id: r.job.id, topic: r.job.prompt, style: r.job.meta?.style, seconds: r.job.meta?.seconds, vmodel: r.job.meta?.vmodel ?? "ltx" });
      },
      POST: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        const b = (await request.json().catch(() => ({}))) as {
          stage?: string;
          attempt?: number;
          error?: string;
          op?: string;
          messages?: any[];
        };
        // V42: tudo que a máquina pede roda no escopo do DONO do projeto (membro usa só as IAs dele)
        const { gatewayAccessForOwner } = await import("@/lib/nexus/access.server");
        const own = await gatewayAccessForOwner(r.db, (r.job as any).created_by ?? null);
        // Gerador 3D do painel: o runner reporta a etapa e, se falhar, marca o pedido como falho.
        if (r.job.kind === "mesh3d" && b.op === "mesh3d_stage") {
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
          await r.db
            .from("mq_jobs")
            .update({ meta: { ...(fresh?.meta ?? r.job.meta), stage: String(b.stage ?? "").slice(0, 60) } })
            .eq("id", r.job.id);
          return json({ ok: true });
        }
        if (r.job.kind === "mesh3d" && b.op === "mesh3d_failed") {
          await r.db
            .from("mq_jobs")
            .update({ status: "failed", error: String(b.error ?? "falhou").slice(0, 500), finished_at: new Date().toISOString() })
            .eq("id", r.job.id);
          return json({ ok: true });
        }
        if (b.op === "ai") {
          // a IA da Nexus escreve o filme (fila normal, especialidade código)
          if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > 20)
            return json({ error: "mensagens inválidas" }, 400);
          const { runGateway } = await import("@/lib/nexus/gateway");
          // "strong": a etapa precisa do Claude (projeto de tipo novo ou correção que as outras IAs não resolveram)
          // "claude" (visual, plano, texto) ou "codex" (lógica, dados, correção de build); true = claude
          // time do Puter: "claude" = design, "codex" = lógica, "review" = Gemini revisando
          const want = (b as any).strong === true ? "claude" : (b as any).strong;
          const role = { claude: "design", codex: "logic", review: "review" }[String(want)] as "design" | "logic" | "review" | undefined;
          // Build e reparos usam somente endpoints com tier gratuito explícito.
          // Não tentam Claude/Codex/Puter nem caem na fila geral que pode conter modelos pagos.
          // V38: isWeakModel era usado sem import → toda resposta da IA numa construção quebrava a rota (ReferenceError)
          const { STRONG_FALLBACK, isWeakModel } = await import("@/lib/nexus/build-quality");
          // V38: Puter primeiro quando está ativo (conectado, ligado e sem "sem crédito"); senão, só os gratuitos.
          // strictTargets continua: nada de cair na fila geral com modelos pagos.
          let targets: { provider_slug: string; model_id: string }[] = [];
          if (r.job.kind === "build" && role) {
            // Puter é do admin: membro não usa (a não ser que o admin ponha o Puter nas IAs da casa)
            const { puterTargets } = await import("@/lib/nexus/puter-team.server");
            // V57.3: o crédito do Puter é pouco → só o PROGRAMADOR DE CENA usa (o resto vai nos grátis)
            const puter = own.isAdmin && (b as any).puter === true ? await puterTargets(r.db, role).catch(() => []) : [];
            // V57.1: sem IA fixa — os grátis mais fortes do catálogo de HOJE (modelo novo maior entra sozinho na frente)
            const { autoTargets } = await import("@/lib/nexus/build-quality");
            const auto = await autoTargets(r.db).catch(() => []);
            // V64: criar/corrigir site e sistema é trabalho PESADO → só modelo forte. Nunca cai no fraco pra fazer
            // o trabalho; se todos os fortes estiverem ocupados agora, o round falha e o runner repete (espera),
            // em vez de entregar site escrito por modelo fraco (nano/mini/8b).
            const strongAuto = auto.filter((t) => !isWeakModel(t.model_id));
            targets = [...puter, ...(strongAuto.length ? strongAuto : STRONG_FALLBACK)];
          }
          // V57.1: o gateway tenta um modelo por provedor em cada chamada → rodadas, do mais forte para o mais fraco
          let res: any = null;
          const { targetRounds } = await import("@/lib/nexus/build-quality");
          const rounds = r.job.kind === "build" && role && targets.length ? targetRounds(targets).slice(0, 3) : [targets];
          for (const round of rounds) {
            res = await runGateway(
              r.db,
              { messages: b.messages, max_tokens: 16000, temperature: r.job.kind === "build" ? 0.3 : 0.4 },
              {
                specialty: "code" as any,
                targets: round,
                strictTargets: r.job.kind === "build" && Boolean(role),
                access: own.access,
              },
            );
            if (res.ok && String(res.text ?? "").trim()) break;
          }
          return res.ok
            ? json({ content: res.text, model: `${res.provider_slug} · ${res.model}`, weak: isWeakModel(String(res.model ?? "")) })
            : json({ error: res.error ?? "IA indisponível" }, 502);
        }
        // pedido pela API: a revisão por IA (com segunda conferência) roda aqui, com os arquivos que o runner escolheu
        if (r.job.kind === "video_agent" && b.op === "scene") {
          // O agente de vídeo pede um clipe por cena: gera no Kaggle HD (LTX/CogVideoX) e devolve a URL.
          const prompt = String((b as any).prompt ?? "").slice(0, 900);
          const model = (b as any).model === "cog" ? "cog" : "ltx";
          const seconds = Math.max(2, Math.min(6, Number((b as any).seconds) || 4));
          if (prompt.length < 3) return json({ error: "prompt da cena inválido" }, 400);
          const meta = r.job.meta ?? {};
          const { runMedia } = await import("@/lib/nexus/media/router");
          const res: any = await runMedia(r.db, {
            kind: "video",
            prompt,
            onlyProviders: ["kaggle-hd"],
            forceKey: `kaggle-hd|${model}`,
            seconds,
            source: "video-agent",
            styleRef: "none",
            maxAttempts: 2,
            // referência de personagem (vira 1º frame) + truques de qualidade
            referenceImages: meta.ref ? [meta.ref] : undefined,
            smooth: meta.smooth ?? true,
            upscale: meta.upscale ?? false,
            seed: meta.seed,
            negativePrompt: meta.negative,
          });
          if (!res?.ok || !res.url) return json({ error: res?.error ?? "sem vídeo da cena" }, 502);
          return json({ ok: true, url: res.url, model: res.model });
        }
        if (r.job.kind === "image_agent" && b.op === "scene_img") {
          // O agente de imagem pede uma imagem por cena: gera no Kaggle (notebook 1) e salva a URL em meta.images.
          const prompt = String((b as any).prompt ?? "").slice(0, 900);
          const meta = r.job.meta ?? {};
          const model = ["sdxl", "real", "flux"].includes((b as any).model)
            ? (b as any).model
            : (meta.imodel ?? "sdxl");
          if (prompt.length < 3) return json({ error: "prompt da cena inválido" }, 400);
          const { runMedia } = await import("@/lib/nexus/media/router");
          const res: any = await runMedia(r.db, {
            kind: "image",
            prompt,
            onlyProviders: ["kaggle"],
            forceKey: `kaggle|${model}`,
            source: "image-agent",
            styleRef: "none",
            maxAttempts: 2,
            referenceImages: meta.ref ? [meta.ref] : undefined,
            referenceScale: meta.scale ?? 0.65,
            seed: meta.seed,
            negativePrompt: meta.negative,
          });
          if (!res?.ok || !res.url) return json({ error: res?.error ?? "sem imagem da cena" }, 502);
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
          const imgs = Array.isArray(fresh?.meta?.images) ? fresh.meta.images : [];
          imgs.push(res.url);
          await r.db
            .from("mq_jobs")
            .update({ meta: { ...(fresh?.meta ?? meta), images: imgs } })
            .eq("id", r.job.id);
          return json({ ok: true, url: res.url, model: res.model });
        }
        if (r.job.kind === "image_agent" && b.op === "imgdone") {
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
          const imgs = Array.isArray(fresh?.meta?.images) ? fresh.meta.images : [];
          await r.db
            .from("mq_jobs")
            .update({
              status: imgs.length ? "succeeded" : "failed",
              error: imgs.length ? null : "nenhuma imagem gerada",
              finished_at: new Date().toISOString(),
            })
            .eq("id", r.job.id);
          return json({ ok: true, count: imgs.length });
        }
        if (r.job.kind === "kaggle_start" && b.op === "kaggle_done") {
          const results = Array.isArray((b as any).results) ? (b as any).results : [];
          const okCount = Number((b as any).ok) || results.filter((x: any) => x?.ok).length;
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
          await r.db
            .from("mq_jobs")
            .update({
              status: okCount ? "succeeded" : "failed",
              error: okCount ? null : "nenhuma conta ligou (veja os motivos)",
              finished_at: new Date().toISOString(),
              meta: { ...(fresh?.meta ?? r.job.meta), results, stage: "pronto" },
            })
            .eq("id", r.job.id);
          return json({ ok: true, started: okCount });
        }
        if (r.job.kind === "sec_deep" && b.op === "sec_ai") {
          const { secAiReviewCore, secAiReviewInput } = await import("@/lib/nexus/security-lab.functions");
          const parsed = secAiReviewInput.safeParse({ files: (b as any).files });
          if (!parsed.success) return json({ error: "arquivos inválidos" }, 400);
          const res = await secAiReviewCore(parsed.data);
          return json(res);
        }
        if (r.job.kind === "build" && b.op === "preview") {
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
          const m0 = fresh?.meta ?? r.job.meta;
          const previewOk = (b as any).ok === true;
          const fileCount = Number((b as any).files) || 0;
          if (previewOk && (!Number.isInteger(fileCount) || fileCount < 1 || fileCount > 400)) {
            return json({ error: "quantidade de arquivos da prévia inválida" }, 400);
          }
          await r.db
            .from("mq_jobs")
            .update({
              meta: {
                ...m0,
                preview_ok: previewOk,
                preview_files: previewOk ? fileCount : 0,
                ...(previewOk ? { preview_version: (Number(m0.preview_version) || 0) + 1 } : {}),
              },
            })
            .eq("id", r.job.id);
          return json({ ok: true, preview_ok: previewOk, files: previewOk ? fileCount : 0 });
        }
        // linha do tempo da criação (o chat mostra ao vivo)
        if (r.job.kind === "build" && b.op === "layout") {
          const L = (b as any).layout ?? {};
          const layout = {
            types: (Array.isArray(L.types) ? L.types : []).slice(0, 14).map((x: any) => String(x).slice(0, 40)),
            fonts: (Array.isArray(L.fonts) ? L.fonts : []).slice(0, 3).map((x: any) => String(x).slice(0, 40)),
            palette: String(L.palette ?? "").slice(0, 80),
          };
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).maybeSingle();
          await r.db.from("mq_jobs").update({ meta: { ...(fresh?.meta ?? r.job.meta), layout } }).eq("id", r.job.id);
          return json({ ok: true });
        }
        if ((r.job.kind === "build" || r.job.kind === "app_android") && b.op === "event") {
          const e = b as any;
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
          const m0 = fresh?.meta ?? r.job.meta;
          const ev = {
            at: new Date().toISOString(),
            kind: String(e.kind ?? "info").slice(0, 12),
            text: String(e.text ?? "").slice(0, 300),
            ...(typeof e.agent === "string" && e.agent ? { agent: e.agent.slice(0, 30) } : {}),
            ...(Array.isArray(e.files) ? { files: e.files.slice(0, 20).map((f: unknown) => String(f).slice(0, 160)) } : {}),
            ...(typeof e.code === "string" ? { code: e.code.slice(0, 2500), path: String(e.path ?? "").slice(0, 160) } : {}),
          };
          const events = [...(Array.isArray(m0.events) ? m0.events : []), ev].slice(-150);
          await r.db.from("mq_jobs").update({ meta: { ...m0, events, stage: ev.kind === "step" ? ev.text.slice(0, 40) : m0.stage } }).eq("id", r.job.id);
          return json({ ok: true });
        }
        // imagem para o site gerada pela fila de imagem da Nexus, guiada pelas fotos de referência
        // V47: a máquina mostra miniaturas das fotos para uma IA que enxerga (qual é a logo e o nome escrito nela)
        if (r.job.kind === "build" && b.op === "vision") {
          const imgs = Array.isArray((b as any).images) ? ((b as any).images as any[]).slice(0, 16) : [];
          const ok = imgs.every((i) => /^image\/(jpeg|png|webp)$/.test(String(i?.mime)) && typeof i?.b64 === "string" && i.b64.length < 400_000);
          if (!imgs.length || !ok || typeof (b as any).prompt !== "string") return json({ error: "imagens inválidas" }, 400);
          const { runGateway } = await import("@/lib/nexus/gateway");
          const res = await runGateway(
            r.db,
            {
              messages: [{ role: "user", content: [{ type: "text", text: String((b as any).prompt).slice(0, 4000) }, ...imgs.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.b64}` } }))] as any }],
              temperature: 0,
              max_tokens: 1200,
            },
            { specialty: "vision" as any, access: own.access },
          );
          return res.ok ? json({ content: res.text, model: `${res.provider_slug} · ${res.model}` }) : json({ error: res.error ?? "IA de imagem indisponível" }, 502);
        }
        // V59.7: copiadora 3D — o motor de construção usa o MESMO gerador 3D da Nexus (painel 3D): foto limpa, motores grátis, revisão
        if (r.job.kind === "build" && b.op === "mesh3d") {
          if (!own.isAdmin) return json({ error: "Gerador 3D ainda não liberado para esta conta (fica a foto no lugar)." }, 403);
          const e = b as any;
          const mime = String(e.mime ?? "image/png");
          if (!/^image\/(png|jpeg|webp)$/.test(mime) || typeof e.imageBase64 !== "string" || e.imageBase64.length < 100 || e.imageBase64.length > 14_000_000) return json({ error: "foto inválida" }, 400);
          const { mesh3dPrepareCore, mesh3dGenerateCore } = await import("@/lib/nexus/mesh3d.functions");
          const prep = await mesh3dPrepareCore({ imageBase64: e.imageBase64, mime: mime as any }, (r.job as any).created_by ?? null).catch(() => null);
          const res: any = await mesh3dGenerateCore(
            { mode: "texture", ...(prep ? { imagePath: prep.imagePath, enginePath: prep.enginePath, label: prep.label } : { imageBase64: e.imageBase64, mime: mime as any }), name: String(e.name ?? "modelo").slice(0, 120), steps: 30, octree: 256, removeBackground: true, seed: 0, freeOnly: true },
            (r.job as any).created_by ?? null,
          );
          return res.ok ? json({ url: res.url, model: res.model, textured: res.textured, id: res.id }) : json({ error: String(res.error ?? "falhou").slice(0, 600), retryable: Boolean(res.retryable) }, 502);
        }
        if (r.job.kind === "build" && b.op === "image") {
          // a fila de mídia usa as contas do admin: membro só quando "Imagem, voz e vídeo" for adaptada e liberada
          if (!own.isAdmin) return json({ error: "Geração de mídia ainda não liberada para esta conta (o site segue sem gerar imagem)." }, 403);
          const e = b as any;
          const name = String(e.name ?? "").replace(/[^a-z0-9-]/g, "").slice(0, 40);
          const prompt = String(e.prompt ?? "").slice(0, 900);
          if (!name || prompt.length < 5) return json({ error: "mídia inválida" }, 400);
          const refs = ((r.job.meta?.assets ?? []) as { path: string; mode?: string }[]).filter((x) => x.mode === "ref").slice(0, 6);
          const referenceImages: string[] = [];
          for (const ref of refs) {
            const sg = await r.db.storage.from(BUCKET).createSignedUrl(ref.path, 3600);
            if (sg.data?.signedUrl) referenceImages.push(sg.data.signedUrl);
          }
          const visual = String(r.job.meta?.visual ?? "").slice(0, 600);
          const kind = ["video", "audio"].includes(e.kind) ? e.kind : "image";
          const { runMedia } = await import("@/lib/nexus/media/router");
          const res: any = await runMedia(r.db, (kind === "audio"
            ? { kind: "tts", text: prompt, language: "pt", source: "build", maxAttempts: 4 }
            : {
                kind,
                prompt: `${prompt}${visual ? `\n\nVisual direction: ${visual}` : ""}\nNo text, no watermark, no logos.`,
                referenceImages,
                ...(kind === "image" ? { width: 1536, height: 1024 } : { seconds: 6, aspectRatio: "16:9", resolution: "720p" }),
                source: "build",
                styleRef: "none",
                preferQuality: true,
                maxAttempts: 4,
              }) as any);
          if (!res?.ok || !res.url) return json({ error: res?.error ?? "sem mídia" }, 502);
          const img = await fetch(res.url);
          if (!img.ok) return json({ error: `download ${img.status}` }, 502);
          const bytes = new Uint8Array(await img.arrayBuffer());
          if (bytes.length > 30 * 1024 * 1024) return json({ error: "mídia grande demais" }, 413);
          const mime = img.headers.get("content-type")?.split(";")[0] || (kind === "video" ? "video/mp4" : kind === "audio" ? "audio/mpeg" : "image/png");
          const ext = mime.includes("jpeg") ? "jpg" : mime.includes("webp") ? "webp" : mime.includes("mp4") ? "mp4" : mime.includes("webm") ? "webm" : mime.includes("wav") ? "wav" : mime.startsWith("audio") ? "mp3" : "png";
          let bin = "";
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return json({ ok: true, kind, file: `${name}.${ext}`, mime, base64: btoa(bin), model: `${res.provider ?? ""} · ${res.model ?? ""}` });
        }
        // V39: peça que passou em todos os testes do projeto entra no kit da Nexus
        if (r.job.kind === "build" && b.op === "component") {
          const { saveKitComponent } = await import("@/lib/nexus/build.server");
          try {
            // peça de projeto de membro vai para a fila "Para aprovar" do admin (não entra no kit sozinha)
            return json({ ok: true, id: await saveKitComponent(r.db, r.job.id, b, { pending: !own.isAdmin, owner: (r.job as any).created_by ?? null }) });
          } catch (e: any) {
            return json({ error: String(e?.message ?? e).slice(0, 200) }, 400);
          }
        }
        if (r.job.kind === "build" && (b.op === "lessons" || b.op === "audit")) {
          const { data: fresh } = await r.db.from("mq_jobs").select("meta").eq("id", r.job.id).single();
          const meta = { ...(fresh?.meta ?? r.job.meta) };
          // lições de projeto de membro não ensinam a Nexus de todos
          if (b.op === "lessons" && !own.isAdmin) return json({ ok: true, skipped: "membro" });
          if (b.op === "lessons") {
            const { mergeLessons } = await import("@/lib/nexus/build.server");
            meta.lessons = mergeLessons([Array.isArray((b as any).lessons) ? (b as any).lessons : []], 4);
          } else {
            // auditoria do projeto pronto entra no Security Lab (com PDF)
            const a = b as any;
            const findings = Array.isArray(a.findings) ? a.findings.slice(0, 1500) : [];
            const { summarize } = await import("@/lib/nexus/security-lab/scan");
            const { data: row } = await r.db
              .from("nexus_security_audits")
              .insert({
                kind: "leve",
                source: "zip",
                created_by: (r.job as any).created_by ?? null,
                target: `Projeto: ${meta.plan?.name ?? r.job.prompt}`.slice(0, 300),
                status: "concluido",
                findings,
                summary: {
                  ...summarize(findings),
                  files: Number(a.files) || 0,
                  deps: 0,
                  aiModel: null,
                  surface: Array.isArray(a.surface) ? a.surface.slice(0, 600) : [],
                  defenses: Array.isArray(a.defenses) ? a.defenses.slice(0, 40) : [],
                },
                finished_at: new Date().toISOString(),
              })
              .select("id")
              .single()
              .then((x: any) => x, () => ({ data: null }));
            meta.audit_id = row?.id ?? null;
            meta.audit_summary = summarize(findings);
            if (a.copy && typeof a.copy === "object") meta.copy = { same: Number(a.copy.same) || 0, total: Number(a.copy.total) || 0, ratio: Number(a.copy.ratio) || 0 };
          }
          await r.db.from("mq_jobs").update({ meta }).eq("id", r.job.id);
          return json({ ok: true });
        }
        const stage = String(b.stage ?? "").slice(0, 40);
        const failed = stage === "falhou";
        // limpeza: amostra já estava limpa, nada a trocar
        if (stage === "sem-ruido" && r.job.kind === "voice_prep") {
          await r.db
            .from("mq_jobs")
            .update({ status: "succeeded", finished_at: new Date().toISOString(), meta: { ...r.job.meta, stage: "já estava limpa", cleaned: false } })
            .eq("id", r.job.id);
          return json({ ok: true });
        }
        if (failed && r.job.meta?.api?.callback_url) {
          const { notifyApiJob } = await import("@/lib/nexus/api/keys.server");
          await notifyApiJob(r.job, { status: "falhou", error: String(b.error ?? "falhou").slice(0, 300) });
        }
        if (failed && r.job.kind === "sec_deep" && r.job.meta?.audit_id && r.job.meta?.api)
          await r.db.from("nexus_security_audits").update({ status: "falhou" }).eq("id", r.job.meta.audit_id);
        if (failed && r.job.kind === "sec_deep" && r.job.meta?.zip_path)
          await r.db.storage.from(BUCKET).remove([r.job.meta.zip_path]); // não guarda o código do cliente
        if (failed && r.job.meta?.callback_url) {
          const { deliverCallback } = await import("@/lib/nexus/gh-jobs.server");
          await deliverCallback(r.job.meta.callback_url, { id: r.job.id, status: "failed", error: String(b.error ?? "falhou").slice(0, 300) });
        }
        await r.db
          .from("mq_jobs")
          .update({
            ...(failed
              ? { status: "failed", error: String(b.error ?? "falhou").slice(0, 500), finished_at: new Date().toISOString() }
              : {}),
            meta: {
              ...r.job.meta,
              stage,
              attempt: Number(b.attempt) || r.job.meta?.attempt || null,
              total: Number((b as any).total) || r.job.meta?.total || null,
              stage_at: new Date().toISOString(), // batida ao vivo: dá pra ver se travou
              ...((b as any).conta ? { conta: String((b as any).conta).slice(0, 60) } : {}),
              // V55: linhas ao vivo da varredura (o Security Lab mostra o que a máquina está fazendo)
              ...(typeof (b as any).log === "string" && (b as any).log.trim()
                ? { log: [...((r.job.meta?.log as any[]) ?? []), { at: new Date().toISOString(), text: String((b as any).log).slice(0, 300) }].slice(-60) }
                : {}),
              ...((b as any).seconds ? { seconds: Number((b as any).seconds) || null } : {}),
            },
          })
          .eq("id", r.job.id);
        // V35: a versão falhou, mas os pedidos anotados não se perdem (a Nexus avisa no chat)
        if (failed && r.job.kind === "build" && r.job.meta?.queued?.length) {
          const { startQueuedAdjust } = await import("@/lib/nexus/build-chat.server");
          await startQueuedAdjust(r.db, r.job.id).catch(() => undefined);
        }
        return json({ ok: true });
      },
      PUT: async ({ request }) => {
        const r = await load(request);
        if (r.error) return r.error;
        // resultado da varredura profunda (JSON) entra no relatório da auditoria
        if (r.job.kind === "sec_deep") {
          const res = (await request.json().catch(() => null)) as any;
          if (!res || !Array.isArray(res.findings)) return json({ error: "resultado inválido" }, 400);
          const { mergeDeepResults } = await import("@/lib/nexus/security-lab/deep");
          const { data: audit } = await r.db.from("nexus_security_audits").select("id, findings, summary").eq("id", r.job.meta?.audit_id).maybeSingle();
          if (audit) {
            const merged = mergeDeepResults(audit.findings ?? [], res);
            const { summarize } = await import("@/lib/nexus/security-lab/scan");
            await r.db
              .from("nexus_security_audits")
              .update({
                status: "concluido",
                finished_at: new Date().toISOString(),
                findings: merged.findings,
                summary: { ...(audit.summary ?? {}), ...summarize(merged.findings), ...merged.extra, deep: merged.deep },
              })
              .eq("id", audit.id);
            const { notifyApiJob } = await import("@/lib/nexus/api/keys.server");
            const { securityScore } = await import("@/lib/nexus/security-lab/group");
            await notifyApiJob(r.job, {
              status: "pronto",
              audit_id: audit.id,
              score: securityScore(merged.findings as any),
              counts: summarize(merged.findings),
              result: `/api/public/v1/security/audits/${audit.id}`,
              pdf: `/api/public/v1/security/audits/${audit.id}?format=pdf`,
            });
          }
          if (r.job.meta?.zip_path) await r.db.storage.from(BUCKET).remove([r.job.meta.zip_path]); // não guarda o código do cliente
          await r.db
            .from("mq_jobs")
            .update({ status: "succeeded", finished_at: new Date().toISOString(), meta: { ...r.job.meta, stage: "pronto" } })
            .eq("id", r.job.id);
          return json({ ok: true });
        }
        // arquivos da prévia (podem ser pequenos)
        if (r.job.kind === "build" && new URL(request.url).searchParams.get("part") === "site") {
          const rel = (new URL(request.url).searchParams.get("path") ?? "").replace(/^\/+/, "");
          if (!rel || rel.length > 300 || rel.split("/").some((x) => x === ".." || x === "")) return json({ error: "caminho inválido" }, 400);
          const body = new Uint8Array(await request.arrayBuffer());
          if (body.length > 15 * 1024 * 1024) return json({ error: "arquivo grande demais" }, 413);
          const { mimeOf } = await import("@/lib/nexus/preview");
          const up = await r.db.storage.from(BUCKET).upload(`builds/${r.job.id}/site/${rel}`, body, { contentType: mimeOf(rel), upsert: true });
          if (up.error) return json({ error: up.error.message }, 500);
          return json({ ok: true });
        }
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (bytes.length < 1000) return json({ error: "arquivo vazio" }, 400);
        if (bytes.length > MAX_BYTES) return json({ error: "arquivo grande demais" }, 413);
        // Gerador 3D do painel: o runner devolve o .glb; salvamos no mesh3d_models e fechamos o pedido.
        if (r.job.kind === "mesh3d") {
          const u = new URL(request.url);
          const engine = (u.searchParams.get("engine") || "trellis-2").slice(0, 40);
          const faces = Number(u.searchParams.get("faces")) || null;
          const m = r.job.meta ?? {};
          const modelPath = `models/${crypto.randomUUID()}/model.glb`;
          const up = await r.db.storage.from("mesh3d").upload(modelPath, bytes, { contentType: "model/gltf-binary", upsert: true });
          if (up.error) return json({ error: up.error.message }, 500);
          const { data: row, error: ie } = await r.db
            .from("mesh3d_models")
            .insert({
              user_id: r.job.created_by,
              name: m.name ?? "modelo",
              textured: false,
              engine,
              faces,
              settings: {
                ...(m.settings ?? {}),
                label: m.label ?? null,
                kind: m.kind ?? null,
                must: m.must ?? [],
                style: m.style ?? null,
                engine_path: m.enginePath && m.enginePath !== m.imagePath ? m.enginePath : null,
              },
              model_path: modelPath,
              image_path: m.imagePath ?? m.enginePath ?? null,
            })
            .select("id")
            .single();
          if (ie) return json({ error: ie.message }, 500);
          const started = r.job.started_at ? new Date(r.job.started_at).getTime() : Date.now();
          await r.db
            .from("mq_jobs")
            .update({
              status: "succeeded",
              finished_at: new Date().toISOString(),
              latency_ms: Math.min(2_000_000_000, Date.now() - started),
              meta: { ...m, stage: "pronto", model_id: row?.id, model_path: modelPath },
            })
            .eq("id", r.job.id);
          return json({ ok: true, id: row?.id });
        }
        // V59.8: arquivos do app Android (apk grátis; aab e artes da loja quando houver chave); o apk fecha o pedido
        if (r.job.kind === "app_android") {
          const part = new URL(request.url).searchParams.get("part") ?? "";
          if (!["apk", "aab", "loja"].includes(part)) return json({ error: "parte inválida" }, 400);
          const { assertFileKind } = await import("@/lib/nexus/file-validation");
          assertFileKind(bytes, ["zip"]); // apk, aab e o pacote da loja são todos ZIP por dentro
          const ext = part === "loja" ? "zip" : part;
          const file = `${String(r.job.meta?.name ?? "app").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app"}-v${r.job.meta?.version ?? 1}${part === "loja" ? "-play-store" : ""}.${ext}`;
          const path = `apps/${r.job.id}/${file}`;
          const up = await r.db.storage.from(BUCKET).upload(path, bytes, { contentType: part === "loja" ? "application/zip" : "application/vnd.android.package-archive", upsert: true });
          if (up.error) return json({ error: up.error.message }, 500);
          const signed = await r.db.storage.from(BUCKET).createSignedUrl(path, SIGNED_TTL, { download: file });
          const { data: fresh } = await r.db.from("mq_jobs").select("meta, started_at").eq("id", r.job.id).single();
          const files = { ...((fresh?.meta ?? r.job.meta)?.files ?? {}), [part]: signed.data?.signedUrl ?? null };
          const meta = { ...(fresh?.meta ?? r.job.meta), files };
          if (part !== "apk") { await r.db.from("mq_jobs").update({ meta }).eq("id", r.job.id); return json({ ok: true }); }
          const started = fresh?.started_at ? new Date(fresh.started_at).getTime() : Date.now();
          await r.db.from("mq_jobs").update({ status: "succeeded", output_url: files.apk, output_mime: "application/vnd.android.package-archive", finished_at: new Date().toISOString(), latency_ms: Math.min(2_000_000_000, Date.now() - started), meta: { ...meta, stage: "pronto" } }).eq("id", r.job.id);
          if (meta.conversation_id) {
            const lines = [`O app Android de **${meta.name}** está pronto.`, `- [Baixar o APK](${files.apk}) — instale no celular (Android pede para permitir "instalar de fontes desconhecidas" na primeira vez).`];
            if (files.aab) lines.push(`- [AAB para a Play Store](${files.aab}) — já assinado com a sua chave; é o arquivo que você sobe no Play Console.`);
            if (files.loja) lines.push(`- [Artes e textos da loja](${files.loja}) — ícone 512, imagem de destaque, prints e política de privacidade (revise antes de publicar).`);
            if (!files.aab) lines.push("Para a Play Store: quando criar a conta de desenvolvedor (taxa do Google, paga por você lá), coloque a chave de assinatura nos Secrets e me peça o app de novo que sai o AAB.");
            await r.db.from("nexus_messages").insert({ conversation_id: meta.conversation_id, role: "assistant", content: lines.join("\n"), meta: { tool: "project", phase: "info", app: files } });
          }
          return json({ ok: true });
        }
        if (r.job.kind === "build") {
          const part = new URL(request.url).searchParams.get("part");
          const { data: fresh } = await r.db.from("mq_jobs").select("meta, started_at").eq("id", r.job.id).single();
          const meta = { ...(fresh?.meta ?? r.job.meta) };
          if (part && /^shot-(desktop|celular)$/.test(part)) {
            const { assertFileKind } = await import("@/lib/nexus/file-validation");
            assertFileKind(bytes, ["png"]);
            const shotPath = `builds/${r.job.id}/${part}.png`;
            const up = await r.db.storage.from(BUCKET).upload(shotPath, bytes, { contentType: "image/png", upsert: true });
            if (up.error) return json({ error: up.error.message }, 500);
            const signed = await r.db.storage.from(BUCKET).createSignedUrl(shotPath, SIGNED_TTL);
            meta.shots = { ...(meta.shots ?? {}), [part.slice(5)]: signed.data?.signedUrl ?? null };
            await r.db.from("mq_jobs").update({ meta }).eq("id", r.job.id);
            return json({ ok: true });
          }
          if (part) return json({ error: "parte inválida" }, 400);
          const zipPath = `builds/${r.job.id}.zip`;
          const { assertFileKind } = await import("@/lib/nexus/file-validation");
          assertFileKind(bytes, ["zip"]);
          const up = await r.db.storage.from(BUCKET).upload(zipPath, bytes, { contentType: "application/zip", upsert: true });
          if (up.error) return json({ error: up.error.message }, 500);
          const signed = await r.db.storage.from(BUCKET).createSignedUrl(zipPath, SIGNED_TTL);
          const started = fresh?.started_at ? new Date(fresh.started_at).getTime() : Date.now();
          const buildOk = request.headers.get("x-build-ok") === "1";
          let buildError = "";
          try { buildError = decodeURIComponent(request.headers.get("x-build-error") ?? ""); } catch { /* usa a mensagem padrão */ }
          const { buildDeliveryState } = await import("@/lib/nexus/build-delivery");
          const delivery = buildDeliveryState(buildOk, buildError);
          await r.db
            .from("mq_jobs")
            .update({
              status: delivery.status,
              error: delivery.error,
              output_url: signed.data?.signedUrl ?? null,
              output_mime: "application/zip",
              finished_at: new Date().toISOString(),
              latency_ms: Math.min(2_000_000_000, Date.now() - started),
              meta: { ...meta, stage: delivery.stage, zip_path: zipPath, build_ok: buildOk },
            })
            .eq("id", r.job.id);
          // V49: ajuste pronto passa a aparecer no endereço fixo da prévia do projeto
          if (delivery.status === "succeeded" && meta.root_id && meta.preview_ok) {
            const { data: root } = await r.db.from("mq_jobs").select("meta").eq("id", meta.root_id).maybeSingle();
            if (root) await r.db.from("mq_jobs").update({ meta: { ...root.meta, current_id: r.job.id } }).eq("id", meta.root_id);
          }
          // V35: pedidos feitos no chat durante a construção viram o próximo ajuste
          try {
            const { startQueuedAdjust } = await import("@/lib/nexus/build-chat.server");
            await startQueuedAdjust(r.db, r.job.id);
          } catch (e) {
            console.error("ajuste anotado:", e);
          }
          const { notifyApiJob } = await import("@/lib/nexus/api/keys.server");
          await notifyApiJob({ ...r.job, meta }, {
            status: delivery.stage,
            zip_url: signed.data?.signedUrl ?? null,
            build_ok: buildOk,
            screenshots: meta.shots ?? {},
            security: meta.audit_summary ?? null,
            result: `/api/public/v1/projects/${r.job.id}`,
          });
          return json({ ok: true });
        }
        const prep = r.job.kind === "voice_prep";
        const voice = r.job.kind === "voice_gh";
        const { assertFileKind } = await import("@/lib/nexus/file-validation");
        assertFileKind(bytes, [prep ? "wav" : voice ? "mp3" : "mp4"]);
        const mime = prep ? "audio/wav" : voice ? "audio/mpeg" : "video/mp4";
        const path = prep
          ? `voices/clean/${r.job.meta?.voice_id}-${Date.now()}.wav`
          : `${voice ? "voice" : "film"}/${new Date().toISOString().slice(0, 10)}/${r.job.id}.${voice ? "mp3" : "mp4"}`;
        const up = await r.db.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
        if (up.error) return json({ error: up.error.message }, 500);
        const signed = await r.db.storage.from(BUCKET).createSignedUrl(path, prep ? 300 : SIGNED_TTL);
        const started = r.job.started_at ? new Date(r.job.started_at).getTime() : Date.now();
        await r.db
          .from("mq_jobs")
          .update({
            status: "succeeded",
            output_url: signed.data?.signedUrl ?? null,
            output_mime: mime,
            finished_at: new Date().toISOString(),
            latency_ms: Math.min(2_000_000_000, Date.now() - started),
            meta: { ...r.job.meta, stage: "pronto", path, ...(prep ? { cleaned: true } : {}) },
          })
          .eq("id", r.job.id);
        // amostra limpa passa a ser a da voz (a original fica guardada no pedido)
        if (prep && r.job.meta?.voice_id)
          await r.db.from("mq_voices").update({ sample_url: `storage://${BUCKET}/${path}` }).eq("id", r.job.meta.voice_id);
        if (r.job.meta?.api?.callback_url) {
          const { notifyApiJob } = await import("@/lib/nexus/api/keys.server");
          await notifyApiJob(r.job, { status: "pronto", url: signed.data?.signedUrl ?? null, mime });
        }
        // pedido do app (n8n): entrega direto, sem aviso no meio
        if (voice && r.job.meta?.callback_url) {
          const { deliverCallback } = await import("@/lib/nexus/gh-jobs.server");
          await deliverCallback(r.job.meta.callback_url, {
            id: r.job.id,
            status: "succeeded",
            audio_url: signed.data?.signedUrl,
            mime,
            voice_id: r.job.meta?.voice_id,
            text: r.job.prompt,
          });
        }
        return json({ ok: true });
      },
    },
  },
});
