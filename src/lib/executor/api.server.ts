// Nexus Executor — lógica de servidor (server-only).
// Cria/gerencia tarefas, valida multiempresa e despacha para o navegador gerenciado.
import { interpretDate } from "./date";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { buildPlan, requiredCustomerFields } from "./planner";
import { CreateTaskInput, normalizePhone } from "./validation";
import { TERMINAL_STATUSES, type ExecutorStatus, type TaskContext } from "./types";

const SHOTS_BUCKET = "executor-shots";
export const MAX_CONCURRENCY_DEFAULT = 3;
const MAX_TASK_ATTEMPTS = 3;

export function runnerConfig() {
  return {
    url: (process.env.NEXUS_RUNNER_URL || "").replace(/\/+$/, ""),
    token: process.env.NEXUS_RUNNER_TOKEN || "",
  };
}

export function apiKeyOk(request: Request) {
  // O Executor faz parte do Nexus Gateway.
  // NEXUS_GATEWAY_TOKEN é a credencial principal.
  // EXECUTOR_API_KEY permanece como fallback para compatibilidade.
  const gatewayToken = process.env.NEXUS_GATEWAY_TOKEN?.trim() || "";
  const executorToken = process.env.EXECUTOR_API_KEY?.trim() || "";

  const auth = request.headers.get("authorization") || "";
  const bearer = auth.replace(/^Bearer\s+/i, "").trim();
  const header = request.headers.get("x-api-key")?.trim() || "";

  if (!gatewayToken && !executorToken) return false;

  return (
    (gatewayToken && (bearer === gatewayToken || header === gatewayToken)) ||
    (executorToken && (bearer === executorToken || header === executorToken))
  );
}

export function runnerAuthOk(request: Request) {
  const { token } = runnerConfig();
  if (!token) return false;
  const auth = request.headers.get("authorization") || "";
  return auth === `Bearer ${token}`;
}

export async function log(taskId: string, level: string, message: string, action?: string | null, metadata?: unknown) {
  await supabaseAdmin.from("executor_logs").insert({
    task_id: taskId,
    level,
    message: message.slice(0, 4000),
    action: action ?? null,
    metadata: (metadata ?? null) as never,
  });
}

/** Empresa habilitada + site cadastrado e habilitado. URL nunca vem do cliente. */
export async function resolveTarget(input: CreateTaskInput) {
  const identifier = input.company_id.trim();

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(identifier);

  // O Executor aceita a empresa enviada pelo chamador.
  // Se já existir, reutiliza. Se for a primeira chamada, registra.
  let companyQuery = supabaseAdmin
    .from("executor_companies")
    .select("id, name, slug, enabled, max_concurrent_browsers, callback_url");

  companyQuery = isUuid
    ? companyQuery.eq("id", identifier)
    : companyQuery.eq("slug", identifier);

  let { data: matches, error: cErr } = await companyQuery.limit(2);

  if (cErr) throw new Error(cErr.message);

  // Primeira chamada: registra a empresa usando o identificador recebido.
  if (!matches?.length) {
    const companyId = isUuid ? identifier : crypto.randomUUID();
    const slug = isUuid
      ? `company-${identifier.slice(0, 8)}`
      : identifier.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || `company-${companyId.slice(0, 8)}`;

    const { data: createdCompany, error: createCompanyError } = await supabaseAdmin
      .from("executor_companies")
      .insert({
        id: companyId,
        name: identifier,
        slug,
        enabled: true,
        max_concurrent_browsers: MAX_CONCURRENCY_DEFAULT,
      })
      .select("id, name, slug, enabled, max_concurrent_browsers, callback_url")
      .single();

    if (createCompanyError) {
      // Outra chamada pode ter registrado a mesma empresa simultaneamente.
      // Nesse caso, reutiliza o registro existente.
      const { data: existingCompany, error: existingCompanyError } = await supabaseAdmin
        .from("executor_companies")
        .select("id, name, slug, enabled, max_concurrent_browsers, callback_url")
        .eq("id", companyId)
        .maybeSingle();

      if (existingCompanyError) throw new Error(existingCompanyError.message);
      if (!existingCompany) throw new Error(createCompanyError.message);

      matches = [existingCompany];
    } else {
      matches = [createdCompany];
    }
  }

  if (matches.length > 1) {
    throw new Error("company_ambiguous: use o UUID da empresa");
  }

  const company = matches[0];

  if (!company.enabled) throw new Error("company_disabled");

  // O site pertence à empresa desta chamada.
  // Se já existir, reutiliza. Se não existir, registra.
  let websiteQuery = supabaseAdmin
    .from("executor_websites")
    .select("id, url, label, hints, enabled, company_id")
    .eq("company_id", company.id);

  if (input.website_id) {
    websiteQuery = websiteQuery.eq("id", input.website_id);
  }

  const { data: sites, error: wErr } = await websiteQuery
    .order("created_at", { ascending: true })
    .limit(1);

  if (wErr) throw new Error(wErr.message);

  let website = sites?.[0];

  if (!website) {
    if (!input.website_id) throw new Error("website_not_found");

    const websiteUrl =
      input.website_url?.trim() || "";

    if (!websiteUrl) throw new Error("website_url_required");

    const { data: createdWebsite, error: createWebsiteError } = await supabaseAdmin
      .from("executor_websites")
      .insert({
        id: input.website_id,
        company_id: company.id,
        url: websiteUrl,
        label: websiteUrl,
        enabled: true,
        hints: {},
      })
      .select("id, url, label, hints, enabled, company_id")
      .single();

    if (createWebsiteError) throw new Error(createWebsiteError.message);

    website = createdWebsite;
  }

  return { company, website };
}

