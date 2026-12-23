// Servidor de WhatsApp Web da Nexus (roda no Render). Conecta os números dos agentes pelo WhatsApp Web,
// repassa cada mensagem para a Nexus (que responde com o agente) e envia a resposta.
// Não guarda nada no disco: a sessão de cada número vai cifrada para o banco da Nexus.
//
// Variáveis: NEXUS_URL (https://…lovable.app), WA_SERVER_ID (id na Nexus), WA_SECRET (segredo compartilhado), PORT.
import http from "node:http";
import crypto from "node:crypto";
import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion } from "baileys";
import pino from "pino";
import QRCode from "qrcode";
import { remoteAuthState } from "./session.mjs";

const NEXUS = (process.env.NEXUS_URL || "").replace(/\/$/, "");
const SERVER_ID = process.env.WA_SERVER_ID || "";
const SECRET = process.env.WA_SECRET || "";
const PORT = Number(process.env.PORT || 10000);
const MAX_NUMBERS = Number(process.env.WA_MAX_NUMBERS || 20);
const log = pino({ level: process.env.LOG_LEVEL || "warn" });

export const sign = (secret, ts, raw) => crypto.createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex");
export function verify(secret, headers, raw, now = Date.now()) {
  const ts = Number(headers["x-nexus-ts"] || 0);
  const got = String(headers["x-nexus-sig"] || "");
  if (!secret || !ts || Math.abs(now - ts) > 5 * 60_000 || got.length !== 64) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(sign(secret, ts, raw)));
}

/** Pedido assinado para a Nexus. */
async function nexus(action, payload) {
  const raw = JSON.stringify(payload ?? {});
  const ts = Date.now();
  const res = await fetch(`${NEXUS}/api/public/wa/web/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-nexus-server": SERVER_ID, "x-nexus-ts": String(ts), "x-nexus-sig": sign(SECRET, ts, raw) },
    body: raw,
    signal: AbortSignal.timeout(60_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Nexus respondeu ${res.status}`);
  return data;
}

/** Texto de uma mensagem recebida (texto simples, texto com link, legenda de foto/vídeo). */
export function textOf(m) {
  const msg = m?.message || {};
  return (
    msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    msg.ephemeralMessage?.message?.conversation ||
    msg.ephemeralMessage?.message?.extendedTextMessage?.text ||
    ""
  );
}
/** Só conversas individuais (sem grupos, status ou canais). */
export const isPersonal = (jid) => typeof jid === "string" && (jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid"));

const sessions = new Map(); // numberId → { sock, auth, retries, stopping }

async function start(numberId, serialized) {
  if (sessions.has(numberId)) return sessions.get(numberId);
  if (sessions.size >= MAX_NUMBERS) throw new Error(`Servidor cheio (${MAX_NUMBERS} números). Aumente o plano ou use outro servidor.`);
  const auth = remoteAuthState(serialized, (s) => nexus("session", { number: numberId, session: s }).catch((e) => log.error(e, "sessão")));
  const entry = { sock: null, auth, retries: 0, stopping: false };
  sessions.set(numberId, entry);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock = makeWASocket({ auth: auth.state, version, logger: log, printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false, browser: ["Nexus", "Chrome", "1.0"] });
  entry.sock = sock;
  sock.ev.on("creds.update", auth.saveCreds);
  sock.ev.on("connection.update", async (u) => {
    try {
      if (u.qr) await nexus("status", { number: numberId, status: "qr", qr: await QRCode.toDataURL(u.qr, { margin: 1, width: 300 }) });
      if (u.connection === "open") {
        entry.retries = 0;
        await nexus("session", { number: numberId, session: auth.flush() });
        await nexus("status", { number: numberId, status: "conectado", phone: String(sock.user?.id || "").split(":")[0].split("@")[0] });
      }
      if (u.connection === "close") {
        const code = u.lastDisconnect?.error?.output?.statusCode;
        sessions.delete(numberId);
        if (entry.stopping) return;
        if (code === DisconnectReason.loggedOut) {
          // a pessoa desconectou o aparelho: apaga a sessão, precisa de QR novo
          await nexus("status", { number: numberId, status: "desconectado", loggedOut: true });
          return;
        }
        // queda de rede/reinício: reconecta com espera crescente, usando a sessão que está na Nexus
        entry.retries++;
        const wait = Math.min(60_000, 2_000 * 2 ** Math.min(entry.retries, 5));
        await nexus("status", { number: numberId, status: "erro", error: `reconectando (código ${code ?? "?"})` }).catch(() => undefined);
        setTimeout(() => start(numberId, auth.flush()).catch((e) => log.error(e, "reconectar")), wait);
      }
    } catch (e) {
      log.error(e, "connection.update");
    }
  });
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const m of messages) {
      try {
        const jid = m.key?.remoteJid;
        if (m.key?.fromMe || !isPersonal(jid)) continue;
        const text = textOf(m).trim();
        if (!text) continue;
        await sock.readMessages([m.key]).catch(() => undefined);
        await sock.sendPresenceUpdate("composing", jid).catch(() => undefined);
        const from = String(m.key.senderPn || jid).split("@")[0].split(":")[0];
        const r = await nexus("incoming", { number: numberId, from, text: text.slice(0, 4000), name: m.pushName || null });
        await sock.sendPresenceUpdate("paused", jid).catch(() => undefined);
        if (r?.reply) await sock.sendMessage(jid, { text: String(r.reply).slice(0, 4000) });
      } catch (e) {
        log.error(e, "mensagem");
      }
    }
  });
  return entry;
}

