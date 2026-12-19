// Nexus Runner — executor seguro para o módulo Nexus Bolt.
// Sem lógica de IA. Recebe ações estruturadas e executa em workspaces isolados.
import Fastify from "fastify";
import websocket from "@fastify/websocket";
import { z } from "zod";
import { fetch } from "undici";
import fs from "node:fs/promises";
import fss from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { simpleGit } from "simple-git";
import { researchVisualReferences, startVisualResearchPolling } from "./visual-research.js";

const PORT = Number(process.env.RUNNER_PORT || 8787);
const TOKEN = process.env.NEXUS_RUNNER_TOKEN || "";
const CALLBACK = process.env.LOVABLE_CALLBACK_URL || "";
const ROOT = process.env.WORKSPACES_DIR || "/var/lib/nexus-runner";
const VERSION = "0.1.0";

if (!TOKEN) console.warn("[runner] NEXUS_RUNNER_TOKEN vazio — modo INSEGURO");
await fs.mkdir(ROOT, { recursive: true });

const app = Fastify({ logger: { level: "info" } });
await app.register(websocket, {
  options: {
    // Recusa o handshake antes de alocar um socket para chamadores sem credencial.
    verifyClient: (info, done) => done(authOk(info.req), 401, "Unauthorized"),
  },
});

function authOk(req) {
  if (!TOKEN) return false;
  return req.headers.authorization === `Bearer ${TOKEN}`;
}

function workspaceFor(projectId) {
  const safe = String(projectId).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safe) throw new Error("project_id inválido");
  return path.join(ROOT, safe);
}

