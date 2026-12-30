const DEVAI_CONTROL_URL = "https://planoia.ticketconnect360.com";

export type DevAIConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  models: Array<{ id: string; name?: string; context?: number; output?: number }>;
};

async function getPublicIps(): Promise<string[]> {
  const values = await Promise.all([
    fetch("https://api.ipify.org", { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.text() : "")).catch(() => ""),
    fetch("https://api6.ipify.org", { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.text() : "")).catch(() => ""),
  ]);
  return [...new Set(values.map((ip) => ip.trim()).filter(Boolean))];
}

function parseModels(value: unknown): DevAIConfig["models"] {
  if (!Array.isArray(value)) return [];
  return value.map((item: any) => {
    const id = typeof item === "string" ? item : item?.id ?? item?.model;
    if (typeof id !== "string" || !id.trim()) return null;
    return {
      id: id.trim(),
      name: typeof item?.name === "string" ? item.name : id.trim(),
      ...(Number.isFinite(Number(item?.context)) && Number(item.context) > 0 ? { context: Number(item.context) } : {}),
      ...(Number.isFinite(Number(item?.output)) && Number(item.output) > 0 ? { output: Number(item.output) } : {}),
    };
  }).filter(Boolean) as DevAIConfig["models"];
}

/**
 * The official Linux/macOS installer enrolls a device once and stores DEVICE_TOKEN.
 * NEXUS uses its own server-side device token; it never uses a browser IP or a
 * guessed API key. Set DEVAI_DEVICE_TOKEN in the NEXUS host environment.
 */
export async function getDevAIConfig(): Promise<DevAIConfig> {
  const deviceToken = process.env.DEVAI_DEVICE_TOKEN?.trim();
  if (!deviceToken) throw new Error("DEV.AI: falta cadastrar o token de dispositivo DEVAI_DEVICE_TOKEN no servidor da NEXUS.");

  const ips = await getPublicIps();
  if (!ips.length) throw new Error("DEV.AI: não foi possível identificar o IP público de saída da NEXUS.");

  const response = await fetch(`${DEVAI_CONTROL_URL}/api/ghost/chave`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${deviceToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ ips }),
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });

  const raw = await response.text();
  let body: any;
  try { body = JSON.parse(raw); }
  catch { throw new Error(`DEV.AI: resposta inválida do servidor (HTTP ${response.status}).`); }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("DEV.AI recusou o dispositivo/IP do servidor NEXUS. O Render precisa estar autorizado no acesso DEV.AI.");
    }
    throw new Error(body?.message || body?.error || `DEV.AI HTTP ${response.status}`);
  }

  // Contrato JSON real usado por devia-atualizar.sh + devia-config.js no instalador.
  const apiKey = typeof body?.key === "string" ? body.key.trim() : "";
  const baseUrl = typeof body?.base_url === "string" ? body.base_url.trim().replace(/\/+$/, "") : "";
  const models = parseModels(body?.models);
  if (!apiKey || !/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s]*)?$/i.test(baseUrl) || !models.length) {
    throw new Error("DEV.AI: o servidor não retornou key, base_url e models no formato oficial.");
  }
  return { apiKey, baseUrl, model: models[0].id, models };
}

export async function testDevAI(): Promise<{ ok: true; models: DevAIConfig["models"] }> {
  const config = await getDevAIConfig();
  return { ok: true, models: config.models };
}
