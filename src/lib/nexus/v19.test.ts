import { describe, expect, it } from "vitest";
import { safeCallbackUrl } from "./gh-jobs.server";

describe("V19: voz entregue direto no n8n", () => {
  it("aceita endereço público do n8n e bloqueia rede interna", () => {
    expect(safeCallbackUrl("https://n8n.meudominio.com/webhook-waiting/123")).toBe("https://n8n.meudominio.com/webhook-waiting/123");
    expect(safeCallbackUrl("http://150.230.10.5:5678/webhook-waiting/9")).toBe("http://150.230.10.5:5678/webhook-waiting/9");
    for (const bad of ["http://localhost:5678/x", "http://127.0.0.1/x", "http://10.0.0.2/x", "http://192.168.1.5/x", "http://169.254.169.254/latest", "ftp://x.com/a", "nada", "http://[::1]/x"])
      expect(safeCallbackUrl(bad)).toBeNull();
  });
});
