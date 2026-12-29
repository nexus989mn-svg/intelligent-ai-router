const DEVAI_CONTROL_URL = "https://planoia.ticketconnect360.com";

export type DevAIConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  models: Array<{ id: string; name?: string }>;
};

async function getPublicIps(): Promise<string[]> {
  const values = await Promise.all([
    fetch("https://api.ipify.org", { signal: AbortSignal.timeout(6000) })
      .then((r) => (r.ok ? r.text() : ""))
      .catch(() => ""),
    fetch("https://api6.ipify.org", { signal: AbortSignal.timeout(6000) })
      .then((r) => (r.ok ? r.text() : ""))
      .catch(() => ""),
  ]);
  return [...new Set(values.map((ip) => ip.trim()).filter(Boolean))];
}

/**
 * DEV.AI provisions credentials through its device/IP authorization flow.
 * There is no user-copyable device token in the portal. The IP that matters
 * here is the egress IP of the host running NEXUS (Render), not the browser IP.
 */
export async function getDevAIConfig(): Promise<DevAIConfig> {
  const ips = await getPublicIps();
  if (!ips.length) {
    throw new Error("Não foi possível identificar o IP público de saída da NEXUS.");
  }

  const response = await fetch(`${DEVAI_CONTROL_URL}/api/ghost/chave`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ips }),
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });

  const raw = await response.text();
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new Error(`Resposta inválida da DEV.AI (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const message = body?.message || body?.error;
    if (response.status === 401 || response.status === 403) {
      throw new Error("IP do servidor NEXUS não autorizado na DEV.AI. Autorize o IP de saída do Render no portal DEV.AI.");
    }
    throw new Error(message || `DEV.AI HTTP ${response.status}`);
  }

  const apiKey = [body?.key, body?.api_key, body?.apiKey, body?.chave]
    .find((value) => typeof value === "string" && value.trim())?.trim() ?? "";
  const baseUrl = [body?.base_url, body?.baseUrl, body?.url]
    .find((value) => typeof value === "string" && value.trim())?.trim().replace(/\/+$/, "") ?? "";
  const rawModels = body?.models ?? body?.modelos ?? body?.data;
  const models = Array.isArray(rawModels)
    ? rawModels
        .map((model: any) => {
          const id = typeof model === "string" ? model : model?.id ?? model?.model;
          return typeof id === "string" && id.trim()
            ? { id: id.trim(), name: typeof model?.name === "string" ? model.name : id.trim() }
            : null;
        })
        .filter(Boolean) as Array<{ id: string; name?: string }>
    : [];

  if (!apiKey || !/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s]*)?$/i.test(baseUrl) || !models.length) {
    throw new Error("A DEV.AI não devolveu credenciais e modelos no formato esperado. Verifique o contrato do portal.");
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
  const models = Array.isArray(body?.data)
    ? body.data.filter((m: any) => typeof m?.id === "string").map((m: any) => ({ id: m.id, name: m.name || m.id }))
    : config.models;
  return { ok: true, models };
}