async function ensureWorkspace(projectId) {
  const dir = workspaceFor(projectId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

async function postCallback(pathname, body) {
  if (!CALLBACK) return;
  try {
    await fetch(`${CALLBACK}${pathname}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify(body),
    });
  } catch (e) { app.log.warn({ err: String(e) }, "callback failed"); }
}

async function streamLog(actionId, stream, chunk, seq) {
  await postCallback(`/api/public/v1/bolt/actions/${actionId}/log`, { stream, chunk, seq });
}

function runShell(cmd, args, cwd, actionId, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, shell: false });
    let seq = 0;
    const timeout = setTimeout(() => { try { child.kill("SIGTERM"); } catch {} }, 15 * 60 * 1000);
    let out = "", err = "";
    child.stdout.on("data", (d) => { const s = d.toString(); out += s; streamLog(actionId, "stdout", s, seq++); });
    child.stderr.on("data", (d) => { const s = d.toString(); err += s; streamLog(actionId, "stderr", s, seq++); });
    child.on("close", (code) => { clearTimeout(timeout); resolve({ code, stdout: out.slice(-40_000), stderr: err.slice(-40_000) }); });
    child.on("error", (e) => { clearTimeout(timeout); resolve({ code: -1, stdout: out, stderr: (err + "\n" + String(e)) }); });
  });
}

// ==================== Executors de ação ====================

const executors = {
  async create_file({ project_id, path: p, content = "" }, actionId) {
    const ws = await ensureWorkspace(project_id);
    const full = path.join(ws, p);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, "utf8");
    return { path: p, bytes: Buffer.byteLength(content) };
  },
  async replace_file(payload, actionId) { return executors.create_file(payload, actionId); },
  async delete_file({ project_id, path: p }) {
    const ws = await ensureWorkspace(project_id);
    await fs.rm(path.join(ws, p), { force: true, recursive: true });
    return { deleted: p };
  },
  async create_folder({ project_id, path: p }) {
    const ws = await ensureWorkspace(project_id);
    await fs.mkdir(path.join(ws, p), { recursive: true });
    return { created: p };
  },
  async move_file({ project_id, from, to }) {
    const ws = await ensureWorkspace(project_id);
    await fs.mkdir(path.dirname(path.join(ws, to)), { recursive: true });
    await fs.rename(path.join(ws, from), path.join(ws, to));
    return { from, to };
  },
  async run_command({ project_id, command, args = [], env = {} }, actionId) {
    const ws = await ensureWorkspace(project_id);
    return await runShell(command, args, ws, actionId, env);
  },
  async install_package({ project_id, manager = "npm", packages = [], dev = false }, actionId) {
    const ws = await ensureWorkspace(project_id);
    const args = manager === "pnpm"
      ? ["add", ...(dev ? ["-D"] : []), ...packages]
      : ["install", ...(dev ? ["--save-dev"] : []), ...packages];
    return await runShell(manager, args, ws, actionId);
  },
  async run_build({ project_id, script = "build", manager = "npm" }, actionId) {
    const ws = await ensureWorkspace(project_id);
    return await runShell(manager, ["run", script], ws, actionId);
  },
  async run_tests({ project_id, script = "test", manager = "npm" }, actionId) {
    const ws = await ensureWorkspace(project_id);
    return await runShell(manager, ["run", script], ws, actionId);
  },
  async run_preview({ project_id, script = "preview", manager = "npm" }, actionId) {
    // não bloqueante — inicia e responde
    const ws = await ensureWorkspace(project_id);
    const child = spawn(manager, ["run", script], { cwd: ws, detached: true, stdio: "ignore" });
    child.unref();
    return { pid: child.pid, note: "preview iniciado em background" };
  },
  async commit_git({ project_id, message = "nexus: commit", author_name = "Nexus IA", author_email = "nexus@nexus.local" }, actionId) {
    const ws = await ensureWorkspace(project_id);
    const git = simpleGit(ws);
    if (!fss.existsSync(path.join(ws, ".git"))) await git.init();
    await git.addConfig("user.name", author_name);
    await git.addConfig("user.email", author_email);
    await git.add(".");
    const res = await git.commit(message);
    return res;
  },
  async push_git({ project_id, remote = "origin", branch = "main" }, actionId) {
    const ws = await ensureWorkspace(project_id);
    return await runShell("git", ["push", remote, branch], ws, actionId);
  },
  async pull_git({ project_id, remote = "origin", branch = "main" }, actionId) {
    const ws = await ensureWorkspace(project_id);
    return await runShell("git", ["pull", remote, branch], ws, actionId);
  },
  async deploy_project({ project_id, target = "docker" }, actionId) {
    const ws = await ensureWorkspace(project_id);
    if (target === "docker") return await runShell("docker", ["compose", "up", "-d", "--build"], ws, actionId);
    if (target === "vercel") return await runShell("npx", ["vercel", "--prod", "--yes"], ws, actionId);
    if (target === "cloudflare") return await runShell("npx", ["wrangler", "deploy"], ws, actionId);
    return { skipped: true, target };
  },
  async custom({ project_id, command, args = [] }, actionId) {
    const ws = await ensureWorkspace(project_id);
    return await runShell(command, args, ws, actionId);
  },
};

const DispatchSchema = z.object({
  action_id: z.string(),
  kind: z.string(),
  payload: z.record(z.any()).default({}),
});

// ==================== Rotas ====================

// ==================== Nexus Executor (Playwright) ====================
let executorMod = null;
try {
  executorMod = await import("./executor.js");
  executorMod.startPolling(app.log);
  startVisualResearchPolling({ callbackUrl: CALLBACK, token: TOKEN, logger: app.log });
  app.log.info("Nexus Executor (Playwright) ativo");
} catch (e) {
  app.log.warn({ err: String(e) }, "Executor Playwright indisponível — instale 'playwright'");
}

app.get("/healthz", async () => ({
  ok: true,
  version: VERSION,
  executor: executorMod ? executorMod.executorStatus() : { available: false },
}));

app.post("/executor/tasks", async (req, reply) => {
  if (!authOk(req)) return reply.code(401).send({ error: "unauthorized" });
  if (!executorMod) return reply.code(503).send({ error: "executor_unavailable" });
  const task = req.body?.task;
  if (!task?.id || !task?.url) return reply.code(400).send({ error: "invalid_task" });
  if (!executorMod.canAccept()) return reply.code(429).send({ error: "at_capacity" });
  executorMod.executeTask(task).catch((e) => app.log.error(String(e)));
  return { accepted: true, task_id: task.id };
});

app.post("/executor/tasks/:id/cancel", async (req, reply) => {
  if (!authOk(req)) return reply.code(401).send({ error: "unauthorized" });
  if (!executorMod) return reply.code(503).send({ error: "executor_unavailable" });
  return { cancelled: executorMod.cancelTask(req.params.id) };
});

app.get("/executor/status", async (req, reply) => {
  if (!authOk(req)) return reply.code(401).send({ error: "unauthorized" });
  return executorMod ? executorMod.executorStatus() : { available: false };
});

app.post("/designer/research", async (req, reply) => {
  if (!authOk(req)) return reply.code(401).send({ error: "unauthorized" });
  try {
    return await researchVisualReferences(req.body ?? {});
  } catch (error) {
    return reply.code(422).send({ error: String(error?.message || error) });
  }
});

app.get("/version", async () => ({
  version: VERSION,
  capabilities: Object.keys(executors),
  node: process.version,
  workspaces: ROOT,
}));

app.post("/actions/dispatch", async (req, reply) => {
  if (!authOk(req)) return reply.code(401).send({ error: "unauthorized" });
  const parsed = DispatchSchema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: parsed.error.message });
  const { action_id, kind, payload } = parsed.data;
  const exec = executors[kind];
  if (!exec) return reply.code(400).send({ error: `kind desconhecido: ${kind}` });
  await postCallback(`/api/public/v1/bolt/actions/${action_id}/status`, { status: "running", started_at: new Date().toISOString() });
  try {
    const result = await exec(payload, action_id);
    await postCallback(`/api/public/v1/bolt/actions/${action_id}/status`, {
      status: "succeeded", result, finished_at: new Date().toISOString(),
    });
    return { ok: true, action_id, result };
  } catch (e) {
    const msg = String(e?.message || e);
    await postCallback(`/api/public/v1/bolt/actions/${action_id}/status`, {
      status: "failed", error: msg, finished_at: new Date().toISOString(),
    });
    return reply.code(500).send({ ok: false, error: msg });
  }
});

// Terminal WS (opcional — usa node-pty se disponível; fallback para shell simples)
let ptyMod = null;
try { ptyMod = (await import("node-pty")).default; } catch { app.log.warn("node-pty indisponível"); }

app.register(async (fastify) => {
  fastify.get("/terminal", { websocket: true }, (conn, req) => {
    if (!authOk(req)) { conn.socket.close(4401, "unauthorized"); return; }
    const projectId = new URL(req.url, "http://x").searchParams.get("project_id") || "default";
    const cwd = workspaceFor(projectId);
    fss.mkdirSync(cwd, { recursive: true });
    if (!ptyMod) { conn.socket.send("PTY indisponível neste runner.\n"); conn.socket.close(); return; }
    const term = ptyMod.spawn(process.env.SHELL || "bash", [], { name: "xterm-256color", cwd, env: process.env, cols: 100, rows: 30 });
    term.onData((d) => { try { conn.socket.send(d); } catch {} });
    conn.socket.on("message", (msg) => term.write(msg.toString()));
    conn.socket.on("close", () => term.kill());
  });
});

app.listen({ port: PORT, host: "0.0.0.0" }).then(() => {
  app.log.info(`Nexus Runner v${VERSION} rodando em :${PORT}`);
});
