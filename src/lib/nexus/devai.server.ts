/**
 * DEV.AI adapter for the shared Oracle gateway.
 * Credentials stay server-side; no device token or upstream DEV.AI credential
 * is ever requested from the NEXUS runtime.
 */
export type DevAIConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  models: Array<{ id: string; name?: string }>;
};

function gatewayCredentials() {
  const apiKey = process.env.DEVAI_GATEWAY_API_KEY?.trim();
  const baseUrl = (process.env.DEVAI_GATEWAY_URL || "https://iadev.duckdns.org/v1")
    .trim()
    .replace(/\/+$/, "");
  if (!apiKey) throw new Error("DEVAI_GATEWAY_API_KEY não configurada no servidor NEXUS.");
  if (!/^https:\/\//i.test(baseUrl)) {
    throw new Error("DEVAI_GATEWAY_URL precisa usar HTTPS.");
  }
  return { apiKey, baseUrl };
}

export async function getDevAIConfig(): Promise<DevAIConfig> {
  const { apiKey, baseUrl } = gatewayCredentials();
  const response = await fetch(\`\${baseUrl}/models\`, {
    headers: { Authorization: \`Bearer \${apiKey}\`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const raw = await response.text();
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new Error(\`Resposta inválida do DEV.AI Gateway (HTTP \${response.status}).\`);
  }
  if (!response.ok) {
    throw new Error(body?.error?.message || body?.message || \`DEV.AI Gateway HTTP \${response.status}\`);
  }
  const models = Array.isArray(body?.data)
    ? body.data
        .map((item: any) => {
          const id = typeof item === "string" ? item : item?.id ?? item?.model;
          return typeof id === "string" && id.trim()
            ? { id: id.trim(), name: typeof item?.name === "string" ? item.name : id.trim() }
            : null;
        })
        .filter(Boolean) as Array<{ id: string; name?: string }>
    : [];
  if (!models.length) throw new Error("O DEV.AI Gateway não retornou modelos disponíveis.");
  return { apiKey, baseUrl, model: models[0].id, models };
}

export async function testDevAI(): Promise<{ ok: true; models: Array<{ id: string; name?: string }> }> {
  const config = await getDevAIConfig();
  return { ok: true, models: config.models };
}
