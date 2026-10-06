// Cliente server-only do Chromium remoto compartilhado pelo Executor e Designer.
const DEFAULT_RUNNER_URL = "https://nexus-chromium-executor.vercel.app";
const REQUEST_TIMEOUT_MS = 60_000;

export type BrowserAction =
  | { action: "navigate"; url: string }
  | { action: "click"; selector: string }
  | { action: "fill"; selector: string; value: string }
  | { action: "select"; selector: string; value: string }
  | { action: "press"; key: string }
  | { action: "back" | "forward" | "content" | "screenshot" }
  | { action: "wait"; ms: number };

export type BrowserActionResult = {
  action: BrowserAction["action"];
  url?: string;
  title?: string;
  text?: string;
  image?: string;
};

type BrowserBatchResponse = {
  ok: boolean;
  action: "batch";
  result: {
    url?: string;
    title?: string;
    results: BrowserActionResult[];
  };
};

export type ExternalRunnerHealth = {
  ok: boolean;
  service?: string;
  browser?: string;
  mode?: string;
  chromiumVersion?: string;
  chromiumBinaryOk?: boolean;
  vnc?: boolean;
  batchActions?: boolean;
  actions?: string[];
};

export function externalRunnerUrl() {
  return (process.env["NEXUS_BROWSER_RUNNER_URL"] || DEFAULT_RUNNER_URL).replace(/\/+$/, "");
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${externalRunnerUrl()}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error(`external_runner_invalid_json:${response.status}`);
  }
  if (!response.ok || !(payload as { ok?: boolean }).ok) {
    const message = String((payload as { error?: unknown }).error ?? `HTTP ${response.status}`).slice(0, 1000);
    throw new Error(`external_runner_error:${message}`);
  }
  return payload as T;
}

export async function externalRunnerHealth() {
  return await requestJson<ExternalRunnerHealth>("/api/health", { method: "GET" });
}

export async function runBrowserActions(actions: BrowserAction[]) {
  if (!actions.length) throw new Error("external_runner_actions_required");
  const payload = await requestJson<BrowserBatchResponse>("/api/browser/actions", {
    method: "POST",
    body: JSON.stringify({ actions }),
  });
  if (!Array.isArray(payload.result?.results)) throw new Error("external_runner_invalid_batch_response");
  return payload.result;
}

export function contentResult(results: BrowserActionResult[]) {
  return [...results].reverse().find((item) => item.action === "content");
}

export function screenshotResult(results: BrowserActionResult[]) {
  return [...results].reverse().find((item) => item.action === "screenshot" && item.image);
}

export function base64Bytes(base64: string) {
  const clean = base64.replace(/^data:[^,]+,/, "");
  return Uint8Array.from(atob(clean), (char) => char.charCodeAt(0));
}