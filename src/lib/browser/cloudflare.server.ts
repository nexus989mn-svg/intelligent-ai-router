import { launch, type Browser, type BrowserWorker } from "@cloudflare/playwright";

type RuntimeEnvironment = Record<string, unknown>;

declare global {
  var __nexusRuntimeEnvironment: RuntimeEnvironment | undefined;
}

export function browserBinding(): BrowserWorker | null {
  const value = globalThis.__nexusRuntimeEnvironment?.BROWSER;
  if (!value || typeof value !== "object") return null;
  return value as BrowserWorker;
}

export function browserRunConfigured() {
  return browserBinding() !== null;
}

export async function openManagedBrowser(): Promise<Browser> {
  const binding = browserBinding();
  if (!binding) throw new Error("cloudflare_browser_binding_unavailable");
  return await launch(binding, { keep_alive: 600_000 });
}