async function stop(numberId, logout) {
  const e = sessions.get(numberId);
  if (!e) return;
  e.stopping = true;
  sessions.delete(numberId);
  try {
    if (logout) await e.sock?.logout();
    else e.sock?.end(undefined);
  } catch {}
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 200_000) throw new Error("grande demais");
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}
const send = (res, status, data) => {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
};

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      // saúde (o despertador e a Nexus consultam): só números, nada de dado pessoal
      if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/")) {
        return send(res, 200, { ok: true, numbers: sessions.size, max: MAX_NUMBERS, memoryMb: Math.round(process.memoryUsage().rss / 1048576) });
      }
      if (req.method !== "POST") return send(res, 404, { error: "não encontrado" });
      const raw = await readBody(req);
      if (!verify(SECRET, req.headers, raw)) return send(res, 401, { error: "não autorizado" });
      const body = JSON.parse(raw || "{}");
      const number = String(body.number || "");
      if (!/^[0-9a-f-]{36}$/.test(number)) return send(res, 400, { error: "número inválido" });
      if (url.pathname === "/connect") {
        await stop(number, false);
        await start(number, body.session || null);
        return send(res, 200, { ok: true });
      }
      if (url.pathname === "/disconnect") {
        await stop(number, Boolean(body.logout));
        return send(res, 200, { ok: true });
      }
      if (url.pathname === "/send") {
        const e = sessions.get(number);
        if (!e?.sock) return send(res, 409, { error: "número não conectado" });
        const to = String(body.to || "").replace(/\D/g, "");
        if (to.length < 8) return send(res, 400, { error: "destino inválido" });
        await e.sock.sendMessage(`${to}@s.whatsapp.net`, { text: String(body.text || "").slice(0, 4000) });
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: "não encontrado" });
    } catch (e) {
      log.error(e, "http");
      return send(res, 500, { error: String(e?.message || e).slice(0, 200) });
    }
  });
}

/** Ao ligar: pede à Nexus os números deste servidor e reconecta cada um com a sessão guardada. */
async function boot() {
  if (!NEXUS || !SERVER_ID || !SECRET) throw new Error("Faltam NEXUS_URL, WA_SERVER_ID ou WA_SECRET.");
  for (let i = 0; i < 10; i++) {
    try {
      const r = await nexus("hello", { status: { numbers: sessions.size } });
      for (const n of r.numbers || []) if (n.session) await start(n.id, n.session).catch((e) => log.error(e, "boot"));
      return;
    } catch (e) {
      log.error(e, "hello");
      await new Promise((ok) => setTimeout(ok, 5_000 * (i + 1)));
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(PORT, () => console.log(`WhatsApp da Nexus ouvindo na porta ${PORT}`));
  boot().catch((e) => console.error(e.message));
  // avisa a Nexus a cada 5 min que está vivo (ela mostra no painel e alerta se parar)
  setInterval(() => nexus("hello", { status: { numbers: sessions.size, memoryMb: Math.round(process.memoryUsage().rss / 1048576) } }).catch(() => undefined), 5 * 60_000);
  const bye = async () => {
    for (const [id, e] of sessions) {
      await nexus("session", { number: id, session: e.auth.flush() }).catch(() => undefined);
    }
    process.exit(0);
  };
  process.on("SIGTERM", bye);
  process.on("SIGINT", bye);
}
