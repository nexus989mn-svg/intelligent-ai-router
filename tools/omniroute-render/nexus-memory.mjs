// Memória do OmniRoute guardada na Nexus.
// O Render grátis apaga o disco quando o servidor dorme. Este script:
//   1. antes de ligar o OmniRoute, baixa da Nexus o backup da pasta de dados (DATA_DIR);
//   2. liga o OmniRoute;
//   3. a cada minuto, se algo mudou, manda o backup de volta para a Nexus;
//   4. quando o Render manda desligar, salva uma última vez.
// Segurança: se não der para baixar o backup (erro que não seja "não existe"), o OmniRoute
// liga mesmo assim, mas NADA é enviado — assim um disco vazio nunca apaga o backup bom.
//
// Variáveis: NEXUS_URL (ex.: https://sua-nexus.lovable.app), OMNIROUTE_BACKUP_TOKEN,
// DATA_DIR (padrão /app/data), BACKUP_EVERY_SECONDS (padrão 60).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const DATA_DIR = process.env.DATA_DIR || "/app/data";
const NEXUS_URL = (process.env.NEXUS_URL || "").replace(/\/+$/, "");
const TOKEN = process.env.OMNIROUTE_BACKUP_TOKEN || "";
const EVERY = Math.max(20, Number(process.env.BACKUP_EVERY_SECONDS || 60)) * 1000;
const ENDPOINT = `${NEXUS_URL}/api/public/omniroute/backup`;
const MAX_FILE = 30 * 1024 * 1024;
const SKIP = /(-wal|-shm|-journal|\.tmp|\.lock|\.sock)$/i;
const SKIP_DIRS = new Set(["cache", ".cache", "tmp", "logs", "node_modules"]);
const CHILD_CMD = (process.env.OMNIROUTE_CMD || "node dev/run-standalone.mjs").split(" ");

const log = (...a) => console.log("[memoria-nexus]", ...a);

let Database = null;
try {
  Database = createRequire("/app/package.json")("better-sqlite3");
} catch {
  try {
    Database = createRequire(import.meta.url)("better-sqlite3");
  } catch {
    log("better-sqlite3 indisponível: bancos serão copiados direto (menos seguro)");
  }
}

function isSqlite(file) {
  try {
    const fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(16);
    fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    return buf.toString("latin1") === "SQLite format 3\u0000";
  } catch {
    return false;
  }
}

function walk(dir, base = dir, out = []) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walk(full, base, out);
    } else if (e.isFile() && !SKIP.test(e.name)) {
      out.push(path.relative(base, full));
    }
  }
  return out.sort();
}

/** Lê um arquivo; bancos SQLite são copiados pela API de backup (cópia consistente). */
async function readConsistent(full) {
  if (Database && isSqlite(full)) {
    const tmp = path.join(os.tmpdir(), `nx-${process.pid}-${Date.now()}.db`);
    const db = new Database(full, { readonly: true, fileMustExist: true });
    try {
      await db.backup(tmp);
    } finally {
      db.close();
    }
    const bytes = fs.readFileSync(tmp);
    fs.rmSync(tmp, { force: true });
    return bytes;
  }
  return fs.readFileSync(full);
}

export async function snapshot(dir = DATA_DIR) {
  const files = [];
  for (const rel of walk(dir)) {
    const full = path.join(dir, rel);
    const size = fs.statSync(full).size;
    if (size > MAX_FILE) {
      log(`pulando ${rel} (${Math.round(size / 1e6)} MB, grande demais)`);
      continue;
    }
    files.push({ p: rel, b: (await readConsistent(full)).toString("base64") });
  }
  const raw = Buffer.from(JSON.stringify({ v: 1, files }));
  return {
    hash: createHash("sha256").update(raw).digest("hex"),
    body: zlib.gzipSync(raw),
    count: files.length,
  };
}

export function restoreInto(dir, gz) {
  const data = JSON.parse(zlib.gunzipSync(gz).toString("utf8"));
  if (data?.v !== 1 || !Array.isArray(data.files))
    throw new Error("backup em formato desconhecido");
  fs.mkdirSync(dir, { recursive: true });
  for (const f of data.files) {
    const target = path.resolve(dir, f.p);
    if (!target.startsWith(path.resolve(dir) + path.sep)) continue; // nada fora da pasta
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(f.b, "base64"));
  }
  const raw = zlib.gunzipSync(gz);
  return { count: data.files.length, hash: createHash("sha256").update(raw).digest("hex") };
}

