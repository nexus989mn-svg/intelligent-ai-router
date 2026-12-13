// Nexus Executor — server functions usadas pela aba Executor (painel autenticado).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ensureExecutorAdmin(context: any) {
  const { requireAdmin } = await import("@/lib/nexus/security.server");
  await requireAdmin(context);
}
import { CreateTaskSchema } from "./validation";
import { z } from "zod";

const IdSchema = z.object({ id: z.string().uuid() });

export const listExecutorCompanies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureExecutorAdmin(context);
    const { data, error } = await context.supabase
      .from("executor_companies")
      .select("id, name, enabled, max_concurrent_browsers, callback_url, created_at")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listExecutorWebsites = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureExecutorAdmin(context);
    const { data, error } = await context.supabase
      .from("executor_websites")
      .select("id, company_id, url, label, enabled, hints, created_at")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listExecutorTasks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        status: z.string().optional(),
        company_id: z.string().uuid().optional(),
        limit: z.number().optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    await ensureExecutorAdmin(context);
    let q = context.supabase
      .from("executor_tasks")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(Math.min(data.limit ?? 60, 200));
    if (data.company_id) q = q.eq("company_id", data.company_id);
    if (data.status) q = q.in("status", data.status.split(","));
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const getExecutorTask = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => IdSchema.parse(d))
  .handler(async ({ data, context }) => {
    await ensureExecutorAdmin(context);
    const { data: task, error } = await context.supabase
      .from("executor_tasks")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!task) throw new Error("task_not_found");
    const [{ data: logs }, { data: shots }] = await Promise.all([
      context.supabase
        .from("executor_logs")
        .select("*")
        .eq("task_id", data.id)
        .order("created_at", { ascending: true })
        .limit(400),
      context.supabase
        .from("executor_screenshots")
        .select("*")
        .eq("task_id", data.id)
        .order("created_at", { ascending: true })
        .limit(30),
    ]);
    const { signedScreenshotUrl } = await import("./api.server");
    const screenshots = await Promise.all(
      (shots ?? []).map(async (s) => ({
        ...s,
        url: await signedScreenshotUrl(s.storage_path).catch(() => null),
      })),
    );
    return { task, logs: logs ?? [], screenshots };
  });

export const createExecutorTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CreateTaskSchema.parse(d))
  .handler(async ({ data, context }) => {
    await ensureExecutorAdmin(context);
    const { createTask } = await import("./api.server");
    return await createTask(data);
  });

export const cancelExecutorTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => IdSchema.parse(d))
  .handler(async ({ data, context }) => {
    await ensureExecutorAdmin(context);
    const { cancelTask } = await import("./api.server");
    return await cancelTask(data.id);
  });

export const retryExecutorTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => IdSchema.parse(d))
  .handler(async ({ data, context }) => {
    await ensureExecutorAdmin(context);
    const { retryTask } = await import("./api.server");
    return await retryTask(data.id);
  });

export const executorHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureExecutorAdmin(context);
    const { runnerHealth } = await import("./api.server");
    return await runnerHealth();
  });

/** Reprocessa tarefas em fila usando o motor interno (ou runner, se houver). */
export const processExecutorQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await ensureExecutorAdmin(context);
    const { listTasks, tryDispatch } = await import("./api.server");
    const queued = await listTasks({ status: "queued", limit: 5 });
    const results = [];
    for (const t of queued) results.push({ id: t.id, ...(await tryDispatch(t.id)) });
    return { processed: results.length, results };
  });
