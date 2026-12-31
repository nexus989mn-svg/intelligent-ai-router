export type DevAIModel = {
  id: string;
  name?: string;
};

export type DevAISettings = {
  apiKey: string;
  baseUrl: string;
};

export type DevAIConfig = DevAISettings & {
  model: string;
  models: DevAIModel[];
};

function normalizeBaseUrl(value: string): string {
  let raw = value.trim().replace(/^["']|["']$/g, "").trim();
  if (!raw) throw new Error("DEV.AI Gateway URL não configurada.");

  // Aceita domínio puro, http legado ou URL completa.
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  raw = raw.replace(/^http:\/\//i, "https://");

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("DEV.AI Gateway URL inválida. Use iadev.duckdns.org ou https://iadev.duckdns.org.");
  }

  if (parsed.protocol !== "https:" || !parsed.hostname) {
    throw new Error("DEV.AI Gateway precisa utilizar um endereço HTTPS válido.");
  }

  // Este conector DEV.AI usa exclusivamente o hostname público do Oracle.
  // Não confia em host/IP antigo salvo nas variáveis do Preview: isso pode
  // gerar Cloudflare 1003 ao tentar acessar o IP de origem diretamente.
  parsed.protocol = "https:";
  parsed.hostname = "iadev.duckdns.org";
  parsed.port = "";

  let path = parsed.pathname.replace(/\/+$/, "");
  if (path.toLowerCase().endsWith("/v1")) path = path.slice(0, -3);
  return `${parsed.origin}${path}`;
}
function normalizeApiKey(value: string): string {
  // Aceita chave pura ou valor colado como "Bearer xxx", sem duplicar o header.
  return value.trim().replace(/^Bearer\s+/i, "").replace(/^["']|["']$/g, "").trim();
}

export function getDevAIKeys(): string[] {
  // Se as duas variáveis existirem, tenta ambas. Evita uma variável antiga
  // sombrear a chave correta por causa da ordem de precedência.
  return [...new Set([
    normalizeApiKey(process.env.GATEWAY_API_KEY || ""),
    normalizeApiKey(process.env.DEVAI_GATEWAY_API_KEY || ""),
  ].filter(Boolean))];
}

export function getDevAISettings(): DevAISettings {
  const configuredUrl = process.env.DEVAI_GATEWAY_URL?.trim();
  const keys = getDevAIKeys();

  if (!configuredUrl || !keys.length) {
    throw new Error(
      "Configure GATEWAY_API_KEY (ou DEVAI_GATEWAY_API_KEY) e DEVAI_GATEWAY_URL nos segredos do servidor."
    );
  }

  return {
    apiKey: keys[0],
    baseUrl: normalizeBaseUrl(configuredUrl),
  };
}

function parseModels(body: any): DevAIModel[] {
  const source = Array.isArray(body?.data)
    ? body.data
    : Array.isArray(body?.models)
      ? body.models
      : [];

  return source
    .map((item: any) => {
      const id = typeof item === "string" ? item : item?.id;
      if (typeof id !== "string" || !id.trim()) return null;
      return {
        id: id.trim(),
        name: typeof item?.name === "string" ? item.name : id.trim(),
      };
    })
    .filter(Boolean) as DevAIModel[];
}

export async function getDevAIConfig(): Promise<DevAIConfig> {
  const settings = getDevAISettings();

  let response: Response | undefined;
  const keys = getDevAIKeys();
  for (const key of keys) {
    response = await fetch(`${settings.baseUrl}/v1/models`, {
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    if (response.status !== 401 && response.status !== 403) break;
  }

  if (!response) throw new Error("DEV.AI Gateway não respondeu.");
  if (!response.ok) {
    // Nunca registra nem devolve a chave enviada.
    const detail = (await response.text()).replace(/[\r\n\t]+/g, " ").slice(0, 240);
    throw new Error(
      `DEV.AI Gateway modelos HTTP ${response.status}${detail ? `: ${detail}` : "."}`,
    );
  }

  let body: any;
  try {
    body = await response.json();
  } catch {
    throw new Error("DEV.AI Gateway retornou JSON inválido.");
  }

  const models = parseModels(body);
  if (!models.length) {
    throw new Error("DEV.AI Gateway não retornou modelos disponíveis.");
  }

  return {
    ...settings,
    model: models[0].id,
    models,
  };
}

export async function testDevAI(): Promise<{
  ok: true;
  models: DevAIModel[];
}> {
  const config = await getDevAIConfig();
  return { ok: true, models: config.models };
}
