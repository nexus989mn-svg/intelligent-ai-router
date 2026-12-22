import { describe, expect, it } from "vitest";
import { bindOf, last4, open, seal } from "./vault.server";

describe("V42: cofre das chaves", () => {
  it("cifra, abre, e não abre em outra conta nem em outro provedor", async () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-de-teste-com-tamanho-bom";
    const c = await seal("sk-chave-secreta-1234", bindOf("user-a", "ai", "groq"));
    expect(c).not.toContain("sk-chave");
    expect(await open(c, bindOf("user-a", "ai", "groq"))).toBe("sk-chave-secreta-1234");
    await expect(open(c, bindOf("user-b", "ai", "groq"))).rejects.toBeTruthy();
    await expect(open(c, bindOf("user-a", "ai", "openrouter"))).rejects.toBeTruthy();
    expect(last4("sk-chave-secreta-1234")).toBe("1234");
  });
  it("com chave própria do cofre (k1) continua lendo as antigas (k0)", async () => {
    delete process.env.NEXUS_VAULT_KEY;
    const old = await seal("antiga-xyz", "u:ai:x");
    process.env.NEXUS_VAULT_KEY = "chave-do-cofre-bem-longa-para-teste";
    const novo = await seal("nova-xyz", "u:ai:x");
    expect(old.startsWith("k0.")).toBe(true);
    expect(novo.startsWith("k1.")).toBe(true);
    expect(await open(old, "u:ai:x")).toBe("antiga-xyz");
    expect(await open(novo, "u:ai:x")).toBe("nova-xyz");
    delete process.env.NEXUS_VAULT_KEY;
  });
});
