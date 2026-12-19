// Server functions do Nexus Bolt.
// Reutiliza o padrão dos módulos existentes (Missions/Providers).
// Não altera nenhuma função existente.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { BoltActionKind } from "./actions";
import { LOCAL_ACTION_KINDS } from "./actions";
import { z } from "zod";

async function assertAdmin(ctx: { supabase: any; userId: string; claims?: any }) {
  const { requireAdmin } = await import("@/lib/nexus/security.server");
  await requireAdmin(ctx);
}

// -------------------- Runners --------------------

export const boltListRunners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("bolt_runners")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const boltUpsertRunner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      id?: string;
      name: string;
      base_url: string;
      auth_secret_name?: string;
      enabled?: boolean;
    }) => {
      if (!d.name || !d.base_url) throw new Error("nome e URL obrigatórios");
      return d;
    },
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const payload = {
      name: data.name.trim(),
      base_url: data.base_url.replace(/\/$/, ""),
      auth_secret_name: data.auth_secret_name?.trim() || "NEXUS_RUNNER_TOKEN",
      enabled: data.enabled ?? true,
    };
    if (data.id) {
      const { data: row, error } = await context.supabase
        .from("bolt_runners")
        .update(payload)
        .eq("id", data.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return row;
    }
    const { data: row, error } = await context.supabase
      .from("bolt_runners")
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const boltDeleteRunner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("bolt_runners").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const boltPingRunner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await supabaseAdmin
      .from("bolt_runners")
      .select("*")
      .eq("id", data.id)
      .single();
    if (!r) throw new Error("runner não encontrado");
    const token = r.auth_secret_name ? process.env[r.auth_secret_name] : undefined;
    try {
      const res = await fetch(`${r.base_url}/version`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const info: any = await res.json();
      await supabaseAdmin
        .from("bolt_runners")
        .update({
          status: "online",
          last_ping_at: new Date().toISOString(),
          version: info.version,
          capabilities: { list: info.capabilities || [] },
          last_error: null,
        })
        .eq("id", data.id);
      return { ok: true, info };
    } catch (e: any) {
      await supabaseAdmin
        .from("bolt_runners")
        .update({
          status: "offline",
          last_ping_at: new Date().toISOString(),
          last_error: String(e?.message || e),
        })
        .eq("id", data.id);
      return { ok: false, error: String(e?.message || e) };
    }
  });

// -------------------- Projects --------------------

