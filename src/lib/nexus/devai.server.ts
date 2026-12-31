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
  const url = value.trim().replace(/\\/+$/, "");
  if (!/^https:\\/\\//i.test(url)) {
    throw new Error("DEV.AI Gateway precisa utilizar HTTPS.");
  }
  return url.replace(/\\/v1$/i, "");
}

function normalizeApiKey(value: string): string {
  // Aceita chave pura ou valor colado como "Bearer xxx", sem duplicar o header.
  return value.trim().replace(/^Bearer\\s+/i, "").replace(/^["']|["']$/g, "").trim();
}

export function getDevAISettings(): DevAISettings {
  const configuredUrl = process.env.DEVAI_GATEWAY_URL?.trim();
  const rawApiKey = process.env.GATEWAY_API_KEY || process.env.DEVAI_GATEWAY_API_KEY || "";
  const apiKey = normalizeApiKey(rawApiKey);

  if (!configuredUrl || !apiKey) {
    throw new Error(
      "Configure GATEWAY_API_KEY (ou DEVAI_GATEWAY_API_KEY) e DEVAI_GATEWAY_URL nos segredos do servidor."
    );
  }

  return {
    apiKey,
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

  const response = await fetch(`${settings.baseUrl}/v1/models`, {
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });

  if (!response.ok) {
    // Inclui a resposta do gateway para diferenciar chave inválida, header ausente
    // e bloqueio de proxy. Nunca registra nem devolve a chave enviada.
    const detail = (await response.text()).replace(/[\\r\\n\\t]+/g, " ").slice(0, 240);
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