/** Identificadores válidos para configurar o nó do n8n. */
export async function listCompanyDirectory() {
  const { data, error } = await supabaseAdmin
    .from("executor_companies")
    .select("id, name, slug, enabled")
    .eq("enabled", true)
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createTask(input: CreateTaskInput) {
  // Normaliza a data uma única vez (pt-BR, fuso local); o banco recebe só ISO,
  // evitando que o Postgres interprete "12/10/2026" como mês/dia.
  if (input.date) {
    const parsed = interpretDate(input.date);
    if (parsed.interpretationStatus !== "valid") {
      throw new Error(`date_${parsed.interpretationStatus}:${parsed.reason ?? ""}:${parsed.originalDateText}`);
    }
    input = { ...input, date: parsed.normalizedDate };
  }
  const { company, website } = await resolveTarget(input);

  const customer = {
    ...input.customer,
    // Idioma da chamada persiste com a tarefa (resposta HTTP e callback usam o mesmo).
    ...(input.language ? { _language: input.language } : {}),
    ...(input.customer?.phone ? { phone: normalizePhone(input.customer.phone) } : {}),
  };

  const missing = requiredCustomerFields(input.action).filter((f) => !customer[f as keyof typeof customer]);

  const ctx: TaskContext = {
    action: input.action,
    url: website.url,
    service: input.service ?? null,
    date: input.date ?? null,
    time: input.time ?? null,
    customer,
    instructions: input.instructions ?? null,
    hints: (website.hints as Record<string, unknown>) ?? {},
  };
  const plan = buildPlan(ctx);

  const status: ExecutorStatus = missing.length ? "needs_customer" : "queued";

  const { data: task, error } = await supabaseAdmin
    .from("executor_tasks")
    .insert({
      company_id: company.id,
      website_id: website.id,
      action: input.action,
      url: website.url,
      service: input.service ?? null,
      requested_date: input.date ?? null,
      requested_time: input.time ?? null,
      customer_data: customer as never,
      instructions: input.instructions ?? null,
      callback_url: input.callback_url ?? company.callback_url ?? null,
      conversation_id: input.conversation_id ?? null,
      plan: plan as never,
      status,
      evidence: missing.length ? ({ missingFields: missing } as never) : null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  await log(task.id, "info", missing.length
    ? `Tarefa criada aguardando dados do cliente: ${missing.join(", ")}`
    : `Tarefa criada (${input.action}) para ${website.label}`, "create");

  if (status === "queued") await tryDispatch(task.id);
  return task;
}

/** Conta tarefas ativas da empresa (limite de navegadores simultâneos). */
async function activeCount(companyId: string) {
  // Tarefas presas há mais de 10 min (execução interrompida) não podem travar a fila.
  await supabaseAdmin
    .from("executor_tasks")
    .update({ status: "failed", current_action: "execução interrompida", error: "execution_interrupted", completed_at: new Date().toISOString() })
    .eq("company_id", companyId)
    .in("status", ["starting", "running", "waiting"])
    .lt("started_at", new Date(Date.now() - 10 * 60_000).toISOString());
  const { count } = await supabaseAdmin
    .from("executor_tasks")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .in("status", ["starting", "running", "waiting"]);
  return count ?? 0;
}

/** Executa somente ações HTTP não interativas no motor interno do Nexus. */
export async function runInternal(taskId: string) {
  const { data: task } = await supabaseAdmin.from("executor_tasks").select("*").eq("id", taskId).maybeSingle();
  if (!task) throw new Error("task_not_found");
  await supabaseAdmin
    .from("executor_tasks")
    .update({
      status: "running",
      started_at: new Date().toISOString(),
      attempts: (task.attempts ?? 0) + 1,
      current_action: "executor interno: abrindo site",
    })
    .eq("id", taskId);
  await log(taskId, "info", "Executando no motor interno do Nexus", "engine");
  try {
    const { data: site } = task.website_id
      ? await supabaseAdmin.from("executor_websites").select("hints").eq("id", task.website_id).maybeSingle()
      : { data: null };
    if (["book", "availability", "reschedule", "cancel"].includes(String(task.action))) {
      throw new Error("runner_browser_required");
    }

    const { runInternalTask } = await import("./engine.server");
    const outcome = await runInternalTask({
      id: task.id,
      action: task.action as never,
      url: task.url,
      service: task.service,
      date: task.requested_date as string | null,
      time: task.requested_time as string | null,
      customer: (task.customer_data ?? {}) as Record<string, unknown>,
      instructions: task.instructions,
      hints: (site?.hints ?? {}) as Record<string, unknown>,
      plan: (task.plan ?? []) as never,
    });
    await applyCallback(taskId, {
      status: outcome.status,
      current_action: outcome.current_action,
      current_url: (outcome.evidence?.responseUrl as string) ?? (outcome.evidence?.url as string) ?? null,
      evidence: outcome.evidence,
      result: outcome.result ?? null,
      error: outcome.error ?? null,
    });
    return { dispatched: true, engine: "internal", status: outcome.status };
  } catch (e) {
    const msg = String((e as Error).message || e).slice(0, 500);
    await applyCallback(taskId, { status: "failed", current_action: "erro no motor interno", error: msg });
    return { dispatched: true, engine: "internal", status: "failed" as const };
  }
}

/**
 * Despacha tarefas interativas exclusivamente ao runner Chromium existente.
 * O motor interno permanece apenas para ações HTTP não interativas.
 */
export async function tryDispatch(taskId: string) {
  const { data: task } = await supabaseAdmin.from("executor_tasks").select("*").eq("id", taskId).maybeSingle();
  if (!task || task.status !== "queued") return { dispatched: false, reason: "not_queued" };

  const { data: company } = await supabaseAdmin
    .from("executor_companies")
    .select("max_concurrent_browsers")
    .eq("id", task.company_id)
    .maybeSingle();
  const limit = company?.max_concurrent_browsers ?? MAX_CONCURRENCY_DEFAULT;
  if ((await activeCount(task.company_id)) >= limit) {
    await log(taskId, "info", `Aguardando vaga na fila (limite ${limit} execuções)`, "queue");
    return { dispatched: false, reason: "concurrency_limit" };
  }

  const requiresBrowser = ["book", "availability", "reschedule", "cancel"].includes(String(task.action));
  const plan = Array.isArray(task.plan) ? task.plan : [];
  if (requiresBrowser) {
    await supabaseAdmin.from("executor_tasks").update({
      status: "starting",
      started_at: new Date().toISOString(),
      attempts: (task.attempts ?? 0) + 1,
      current_action: "iniciando Runner externo",
      error: null,
    }).eq("id", taskId);
    try {
      const { executeExternalTask } = await import("./external-runner.server");
      await executeExternalTask(task);
      return { dispatched: true, engine: "nexus-external-chromium" };
    } catch (e) {
      const error = String((e as Error).message || e).slice(0, 1000);
      await applyCallback(taskId, {
        status: "failed",
        current_action: "falha no Runner externo",
        evidence: { engine: "nexus-external-chromium", stepsCompleted: 0, stepsTotal: plan.length, failedStep: null, error },
        error,
      });
      return { dispatched: false, reason: error };
    }
  }
  return await runInternal(taskId);
}


/** Runner busca a próxima tarefa disponível respeitando o limite por empresa. */
export async function claimNext(limitTasks = 1) {
  const { data: queued } = await supabaseAdmin
    .from("executor_tasks")
    .select("*")
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(20);
  const claimed: unknown[] = [];
  for (const task of queued ?? []) {
    if (claimed.length >= limitTasks) break;
    const { data: company } = await supabaseAdmin
      .from("executor_companies")
      .select("max_concurrent_browsers, enabled")
      .eq("id", task.company_id)
      .maybeSingle();
    if (!company?.enabled) continue;
    if ((await activeCount(task.company_id)) >= (company.max_concurrent_browsers ?? MAX_CONCURRENCY_DEFAULT)) continue;
    const { data: upd } = await supabaseAdmin
      .from("executor_tasks")
      .update({ status: "starting", started_at: new Date().toISOString(), attempts: (task.attempts ?? 0) + 1 })
      .eq("id", task.id)
      .eq("status", "queued")
      .select("*")
      .maybeSingle();
    if (upd) {
      claimed.push(upd);
      await log(task.id, "info", "Tarefa reivindicada pelo runner", "claim");
    }
  }
  return claimed;
}

export async function applyCallback(taskId: string, patch: Record<string, unknown>) {
  const update: Record<string, unknown> = {};
  for (const k of ["current_action", "current_url", "live_url", "browser_session_id", "evidence", "result", "error"]) {
    if (patch[k] !== undefined) update[k] = patch[k];
  }
  const status = patch.status as ExecutorStatus | undefined;
  if (status) {
    update.status = status;
    if (status === "running" && !update.started_at) update.started_at = new Date().toISOString();
    if (TERMINAL_STATUSES.includes(status)) update.completed_at = new Date().toISOString();
  }
  const { data, error } = await supabaseAdmin
    .from("executor_tasks")
    .update(update as never)
    .eq("id", taskId)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("task_not_found");

  if (status) await log(taskId, status === "failed" ? "error" : "info", `Status: ${status}`, "status", patch.evidence ?? null);

  if (status && TERMINAL_STATUSES.includes(status)) {
    const { logActivity } = await import("@/lib/nexus/activity-log.server");
    await logActivity(supabaseAdmin, {
      queue: "executor",
      caller: data.conversation_id ? `n8n:${data.conversation_id}` : "executor",
      provider: "executor",
      model: `${data.action}${data.service ? ` · ${data.service}` : ""}`,
      success: status === "completed",
      latencyMs: data.started_at ? Date.now() - new Date(data.started_at).getTime() : 0,
      status,
      error: data.error ?? null,
    });
    await notifyCustomerCallback(data);
    // libera a fila da empresa
    const { data: next } = await supabaseAdmin
      .from("executor_tasks")
      .select("id")
      .eq("company_id", data.company_id)
      .eq("status", "queued")
      .order("created_at", { ascending: true })
      .limit(1);
    if (next?.[0]) await tryDispatch(next[0].id);
  }
  return data;
}

async function notifyCustomerCallback(task: { customer_data?: unknown; requested_date?: string | null; requested_time?: string | null; instructions?: string | null; service?: string | null; id: string; callback_url: string | null; status: string; action: string; evidence: unknown; result: unknown; company_id: string; conversation_id: string | null }) {
  if (!task.callback_url) return;
  const { detectLanguage, normalizeLanguage, taskMessage } = await import("@/lib/nexus/language");
  const lang = normalizeLanguage((task.customer_data as Record<string, unknown> | null)?._language)
    ?? detectLanguage([task.instructions, task.service].filter(Boolean).join(" "));
  const payload = JSON.stringify({
    task_id: task.id,
    language: lang,
    message: taskMessage(task.status, lang, task.requested_date, task.requested_time),
    company_id: task.company_id,
    conversation_id: task.conversation_id,
    action: task.action,
    status: task.status,
    evidence: task.evidence,
    result: task.result,
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(task.callback_url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (response.ok) {
        await log(task.id, "info", `Callback do n8n confirmado: HTTP ${response.status}`, "callback");
        return;
      }
      if (response.status !== 429 && response.status < 500) {
        await log(task.id, "warn", `Callback do n8n recusado: HTTP ${response.status}`, "callback");
        return;
      }
      if (attempt === 2) {
        await log(task.id, "warn", `Callback do n8n falhou após 3 tentativas: HTTP ${response.status}`, "callback");
        return;
      }
    } catch (e) {
      if (attempt === 2) {
        await log(task.id, "warn", `Callback do n8n falhou após 3 tentativas: ${String((e as Error).message)}`, "callback");
        return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000 * 2 ** attempt));
  }
}

export async function saveScreenshotBytes(taskId: string, label: string | null, bytes: Uint8Array, contentType = "image/png") {
  if (bytes.length > 15 * 1024 * 1024) throw new Error("screenshot_too_large");
  const { assertFileKind } = await import("@/lib/nexus/file-validation");
  const kind = assertFileKind(bytes, ["png", "jpeg"]);
  contentType = kind === "jpeg" ? "image/jpeg" : "image/png";
  const ext = kind === "jpeg" ? "jpg" : "png";
  const path = `${taskId}/${Date.now()}-${(label || "shot").replace(/[^a-z0-9_-]/gi, "")}.${ext}`;
  const up = await supabaseAdmin.storage.from(SHOTS_BUCKET).upload(path, bytes, { contentType, upsert: false });
  if (up.error) throw new Error(up.error.message);
  const { error } = await supabaseAdmin.from("executor_screenshots").insert({ task_id: taskId, label, storage_path: path });
  if (error) throw new Error(error.message);
  return { storage_path: path };
}

export async function saveScreenshot(taskId: string, label: string | null, base64: string) {
  const clean = base64.replace(/^data:[^,]+,/, "");
  const bytes = Uint8Array.from(atob(clean), (c) => c.charCodeAt(0));
  return await saveScreenshotBytes(taskId, label, bytes);
}


export async function signedScreenshotUrl(path: string, expires = 3600) {
  const { data, error } = await supabaseAdmin.storage.from(SHOTS_BUCKET).createSignedUrl(path, expires);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export async function getTaskDetail(taskId: string) {
  const { data: task, error } = await supabaseAdmin.from("executor_tasks").select("*").eq("id", taskId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!task) return null;
  const [{ data: logs }, { data: shots }] = await Promise.all([
    supabaseAdmin.from("executor_logs").select("*").eq("task_id", taskId).order("created_at", { ascending: true }).limit(500),
    supabaseAdmin.from("executor_screenshots").select("*").eq("task_id", taskId).order("created_at", { ascending: true }).limit(50),
  ]);
  const screenshots = await Promise.all(
    (shots ?? []).map(async (s) => ({ ...s, url: await signedScreenshotUrl(s.storage_path).catch(() => null) })),
  );
  return { task, logs: logs ?? [], screenshots };
}

export async function cancelTask(taskId: string) {
  const { data: task } = await supabaseAdmin.from("executor_tasks").select("*").eq("id", taskId).maybeSingle();
  if (!task) throw new Error("task_not_found");
  if (TERMINAL_STATUSES.includes(task.status as ExecutorStatus)) return task;
  const { url, token } = runnerConfig();
  if (url) {
    await fetch(`${url}/executor/tasks/${taskId}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => null);
  }
  return await applyCallback(taskId, { status: "cancelled", current_action: "cancelado pelo operador" });
}

export async function retryTask(taskId: string) {
  const { data: task } = await supabaseAdmin.from("executor_tasks").select("*").eq("id", taskId).maybeSingle();
  if (!task) throw new Error("task_not_found");
  if ((task.attempts ?? 0) >= MAX_TASK_ATTEMPTS) {
    await log(taskId, "warn", `Limite de ${MAX_TASK_ATTEMPTS} tentativas atingido`, "retry");
    throw new Error("retry_limit_reached");
  }
  const { data: upd, error } = await supabaseAdmin
    .from("executor_tasks")
    .update({ status: "queued", error: null, completed_at: null, current_action: null })
    .eq("id", taskId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  await log(taskId, "info", "Tarefa recolocada na fila", "retry");
  await tryDispatch(taskId);
  return upd;
}

export async function listTasks(params: { company_id?: string; status?: string; limit?: number }) {
  let q = supabaseAdmin.from("executor_tasks").select("*").order("created_at", { ascending: false }).limit(Math.min(params.limit ?? 50, 200));
  if (params.company_id) q = q.eq("company_id", params.company_id);
  if (params.status) q = q.in("status", params.status.split(","));
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function runnerHealth() {
  const { externalRunnerHealth, externalRunnerUrl } = await import("@/lib/browser/external-runner.server");
  try {
    const health = await externalRunnerHealth();
    const online = health.ok === true && health.chromiumBinaryOk !== false && health.batchActions === true;
    return {
      configured: true,
      online,
      mode: "nexus-external-chromium" as const,
      lastSeenAt: online ? new Date().toISOString() : null,
      version: { browser: health.browser ?? "chromium", chromiumVersion: health.chromiumVersion ?? null, batchActions: health.batchActions === true, vnc: health.vnc === true },
      endpoint: externalRunnerUrl(),
    };
  } catch (error) {
    return {
      configured: true,
      online: false,
      mode: "nexus-external-chromium" as const,
      lastSeenAt: null,
      version: null,
      endpoint: externalRunnerUrl(),
      error: String((error as Error).message || error).slice(0, 500),
    };
  }
}
