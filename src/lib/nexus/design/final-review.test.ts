import { describe, it, expect } from "bun:test";
import { approveFinalDesign } from "./final-review.server";

function fixture(job: any, assets: any[]) {
  const writes: any[] = [];
  const admin = { from: (table: string) => {
    const chain: any = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: job }), then: (resolve: any) => resolve({ data: assets }), update: (value: any) => { writes.push(value); return chain; } };
    if (table === "design_assets") chain.maybeSingle = async () => ({ data: assets });
    return chain;
  } };
  return { admin, writes };
}

describe("final review safety", () => {
  it("does not approve a direction as final artwork", async () => {
    const f = fixture({ status: "review", stage: "awaiting_review" }, []);
    await expect(approveFinalDesign(f.admin, "job", "operator")).rejects.toThrow("não aguarda");
    expect(f.writes).toHaveLength(0);
  });
  it("does not approve missing catalog pages", async () => {
    const f = fixture({ status: "review", stage: "awaiting_final_review", art_direction: { pages: [{ page: 1 }, { page: 2 }] } }, [{ page: 1, url: "https://example.com/art" }]);
    await expect(approveFinalDesign(f.admin, "job", "operator")).rejects.toThrow("peças ausentes");
    expect(f.writes).toHaveLength(0);
  });
});