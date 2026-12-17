#!/usr/bin/env node
// Runner do Strix para o Security Lab da Nexus.
// Roda na SUA máquina/servidor com Docker. Pega os pentests da fila da Nexus, executa o Strix
// e devolve o relatório. Só testa alvos que você mesmo colocou na fila (e autorizou).
//
// Requisitos: Node 18+, Docker rodando, Strix instalado (pipx install strix-agent).
// Variáveis:
//   NEXUS_URL           ex.: https://intelligent-ai-router.lovable.app
//   NEXUS_RUNNER_TOKEN  o mesmo secret cadastrado no Lovable
//   STRIX_LLM / LLM_API_KEY  modelo de IA do Strix (veja docs.strix.ai). Pode ser um modelo
//                            gratuito, por exemplo de um provedor com plano grátis.
//   STRIX_MAX_BUDGET    (opcional) teto de gasto em US$ que o Strix respeita, ex.: 0.01
import { spawn } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const BASE = (process.env.NEXUS_URL || "").replace(/\/+$/, "");
const TOKEN = process.env.NEXUS_RUNNER_TOKEN || "";
const POLL_MS = 15_000;
if (!BASE || !TOKEN) {
  console.error("Defina NEXUS_URL e NEXUS_RUNNER_TOKEN.");
  process.exit(1);
}
const api = `${BASE}/api/public/security/runner`;
const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };

async function newestRunDir(root) {
  try {
    const entries = await readdir(root);
    let best = null;
    for (const e of entries) {
      const p = join(root, e);
      const s = await stat(p);
      if (s.isDirectory() && (!best || s.mtimeMs > best.t)) best = { p, t: s.mtimeMs };
    }
    return best?.p ?? null;
  } catch {
    return null;
  }
}

async function collectReport(dir) {
  if (!dir) return "";
  const parts = [];
  let total = 0;
  async function walk(d) {
    for (const e of await readdir(d)) {
      const p = join(d, e);
      const s = await stat(p);
      if (s.isDirectory()) await walk(p);
      else if (/\.(md|json|txt)$/i.test(e) && s.size < 200_000 && total < 350_000) {
        const c = await readFile(p, "utf8");
        total += c.length;
        parts.push(`### ${p.slice(dir.length + 1)}\n\n${c}`);
      }
    }
  }
  await walk(dir);
  return parts.join("\n\n");
}

function runStrix(job) {
  return new Promise((resolve) => {
    const args = ["-n", "--target", job.target, "--scan-mode", job.mode || "quick"];
    if (process.env.STRIX_MAX_BUDGET) args.push("--max-budget", process.env.STRIX_MAX_BUDGET);
    console.log(`▶ strix ${args.join(" ")}`);
    const child = spawn("strix", args, { env: process.env });
    let log = "";
    const keep = (b) => {
      log = (log + b.toString()).slice(-20_000);
      process.stdout.write(b);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", (e) => resolve({ exitCode: 1, log: `${log}\n${e.message}` }));
    child.on("close", (code) => resolve({ exitCode: code ?? 1, log }));
  });
}

async function loop() {
  for (;;) {
    try {
      const r = await fetch(api, { headers });
      if (r.status === 200) {
        const job = await r.json();
        console.log(`\n=== Pentest ${job.id}: ${job.target}`);
        const { exitCode, log } = await runStrix(job);
        const report = await collectReport(await newestRunDir(join(process.cwd(), "strix_runs")));
        await fetch(api, {
          method: "POST",
          headers,
          body: JSON.stringify({ id: job.id, exitCode, report, log }),
        });
        console.log(`=== Fim (${exitCode === 2 ? "achou vulnerabilidades" : exitCode === 0 ? "sem achados" : "erro"})`);
        continue;
      }
      if (r.status === 401) console.error("Token recusado: confira NEXUS_RUNNER_TOKEN.");
    } catch (e) {
      console.error("Nexus fora do ar?", e.message);
    }
    await new Promise((res) => setTimeout(res, POLL_MS));
  }
}

console.log(`Runner do Strix ligado em ${BASE}. Aguardando pentests…`);
loop();
