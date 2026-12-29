import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const DEVAI_CONTROL_URL = "https://planoia.ticketconnect360.com";

export type DevAIConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  models: Array<{ id: string; name?: string }>;
};

async function readDeviceToken(): Promise<string> {
  const fromEnv = process.env.DEVAI_DEVICE_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  const file = process.env.DEVAI_DEVICE_FILE?.trim() || join(homedir(), ".devai", "device");
  try { return (await readFile(file, "utf8")).trim(); }
  catch { throw new Error("DEV.AI não instalada neste servidor. Configure DEVAI_DEVICE_TOKEN ou instale o dispositivo em ~/.devai/device."); }
}

export async function getDevAIConfig(): Promise<DevAIConfig> {
  const token = await readDeviceToken();
  if (!/^[A-Za-z0-9]+$/.test(token)) throw new Error("Token de dispositivo DEV.AI inválido.");
  const [ipv4, ipv6] = await Promise.all([
    fetch("https://api.ipify.org", { signal: AbortSignal.timeout(6000) }).then(r => r.ok ? r.text() : "").catch(() => ""),
    fetch("https://api6.ipify.org", { signal: AbortSignal.timeout(6000) }).then(r => r.ok ? r.text() : "").catch(() => ""),
  ]);
  const response = await fetch(`${DEVAI_CONTROL_URL}/api/ghost/chave`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ips: [ipv4, ipv6] }),
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });
  const raw = await response.text();
  let body: any;
  try { body = JSON.parse(raw); } catch { throw new Error(`Resposta inválida da DEV.AI (HTTP ${response.status}).`); }
  if (!response.ok) throw new Error(body?.message || body?.error || `DEV.AI HTTP ${response.status}`);
  const apiKey = typeof body?.key === "string" ? body.key.trim() : "";
  const baseUrl = typeof body?.base_url === "string" ? body.base_url.trim().replace(/\/+$/, "") : "";
  const models = Array.isArray(body?.models) ? body.models.filter((m: any) => typeof m?.id === "string" && m.id.trim()).map((m: any) => ({ id: m.id.trim(), name: typeof m.name === "string" ? m.name : m.id })) : [];
  if (!apiKey || !/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s]*)?$/i.test(baseUrl) || !models.length) {
    throw new Error("DEV.AI não retornou chave, endpoint e modelos válidos.");
  }
  return { apiKey, baseUrl, model: models[0].id, models };
}

export async function testDevAI(): Promise<{ ok: true; models: Array<{ id: string; name?: string }> }> {
  const config = await getDevAIConfig();
  const base = config.baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "");
  const response = await fetch(`${base}/v1/models`, {
    headers: { Authorization: `Bearer ${config.apiKey}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const raw = await response.text();
  if (!response.ok) throw new Error(`DEV.AI modelos HTTP ${response.status}: ${raw.slice(0, 200)}`);
  let body: any;
  try { body = JSON.parse(raw); } catch { throw new Error("Catálogo DEV.AI retornou JSON inválido."); }
  const models = Array.isArray(body?.data) ? body.data.filter((m: any) => typeof m?.id === "string").map((m: any) => ({ id: m.id, name: m.name || m.id })) : config.models;
  return { ok: true, models };
}