export const boltListProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("bolt_projects")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const boltCreateProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      name: string;
      description?: string;
      framework?: string;
      language?: string;
      runner_id?: string | null;
    }) => {
      if (!d.name?.trim()) throw new Error("nome obrigatório");
      return d;
    },
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const slug =
      data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 60) || `proj-${Date.now()}`;
    const { data: row, error } = await context.supabase
      .from("bolt_projects")
      .insert({
        owner_id: context.userId,
        name: data.name.trim(),
        slug,
        description: data.description ?? null,
        framework: data.framework ?? null,
        language: data.language ?? null,
        runner_id: data.runner_id ?? null,
        status: "active",
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const boltUpdateProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      patch: z.object({
        name: z.string().trim().min(1).max(120).optional(),
        description: z.string().max(2000).nullable().optional(),
        framework: z.string().max(80).nullable().optional(),
        language: z.string().max(80).nullable().optional(),
        runner_id: z.string().uuid().nullable().optional(),
        git_url: z.string().url().max(500).nullable().optional(),
        git_branch: z.string().max(120).nullable().optional(),
      }).strict(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: row, error } = await context.supabase
      .from("bolt_projects")
      .update(data.patch as any)
      .eq("id", data.id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const boltDeleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("bolt_projects").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// -------------------- Files --------------------

export const boltListFiles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { project_id: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: rows, error } = await context.supabase
      .from("bolt_files")
      .select("id,path,size_bytes,updated_at")
      .eq("project_id", data.project_id)
      .order("path");
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const boltReadFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: row, error } = await context.supabase
      .from("bolt_files")
      .select("*")
      .eq("id", data.id)
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const boltWriteFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { project_id: string; path: string; content: string }) => {
    if (!d.path?.trim()) throw new Error("path obrigatório");
    return d;
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const payload = {
      project_id: data.project_id,
      path: data.path.replace(/^\/+/, ""),
      content: data.content,
      size_bytes: new TextEncoder().encode(data.content).length,
      updated_by: context.userId,
    };
    const { data: row, error } = await context.supabase
      .from("bolt_files")
      .upsert(payload, { onConflict: "project_id,path" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const boltDeleteFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("bolt_files").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// -------------------- Memory --------------------

export const boltListMemory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { project_id: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: rows, error } = await context.supabase
      .from("bolt_memory")
      .select("*")
      .eq("project_id", data.project_id)
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const boltWriteMemory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { project_id: string; key: string; value: unknown; kind?: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: row, error } = await context.supabase
      .from("bolt_memory")
      .upsert(
        {
          project_id: data.project_id,
          key: data.key,
          value: data.value as any,
          kind: data.kind ?? "context",
        },
        { onConflict: "project_id,key" },
      )
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

// -------------------- Actions --------------------

export const boltListActions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { project_id?: string; limit?: number }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    let q = context.supabase
      .from("bolt_actions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 100);
    if (data.project_id) q = q.eq("project_id", data.project_id);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const boltGetActionLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { action_id: string }) => d)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: rows, error } = await context.supabase
      .from("bolt_action_logs")
      .select("*")
      .eq("action_id", data.action_id)
      .order("seq");
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/**
 * Dispatch: cria a ação, aplica localmente se possível,
 * senão envia ao runner do projeto (ou marca awaiting_runner).
 */
export const boltDispatchAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      project_id: string;
      kind: BoltActionKind;
      payload?: Record<string, unknown>;
      source?: string;
    }) => d,
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: project } = await supabaseAdmin
      .from("bolt_projects")
      .select("id,runner_id")
      .eq("id", data.project_id)
      .single();
    if (!project) throw new Error("projeto não encontrado");

    const { data: action, error: insErr } = await supabaseAdmin
      .from("bolt_actions")
      .insert({
        project_id: data.project_id,
        runner_id: project.runner_id,
        kind: data.kind,
        payload: (data.payload ?? {}) as any,
        status: "queued",
        requested_by: context.userId,
        source: data.source ?? "manual",
      })
      .select()
      .single();
    if (insErr) throw new Error(insErr.message);

    // Ações locais (arquivos virtuais no Supabase)
    if (LOCAL_ACTION_KINDS.includes(data.kind)) {
      try {
        const result = await applyLocalAction(
          supabaseAdmin,
          data.project_id,
          data.kind,
          data.payload ?? {},
          context.userId,
        );
        await supabaseAdmin
          .from("bolt_actions")
          .update({
            status: "succeeded",
            result,
            started_at: new Date().toISOString(),
            finished_at: new Date().toISOString(),
          })
          .eq("id", action.id);
        return { id: action.id, status: "succeeded", result };
      } catch (e: any) {
        await supabaseAdmin
          .from("bolt_actions")
          .update({
            status: "failed",
            error: String(e?.message || e),
            finished_at: new Date().toISOString(),
          })
          .eq("id", action.id);
        return { id: action.id, status: "failed", error: String(e?.message || e) };
      }
    }

    // Ações remotas → precisa de runner
    if (!project.runner_id) {
      await supabaseAdmin
        .from("bolt_actions")
        .update({ status: "awaiting_runner" })
        .eq("id", action.id);
      return { id: action.id, status: "awaiting_runner" };
    }
    const { data: runner } = await supabaseAdmin
      .from("bolt_runners")
      .select("*")
      .eq("id", project.runner_id)
      .single();
    if (!runner || !runner.enabled) {
      await supabaseAdmin
        .from("bolt_actions")
        .update({ status: "awaiting_runner" })
        .eq("id", action.id);
      return { id: action.id, status: "awaiting_runner" };
    }
    const token = runner.auth_secret_name ? process.env[runner.auth_secret_name] : undefined;
    await supabaseAdmin.from("bolt_actions").update({ status: "dispatching" }).eq("id", action.id);
    try {
      const res = await fetch(`${runner.base_url}/actions/dispatch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action_id: action.id,
          kind: data.kind,
          payload: data.payload ?? {},
        }),
        signal: AbortSignal.timeout(30_000),
      });
      const body: any = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      return { id: action.id, status: "dispatched", body };
    } catch (e: any) {
      await supabaseAdmin
        .from("bolt_actions")
        .update({
          status: "failed",
          error: String(e?.message || e),
          finished_at: new Date().toISOString(),
        })
        .eq("id", action.id);
      return { id: action.id, status: "failed", error: String(e?.message || e) };
    }
  });

async function applyLocalAction(
  admin: any,
  projectId: string,
  kind: BoltActionKind,
  payload: any,
  userId: string,
) {
  if (kind === "create_file" || kind === "replace_file") {
    const p = String(payload.path || "").replace(/^\/+/, "");
    if (!p) throw new Error("path obrigatório");
    const content = String(payload.content ?? "");
    const { data, error } = await admin
      .from("bolt_files")
      .upsert(
        {
          project_id: projectId,
          path: p,
          content,
          size_bytes: new TextEncoder().encode(content).length,
          updated_by: userId,
        },
        { onConflict: "project_id,path" },
      )
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { path: data.path };
  }
  if (kind === "delete_file") {
    const p = String(payload.path || "");
    const { error } = await admin
      .from("bolt_files")
      .delete()
      .eq("project_id", projectId)
      .eq("path", p);
    if (error) throw new Error(error.message);
    return { deleted: p };
  }
  if (kind === "create_folder") {
    // representamos pasta como arquivo placeholder .keep
    const p = String(payload.path || "").replace(/^\/+/, "") + "/.keep";
    const { error } = await admin.from("bolt_files").upsert(
      {
        project_id: projectId,
        path: p,
        content: "",
        size_bytes: 0,
        updated_by: userId,
      },
      { onConflict: "project_id,path" },
    );
    if (error) throw new Error(error.message);
    return { created: p };
  }
  if (kind === "move_file") {
    const from = String(payload.from || "");
    const to = String(payload.to || "").replace(/^\/+/, "");
    const { data: existing, error: e1 } = await admin
      .from("bolt_files")
      .select("content")
      .eq("project_id", projectId)
      .eq("path", from)
      .single();
    if (e1) throw new Error(e1.message);
    await admin.from("bolt_files").upsert(
      {
        project_id: projectId,
        path: to,
        content: existing.content,
        size_bytes: new TextEncoder().encode(existing.content).length,
        updated_by: userId,
      },
      { onConflict: "project_id,path" },
    );
    await admin.from("bolt_files").delete().eq("project_id", projectId).eq("path", from);
    return { from, to };
  }
  throw new Error(`ação local não implementada: ${kind}`);
}
