import { describe, expect, it, vi } from "vitest";

const started: any[] = [];
vi.mock("./build.functions", () => ({
  buildStartInput: { parse: (x: any) => x },
  buildStartCore: async (input: any) => (started.push(input), { id: "novo-job" }),
}));

const photos = Array.from({ length: 12 }, (_, i) => ({ name: `file_${i}.png`, path: `builds/assets/00000000-0000-0000-0000-00000000000a/file_${i}.png`, mode: "site" }));
const tables: Record<string, any[]> = {
  nexus_messages: [
    { id: 3, conversation_id: "c1", role: "assistant", meta: { tool: "project", phase: "build", jobId: "j-falhou" } },
    { id: 2, conversation_id: "c1", role: "assistant", meta: { tool: "project", phase: "plan", assets: photos, plan: { name: "Confeitaria" } } },
  ],
  mq_jobs: [{ id: "j-falhou", status: "failed", meta: { type: "landing", brief: "Site da confeitaria com as fotos", plan: { name: "Confeitaria" }, assets: [], queued: [{ text: "usa as imagens que mandei" }] } }],
};
function from(t: string) {
  const f: [string, any][] = [];
  let ids: any[] | null = null;
  const rows = () => (tables[t] ?? []).filter((r) => f.every(([k, v]) => r[k] === v) && (!ids || ids.includes(r.id)));
  const c: any = {
    select: () => c, order: () => c, limit: () => c,
    eq: (k: string, v: any) => (f.push([k, v]), c),
    in: (_k: string, v: any[]) => ((ids = v), c),
    maybeSingle: async () => ({ data: rows()[0] ?? null }),
    single: async () => ({ data: rows()[0] ?? null }),
    then: (ok: any) => Promise.resolve({ data: rows() }).then(ok),
  };
  return c;
}

describe("V45: projeto que falhou continua com as fotos", () => {
  it("a próxima mensagem refaz o MESMO projeto com as 12 fotos da conversa e os pedidos anotados", async () => {
    const { projectChatTurn } = await import("./build-chat.server");
    const r = await projectChatTurn({ from } as any, { conversationId: "c1", message: "Vai arruma", attachments: [], userId: "u1" });
    expect(started).toHaveLength(1);
    expect(started[0].assets).toHaveLength(12);
    expect(started[0].plan).toEqual({ name: "Confeitaria" });
    expect(started[0].brief).toContain("usa as imagens que mandei");
    expect(started[0].brief).toContain("Vai arruma");
    expect(r.meta).toMatchObject({ phase: "build", jobId: "novo-job" });
    expect(r.content).toContain("12 foto(s)");
  });
});