async function request(method, body) {
  return fetch(ENDPOINT, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(body ? { "Content-Type": "application/octet-stream" } : {}),
    },
    body,
    signal: AbortSignal.timeout(60_000),
  });
}

/** "restored" | "empty" (primeira vez) | "failed" (não sabe o estado: não envia nada). */
export async function restore() {
  if (!NEXUS_URL || !TOKEN) {
    log("NEXUS_URL ou OMNIROUTE_BACKUP_TOKEN não definidos: memória desligada");
    return { state: "failed" };
  }
  for (let i = 1; i <= 4; i++) {
    try {
      const r = await request("GET");
      if (r.status === 404) {
        // Só é "primeira vez" se quem respondeu foi a rota da Nexus (JSON "sem backup").
        // Uma página 404 em HTML quer dizer que a Nexus publicada ainda não tem a rota.
        const txt = await r.text().catch(() => "");
        if (/sem backup/.test(txt) && !/<html/i.test(txt)) {
          log("nenhum backup ainda (primeira vez)");
          return { state: "empty" };
        }
        log("a Nexus publicada ainda não tem a rota de backup (publique a Nexus no Lovable)");
        return { state: "failed" };
      }
      if (r.ok) {
        const res = restoreInto(DATA_DIR, Buffer.from(await r.arrayBuffer()));
        log(`backup restaurado: ${res.count} arquivo(s)`);
        return { state: "restored", hash: res.hash };
      }
      log(`tentativa ${i}: Nexus respondeu ${r.status}`);
    } catch (e) {
      log(`tentativa ${i}: ${e?.message ?? e}`);
    }
    await new Promise((ok) => setTimeout(ok, i * 5000)); // a Nexus pode estar acordando também
  }
  log("não deu para baixar o backup: OmniRoute vai ligar, mas sem salvar nada (protege o backup)");
  return { state: "failed" };
}

let lastHash = null;
let saving = false;
export async function save(reason) {
  if (saving) return;
  saving = true;
  try {
    const snap = await snapshot();
    if (snap.count === 0 || snap.hash === lastHash) return;
    const r = await request("PUT", snap.body);
    if (r.ok) {
      lastHash = snap.hash;
      log(
        `salvo na Nexus (${reason}): ${snap.count} arquivo(s), ${Math.round(snap.body.length / 1024)} KB`,
      );
    } else {
      log(
        `falha ao salvar (${reason}): ${r.status} ${(await r.text().catch(() => "")).slice(0, 160)}`,
      );
    }
  } catch (e) {
    log(`falha ao salvar (${reason}): ${e?.message ?? e}`);
  } finally {
    saving = false;
  }
}

async function main() {
  const res = await restore();
  let canSave = res.state !== "failed";
  if (res.hash) lastHash = res.hash;

  const child = spawn(CHILD_CMD[0], CHILD_CMD.slice(1), {
    stdio: "inherit",
    cwd: process.env.OMNIROUTE_CWD || "/app",
  });

  // Se a Nexus não respondia ao ligar (ex.: ainda não publicada), continua perguntando.
  // Quando ela confirmar que não existe backup, a memória liga sozinha, sem reiniciar.
  // Se existir um backup lá, NÃO sobrescreve: avisa para reiniciar e carregar esse backup.
  let warnedRemote = false;
  const recheck = async () => {
    if (canSave || !NEXUS_URL || !TOKEN) return;
    try {
      const r = await request("GET");
      const txt = r.status === 404 ? await r.text().catch(() => "") : "";
      if (r.status === 404 && /sem backup/.test(txt) && !/<html/i.test(txt)) {
        canSave = true;
        log("a Nexus respondeu: memória ligada a partir de agora");
        await save("memória ligada");
      } else if (r.ok && !warnedRemote) {
        warnedRemote = true;
        log(
          "existe um backup na Nexus que não foi carregado: reinicie o serviço para usá-lo (nada foi sobrescrito)",
        );
      }
    } catch {
      /* tenta de novo no próximo minuto */
    }
  };

  const timer = setInterval(() => (canSave ? save("a cada minuto") : recheck()), EVERY);

  let stopping = false;
  const stop = async (sig) => {
    if (stopping) return;
    stopping = true;
    log(`recebi ${sig}: salvando antes de desligar`);
    clearInterval(timer);
    if (canSave) await save("desligando");
    child.kill(sig);
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));
  child.on("exit", async (code) => {
    if (!stopping && canSave) await save("OmniRoute saiu");
    process.exit(code ?? 0);
  });
}

if (process.env.NEXUS_MEMORY_NO_MAIN !== "1") main();
