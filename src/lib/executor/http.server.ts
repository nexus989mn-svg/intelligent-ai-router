// Nexus Executor — handler HTTP compartilhado por /api/executor/* e /api/public/executor/*.
import {
  apiKeyOk, applyCallback, cancelTask, claimNext, createTask, getTaskDetail,
  listCompanyDirectory, listTasks, log, retryTask, runnerAuthOk, runnerHealth, saveScreenshot,
} from "./api.server";
import { TERMINAL_STATUSES } from "./types";
import { CallbackSchema, CreateTaskSchema, LogSchema, ScreenshotSchema } from "./validation";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key",
};

import { resolveCallLanguage, taskMessage, type CallLanguage } from "@/lib/nexus/language";

/** Idioma de quem chamou: campo language/lang/locale ou texto enviado (instruções, serviço). */
function taskLanguage(task: { instructions?: string | null; service?: string | null }, raw: Record<string, unknown> = {}): CallLanguage {
  return resolveCallLanguage(raw, [raw.message, raw.text, raw.instructions ?? task.instructions, raw.service ?? task.service]);
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS },
  });
}

async function body(request: Request) {
  return (await request.json().catch(() => ({}))) as Record<string, unknown>;
}

function normalizeCreateTask(raw: Record<string, unknown>) {
  const company = raw.company_id ?? raw.companyId ?? raw.company_slug ?? raw.companySlug ?? raw.tenant_id ?? raw.tenantId;
  const website = raw.website_id ?? raw.websiteId;
  const callback = raw.callback_url ?? raw.callbackUrl;
  const conversation = raw.conversation_id ?? raw.conversationId;
  return {
    ...raw,
    company_id: company,
    website_id: website,
    callback_url: callback,
    conversation_id: conversation,
  };
}

/** splat: "tasks", "tasks/<id>", "tasks/<id>/cancel", "claim", "health" ... */
export async function handleExecutorRequest(request: Request, splat: string) {
  const parts = (splat || "").split("/").filter(Boolean);
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const client = apiKeyOk(request);
  const runner = runnerAuthOk(request);
  if (!client && !runner) return json({ error: "unauthorized" }, 401);

  try {
    // GET /health
    if (parts[0] === "health" && method === "GET") {
      return json({ ok: true, runner: await runnerHealth() });
    }

    // GET /companies — diretório autenticado para configurar o company_id no n8n.
    if (parts[0] === "companies" && method === "GET") {
      if (!client) return json({ error: "client_key_required" }, 403);
      return json({ companies: await listCompanyDirectory() });
    }

    // POST /heartbeat — confirma que o Runner de navegador está conectado.
    if (parts[0] === "heartbeat" && method === "POST") {
      if (!runner) return json({ error: "runner_token_required" }, 403);
      const heartbeat = await body(request);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin.from("settings").upsert({
        key: "executor_runner_heartbeat",
        value: heartbeat as never,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }

    // POST /claim  (runner pull)
    if (parts[0] === "claim" && method === "POST") {
      if (!runner) return json({ error: "runner_token_required" }, 403);
      const b = await body(request);
      const tasks = await claimNext(Math.min(Number(b.limit ?? 1) || 1, 3));
      return json({ tasks });
    }

    if (parts[0] !== "tasks") return json({ error: "not_found" }, 404);

    // POST /tasks
    if (parts.length === 1 && method === "POST") {
      const raw = await body(request);
      const parsed = CreateTaskSchema.safeParse(normalizeCreateTask(raw));
      if (!parsed.success) return json({ error: "invalid_input", details: parsed.error.flatten() }, 400);
      const callLanguage = taskLanguage({ instructions: parsed.data.instructions, service: parsed.data.service }, raw);
      const task = await createTask({ ...parsed.data, language: callLanguage });
      // Padrão: devolve o resultado final na própria resposta da chamada do n8n.
      if (raw.async === true || raw.wait === false) { const lang = callLanguage; return json({ task_id: task.id, status: task.status, language: lang, message: taskMessage(task.status, lang, task.requested_date, task.requested_time), task }, 201); }
      const deadline = Date.now() + Math.min(600, Math.max(15, Number(raw.timeout_seconds ?? 300))) * 1000;
      const STOP = [...TERMINAL_STATUSES, "needs_customer", "needs_intervention", "needs_confirmation"] as string[];
      let detail = await getTaskDetail(task.id);
      while (detail && !STOP.includes(detail.task.status) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        detail = await getTaskDetail(task.id);
      }
      const final = detail?.task ?? task;
      const finished = STOP.includes(final.status);
      const lang = callLanguage;
      return json({
        task_id: final.id,
        language: lang,
        message: taskMessage(final.status, lang, final.requested_date as string | null, final.requested_time as string | null),
        status: final.status,
        finished,
        company_id: final.company_id,
        conversation_id: final.conversation_id,
        action: final.action,
        result: final.result,
        evidence: final.evidence,
        error: final.error,
        screenshots: (detail?.screenshots ?? []).map((shot: any) => shot.url).filter(Boolean),
        task: final,
      }, finished ? 200 : 202);
    }

    // GET /tasks
    if (parts.length === 1 && method === "GET") {
      const u = new URL(request.url);
      const tasks = await listTasks({
        company_id: u.searchParams.get("company_id") ?? undefined,
        status: u.searchParams.get("status") ?? undefined,
        limit: Number(u.searchParams.get("limit") ?? 50),
      });
      return json({ tasks });
    }

    const id = parts[1];
    if (!id) return json({ error: "not_found" }, 404);

    // GET /tasks/:id
    if (parts.length === 2 && method === "GET") {
      const detail = await getTaskDetail(id);
      if (!detail) return json({ error: "task_not_found" }, 404);
      return json(detail);
    }

    const op = parts[2];

    if (method === "POST" && op === "cancel") return json({ task: await cancelTask(id) });
    if (method === "POST" && op === "retry") return json({ task: await retryTask(id) });

    if (method === "POST" && op === "callback") {
      if (!runner) return json({ error: "runner_token_required" }, 403);
      const parsed = CallbackSchema.safeParse(await body(request));
      if (!parsed.success) return json({ error: "invalid_input", details: parsed.error.flatten() }, 400);
      return json({ task: await applyCallback(id, parsed.data as Record<string, unknown>) });
    }

    if (method === "POST" && op === "logs") {
      if (!runner) return json({ error: "runner_token_required" }, 403);
      const parsed = LogSchema.safeParse(await body(request));
      if (!parsed.success) return json({ error: "invalid_input", details: parsed.error.flatten() }, 400);
      await log(id, parsed.data.level, parsed.data.message, parsed.data.action ?? null, parsed.data.metadata ?? null);
      return json({ ok: true });
    }

    if (method === "POST" && op === "screenshot") {
      if (!runner) return json({ error: "runner_token_required" }, 403);
      const parsed = ScreenshotSchema.safeParse(await body(request));
      if (!parsed.success) return json({ error: "invalid_input", details: parsed.error.flatten() }, 400);
      return json(await saveScreenshot(id, parsed.data.label ?? null, parsed.data.data_base64), 201);
    }

    return json({ error: "not_found" }, 404);
  } catch (e) {
    const msg = String((e as Error).message || e);
    const status = /^date_(invalid|ambiguous)/.test(msg) ? 422 : /not_found/.test(msg) ? 404 : /disabled/.test(msg) ? 403 : 500;
    return json({ error: msg }, status);
  }
}
